-- Voice Agent API configuration, Payment Gateway / UPI sync settings, and normalized Payment Transactions

CREATE TABLE IF NOT EXISTS voice_integrations (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'gemini' CHECK (provider IN ('gemini', 'openai', 'custom')),
  agent_id TEXT NOT NULL DEFAULT '',
  api_endpoint TEXT NOT NULL DEFAULT '',
  encrypted_api_key TEXT,
  key_hint TEXT,
  connection_status TEXT NOT NULL DEFAULT 'disconnected' CHECK (connection_status IN ('connected', 'disconnected', 'invalid_key')),
  last_tested_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_integrations (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'csv_import' CHECK (provider IN ('razorpay', 'google_pay_business', 'upi_gateway', 'csv_import')),
  merchant_id TEXT NOT NULL DEFAULT '',
  api_endpoint TEXT NOT NULL DEFAULT '',
  encrypted_api_key TEXT,
  encrypted_api_secret TEXT,
  encrypted_webhook_secret TEXT,
  key_hint TEXT,
  auto_sync_enabled INTEGER NOT NULL DEFAULT 0,
  sync_interval_minutes INTEGER NOT NULL DEFAULT 15,
  connection_status TEXT NOT NULL DEFAULT 'disconnected' CHECK (connection_status IN ('connected', 'disconnected', 'invalid_key', 'unsupported_direct')),
  last_sync_at TEXT,
  last_sync_error TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  external_txn_id TEXT,
  reference_number TEXT,
  source TEXT NOT NULL CHECK (source IN ('manual', 'razorpay', 'google_pay_business', 'upi_gateway', 'csv_import', 'webhook')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'upi', 'other_digital')),
  upi_app TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'pending', 'cancelled', 'refunded')),
  txn_timestamp TEXT NOT NULL,
  date TEXT NOT NULL,
  linked_entry_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
  customer_name TEXT,
  note TEXT,
  raw_payload_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(shop_id, external_txn_id)
);

CREATE INDEX IF NOT EXISTS idx_pay_txn_shop_date ON payment_transactions(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_pay_txn_shop_status ON payment_transactions(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_pay_txn_shop_ref ON payment_transactions(shop_id, reference_number);
