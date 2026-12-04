-- Migration 005: Cryptographic Webhook Logs Table

CREATE TABLE IF NOT EXISTS webhook_logs (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  access_key TEXT NOT NULL,
  signature TEXT NOT NULL,
  signature_valid INTEGER NOT NULL,
  transactions_count INTEGER NOT NULL,
  raw_payload TEXT NOT NULL,
  received_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_order_id ON webhook_logs(order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_received_at ON webhook_logs(received_at DESC);
