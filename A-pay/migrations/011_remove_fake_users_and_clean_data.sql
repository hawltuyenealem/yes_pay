-- Migration 011: Remove Fake Users and Clear Test Transactions
-- Keeps only Admin (admin@yespay.et / admin@a-pay.et) and default dummy merchant (merchant@yespay.et)

DELETE FROM users 
WHERE id IN ('usr_merch_003', 'usr_merch_004', 'usr_merch_005', 'usr_merch_006')
   OR email LIKE '%@lucycoffee.et'
   OR email LIKE '%@shegerelectronics.et'
   OR email LIKE '%@entotoretail.et'
   OR email LIKE '%@finfinnetours.et'
   OR email LIKE '%@habeshacrafts.et';

DELETE FROM transactions;
DELETE FROM webhook_logs;
DELETE FROM sessions;
