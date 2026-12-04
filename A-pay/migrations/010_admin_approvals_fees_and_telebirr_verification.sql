-- Migration 010: Manual Approvals, 5% System Fees, and Telebirr Receipt Verification

-- 1. Add fee and approval tracking columns to transactions table
ALTER TABLE transactions ADD COLUMN system_fee REAL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN net_amount REAL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN fee_rate REAL DEFAULT 0.05;
ALTER TABLE transactions ADD COLUMN customer_name TEXT;
ALTER TABLE transactions ADD COLUMN approved_by TEXT;
ALTER TABLE transactions ADD COLUMN approved_at INTEGER;
ALTER TABLE transactions ADD COLUMN telebirr_tx_id TEXT;
ALTER TABLE transactions ADD COLUMN telebirr_receipt_url TEXT;
ALTER TABLE transactions ADD COLUMN rejection_reason TEXT;

-- 2. Add deposit receiver name and system fee percentage to settings
ALTER TABLE merchant_settings ADD COLUMN deposit_receiver_name TEXT DEFAULT 'Abera Tadesse';
ALTER TABLE merchant_settings ADD COLUMN system_fee_percent REAL DEFAULT 5.0;

-- 3. Update default merchant settings with Abera Tadesse and 251988776945 (matches 2519****6945)
UPDATE merchant_settings
SET 
  telebirr_receiver_phone = '251988776945',
  deposit_receiver_name = 'Abera Tadesse',
  system_fee_percent = 5.0,
  updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE id = 'default_settings';

-- 4. Backfill existing transactions with 5% system fee
UPDATE transactions
SET 
  system_fee = ROUND(amount * 0.05, 2),
  net_amount = ROUND(amount * 0.95, 2),
  fee_rate = 0.05
WHERE system_fee IS NULL OR system_fee = 0;

-- 5. Create performance indices
CREATE INDEX IF NOT EXISTS idx_tx_telebirr_tx_id ON transactions(telebirr_tx_id);
CREATE INDEX IF NOT EXISTS idx_tx_type_status ON transactions(type, status);
