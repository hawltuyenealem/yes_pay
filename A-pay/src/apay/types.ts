/**
 * Yes Pay Ethiopia Payment Integration Types
 * Based on Yes Pay OpenAPI specification for Ethiopian market:
 * Supported systems: telebirr_fast_p2p, cbebirr_p2p, etb_fast, etb_mpesa_p2p, etb_p2p
 * Currency: ETB (Decimal places: 0 - integer amount)
 */

export type EthiopianPaymentSystem =
  | 'telebirr_fast_p2p'
  | 'cbebirr_p2p'
  | 'etb_fast'
  | 'etb_mpesa_p2p'
  | 'etb_p2p';

export type TransactionStatus = 'Pending' | 'Success' | 'Failed' | 'Rejected';

export interface APayConfig {
  apiKey: string;
  projectId: number;
  accessKey: string;
  privateKey: string;
  baseUrl?: string;
  useMockSandbox?: boolean;
}

export type YesPayConfig = APayConfig;

export interface PaymentSystemInfo {
  name: EthiopianPaymentSystem | string;
  currency: 'ETB' | string;
  deposit: boolean;
  withdrawal: boolean;
  min_deposit: string;
  max_deposit: string;
  min_withdrawals?: string;
  max_withdrawals?: string;
}

export interface PaymentSystemsInfoResponse {
  success: boolean;
  payment_systems?: PaymentSystemInfo[];
  message?: string;
  code?: number;
}

/**
 * Payment Gateway (Hosted Payment Page) Request
 */
export interface CreatePaymentPageRequest {
  currency: 'ETB' | string;
  payment_system: EthiopianPaymentSystem[];
  amount?: number;
  buttons?: number[];
  custom_transaction_id?: string;
  custom_user_id?: string;
  return_url: string;
  language?: 'EN' | 'AM' | string;
  data?: {
    phone_number?: string;
    account_number?: string;
  };
}

export interface CreatePaymentPageResponse {
  success: boolean;
  url?: string;
  order_id?: string;
  message?: string;
  code?: number;
}

/**
 * Direct Deposit Request (Host-to-Host / API Integration)
 */
export interface CbeBirrDepositData {
  /** Customer phone number from CBE Birr app (Pattern: ^251[0-9]{9}$, length 12) */
  phone_number: string;
}

export interface TelebirrDepositData {
  /** Customer phone number (Pattern: ^2519[0-9]{8}$, length 12) */
  phone_number: string;
}

export interface EtbFastDepositData {
  return_url: string;
}

export interface EtbMpesaDepositData {
  phone_number: string;
}

export interface CreateDepositRequest {
  amount: number; // Integer for ETB
  currency: 'ETB';
  payment_system: EthiopianPaymentSystem;
  custom_transaction_id?: string;
  custom_user_id: string;
  webhook_id?: string;
  data: CbeBirrDepositData | TelebirrDepositData | EtbFastDepositData | Record<string, unknown>;
}

export interface CbeBirrDepositResponseData {
  /** The phone number to which user must send the transfer in the CBE Birr app */
  phone_number: string;
  /** USSD deeplink for payment (e.g. tel:*847#) */
  paymentpage_url: string;
  /** String to generate QR code */
  qr_code: string;
}

export interface TelebirrDepositResponseData {
  /** The recipient's account/phone number to which user must transfer funds */
  receiver_phone_number: string;
}

export interface EtbFastDepositResponseData {
  paymentpage_url: string;
}

export interface CreateDepositResponse {
  success: boolean;
  status: 'Pending' | 'Failed';
  order_id: string;
  data?:
    | CbeBirrDepositResponseData
    | TelebirrDepositResponseData
    | EtbFastDepositResponseData
    | Record<string, unknown>;
  message?: string;
  code?: number;
}

/**
 * Deposit Activation Request
 */
export interface DepositActivationRequest {
  payment_system: EthiopianPaymentSystem;
  data: {
    /** Transaction ID / UTR or activation code from user */
    key: string;
  };
}

export interface DepositActivationResponse {
  success: boolean;
  order_id: string;
  message?: string;
  code?: number;
  data?: Record<string, unknown>;
}

/**
 * Deposit Information Request / Response
 */
export interface DepositInfoResponse {
  success: boolean;
  status: TransactionStatus;
  order_id: string;
  amount: number;
  currency: 'ETB' | string;
  payment_system: EthiopianPaymentSystem | string;
  custom_transaction_id?: string;
  custom_user_id: string;
  created_at: number;
  message?: string;
  code?: number;
}

/**
 * Payout (Withdrawal) Request & Response
 */
export interface CbeBirrWithdrawalData {
  /** Phone number to credit (Pattern: ^2519[0-9]{8}$, length 12) */
  phone_number: string;
}

export interface TelebirrWithdrawalData {
  /** Phone number to credit (Pattern: ^2519[0-9]{8}$, length 12) */
  phone_number: string;
}

export interface EtbFastWithdrawalData {
  account_number: string;
  bank_name:
    | 'telebirr'
    | 'CBEBirr'
    | 'Commercial Bank of Ethiopia (CBE)'
    | 'Awash Bank'
    | 'Dashen Bank'
    | 'Bank of Abyssinia'
    | 'M-Pesa'
    | string;
}

export interface CreateWithdrawalRequest {
  amount: number; // Integer for ETB
  currency: 'ETB';
  payment_system: EthiopianPaymentSystem;
  custom_transaction_id?: string;
  custom_user_id: string;
  webhook_id?: string;
  data: CbeBirrWithdrawalData | TelebirrWithdrawalData | EtbFastWithdrawalData | Record<string, unknown>;
}

export interface CreateWithdrawalResponse {
  success: boolean;
  status: 'Pending' | 'Failed';
  order_id: string;
  data?: Record<string, unknown>;
  message?: string;
  code?: number;
}

export interface WithdrawalInfoResponse {
  success: boolean;
  status: TransactionStatus;
  order_id: string;
  amount: number;
  currency: 'ETB' | string;
  payment_system: EthiopianPaymentSystem | string;
  custom_transaction_id?: string;
  custom_user_id: string;
  created_at: number;
  message?: string;
  code?: number;
}

/**
 * Yes Pay Postback / Webhook
 */
export interface PostbackTransaction {
  order_id: string;
  status: 'Success' | 'Failed' | 'Rejected';
  amount: number;
  currency: 'ETB' | string;
  payment_system: string;
  custom_transaction_id?: string;
  custom_user_id: string;
  created_at: number;
  activated_at?: number;
}

export interface PostbackPayload {
  access_key: string;
  signature: string;
  transactions: PostbackTransaction[];
}

export interface PostbackAckResponse {
  status: 'OK';
}

/**
 * Merchant Settings & Configuration
 */
export interface MerchantSettings {
  /** Configured Telebirr merchant phone number to receive customer transfers */
  telebirr_receiver_phone: string;
  /** Configured CBE Birr merchant wallet phone number (without country code) */
  cbebirr_receiver_phone: string;
  /** USSD code for CBE Birr (default: *847#) */
  cbebirr_ussd_code: string;
  /** Yes Pay API Key */
  api_key: string;
  /** Yes Pay Project ID */
  project_id: number;
  /** Yes Pay Access Key for Webhook verification */
  access_key: string;
  /** Yes Pay Private Key for Webhook verification */
  private_key: string;
  /** Postback Webhook URL */
  webhook_url: string;
  /** Use internal mock sandbox or live Yes Pay API */
  use_mock_sandbox: boolean;
  /** Registered deposit receiver name (e.g. Hawltu Yenelame) */
  deposit_receiver_name?: string;
  /** System commission percentage (e.g. 5.0 for 5%) */
  system_fee_percent?: number;
}

/**
 * Authentication Types
 */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'merchant' | 'viewer';
  merchant_name: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  success: boolean;
  token?: string;
  user?: AuthUser;
  message?: string;
}

/**
 * Merchant & Platform Dashboard Statistics
 */
export interface StatsOverview {
  total_volume_etb: number;
  total_balance_etb: number;
  total_deposits_etb: number;
  total_deposits_net_etb: number;
  total_withdrawals_etb: number;
  total_withdrawals_net_etb: number;
  total_transactions: number;
  successful_transactions: number;
  failed_transactions: number;
  success_rate: number;
  telebirr_balance_etb: number;
  cbebirr_balance_etb: number;
  total_system_fee_etb?: number;
  pending_approvals_count?: number;
  pending_deposits_count?: number;
  pending_withdrawals_count?: number;
}

