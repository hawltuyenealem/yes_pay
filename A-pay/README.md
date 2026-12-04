# Yes Pay Ethiopian Payment Integration (Telebirr & CBE Birr)

Production-ready payment integration for the Ethiopian digital economy, connecting **Telebirr** (`telebirr_fast_p2p`) and **CBE Birr** (`cbebirr_p2p`) in Ethiopian Birr (`ETB`), built strictly according to the architecture, OpenAPI 3.0.3 specifications, and security model of [Yes Pay (Ethiopia)](https://a-pay.one/country/ethiopia) and [Yes Pay Official Documentation](https://docs.a-pay.one/).

---

## 🇪🇹 Overview of Ethiopian Rails

Ethiopia's digital payments are wallet-led. Through Yes Pay's unified integration:
* **Telebirr** (`telebirr_fast_p2p`): Ethio Telecom's mobile money service with 60M+ registered users and ETB 4.19tn in transaction volume.
* **CBE Birr** (`cbebirr_p2p`): Commercial Bank of Ethiopia's mobile banking platform supporting USSD (`*847#`), QR code, and account transfers.
* **ETB Fast** (`etb_fast`): Bank-to-bank and interoperable clearing routes via EthSwitch.
* **M-Pesa Ethiopia** (`etb_mpesa_p2p`): Safaricom Ethiopia mobile money.

### Key Features
* **Two-way Rails**: Accept customer deposits and send automated payouts through the same unified API.
* **Zero Rolling Reserves**: Settlements processed directly without unnecessary holds.
* **Cryptographic Postbacks**: Webhooks signed with SHA1-MD5 hashes matching `sha1($access_key . $private_key . md5($transactions))`.
* **Zero Decimals**: `ETB` currency handles amounts as positive integers (e.g., `500 ETB`).

---

## 📁 Repository Structure

```
c:\Users\AKAM\Documents\A-pay\
├── src/
│   ├── apay/
│   │   ├── types.ts          # Complete TypeScript types for ETB methods, orders & postbacks
│   │   ├── signature.ts      # Yes Pay SHA1-MD5 cryptographic signature engine
│   │   ├── client.ts         # YesPayClient SDK (Hosted Page, Direct H2H, Payouts)
│   │   ├── mock-server.ts    # Embedded Yes Pay Sandbox emulator for offline testing
│   │   └── index.ts          # SDK entrypoint
│   └── server.ts             # Express API and production frontend host
├── web/                      # React + Vite merchant console
│   ├── index.html             # Vite document shell
│   └── src/                   # Component-based dashboard, login and styles
├── test/
│   └── signature.test.ts     # Automated test suite for SDK & cryptographic verification
├── .env.example              # Configuration template
├── package.json
└── README.md
```

---

## 🚀 Getting Started

### 1. Installation
```bash
npm install
```

### 2. Configuration
Copy `.env.example` to `.env`:
```ini
# Yes Pay Merchant Credentials
APAY_API_KEY=test_apikey_ethiopia_88726
APAY_PROJECT_ID=10842
APAY_ACCESS_KEY=mrOYReXJphqo7lkL
APAY_PRIVATE_KEY=sec_key_sample_7493a8e91

# Yes Pay API Base URL (Live: https://api.a-pay.one)
APAY_BASE_URL=https://api.a-pay.one

# Mock Sandbox Engine:
# When true, runs internal emulator matching Yes Pay's OpenAPI spec (no internet required).
# When false, routes requests to live Yes Pay servers.
USE_MOCK_SANDBOX=true

PORT=3000
HOST=http://localhost:3000
WEBHOOK_URL=http://localhost:3000/api/webhook/postback
```

### 3. Run the Application
Start the development server with live reload:
```bash
npm run dev
```

Open the development frontend at:
```
http://localhost:5173
```

The Express API runs on `http://localhost:3000`. The production build serves the React app from the Express server on port 3000.

### 4. Run Automated Tests
```bash
npm test
```

### Developer Integration

For REST API usage from another system, see the [Developer Integration Guide](docs/INTEGRATION.md). It covers authentication, deposits, hosted payment pages, payouts, status checks, webhook verification, and current deployment security requirements.

---

## 🛠️ API & SDK Reference

### 1. Query Active Payment Systems (`GET /Remotes/payment-systems-info`)
Checks active payment methods, deposit/withdrawal availability, and ETB limits:
```typescript
import { APayClient } from './src/apay/client.js';

const client = new APayClient({
  apiKey: process.env.APAY_API_KEY!,
  projectId: Number(process.env.APAY_PROJECT_ID),
  accessKey: process.env.APAY_ACCESS_KEY!,
  privateKey: process.env.APAY_PRIVATE_KEY!
});

const info = await client.getPaymentSystemsInfo();
console.log(info.payment_systems);
```

### 2. Direct API Deposit (`POST /Remotes/create-deposit`)

#### CBE Birr (`cbebirr_p2p`):
Customer specifies their CBE Birr mobile number (`2519XXXXXXXX`). The response delivers a USSD deeplink (`*847#`) and QR code data payload:
```typescript
const cbeDeposit = await client.createDeposit({
  amount: 500, // ETB integer
  currency: 'ETB',
  payment_system: 'cbebirr_p2p',
  custom_user_id: 'user_eth_102',
  data: {
    phone_number: '251912345678' // Regex: ^251[0-9]{9}$
  }
});

// Response contains:
// cbeDeposit.data.paymentpage_url => "tel:*847#"
// cbeDeposit.data.phone_number    => Merchant wallet
// cbeDeposit.data.qr_code         => QR payload to render
```

#### Telebirr Fast (`telebirr_fast_p2p`):
Customer specifies their Telebirr phone number (`2519XXXXXXXX`). The response returns the recipient merchant account:
```typescript
const telebirrDeposit = await client.createDeposit({
  amount: 250,
  currency: 'ETB',
  payment_system: 'telebirr_fast_p2p',
  custom_user_id: 'user_eth_103',
  data: {
    phone_number: '251912345678' // Regex: ^2519[0-9]{8}$
  }
});

// Response contains:
// telebirrDeposit.data.receiver_phone_number => "251912846672" (default receiver)
```

### 3. Hosted Payment Gateway (`POST /Remotes/create-payment-page`)
Redirect customers to Yes Pay's branded secure checkout window:
```typescript
const gateway = await client.createPaymentPage({
  currency: 'ETB',
  payment_system: ['telebirr_fast_p2p', 'cbebirr_p2p'],
  buttons: [50, 100, 250, 500, 1000], // Quick selection pills
  return_url: 'https://mysite.com/payment/return',
  language: 'EN' // Or 'AM' for Amharic
});

// Redirect user to gateway.url
```

When the customer completes or cancels the payment, Yes Pay redirects back to `return_url` with the status parameter:
* `?status=Created` (User saw details but did not pay)
* `?status=Cancel` (User interrupted process)
* `?status=Fail` (Error encountered)

### 4. Automated Payouts / Withdrawals (`POST /Remotes/create-withdrawal`)
Send funds directly to a customer's Telebirr or CBE Birr wallet:
```typescript
const payout = await client.createWithdrawal({
  amount: 1500, // ETB integer
  currency: 'ETB',
  payment_system: 'telebirr_fast_p2p',
  custom_user_id: 'user_eth_104',
  data: {
    phone_number: '251987654321' // Regex: ^2519[0-9]{8}$
  }
});
```

---

## 🔐 Webhook Postback & Cryptographic Signature

Yes Pay sends HTTP POST JSON postbacks when an operation status changes (`Success`, `Failed`, or `Rejected`).

### Signature Algorithm
The signature is calculated as:
```php
$signature = sha1($access_key . $private_key . md5($transactions->toJson(JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)));
```

### Incoming Webhook Structure:
```json
{
  "access_key": "mrOYReXJphqo7lkL",
  "signature": "38a4d79e89d1...",
  "transactions": [
    {
      "order_id": "7fa13dbc3b79e05e",
      "status": "Success",
      "amount": 500,
      "currency": "ETB",
      "payment_system": "cbebirr_p2p",
      "custom_transaction_id": "direct_cbebirr_p2p_1720000000",
      "custom_user_id": "user_eth_01",
      "created_at": 1720000000,
      "activated_at": 1720000005
    }
  ]
}
```

### Signature Verification in Node.js:
```typescript
import { APaySignature } from './src/apay/signature.js';

const verification = APaySignature.verifySignature(
  req.body.signature,
  process.env.APAY_ACCESS_KEY!,
  process.env.APAY_PRIVATE_KEY!,
  req.body.transactions
);

if (!verification.valid) {
  return res.status(502).json({ message: 'incorrect signature' });
}

// Credit or debit customer balance...

// Yes Pay strictly expects {"status": "OK"} with HTTP 200:
return res.status(200).json({ status: "OK" });
```

---

## ⚡ Moving to Live Production with Yes Pay

1. **Telegram Support / Sales Contact**:
   Message [@apay_sales](https://t.me/apay_sales) to register your business and complete KYC/CDD for the Ethiopian market.
2. **Obtain Credentials**:
   Receive your unique `project_id`, `apikey`, `access_key`, and `private_key` from your Personal Account.
3. **Register Postback URL**:
   Provide your public webhook URL (e.g. `https://api.yourdomain.com/api/webhook/postback`) in your account settings.
4. **Switch `.env`**:
   Set `USE_MOCK_SANDBOX=false` and insert your production keys.
