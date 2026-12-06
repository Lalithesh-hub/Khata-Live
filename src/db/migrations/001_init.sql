-- Khata Live initial relational schema (money stored strictly as integer paise)

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('grocery', 'tailoring', 'hardware', 'pharmacy', 'other')),
  owner_mobile TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'cashier')),
  active INTEGER NOT NULL DEFAULT 1,
  pin_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'cashier')),
  PRIMARY KEY (user_id, shop_id)
);

CREATE TABLE IF NOT EXISTS shop_settings (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  whatsapp TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  qr_url TEXT,
  supplier_name TEXT NOT NULL DEFAULT '',
  supplier_whatsapp TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  unit TEXT NOT NULL,
  price_paise INTEGER,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  alert_level INTEGER NOT NULL DEFAULT 5 CHECK (alert_level >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  credit_limit_paise INTEGER,
  balance_paise INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(shop_id, mobile)
);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('cash_sale', 'upi_sale', 'credit_sale', 'payment_received')),
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT,
  qty INTEGER,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('done', 'pending', 'approved', 'rejected', 'reversed')),
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  reversed_by TEXT REFERENCES users(id),
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS day_closes (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  opening_cash_paise INTEGER NOT NULL,
  expected_cash_paise INTEGER NOT NULL,
  counted_cash_paise INTEGER NOT NULL,
  variance_paise INTEGER NOT NULL,
  notes_json TEXT NOT NULL,
  coins_paise INTEGER NOT NULL DEFAULT 0,
  locked_by TEXT NOT NULL REFERENCES users(id),
  locked_at TEXT NOT NULL,
  UNIQUE(shop_id, date)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_shop_date ON entries(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_entries_shop_customer ON entries(shop_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_items_shop ON items(shop_id);
CREATE INDEX IF NOT EXISTS idx_customers_shop ON customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_audit_shop_created ON audit_log(shop_id, created_at);
