import assert from 'node:assert';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function runMerchantPortalTests() {
  console.log('=== STARTING MERCHANT PORTAL INTEGRATION TESTS ===');
  console.log(`Target Server: ${BASE_URL}\n`);

  // 1. Test Login with Demo Admin
  console.log('1. Testing Merchant Login (admin@yespay.et)...');
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@yespay.et', password: 'admin123' }),
  });
  const loginData = await loginRes.json();
  assert.strictEqual(loginRes.status, 200, 'Login status must be 200');
  assert.strictEqual(loginData.success, true, 'Login must succeed');
  assert.ok(loginData.token, 'Must return session token');
  assert.strictEqual(loginData.user.email, 'admin@yespay.et');
  const token = loginData.token;
  console.log('✓ Merchant Login successful, token acquired.');

  console.log('1a. Testing protected API routes reject unauthenticated requests...');
  for (const path of ['/api/settings', '/api/stats', '/api/transactions', '/api/transactions/export/csv']) {
    const protectedRes = await fetch(`${BASE_URL}${path}`);
    assert.strictEqual(protectedRes.status, 401, `${path} must require authentication`);
  }
  const unauthDepositRes = await fetch(`${BASE_URL}/api/deposit/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 100, payment_system: 'telebirr_fast_p2p', phone_number: '0912345678' }),
  });
  assert.strictEqual(unauthDepositRes.status, 401);
  const unauthPayoutRes = await fetch(`${BASE_URL}/api/payout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 100, phone_number: '0912345678' }),
  });
  assert.strictEqual(unauthPayoutRes.status, 401);
  const unauthStatusRes = await fetch(`${BASE_URL}/api/deposit/test-order`);
  assert.strictEqual(unauthStatusRes.status, 401);
  const unauthActivationRes = await fetch(`${BASE_URL}/api/deposit/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: 'test-order', key: 'test-key' }),
  });
  assert.strictEqual(unauthActivationRes.status, 401);
  const unauthSimulationRes = await fetch(`${BASE_URL}/api/webhook/simulate-callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: 'test-order', status: 'Success' }),
  });
  assert.strictEqual(unauthSimulationRes.status, 401);
  console.log('✓ Sensitive reads, deposits, and payouts require a valid session.');

  console.log('1b. Testing configured CORS origins...');
  const allowedOriginRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}`, Origin: 'http://localhost:5173' },
  });
  assert.strictEqual(allowedOriginRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const blockedOriginRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}`, Origin: 'https://attacker.example' },
  });
  assert.strictEqual(blockedOriginRes.headers.get('access-control-allow-origin'), null);
  console.log('✓ CORS allows the local frontend and omits access for untrusted origins.');

  // 2. Test Auth Session Check
  console.log('2. Testing Session Validation (/api/auth/me)...');
  const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const meData = await meRes.json();
  assert.strictEqual(meRes.status, 200);
  assert.strictEqual(meData.user.name, 'admin');
  console.log('✓ Session verified for:', meData.user.name);

  // 3. Test Invalid Credentials
  console.log('3. Testing Invalid Credentials Handling...');
  const invalidLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@yespay.et', password: 'wrongpassword' }),
  });
  assert.strictEqual(invalidLoginRes.status, 401, 'Wrong password must return 401');
  console.log('✓ Invalid credentials properly rejected (401).');

  // 4. Update Merchant Settings (Configurable Receiver Phone Numbers)
  console.log('4. Testing Configurable Receiver Phone Settings (PUT /api/settings)...');
  const customTelebirrPhone = '251911998877';
  const customCbeWallet = '922334455';
  const customUssd = '*847#';

  const updateSettingsRes = await fetch(`${BASE_URL}/api/settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      telebirr_receiver_phone: customTelebirrPhone,
      cbebirr_receiver_phone: customCbeWallet,
      cbebirr_ussd_code: customUssd,
    }),
  });
  const updateSettingsData = await updateSettingsRes.json();
  assert.strictEqual(updateSettingsRes.status, 200);
  assert.strictEqual(updateSettingsData.settings.telebirr_receiver_phone, customTelebirrPhone);
  assert.strictEqual(updateSettingsData.settings.cbebirr_receiver_phone, customCbeWallet);
  assert.strictEqual('api_key' in updateSettingsData.settings, false);
  assert.strictEqual('access_key' in updateSettingsData.settings, false);
  assert.strictEqual('private_key' in updateSettingsData.settings, false);
  console.log(`✓ Receiver settings updated: Telebirr=${customTelebirrPhone}, CBE Birr=${customCbeWallet}`);

  // 5. Test Direct Deposit with Telebirr using customized receiver phone
  console.log('5. Testing Telebirr Direct Deposit with updated receiver phone...');
  const tbDepositRes = await fetch(`${BASE_URL}/api/deposit/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      amount: 750,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      custom_user_id: 'test_user_tb_01',
    }),
  });
  const tbDepositData = await tbDepositRes.json();
  assert.strictEqual(tbDepositRes.status, 200);
  assert.ok(tbDepositData.order_id);
  assert.strictEqual(tbDepositData.data.receiver_phone_number, customTelebirrPhone);
  assert.ok(tbDepositData.instructions.includes(customTelebirrPhone));
  const tbOrderId = tbDepositData.order_id;
  console.log(`✓ Telebirr deposit created (Order: ${tbOrderId}), returned configured receiver phone: ${tbDepositData.data.receiver_phone_number}`);

  // 6. Test Direct Deposit with CBE Birr using customized receiver wallet
  console.log('6. Testing CBE Birr Direct Deposit with updated receiver wallet...');
  const cbeDepositRes = await fetch(`${BASE_URL}/api/deposit/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      amount: 1200,
      payment_system: 'cbebirr_p2p',
      phone_number: '0922334455',
      custom_user_id: 'test_user_cbe_02',
    }),
  });
  const cbeDepositData = await cbeDepositRes.json();
  assert.strictEqual(cbeDepositRes.status, 200);
  assert.ok(cbeDepositData.order_id);
  assert.strictEqual(cbeDepositData.data.phone_number, customCbeWallet);
  assert.ok(cbeDepositData.instructions.includes(customCbeWallet));
  const cbeOrderId = cbeDepositData.order_id;
  console.log(`✓ CBE Birr deposit created (Order: ${cbeOrderId}), returned configured receiver wallet: ${cbeDepositData.data.phone_number}`);

  // 7. Test Transactions Listing & Filters
  console.log('7. Testing Transactions Ledger & Filters (GET /api/transactions)...');
  const txsRes = await fetch(`${BASE_URL}/api/transactions?status=All&system=All`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const txsData = await txsRes.json();
  assert.strictEqual(txsRes.status, 200);
  assert.ok(Array.isArray(txsData.transactions));
  const foundTb = txsData.transactions.find((t: any) => t.order_id === tbOrderId);
  const foundCbe = txsData.transactions.find((t: any) => t.order_id === cbeOrderId);
  assert.ok(foundTb, 'Telebirr transaction must exist in ledger');
  assert.ok(foundCbe, 'CBE Birr transaction must exist in ledger');
  assert.strictEqual(foundTb.receiver_phone_number, customTelebirrPhone);
  assert.strictEqual(foundCbe.receiver_phone_number, customCbeWallet);
  console.log(`✓ Ledger contains both orders with configured receiver numbers (Total: ${txsData.transactions.length})`);

  // 8. Test Search Filter
  console.log('8. Testing Search Filter (search by custom receiver phone)...');
  const searchRes = await fetch(`${BASE_URL}/api/transactions?search=${customTelebirrPhone}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const searchData = await searchRes.json();
  assert.strictEqual(searchRes.status, 200);
  assert.ok(searchData.transactions.some((t: any) => t.order_id === tbOrderId));
  console.log('✓ Search query matching receiver phone returned expected record.');

  // 9. Test Single Transaction Detail (GET /api/transactions/:orderId)
  console.log('9. Testing Single Transaction Detail metadata...');
  const detailRes = await fetch(`${BASE_URL}/api/transactions/${tbOrderId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const detailData = await detailRes.json();
  assert.strictEqual(detailRes.status, 200);
  assert.strictEqual(detailData.transaction.order_id, tbOrderId);
  assert.strictEqual(detailData.transaction.receiver_phone_number, customTelebirrPhone);
  console.log('✓ Transaction details retrieved with receiver phone number.');

  // 10. Simulate Webhook Callback & Postback Verification
  console.log('10. Testing Signed Postback Simulator...');
  const simRes = await fetch(`${BASE_URL}/api/webhook/simulate-callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ order_id: tbOrderId, status: 'Success' }),
  });
  const simData = await simRes.json();
  assert.strictEqual(simRes.status, 200);
  assert.strictEqual(simData.success, true);
  assert.ok(simData.responseStatus.includes('"status":"OK"'), 'Yes Pay postback receiver must return status OK');
  console.log('✓ Signed postback dispatched and verified; server returned {"status":"OK"}.');

  // Verify status updated in ledger
  const postSimDetailRes = await fetch(`${BASE_URL}/api/transactions/${tbOrderId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const postSimDetail = await postSimDetailRes.json();
  assert.strictEqual(postSimDetail.transaction.status, 'Success');
  console.log('✓ Transaction status updated to Success in ledger.');

  // 11. Test Stats Endpoint
  console.log('11. Testing Merchant Stats Overview (GET /api/stats)...');
  const statsRes = await fetch(`${BASE_URL}/api/stats`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const statsData = await statsRes.json();
  assert.strictEqual(statsRes.status, 200);
  assert.ok(statsData.stats.total_volume_etb >= 750);
  assert.ok(statsData.stats.successful_transactions >= 1);
  console.log(`✓ Merchant Stats: Total Volume=${statsData.stats.total_volume_etb} ETB, Success Rate=${statsData.stats.success_rate}%`);

  // 12. Test CSV Export
  console.log('12. Testing CSV Export (GET /api/transactions/export/csv)...');
  const csvRes = await fetch(`${BASE_URL}/api/transactions/export/csv`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.strictEqual(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('Order ID,Merchant,Type,Payment System,Amount (ETB)'));
  assert.ok(csvText.includes(tbOrderId));
  assert.ok(csvText.includes(customTelebirrPhone));
  console.log('✓ CSV export generated successfully with order records and receiver phone numbers.');

  // 13. Test Role-Based Features: Admin Managing Merchants
  console.log('13. Testing Admin Merchants Management (GET /api/merchants)...');
  const merchantsRes = await fetch(`${BASE_URL}/api/merchants`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.strictEqual(merchantsRes.status, 200);
  const merchantsData = await merchantsRes.json();
  assert.strictEqual(merchantsData.success, true);
  assert.ok(Array.isArray(merchantsData.merchants));
  assert.ok(merchantsData.merchants.length >= 1);
  console.log(`✓ Admin retrieved ${merchantsData.merchants.length} merchants.`);

  // 14. Test Admin Onboarding New Merchant (POST /api/merchants)
  console.log('14. Testing Admin Onboarding New Merchant (POST /api/merchants)...');
  const newMerchantRes = await fetch(`${BASE_URL}/api/merchants`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      merchant_name: 'Habesha Crafts',
      name: 'Selam Tesfaye',
      email: `selam_${Date.now()}@habeshacrafts.et`,
      password: 'merchant123',
    }),
  });
  assert.strictEqual(newMerchantRes.status, 201);
  const newMerchantData = await newMerchantRes.json();
  assert.strictEqual(newMerchantData.success, true);
  const onboardedId = newMerchantData.merchant.id;
  console.log(`✓ New merchant onboarded: ${newMerchantData.merchant.merchant_name} (ID: ${onboardedId})`);

  // 15. Test Admin Toggling Merchant Status (PUT /api/merchants/:id/status)
  console.log('15. Testing Admin Toggling Merchant Status...');
  const suspendRes = await fetch(`${BASE_URL}/api/merchants/${onboardedId}/status`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ is_active: false }),
  });
  assert.strictEqual(suspendRes.status, 200);
  console.log('✓ Merchant successfully suspended by Admin.');

  // 16. Test Merchant Access Restriction (merchant role cannot manage merchants)
  console.log('16. Testing Merchant Role Restrictions (merchant cannot access /api/merchants)...');
  const merchantLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'merchant@yespay.et',
      password: 'merchant123',
    }),
  });
  const merchantAuth = await merchantLoginRes.json();
  assert.strictEqual(merchantAuth.success, true);
  const merchantToken = merchantAuth.token;

  const merchantSettingsRes = await fetch(`${BASE_URL}/api/settings`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  assert.strictEqual(merchantSettingsRes.status, 403, 'Only admins may read global settings');
  const merchantPayoutRes = await fetch(`${BASE_URL}/api/payout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantToken}` },
    body: JSON.stringify({ amount: 100, phone_number: '0912345678' }),
  });
  assert.strictEqual(merchantPayoutRes.status, 403, 'Merchant accounts may not initiate platform payouts');

  console.log('16a. Testing merchant transaction ownership...');
  const foreignDetailRes = await fetch(`${BASE_URL}/api/transactions/${tbOrderId}`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  assert.strictEqual(foreignDetailRes.status, 404, 'Merchants must not read another merchant transaction');
  const foreignDepositStatusRes = await fetch(`${BASE_URL}/api/deposit/${tbOrderId}`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  assert.strictEqual(foreignDepositStatusRes.status, 404, 'Merchants must not query another merchant deposit');
  const merchantDepositRes = await fetch(`${BASE_URL}/api/deposit/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantToken}` },
    body: JSON.stringify({
      amount: 150,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      custom_user_id: 'merchant_scope_test',
    }),
  });
  assert.strictEqual(merchantDepositRes.status, 200);
  const merchantDeposit = await merchantDepositRes.json();
  const scopedFilterRes = await fetch(`${BASE_URL}/api/transactions?merchant_id=${loginData.user.id}`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  const scopedFilterData = await scopedFilterRes.json();
  assert.ok(scopedFilterData.transactions.every((tx: any) => tx.merchant_id === merchantAuth.user.id));
  assert.ok(scopedFilterData.transactions.some((tx: any) => tx.order_id === merchantDeposit.order_id));
  console.log('✓ Merchants cannot access another merchant order or bypass scoping with a query parameter.');

  const forbiddenRes = await fetch(`${BASE_URL}/api/merchants`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  assert.strictEqual(forbiddenRes.status, 403);
  console.log('✓ Merchant forbidden (403) from accessing admin merchant management.');

  // 17. Test Merchant Scoped Transactions Ledger
  console.log('17. Testing Merchant Scoped Transactions Ledger...');
  const merchantTxRes = await fetch(`${BASE_URL}/api/transactions`, {
    headers: { Authorization: `Bearer ${merchantToken}` },
  });
  const merchantTxData = await merchantTxRes.json();
  assert.ok(merchantTxData.transactions.length > 0);
  for (const tx of merchantTxData.transactions) {
    assert.strictEqual(tx.merchant_id, merchantAuth.user.id);
  }
  console.log(`✓ Merchant transactions properly scoped to store (${merchantTxData.transactions.length} orders).`);

  // 18. Test Logout
  console.log('18. Testing Logout...');
  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.strictEqual(logoutRes.status, 200);
  console.log('✓ Merchant logged out successfully.');

  console.log('\n🎉 ALL 18 MERCHANT PORTAL & ROLE INTEGRATION TESTS PASSED PERFECTLY!\n');
}

runMerchantPortalTests().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
