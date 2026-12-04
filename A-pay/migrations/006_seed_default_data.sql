-- Migration 006: Seed Default Users and Merchant Settings

-- Insert default admin user: admin@yespay.et / admin123
INSERT OR IGNORE INTO users (
  id, email, password_hash, password_salt, name, role, merchant_name, is_active, created_at, updated_at
) VALUES (
  'usr_admin_001',
  'admin@yespay.et',
  'b927eb449ae280f5441fa0ee2b94647804bad93edb41b2161f01a4998db5c3b420dfcb61e4ad1cd1ad9f455a22ba47d3a10dbe3b3e378817756162a5cd388acb',
  'apay_salt_ethiopia_2026',
  'Abebe Bikila',
  'admin',
  'Addis Digital Payments Hub',
  1,
  1773830400,
  1773830400
);

-- Insert default merchant user: merchant@yespay.et / merchant123
INSERT OR IGNORE INTO users (
  id, email, password_hash, password_salt, name, role, merchant_name, is_active, created_at, updated_at
) VALUES (
  'usr_merch_002',
  'merchant@yespay.et',
  '2cc89c33c94969c18e3c21d71c6249fcfa1403957aa0e0c0c0f3719692d54756d9be80ab66cdc79a3f4df20e2dfce2cf3937ae4c2021eed9aa02177276c4384e',
  'apay_salt_ethiopia_2026',
  'Tigist Assefa',
  'merchant',
  'Habesha Commerce',
  1,
  1773830400,
  1773830400
);

-- Backwards-compatibility alias for admin@a-pay.et
INSERT OR IGNORE INTO users (
  id, email, password_hash, password_salt, name, role, merchant_name, is_active, created_at, updated_at
) VALUES (
  'usr_admin_apay',
  'admin@a-pay.et',
  'b927eb449ae280f5441fa0ee2b94647804bad93edb41b2161f01a4998db5c3b420dfcb61e4ad1cd1ad9f455a22ba47d3a10dbe3b3e378817756162a5cd388acb',
  'apay_salt_ethiopia_2026',
  'Abebe Bikila',
  'admin',
  'Addis Digital Payments Hub',
  1,
  1773830400,
  1773830400
);

-- Insert default merchant settings
INSERT OR IGNORE INTO merchant_settings (
  id,
  telebirr_receiver_phone,
  cbebirr_receiver_phone,
  cbebirr_ussd_code,
  api_key,
  project_id,
  access_key,
  private_key,
  webhook_url,
  use_mock_sandbox,
  updated_at
) VALUES (
  'default_settings',
  '251988776655',
  '911223344',
  '*847#',
  'test_apikey_ethiopia_88726',
  10842,
  'mrOYReXJphqo7lkL',
  'sec_key_sample_7493a8e91',
  'http://localhost:3000/api/webhook/postback',
  1,
  1773830400
);
