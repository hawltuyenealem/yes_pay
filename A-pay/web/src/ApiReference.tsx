import { useState, type FormEvent } from 'react';
import {
  ArrowUpRight, Check, Code2, Copy, ExternalLink,
  FileCode, Play, BookOpen, Layers
} from 'lucide-react';

type LangTab = 'curl' | 'node' | 'python' | 'php';

interface EndpointConfig {
  id: string;
  method: 'POST' | 'GET';
  path: string;
  name: string;
  category: 'Betting & Deposits' | 'Verification' | 'Withdrawals' | 'Queries';
  description: string;
  defaultBody?: Record<string, unknown>;
}

const ENDPOINTS: EndpointConfig[] = [
  {
    id: 'deposit',
    method: 'POST',
    path: '/api/v1/deposit',
    name: 'Create Deposit Request',
    category: 'Betting & Deposits',
    description: 'Initiate a player/customer deposit order on Telebirr or CBE Birr with 5% system fee.',
    defaultBody: {
      amount: 250,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      player_id: 'player_bet_99182',
      customer_name: 'Dawit Kebede',
      callback_url: 'https://mybettingsite.et/api/webhook/apay',
    },
  },
  {
    id: 'verify',
    method: 'POST',
    path: '/api/v1/verify',
    name: 'Verify Telebirr Receipt / SMS',
    category: 'Verification',
    description: 'Verify a Telebirr receipt or SMS sent to Hawltu Yenelame (+251912846672).',
    defaultBody: {
      transaction_id_or_url: '',
      message_text: '',
    },
  },
  {
    id: 'withdraw',
    method: 'POST',
    path: '/api/v1/withdraw',
    name: 'Player Cashout / Withdrawal',
    category: 'Withdrawals',
    description: 'Create a cashout request to send winnings to a player mobile wallet. Deducts 5% platform fee.',
    defaultBody: {
      amount: 1000,
      payment_system: 'telebirr_fast_p2p',
      phone_number: '0912345678',
      player_id: 'player_bet_99182',
      account_name: 'Hawltu Abera',
      notes: 'Betting payout ticket #8841',
    },
  },
  {
    id: 'transaction',
    method: 'GET',
    path: '/api/v1/transactions/sample_order_id',
    name: 'Query Transaction by Order ID',
    category: 'Queries',
    description: 'Retrieve real-time transaction status, 5% fee, net amount, and approval metadata.',
  },
  {
    id: 'balance',
    method: 'GET',
    path: '/api/v1/balance',
    name: 'Merchant Balance & 5% Fee Summary',
    category: 'Queries',
    description: 'Get total processed volume, 5% fee revenue, and pending approval counters.',
  },
  {
    id: 'systems',
    method: 'GET',
    path: '/api/v1/payment-systems',
    name: 'List Available Ethiopian Payment Rails',
    category: 'Queries',
    description: 'Retrieve operating parameters and limits for Telebirr and CBE Birr.',
  },
];

function generateCodeSnippet(endpoint: EndpointConfig, lang: LangTab, bodyText: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const fullUrl = `${origin}${endpoint.path}`;

  if (lang === 'curl') {
    if (endpoint.method === 'GET') {
      return `curl -X GET "${fullUrl}" \\
  -H "X-API-Key: test_apikey_ethiopia_88726"`;
    }
    return `curl -X POST "${fullUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: test_apikey_ethiopia_88726" \\
  -d '${bodyText.replace(/'/g, "'\\''")}'`;
  }

  if (lang === 'node') {
    if (endpoint.method === 'GET') {
      return `const response = await fetch("${fullUrl}", {
  headers: {
    "X-API-Key": "test_apikey_ethiopia_88726"
  }
});
const data = await response.json();
console.log(data);`;
    }
    return `const response = await fetch("${fullUrl}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-API-Key": "test_apikey_ethiopia_88726"
  },
  body: JSON.stringify(${bodyText})
});
const data = await response.json();
console.log(data);`;
  }

  if (lang === 'python') {
    if (endpoint.method === 'GET') {
      return `import requests

url = "${fullUrl}"
headers = {"X-API-Key": "test_apikey_ethiopia_88726"}

response = requests.get(url, headers=headers)
print(response.json())`;
    }
    return `import requests

url = "${fullUrl}"
headers = {
    "Content-Type": "application/json",
    "X-API-Key": "test_apikey_ethiopia_88726"
}
payload = ${bodyText}

response = requests.post(url, json=payload, headers=headers)
print(response.json())`;
  }

  if (lang === 'php') {
    if (endpoint.method === 'GET') {
      return `<?php
$ch = curl_init("${fullUrl}");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
  "X-API-Key: test_apikey_ethiopia_88726"
]);
$response = curl_exec($ch);
curl_close($ch);
echo $response;`;
    }
    return `<?php
$payload = '${bodyText.replace(/'/g, "\\'")}';

$ch = curl_init("${fullUrl}");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
  "Content-Type: application/json",
  "X-API-Key: test_apikey_ethiopia_88726"
]);
$response = curl_exec($ch);
curl_close($ch);
echo $response;`;
  }

  return '';
}

function ApiReference() {
  const [activeTab, setActiveTab] = useState<'explorer' | 'guide' | 'swagger'>('explorer');
  const [selectedEndpoint, setSelectedEndpoint] = useState<EndpointConfig>(ENDPOINTS[1]); // Default to verify
  const [requestBodyText, setRequestBodyText] = useState(
    JSON.stringify(ENDPOINTS[1].defaultBody || {}, null, 2)
  );
  const [langTab, setLangTab] = useState<LangTab>('curl');
  const [running, setRunning] = useState(false);
  const [responseOutput, setResponseOutput] = useState<string | null>(null);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const selectEndpoint = (ep: EndpointConfig) => {
    setSelectedEndpoint(ep);
    setRequestBodyText(ep.defaultBody ? JSON.stringify(ep.defaultBody, null, 2) : '');
    setResponseOutput(null);
    setResponseStatus(null);
  };

  const executeApiCall = async (e: FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setResponseOutput(null);
    setResponseStatus(null);
    try {
      let bodyData: unknown = undefined;
      if (selectedEndpoint.method === 'POST') {
        try {
          bodyData = JSON.parse(requestBodyText);
        } catch {
          setResponseStatus(400);
          setResponseOutput(JSON.stringify({ error: 'Invalid JSON in request body' }, null, 2));
          setRunning(false);
          return;
        }
      }

      const res = await fetch(selectedEndpoint.path, {
        method: selectedEndpoint.method,
        headers: {
          ...(selectedEndpoint.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          'X-API-Key': 'test_apikey_ethiopia_88726',
        },
        ...(bodyData ? { body: JSON.stringify(bodyData) } : {}),
      });

      setResponseStatus(res.status);
      const data = await res.json().catch(() => ({ statusText: res.statusText }));
      setResponseOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setResponseStatus(500);
      setResponseOutput(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
    } finally {
      setRunning(false);
    }
  };

  const copyCode = async () => {
    const code = generateCodeSnippet(selectedEndpoint, langTab, requestBodyText);
    await navigator.clipboard?.writeText(code);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">DEVELOPER PLATFORM</div>
          <h1>Betting & External API Reference</h1>
          <p>REST endpoints for betting operators, gaming sites, and e-commerce platforms with automated 5% commission handling.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <a
            className="button button-outline"
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Swagger UI in new tab"
          >
            <ExternalLink size={15} /> Open Swagger UI (/docs)
          </a>
          <a
            className="button button-outline"
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            title="Download OpenAPI 3.0 specification"
          >
            <FileCode size={15} /> OpenAPI Spec
          </a>
        </div>
      </div>

      <div className="approvals-queue-tabs">
        <button
          className={`tab-pill ${activeTab === 'explorer' ? 'tab-pill-active' : ''}`}
          onClick={() => setActiveTab('explorer')}
        >
          <Code2 size={15} style={{ marginRight: 6 }} />
          Interactive API Explorer & Code Runner
        </button>
        <button
          className={`tab-pill ${activeTab === 'guide' ? 'tab-pill-active' : ''}`}
          onClick={() => setActiveTab('guide')}
        >
          <BookOpen size={15} style={{ marginRight: 6 }} />
          Betting Sites Integration Guide
        </button>
        <button
          className={`tab-pill ${activeTab === 'swagger' ? 'tab-pill-active' : ''}`}
          onClick={() => setActiveTab('swagger')}
        >
          <Layers size={15} style={{ marginRight: 6 }} />
          Embedded Swagger UI
        </button>
      </div>

      {activeTab === 'explorer' && (
        <div className="api-explorer-grid">
          {/* Left Column: Endpoint Navigation */}
          <aside className="content-panel api-endpoints-sidebar">
            <div className="panel-heading">
              <div>
                <h2>API Endpoints (v1)</h2>
                <p>Authenticated with X-API-Key</p>
              </div>
            </div>
            <div className="api-endpoint-list">
              {ENDPOINTS.map((ep) => (
                <button
                  key={ep.id}
                  className={`api-endpoint-btn ${selectedEndpoint.id === ep.id ? 'active' : ''}`}
                  onClick={() => selectEndpoint(ep)}
                >
                  <span className={`http-pill pill-${ep.method.toLowerCase()}`}>{ep.method}</span>
                  <div className="api-endpoint-info">
                    <strong>{ep.name}</strong>
                    <code>{ep.path}</code>
                  </div>
                </button>
              ))}
            </div>
            <div className="api-sidebar-footer">
              <span className="fee-badge">5% Platform Commission</span>
              <small>Receiver: Hawltu Yenelame (+251912846672)</small>
            </div>
          </aside>

          {/* Right Column: Code Generator & Live Runner */}
          <section className="content-panel api-runner-panel">
            <div className="panel-heading">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`http-pill pill-${selectedEndpoint.method.toLowerCase()}`}>
                    {selectedEndpoint.method}
                  </span>
                  <h2>{selectedEndpoint.name}</h2>
                </div>
                <p>{selectedEndpoint.description}</p>
              </div>
              <div className="lang-tabs">
                {(['curl', 'node', 'python', 'php'] as LangTab[]).map((lang) => (
                  <button
                    key={lang}
                    className={`lang-tab-btn ${langTab === lang ? 'active' : ''}`}
                    onClick={() => setLangTab(lang)}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Code Snippet Box */}
            <div className="code-snippet-box">
              <div className="code-box-header">
                <span>{langTab.toUpperCase()} Integration Example</span>
                <button className="copy-code-btn" onClick={copyCode} title="Copy code snippet">
                  {copiedSnippet ? <Check size={13} /> : <Copy size={13} />}
                  {copiedSnippet ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre>
                <code>{generateCodeSnippet(selectedEndpoint, langTab, requestBodyText)}</code>
              </pre>
            </div>

            {/* Request Form & Live Runner */}
            <form onSubmit={executeApiCall} className="api-test-form">
              <div className="form-heading-row">
                <h3>Live Endpoint Runner</h3>
                <span className="live-pill">
                  <span className="live-dot" /> Ready to test
                </span>
              </div>

              {selectedEndpoint.method === 'POST' && (
                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="field-label" htmlFor="json-body">
                    JSON Request Payload
                  </label>
                  <textarea
                    id="json-body"
                    className="text-input code-textarea"
                    rows={7}
                    value={requestBodyText}
                    onChange={(e) => setRequestBodyText(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button className="button button-primary" type="submit" disabled={running}>
                  <Play size={14} fill="currentColor" /> {running ? 'Sending Request…' : `Send ${selectedEndpoint.method} Request`}
                </button>
                {selectedEndpoint.id === 'verify' && (
                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => {
                      setRequestBodyText(JSON.stringify(ENDPOINTS[1].defaultBody, null, 2));
                    }}
                  >
                    Reset Hawltu Sample SMS
                  </button>
                )}
              </div>
            </form>

            {/* Response Viewer */}
            {responseOutput !== null && (
              <div className="api-response-box">
                <div className="response-header">
                  <span>Response</span>
                  <span className={`status-code-pill status-${responseStatus && responseStatus < 300 ? '200' : '400'}`}>
                    HTTP {responseStatus}
                  </span>
                </div>
                <pre>
                  <code>{responseOutput}</code>
                </pre>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'guide' && (
        <article className="content-panel documentation-content" style={{ padding: '28px' }}>
          <div className="guide-hero-banner">
            <h2>Ethiopian Betting & Gaming Integration Guide</h2>
            <p>
              Learn how to integrate player deposits, automated Telebirr receipt verification, player cashouts / withdrawals, and webhook callbacks with our 5% commission engine.
            </p>
          </div>

          <div className="guide-steps-grid">
            <div className="guide-step-card">
              <div className="step-num">1</div>
              <h3>Player Deposits</h3>
              <p>
                When a player requests to deposit funds into your betting platform, call <code>POST /api/v1/deposit</code> with the player’s mobile number and amount in ETB.
              </p>
              <div className="code-hint">Returns Telebirr/CBE Birr receiver number, USSD code, and QR image.</div>
            </div>

            <div className="guide-step-card">
              <div className="step-num">2</div>
              <h3>Automated Telebirr Verification</h3>
              <p>
                Let players paste their Telebirr receipt link (<code>https://transactioninfo.ethiotelecom.et/receipt/DJG0VE2QG6</code>) or confirmation SMS text.
              </p>
              <div className="code-hint">
                Checks the receipt against <strong>Hawltu Yenelame (+251912846672)</strong> and prevents duplicate transaction IDs.
              </div>
            </div>

            <div className="guide-step-card">
              <div className="step-num">3</div>
              <h3>Player Winnings Cashout (Withdrawal)</h3>
              <p>
                When a player withdraws winnings, call <code>POST /api/v1/withdraw</code>. The 5% system fee is calculated automatically (e.g., 50 ETB on 1,000 ETB), and placed in the queue for disbursement.
              </p>
              <div className="code-hint">Net payout (950 ETB) transferred to player wallet once approved.</div>
            </div>

            <div className="guide-step-card">
              <div className="step-num">4</div>
              <h3>Cryptographic Webhook Postbacks</h3>
              <p>
                Your server receives real-time HMAC SHA-256 signed callbacks when deposits or withdrawals succeed.
              </p>
              <div className="code-hint">Responds with <code>{`{"status": "OK"}`}</code> to acknowledge delivery.</div>
            </div>
          </div>
        </article>
      )}

      {activeTab === 'swagger' && (
        <section className="content-panel swagger-iframe-panel">
          <div className="swagger-iframe-topbar">
            <span>Embedded Swagger UI (OpenAPI 3.0)</span>
            <a href="/docs" target="_blank" rel="noopener noreferrer" className="text-button">
              Open Full Screen <ArrowUpRight size={14} />
            </a>
          </div>
          <iframe
            src="/docs"
            title="Yes Pay Swagger UI"
            className="swagger-iframe"
          />
        </section>
      )}
    </>
  );
}

export default ApiReference;
