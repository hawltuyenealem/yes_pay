import { APaySignature } from './signature.js';
import { APayMockServer } from './mock-server.js';
export class APayClient {
    apiKey;
    projectId;
    accessKey;
    privateKey;
    baseUrl;
    useMockSandbox;
    mockServer;
    constructor(config, webhookUrl) {
        this.apiKey = config.apiKey;
        this.projectId = config.projectId;
        this.accessKey = config.accessKey;
        this.privateKey = config.privateKey;
        this.baseUrl = (config.baseUrl || 'https://api.a-pay.one').replace(/\/$/, '');
        this.useMockSandbox = config.useMockSandbox ?? true;
        if (this.useMockSandbox) {
            this.mockServer = new APayMockServer(this.projectId, this.accessKey, this.privateKey, webhookUrl);
        }
    }
    getMockServer() {
        return this.mockServer;
    }
    isSandbox() {
        return this.useMockSandbox;
    }
    setReceiverConfig(config) {
        if (this.mockServer) {
            this.mockServer.setReceiverConfig(config);
        }
    }
    getReceiverConfig() {
        if (this.mockServer) {
            return this.mockServer.getReceiverConfig();
        }
        return {
            telebirrReceiverPhone: '251912846672',
            cbebirrReceiverPhone: '251912846672',
            cbebirrUssdCode: '*847#',
        };
    }
    updateCredentials(config) {
        if (config.apiKey !== undefined)
            this.apiKey = config.apiKey;
        if (config.projectId !== undefined)
            this.projectId = config.projectId;
        if (config.accessKey !== undefined)
            this.accessKey = config.accessKey;
        if (config.privateKey !== undefined)
            this.privateKey = config.privateKey;
        if (config.baseUrl !== undefined)
            this.baseUrl = config.baseUrl.replace(/\/$/, '');
        if (config.useMockSandbox !== undefined)
            this.useMockSandbox = config.useMockSandbox;
        if (this.useMockSandbox && !this.mockServer) {
            this.mockServer = new APayMockServer(this.projectId, this.accessKey, this.privateKey, config.webhookUrl);
        }
        else if (this.mockServer && config.webhookUrl) {
            this.mockServer.setWebhookUrl(config.webhookUrl);
        }
    }
    getHeaders() {
        return {
            'Content-Type': 'application/json',
            apikey: this.apiKey,
        };
    }
    /**
     * 1. Query connected payment systems for Ethiopia (ETB) and their limits
     * GET /Remotes/payment-systems-info?project_id={projectId}
     */
    async getPaymentSystemsInfo() {
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.getPaymentSystemsInfo(this.projectId);
        }
        const url = `${this.baseUrl}/Remotes/payment-systems-info?project_id=${this.projectId}`;
        const res = await fetch(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 2. Hosted Payment Page Integration
     * POST /Remotes/create-payment-page?project_id={projectId}
     */
    async createPaymentPage(params) {
        const payload = {
            currency: 'ETB',
            payment_system: params.payment_system,
            amount: params.amount,
            buttons: params.buttons,
            custom_transaction_id: params.custom_transaction_id,
            custom_user_id: params.custom_user_id,
            return_url: params.return_url,
            language: params.language || 'EN',
            data: params.data,
        };
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.createPaymentPage(this.projectId, payload);
        }
        const url = `${this.baseUrl}/Remotes/create-payment-page?project_id=${this.projectId}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 3. Direct Deposit Creation (Host-to-Host API Integration for Telebirr & CBE Birr)
     * POST /Remotes/create-deposit?project_id={projectId}
     */
    async createDeposit(params) {
        const payload = {
            amount: Math.round(params.amount), // ETB must be integer
            currency: 'ETB',
            payment_system: params.payment_system,
            custom_transaction_id: params.custom_transaction_id,
            custom_user_id: params.custom_user_id,
            webhook_id: params.webhook_id,
            data: params.data,
        };
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.createDeposit(this.projectId, payload);
        }
        const url = `${this.baseUrl}/Remotes/create-deposit?project_id=${this.projectId}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 4. Deposit Activation (For payment methods that require user activation / UTR code)
     * POST /Remotes/deposit-activate?project_id={projectId}&order_id={orderId}
     */
    async activateDeposit(orderId, key, paymentSystem = 'etb_p2p') {
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.activateDeposit(this.projectId, orderId, key);
        }
        const url = `${this.baseUrl}/Remotes/deposit-activate?project_id=${this.projectId}&order_id=${encodeURIComponent(orderId)}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                payment_system: paymentSystem,
                data: { key },
            }),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 5. Query Deposit Information
     * GET /Remotes/deposit-info?project_id={projectId}&order_id={orderId}
     */
    async getDepositInfo(orderId, customTransactionId) {
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.getDepositInfo(this.projectId, orderId, customTransactionId);
        }
        const query = new URLSearchParams({ project_id: String(this.projectId) });
        if (orderId)
            query.set('order_id', orderId);
        if (customTransactionId)
            query.set('custom_transaction_id', customTransactionId);
        const url = `${this.baseUrl}/Remotes/deposit-info?${query.toString()}`;
        const res = await fetch(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 6. Create Payout (Withdrawal to Telebirr or CBE Birr)
     * POST /Remotes/create-withdrawal?project_id={projectId}
     */
    async createWithdrawal(params) {
        const payload = {
            amount: Math.round(params.amount),
            currency: 'ETB',
            payment_system: params.payment_system,
            custom_transaction_id: params.custom_transaction_id,
            custom_user_id: params.custom_user_id,
            webhook_id: params.webhook_id,
            data: params.data,
        };
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.createWithdrawal(this.projectId, payload);
        }
        const url = `${this.baseUrl}/Remotes/create-withdrawal?project_id=${this.projectId}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 7. Query Withdrawal Information
     * GET /Remotes/withdrawal-info?project_id={projectId}&order_id={orderId}
     */
    async getWithdrawalInfo(orderId, customTransactionId) {
        if (this.useMockSandbox && this.mockServer) {
            return this.mockServer.getWithdrawalInfo(this.projectId, orderId, customTransactionId);
        }
        const query = new URLSearchParams({ project_id: String(this.projectId) });
        if (orderId)
            query.set('order_id', orderId);
        if (customTransactionId)
            query.set('custom_transaction_id', customTransactionId);
        const url = `${this.baseUrl}/Remotes/withdrawal-info?${query.toString()}`;
        const res = await fetch(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });
        const data = await res.json();
        return data;
    }
    /**
     * 8. Verify and Process Incoming Postback Webhook
     * Verifies the SHA1-MD5 cryptographic signature
     */
    verifyPostback(payload) {
        const result = APaySignature.verifySignature(payload.signature, this.accessKey, this.privateKey, payload.transactions);
        if (!result.valid) {
            return { valid: false, reason: result.reason };
        }
        return {
            valid: true,
            transactions: payload.transactions,
        };
    }
}
