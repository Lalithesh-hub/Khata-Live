-- Add batch tracking & expiry dates to items, expand entries for expenses & returns,
-- and add supplier restock orders + items tables (strictly integer paise arithmetic).

ALTER TABLE items ADD COLUMN batch_number TEXT;
ALTER TABLE items ADD COLUMN expiry_date TEXT;

-- Recreate entries table to expand type CHECK constraint and add expense/return columns
CREATE TABLE entries_new (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('cash_sale', 'upi_sale', 'credit_sale', 'payment_received', 'expense', 'sale_return')),
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT,
  qty INTEGER,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note TEXT,
  payment_mode TEXT CHECK (payment_mode IN ('cash', 'upi', 'credit_balance')),
  expense_category TEXT CHECK (expense_category IN ('transport', 'electricity', 'packaging', 'tea_petty_cash', 'other')),
  parent_entry_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('done', 'pending', 'approved', 'rejected', 'reversed')),
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  reversed_by TEXT REFERENCES users(id),
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO entries_new (
  id, shop_id, type, customer_id, item_id, item_name_snapshot, qty,
  amount_paise, note, payment_mode, expense_category, parent_entry_id,
  status, created_by, approved_by, reversed_by, date, created_at, updated_at
)
SELECT
  id, shop_id, type, customer_id, item_id, item_name_snapshot, qty,
  amount_paise, note, NULL, NULL, NULL,
  status, created_by, approved_by, reversed_by, date, created_at, updated_at
FROM entries;

DROP TABLE entries;
ALTER TABLE entries_new RENAME TO entries;

CREATE INDEX IF NOT EXISTS idx_entries_shop_date ON entries(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_entries_shop_customer ON entries(shop_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_entries_parent ON entries(shop_id, parent_entry_id);

CREATE TABLE IF NOT EXISTS restock_orders (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  supplier_name TEXT NOT NULL,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash_drawer', 'upi', 'supplier_credit')),
  total_amount_paise INTEGER NOT NULL CHECK (total_amount_paise > 0),
  invoice_note TEXT,
  date TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restock_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES restock_orders(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  batch_number TEXT,
  expiry_date TEXT
);

CREATE INDEX IF NOT EXISTS idx_restock_orders_shop_date ON restock_orders(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_restock_order_items_order ON restock_order_items(order_id);
