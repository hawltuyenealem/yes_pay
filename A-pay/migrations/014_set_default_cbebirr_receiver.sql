-- Use the requested A-Pay receiving phone for both configured wallet rails.
UPDATE merchant_settings
SET cbebirr_receiver_phone = '251912846672',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE id = 'default_settings';
