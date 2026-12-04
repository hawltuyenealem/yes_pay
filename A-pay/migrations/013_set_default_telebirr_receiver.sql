-- Set A-Pay's default Telebirr deposit receiver. Preserve CBE's separate account.
UPDATE merchant_settings
SET telebirr_receiver_phone = '251912846672',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE id = 'default_settings';
