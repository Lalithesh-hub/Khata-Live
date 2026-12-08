import crypto from 'node:crypto';
import type { Express } from 'express';
import { getDb } from '../db/database.ts';
import { requireAuth, type AuthedRequest } from './auth.ts';
import { getVapidPublicKey, isAllowedPushEndpoint, notifyUser } from './push.ts';

export function registerPushRoutes(app: Express): void {
  app.get('/api/push/public-key', requireAuth, (_req, res) => {
    const publicKey = getVapidPublicKey();
    if (!publicKey) {
      res.status(503).json({ code: 'ERR_PUSH_UNAVAILABLE' });
      return;
    }
    res.json({ publicKey });
  });

  app.post('/api/push/subscribe', requireAuth, (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as {
      endpoint?: unknown;
      keys?: { p256dh?: unknown; auth?: unknown };
    };
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : '';
    const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : '';

    if (
      !endpoint ||
      endpoint.length > 1000 ||
      !isAllowedPushEndpoint(endpoint) ||
      !p256dh ||
      p256dh.length > 200 ||
      !auth ||
      auth.length > 100
    ) {
      res.status(400).json({ code: 'ERR_INVALID_INPUT' });
      return;
    }

    const u = req.authUser!;
    getDb()
      .prepare(
        `INSERT INTO push_subscriptions (id, shop_id, user_id, endpoint, p256dh, auth, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           shop_id = excluded.shop_id,
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent`,
      )
      .run(
        crypto.randomUUID(),
        u.shopId,
        u.id,
        endpoint,
        p256dh,
        auth,
        String(req.headers['user-agent'] || '').slice(0, 300),
        new Date().toISOString(),
      );
    res.status(201).json({ ok: true });
  });

  app.post('/api/push/unsubscribe', requireAuth, (req: AuthedRequest, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) {
      getDb()
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
        .run(endpoint, req.authUser!.id);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/test', requireAuth, async (req: AuthedRequest, res) => {
    const sent = await notifyUser(req.authUser!.id, {
      title: 'Khata Live',
      body: 'Notifications are working on this device.',
      url: '/dashboard',
      tag: 'test',
    });
    res.json({ sent });
  });
}
