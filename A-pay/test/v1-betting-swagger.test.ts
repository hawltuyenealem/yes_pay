import assert from 'node:assert';
import { settingsRepository, transactionRepository } from '../src/db/index.js';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const API_KEY = 'test_apikey_ethiopia_88726';

async function runV1Tests() {
  console.log('=== RUNNING V1 BETTING API & SWAGGER INTEGRATION TESTS ===\n');

  // Set default expected receiver settings
  settingsRepository.updateSettings({
    telebirr_receiver_phone: '251988776945',
    deposit_receiver_name: 'Abera Tadesse',
    system_fee_percent: 5.0,
  });

  // Ensure clean test state for test Telebirr tx
  const db = (await import('../src/db/connection.js')).getDatabase();
  db.prepare('DELETE FROM transactions WHERE telebirr_tx_id = ?').run('DJG0VE2QG6');

  // 1. Swagger UI HTML & OpenAPI 3.0 specification
  console.log('1. Testing Swagger UI & OpenAPI Specification Endpoints...');
  const docsRes = await fetch(`${BASE_URL}/docs`);
  assert.strictEqual(docsRes.status, 200, 'Swagger UI (/docs) must return 200');
  const docsHtml = await docsRes.text();
  assert.ok(docsHtml.includes('SwaggerUIBundle'), 'Swagger UI must contain SwaggerUIBundle');
  assert.ok(docsHtml.includes('Yes Pay Ethiopia'), 'Must contain Yes Pay title');

  const openApiRes = await fetch(`${BASE_URL}/api/v1/openapi.json`);
  assert.strictEqual(openApiRes.status, 200, 'OpenAPI JSON must return 200');
  const spec = await openApiRes.json();
  assert.strictEqual(spec.openapi, '3.0.3');
  assert.ok(spec.paths['/deposit']);
  assert.ok(spec.paths['/verify']);
  assert.ok(spec.paths['/withdraw']);
  assert.ok(spec.paths['/transactions/{order_id}']);
  assert.ok(spec.paths['/balance']);
  console.log('✓ Swagger UI (/docs) and OpenAPI 3.0 specification endpoints verified.');

  // 2. Authentication Rejection
  console.log('2. Testing API Key Authentication Guard (Missing / Invalid Key)...');
  const unauthRes = await fetch(`${BASE_URL}/api/v1/deposit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 100, phone_number: '0912345678' }),
  });
  assert.strictEqual(unauthRes.status, 401, 'Request without API key must return 401');

  const badKeyRes = await fetch(`${BASE_URL}/api/v1/deposit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': 'invalid_key_xyz' },
    body: JSON.stringify({ amount: 100, phone_number: '0912345678' }),
  });
  assert.strictEqual(badKeyRes.status, 401, 'Request with bad API key must return 401');
  console.log('✓ API Key guard successfully rejects unauthorized requests (401).');

  // 3. Player Deposit Creation (POST /api/v1/deposit)
  console.log('3. Testing Player Deposit API (POST /api/v1/deposit)...');
  const depositRes = await fetch(`${BASE_URL}/api/v1/deposit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
    },
    body: JSON.stringify({
      amount: 400,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      player_id: 'bet_player_1092',
      customer_name: 'Dawit Kebede',
    }),
  });
  const depositData = await depositRes.json();
  assert.strictEqual(depositRes.status, 201, `Deposit must return 201: ${JSON.stringify(depositData)}`);
  assert.strictEqual(depositData.success, true);
  assert.strictEqual(depositData.status, 'Pending');
  assert.strictEqual(depositData.amount, 400);
  assert.strictEqual(depositData.system_fee, 20); // 5% of 400
  assert.strictEqual(depositData.net_amount, 380);
  assert.strictEqual(depositData.receiver_name, 'Abera Tadesse');
  assert.strictEqual(depositData.receiver_phone_number, '251988776945');
  assert.ok(depositData.instructions.includes('251988776945'));
  assert.ok(depositData.qr_data_url?.startsWith('data:image/png;base64,'));
  const depositOrderId = depositData.order_id;
  console.log(`✓ Deposit created: ${depositOrderId}, 5% Fee: ${depositData.system_fee} ETB, Net: ${depositData.net_amount} ETB.`);

  // 4. Automated Telebirr Receipt Verification (POST /api/v1/verify)
  console.log('4. Testing Telebirr Verification API (POST /api/v1/verify)...');
  const sampleMsg = `Dear Hawltu 
You have transferred ETB 75.00 to Abera Tadesse (2519****6945) on 16/10/2026 17:56:38. Your transaction number is DJG0VE2QG6. The service fee is  ETB 0.87 and  15% VAT on the service fee is ETB 0.13. Your current E-Money Account  balance is ETB 1,777.53. To download your payment information please click this link: https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6.

Thank you for using telebirr
Ethio telecom`;

  const verifyRes = await fetch(`${BASE_URL}/api/v1/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
    },
    body: JSON.stringify({
      transaction_id_or_url: 'https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6',
      message_text: sampleMsg,
    }),
  });
  const verifyData = await verifyRes.json();
  assert.strictEqual(verifyRes.status, 200, `Verify must return 200: ${JSON.stringify(verifyData)}`);
  assert.strictEqual(verifyData.verified, true);
  assert.strictEqual(verifyData.customer_name, 'Hawltu');
  assert.strictEqual(verifyData.amount, 75);
  assert.strictEqual(verifyData.system_fee, 3.75); // 5% of 75
  assert.strictEqual(verifyData.net_amount, 71.25);
  assert.strictEqual(verifyData.telebirr_tx_id, 'DJG0VE2QG6');
  console.log('✓ Receipt verified: Customer Hawltu, Beneficiary Abera Tadesse, 5% fee (3.75 ETB), Net (71.25 ETB).');

  // 5. Duplicate TX ID Prevention
  console.log('5. Testing Duplicate Telebirr Transaction ID Prevention...');
  const dupRes = await fetch(`${BASE_URL}/api/v1/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
    },
    body: JSON.stringify({
      transaction_id_or_url: 'DJG0VE2QG6',
      message_text: sampleMsg,
    }),
  });
  const dupData = await dupRes.json();
  assert.strictEqual(dupRes.status, 400);
  assert.strictEqual(dupData.verified, false);
  console.log('✓ Duplicate Telebirr transaction ID successfully rejected.');

  // 6. Player Cashout / Withdrawal (POST /api/v1/withdraw)
  console.log('6. Testing Player Cashout API (POST /api/v1/withdraw)...');
  const withdrawRes = await fetch(`${BASE_URL}/api/v1/withdraw`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
    },
    body: JSON.stringify({
      amount: 1000,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      player_id: 'bet_player_1092',
      account_name: 'Hawltu Abera',
      notes: 'Winning ticket payout',
    }),
  });
  const withdrawData = await withdrawRes.json();
  assert.strictEqual(withdrawRes.status, 201);
  assert.strictEqual(withdrawData.success, true);
  assert.strictEqual(withdrawData.status, 'Pending');
  assert.strictEqual(withdrawData.amount, 1000);
  assert.strictEqual(withdrawData.system_fee, 50); // 5% of 1000
  assert.strictEqual(withdrawData.net_amount, 950);
  const withdrawOrderId = withdrawData.order_id;
  console.log(`✓ Player cashout created: ${withdrawOrderId}, 5% Fee: ${withdrawData.system_fee} ETB, Net: ${withdrawData.net_amount} ETB.`);

  // 7. Transaction Query (GET /api/v1/transactions/:order_id)
  console.log('7. Testing Transaction Query API (GET /api/v1/transactions/:order_id)...');
  const queryRes = await fetch(`${BASE_URL}/api/v1/transactions/${depositOrderId}`, {
    headers: { 'X-API-Key': API_KEY },
  });
  const queryData = await queryRes.json();
  assert.strictEqual(queryRes.status, 200);
  assert.strictEqual(queryData.success, true);
  assert.strictEqual(queryData.transaction.order_id, depositOrderId);
  assert.strictEqual(queryData.transaction.amount, 400);
  assert.strictEqual(queryData.transaction.system_fee, 20);
  assert.strictEqual(queryData.transaction.net_amount, 380);
  console.log('✓ Transaction details retrieved with exact 5% fee and net amounts.');

  // 8. Account Balance & Fee Summary (GET /api/v1/balance)
  console.log('8. Testing Balance API (GET /api/v1/balance)...');
  const balRes = await fetch(`${BASE_URL}/api/v1/balance`, {
    headers: { 'X-API-Key': API_KEY },
  });
  const balData = await balRes.json();
  assert.strictEqual(balRes.status, 200);
  assert.strictEqual(balData.currency, 'ETB');
  assert.strictEqual(balData.system_fee_percent, 5.0);
  assert.ok(typeof balData.total_volume_etb === 'number');
  assert.ok(typeof balData.total_system_fee_etb === 'number');
  console.log(`✓ Balance queried: Volume=${balData.total_volume_etb} ETB, System Fee=${balData.total_system_fee_etb} ETB.`);

  // 9. Payment Systems Info (GET /api/v1/payment-systems)
  console.log('9. Testing Payment Systems API (GET /api/v1/payment-systems)...');
  const systemsRes = await fetch(`${BASE_URL}/api/v1/payment-systems`);
  const systemsData = await systemsRes.json();
  assert.strictEqual(systemsRes.status, 200);
  assert.strictEqual(systemsData.success, true);
  assert.ok(Array.isArray(systemsData.payment_systems));
  assert.ok(systemsData.payment_systems.some((s: any) => s.code === 'telebirr_fast_p2p'));
  assert.ok(systemsData.payment_systems.some((s: any) => s.code === 'cbebirr_p2p'));
  console.log('✓ Payment systems returned Telebirr and CBE Birr rails.');

  console.log('\n🎉 ALL 9 V1 BETTING API & SWAGGER TESTS PASSED PERFECTLY!\n');
}

runV1Tests().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
