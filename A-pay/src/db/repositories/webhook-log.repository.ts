import { getDatabase } from '../connection.js';
import type { PostbackPayload, PostbackTransaction } from '../../apay/types.js';

export interface WebhookLogRecord {
  id: string;
  received_at: number;
  access_key: string;
  signature: string;
  signature_valid: boolean;
  transactions_count: number;
  transactions: PostbackTransaction[];
  raw_body: PostbackPayload;
}

interface WebhookLogRow {
  id: string;
  order_id: string | null;
  access_key: string;
  signature: string;
  signature_valid: number;
  transactions_count: number;
  raw_payload: string;
  received_at: number;
}

function mapRowToRecord(row: WebhookLogRow): WebhookLogRecord {
  let parsedPayload: PostbackPayload = {
    access_key: row.access_key,
    signature: row.signature,
    transactions: [],
  };

  try {
    parsedPayload = JSON.parse(row.raw_payload);
  } catch {
    // fallback
  }

  return {
    id: row.id,
    received_at: row.received_at,
    access_key: row.access_key,
    signature: row.signature,
    signature_valid: Boolean(row.signature_valid),
    transactions_count: row.transactions_count,
    transactions: parsedPayload.transactions || [],
    raw_body: parsedPayload,
  };
}

export class WebhookLogRepository {
  /**
   * Insert a webhook log entry
   */
  public insert(log: WebhookLogRecord): void {
    const db = getDatabase();
    const primaryOrderId = log.transactions[0]?.order_id || null;

    db.prepare(`
      INSERT INTO webhook_logs (
        id, order_id, access_key, signature, signature_valid, transactions_count, raw_payload, received_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      log.id,
      primaryOrderId,
      log.access_key,
      log.signature,
      log.signature_valid ? 1 : 0,
      log.transactions_count,
      JSON.stringify(log.raw_body),
      log.received_at
    );
  }

  /**
   * Retrieve recent webhook logs
   */
  public findAll(limit = 50): WebhookLogRecord[] {
    const db = getDatabase();
    const rows = db
      .prepare('SELECT * FROM webhook_logs ORDER BY received_at DESC LIMIT ?')
      .all(limit) as WebhookLogRow[];

    return rows.map(mapRowToRecord);
  }

  /**
   * Find webhook logs relating to a specific order ID
   */
  public findByOrderId(orderId: string): WebhookLogRecord[] {
    const db = getDatabase();
    const rows = db
      .prepare(`
        SELECT * FROM webhook_logs 
        WHERE order_id = ? OR raw_payload LIKE ?
        ORDER BY received_at DESC
      `)
      .all(orderId, `%"order_id":"${orderId}"%`) as WebhookLogRow[];

    return rows.map(mapRowToRecord);
  }
}

export const webhookLogRepository = new WebhookLogRepository();
