/**
 * Telebirr Receipt & SMS Verification Service
 * Parses and verifies Telebirr deposit receipts and SMS confirmation messages.
 * Verifies receiver name (Hawltu Yenelame), masked receiver phone (2519****6672),
 * amount match, extracts sender/customer name (e.g. Hawltu), calculates 5% system fee,
 * and guards against duplicate submissions.
 */

export interface TelebirrParsedReceipt {
  customer_name?: string;
  receiver_name?: string;
  receiver_phone?: string;
  amount?: number;
  currency?: string;
  transaction_number?: string;
  transferred_at?: string;
  receipt_url?: string;
  service_fee?: number;
  vat?: number;
}

export interface TelebirrVerificationCheck {
  passed: boolean;
  expected: string | number;
  actual: string | number;
  label: string;
}

export interface TelebirrVerificationResult {
  success: boolean;
  verified: boolean;
  message: string;
  customer_name?: string;
  amount?: number;
  system_fee?: number;
  net_amount?: number;
  fee_rate: number;
  receiver_name?: string;
  receiver_phone?: string;
  telebirr_tx_id?: string;
  telebirr_receipt_url?: string;
  transferred_at?: string;
  checks: {
    tx_id_present: boolean;
    receiver_name_match: boolean;
    receiver_phone_match: boolean;
    amount_match: boolean;
    not_duplicate: boolean;
  };
  details: TelebirrVerificationCheck[];
}

export class TelebirrVerifier {
  /**
   * Normalize an Ethiopian phone number to 251XXXXXXXXX
   */
  public static normalizePhone(phone: string): string {
    let clean = phone.trim().replace(/^\+/, '').replace(/\s+/g, '');
    if (clean.startsWith('0')) {
      clean = '251' + clean.substring(1);
    }
    if (clean.length === 9 && (clean.startsWith('9') || clean.startsWith('7'))) {
      clean = '251' + clean;
    }
    return clean;
  }

  /** Check if a masked receipt phone matches the configured phone. */
  public static matchesMaskedPhone(configuredPhone: string, receiptPhone: string): boolean {
    const normConfig = this.normalizePhone(configuredPhone);
    const cleanReceipt = receiptPhone.trim().replace(/^\+/, '').replace(/\s+/g, '');

    // Exact match if unmasked
    if (!cleanReceipt.includes('*')) {
      return normConfig === this.normalizePhone(cleanReceipt);
    }

    // Masked pattern match: e.g. 2519****6672
    // Escape special regex chars and replace '*' with '.'
    const patternStr = '^' + cleanReceipt.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, (m) => `.{${m.length}}`) + '$';
    try {
      const regex = new RegExp(patternStr, 'i');
      if (regex.test(normConfig)) return true;
    } catch {
      // Fallback manual prefix & suffix check
    }

    const firstStar = cleanReceipt.indexOf('*');
    const lastStar = cleanReceipt.lastIndexOf('*');
    const prefix = cleanReceipt.substring(0, firstStar);
    const suffix = cleanReceipt.substring(lastStar + 1);

    return normConfig.startsWith(prefix) && normConfig.endsWith(suffix) && normConfig.length === cleanReceipt.length;
  }

  /**
   * Compare names with tolerance for whitespace and case
   */
  public static matchesName(configuredName: string, receiptName: string): boolean {
    const cleanConf = configuredName.trim().toLowerCase().replace(/\s+/g, ' ');
    const cleanRec = receiptName.trim().toLowerCase().replace(/\s+/g, ' ');
    return cleanConf === cleanRec || cleanConf.includes(cleanRec) || cleanRec.includes(cleanConf);
  }

  /**
   * Parse Telebirr SMS text or message snippet
   */
  public static parseSmsMessage(messageText: string): TelebirrParsedReceipt {
    const result: TelebirrParsedReceipt = {};
    const text = messageText.trim();

    // 1. Customer Name (e.g. "Dear Hawltu \n You have transferred...")
    const customerMatch = text.match(/Dear\s+([A-Za-z\s]+?)(?:,|\s+[\r\n]|\s+You\s+have)/i);
    if (customerMatch && customerMatch[1]) {
      result.customer_name = customerMatch[1].trim();
    }

    // 2. Amount (e.g. "You have transferred ETB 75.00 to" or "transferred ETB 75 to")
    const amountMatch = text.match(/transferred\s+ETB\s*([0-9]+(?:\.[0-9]+)?)/i) ||
                        text.match(/ETB\s*([0-9]+(?:\.[0-9]+)?)\s*to/i);
    if (amountMatch && (amountMatch[1] || amountMatch[2])) {
      result.amount = parseFloat(amountMatch[1] || amountMatch[2]);
      result.currency = 'ETB';
    }

    // 3. Receiver Name & Phone (e.g. "to Hawltu Yenelame (2519****6672)")
    const receiverMatch = text.match(/to\s+([A-Za-z\s]+?)\s*\(([0-9*+]+)\)/i);
    if (receiverMatch) {
      result.receiver_name = receiverMatch[1].trim();
      result.receiver_phone = receiverMatch[2].trim();
    }

    // 4. Date and Time (e.g. "on 16/10/2026 17:56:38")
    const dateMatch = text.match(/on\s+(\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)/i);
    if (dateMatch) {
      result.transferred_at = dateMatch[1].trim();
    }

    // 5. Transaction Number (e.g. "Your transaction number is DJG0VE2QG6." or from receipt link)
    const txMatch = text.match(/transaction\s+number\s+is\s+([A-Za-z0-9]+)/i) ||
                    text.match(/receipt\/([A-Za-z0-9]+)/i);
    if (txMatch) {
      result.transaction_number = txMatch[1].trim();
      result.receipt_url = `https://transactioninfo.ethiotelecom.et/receipt/${result.transaction_number}`;
    }

    // 6. Direct link fallback
    const linkMatch = text.match(/https?:\/\/transactioninfo\.ethiotelecom\.et\/receipt\/([A-Za-z0-9]+)/i);
    if (linkMatch) {
      result.transaction_number = result.transaction_number || linkMatch[1].trim();
      result.receipt_url = linkMatch[0].trim();
    }

    return result;
  }

  /**
   * Extract transaction ID from raw input (can be URL or ID)
   */
  public static extractTxId(input: string): string {
    const clean = input.trim();
    const urlMatch = clean.match(/receipt\/([A-Za-z0-9]+)/i);
    if (urlMatch) return urlMatch[1];
    const plainMatch = clean.match(/^[A-Za-z0-9]{6,20}$/);
    if (plainMatch) return plainMatch[0];
    return clean;
  }

  /**
   * Verify a Telebirr deposit with receiver name, receiver phone, amount, customer name, and 5% fee calculation
   */
  public static verifyDeposit(params: {
    transactionIdOrUrl: string;
    messageText?: string;
    expectedReceiverName: string;
    expectedReceiverPhone: string;
    expectedAmount?: number;
    existingTransactionWithTxId?: boolean;
    systemFeePercent?: number;
  }): TelebirrVerificationResult {
    const feePercent = params.systemFeePercent !== undefined ? params.systemFeePercent : 5.0;
    const feeRate = feePercent / 100;

    const txId = this.extractTxId(params.transactionIdOrUrl);
    let parsed: TelebirrParsedReceipt = {};

    if (params.messageText && params.messageText.trim()) {
      parsed = this.parseSmsMessage(params.messageText);
    }

    // If txId was in URL or plain, ensure it is set
    if (txId && !parsed.transaction_number) {
      parsed.transaction_number = txId;
      parsed.receipt_url = `https://transactioninfo.ethiotelecom.et/receipt/${txId}`;
    }

    const checks: TelebirrVerificationCheck[] = [];

    // Check 1: Transaction ID present
    const txIdPresent = Boolean(parsed.transaction_number && parsed.transaction_number.length >= 6);
    checks.push({
      label: 'Telebirr Transaction ID Present',
      expected: 'Valid alphanumeric ID',
      actual: parsed.transaction_number || 'Missing',
      passed: txIdPresent,
    });

    // Check 2: Receiver Name match
    const recNameActual = parsed.receiver_name || '';
    const recNameMatch = this.matchesName(params.expectedReceiverName, recNameActual);
    checks.push({
      label: 'Receiver Name Match',
      expected: params.expectedReceiverName,
      actual: recNameActual || 'Not found in receipt',
      passed: recNameMatch,
    });

    // Check 3: Receiver Phone match
    const recPhoneActual = parsed.receiver_phone || '';
    const recPhoneMatch = this.matchesMaskedPhone(params.expectedReceiverPhone, recPhoneActual);
    checks.push({
      label: 'Receiver Phone Match',
      expected: `${params.expectedReceiverPhone} (matches masked format)`,
      actual: recPhoneActual || 'Not found in receipt',
      passed: recPhoneMatch,
    });

    // Check 4: Amount match (if expectedAmount is given)
    const amountActual = parsed.amount || 0;
    const amountMatch = params.expectedAmount !== undefined && params.expectedAmount > 0
      ? Math.abs(amountActual - params.expectedAmount) < 0.01
      : amountActual > 0;
    checks.push({
      label: 'Deposit Amount Match',
      expected: params.expectedAmount !== undefined ? `${params.expectedAmount} ETB` : 'Positive ETB amount',
      actual: `${amountActual} ETB`,
      passed: amountMatch,
    });

    // Check 5: Duplicate prevention
    const notDuplicate = !params.existingTransactionWithTxId;
    checks.push({
      label: 'Unique Transaction ID (No Double-Spend)',
      expected: 'Not previously used',
      actual: params.existingTransactionWithTxId ? 'Already used' : 'Unique',
      passed: notDuplicate,
    });

    const allPassed = txIdPresent && recNameMatch && recPhoneMatch && amountMatch && notDuplicate;

    // Calculate 5% fee & net
    const grossAmount = amountActual;
    const systemFee = Math.round(grossAmount * feeRate * 100) / 100;
    const netAmount = Math.round((grossAmount - systemFee) * 100) / 100;

    let message = 'Telebirr receipt verified successfully.';
    if (!allPassed) {
      const failed = checks.filter((c) => !c.passed).map((c) => c.label);
      message = `Verification failed: ${failed.join(', ')}`;
    }

    return {
      success: allPassed,
      verified: allPassed,
      message,
      customer_name: parsed.customer_name || 'Customer',
      amount: grossAmount,
      system_fee: systemFee,
      net_amount: netAmount,
      fee_rate: feeRate,
      receiver_name: recNameActual,
      receiver_phone: recPhoneActual,
      telebirr_tx_id: parsed.transaction_number,
      telebirr_receipt_url: parsed.receipt_url || `https://transactioninfo.ethiotelecom.et/receipt/${parsed.transaction_number}`,
      transferred_at: parsed.transferred_at,
      checks: {
        tx_id_present: txIdPresent,
        receiver_name_match: recNameMatch,
        receiver_phone_match: recPhoneMatch,
        amount_match: amountMatch,
        not_duplicate: notDuplicate,
      },
      details: checks,
    };
  }
}
