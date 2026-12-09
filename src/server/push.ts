import * as webPushModule from 'web-push';
import https from 'node:https';
import { getDb } from '../db/database.ts';
import { formatINR } from '../shared/money.ts';
import type { EntryDTO } from '../shared/types.ts';

// web-push 3.x is CommonJS (default export) and 4.x is ESM (named exports only).
// This works with both.
const webpush = ((webPushModule as unknown as { default?: typeof webPushModule }).default ??
  webPushModule) as typeof webPushModule;

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Force IPv4: dual-stack connection attempts can fail with an empty error message.
const pushAgent = new https.Agent({ family: 4 });

let configured: boolean | null = null;

function configure(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || 'https://khata-live.onrender.com',
      publicKey,
      privateKey,
    );
    configured = true;
  } catch (err) {
    console.warn('Web push disabled, invalid VAPID settings:', err instanceof Error ? err.message : err);
    configured = false;
  }
  return configured;
}

export function getVapidPublicKey(): string | null {
  return configure() ? (process.env.VAPID_PUBLIC_KEY as string).trim() : null;
}

/**
 * Only accept endpoints that belong to the real browser push services, so a
 * logged-in user cannot make the server send requests to arbitrary URLs (SSRF).
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'fcm.googleapis.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com')
    );
  } catch {
    return false;
  }
}

async function deliver(rows: SubscriptionRow[], payload: PushPayload): Promise<number> {
  if (!configure()) return 0;
  if (rows.length === 0) {
    console.log(`Push "${payload.title}": no subscribed devices`);
    return 0;
  }
  const db = getDb();
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          body,
          { TTL: 60 * 60 * 12, agent: pushAgent, timeout: 10_000 },
        );
        sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Subscription expired or the user revoked permission: forget it.
          db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id);
        } else {
          const e = err as { name?: string; code?: string; message?: string; body?: string };
          console.warn('Push delivery failed:', JSON.stringify({ status, name: e.name, code: e.code, message: e.message, body: e.body }));
        }
      }
    }),
  );
  console.log(`Push "${payload.title}": sent ${sent} of ${rows.length}`);
  return sent;
}

export async function notifyUser(userId: string, payload: PushPayload): Promise<number> {
  const rows = getDb()
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
    .all(userId) as unknown as SubscriptionRow[];
  return deliver(rows, payload);
}

export async function notifyShopRoles(
  shopId: string,
  roles: string[],
  payload: PushPayload,
): Promise<number> {
  if (roles.length === 0) return 0;
  const placeholders = roles.map(() => '?').join(', ');
  const rows = getDb()
    .prepare(
      `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
       FROM push_subscriptions ps
       JOIN users u ON u.id = ps.user_id
       WHERE ps.shop_id = ? AND u.active = 1 AND u.role IN (${placeholders})`,
    )
    .all(shopId, ...roles) as unknown as SubscriptionRow[];
  return deliver(rows, payload);
}

/** Called after a ledger entry is saved: tells managers about approvals and low stock. */
export async function notifyAfterEntry(
  shopId: string,
  actorName: string,
  entry: EntryDTO,
): Promise<void> {
  if (!configure()) return;

  if (entry.status === 'pending') {
    const who = entry.customerName ? ` for ${entry.customerName}` : '';
    await notifyShopRoles(shopId, ['admin', 'manager'], {
      title: 'Credit approval needed',
      body: `${actorName} raised a ${formatINR(entry.amountPaise)} credit sale${who}.`,
      url: '/dashboard',
      tag: 'credit-approval',
    });
    return;
  }

  if ((entry.status === 'done' || entry.status === 'approved') && entry.itemId && entry.qty) {
    const item = getDb()
      .prepare('SELECT name_en, stock, alert_level FROM items WHERE id = ? AND shop_id = ?')
      .get(entry.itemId, shopId) as { name_en: string; stock: number; alert_level: number } | undefined;
    if (item && Number(item.stock) <= Number(item.alert_level)) {
      const out = Number(item.stock) <= 0;
      await notifyShopRoles(shopId, ['admin', 'manager'], {
        title: out ? 'Out of stock' : 'Low stock',
        body: out
          ? `${item.name_en} is out of stock.`
          : `${item.name_en}: only ${item.stock} left (alert level ${item.alert_level}).`,
        url: '/stock',
        tag: `stock-${entry.itemId}`,
      });
    }
  }
}
