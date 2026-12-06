import crypto from 'node:crypto';
import { hashPin } from '../server/auth.ts';
import { getDb, runMigrations, withTransaction } from './database.ts';
import { STARTER_INVENTORY } from '../shared/starterInventory.ts';

async function seedDevUser() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed script must never run in production.');
  }

  const db = getDb();
  runMigrations(db);

  const demoMobile = '9876543210';
  const existing = db
    .prepare('SELECT id FROM users WHERE mobile = ?')
    .get(demoMobile) as { id: string } | undefined;

  if (existing) {
    console.log('Demo user already exists (mobile: 9876543210).');
    return;
  }

  const now = new Date().toISOString();
  const shopId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const pinHash = await hashPin('1234');

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO shops (id, name, category, owner_mobile, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(shopId, 'Murugan Stores', 'grocery', demoMobile, now);

    db.prepare(
      `INSERT INTO users (id, shop_id, name, mobile, role, active, pin_hash, created_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`,
    ).run(userId, shopId, 'Murugan', demoMobile, pinHash, now);

    db.prepare(
      `INSERT INTO shop_memberships (user_id, shop_id, role) VALUES (?, ?, 'admin')`,
    ).run(userId, shopId);

    db.prepare(
      `INSERT INTO shop_settings (shop_id, whatsapp, upi_id, qr_url, supplier_name, supplier_whatsapp, updated_at)
       VALUES (?, ?, '', NULL, '', '', ?)`,
    ).run(shopId, demoMobile, now);

    const insertItem = db.prepare(
      `INSERT INTO items (id, shop_id, name_en, name_ta, unit, price_paise, stock, alert_level, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, 0, 5, ?, ?)`,
    );

    for (const item of STARTER_INVENTORY.grocery) {
      insertItem.run(
        crypto.randomUUID(),
        shopId,
        item.nameEn,
        item.nameTa,
        item.unit,
        now,
        now,
      );
    }
  });

  console.log('Seeded development demo user: mobile 9876543210, PIN 1234 (no sample customers or entries).');
}

seedDevUser().catch((err) => {
  console.error(err);
  process.exit(1);
});
