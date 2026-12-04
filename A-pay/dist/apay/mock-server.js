import crypto from 'node:crypto';
import { APaySignature } from './signature.js';
/**
 * Yes Pay Mock Sandbox Engine
 * Implements Yes Pay's OpenAPI 3.0.3 specification for Ethiopia (ETB)
 */
export class APayMockServer {
    transactions = new Map();
    projectId;
    accessKey;
    privateKey;
    webhookUrl;
    telebirrReceiverPhone = '251912846672';
    cbebirrReceiverPhone = '251912846672';
    cbebirrUssdCode = '*847#';
    constructor(projectId, accessKey, privateKey, webhookUrl) {
        this.projectId = projectId;
        this.accessKey = accessKey;
        this.privateKey = privateKey;
        this.webhookUrl = webhookUrl;
    }
    setWebhookUrl(url) {
        this.webhookUrl = url;
    }
    setReceiverConfig(config) {
        if (config.telebirrReceiverPhone)
            this.telebirrReceiverPhone = config.telebirrReceiverPhone;
        if (config.cbebirrReceiverPhone)
            this.cbebirrReceiverPhone = config.cbebirrReceiverPhone;
        if (config.cbebirrUssdCode)
            this.cbebirrUssdCode = config.cbebirrUssdCode;
    }
    getReceiverConfig() {
        return {
            telebirrReceiverPhone: this.telebirrReceiverPhone,
            cbebirrReceiverPhone: this.cbebirrReceiverPhone,
            cbebirrUssdCode: this.cbebirrUssdCode,
        };
    }
    generateOrderId() {
        return crypto.randomBytes(8).toString('hex');
    }
    /**
     * GET /Remotes/payment-systems-info
     */
    getPaymentSystemsInfo(projectId) {
        if (projectId !== this.projectId) {
            return { success: false, message: 'Invalid project_id', code: 400 };
        }
        return {
            success: true,
            payment_systems: [
                {
                    name: 'telebirr_fast_p2p',
                    currency: 'ETB',
                    deposit: true,
                    withdrawal: true,
                    min_deposit: '10',
                    max_deposit: '100000',
                    min_withdrawals: '10',
                    max_withdrawals: '100000',
                },
                {
                    name: 'cbebirr_p2p',
                    currency: 'ETB',
                    deposit: true,
                    withdrawal: true,
                    min_deposit: '10',
                    max_deposit: '150000',
                    min_withdrawals: '10',
                    max_withdrawals: '150000',
                },
                {
                    name: 'etb_fast',
                    currency: 'ETB',
                    deposit: true,
                    withdrawal: true,
                    min_deposit: '50',
                    max_deposit: '500000',
                    min_withdrawals: '50',
                    max_withdrawals: '500000',
                },
                {
                    name: 'etb_mpesa_p2p',
                    currency: 'ETB',
                    deposit: true,
                    withdrawal: true,
                    min_deposit: '10',
                    max_deposit: '50000',
                    min_withdrawals: '10',
                    max_withdrawals: '50000',
                },
                {
                    name: 'etb_p2p',
                    currency: 'ETB',
                    deposit: true,
                    withdrawal: true,
                    min_deposit: '10',
                    max_deposit: '25000',
                    min_withdrawals: '10',
                    max_withdrawals: '25000',
                },
            ],
        };
    }
    /**
     * POST /Remotes/create-payment-page
     */
    createPaymentPage(projectId, request) {
        if (projectId !== this.projectId) {
            return { success: false, message: 'Invalid project_id', code: 400 };
        }
        if (request.currency !== 'ETB') {
            return { success: false, message: 'Only ETB is supported for this project route', code: 400 };
        }
        const orderId = this.generateOrderId();
        const amount = request.amount || (request.buttons && request.buttons[0]) || 100;
        this.transactions.set(orderId, {
            order_id: orderId,
            type: 'payment_page',
            payment_system: request.payment_system[0] || 'telebirr_fast_p2p',
            amount,
            currency: 'ETB',
            custom_transaction_id: request.custom_transaction_id || `page_${Date.now()}`,
            custom_user_id: request.custom_user_id || 'user_demo',
            status: 'Pending',
            created_at: Math.floor(Date.now() / 1000),
            data: {
                buttons: request.buttons,
                return_url: request.return_url,
                language: request.language || 'EN',
            },
        });
        // Generate mock payment gateway URL
        const token = Buffer.from(JSON.stringify({ id: orderId, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64');
        const mockGatewayUrl = `https://a-pay.one/pay?token=${token}&order_id=${orderId}`;
        return {
            success: true,
            url: mockGatewayUrl,
            order_id: orderId,
        };
    }
    /**
     * POST /Remotes/create-deposit
     */
    createDeposit(projectId, request) {
        if (projectId !== this.projectId) {
            return { success: false, status: 'Failed', order_id: '', message: 'Invalid project_id', code: 400 };
        }
        if (request.currency !== 'ETB') {
            return {
                success: false,
                status: 'Failed',
                order_id: '',
                message: 'Invalid currency for Ethiopian route',
                code: 400,
            };
        }
        // ETB requires integer amounts
        if (!Number.isInteger(request.amount) || request.amount <= 0) {
            return {
                success: false,
                status: 'Failed',
                order_id: '',
                message: 'ETB currency requires positive integer amount',
                code: 400,
            };
        }
        const orderId = this.generateOrderId();
        const customTxId = request.custom_transaction_id || `tx_${Date.now()}`;
        // System-specific validation and response matching Yes Pay OpenAPI 3.0.3
        if (request.payment_system === 'cbebirr_p2p') {
            const data = request.data;
            if (!data?.phone_number || !/^251[0-9]{9}$/.test(data.phone_number)) {
                return {
                    success: false,
                    status: 'Failed',
                    order_id: orderId,
                    message: 'payment system data is not valid: CBE Birr phone must match ^251[0-9]{9}$',
                    code: 400,
                };
            }
            // CBE Birr returns USSD deeplink, merchant phone to transfer to, and QR payload
            const merchantPhone = this.cbebirrReceiverPhone;
            const ussdCode = this.cbebirrUssdCode;
            const qrData = `cbebirr://pay?merchant=${merchantPhone}&ref=${orderId}&amount=${request.amount}`;
            this.transactions.set(orderId, {
                order_id: orderId,
                type: 'deposit',
                payment_system: 'cbebirr_p2p',
                amount: request.amount,
                currency: 'ETB',
                custom_transaction_id: customTxId,
                custom_user_id: request.custom_user_id,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                customer_phone: data.phone_number,
                receiver_phone: merchantPhone,
                data: {
                    paymentpage_url: `tel:${encodeURIComponent(ussdCode)}`,
                    phone_number: merchantPhone,
                    qr_code: qrData,
                },
            });
            return {
                success: true,
                status: 'Pending',
                order_id: orderId,
                data: {
                    phone_number: merchantPhone,
                    paymentpage_url: `tel:${encodeURIComponent(ussdCode)}`,
                    qr_code: qrData,
                },
            };
        }
        if (request.payment_system === 'telebirr_fast_p2p') {
            const data = request.data;
            if (!data?.phone_number || !/^2519[0-9]{8}$/.test(data.phone_number)) {
                return {
                    success: false,
                    status: 'Failed',
                    order_id: orderId,
                    message: 'payment system data is not valid: Telebirr phone must match ^2519[0-9]{8}$',
                    code: 400,
                };
            }
            // Telebirr Fast P2P returns recipient merchant account phone number
            const merchantReceiverPhone = this.telebirrReceiverPhone;
            this.transactions.set(orderId, {
                order_id: orderId,
                type: 'deposit',
                payment_system: 'telebirr_fast_p2p',
                amount: request.amount,
                currency: 'ETB',
                custom_transaction_id: customTxId,
                custom_user_id: request.custom_user_id,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                customer_phone: data.phone_number,
                receiver_phone: merchantReceiverPhone,
                data: {
                    receiver_phone_number: merchantReceiverPhone,
                },
            });
            return {
                success: true,
                status: 'Pending',
                order_id: orderId,
                data: {
                    receiver_phone_number: merchantReceiverPhone,
                },
            };
        }
        if (request.payment_system === 'etb_fast') {
            const hostedUrl = `https://a-pay.one/hosted/etb/${orderId}`;
            this.transactions.set(orderId, {
                order_id: orderId,
                type: 'deposit',
                payment_system: 'etb_fast',
                amount: request.amount,
                currency: 'ETB',
                custom_transaction_id: customTxId,
                custom_user_id: request.custom_user_id,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                data: { paymentpage_url: hostedUrl },
            });
            return {
                success: true,
                status: 'Pending',
                order_id: orderId,
                data: {
                    paymentpage_url: hostedUrl,
                },
            };
        }
        return {
            success: false,
            status: 'Failed',
            order_id: orderId,
            message: 'no payment system found with such params or payment system is disabled',
            code: 400,
        };
    }
    /**
     * POST /Remotes/deposit-activate
     */
    activateDeposit(projectId, orderId, key) {
        if (projectId !== this.projectId) {
            return { success: false, order_id: orderId, message: 'Invalid project_id', code: 400 };
        }
        const tx = this.transactions.get(orderId);
        if (!tx) {
            return { success: false, order_id: orderId, message: 'invalid order', code: 404 };
        }
        tx.activation_key = key;
        return {
            success: true,
            order_id: orderId,
        };
    }
    /**
     * GET /Remotes/deposit-info
     */
    getDepositInfo(projectId, orderId, customTransactionId) {
        if (projectId !== this.projectId) {
            return {
                success: false,
                status: 'Failed',
                order_id: '',
                amount: 0,
                currency: 'ETB',
                payment_system: '',
                custom_user_id: '',
                created_at: 0,
                message: 'Invalid project_id',
                code: 400,
            };
        }
        let tx;
        if (orderId) {
            tx = this.transactions.get(orderId);
        }
        else if (customTransactionId) {
            for (const t of this.transactions.values()) {
                if (t.custom_transaction_id === customTransactionId) {
                    tx = t;
                    break;
                }
            }
        }
        if (!tx) {
            return {
                success: false,
                status: 'Failed',
                order_id: orderId || '',
                amount: 0,
                currency: 'ETB',
                payment_system: '',
                custom_user_id: '',
                created_at: 0,
                message: 'invalid order',
                code: 404,
            };
        }
        return {
            success: true,
            status: tx.status,
            order_id: tx.order_id,
            amount: tx.amount,
            currency: tx.currency,
            payment_system: tx.payment_system,
            custom_transaction_id: tx.custom_transaction_id,
            custom_user_id: tx.custom_user_id,
            created_at: tx.created_at,
        };
    }
    /**
     * POST /Remotes/create-withdrawal (Payouts to Ethiopian Wallets)
     */
    createWithdrawal(projectId, request) {
        if (projectId !== this.projectId) {
            return { success: false, status: 'Failed', order_id: '', message: 'Invalid project_id', code: 400 };
        }
        if (request.currency !== 'ETB') {
            return { success: false, status: 'Failed', order_id: '', message: 'Invalid currency', code: 400 };
        }
        const orderId = this.generateOrderId();
        const customTxId = request.custom_transaction_id || `w_${Date.now()}`;
        if (request.payment_system === 'telebirr_fast_p2p' ||
            request.payment_system === 'cbebirr_p2p') {
            const data = request.data;
            if (!data?.phone_number || !/^2519[0-9]{8}$/.test(data.phone_number)) {
                return {
                    success: false,
                    status: 'Failed',
                    order_id: orderId,
                    message: 'payment system data is not valid: Phone number must match ^2519[0-9]{8}$',
                    code: 400,
                };
            }
        }
        this.transactions.set(orderId, {
            order_id: orderId,
            type: 'withdrawal',
            payment_system: request.payment_system,
            amount: request.amount,
            currency: 'ETB',
            custom_transaction_id: customTxId,
            custom_user_id: request.custom_user_id,
            status: 'Pending',
            created_at: Math.floor(Date.now() / 1000),
            data: request.data,
        });
        return {
            success: true,
            status: 'Pending',
            order_id: orderId,
            data: {},
        };
    }
    /**
     * GET /Remotes/withdrawal-info
     */
    getWithdrawalInfo(projectId, orderId, customTransactionId) {
        const depositInfo = this.getDepositInfo(projectId, orderId, customTransactionId);
        return {
            ...depositInfo,
            status: depositInfo.status,
        };
    }
    /**
     * Updates transaction status and dispatches signed Yes Pay Postback
     */
    async triggerStatusUpdate(orderId, newStatus, targetWebhookUrl) {
        const tx = this.transactions.get(orderId);
        if (!tx) {
            return { success: false, error: `Transaction ${orderId} not found` };
        }
        tx.status = newStatus;
        const txItem = {
            order_id: tx.order_id,
            status: newStatus,
            amount: tx.amount,
            currency: tx.currency,
            payment_system: tx.payment_system,
            custom_transaction_id: tx.custom_transaction_id,
            custom_user_id: tx.custom_user_id,
            created_at: tx.created_at,
            activated_at: Math.floor(Date.now() / 1000),
        };
        const transactionsArray = [txItem];
        const signature = APaySignature.generateSignature(this.accessKey, this.privateKey, transactionsArray);
        const postbackPayload = {
            access_key: this.accessKey,
            signature,
            transactions: transactionsArray,
        };
        const urlToSend = targetWebhookUrl || this.webhookUrl;
        if (!urlToSend) {
            return { success: true, postbackPayload };
        }
        try {
            const res = await fetch(urlToSend, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(postbackPayload),
            });
            const responseText = await res.text();
            return {
                success: res.ok,
                postbackPayload,
                responseStatus: `${res.status} - ${responseText}`,
            };
        }
        catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            return {
                success: false,
                postbackPayload,
                error: `Webhook delivery failed: ${errMsg}`,
            };
        }
    }
    /**
     * Helper to retrieve all in-memory mock transactions
     */
    getAllTransactions() {
        return Array.from(this.transactions.values()).reverse();
    }
}
export { APayMockServer as YesPayMockServer };
