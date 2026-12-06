-- Performance indexes for ledger listing and pending-approval queries
CREATE INDEX IF NOT EXISTS idx_entries_shop_created ON entries(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_entries_shop_status ON entries(shop_id, status);
