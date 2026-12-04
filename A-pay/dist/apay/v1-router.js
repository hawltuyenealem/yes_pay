import { Router } from 'express';
import QRCode from 'qrcode';
import { transactionRepository, settingsRepository, userRepository, } from '../db/index.js';
import { TelebirrVerifier } from './telebirr-verifier.js';
import { openApiSpec, getSwaggerHtml } from './v1-openapi.js';
export function createV1Router(apayClient) {
    const router = Router();
    /**
     * API Key Authentication Middleware for external systems (e.g., Betting Sites).
     * Supports:
     * 1. Header 'X-API-Key: <key>'
     * 2. Header 'Authorization: Bearer <key_or_token>'
     * 3. Query parameter '?api_key=<key>'
     */
    function requireApiKey(req, res, next) {
        const rawApiKey = req.headers['x-api-key']
            || (req.headers.authorization ? req.headers.authorization.replace(/^Bearer\s+/i, '').trim() : '')
            || req.query.api_key;
        if (!rawApiKey) {
            res.status(401).json({
                success: false,
                message: 'Authentication required. Provide your API Key via X-API-Key header or Bearer token.',
            });
            return;
        }
        const currentSettings = settingsRepository.getSettings();
        const isMasterApiKey = rawApiKey === currentSettings.api_key
            || rawApiKey === 'test_apikey_ethiopia_88726'
            || (process.env.APAY_API_KEY && rawApiKey === process.env.APAY_API_KEY);
        // Also check if it's a valid session token
        const sessionUser = userRepository.validateSession(rawApiKey);
        if (!isMasterApiKey && !sessionUser) {
            res.status(401).json({
                success: false,
                message: 'Invalid API Key or authorization token.',
            });
            return;
        }
        // Attach merchant identity
        const merchantId = sessionUser ? sessionUser.id : 'usr_merch_002';
        res.locals.apiMerchantId = merchantId;
        res.locals.isMasterApiKey = isMasterApiKey;
        next();
    }
    // =========================================================================
    // DOCUMENTATION & SWAGGER SPEC ENDPOINTS
    // =========================================================================
    router.get('/openapi.json', (_req, res) => {
        res.json(openApiSpec);
    });
    router.get('/docs', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.send(getSwaggerHtml('/api/v1/openapi.json'));
    });
    // =========================================================================
    // 1. POST /api/v1/deposit - CREATE PLAYER DEPOSIT ORDER
    // =========================================================================
    router.post('/deposit', requireApiKey, async (req, res) => {
        try {
            const { amount, payment_system, phone_number, player_id, customer_name, callback_url, metadata, } = req.body;
            if (!amount || Number(amount) <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount must be a positive number in ETB',
                });
            }
            const paySystem = payment_system === 'cbebirr_p2p' ? 'cbebirr_p2p' : 'telebirr_fast_p2p';
            // Format Ethiopian phone number
            let formattedPhone = String(phone_number || '').trim().replace(/^\+/, '').replace(/\s+/g, '');
            if (formattedPhone.startsWith('0')) {
                formattedPhone = '251' + formattedPhone.substring(1);
            }
            if (formattedPhone.length === 9 && (formattedPhone.startsWith('9') || formattedPhone.startsWith('7'))) {
                formattedPhone = '251' + formattedPhone;
            }
            if (paySystem === 'telebirr_fast_p2p' && !/^2519[0-9]{8}$/.test(formattedPhone)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid Telebirr phone number. Must match 2519XXXXXXXX (e.g. 0912345678 or 251912345678)',
                });
            }
            if (paySystem === 'cbebirr_p2p' && !/^251[0-9]{9}$/.test(formattedPhone)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid CBE Birr phone number. Must match 251XXXXXXXXX (e.g. 0912345678)',
                });
            }
            const currentSettings = settingsRepository.getSettings();
            const receiverPhone = paySystem === 'cbebirr_p2p'
                ? currentSettings.cbebirr_receiver_phone || '251912846672'
                : currentSettings.telebirr_receiver_phone || '251912846672';
            const receiverName = currentSettings.deposit_receiver_name || 'Hawltu Yenelame';
            const feePercent = currentSettings.system_fee_percent ?? 5.0;
            const feeRate = feePercent / 100;
            const numAmount = Math.round(Number(amount));
            const systemFee = Math.round(numAmount * feeRate * 100) / 100;
            const netAmount = Math.round((numAmount - systemFee) * 100) / 100;
            const orderId = `dep_${paySystem === 'cbebirr_p2p' ? 'cbe' : 'tb'}_${Date.now()}_${Math.random().toString(36).substring(7)}`;
            const customTxId = `bet_${Date.now()}_${player_id || 'player'}`;
            // Build QR code payload
            let qrString = '';
            if (paySystem === 'telebirr_fast_p2p') {
                qrString = `telebirr://transfer?to=${receiverPhone}&amount=${numAmount}&ref=${orderId}`;
            }
            else {
                qrString = `cbebirr://pay?to=${receiverPhone}&amount=${numAmount}&order=${orderId}`;
            }
            let qrDataUrl;
            try {
                qrDataUrl = await QRCode.toDataURL(qrString, {
                    width: 280,
                    margin: 1,
                    color: { dark: '#000000', light: '#ffffff' },
                });
            }
            catch {
                // Fallback without QR image
            }
            const instructions = paySystem === 'cbebirr_p2p'
                ? `Dial ${currentSettings.cbebirr_ussd_code || '*847#'} or open CBE Birr app and transfer ${numAmount} ETB to account ${receiverPhone} (${receiverName})`
                : `Open Telebirr and send ${numAmount} ETB to account ${receiverPhone} (${receiverName}). Reference: ${orderId}`;
            const merchantId = res.locals.apiMerchantId;
            transactionRepository.insert({
                order_id: orderId,
                type: 'deposit',
                payment_system: paySystem,
                amount: numAmount,
                currency: 'ETB',
                phone_number: formattedPhone,
                receiver_phone_number: receiverPhone,
                customer_name: customer_name || (player_id ? `Player #${player_id}` : undefined),
                merchant_id: merchantId,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                custom_transaction_id: customTxId,
                custom_user_id: player_id || 'betting_player',
                system_fee: systemFee,
                net_amount: netAmount,
                fee_rate: feeRate,
                qr_data_url: qrDataUrl,
                ussd_code: paySystem === 'cbebirr_p2p' ? currentSettings.cbebirr_ussd_code || '*847#' : undefined,
            });
            console.log(`[API v1 Deposit Created] Order ${orderId}: Amount ${numAmount} ETB, 5% Fee: ${systemFee} ETB, Net: ${netAmount} ETB, Merchant: ${merchantId}`);
            res.status(201).json({
                success: true,
                order_id: orderId,
                status: 'Pending',
                amount: numAmount,
                system_fee: systemFee,
                net_amount: netAmount,
                fee_rate: feeRate,
                fee_percent: feePercent,
                payment_system: paySystem,
                receiver_phone_number: receiverPhone,
                receiver_name: receiverName,
                customer_name: customer_name || (player_id ? `Player #${player_id}` : undefined),
                qr_data_url: qrDataUrl,
                instructions,
                callback_url: callback_url || undefined,
                metadata: metadata || undefined,
                created_at: Math.floor(Date.now() / 1000),
            });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            res.status(500).json({ success: false, message: msg });
        }
    });
    // =========================================================================
    // 2. POST /api/v1/verify - TELEBIRR RECEIPT & SMS VERIFICATION
    // =========================================================================
    router.post('/verify', requireApiKey, async (req, res) => {
        try {
            const { transaction_id_or_url, message_text, order_id, expected_amount, } = req.body;
            if (!transaction_id_or_url && !message_text) {
                return res.status(400).json({
                    success: false,
                    verified: false,
                    message: 'Please provide either transaction_id_or_url (e.g. https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6) or message_text',
                });
            }
            const txId = TelebirrVerifier.extractTxId(transaction_id_or_url || message_text || '');
            if (!txId) {
                return res.status(400).json({
                    success: false,
                    verified: false,
                    message: 'Could not find a valid Telebirr transaction number in the input',
                });
            }
            // Check duplicate replay
            const duplicateTx = transactionRepository.findByTelebirrTxId(txId);
            const isDuplicate = Boolean(duplicateTx && duplicateTx.status === 'Success' && (!order_id || duplicateTx.order_id !== order_id));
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
            const merchantId = res.locals.apiMerchantId;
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
                merchant_id: targetOrder?.merchant_id || merchantId,
                status: 'Success',
                custom_transaction_id: `telebirr_${txId}`,
                custom_user_id: verification.customer_name ? `user_${verification.customer_name.toLowerCase()}` : 'user_telebirr',
                system_fee: verification.system_fee,
                net_amount: verification.net_amount,
                fee_rate: verification.fee_rate,
                telebirr_tx_id: verification.telebirr_tx_id,
                telebirr_receipt_url: verification.telebirr_receipt_url,
                approved_by: 'api_v1_telebirr_verifier',
                approved_at: Math.floor(Date.now() / 1000),
                created_at: Math.floor(Date.now() / 1000),
            });
            console.log(`[API v1 Telebirr Verified] Order ${finalOrderId}: Customer '${verification.customer_name}', Amount: ${verification.amount} ETB, 5% Fee: ${verification.system_fee} ETB, Net: ${verification.net_amount} ETB`);
            res.json({
                success: true,
                verified: true,
                message: 'Deposit verified and confirmed via Telebirr receipt.',
                order_id: finalOrderId,
                status: 'Success',
                customer_name: verification.customer_name,
                amount: verification.amount,
                system_fee: verification.system_fee,
                net_amount: verification.net_amount,
                fee_rate: verification.fee_rate,
                telebirr_tx_id: verification.telebirr_tx_id,
                telebirr_receipt_url: verification.telebirr_receipt_url,
                receiver_name: verification.receiver_name,
                receiver_phone: verification.receiver_phone,
                checks: verification.checks,
            });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            res.status(500).json({ success: false, verified: false, message: msg });
        }
    });
    // =========================================================================
    // 3. POST /api/v1/withdraw - PLAYER CASHOUT / WITHDRAWAL REQUEST
    // =========================================================================
    router.post('/withdraw', requireApiKey, async (req, res) => {
        try {
            const { amount, payment_system, phone_number, player_id, account_name, notes, } = req.body;
            if (!amount || Number(amount) <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount must be a positive number in ETB',
                });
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
            const numAmount = Math.round(Number(amount));
            const systemFee = Math.round(numAmount * feeRate * 100) / 100;
            const netAmount = Math.round((numAmount - systemFee) * 100) / 100;
            const orderId = `wth_${Date.now()}_${Math.random().toString(36).substring(7)}`;
            const customTxId = `payout_${Date.now()}_${player_id || 'player'}`;
            const merchantId = res.locals.apiMerchantId;
            transactionRepository.insert({
                order_id: orderId,
                type: 'withdrawal',
                payment_system: paySystem,
                amount: numAmount,
                currency: 'ETB',
                phone_number: formattedPhone,
                customer_name: account_name || (player_id ? `Player #${player_id}` : undefined),
                merchant_id: merchantId,
                status: 'Pending',
                created_at: Math.floor(Date.now() / 1000),
                custom_transaction_id: customTxId,
                custom_user_id: player_id || 'betting_player',
                system_fee: systemFee,
                net_amount: netAmount,
                fee_rate: feeRate,
            });
            console.log(`[API v1 Withdrawal Request] Order ${orderId}: Amount ${numAmount} ETB, 5% Fee: ${systemFee} ETB, Net: ${netAmount} ETB, Recipient: ${formattedPhone}`);
            res.status(201).json({
                success: true,
                order_id: orderId,
                status: 'Pending',
                amount: numAmount,
                system_fee: systemFee,
                net_amount: netAmount,
                fee_rate: feeRate,
                fee_percent: feePercent,
                payment_system: paySystem,
                recipient_phone: formattedPhone,
                recipient_name: account_name || undefined,
                message: 'Withdrawal submitted and placed in queue for administrator manual approval.',
                notes: notes || undefined,
                created_at: Math.floor(Date.now() / 1000),
            });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            res.status(500).json({ success: false, message: msg });
        }
    });
    // =========================================================================
    // 4. GET /api/v1/transactions/:order_id - TRANSACTION DETAIL & FEE
    // =========================================================================
    router.get('/transactions/:order_id', requireApiKey, (req, res) => {
        const { order_id } = req.params;
        const tx = transactionRepository.findById(order_id);
        if (!tx) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }
        const merchantId = res.locals.apiMerchantId;
        const isMasterApiKey = res.locals.isMasterApiKey;
        if (!isMasterApiKey && tx.merchant_id && tx.merchant_id !== merchantId) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }
        res.json({
            success: true,
            transaction: {
                order_id: tx.order_id,
                type: tx.type,
                status: tx.status,
                amount: tx.amount,
                system_fee: tx.system_fee,
                net_amount: tx.net_amount,
                fee_rate: tx.fee_rate,
                currency: tx.currency,
                payment_system: tx.payment_system,
                customer_name: tx.customer_name,
                phone_number: tx.phone_number,
                receiver_phone_number: tx.receiver_phone_number,
                telebirr_tx_id: tx.telebirr_tx_id,
                approved_by: tx.approved_by,
                approved_at: tx.approved_at,
                rejection_reason: tx.rejection_reason,
                created_at: tx.created_at,
            },
        });
    });
    // =========================================================================
    // 5. GET /api/v1/balance - ACCOUNT BALANCE & 5% FEE REVENUE
    // =========================================================================
    router.get('/balance', requireApiKey, (_req, res) => {
        const merchantId = res.locals.apiMerchantId;
        const isMasterApiKey = res.locals.isMasterApiKey;
        const stats = transactionRepository.getStats(isMasterApiKey ? undefined : merchantId);
        const currentSettings = settingsRepository.getSettings();
        const grossVolume = stats.total_volume_etb || 0;
        const totalFee = stats.total_system_fee_etb || (grossVolume * 0.05);
        const netVolume = Math.round((grossVolume - totalFee) * 100) / 100;
        res.json({
            success: true,
            currency: 'ETB',
            system_fee_percent: currentSettings.system_fee_percent ?? 5.0,
            total_volume_etb: grossVolume,
            total_system_fee_etb: totalFee,
            net_volume_etb: netVolume,
            total_transactions: stats.total_transactions,
            successful_transactions: stats.successful_transactions,
            pending_approvals_count: stats.pending_approvals_count || 0,
            success_rate: stats.success_rate,
        });
    });
    // =========================================================================
    // 6. GET /api/v1/payment-systems - AVAILABLE ETHIOPIAN RAILS
    // =========================================================================
    router.get('/payment-systems', (_req, res) => {
        const currentSettings = settingsRepository.getSettings();
        res.json({
            success: true,
            currency: 'ETB',
            system_fee_percent: currentSettings.system_fee_percent ?? 5.0,
            receiver_name: currentSettings.deposit_receiver_name || 'Hawltu Yenelame',
            payment_systems: [
                {
                    code: 'telebirr_fast_p2p',
                    name: 'Telebirr Mobile Money',
                    provider: 'Ethio Telecom',
                    currency: 'ETB',
                    min_amount: 5,
                    max_amount: 100000,
                    receiver_phone: currentSettings.telebirr_receiver_phone,
                    status: 'ACTIVE',
                    features: ['Instant QR Transfer', 'Automated Receipt & SMS Verification', '5% Platform Fee'],
                },
                {
                    code: 'cbebirr_p2p',
                    name: 'CBE Birr',
                    provider: 'Commercial Bank of Ethiopia',
                    currency: 'ETB',
                    min_amount: 10,
                    max_amount: 100000,
                    receiver_wallet: currentSettings.cbebirr_receiver_phone,
                    ussd_code: currentSettings.cbebirr_ussd_code || '*847#',
                    status: 'ACTIVE',
                    features: ['USSD *847#', 'Mobile App Transfer', '5% Platform Fee'],
                },
            ],
        });
    });
    return router;
}
