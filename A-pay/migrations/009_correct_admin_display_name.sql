UPDATE users
SET name = 'admin', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE role = 'admin'
  AND id IN ('usr_admin_001', 'usr_admin_apay')
  AND name <> 'admin';