import assert from 'node:assert';
import {
  getMigrationStatus,
  userRepository,
  settingsRepository,
  transactionRepository,
  webhookLogRepository,
} from '../src/db/index.js';

async function runDatabaseUnitTests() {
  console.log('=== RUNNING DATABASE & REPOSITORY UNIT TESTS ===\n');

  // 1. Migrations Verification
  console.log('1. Checking migration status...');
  const migrations = getMigrationStatus();
  assert.ok(migrations.length >= 6, 'Must have at least 6 migrations defined');
  const allApplied = migrations.every((m) => m.applied);
  assert.strictEqual(allApplied, true, 'All migrations must be marked as applied');
  console.log(`✓ All ${migrations.length} migrations applied successfully.`);

  // 2. User & Session Repository
  console.log('2. Testing UserRepository: Demo Admin authentication...');
  const adminAuth = userRepository.verifyCredentials('admin@yespay.et', 'admin123') || userRepository.verifyCredentials('admin@a-pay.et', 'admin123');
  assert.ok(adminAuth, 'Admin must authenticate with admin123');
  assert.strictEqual(adminAuth.role, 'admin');
  console.log('✓ Admin authenticated via database scrypt hash.');

  console.log('3. Testing UserRepository: Invalid password rejection...');
  const badAuth = userRepository.verifyCredentials('admin@yespay.et', 'wrongpass');
  assert.strictEqual(badAuth, null, 'Invalid password must return null');
  console.log('✓ Invalid password correctly rejected.');

  console.log('4. Testing UserRepository: New User Creation & Session Lifecycle...');
  const testEmail = `merchant_${Date.now()}@test.et`;
  const newUser = userRepository.create({
    email: testEmail,
    password: 'securePassword123!',
    name: 'Almaz Ayana',
    merchant_name: 'Ayana Coffee Exports',
    role: 'merchant',
  });
  assert.strictEqual(newUser.email, testEmail);

  // Authenticate new user
  const authNew = userRepository.verifyCredentials(testEmail, 'securePassword123!');
  assert.ok(authNew, 'New user must authenticate');

  // Create session
  const sessionToken = userRepository.createSession(newUser.id);
  assert.ok(sessionToken.startsWith('session_'), 'Session token format valid');

  // Validate session
  const sessionUser = userRepository.validateSession(sessionToken);
  assert.ok(sessionUser, 'Session must resolve to user');
  assert.strictEqual(sessionUser.id, newUser.id);
  assert.strictEqual(sessionUser.name, 'Almaz Ayana');

  // Delete session
  userRepository.deleteSession(sessionToken);
  const deadSession = userRepository.validateSession(sessionToken);
  assert.strictEqual(deadSession, null, 'Deleted session must return null');
  console.log('✓ User and Session lifecycle verified.');

  // 5. Settings Repository
  console.log('5. Testing SettingsRepository...');
  const initialSettings = settingsRepository.getSettings();
  assert.ok(initialSettings.telebirr_receiver_phone);
  assert.ok(initialSettings.cbebirr_receiver_phone);

  const updatedSettings = settingsRepository.updateSettings({
    telebirr_receiver_phone: '251977112233',
    cbebirr_receiver_phone: '933445566',
  });
  assert.strictEqual(updatedSettings.telebirr_receiver_phone, '251977112233');
  assert.strictEqual(updatedSettings.cbebirr_receiver_phone, '933445566');

  const reloadedSettings = settingsRepository.getSettings();
  assert.strictEqual(reloadedSettings.telebirr_receiver_phone, '251977112233');
  assert.strictEqual(reloadedSettings.cbebirr_receiver_phone, '933445566');
  console.log('✓ Settings persistence in SQLite verified.');

  // 6. Transaction Repository
  console.log('6. Testing TransactionRepository: Insert & Query...');
  const testOrderId = `test_tx_${Date.now()}`;
  transactionRepository.insert({
    order_id: testOrderId,
    type: 'deposit',
    payment_system: 'telebirr_fast_p2p',
    amount: 1500,
    currency: 'ETB',
    phone_number: '251912345678',
    receiver_phone_number: '251977112233',
    status: 'Pending',
    created_at: Math.floor(Date.now() / 1000),
    custom_transaction_id: `ctx_${Date.now()}`,
    custom_user_id: 'usr_test_01',
  });

  const foundTx = transactionRepository.findById(testOrderId);
  assert.ok(foundTx, 'Transaction must be found in SQLite');
  assert.strictEqual(foundTx.amount, 1500);
  assert.strictEqual(foundTx.status, 'Pending');
  assert.strictEqual(foundTx.receiver_phone_number, '251977112233');

  // Update Status
  const updated = transactionRepository.updateStatus(testOrderId, 'Success', Math.floor(Date.now() / 1000));
  assert.strictEqual(updated, true);
  const successTx = transactionRepository.findById(testOrderId);
  assert.strictEqual(successTx?.status, 'Success');

  // Search filter
  const searchResults = transactionRepository.findAll({ search: testOrderId });
  assert.strictEqual(searchResults.length, 1);
  assert.strictEqual(searchResults[0].order_id, testOrderId);

  // Stats aggregation
  const stats = transactionRepository.getStats();
  assert.ok(stats.total_transactions >= 1);
  assert.ok(stats.total_volume_etb >= 1500);
  assert.ok(stats.successful_transactions >= 1);
  console.log(`✓ Transaction CRUD & Stats aggregation verified (Total volume: ${stats.total_volume_etb} ETB).`);

  // 7. Webhook Log Repository
  console.log('7. Testing WebhookLogRepository...');
  const testHookId = `hook_test_${Date.now()}`;
  webhookLogRepository.insert({
    id: testHookId,
    received_at: Math.floor(Date.now() / 1000),
    access_key: 'mrOYReXJphqo7lkL',
    signature: 'test_signature_abc123',
    signature_valid: true,
    transactions_count: 1,
    transactions: [
      {
        order_id: testOrderId,
        status: 'Success',
        amount: 1500,
        currency: 'ETB',
        payment_system: 'telebirr_fast_p2p',
        created_at: Math.floor(Date.now() / 1000),
      },
    ],
    raw_body: {
      access_key: 'mrOYReXJphqo7lkL',
      signature: 'test_signature_abc123',
      transactions: [],
    },
  });

  const logs = webhookLogRepository.findByOrderId(testOrderId);
  assert.ok(logs.length >= 1, 'Must find webhook log by order ID');
  assert.strictEqual(logs[0].signature_valid, true);
  console.log('✓ Webhook log audit persistence verified.');

  console.log('\n🎉 ALL DATABASE & REPOSITORY TESTS PASSED SUCCESSFULLY!\n');
}

runDatabaseUnitTests().catch((err) => {
  console.error('❌ DATABASE TEST FAILED:', err);
  process.exit(1);
});
