-- Migration 007: Merchant Management and Multi-Merchant Support
-- Adds merchant_id relation and indexing for multi-tenant isolation.

ALTER TABLE transactions ADD COLUMN merchant_id TEXT;
CREATE INDEX IF NOT EXISTS idx_tx_merchant_id ON transactions(merchant_id);

-- Backfill any existing test transactions to default merchant
UPDATE transactions SET merchant_id = 'usr_merch_002' WHERE merchant_id IS NULL;
