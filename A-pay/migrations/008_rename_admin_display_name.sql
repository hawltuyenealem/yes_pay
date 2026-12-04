UPDATE users
SET name = 'admin', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE id IN ('usr_admin_001', 'usr_admin_apay')
  AND role = 'admin';