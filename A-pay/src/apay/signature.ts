import crypto from 'node:crypto';
import type { PostbackTransaction } from './types.js';

/**
 * Yes Pay Cryptographic Signature Utility
 *
 * As specified in Yes Pay Documentation:
 * $signature = sha1($access_key . $private_key . md5($transactions->toJson(JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)));
 *
 * Parameters passed to sha1:
 * 1. $access_key: The public access key configured in Yes Pay settings
 * 2. $private_key: The private secret key configured in Yes Pay settings
 * 3. md5(...): Hex digest of MD5 hash over the raw JSON representation of the transactions array
 */
export class APaySignature {
  /**
   * Computes the MD5 checksum of the transactions JSON array
   */
  public static computeTransactionsMd5(transactions: PostbackTransaction[] | string): string {
    const rawJson =
      typeof transactions === 'string'
        ? transactions
        : JSON.stringify(transactions);

    return crypto.createHash('md5').update(rawJson, 'utf8').digest('hex');
  }

  /**
   * Generates a Yes Pay postback signature
   */
  public static generateSignature(
    accessKey: string,
    privateKey: string,
    transactions: PostbackTransaction[] | string
  ): string {
    const transactionsMd5 = this.computeTransactionsMd5(transactions);
    const combinedString = `${accessKey}${privateKey}${transactionsMd5}`;
    return crypto.createHash('sha1').update(combinedString, 'utf8').digest('hex');
  }

  /**
   * Validates an incoming postback signature safely
   */
  public static verifySignature(
    receivedSignature: string,
    accessKey: string,
    privateKey: string,
    transactions: PostbackTransaction[] | string
  ): { valid: boolean; reason?: string } {
    if (!receivedSignature) {
      return { valid: false, reason: 'Missing signature in webhook payload' };
    }
    if (!accessKey) {
      return { valid: false, reason: 'Missing access_key' };
    }

    const expectedSignature = this.generateSignature(accessKey, privateKey, transactions);

    try {
      const receivedBuffer = Buffer.from(receivedSignature, 'hex');
      const expectedBuffer = Buffer.from(expectedSignature, 'hex');

      if (receivedBuffer.length !== expectedBuffer.length) {
        return { valid: false, reason: 'Signature length mismatch' };
      }

      const isValid = crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
      if (!isValid) {
        return { valid: false, reason: 'Signature mismatch' };
      }

      return { valid: true };
    } catch {
      // Fallback for non-hex format
      const isValid = receivedSignature.toLowerCase() === expectedSignature.toLowerCase();
      return isValid
        ? { valid: true }
        : { valid: false, reason: 'Invalid signature checksum' };
    }
  }
}

export { APaySignature as YesPaySignature };
