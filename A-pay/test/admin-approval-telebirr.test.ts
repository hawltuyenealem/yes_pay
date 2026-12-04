import assert from 'node:assert';
import { TelebirrVerifier } from '../src/apay/telebirr-verifier.js';
import { transactionRepository, settingsRepository, userRepository } from '../src/db/index.js';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function runTests() {
  console.log('=== RUNNING TELEBIRR VERIFICATION & ADMIN APPROVAL TESTS ===\n');

  // Configure settings for Telebirr deposit verification
  settingsRepository.updateSettings({
    telebirr_receiver_phone: '251988776945',
    deposit_receiver_name: 'Abera Tadesse',
    system_fee_percent: 5.0,
  });

  // Ensure clean state for test Telebirr transaction
  const db = (await import('../src/db/connection.js')).getDatabase();
  db.prepare('DELETE FROM transactions WHERE telebirr_tx_id = ?').run('DJG0VE2QG6');

  // Test 1: Unit Test TelebirrVerifier SMS parsing
  console.log('1. Testing Telebirr SMS Message Parser...');
  const sampleMessage = `Dear Hawltu 
You have transferred ETB 75.00 to Abera Tadesse (2519****6945) on 16/10/2026 17:56:38. Your transaction number is DJG0VE2QG6. The service fee is  ETB 0.87 and  15% VAT on the service fee is ETB 0.13. Your current E-Money Account  balance is ETB 1,777.53. To download your payment information please click this link: https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6.

Thank you for using telebirr
Ethio telecom`;

  const parsed = TelebirrVerifier.parseSmsMessage(sampleMessage);
  assert.strictEqual(parsed.customer_name, 'Hawltu', 'Customer name must be parsed as Hawltu');
  assert.strictEqual(parsed.amount, 75.0, 'Amount must be parsed as 75.0 ETB');
  assert.strictEqual(parsed.receiver_name, 'Abera Tadesse', 'Receiver name must be Abera Tadesse');
  assert.strictEqual(parsed.receiver_phone, '2519****6945', 'Receiver phone must be 2519****6945');
  assert.strictEqual(parsed.transaction_number, 'DJG0VE2QG6', 'Transaction number must be DJG0VE2QG6');
  assert.strictEqual(parsed.receipt_url, 'https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6', 'Receipt URL must match');
  console.log('✓ Successfully parsed customer name (Hawltu), amount (75 ETB), receiver (Abera Tadesse), masked phone (2519****6945), and tx number (DJG0VE2QG6).');

  // Test 2: Masked phone matching
  console.log('2. Testing Masked Phone Number Matcher...');
  assert.strictEqual(
    TelebirrVerifier.matchesMaskedPhone('251988776945', '2519****6945'),
    true,
    '251988776945 should match 2519****6945'
  );
  assert.strictEqual(
    TelebirrVerifier.matchesMaskedPhone('0988776945', '2519****6945'),
    true,
    '0988776945 normalized should match 2519****6945'
  );
  assert.strictEqual(
    TelebirrVerifier.matchesMaskedPhone('251911223344', '2519****6945'),
    false,
    'Non-matching phone should be rejected'
  );
  console.log('✓ Masked phone matcher accurately validated pattern.');

  // Test 3: Verification logic and 5% fee calculation
  console.log('3. Testing 5% System Fee Calculation...');
  const verifyRes = TelebirrVerifier.verifyDeposit({
    transactionIdOrUrl: 'https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6',
    messageText: sampleMessage,
    expectedReceiverName: 'Abera Tadesse',
    expectedReceiverPhone: '251988776945',
    expectedAmount: 75.0,
    systemFeePercent: 5.0,
  });

  assert.strictEqual(verifyRes.verified, true, 'Verification should succeed');
  assert.strictEqual(verifyRes.customer_name, 'Hawltu', 'Customer name must be Hawltu');
  assert.strictEqual(verifyRes.amount, 75, 'Gross amount must be 75');
  assert.strictEqual(verifyRes.system_fee, 3.75, '5% of 75 ETB must be 3.75 ETB');
  assert.strictEqual(verifyRes.net_amount, 71.25, 'Net amount must be 71.25 ETB');
  console.log('✓ 5% System Fee (3.75 ETB) and Net Amount (71.25 ETB) verified.');

  // Test 4: Mismatch detection
  console.log('4. Testing Verification Mismatch Detection...');
  const nameMismatch = TelebirrVerifier.verifyDeposit({
    transactionIdOrUrl: 'DJG0VE2QG6',
    messageText: sampleMessage,
    expectedReceiverName: 'Different Person',
    expectedReceiverPhone: '251988776945',
    expectedAmount: 75.0,
  });
  assert.strictEqual(nameMismatch.verified, false, 'Name mismatch must fail');

  const amountMismatch = TelebirrVerifier.verifyDeposit({
    transactionIdOrUrl: 'DJG0VE2QG6',
    messageText: sampleMessage,
    expectedReceiverName: 'Abera Tadesse',
    expectedReceiverPhone: '251988776945',
    expectedAmount: 500.0,
  });
  assert.strictEqual(amountMismatch.verified, false, 'Amount mismatch must fail');
  console.log('✓ Verification correctly rejects name and amount mismatches.');

  // Test 5: End-to-end API test with server
  console.log('5. Testing API Endpoint: POST /api/deposit/verify-telebirr...');
  const apiVerifyRes = await fetch(`${BASE_URL}/api/deposit/verify-telebirr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transaction_id_or_url: 'https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6',
      message_text: sampleMessage,
    }),
  });

  const apiVerifyData = await apiVerifyRes.json();
  assert.strictEqual(apiVerifyRes.status, 200, `Expected 200, got ${apiVerifyRes.status}: ${JSON.stringify(apiVerifyData)}`);
  assert.strictEqual(apiVerifyData.verified, true);
  assert.strictEqual(apiVerifyData.customer_name, 'Hawltu', 'API must return customer name as Hawltu');
  assert.strictEqual(apiVerifyData.amount, 75);
  assert.strictEqual(apiVerifyData.system_fee, 3.75);
  assert.strictEqual(apiVerifyData.net_amount, 71.25);
  console.log('✓ API verified Telebirr receipt, returned customer Hawltu and 5% fee.');

  // Test 6: Duplicate Transaction ID Prevention
  console.log('6. Testing Duplicate Telebirr Transaction ID Prevention...');
  const duplicateRes = await fetch(`${BASE_URL}/api/deposit/verify-telebirr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transaction_id_or_url: 'DJG0VE2QG6',
      message_text: sampleMessage,
    }),
  });
  const duplicateData = await duplicateRes.json();
  assert.strictEqual(duplicateRes.status, 400, 'Duplicate submission must be rejected with 400');
  assert.strictEqual(duplicateData.verified, false, 'Duplicate verification must be false');
  console.log('✓ Duplicate Telebirr transaction ID successfully rejected.');

  // Test 7: Merchant Login and Withdrawal Request (POST /api/withdraw)
  console.log('7. Testing Merchant Withdrawal Request (POST /api/withdraw)...');
  const merchantLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'merchant@yespay.et', password: 'merchant123' }),
  });
  const { token: merchantToken } = await merchantLoginRes.json();

  const withdrawRes = await fetch(`${BASE_URL}/api/withdraw`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${merchantToken}`,
    },
    body: JSON.stringify({
      amount: 1000,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
    }),
  });
  const withdrawData = await withdrawRes.json();
  assert.strictEqual(withdrawRes.status, 201, `Withdrawal request should be 201: ${JSON.stringify(withdrawData)}`);
  assert.strictEqual(withdrawData.status, 'Pending', 'Withdrawal must start in Pending status');
  assert.strictEqual(withdrawData.amount, 1000, 'Amount must be 1000 ETB');
  assert.strictEqual(withdrawData.system_fee, 50, '5% fee on 1000 ETB must be 50 ETB');
  assert.strictEqual(withdrawData.net_amount, 950, 'Net amount must be 950 ETB');
  console.log('✓ Merchant withdrawal request created in Pending status with 5% fee (50 ETB).');

  // Test 8: Non-admin cannot approve transactions
  console.log('8. Testing Role Restriction: Merchant cannot approve transactions...');
  const merchantApproveRes = await fetch(`${BASE_URL}/api/admin/transactions/${withdrawData.order_id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  assert.strictEqual(merchantApproveRes.status, 403, 'Merchant must receive 403 when trying to approve');
  console.log('✓ Merchant forbidden from admin approval endpoint.');

  // Test 9: Admin Manual Approval (POST /api/admin/transactions/:orderId/approve)
  console.log('9. Testing Admin Manual Approval...');
  const adminLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@yespay.et', password: 'admin123' }),
  });
  const { token: adminToken } = await adminLoginRes.json();

  const adminApproveRes = await fetch(`${BASE_URL}/api/admin/transactions/${withdrawData.order_id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminApproveData = await adminApproveRes.json();
  assert.strictEqual(adminApproveRes.status, 200, `Admin approval must succeed: ${JSON.stringify(adminApproveData)}`);
  assert.strictEqual(adminApproveData.transaction.status, 'Success', 'Status must be updated to Success');
  assert.strictEqual(adminApproveData.transaction.system_fee, 50, '5% fee must be persisted');
  console.log('✓ Admin successfully approved withdrawal manually.');

  // Test 10: Admin Manual Rejection (POST /api/admin/transactions/:orderId/reject)
  console.log('10. Testing Admin Manual Rejection...');
  const withdraw2Res = await fetch(`${BASE_URL}/api/withdraw`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${merchantToken}`,
    },
    body: JSON.stringify({
      amount: 200,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
    }),
  });
  const withdraw2Data = await withdraw2Res.json();

  const adminRejectRes = await fetch(`${BASE_URL}/api/admin/transactions/${withdraw2Data.order_id}/reject`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ reason: 'Insufficient merchant balance' }),
  });
  const adminRejectData = await adminRejectRes.json();
  assert.strictEqual(adminRejectRes.status, 200, 'Admin rejection should succeed');
  assert.strictEqual(adminRejectData.transaction.status, 'Rejected');
  assert.strictEqual(adminRejectData.transaction.rejection_reason, 'Insufficient merchant balance');
  console.log('✓ Admin successfully rejected transaction with reason.');

  // Test 11: Merchant ledger scoping (Merchant only sees their deposits/withdraws/client transactions)
  console.log('11. Testing Merchant Transaction Isolation...');
  const merchantTxRes = await fetch(`${BASE_URL}/api/transactions`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  const merchantTxData = await merchantTxRes.json();
  assert.ok(Array.isArray(merchantTxData.transactions));
  // Every transaction visible to merchant must belong to their merchant_id
  for (const tx of merchantTxData.transactions) {
    assert.strictEqual(tx.merchant_id, 'usr_merch_002', 'Merchant must only see transactions for their store');
  }
  console.log(`✓ Merchant transactions ledger strictly scoped (${merchantTxData.transactions.length} orders).`);

  console.log('\n🎉 ALL 11 TELEBIRR VERIFICATION & APPROVAL TESTS PASSED!\n');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
