import { getDatabase } from '../connection.js';
import type { MerchantSettings } from '../../apay/types.js';

export interface SettingsRow {
  id: string;
  telebirr_receiver_phone: string;
  cbebirr_receiver_phone: string;
  cbebirr_ussd_code: string;
  api_key: string;
  project_id: number;
  access_key: string;
  private_key: string;
  webhook_url: string;
  use_mock_sandbox: number;
  deposit_receiver_name?: string;
  system_fee_percent?: number;
  updated_at: number;
}

export class SettingsRepository {
  private static readonly SETTINGS_ID = 'default_settings';

  /**
   * Get current merchant configuration from database
   */
  public getSettings(): MerchantSettings {
    const db = getDatabase();
    const row = db
      .prepare('SELECT * FROM merchant_settings WHERE id = ?')
      .get(SettingsRepository.SETTINGS_ID) as SettingsRow | undefined;

    if (!row) {
      // Fallback defaults if table was somehow empty
      return {
        telebirr_receiver_phone: '251912846672',
        cbebirr_receiver_phone: '251912846672',
        cbebirr_ussd_code: '*847#',
        api_key: process.env.APAY_API_KEY || 'test_apikey_ethiopia_88726',
        project_id: Number(process.env.APAY_PROJECT_ID) || 10842,
        access_key: process.env.APAY_ACCESS_KEY || 'mrOYReXJphqo7lkL',
        private_key: process.env.APAY_PRIVATE_KEY || 'sec_key_sample_7493a8e91',
        webhook_url: process.env.WEBHOOK_URL || 'http://localhost:3000/api/webhook/postback',
        use_mock_sandbox: process.env.USE_MOCK_SANDBOX !== 'false',
        deposit_receiver_name: 'Hawltu Yenelame',
        system_fee_percent: 5.0,
      };
    }

    return {
      telebirr_receiver_phone: row.telebirr_receiver_phone,
      cbebirr_receiver_phone: row.cbebirr_receiver_phone,
      cbebirr_ussd_code: row.cbebirr_ussd_code,
      api_key: row.api_key,
      project_id: row.project_id,
      access_key: row.access_key,
      private_key: row.private_key,
      webhook_url: row.webhook_url,
      use_mock_sandbox: Boolean(row.use_mock_sandbox),
      deposit_receiver_name: row.deposit_receiver_name || 'Hawltu Yenelame',
      system_fee_percent: row.system_fee_percent !== undefined && row.system_fee_percent !== null ? Number(row.system_fee_percent) : 5.0,
    };
  }

  /**
   * Update merchant configuration in database
   */
  public updateSettings(updates: Partial<MerchantSettings>): MerchantSettings {
    const current = this.getSettings();
    const merged: MerchantSettings = {
      telebirr_receiver_phone:
        updates.telebirr_receiver_phone !== undefined
          ? updates.telebirr_receiver_phone.trim()
          : current.telebirr_receiver_phone,
      cbebirr_receiver_phone:
        updates.cbebirr_receiver_phone !== undefined
          ? updates.cbebirr_receiver_phone.trim()
          : current.cbebirr_receiver_phone,
      cbebirr_ussd_code:
        updates.cbebirr_ussd_code !== undefined
          ? updates.cbebirr_ussd_code.trim()
          : current.cbebirr_ussd_code,
      api_key: updates.api_key !== undefined ? updates.api_key.trim() : current.api_key,
      project_id:
        updates.project_id !== undefined ? Number(updates.project_id) : current.project_id,
      access_key:
        updates.access_key !== undefined ? updates.access_key.trim() : current.access_key,
      private_key:
        updates.private_key !== undefined ? updates.private_key.trim() : current.private_key,
      webhook_url:
        updates.webhook_url !== undefined ? updates.webhook_url.trim() : current.webhook_url,
      use_mock_sandbox:
        updates.use_mock_sandbox !== undefined
          ? Boolean(updates.use_mock_sandbox)
          : current.use_mock_sandbox,
      deposit_receiver_name:
        updates.deposit_receiver_name !== undefined
          ? updates.deposit_receiver_name.trim()
          : (current.deposit_receiver_name || 'Hawltu Yenelame'),
      system_fee_percent:
        updates.system_fee_percent !== undefined
          ? Number(updates.system_fee_percent)
          : (current.system_fee_percent ?? 5.0),
    };

    const now = Math.floor(Date.now() / 1000);
    const db = getDatabase();

    db.prepare(`
      INSERT INTO merchant_settings (
        id, telebirr_receiver_phone, cbebirr_receiver_phone, cbebirr_ussd_code,
        api_key, project_id, access_key, private_key, webhook_url, use_mock_sandbox,
        deposit_receiver_name, system_fee_percent, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        telebirr_receiver_phone = excluded.telebirr_receiver_phone,
        cbebirr_receiver_phone = excluded.cbebirr_receiver_phone,
        cbebirr_ussd_code = excluded.cbebirr_ussd_code,
        api_key = excluded.api_key,
        project_id = excluded.project_id,
        access_key = excluded.access_key,
        private_key = excluded.private_key,
        webhook_url = excluded.webhook_url,
        use_mock_sandbox = excluded.use_mock_sandbox,
        deposit_receiver_name = excluded.deposit_receiver_name,
        system_fee_percent = excluded.system_fee_percent,
        updated_at = excluded.updated_at
    `).run(
      SettingsRepository.SETTINGS_ID,
      merged.telebirr_receiver_phone,
      merged.cbebirr_receiver_phone,
      merged.cbebirr_ussd_code,
      merged.api_key,
      merged.project_id,
      merged.access_key,
      merged.private_key,
      merged.webhook_url,
      merged.use_mock_sandbox ? 1 : 0,
      merged.deposit_receiver_name || 'Hawltu Yenelame',
      merged.system_fee_percent ?? 5.0,
      now
    );

    return merged;
  }
}

export const settingsRepository = new SettingsRepository();
