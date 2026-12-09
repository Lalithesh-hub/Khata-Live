import type { Express } from 'express';
import { getDb } from '../db/database.ts';
import { requireAuth, requireRole, type AuthedRequest } from './auth.ts';
import { notifyShopRoles } from './push.ts';
import { formatINR, getTodayDateString } from '../shared/money.ts';

const SALES = "('cash_sale','upi_sale','credit_sale')";
const LIVE = "status IN ('done','approved')";
const daysAgo = (n: number) =>
  new Date(Date.parse(getTodayDateString()) - n * 86_400_000).toISOString().slice(0, 10);

function totals(shopId: string, from: string) {
  return getDb().prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN e.type = 'sale_return' THEN -e.amount_paise ELSE e.amount_paise END), 0) AS sales,
       COALESCE(SUM(CASE WHEN i.cost_price_paise IS NULL OR e.qty IS NULL THEN 0
         WHEN e.type = 'sale_return' THEN -(e.amount_paise - e.qty * i.cost_price_paise)
         ELSE e.amount_paise - e.qty * i.cost_price_paise END), 0) AS profit,
       COALESCE(SUM(CASE WHEN i.cost_price_paise IS NULL OR e.qty IS NULL THEN e.amount_paise ELSE 0 END), 0) AS uncosted
     FROM entries e LEFT JOIN items i ON i.id = e.item_id
     WHERE e.shop_id = ? AND e.date >= ? AND e.${LIVE} AND (e.type IN ${SALES} OR e.type = 'sale_return')`,
  ).get(shopId, from) as { sales: number; profit: number; uncosted: number };
}

export function registerInsightsRoutes(app: Express): void {
  // Daily summary: pushed to admins once the day is closed successfully.
  app.use('/api/day/close', (req: AuthedRequest, res, next) => {
    res.on('finish', () => {
      const u = req.authUser;
      if (req.method !== 'POST' || !u || res.statusCode >= 300) return;
      try {
        const t = totals(u.shopId, getTodayDateString());
        void notifyShopRoles(u.shopId, ['admin'], {
          title: 'Daily summary',
          body: `Today: sales ${formatINR(t.sales)}, profit on costed items ${formatINR(t.profit)}.`,
          url: '/dashboard',
          tag: 'daily-summary',
        }).catch((err) => console.warn('Summary push failed:', err));
      } catch (err) {
        console.warn('Summary failed:', err);
      }
    });
    next();
  });

  app.get('/api/insights', requireAuth, requireRole('admin', 'manager'), (req: AuthedRequest, res) => {
    const db = getDb();
    const shopId = req.authUser!.shopId;
    const today = getTodayDateString();

    const items = db.prepare(
      `SELECT i.id, i.name_en AS nameEn, i.name_ta AS nameTa, i.stock, i.cost_price_paise AS cost,
         COALESCE(SUM(e.qty), 0) AS sold
       FROM items i LEFT JOIN entries e ON e.item_id = i.id AND e.shop_id = i.shop_id
         AND e.date >= ? AND e.${LIVE} AND e.type IN ${SALES}
       WHERE i.shop_id = ? GROUP BY i.id ORDER BY i.name_en`,
    ).all(daysAgo(29), shopId) as { id: string; nameEn: string; nameTa: string; stock: number; cost: number | null; sold: number }[];

    // Unpaid balance is matched to the newest credit sales first (payments clear the oldest).
    const credits = db.prepare(
      `SELECT c.id, c.name, c.balance_paise AS balance, e.amount_paise AS amount, e.date
       FROM customers c JOIN entries e ON e.customer_id = c.id AND e.shop_id = c.shop_id
       WHERE c.shop_id = ? AND c.balance_paise > 0 AND e.type = 'credit_sale' AND e.${LIVE}
       ORDER BY c.id, e.date DESC, e.created_at DESC`,
    ).all(shopId) as { id: string; name: string; balance: number; amount: number; date: string }[];

    const ageing = new Map<string, { name: string; left: number; buckets: number[] }>();
    for (const r of credits) {
      const a = ageing.get(r.id) ?? { name: r.name, left: r.balance, buckets: [0, 0, 0] };
      const part = Math.min(a.left, r.amount);
      const age = (Date.parse(today) - Date.parse(r.date)) / 86_400_000;
      a.buckets[age <= 7 ? 0 : age <= 30 ? 1 : 2] += part;
      a.left -= part;
      ageing.set(r.id, a);
    }

    res.json({
      today: totals(shopId, today),
      month: totals(shopId, today.slice(0, 8) + '01'),
      ageing: [...ageing.values()].sort((a, b) => b.buckets[2] - a.buckets[2] || b.buckets[1] - a.buckets[1]),
      reorder: items
        .filter((i) => i.sold > 0 && i.stock / (i.sold / 30) <= 14)
        .map((i) => ({ ...i, daysLeft: Math.floor(i.stock / (i.sold / 30)), suggest: Math.max(1, Math.ceil((i.sold / 30) * 14 - i.stock)) })),
      items,
    });
  });

  app.put('/api/insights/cost/:id', requireAuth, requireRole('admin', 'manager'), (req: AuthedRequest, res) => {
    const cost = req.body?.costPaise;
    if (!Number.isInteger(cost) || cost < 0 || cost > 1_000_000_000) {
      res.status(400).json({ code: 'ERR_INVALID_INPUT' });
      return;
    }
    getDb().prepare('UPDATE items SET cost_price_paise = ? WHERE id = ? AND shop_id = ?')
      .run(cost, req.params.id, req.authUser!.shopId);
    res.json({ ok: true });
  });
}
