/**
 * OpenAPI 3.0.3 Specification for Yes Pay Ethiopia / A-Pay Developer & Betting API (v1)
 * Tailored for external platforms (Betting Sites, Gaming, E-commerce, Merchants).
 */
export const openApiSpec = {
    openapi: '3.0.3',
    info: {
        title: 'Yes Pay Ethiopia - Payment Gateway & Betting API (v1)',
        version: '1.0.0',
        description: `
**Yes Pay Ethiopia Developer API (v1)** provides automated payment rails for external systems including **betting sites**, gaming operators, and e-commerce merchants in Ethiopia.

### Key Capabilities:
- **Telebirr & CBE Birr Deposits**: Automated QR code, USSD (*847#), and direct transfer workflows.
- **Automated Telebirr Receipt Verification**: Validate player deposit receipts from \`https://transactioninfo.ethiotelecom.et/receipt/{TX_ID}\` or confirmation SMS text, confirming beneficiary (\`Hawltu Yenelame\`, \`+251912846672\`), amount, and identifying the sender.
- **Automated 5% System Commission**: The system automatically deducts and accounts for a 5% platform fee on all deposits and withdrawals (\`net_amount = amount * 0.95\`).
- **Player Cashouts / Withdrawals**: Instant withdrawal requests placed into pending approval queues for fast disbursement.
- **Signed Webhook Postbacks**: Real-time callback dispatch with Yes Pay cryptographic HMAC signatures.

### Authentication
Authenticate requests using either:
1. \`X-API-Key: <your_api_key>\`
2. \`Authorization: Bearer <api_key_or_token>\`
*(Demo/Sandbox default key: \`test_apikey_ethiopia_88726\`)*
    `,
        contact: {
            name: 'Yes Pay Ethiopia Integration Support',
            url: 'https://yespay.et',
            email: 'api-support@yespay.et',
        },
    },
    servers: [
        {
            url: '/api/v1',
            description: 'Current Environment API Server (v1)',
        },
    ],
    paths: {
        '/deposit': {
            post: {
                tags: ['Deposits'],
                summary: 'Create Player / Customer Deposit Order',
                description: 'Initiates a deposit on Ethiopian rails (Telebirr or CBE Birr) for a player or customer. Automatically applies a 5% system fee and returns payment instructions, receiver account details, and visual QR code.',
                security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/CreateDepositRequest',
                            },
                            example: {
                                amount: 250,
                                payment_system: 'telebirr_fast_p2p',
                                phone_number: '0912345678',
                                player_id: 'player_bet_99182',
                                customer_name: 'Dawit Kebede',
                                callback_url: 'https://mybettingsite.et/api/webhook/apay',
                                metadata: {
                                    match_id: 'premier_league_88',
                                },
                            },
                        },
                    },
                },
                responses: {
                    '201': {
                        description: 'Deposit order successfully initialized',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/DepositOrderResponse',
                                },
                                example: {
                                    success: true,
                                    order_id: 'dep_tb_1773830400_x8f1a',
                                    status: 'Pending',
                                    amount: 250,
                                    system_fee: 12.5,
                                    net_amount: 237.5,
                                    fee_rate: 0.05,
                                    payment_system: 'telebirr_fast_p2p',
                                    receiver_phone_number: '251912846672',
                                    receiver_name: 'Hawltu Yenelame',
                                    customer_name: 'Customer',
                                    qr_data_url: 'data:image/png;base64,iVBORw0KGgoAAA...',
                                    instructions: 'Open Telebirr and transfer 250 ETB to +251912846672 (Hawltu Yenelame)',
                                    created_at: 1773830400,
                                },
                            },
                        },
                    },
                    '400': {
                        description: 'Validation error or invalid Ethiopian phone number format',
                    },
                    '401': {
                        description: 'Missing or invalid API Key',
                    },
                },
            },
        },
        '/verify': {
            post: {
                tags: ['Telebirr Verification'],
                summary: 'Verify Telebirr Deposit via Receipt URL or SMS',
                description: 'Allows external platforms to verify Telebirr deposits against the configured receiver, check duplicate transaction IDs, and calculate the system fee.',
                security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/VerifyDepositRequest',
                            },
                            example: {
                                transaction_id_or_url: 'YOUR_REAL_RECEIPT_ID',
                                message_text: 'Paste the actual Telebirr confirmation SMS here.',
                            },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Receipt verified and deposit confirmed',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/VerifyDepositResponse',
                                },
                                example: {
                                    success: true,
                                    verified: true,
                                    order_id: 'dep_tb_EXAMPLE123456_9f2k1',
                                    status: 'Success',
                                    customer_name: 'Customer',
                                    amount: 250,
                                    system_fee: 12.5,
                                    net_amount: 237.5,
                                    fee_rate: 0.05,
                                    telebirr_tx_id: 'EXAMPLE123456',
                                    receiver_name: 'Hawltu Yenelame',
                                    receiver_phone: '2519****6672',
                                    checks: {
                                        receiver_name_match: true,
                                        receiver_phone_match: true,
                                        amount_match: true,
                                        not_previously_used: true,
                                    },
                                },
                            },
                        },
                    },
                    '400': {
                        description: 'Verification failed (amount mismatch, name mismatch, or duplicate receipt ID)',
                    },
                },
            },
        },
        '/withdraw': {
            post: {
                tags: ['Withdrawals & Payouts'],
                summary: 'Create Player Cashout / Withdrawal Request',
                description: 'Submits a withdrawal request to send winnings/funds to a player or merchant mobile wallet (Telebirr or CBE Birr). A 5% platform fee is deducted, and the request enters the pending queue for admin disbursement.',
                security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/CreateWithdrawalRequest',
                            },
                            example: {
                                amount: 1000,
                                payment_system: 'telebirr_fast_p2p',
                                phone_number: '0912345678',
                                player_id: 'player_bet_99182',
                                account_name: 'Hawltu Abera',
                                notes: 'Winning cashout ticket #7781',
                            },
                        },
                    },
                },
                responses: {
                    '201': {
                        description: 'Withdrawal request created in Pending status',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/WithdrawalResponse',
                                },
                                example: {
                                    success: true,
                                    order_id: 'wth_1773830400_b99a1',
                                    status: 'Pending',
                                    amount: 1000,
                                    system_fee: 50.0,
                                    net_amount: 950.0,
                                    fee_rate: 0.05,
                                    payment_system: 'telebirr_fast_p2p',
                                    recipient_phone: '251912345678',
                                    recipient_name: 'Hawltu Abera',
                                    message: 'Withdrawal submitted and placed in queue for administrator manual approval.',
                                    created_at: 1773830400,
                                },
                            },
                        },
                    },
                    '400': {
                        description: 'Invalid amount or phone number format',
                    },
                },
            },
        },
        '/transactions/{order_id}': {
            get: {
                tags: ['Transactions'],
                summary: 'Query Transaction Status & Fee Breakdown',
                description: 'Retrieves real-time processing status, gross amount, 5% system fee deduction, net credited amount, and approval metadata for any order.',
                security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
                parameters: [
                    {
                        name: 'order_id',
                        in: 'path',
                        required: true,
                        schema: { type: 'string' },
                        description: 'Unique Yes Pay order reference (e.g. dep_tb_DJG0VE2QG6_9f2k1)',
                    },
                ],
                responses: {
                    '200': {
                        description: 'Transaction details',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/TransactionDetailResponse',
                                },
                            },
                        },
                    },
                    '404': {
                        description: 'Transaction not found or not owned by merchant',
                    },
                },
            },
        },
        '/balance': {
            get: {
                tags: ['Account & Statistics'],
                summary: 'Get Merchant Processing Balance & 5% Fee Summary',
                description: 'Returns the merchant’s total deposit volume, total payouts, 5% fee deductions, success rates, and available balance.',
                security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
                responses: {
                    '200': {
                        description: 'Merchant financial summary',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/BalanceResponse',
                                },
                            },
                        },
                    },
                },
            },
        },
        '/payment-systems': {
            get: {
                tags: ['Account & Statistics'],
                summary: 'List Supported Ethiopian Payment Rails',
                description: 'Returns current operating parameters, min/max transaction limits in ETB, and availability for Telebirr and CBE Birr.',
                responses: {
                    '200': {
                        description: 'Available payment rails',
                        content: {
                            'application/json': {
                                schema: {
                                    $ref: '#/components/schemas/PaymentSystemsResponse',
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    components: {
        securitySchemes: {
            ApiKeyAuth: {
                type: 'apiKey',
                in: 'header',
                name: 'X-API-Key',
                description: 'Provide your merchant API Key (e.g. `test_apikey_ethiopia_88726`)',
            },
            BearerAuth: {
                type: 'http',
                scheme: 'bearer',
                description: 'Bearer token or API Key',
            },
        },
        schemas: {
            CreateDepositRequest: {
                type: 'object',
                required: ['amount', 'payment_system', 'phone_number'],
                properties: {
                    amount: {
                        type: 'number',
                        description: 'Deposit amount in Ethiopian Birr (ETB)',
                        example: 250,
                    },
                    payment_system: {
                        type: 'string',
                        enum: ['telebirr_fast_p2p', 'cbebirr_p2p'],
                        description: 'Ethiopian payment rail to use',
                        example: 'telebirr_fast_p2p',
                    },
                    phone_number: {
                        type: 'string',
                        description: 'Player mobile number (09XXXXXXXX or 2519XXXXXXXX)',
                        example: '0912345678',
                    },
                    player_id: {
                        type: 'string',
                        description: 'Your external betting player or user ID',
                        example: 'player_bet_99182',
                    },
                    customer_name: {
                        type: 'string',
                        description: 'Player full name',
                        example: 'Dawit Kebede',
                    },
                    callback_url: {
                        type: 'string',
                        description: 'Optional webhook callback URL for this specific transaction',
                        example: 'https://mybettingsite.et/api/webhook/apay',
                    },
                    metadata: {
                        type: 'object',
                        description: 'Arbitrary custom metadata to attach to the order',
                    },
                },
            },
            DepositOrderResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean' },
                    order_id: { type: 'string' },
                    status: { type: 'string', enum: ['Pending', 'Success', 'Failed'] },
                    amount: { type: 'number' },
                    system_fee: { type: 'number', description: '5% platform fee deducted' },
                    net_amount: { type: 'number', description: 'Net credited amount (95%)' },
                    fee_rate: { type: 'number', example: 0.05 },
                    payment_system: { type: 'string' },
                    receiver_phone_number: { type: 'string' },
                    receiver_name: { type: 'string' },
                    customer_name: { type: 'string' },
                    qr_data_url: { type: 'string', description: 'Base64 QR code image' },
                    instructions: { type: 'string' },
                    created_at: { type: 'integer' },
                },
            },
            VerifyDepositRequest: {
                type: 'object',
                properties: {
                    transaction_id_or_url: {
                        type: 'string',
                        description: 'Telebirr receipt link or transaction number',
                        example: 'https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6',
                    },
                    message_text: {
                        type: 'string',
                        description: 'Full confirmation SMS text received from Ethio Telecom',
                    },
                    order_id: {
                        type: 'string',
                        description: 'Optional existing pending order ID to associate',
                    },
                    expected_amount: {
                        type: 'number',
                        description: 'Optional expected amount in ETB to validate against',
                        example: 75.0,
                    },
                },
            },
            VerifyDepositResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean' },
                    verified: { type: 'boolean' },
                    order_id: { type: 'string' },
                    status: { type: 'string' },
                    customer_name: { type: 'string', example: 'Hawltu' },
                    amount: { type: 'number', example: 75.0 },
                    system_fee: { type: 'number', example: 3.75 },
                    net_amount: { type: 'number', example: 71.25 },
                    fee_rate: { type: 'number', example: 0.05 },
                    telebirr_tx_id: { type: 'string', example: 'DJG0VE2QG6' },
                    receiver_name: { type: 'string', example: 'Hawltu Yenelame' },
                    receiver_phone: { type: 'string', example: '2519****6672' },
                    checks: { type: 'object' },
                },
            },
            CreateWithdrawalRequest: {
                type: 'object',
                required: ['amount', 'phone_number'],
                properties: {
                    amount: { type: 'number', description: 'Withdrawal amount in ETB', example: 1000 },
                    payment_system: {
                        type: 'string',
                        enum: ['telebirr_fast_p2p', 'cbebirr_p2p'],
                        default: 'telebirr_fast_p2p',
                    },
                    phone_number: {
                        type: 'string',
                        description: 'Recipient phone number (09XXXXXXXX or 2519XXXXXXXX)',
                        example: '0912345678',
                    },
                    player_id: { type: 'string', description: 'Player identifier' },
                    account_name: { type: 'string', description: 'Player full account name' },
                    notes: { type: 'string', description: 'Optional reference note' },
                },
            },
            WithdrawalResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean' },
                    order_id: { type: 'string' },
                    status: { type: 'string', enum: ['Pending', 'Success', 'Rejected'] },
                    amount: { type: 'number' },
                    system_fee: { type: 'number', description: '5% platform fee' },
                    net_amount: { type: 'number', description: 'Net paid to player' },
                    fee_rate: { type: 'number' },
                    payment_system: { type: 'string' },
                    recipient_phone: { type: 'string' },
                    recipient_name: { type: 'string' },
                    message: { type: 'string' },
                    created_at: { type: 'integer' },
                },
            },
            TransactionDetailResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean' },
                    transaction: { type: 'object' },
                },
            },
            BalanceResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean' },
                    currency: { type: 'string', example: 'ETB' },
                    system_fee_percent: { type: 'number', example: 5.0 },
                    total_volume_etb: { type: 'number' },
                    total_system_fee_etb: { type: 'number' },
                    net_volume_etb: { type: 'number' },
                    successful_transactions: { type: 'integer' },
                    pending_approvals_count: { type: 'integer' },
                },
            },
            PaymentSystemsResponse: {
                type: 'object',
                properties: {
                    currency: { type: 'string', example: 'ETB' },
                    payment_systems: { type: 'array', items: { type: 'object' } },
                },
            },
        },
    },
};
/**
 * Generates an interactive Swagger UI HTML page styled for modern Ethiopian Fin-tech
 */
export function getSwaggerHtml(specUrl = '/api/v1/openapi.json') {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Yes Pay Ethiopia - API Documentation & Swagger Explorer</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg-dark: #0a1410;
      --bg-surface: #10211a;
      --accent-mint: #10b981;
      --accent-gold: #d99b26;
      --border-subtle: #1e3a2e;
    }
    body {
      margin: 0;
      padding: 0;
      background: #f8faf9;
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
      color: #17241e;
    }
    .top-banner {
      background: linear-gradient(135deg, #091611 0%, #11281e 100%);
      color: #fff;
      padding: 18px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #10b981;
      box-shadow: 0 4px 20px rgba(0,0,0,0.15);
    }
    .top-brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .brand-badge {
      width: 36px;
      height: 36px;
      background: #10b981;
      color: #091611;
      font-weight: 800;
      font-size: 20px;
      border-radius: 9px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(16, 185, 129, 0.4);
    }
    .brand-title strong {
      font-size: 19px;
      letter-spacing: -0.02em;
      display: block;
    }
    .brand-title span {
      font-size: 12px;
      color: #8edfc0;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .top-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .pill-badge {
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid #10b981;
      color: #a7f3d0;
      padding: 6px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
    }
    .back-btn {
      background: #10b981;
      color: #091611;
      border: none;
      padding: 8px 16px;
      border-radius: 6px;
      font-weight: 600;
      font-size: 13px;
      text-decoration: none;
      transition: all 0.2s ease;
    }
    .back-btn:hover {
      background: #34d399;
      transform: translateY(-1px);
    }
    /* Swagger overrides */
    .swagger-ui .topbar { display: none !important; }
    .swagger-ui .info { margin: 24px 0 !important; }
    .swagger-ui .info .title { font-family: 'Plus Jakarta Sans', sans-serif !important; font-weight: 700; color: #0d1e17; }
    .swagger-ui .btn.authorize {
      background-color: #10b981 !important;
      border-color: #10b981 !important;
      color: #ffffff !important;
      font-weight: 600;
      border-radius: 6px;
    }
    .swagger-ui .btn.authorize svg { fill: #ffffff !important; }
    .swagger-ui .opblock.opblock-post { border-color: #10b981; background: rgba(16, 185, 129, 0.05); }
    .swagger-ui .opblock.opblock-post .opblock-summary-method { background: #10b981; font-weight: 700; }
    .swagger-ui .opblock.opblock-get { border-color: #0284c7; background: rgba(2, 132, 199, 0.05); }
    .swagger-ui .opblock.opblock-get .opblock-summary-method { background: #0284c7; font-weight: 700; }
  </style>
</head>
<body>
  <header class="top-banner">
    <div class="top-brand">
      <div class="brand-badge">Y</div>
      <div class="brand-title">
        <strong>yes pay</strong>
        <span>Ethiopian Payment Gateway & Betting API</span>
      </div>
    </div>
    <div class="top-actions">
      <span class="pill-badge">5% Automated System Fee Active</span>
      <span class="pill-badge">OpenAPI 3.0</span>
      <a href="/" class="back-btn">← Back to Dashboard</a>
    </div>
  </header>

  <div id="swagger-ui"></div>

  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function() {
      const spec = ${JSON.stringify(openApiSpec)};
      window.ui = SwaggerUIBundle({
        spec: spec,
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "BaseLayout",
        defaultModelsExpandDepth: 1,
        defaultModelExpandDepth: 1,
        docExpansion: "list"
      });
    };
  </script>
</body>
</html>`;
}
