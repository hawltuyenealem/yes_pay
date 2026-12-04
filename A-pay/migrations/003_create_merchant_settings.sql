-- Migration 003: Merchant Settings Configuration Table

CREATE TABLE IF NOT EXISTS merchant_settings (
  id TEXT PRIMARY KEY,
  telebirr_receiver_phone TEXT NOT NULL,
  cbebirr_receiver_phone TEXT NOT NULL,
  cbebirr_ussd_code TEXT NOT NULL,
  api_key TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  access_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  webhook_url TEXT NOT NULL,
  use_mock_sandbox INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
