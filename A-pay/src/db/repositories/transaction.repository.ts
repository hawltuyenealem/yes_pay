import { getDatabase } from '../connection.js';
import type { StatsOverview, TransactionStatus } from '../../apay/types.js';

export interface LocalTransactionRecord {
  order_id: string;
  type: 'deposit' | 'withdrawal' | 'hosted';
  payment_system: string;
  amount: number;
  currency: 'ETB';
  phone_number?: string;
  status: TransactionStatus;
  created_at: number;
  custom_transaction_id: string;
  custom_user_id: string;
  qr_data_url?: string;
  ussd_code?: string;
  receiver_phone_number?: string;
  merchant_id?: string;
  merchant_name?: string;
  paymentpage_url?: string;
  webhook_received_at?: number;
  updated_at?: number;
  system_fee?: number;
  net_amount?: number;
  fee_rate?: number;
  customer_name?: string;
  approved_by?: string;
  approved_at?: number;
  telebirr_tx_id?: string;
  telebirr_receipt_url?: string;
  rejection_reason?: string;
}

interface TransactionRow {
  order_id: string;
  type: 'deposit' | 'withdrawal' | 'hosted';
  payment_system: string;
  amount: number;
  currency: 'ETB';
  customer_phone: string | null;
  receiver_phone: string | null;
  merchant_id: string | null;
  merchant_name?: string | null;
  status: TransactionStatus;
  custom_transaction_id: string;
  custom_user_id: string;
  ussd_code: string | null;
  qr_data_url: string | null;
  paymentpage_url: string | null;
  webhook_received_at: number | null;
  system_fee: number | null;
  net_amount: number | null;
  fee_rate: number | null;
  customer_name: string | null;
  approved_by: string | null;
  approved_at: number | null;
  telebirr_tx_id: string | null;
  telebirr_receipt_url: string | null;
  rejection_reason: string | null;
  created_at: number;
  updated_at: number;
}

function mapRowToRecord(row: TransactionRow): LocalTransactionRecord {
  const feeRate = row.fee_rate !== null && row.fee_rate !== undefined ? row.fee_rate : 0.05;
  const sysFee = row.system_fee !== null && row.system_fee !== undefined
    ? row.system_fee
    : Math.round(row.amount * feeRate * 100) / 100;
  const netAmt = row.net_amount !== null && row.net_amount !== undefined
    ? row.net_amount
    : Math.round((row.amount - sysFee) * 100) / 100;

  return {
    order_id: row.order_id,
    type: row.type,
    payment_system: row.payment_system,
    amount: row.amount,
    currency: row.currency,
    phone_number: row.customer_phone || undefined,
    receiver_phone_number: row.receiver_phone || undefined,
    merchant_id: row.merchant_id || undefined,
    merchant_name: row.merchant_name || undefined,
    status: row.status,
    created_at: row.created_at,
    custom_transaction_id: row.custom_transaction_id,
    custom_user_id: row.custom_user_id,
    ussd_code: row.ussd_code || undefined,
    qr_data_url: row.qr_data_url || undefined,
    paymentpage_url: row.paymentpage_url || undefined,
    webhook_received_at: row.webhook_received_at || undefined,
    system_fee: sysFee,
    net_amount: netAmt,
    fee_rate: feeRate,
    customer_name: row.customer_name || undefined,
    approved_by: row.approved_by || undefined,
    approved_at: row.approved_at || undefined,
    telebirr_tx_id: row.telebirr_tx_id || undefined,
    telebirr_receipt_url: row.telebirr_receipt_url || undefined,
    rejection_reason: row.rejection_reason || undefined,
    updated_at: row.updated_at,
  };
}

export class TransactionRepository {
  /**
   * Insert a new transaction
   */
  public insert(tx: LocalTransactionRecord): void {
    const db = getDatabase();
    const now = Math.floor(Date.now() / 1000);
    const feeRate = tx.fee_rate !== undefined ? tx.fee_rate : 0.05;
    const systemFee = tx.system_fee !== undefined
      ? tx.system_fee
      : Math.round(tx.amount * feeRate * 100) / 100;
    const netAmount = tx.net_amount !== undefined
      ? tx.net_amount
      : Math.round((tx.amount - systemFee) * 100) / 100;

    db.prepare(`
      INSERT INTO transactions (
        order_id, type, payment_system, amount, currency, customer_phone, receiver_phone, merchant_id,
        status, custom_transaction_id, custom_user_id, ussd_code, qr_data_url, paymentpage_url,
        webhook_received_at, system_fee, net_amount, fee_rate, customer_name,
        approved_by, approved_at, telebirr_tx_id, telebirr_receipt_url, rejection_reason,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(order_id) DO UPDATE SET
        status = excluded.status,
        merchant_id = COALESCE(excluded.merchant_id, transactions.merchant_id),
        webhook_received_at = COALESCE(excluded.webhook_received_at, transactions.webhook_received_at),
        system_fee = COALESCE(excluded.system_fee, transactions.system_fee),
        net_amount = COALESCE(excluded.net_amount, transactions.net_amount),
        customer_name = COALESCE(excluded.customer_name, transactions.customer_name),
        approved_by = COALESCE(excluded.approved_by, transactions.approved_by),
        approved_at = COALESCE(excluded.approved_at, transactions.approved_at),
        telebirr_tx_id = COALESCE(excluded.telebirr_tx_id, transactions.telebirr_tx_id),
        telebirr_receipt_url = COALESCE(excluded.telebirr_receipt_url, transactions.telebirr_receipt_url),
        rejection_reason = COALESCE(excluded.rejection_reason, transactions.rejection_reason),
        updated_at = excluded.updated_at
    `).run(
      tx.order_id,
      tx.type,
      tx.payment_system,
      tx.amount,
      tx.currency || 'ETB',
      tx.phone_number || null,
      tx.receiver_phone_number || null,
      tx.merchant_id || null,
      tx.status,
      tx.custom_transaction_id,
      tx.custom_user_id,
      tx.ussd_code || null,
      tx.qr_data_url || null,
      tx.paymentpage_url || null,
      tx.webhook_received_at || null,
      systemFee,
      netAmount,
      feeRate,
      tx.customer_name || null,
      tx.approved_by || null,
      tx.approved_at || null,
      tx.telebirr_tx_id || null,
      tx.telebirr_receipt_url || null,
      tx.rejection_reason || null,
      tx.created_at || now,
      now
    );
  }

  /**
   * Update the status of an existing transaction
   */
  public updateStatus(
    orderId: string,
    status: TransactionStatus,
    webhookReceivedAt?: number
  ): boolean {
    const db = getDatabase();
    const now = Math.floor(Date.now() / 1000);
    const hookTime = webhookReceivedAt || now;

    const result = db
      .prepare(`
        UPDATE transactions
        SET status = ?, webhook_received_at = ?, updated_at = ?
        WHERE order_id = ?
      `)
      .run(status, hookTime, now, orderId);

    return result.changes > 0;
  }

  /**
   * Manually approve a deposit or withdrawal (Admin)
   */
  public approve(
    orderId: string,
    approvedBy: string = 'admin'
  ): LocalTransactionRecord | null {
    const db = getDatabase();
    const now = Math.floor(Date.now() / 1000);

    const tx = this.findById(orderId);
    if (!tx) return null;

    const feeRate = tx.fee_rate || 0.05;
    const systemFee = tx.system_fee !== undefined && tx.system_fee > 0
      ? tx.system_fee
      : Math.round(tx.amount * feeRate * 100) / 100;
    const netAmount = Math.round((tx.amount - systemFee) * 100) / 100;

    db.prepare(`
      UPDATE transactions
      SET status = 'Success',
          approved_by = ?,
          approved_at = ?,
          system_fee = ?,
          net_amount = ?,
          rejection_reason = NULL,
          updated_at = ?
      WHERE order_id = ?
    `).run(approvedBy, now, systemFee, netAmount, now, orderId);

    return this.findById(orderId);
  }

  /**
   * Manually reject a deposit or withdrawal (Admin)
   */
  public reject(
    orderId: string,
    reason: string = 'Rejected by administrator',
    approvedBy: string = 'admin'
  ): LocalTransactionRecord | null {
    const db = getDatabase();
    const now = Math.floor(Date.now() / 1000);

    const tx = this.findById(orderId);
    if (!tx) return null;

    db.prepare(`
      UPDATE transactions
      SET status = 'Rejected',
          rejection_reason = ?,
          approved_by = ?,
          approved_at = ?,
          updated_at = ?
      WHERE order_id = ?
    `).run(reason, approvedBy, now, now, orderId);

    return this.findById(orderId);
  }

  /**
   * Find transaction by order ID
   */
  public findById(orderId: string): LocalTransactionRecord | null {
    const db = getDatabase();
    const row = db.prepare(`
      SELECT transactions.*, u.merchant_name
      FROM transactions
      LEFT JOIN users u ON transactions.merchant_id = u.id
      WHERE transactions.order_id = ?
    `).get(orderId) as TransactionRow | undefined;

    return row ? mapRowToRecord(row) : null;
  }

  /**
   * Find transaction by Telebirr Transaction ID (to verify uniqueness)
   */
  public findByTelebirrTxId(txId: string): LocalTransactionRecord | null {
    const db = getDatabase();
    const row = db.prepare(`
      SELECT transactions.*, u.merchant_name
      FROM transactions
      LEFT JOIN users u ON transactions.merchant_id = u.id
      WHERE LOWER(transactions.telebirr_tx_id) = LOWER(?)
    `).get(txId.trim()) as TransactionRow | undefined;

    return row ? mapRowToRecord(row) : null;
  }

  /**
   * Query transactions with optional filters and full search
   */
  public findAll(filters?: {
    status?: string;
    system?: string;
    type?: string;
    search?: string;
    merchant_id?: string;
  }): LocalTransactionRecord[] {
    const db = getDatabase();
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (filters?.merchant_id && filters.merchant_id !== 'All') {
      conditions.push('transactions.merchant_id = ?');
      params.push(filters.merchant_id);
    }

    if (filters?.status && filters.status !== 'All') {
      conditions.push('LOWER(transactions.status) = LOWER(?)');
      params.push(filters.status);
    }

    if (filters?.system && filters.system !== 'All') {
      conditions.push('LOWER(transactions.payment_system) LIKE LOWER(?)');
      params.push(`%${filters.system}%`);
    }

    if (filters?.type && filters.type !== 'All') {
      conditions.push('LOWER(transactions.type) = LOWER(?)');
      params.push(filters.type);
    }

    if (filters?.search && filters.search.trim() !== '') {
      const q = `%${filters.search.trim()}%`;
      conditions.push(`(
        transactions.order_id LIKE ? OR
        transactions.custom_transaction_id LIKE ? OR
        transactions.customer_phone LIKE ? OR
        transactions.receiver_phone LIKE ? OR
        transactions.customer_name LIKE ? OR
        transactions.telebirr_tx_id LIKE ? OR
        u.merchant_name LIKE ?
      )`);
      params.push(q, q, q, q, q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT transactions.*, u.merchant_name
      FROM transactions
      LEFT JOIN users u ON transactions.merchant_id = u.id
      ${whereClause}
      ORDER BY transactions.created_at DESC
    `;

    const rows = db.prepare(query).all(...params) as TransactionRow[];
    return rows.map(mapRowToRecord);
  }

  /**
   * Get aggregate metrics (Volume in ETB, count, success rate, wallet totals, 5% fee revenue, pending approvals)
   */
  public getStats(merchantId?: string): StatsOverview {
    const db = getDatabase();
    const whereClause = merchantId && merchantId !== 'All' ? 'WHERE merchant_id = ?' : '';
    const params = merchantId && merchantId !== 'All' ? [merchantId] : [];

    const totalRow = db
      .prepare(`
        SELECT 
          COUNT(*) as total_transactions,
          COALESCE(SUM(CASE WHEN status = 'Success' THEN amount ELSE 0 END), 0) as total_volume_etb,
          COALESCE(SUM(CASE WHEN status = 'Success' AND type IN ('deposit', 'hosted') THEN amount ELSE 0 END), 0) as total_deposits,
          COALESCE(SUM(CASE WHEN status = 'Success' AND type IN ('deposit', 'hosted') THEN COALESCE(net_amount, ROUND(amount * 0.95, 2)) ELSE 0 END), 0) as total_deposits_net,
          COALESCE(SUM(CASE WHEN status = 'Success' AND type = 'withdrawal' THEN amount ELSE 0 END), 0) as total_withdrawals,
          COALESCE(SUM(CASE WHEN status = 'Success' AND type = 'withdrawal' THEN COALESCE(net_amount, ROUND(amount * 0.95, 2)) ELSE 0 END), 0) as total_withdrawals_net,
          COALESCE(SUM(CASE WHEN status = 'Success' THEN COALESCE(system_fee, ROUND(amount * 0.05, 2)) ELSE 0 END), 0) as total_system_fee,
          COUNT(CASE WHEN status = 'Success' THEN 1 END) as successful_transactions,
          COUNT(CASE WHEN status IN ('Failed', 'Rejected') THEN 1 END) as failed_transactions,
          COUNT(CASE WHEN status = 'Pending' THEN 1 END) as pending_approvals,
          COUNT(CASE WHEN status = 'Pending' AND type = 'deposit' THEN 1 END) as pending_deposits,
          COUNT(CASE WHEN status = 'Pending' AND type = 'withdrawal' THEN 1 END) as pending_withdrawals,
          COALESCE(SUM(CASE WHEN status = 'Success' AND payment_system LIKE '%telebirr%' THEN amount ELSE 0 END), 0) as telebirr_volume,
          COALESCE(SUM(CASE WHEN status = 'Success' AND payment_system LIKE '%cbebirr%' THEN amount ELSE 0 END), 0) as cbebirr_volume
        FROM transactions
        ${whereClause}
      `)
      .get(...params) as {
      total_transactions: number;
      total_volume_etb: number;
      total_deposits: number;
      total_deposits_net: number;
      total_withdrawals: number;
      total_withdrawals_net: number;
      total_system_fee: number;
      successful_transactions: number;
      failed_transactions: number;
      pending_approvals: number;
      pending_deposits: number;
      pending_withdrawals: number;
      telebirr_volume: number;
      cbebirr_volume: number;
    };

    const total = totalRow.total_transactions || 0;
    const successCount = totalRow.successful_transactions || 0;
    const successRate = total > 0 ? Math.round((successCount / total) * 100) : 100;

    const totalDeposits = totalRow.total_deposits || 0;
    const totalDepositsNet = totalRow.total_deposits_net || 0;
    const totalWithdrawals = totalRow.total_withdrawals || 0;
    const totalWithdrawalsNet = totalRow.total_withdrawals_net || 0;

    // Calculate current total balance:
    // - For merchant: net deposits credited minus gross withdrawals debited
    // - For admin: total deposits in custody minus withdrawals disbursed
    const currentBalance = merchantId && merchantId !== 'All'
      ? Math.max(0, Math.round((totalDepositsNet - totalWithdrawals) * 100) / 100)
      : Math.round((totalDeposits - totalWithdrawals) * 100) / 100;

    return {
      total_volume_etb: totalRow.total_volume_etb || 0,
      total_balance_etb: currentBalance,
      total_deposits_etb: totalDeposits,
      total_deposits_net_etb: totalDepositsNet,
      total_withdrawals_etb: totalWithdrawals,
      total_withdrawals_net_etb: totalWithdrawalsNet,
      total_transactions: total,
      successful_transactions: successCount,
      failed_transactions: totalRow.failed_transactions || 0,
      success_rate: successRate,
      telebirr_balance_etb: totalRow.telebirr_volume || 0,
      cbebirr_balance_etb: totalRow.cbebirr_volume || 0,
      total_system_fee_etb: totalRow.total_system_fee || 0,
      pending_approvals_count: totalRow.pending_approvals || 0,
      pending_deposits_count: totalRow.pending_deposits || 0,
      pending_withdrawals_count: totalRow.pending_withdrawals || 0,
    };
  }
}

export const transactionRepository = new TransactionRepository();

