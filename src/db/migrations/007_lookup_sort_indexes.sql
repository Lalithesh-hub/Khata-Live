CREATE INDEX IF NOT EXISTS idx_items_shop_created ON items(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_customers_shop_created ON customers(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_users_shop_created ON users(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_memberships_shop ON shop_memberships(shop_id);
CREATE INDEX IF NOT EXISTS idx_restock_shop_date_created ON restock_orders(shop_id, date, created_at);
CREATE INDEX IF NOT EXISTS idx_restock_shop_created ON restock_orders(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pay_txn_shop_time ON payment_transactions(shop_id, txn_timestamp);
CREATE INDEX IF NOT EXISTS idx_pay_txn_shop_ext ON payment_transactions(shop_id, external_txn_id);
