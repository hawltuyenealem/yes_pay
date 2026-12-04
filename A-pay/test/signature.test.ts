import assert from 'node:assert';
import crypto from 'node:crypto';
import { APaySignature } from '../src/apay/signature.js';
import { APayClient } from '../src/apay/client.js';
import type { PostbackTransaction } from '../src/apay/types.js';

console.log('--- RUNNING YES PAY ETHIOPIAN INTEGRATION TESTS ---');

// Test 1: Signature generation matching Yes Pay documentation
{
  const accessKey = 'mrOYReXJphqo7lkL';
  const privateKey = 'sec_key_sample_7493a8e91';
  const sampleTransactions: PostbackTransaction[] = [
    {
      order_id: '7fa13dbc3b79e05e',
      status: 'Success',
      amount: 500,
      currency: 'ETB',
      payment_system: 'cbebirr_p2p',
      custom_transaction_id: 'tx_12345',
      custom_user_id: 'user_eth_01',
      created_at: 1665731710,
    },
  ];

  // Manual computation per doc
  const jsonString = JSON.stringify(sampleTransactions);
  const md5Part = crypto.createHash('md5').update(jsonString, 'utf8').digest('hex');
  const expectedSha1 = crypto
    .createHash('sha1')
    .update(`${accessKey}${privateKey}${md5Part}`, 'utf8')
    .digest('hex');

  const generatedSignature = APaySignature.generateSignature(
    accessKey,
    privateKey,
    sampleTransactions
  );

  assert.strictEqual(
    generatedSignature,
    expectedSha1,
    'Generated signature must match manual SHA1-MD5 calculation'
  );

  const verification = APaySignature.verifySignature(
    generatedSignature,
    accessKey,
    privateKey,
    sampleTransactions
  );
  assert.strictEqual(verification.valid, true, 'Verification of valid signature must succeed');

  const tampered = APaySignature.verifySignature(
    'invalid_signature_hex_1234567890abcdef',
    accessKey,
    privateKey,
    sampleTransactions
  );
  assert.strictEqual(tampered.valid, false, 'Verification of tampered signature must fail');

  console.log('✓ Test 1 Passed: Signature generation & verification strictly matches Yes Pay specs.');
}

// Test 2: APayClient Direct Deposit for Telebirr and CBE Birr
async function testClientDirectDeposits() {
  const client = new APayClient({
    apiKey: 'test_key',
    projectId: 10842,
    accessKey: 'mrOYReXJphqo7lkL',
    privateKey: 'sec_key_sample_7493a8e91',
    useMockSandbox: true,
  });

  // Query systems
  const systems = await client.getPaymentSystemsInfo();
  assert.strictEqual(systems.success, true);
  assert.ok(
    systems.payment_systems?.some((s) => s.name === 'telebirr_fast_p2p'),
    'telebirr_fast_p2p must be present'
  );
  assert.ok(
    systems.payment_systems?.some((s) => s.name === 'cbebirr_p2p'),
    'cbebirr_p2p must be present'
  );
  console.log('✓ Test 2 Passed: Ethiopian payment systems queried successfully.');

  // Test Telebirr deposit
  const telebirrDeposit = await client.createDeposit({
    amount: 250,
    currency: 'ETB',
    payment_system: 'telebirr_fast_p2p',
    custom_user_id: 'user_01',
    data: { phone_number: '251912345678' },
  });

  assert.strictEqual(telebirrDeposit.success, true);
  assert.strictEqual(telebirrDeposit.status, 'Pending');
  assert.ok(telebirrDeposit.order_id.length > 0);
  assert.ok(
    (telebirrDeposit.data as { receiver_phone_number?: string })?.receiver_phone_number,
    'Telebirr deposit must return receiver_phone_number'
  );
  console.log('✓ Test 3 Passed: Telebirr Direct Deposit created successfully.');

  // Test CBE Birr deposit
  const cbebirrDeposit = await client.createDeposit({
    amount: 500,
    currency: 'ETB',
    payment_system: 'cbebirr_p2p',
    custom_user_id: 'user_02',
    data: { phone_number: '251912345678' },
  });

  assert.strictEqual(cbebirrDeposit.success, true);
  assert.strictEqual(cbebirrDeposit.status, 'Pending');
  assert.ok(
    (cbebirrDeposit.data as { paymentpage_url?: string })?.paymentpage_url,
    'CBE Birr deposit must return USSD deeplink'
  );
  assert.ok(
    (cbebirrDeposit.data as { qr_code?: string })?.qr_code,
    'CBE Birr deposit must return qr_code payload'
  );
  console.log('✓ Test 4 Passed: CBE Birr Direct Deposit created with USSD & QR payload.');

  // Test Payout (Withdrawal)
  const payout = await client.createWithdrawal({
    amount: 300,
    currency: 'ETB',
    payment_system: 'telebirr_fast_p2p',
    custom_user_id: 'user_03',
    data: { phone_number: '251912345678' },
  });

  assert.strictEqual(payout.success, true);
  assert.strictEqual(payout.status, 'Pending');
  console.log('✓ Test 5 Passed: Telebirr Payout (Withdrawal) created successfully.');

  // Test Hosted Payment Page
  const hosted = await client.createPaymentPage({
    payment_system: ['telebirr_fast_p2p', 'cbebirr_p2p'],
    buttons: [50, 100, 200, 500],
    return_url: 'http://localhost:3000/?status=return',
  });

  assert.strictEqual(hosted.success, true);
  assert.ok(hosted.url?.includes('pay?token='), 'Hosted page returns valid checkout URL');
  console.log('✓ Test 6 Passed: Hosted Payment Page link created successfully.');

  console.log('\n🎉 ALL 6 INTEGRATION TESTS PASSED SUCCESSFULLY!\n');
}

testClientDirectDeposits().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
