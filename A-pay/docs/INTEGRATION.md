# Developer Integration Guide

This guide describes the REST API exposed by this application for integrating a website or service with Telebirr and CBE Birr. It covers the application's API, not only the underlying Yes Pay SDK.

## 1. Run the API

Install dependencies and start the application:

```bash
npm install
npm run dev
```

During development, Express serves the API at `http://localhost:3000`; the Vite frontend runs at `http://localhost:5173` and proxies `/api` requests to Express. Use the Express origin as the integration base URL. For production, configure the environment, build, and start the server:

```bash
npm run build
npm start
```

The production API and compiled frontend use the configured `PORT` (3000 by default). Configure `HOST` and `WEBHOOK_URL` with the externally reachable HTTPS origin in production.
Production startup provisions the first admin from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`; the configured password is reapplied on each startup, which also revokes that admin's existing sessions.

## 2. Security and Access Policy

Sensitive payment, payout, settings, statistics, transaction, and export routes require a valid bearer session. Merchant transaction queries are always scoped to the authenticated merchant; a caller-supplied `merchant_id` cannot widen that scope. Global settings, merchant administration, and the sandbox callback simulator require an admin session. The postback endpoint is server-to-server and validates the Yes Pay signature. The payment-systems information endpoint is public.

Configure `CORS_ORIGINS` as a comma-separated list of trusted frontend origins in production. Local Vite origins are allowed only outside production. CORS is not authentication: integrations should call the API from a trusted backend, use HTTPS, and keep API keys and private keys on the server. Gateway credentials are supplied through server environment variables and are never returned by the settings API.

Production startup requires non-sample gateway credentials, HTTPS `HOST` and `WEBHOOK_URL`, `USE_MOCK_SANDBOX=false`, explicit `CORS_ORIGINS`, and `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` (at least 16 characters). It deactivates the fixed demo accounts seeded by local migrations and provisions the bootstrap administrator from the environment. Use a unique admin email, keep the bootstrap password in your secret manager, and rotate all gateway credentials that were used during development.

The credentials in `.env.example` and demo login accounts are for local testing only. Do not use them in production; production startup rejects the sample gateway credentials and disables seeded demo accounts.

## 3. Authentication

Create a session with the merchant credentials configured in the local database:

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "merchant@example.com",
  "password": "your-password"
}
```

Successful response:

```json
{
  "success": true,
  "token": "<session-token>",
  "user": {
    "id": "<user-id>",
    "email": "merchant@example.com",
    "name": "Merchant User",
    "role": "merchant",
    "merchant_name": "Example Store"
  }
}
```

Send the token as `Authorization: Bearer <session-token>` on protected routes. `GET /api/auth/me` checks the session and `POST /api/auth/logout` deletes it. Admin-only routes return `403` to a valid non-admin session.

## 4. Create a Direct Deposit

Use `POST /api/deposit/direct` to create an ETB payment request. Amounts should be whole birr. Supported payment systems for this route are `telebirr_fast_p2p` and `cbebirr_p2p`.

```http
POST /api/deposit/direct
Content-Type: application/json
Authorization: Bearer <session-token>

{
  "amount": 250,
  "payment_system": "telebirr_fast_p2p",
  "phone_number": "0912345678",
  "custom_user_id": "customer-1042"
}
```

`phone_number` may be supplied as a local `09...` number, a nine-digit mobile number, or a `251...` number. The server normalizes it to the international format and validates it for the selected rail. Telebirr requires `2519XXXXXXXX`; CBE Birr requires `251` followed by nine digits.

Successful responses include the provider response plus local checkout details. Fields can include:

```json
{
  "success": true,
  "status": "Pending",
  "order_id": "<provider-order-id>",
  "receiver_phone_number": "251912846672",
  "formatted_phone": "251912345678",
  "instructions": "Open your Telebirr app and send 250 ETB to receiver account 251912846672",
  "qr_data_url": "data:image/png;base64,..."
}
```

The `data` object may also contain provider-specific fields. For CBE Birr, it can include a USSD payment URL and QR payload. The merchant console's in-app checkout uses this direct-deposit route and displays the instructions and QR locally; it does not open the provider's hosted payment URL.

Example using `fetch` from a trusted server:

```js
const response = await fetch(`${APAY_APP_URL}/api/deposit/direct`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${SESSION_TOKEN}`,
  },
  body: JSON.stringify({
    amount: 250,
    payment_system: 'telebirr_fast_p2p',
    phone_number: '0912345678',
    custom_user_id: 'customer-1042',
  }),
});

const payment = await response.json();
if (!response.ok || !payment.success) {
  throw new Error(payment.message || 'Could not create payment');
}

// Save payment.order_id with your order before showing instructions.
console.log(payment.order_id, payment.instructions, payment.qr_data_url);
```

Set `APAY_APP_URL` in your integration service to the Express origin, for example `http://localhost:3000` locally. Include the merchant's bearer token in the `Authorization` header. Do not expose that token to untrusted clients.

## 5. Hosted Payment Page (Optional)

`POST /api/deposit/hosted` creates a provider-hosted payment page. Unlike the in-app direct flow, this endpoint returns a provider URL in `url`; redirecting the customer to that URL leaves your site. The current console does not use this endpoint for its checkout UI.

```json
{
  "amount": 250,
  "payment_systems": ["telebirr_fast_p2p", "cbebirr_p2p"],
  "buttons": [50, 100, 250, 500],
  "return_url": "https://shop.example.com/payment/return",
  "language": "EN",
  "custom_user_id": "customer-1042"
}
```

Include `Authorization: Bearer <session-token>` with the request.

`amount` is optional; omit it to let the customer choose from `buttons`. `payment_systems` defaults to Telebirr and CBE Birr. The response contains `success`, `order_id`, and `url` when the provider creates the page. Treat the returned URL as sensitive and do not log or expose its token.

## 6. Check or Activate a Deposit

Check a provider order's current status:

```http
GET /api/deposit/{order_id}
Authorization: Bearer <session-token>
```

The response includes provider status fields and a `local_record` when the order is present in the local database. Status values used by this application are `Pending`, `Success`, `Failed`, and `Rejected`.

If the selected payment flow requires a transaction reference or activation key, submit it with:

```http
POST /api/deposit/activate
Content-Type: application/json
Authorization: Bearer <session-token>

{
  "order_id": "<provider-order-id>",
  "key": "<customer-transaction-reference>",
  "payment_system": "cbebirr_p2p"
}
```

## 7. Create a Payout

`POST /api/payout` creates a withdrawal and is restricted to administrators because the application uses a shared gateway account without per-merchant balance limits. The route validates a Telebirr-style phone number (`2519XXXXXXXX`); provide a whole ETB amount. The payment system defaults to `telebirr_fast_p2p` if omitted.

```http
POST /api/payout
Content-Type: application/json
Authorization: Bearer <admin-session-token>

{
  "amount": 500,
  "payment_system": "telebirr_fast_p2p",
  "phone_number": "0912345678",
  "custom_user_id": "customer-1042"
}
```

The successful response includes `success`, `status`, and `order_id`. Payouts move money; call this endpoint only from a trusted server using an admin session.

## 8. Transactions and Payment Systems

Useful endpoints include:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/payment-systems` | Public; query available payment systems and limits from the gateway. |
| `GET` | `/api/transactions` | Bearer session required; accepts `status`, `system`, `search`, `type`, and (admins only) `merchant_id` filters. |
| `GET` | `/api/transactions/{order_id}` | Bearer session required; merchants can read only their own orders. |
| `GET` | `/api/transactions/export/csv` | Bearer session required; merchant exports are scoped to that merchant. |
| `GET` | `/api/stats` | Bearer session required; merchant stats are scoped to that merchant. |

Transaction and statistics endpoints return local database data and require a bearer session. Merchant sessions are restricted to their own transactions; admins may view platform-wide data.

## 9. Webhook Postbacks

Set `WEBHOOK_URL` to a public HTTPS URL that can receive Yes Pay postbacks. The receiver in this app is `POST /api/webhook/postback`. It expects a payload with an access key, signature, and transaction array:

```json
{
  "access_key": "<configured-access-key>",
  "signature": "<sha1-signature>",
  "transactions": [
    {
      "order_id": "<provider-order-id>",
      "status": "Success",
      "amount": 250,
      "currency": "ETB",
      "payment_system": "telebirr_fast_p2p",
      "custom_user_id": "customer-1042",
      "created_at": 1790856728
    }
  ]
}
```

The signature follows the configured Yes Pay algorithm:

```text
sha1(access_key + private_key + md5(JSON.stringify(transactions)))
```

The JSON serialization of `transactions` must match the signed representation. Keep the private key server-side. A valid postback updates the local transaction status and returns HTTP `200` with `{"status":"OK"}`. Invalid signatures are rejected. Do not treat a customer redirect or a client-side success screen as proof of payment; verify server-side status before fulfilling an order.

`POST /api/webhook/simulate-callback` is an admin-only development utility available only when `USE_MOCK_SANDBOX=true`; it is not a production callback source.

## 10. Errors and Retry Guidance

Validation and provider errors generally return JSON with a `message`; some provider responses also include `code`. Common HTTP statuses include `400` for invalid requests, `401` for an invalid login/session, `403` for admin-only routes, `404` for a missing local transaction, and `500` for server/provider errors. The exact response shape varies by route.

Store each returned `order_id` and use it for status checks and reconciliation. The direct-deposit and payout routes generate their own custom transaction IDs and do not currently accept an idempotency key; avoid blind retries after a network timeout because the first request may already have created an order.

## 11. Environment Variables

| Variable | Purpose |
| --- | --- |
| `APAY_API_KEY` | Gateway API key. |
| `APAY_PROJECT_ID` | Gateway project ID. |
| `APAY_ACCESS_KEY` | Gateway access key used for callback verification. |
| `APAY_PRIVATE_KEY` | Gateway signing secret; server-side only. |
| `APAY_BASE_URL` | Gateway API base URL. |
| `USE_MOCK_SANDBOX` | `true` uses the built-in simulator; `false` sends requests to the configured gateway. |
| `PORT` | Express listening port; defaults to `3000`. |
| `HOST` | Public application origin used to construct callback defaults. |
| `WEBHOOK_URL` | Public postback receiver URL registered with the gateway. |
| `CORS_ORIGINS` | Comma-separated trusted frontend origins, for example `https://merchant.example.com`. |
| `BOOTSTRAP_ADMIN_EMAIL` | Unique administrator email provisioned on production startup. |
| `BOOTSTRAP_ADMIN_PASSWORD` | Administrator bootstrap password (at least 16 characters); stored as a scrypt hash. |
| `BOOTSTRAP_ADMIN_NAME` | Optional display name for the bootstrap administrator. |

For lower-level integrations inside a Node.js service, the SDK client is in `src/apay/client.ts`; the REST examples above are intended for systems that call this application over HTTP.
