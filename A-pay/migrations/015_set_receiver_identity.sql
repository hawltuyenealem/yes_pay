-- Set the configured receiving identity supplied by the merchant.
UPDATE merchant_settings
SET deposit_receiver_name = 'Hawltu Yenelame',
    telebirr_receiver_phone = '251912846672',
    cbebirr_receiver_phone = '251912846672',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE id = 'default_settings';
