-- Migration 004: Ethiopian Transactions Ledger Table

CREATE TABLE IF NOT EXISTS transactions (
  order_id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('deposit', 'withdrawal', 'hosted')),
  payment_system TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  customer_phone TEXT,
  receiver_phone TEXT,
  status TEXT NOT NULL CHECK(status IN ('Pending', 'Success', 'Failed', 'Rejected')),
  custom_transaction_id TEXT NOT NULL,
  custom_user_id TEXT NOT NULL,
  ussd_code TEXT,
  qr_data_url TEXT,
  paymentpage_url TEXT,
  webhook_received_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_tx_payment_system ON transactions(payment_system);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);
CREATE INDEX IF NOT EXISTS idx_tx_created_at ON transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_customer_phone ON transactions(customer_phone);
CREATE INDEX IF NOT EXISTS idx_tx_receiver_phone ON transactions(receiver_phone);
CREATE INDEX IF NOT EXISTS idx_tx_custom_id ON transactions(custom_transaction_id);
