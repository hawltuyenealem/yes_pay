import express from 'express';
import cors from 'cors';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createGamesRouter } from './games/router.js';
import dotenv from 'dotenv';
import QRCode from 'qrcode';
import { APayClient } from './apay/client.js';
import { TelebirrVerifier } from './apay/telebirr-verifier.js';
import { createV1Router, getSwaggerHtml, openApiSpec } from './apay/index.js';
import { runMigrations, userRepository, settingsRepository, transactionRepository, webhookLogRepository, getDatabase, getDatabasePath, } from './db/index.js';
dotenv.config();
// Auto-run SQLite migrations on server boot
const migrationInit = runMigrations();
if (migrationInit.appliedCount > 0) {
    console.log(`[Database] Applied ${migrationInit.appliedCount} migration(s). Database ready at: ${getDatabasePath()}`);
}
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || `http://localhost:${PORT}`;
const WEBHOOK_URL = process.env.WEBHOOK_URL || `${HOST}/api/webhook/postback`;
const configuredCorsOrigins = new Set([
    HOST.replace(/\/$/, ''),
    ...(process.env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean),
]);
// Middleware
app.use(cors({
    origin(origin, callback) {
        const isLocalDevelopmentOrigin = process.env.NODE_ENV !== 'production'
            && /^http:\/\/(localhost|127\.0\.0\.1):51\d{2}$/.test(origin || '');
        if (!origin || configuredCorsOrigins.has(origin.replace(/\/$/, '')) || isLocalDevelopmentOrigin) {
            callback(null, true);
            return;
        }
        callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'x-api-key'],
}));
app.use(express.json());
const frontendDist = path.resolve(__dirname, '../web/dist');
app.use(express.static(frontendDist));
// Retrieve persisted Merchant Settings from SQLite database
let merchantSettings = settingsRepository.getSettings();
merchantSettings = {
    ...merchantSettings,
    api_key: process.env.APAY_API_KEY || merchantSettings.api_key,
    project_id: process.env.APAY_PROJECT_ID ? Number(process.env.APAY_PROJECT_ID) : merchantSettings.project_id,
    access_key: process.env.APAY_ACCESS_KEY || merchantSettings.access_key,
    private_key: process.env.APAY_PRIVATE_KEY || merchantSettings.private_key,
    webhook_url: process.env.WEBHOOK_URL || merchantSettings.webhook_url,
    use_mock_sandbox: process.env.NODE_ENV === 'production'
        ? false
        : process.env.USE_MOCK_SANDBOX === undefined
            ? merchantSettings.use_mock_sandbox
            : process.env.USE_MOCK_SANDBOX === 'true',
};
if (process.env.NODE_ENV === 'production') {
    const requiredEnv = ['APAY_API_KEY', 'APAY_PROJECT_ID', 'APAY_ACCESS_KEY', 'APAY_PRIVATE_KEY', 'CORS_ORIGINS'];
    const missingEnv = requiredEnv.filter((name) => !process.env[name]?.trim());
    if (missingEnv.length > 0) {
        throw new Error(`Missing required production environment variables: ${missingEnv.join(', ')}`);
    }
    const exampleCredentials = new Set([
        'test_apikey_ethiopia_88726',
        'mrOYReXJphqo7lkL',
        'sec_key_sample_7493a8e91',
    ]);
    if ([process.env.APAY_API_KEY, process.env.APAY_ACCESS_KEY, process.env.APAY_PRIVATE_KEY].some((value) => exampleCredentials.has(value || ''))) {
        throw new Error('Production gateway credentials must not use the sample values');
    }
    if (!Number.isSafeInteger(Number(process.env.APAY_PROJECT_ID)) || Number(process.env.APAY_PROJECT_ID) <= 0) {
        throw new Error('APAY_PROJECT_ID must be a positive integer in production');
    }
    if (!HOST.startsWith('https://') || !WEBHOOK_URL.startsWith('https://')) {
        throw new Error('Production HOST and WEBHOOK_URL must use HTTPS');
    }
    const productionOrigins = (process.env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean);
    if (productionOrigins.length === 0 || productionOrigins.some((origin) => !origin.startsWith('https://'))) {
        throw new Error('Production CORS_ORIGINS must contain trusted HTTPS origins only');
    }
    if (process.env.USE_MOCK_SANDBOX !== 'false') {
        throw new Error('Production requires USE_MOCK_SANDBOX=false');
    }
    const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || '';
    const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
    if (!bootstrapEmail || !bootstrapEmail.includes('@') || bootstrapPassword.length < 16) {
        throw new Error('Production requires a valid BOOTSTRAP_ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of at least 16 characters');
    }
    const seededAdminEmails = new Set(['admin@yespay.et', 'admin@a-pay.et', 'merchant@yespay.et']);
    if (seededAdminEmails.has(bootstrapEmail)) {
        throw new Error('Production bootstrap admin must not use a seeded demo account');
    }
    const database = getDatabase();
    const existingBootstrapUser = database.prepare('SELECT role FROM users WHERE email = ?').get(bootstrapEmail);
    if (existingBootstrapUser && existingBootstrapUser.role !== 'admin') {
        throw new Error('BOOTSTRAP_ADMIN_EMAIL is already assigned to a non-admin account');
    }
    const now = Math.floor(Date.now() / 1000);
    const seedIds = ['usr_admin_001', 'usr_admin_apay', 'usr_merch_002', 'usr_merch_003', 'usr_merch_004', 'usr_merch_005', 'usr_merch_006'];
    database.prepare(`UPDATE users SET is_active = 0, updated_at = ? WHERE id IN (${seedIds.map(() => '?').join(', ')})`).run(now, ...seedIds);
    const bootstrapId = `usr_admin_${crypto.randomBytes(12).toString('hex')}`;
    const bootstrapSalt = crypto.randomBytes(16).toString('hex');
    const bootstrapHash = crypto.scryptSync(bootstrapPassword, bootstrapSalt, 64).toString('hex');
    database.prepare(`
    INSERT INTO users (id, email, password_hash, password_salt, name, role, merchant_name, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'admin', ?, 1, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      password_hash = excluded.password_hash,
      password_salt = excluded.password_salt,
      name = excluded.name,
      role = 'admin',
      merchant_name = excluded.merchant_name,
      is_active = 1,
      updated_at = excluded.updated_at
  `).run(bootstrapId, bootstrapEmail, bootstrapHash, bootstrapSalt, process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'admin', 'Yes Pay Platform', now, now);
    database.prepare('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)').run(bootstrapEmail);
}
function getPublicSettings(settings) {
    return {
        telebirr_receiver_phone: settings.telebirr_receiver_phone,
        cbebirr_receiver_phone: settings.cbebirr_receiver_phone,
        cbebirr_ussd_code: settings.cbebirr_ussd_code,
        deposit_receiver_name: settings.deposit_receiver_name || 'Hawltu Yenelame',
        system_fee_percent: settings.system_fee_percent ?? 5.0,
        webhook_url: settings.webhook_url,
        use_mock_sandbox: settings.use_mock_sandbox,
    };
}
// Initialize Yes Pay Client
const apayClient = new APayClient({
    apiKey: merchantSettings.api_key,
    projectId: merchantSettings.project_id,
    accessKey: merchantSettings.access_key,
    privateKey: merchantSettings.private_key,
    baseUrl: process.env.YESPAY_BASE_URL || process.env.APAY_BASE_URL || 'https://api.a-pay.one',
    useMockSandbox: merchantSettings.use_mock_sandbox,
}, merchantSettings.webhook_url || WEBHOOK_URL);
// Synchronize initial receiver configuration
apayClient.setReceiverConfig({
    telebirrReceiverPhone: merchantSettings.telebirr_receiver_phone,
    cbebirrReceiverPhone: merchantSettings.cbebirr_receiver_phone,
    cbebirrUssdCode: merchantSettings.cbebirr_ussd_code,
});
// =========================================================================
// DEVELOPER & BETTING SITES API (v1) + SWAGGER DOCUMENTATION
// =========================================================================
app.use('/api/v1', createV1Router(apayClient));
// Interactive Swagger UI documentation endpoints
app.get(['/docs', '/api/docs', '/swagger'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.send(getSwaggerHtml('/api/v1/openapi.json'));
});
app.get(['/api/docs/swagger.json', '/openapi.json'], (_req, res) => {
    res.json(openApiSpec);
});
// Auth Helper: validate session token against SQLite sessions table
function getAuthUser(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader)
        return null;
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    return userRepository.validateSession(token);
}
function requireAuth(req, res, next) {
    const user = getAuthUser(req);
    if (!user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
    }
    res.locals.authUser = user;
    next();
}
function requireAdmin(req, res, next) {
    const user = getAuthUser(req);
    if (!user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
    }
    if (user.role !== 'admin') {
        res.status(403).json({ success: false, message: 'Admin access required' });
        return;
    }
    res.locals.authUser = user;
    next();
}
app.use('/api/games', createGamesRouter(requireAuth, requireAdmin));
function requireOrderAccess(req, res, next) {
    const user = res.locals.authUser;
    const orderId = req.params.orderId;
    const transaction = transactionRepository.findById(orderId);
    if (!transaction || (user.role !== 'admin' && transaction.merchant_id !== user.id)) {
        res.status(404).json({ success: false, message: 'Transaction not found' });
        return;
    }
    res.locals.transaction = transaction;
    next();
}
function serializeWebhookLog(log, orderIds) {
    const transactions = log.transactions.filter((transaction) => !orderIds || orderIds.has(transaction.order_id));
    if (transactions.length === 0)
        return null;
    const firstTransaction = transactions[0];
    return {
        id: log.id,
        order_id: firstTransaction.order_id,
        status: firstTransaction.status,
        created_at: log.received_at,
        signature_valid: log.signature_valid,
        transactions_count: transactions.length,
        transactions: transactions.map((transaction) => ({
            order_id: transaction.order_id,
            status: transaction.status,
            amount: transaction.amount,
            currency: transaction.currency,
            payment_system: transaction.payment_system,
            created_at: transaction.created_at,
        })),
    };
}
function getWebhookSummaries(orderIds) {
    return webhookLogRepository.findAll(50)
        .map((log) => serializeWebhookLog(log, orderIds))
        .filter((log) => log !== null);
}
// =========================================================================
// AUTHENTICATION ROUTES
// =========================================================================
/**
 * POST /api/auth/login
 * Authenticate merchant user
 */
app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password required' });
    }
    const user = userRepository.verifyCredentials(email, password);
    if (!user) {
        return res.status(401).json({
            success: false,
            message: 'Invalid email or password',
        });
    }
    const token = userRepository.createSession(user.id);
    res.json({
        success: true,
        token,
        user,
    });
});
/**
 * GET /api/auth/me
 * Validate current merchant session
 */
app.get('/api/auth/me', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    res.json({ success: true, user });
});
/**
 * POST /api/auth/logout
 * Log out current session
 */
app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        userRepository.deleteSession(token);
    }
    res.json({ success: true, message: 'Logged out successfully' });
});
// =========================================================================
// MERCHANT MANAGEMENT ROUTES (SYSTEM OWNER / ADMIN ONLY)
// =========================================================================
/**
 * GET /api/merchants
 * Admin-only: Retrieve all registered merchants with processing statistics
 */
app.get('/api/merchants', requireAdmin, (_req, res) => {
    const merchants = userRepository.getMerchantsOverview();
    const activeCount = userRepository.getActiveMerchantsCount();
    res.json({
        success: true,
        merchants,
        active_count: activeCount,
    });
});
/**
 * POST /api/merchants
 * Admin-only: Create and onboard a new merchant business account
 */
app.post('/api/merchants', requireAdmin, (req, res) => {
    const { name, email, password, merchant_name } = req.body;
    if (!name || !email || !password || !merchant_name) {
        return res.status(400).json({
            success: false,
            message: 'Name, business name, email, and password are required',
        });
    }
    const existing = userRepository.findByEmail(email);
    if (existing) {
        return res.status(400).json({
            success: false,
            message: `A merchant account with email '${email}' already exists`,
        });
    }
    const newMerchant = userRepository.create({
        name: String(name),
        email: String(email),
        password: String(password),
        merchant_name: String(merchant_name),
        role: 'merchant',
    });
    res.status(201).json({
        success: true,
        message: `Merchant '${merchant_name}' created successfully`,
        merchant: newMerchant,
    });
});
/**
 * PUT /api/merchants/:id/status
 * Admin-only: Activate or suspend a merchant account
 */
app.put('/api/merchants/:id/status', requireAdmin, (req, res) => {
    const { id } = req.params;
    const { is_active } = req.body;
    const success = userRepository.toggleMerchantStatus(id, Boolean(is_active));
    if (!success) {
        return res.status(404).json({ success: false, message: 'Merchant not found' });
    }
    res.json({
        success: true,
        message: `Merchant has been ${is_active ? 'activated' : 'suspended'}`,
    });
});
// =========================================================================
// SETTINGS & CONFIGURATION ROUTES
// =========================================================================
/**
 * GET /api/settings
 * Retrieve merchant settings and receiver phone numbers from database
 */
app.get('/api/settings', requireAdmin, (_req, res) => {
    const current = settingsRepository.getSettings();
    res.json({
        success: true,
        settings: {
            ...getPublicSettings(merchantSettings),
            receiver_config: apayClient.getReceiverConfig(),
        },
    });
});
/**
 * PUT /api/settings
 * Update merchant settings, receiver numbers, USSD codes, and API credentials
 */
app.put('/api/settings', requireAdmin, (req, res) => {
    const allowedUpdates = {
        telebirr_receiver_phone: req.body.telebirr_receiver_phone,
        cbebirr_receiver_phone: req.body.cbebirr_receiver_phone,
        cbebirr_ussd_code: req.body.cbebirr_ussd_code,
        deposit_receiver_name: req.body.deposit_receiver_name,
        system_fee_percent: req.body.system_fee_percent,
        webhook_url: process.env.NODE_ENV === 'production' ? WEBHOOK_URL : req.body.webhook_url,
        use_mock_sandbox: process.env.NODE_ENV === 'production' ? false : req.body.use_mock_sandbox,
    };
    const updated = settingsRepository.updateSettings(allowedUpdates);
    updated.api_key = merchantSettings.api_key;
    updated.project_id = merchantSettings.project_id;
    updated.access_key = merchantSettings.access_key;
    updated.private_key = merchantSettings.private_key;
    merchantSettings = updated;
    // Synchronize client and mock server
    apayClient.setReceiverConfig({
        telebirrReceiverPhone: updated.telebirr_receiver_phone,
        cbebirrReceiverPhone: updated.cbebirr_receiver_phone,
        cbebirrUssdCode: updated.cbebirr_ussd_code,
    });
    apayClient.updateCredentials({
        apiKey: updated.api_key,
        projectId: updated.project_id,
        accessKey: updated.access_key,
        privateKey: updated.private_key,
        useMockSandbox: updated.use_mock_sandbox,
        webhookUrl: updated.webhook_url,
    });
    console.log('[Settings Updated in Database]', {
        telebirr_receiver_phone: updated.telebirr_receiver_phone,
        cbebirr_receiver_phone: updated.cbebirr_receiver_phone,
        cbebirr_ussd_code: updated.cbebirr_ussd_code,
        use_mock_sandbox: updated.use_mock_sandbox,
    });
    res.json({
        success: true,
        message: 'Settings updated successfully',
        settings: getPublicSettings(updated),
    });
});
// =========================================================================
// STATS & OVERVIEW ROUTE
// =========================================================================
/**
 * GET /api/stats
 * Aggregate metrics: Total Volume in ETB, Success Rate, and Balances
 */
app.get('/api/stats', requireAuth, (_req, res) => {
    const user = res.locals.authUser;
    const merchantId = user.role === 'admin' ? undefined : user.id;
    const stats = transactionRepository.getStats(merchantId);
    const activeMerchants = user && user.role === 'admin' ? userRepository.getActiveMerchantsCount() : undefined;
    res.json({
        success: true,
        user_role: user?.role || 'public',
        stats: {
            ...stats,
            active_merchants: activeMerchants,
        },
    });
});
// =========================================================================
// PAYMENT OPERATIONS ROUTES
// =========================================================================
/**
 * 1. GET /api/payment-systems
 * Fetch available payment methods and limits for Ethiopia (ETB)
 */
app.get('/api/payment-systems', async (req, res) => {
    try {
        const info = await apayClient.getPaymentSystemsInfo();
        res.json(info);
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 2. POST /api/deposit/hosted
 * Create Yes Pay Hosted Payment Page link (with amount buttons or fixed amount)
 */
app.post('/api/deposit/hosted', requireAuth, async (req, res) => {
    try {
        const { amount, buttons, payment_systems, return_url, language } = req.body;
        const customTxId = `hosted_${Date.now()}`;
        const customUserId = req.body.custom_user_id || 'user_eth_01';
        const systems = payment_systems && payment_systems.length > 0
            ? payment_systems
            : ['telebirr_fast_p2p', 'cbebirr_p2p'];
        const response = await apayClient.createPaymentPage({
            currency: 'ETB',
            payment_system: systems,
            amount: amount ? Math.round(Number(amount)) : undefined,
            buttons: buttons || [50, 100, 200, 500, 1000],
            custom_transaction_id: customTxId,
            custom_user_id: customUserId,
            return_url: return_url || `${HOST}?status=return`,
            language: language || 'EN',
        });
        const user = res.locals.authUser;
        const merchantId = user.id;
        if (response.success && response.order_id) {
            transactionRepository.insert({
                order_id: response.order_id,
                type: 'hosted',
                payment_system: systems.join(','),
                amount: amount || 0,
                currency: 'ETB',
                merchant_id: merchantId,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                custom_transaction_id: customTxId,
                custom_user_id: customUserId,
                paymentpage_url: response.url,
            });
        }
        res.json(response);
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 3. POST /api/deposit/direct
 * Direct API Deposit (Host-to-Host) for Telebirr & CBE Birr
 */
app.post('/api/deposit/direct', requireAuth, async (req, res) => {
    try {
        const { amount, payment_system, phone_number, custom_user_id } = req.body;
        if (!amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: 'Amount must be a positive integer in ETB' });
        }
        if (!payment_system || (payment_system !== 'cbebirr_p2p' && payment_system !== 'telebirr_fast_p2p')) {
            return res.status(400).json({
                success: false,
                message: 'Invalid payment_system. Supported: cbebirr_p2p, telebirr_fast_p2p',
            });
        }
        // Format phone to 251XXXXXXXXX
        let formattedPhone = String(phone_number || '').trim().replace(/^\+/, '').replace(/\s+/g, '');
        if (formattedPhone.startsWith('0')) {
            formattedPhone = '251' + formattedPhone.substring(1);
        }
        if (formattedPhone.length === 9 && (formattedPhone.startsWith('9') || formattedPhone.startsWith('7'))) {
            formattedPhone = '251' + formattedPhone;
        }
        // Validation patterns from Yes Pay spec
        if (payment_system === 'telebirr_fast_p2p') {
            if (!/^2519[0-9]{8}$/.test(formattedPhone)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid Telebirr phone number. Must match 2519XXXXXXXX (e.g. 251912345678 or 0912345678)',
                });
            }
        }
        else if (payment_system === 'cbebirr_p2p') {
            if (!/^251[0-9]{9}$/.test(formattedPhone)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid CBE Birr phone number. Must match 251XXXXXXXXX (e.g. 251912345678)',
                });
            }
        }
        const customTxId = `direct_${payment_system}_${Date.now()}`;
        const userId = custom_user_id || 'user_eth_01';
        const depositPayload = {
            amount: Math.round(Number(amount)),
            currency: 'ETB',
            payment_system: payment_system,
            custom_transaction_id: customTxId,
            custom_user_id: userId,
            data: {
                phone_number: formattedPhone,
            },
        };
        const response = await apayClient.createDeposit(depositPayload);
        if (!response.success) {
            return res.status(400).json(response);
        }
        // Generate visual QR code data URL if QR code or payment URL is returned
        let qrDataUrl;
        let qrString;
        let ussdCode;
        let receiverPhone;
        if (payment_system === 'cbebirr_p2p' && response.data) {
            const cbeData = response.data;
            qrString = cbeData.qr_code;
            ussdCode = merchantSettings.cbebirr_ussd_code || '*847#';
            receiverPhone = cbeData.phone_number || merchantSettings.cbebirr_receiver_phone;
        }
        else if (payment_system === 'telebirr_fast_p2p' && response.data) {
            const teleData = response.data;
            receiverPhone = teleData.receiver_phone_number || merchantSettings.telebirr_receiver_phone;
            qrString = `telebirr://transfer?to=${receiverPhone}&amount=${depositPayload.amount}&ref=${response.order_id}`;
        }
        if (qrString) {
            try {
                qrDataUrl = await QRCode.toDataURL(qrString, {
                    width: 280,
                    margin: 1,
                    color: { dark: '#000000', light: '#ffffff' },
                });
            }
            catch {
                // Ignore QR failure
            }
        }
        // Store in SQLite DB
        const user = res.locals.authUser;
        const merchantId = user.id;
        transactionRepository.insert({
            order_id: response.order_id,
            type: 'deposit',
            payment_system,
            amount: depositPayload.amount,
            currency: 'ETB',
            phone_number: formattedPhone,
            merchant_id: merchantId,
            status: 'Pending',
            created_at: Math.floor(Date.now() / 1000),
            custom_transaction_id: customTxId,
            custom_user_id: userId,
            qr_data_url: qrDataUrl,
            ussd_code: ussdCode,
            receiver_phone_number: receiverPhone,
            paymentpage_url: response.data && 'paymentpage_url' in response.data
                ? response.data.paymentpage_url
                : undefined,
        });
        res.json({
            ...response,
            qr_data_url: qrDataUrl,
            formatted_phone: formattedPhone,
            receiver_phone_number: receiverPhone,
            instructions: payment_system === 'cbebirr_p2p'
                ? `Dial ${ussdCode || '*847#'} or open your CBE Birr app and transfer ${depositPayload.amount} ETB to merchant wallet ${receiverPhone || '251912846672'}`
                : `Open your Telebirr app and send ${depositPayload.amount} ETB to receiver account ${receiverPhone || '251912846672'}`,
        });
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 4. GET /api/deposit/:orderId
 * Check deposit status
 */
app.get('/api/deposit/:orderId', requireAuth, requireOrderAccess, async (req, res) => {
    try {
        const { orderId } = req.params;
        const localTx = res.locals.transaction;
        if (localTx.type !== 'deposit') {
            return res.status(404).json({ success: false, message: 'Deposit not found' });
        }
        const info = await apayClient.getDepositInfo(orderId);
        if (localTx && info.success && info.status) {
            transactionRepository.updateStatus(orderId, info.status);
            localTx.status = info.status;
        }
        res.json({
            ...info,
            local_record: localTx,
        });
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 5. POST /api/deposit/activate
 * Deposit activation with user transaction ID / UTR
 */
app.post('/api/deposit/activate', requireAuth, async (req, res) => {
    try {
        const { order_id, key, payment_system } = req.body;
        if (!order_id || !key) {
            return res.status(400).json({ success: false, message: 'order_id and key are required' });
        }
        const user = res.locals.authUser;
        const transaction = transactionRepository.findById(String(order_id));
        if (!transaction || transaction.type !== 'deposit' || (user.role !== 'admin' && transaction.merchant_id !== user.id)) {
            return res.status(404).json({ success: false, message: 'Deposit not found' });
        }
        const response = await apayClient.activateDeposit(order_id, key, payment_system || 'cbebirr_p2p');
        res.json(response);
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 6. POST /api/payout
 * Send automated payout to Ethiopian customer (Telebirr or CBE Birr)
 */
app.post('/api/payout', requireAdmin, async (req, res) => {
    try {
        const { amount, payment_system, phone_number, custom_user_id } = req.body;
        if (!amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: 'Amount must be a positive integer in ETB' });
        }
        if (!Number.isInteger(Number(amount))) {
            return res.status(400).json({ success: false, message: 'Amount must be a whole number of ETB' });
        }
        if (payment_system && payment_system !== 'telebirr_fast_p2p' && payment_system !== 'cbebirr_p2p') {
            return res.status(400).json({ success: false, message: 'Unsupported payout payment_system' });
        }
        let formattedPhone = String(phone_number || '').trim().replace(/^\+/, '').replace(/\s+/g, '');
        if (formattedPhone.startsWith('0')) {
            formattedPhone = '251' + formattedPhone.substring(1);
        }
        if (formattedPhone.length === 9 && (formattedPhone.startsWith('9') || formattedPhone.startsWith('7'))) {
            formattedPhone = '251' + formattedPhone;
        }
        if (!/^2519[0-9]{8}$/.test(formattedPhone)) {
            return res.status(400).json({
                success: false,
                message: 'Payout phone number must match ^2519[0-9]{8}$ (12 digits, starting with 2519)',
            });
        }
        const customTxId = `payout_${Date.now()}`;
        const userId = custom_user_id || 'user_eth_payout_01';
        const payoutPayload = {
            amount: Math.round(Number(amount)),
            currency: 'ETB',
            payment_system: (payment_system || 'telebirr_fast_p2p'),
            custom_transaction_id: customTxId,
            custom_user_id: userId,
            data: {
                phone_number: formattedPhone,
            },
        };
        const response = await apayClient.createWithdrawal(payoutPayload);
        const user = res.locals.authUser;
        const merchantId = user.id;
        if (response.success && response.order_id) {
            transactionRepository.insert({
                order_id: response.order_id,
                type: 'withdrawal',
                payment_system: payoutPayload.payment_system,
                amount: payoutPayload.amount,
                currency: 'ETB',
                phone_number: formattedPhone,
                merchant_id: merchantId,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                custom_transaction_id: customTxId,
                custom_user_id: userId,
            });
        }
        res.json(response);
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
// =========================================================================
// ADMIN MANUAL APPROVAL & REJECTION ROUTES
// =========================================================================
/**
 * POST /api/admin/transactions/:orderId/approve
 * Admin-only: Manually approve a pending deposit or withdrawal
 */
app.post('/api/admin/transactions/:orderId/approve', requireAdmin, async (req, res) => {
    const { orderId } = req.params;
    const admin = res.locals.authUser;
    const existing = transactionRepository.findById(orderId);
    if (!existing) {
        return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    if (existing.status === 'Success') {
        return res.status(400).json({ success: false, message: 'Transaction is already approved/successful' });
    }
    const approved = transactionRepository.approve(orderId, admin.name || admin.id);
    if (!approved) {
        return res.status(500).json({ success: false, message: 'Failed to approve transaction' });
    }
    console.log(`[Admin Approval] Order ${orderId} (${approved.type}) approved by ${admin.name}. Amount: ${approved.amount} ETB, 5% Fee: ${approved.system_fee} ETB, Net: ${approved.net_amount} ETB`);
    res.json({
        success: true,
        message: `${approved.type === 'deposit' ? 'Deposit' : 'Withdrawal'} approved successfully`,
        transaction: approved,
    });
});
/**
 * POST /api/admin/transactions/:orderId/reject
 * Admin-only: Manually reject a pending deposit or withdrawal
 */
app.post('/api/admin/transactions/:orderId/reject', requireAdmin, async (req, res) => {
    const { orderId } = req.params;
    const admin = res.locals.authUser;
    const { reason } = req.body;
    const existing = transactionRepository.findById(orderId);
    if (!existing) {
        return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    const rejected = transactionRepository.reject(orderId, reason || 'Rejected by administrator', admin.name || admin.id);
    if (!rejected) {
        return res.status(500).json({ success: false, message: 'Failed to reject transaction' });
    }
    console.log(`[Admin Rejection] Order ${orderId} (${rejected.type}) rejected by ${admin.name}. Reason: ${reason}`);
    res.json({
        success: true,
        message: `${rejected.type === 'deposit' ? 'Deposit' : 'Withdrawal'} rejected`,
        transaction: rejected,
    });
});
// =========================================================================
// TELEBIRR RECEIPT & DEPOSIT VERIFICATION
// =========================================================================
/**
 * POST /api/deposit/verify-telebirr
 * Automated verification of Telebirr receipts by transaction ID or URL
 * Checks:
 * - Receiver phone (e.g. 2519****6672 matching our deposit phone)
 * - Receiver name (e.g. Hawltu Yenelame matching our configured deposit receiver name)
 * - Amount match (ETB 75.00)
 * - Extracts and identifies customer (e.g. Hawltu)
 * - Calculates 5% system fee and net amount
 * - Prevents duplicate submission of the same Telebirr transaction number
 */
app.post('/api/deposit/verify-telebirr', async (req, res) => {
    try {
        const { transaction_id_or_url, message_text, order_id, merchant_id, expected_amount, } = req.body;
        if (!transaction_id_or_url && !message_text) {
            return res.status(400).json({
                success: false,
                message: 'Please provide either transaction_id_or_url (e.g. https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6) or the Telebirr message text',
            });
        }
        const txId = TelebirrVerifier.extractTxId(transaction_id_or_url || message_text || '');
        if (!txId) {
            return res.status(400).json({
                success: false,
                message: 'Could not find a valid Telebirr transaction number in the input',
            });
        }
        // Check duplicate usage of this Telebirr Transaction ID
        const duplicateTx = transactionRepository.findByTelebirrTxId(txId);
        const isDuplicate = Boolean(duplicateTx && duplicateTx.status === 'Success' && (!order_id || duplicateTx.order_id !== order_id));
        // Current configured receiver details
        const currentSettings = settingsRepository.getSettings();
        const receiverName = currentSettings.deposit_receiver_name || 'Hawltu Yenelame';
        const receiverPhone = currentSettings.telebirr_receiver_phone || '251912846672';
        const systemFeePercent = currentSettings.system_fee_percent ?? 5.0;
        let targetOrder = order_id ? transactionRepository.findById(order_id) : null;
        const expAmount = targetOrder ? targetOrder.amount : (expected_amount ? Number(expected_amount) : undefined);
        const verification = TelebirrVerifier.verifyDeposit({
            transactionIdOrUrl: transaction_id_or_url || txId,
            messageText: message_text,
            expectedReceiverName: receiverName,
            expectedReceiverPhone: receiverPhone,
            expectedAmount: expAmount,
            existingTransactionWithTxId: isDuplicate,
            systemFeePercent,
        });
        if (!verification.verified) {
            return res.status(400).json({
                success: false,
                verified: false,
                message: verification.message,
                details: verification.details,
                checks: verification.checks,
            });
        }
        // Attempt to link to an existing pending deposit or create new approved deposit
        const authUser = getAuthUser(req);
        const assignedMerchantId = targetOrder?.merchant_id || merchant_id || authUser?.id || 'usr_merch_002';
        const finalOrderId = targetOrder ? targetOrder.order_id : `dep_tb_${txId}_${Date.now().toString(36)}`;
        transactionRepository.insert({
            order_id: finalOrderId,
            type: 'deposit',
            payment_system: 'telebirr_fast_p2p',
            amount: verification.amount || 0,
            currency: 'ETB',
            customer_name: verification.customer_name,
            phone_number: verification.receiver_phone,
            receiver_phone_number: receiverPhone,
            merchant_id: assignedMerchantId,
            status: 'Success',
            custom_transaction_id: `telebirr_${txId}`,
            custom_user_id: verification.customer_name ? `user_${verification.customer_name.toLowerCase()}` : 'user_telebirr',
            system_fee: verification.system_fee,
            net_amount: verification.net_amount,
            fee_rate: verification.fee_rate,
            telebirr_tx_id: verification.telebirr_tx_id,
            telebirr_receipt_url: verification.telebirr_receipt_url,
            approved_by: 'telebirr_receipt_verification',
            approved_at: Math.floor(Date.now() / 1000),
            created_at: Math.floor(Date.now() / 1000),
        });
        const saved = transactionRepository.findById(finalOrderId);
        console.log(`[Telebirr Verified & Approved] Order ${finalOrderId}: Customer '${verification.customer_name}', Amount: ${verification.amount} ETB, 5% Fee: ${verification.system_fee} ETB, Net: ${verification.net_amount} ETB, TxID: ${verification.telebirr_tx_id}`);
        res.json({
            success: true,
            verified: true,
            message: 'Deposit confirmed and approved via Telebirr receipt verification.',
            order_id: finalOrderId,
            customer_name: verification.customer_name,
            amount: verification.amount,
            system_fee: verification.system_fee,
            net_amount: verification.net_amount,
            telebirr_tx_id: verification.telebirr_tx_id,
            telebirr_receipt_url: verification.telebirr_receipt_url,
            receiver_name: verification.receiver_name,
            receiver_phone: verification.receiver_phone,
            transferred_at: verification.transferred_at,
            details: verification.details,
            checks: verification.checks,
            transaction: saved,
        });
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
// =========================================================================
// MERCHANT WITHDRAWAL REQUEST ROUTE
// =========================================================================
/**
 * POST /api/withdraw
 * Merchant requests a withdrawal to their mobile wallet (Telebirr / CBE Birr)
 * Placed in 'Pending' state awaiting Admin approval.
 * Deducts 5% platform system fee.
 */
app.post('/api/withdraw', requireAuth, async (req, res) => {
    try {
        const user = res.locals.authUser;
        const { amount, payment_system, phone_number, account_name } = req.body;
        if (!amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: 'Amount must be a positive integer in ETB' });
        }
        const paySystem = payment_system === 'cbebirr_p2p' ? 'cbebirr_p2p' : 'telebirr_fast_p2p';
        let formattedPhone = String(phone_number || '').trim().replace(/^\+/, '').replace(/\s+/g, '');
        if (formattedPhone.startsWith('0')) {
            formattedPhone = '251' + formattedPhone.substring(1);
        }
        if (formattedPhone.length === 9 && (formattedPhone.startsWith('9') || formattedPhone.startsWith('7'))) {
            formattedPhone = '251' + formattedPhone;
        }
        if (!/^2519[0-9]{8}$/.test(formattedPhone) && !/^2517[0-9]{8}$/.test(formattedPhone)) {
            return res.status(400).json({
                success: false,
                message: 'Recipient mobile number must match Ethiopian format 2519XXXXXXXX or 2517XXXXXXXX',
            });
        }
        const currentSettings = settingsRepository.getSettings();
        const feePercent = currentSettings.system_fee_percent ?? 5.0;
        const feeRate = feePercent / 100;
        const grossAmount = Math.round(Number(amount));
        const systemFee = Math.round(grossAmount * feeRate * 100) / 100;
        const netAmount = Math.round((grossAmount - systemFee) * 100) / 100;
        const orderId = `wth_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const customTxId = `wth_req_${Date.now()}`;
        transactionRepository.insert({
            order_id: orderId,
            type: 'withdrawal',
            payment_system: paySystem,
            amount: grossAmount,
            currency: 'ETB',
            phone_number: formattedPhone,
            customer_name: account_name || user.name,
            merchant_id: user.id,
            status: 'Pending',
            created_at: Math.floor(Date.now() / 1000),
            custom_transaction_id: customTxId,
            custom_user_id: user.id,
            system_fee: systemFee,
            net_amount: netAmount,
            fee_rate: feeRate,
        });
        const saved = transactionRepository.findById(orderId);
        console.log(`[Withdrawal Request] Merchant ${user.name} (${user.id}) requested ${grossAmount} ETB withdrawal. 5% Fee: ${systemFee} ETB. Pending Admin Approval.`);
        res.status(201).json({
            success: true,
            message: 'Withdrawal request submitted. Awaiting administrator manual approval.',
            order_id: orderId,
            amount: grossAmount,
            system_fee: systemFee,
            net_amount: netAmount,
            fee_percent: feePercent,
            status: 'Pending',
            transaction: saved,
        });
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 7. POST /api/webhook/postback
 * Official Yes Pay Postback Receiver
 */
app.post('/api/webhook/postback', (req, res) => {
    const payload = req.body;
    if (!payload || !payload.access_key || !payload.signature || !Array.isArray(payload.transactions)) {
        return res.status(500).json({ message: 'not enough fields' });
    }
    // Verify Signature
    const verification = apayClient.verifyPostback(payload);
    const logRecord = {
        id: `hook_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        received_at: Math.floor(Date.now() / 1000),
        access_key: payload.access_key,
        signature: payload.signature,
        signature_valid: verification.valid,
        transactions_count: payload.transactions.length,
        transactions: payload.transactions,
        raw_body: payload,
    };
    webhookLogRepository.insert(logRecord);
    if (!verification.valid) {
        console.error('[Postback Error] Invalid signature:', verification.reason);
        return res.status(502).json({ message: 'incorrect signature', reason: verification.reason });
    }
    // Process transactions in SQLite
    for (const tx of payload.transactions) {
        const updated = transactionRepository.updateStatus(tx.order_id, tx.status, Math.floor(Date.now() / 1000));
        if (!updated) {
            transactionRepository.insert({
                order_id: tx.order_id,
                type: 'deposit',
                payment_system: tx.payment_system,
                amount: tx.amount,
                currency: 'ETB',
                status: tx.status,
                created_at: tx.created_at,
                custom_transaction_id: tx.custom_transaction_id || '',
                custom_user_id: tx.custom_user_id || '',
                webhook_received_at: Math.floor(Date.now() / 1000),
            });
        }
        console.log(`[Postback Processed] Order: ${tx.order_id}, Status: ${tx.status}, Amount: ${tx.amount} ETB`);
    }
    // Yes Pay expects exactly {"status": "OK"} with HTTP status 200
    return res.status(200).json({ status: 'OK' });
});
/**
 * 8. POST /api/webhook/simulate-callback
 * Developer / Merchant test utility to simulate Yes Pay callback triggers
 */
app.post('/api/webhook/simulate-callback', requireAdmin, async (req, res) => {
    try {
        const { order_id, status } = req.body;
        const targetStatus = status || 'Success';
        if (!['Success', 'Failed', 'Rejected'].includes(targetStatus)) {
            return res.status(400).json({ success: false, message: 'Invalid callback status' });
        }
        if (!transactionRepository.findById(String(order_id || ''))) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }
        const mockServer = apayClient.getMockServer();
        if (!mockServer) {
            return res.status(400).json({
                success: false,
                message: 'Simulation is available when USE_MOCK_SANDBOX=true',
            });
        }
        const result = await mockServer.triggerStatusUpdate(order_id, targetStatus, WEBHOOK_URL);
        res.json(result);
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ success: false, message: msg });
    }
});
/**
 * 9. GET /api/transactions
 * Fetch all transaction records with optional filters (status, system, search, type) from SQLite
 */
app.get('/api/transactions', requireAuth, (req, res) => {
    const user = res.locals.authUser;
    const { status, system, search, type, merchant_id } = req.query;
    // Role-based scoping:
    // - Merchant: strictly locked to their own transactions
    // - Admin (Owner): can view all or filter by specific merchant
    const effectiveMerchantId = user.role === 'admin'
        ? (merchant_id && merchant_id !== 'All' ? String(merchant_id) : undefined)
        : user.id;
    const transactions = transactionRepository.findAll({
        status: status ? String(status) : undefined,
        system: system ? String(system) : undefined,
        type: type ? String(type) : undefined,
        search: search ? String(search) : undefined,
        merchant_id: effectiveMerchantId,
    });
    const visibleOrderIds = new Set(transactions.map((transaction) => transaction.order_id));
    const webhookLogs = getWebhookSummaries(user.role === 'admin' ? undefined : visibleOrderIds);
    const currentSettings = settingsRepository.getSettings();
    const merchantsList = user.role === 'admin' ? userRepository.getMerchantsOverview() : undefined;
    res.json({
        transactions,
        webhook_logs: webhookLogs,
        is_sandbox: apayClient.isSandbox(),
        webhook_url: currentSettings.webhook_url,
        user_role: user?.role || 'public',
        merchants: merchantsList,
        settings: getPublicSettings(currentSettings),
    });
});
/**
 * 10. GET /api/transactions/:orderId
 * Retrieve detailed metadata for a single order from SQLite
 */
app.get('/api/transactions/:orderId', requireAuth, requireOrderAccess, (req, res) => {
    const { orderId } = req.params;
    const tx = res.locals.transaction;
    // Find related webhook logs from SQLite
    const relatedLogs = webhookLogRepository.findByOrderId(orderId)
        .map((log) => serializeWebhookLog(log, new Set([orderId])))
        .filter((log) => log !== null);
    res.json({
        success: true,
        transaction: tx,
        webhook_history: relatedLogs,
    });
});
/**
 * 11. GET /api/transactions/export/csv
 * Export transaction history as CSV from SQLite
 */
app.get('/api/transactions/export/csv', requireAuth, (req, res) => {
    const user = res.locals.authUser;
    const merchantId = user.role === 'admin'
        ? (req.query.merchant_id ? String(req.query.merchant_id) : undefined)
        : user.id;
    const transactions = transactionRepository.findAll({ merchant_id: merchantId });
    const headers = [
        'Order ID',
        'Merchant',
        'Type',
        'Payment System',
        'Amount (ETB)',
        'Customer Phone',
        'Receiver Phone',
        'Status',
        'Custom Transaction ID',
        'User ID',
        'Created At (UTC)',
        'Webhook Received At (UTC)',
    ];
    const rows = transactions.map((t) => [
        t.order_id,
        t.merchant_name || 'Direct / Platform',
        t.type,
        t.payment_system,
        t.amount,
        t.phone_number || '',
        t.receiver_phone_number || '',
        t.status,
        t.custom_transaction_id,
        t.custom_user_id,
        new Date(t.created_at * 1000).toISOString(),
        t.webhook_received_at ? new Date(t.webhook_received_at * 1000).toISOString() : '',
    ]);
    const csvContent = [
        headers.join(','),
        ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="yes-pay-ethiopia-transactions-${Date.now()}.csv"`);
    res.send(csvContent);
});
app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
});
app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`🚀 Yes Pay Ethiopian Payment Server is running!`);
    console.log(`🌐 Application URL: ${HOST}`);
    console.log(`🔔 Webhook URL:     ${WEBHOOK_URL}`);
    console.log(`⚙️  Sandbox Mode:    ${apayClient.isSandbox() ? 'ACTIVE (Mock Sandbox)' : 'LIVE YES PAY'}`);
    console.log(`====================================================`);
});
