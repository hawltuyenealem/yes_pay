import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Banknote,
  CheckCircle2,
  Clock3,
  ExternalLink,
  ArrowRight,
  Gamepad2,
  LogOut,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import GamesPage from "./GamesPage";

type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "merchant";
  merchant_name: string;
};
const TOKEN_KEY = "apay_games_token";

async function request<T>(
  path: string,
  token?: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Could not reach A-Pay.");
  return data as T;
}

export default function GameApp() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(
    Boolean(localStorage.getItem(TOKEN_KEY)),
  );
  const [notice, setNotice] = useState("");
  const [depositOpen, setDepositOpen] = useState(false);
  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }
    let mounted = true;
    request<{ user: User }>("/api/auth/me", token)
      .then(({ user: current }) => {
        if (mounted) setUser(current);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        if (mounted) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (mounted) setChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [token]);
  async function signIn(email: string, password: string) {
    const result = await request<{ token: string; user: User }>(
      "/api/auth/login",
      undefined,
      { method: "POST", body: JSON.stringify({ email, password }) },
    );
    localStorage.setItem(TOKEN_KEY, result.token);
    setUser(result.user);
    setToken(result.token);
    setNotice(`Welcome, ${result.user.name.split(" ")[0]}.`);
  }
  async function signOut() {
    try {
      if (token) await request("/api/auth/logout", token, { method: "POST" });
    } catch {}
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setNotice("Signed out.");
  }
  if (checking)
    return (
      <div className="games-app-loading">
        <span className="games-app-mark">
          <Sparkles size={20} />
        </span>
        <p>Connecting to A-Pay…</p>
      </div>
    );
  if (!token || !user) return <Login onSignIn={signIn} />;
  return (
    <div className="games-app-shell">
      <header className="games-app-header">
        <a className="games-app-brand" href="/">
          <span className="games-app-mark">
            <Sparkles size={19} />
          </span>
          <span>
            <strong>
              A-Pay <em>Play</em>
            </strong>
            <small>GAMES & GOOD FORTUNE</small>
          </span>
        </a>
        <div className="games-app-user">
          <span className="games-app-wallet">
            <ShieldCheck size={14} /> A-Pay wallet connected
          </span>
          <span className="games-app-name">{user.name}</span>
          <button className="games-add-funds" onClick={() => setDepositOpen(true)}>
            <ArrowDownToLine size={15} /> Add funds
          </button>
          <button onClick={signOut} aria-label="Sign out">
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </header>
      <main className="games-app-main">
        <GamesPage
          token={token}
          isAdmin={user.role === "admin"}
          onNotice={setNotice}
        />
      </main>
      <footer className="games-app-footer">
        <span>Independent A-Pay Play application</span>
        <span>
          <ShieldCheck size={13} /> Payments secured by A-Pay
        </span>
      </footer>
      {depositOpen && token && (
        <DepositModal
          token={token}
          userId={user.id}
          onClose={() => setDepositOpen(false)}
          onNotice={setNotice}
        />
      )}
      {notice && (
        <div className="games-app-toast" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
    </div>
  );
}

type DepositResult = {
  order_id?: string;
  amount?: number;
  qr_data_url?: string;
  receiver_phone_number?: string;
  ussd_code?: string;
  instructions?: string;
  local_record?: { status?: string };
};

function DepositModal({
  token,
  userId,
  onClose,
  onNotice,
}: {
  token: string;
  userId: string;
  onClose: () => void;
  onNotice: (message: string) => void;
}) {
  const [amount, setAmount] = useState("100");
  const [phone, setPhone] = useState("");
  const [rail, setRail] = useState<"telebirr_fast_p2p" | "cbebirr_p2p">(
    "telebirr_fast_p2p",
  );
  const [result, setResult] = useState<DepositResult | null>(null);
  const [status, setStatus] = useState("Pending");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function startDeposit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await request<DepositResult & { success?: boolean }>(
        "/api/deposit/direct",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            amount: Number(amount),
            phone_number: phone,
            payment_system: rail,
            custom_user_id: userId,
          }),
        },
      );
      setResult(response);
      setStatus("Pending");
      onNotice("A-Pay payment instructions are ready.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start payment.");
    } finally {
      setBusy(false);
    }
  }

  async function checkPayment() {
    if (!result?.order_id) return;
    setBusy(true);
    setError("");
    try {
      const response = await request<DepositResult>(
        `/api/deposit/${encodeURIComponent(result.order_id)}`,
        token,
      );
      const nextStatus = response.local_record?.status || "Pending";
      setStatus(nextStatus);
      if (nextStatus === "Success") onNotice("Deposit confirmed. Your wallet is refreshed.");
      else onNotice(`Payment status: ${nextStatus}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not check payment status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="games-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="games-deposit-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-title">
        <header className="games-modal-heading">
          <div className="games-modal-icon"><Banknote size={19}/></div>
          <div><span className="games-kicker">A-PAY SECURE PAYMENTS</span><h2 id="deposit-title">Add money to your wallet</h2></div>
          <button className="games-modal-close" aria-label="Close" onClick={onClose}><X size={18}/></button>
        </header>
        {!result ? (
          <form className="games-deposit-form" onSubmit={startDeposit}>
            <p>Choose your payment rail. A-Pay will create a verified deposit request and update your balance when payment clears.</p>
            <div className="games-rail-picker">
              <button type="button" className={rail === "telebirr_fast_p2p" ? "selected" : ""} onClick={() => setRail("telebirr_fast_p2p")}><span className="games-rail-mark rail-tele">T</span><span><strong>Telebirr</strong><small>Mobile money</small></span><i/></button>
              <button type="button" className={rail === "cbebirr_p2p" ? "selected" : ""} onClick={() => setRail("cbebirr_p2p")}><span className="games-rail-mark rail-cbe">C</span><span><strong>CBE Birr</strong><small>Wallet & USSD</small></span><i/></button>
            </div>
            <label>Amount to deposit <span>ETB</span><input required type="number" min="10" step="1" value={amount} onChange={event => setAmount(event.target.value)}/></label>
            <label>Payment phone number<input required type="tel" placeholder="09XXXXXXXX" value={phone} onChange={event => setPhone(event.target.value)}/></label>
            <div className="games-deposit-fee"><span>Platform fee <strong>5%</strong></span><span>Wallet credit <strong>{Math.floor((Number(amount)||0)*0.95*100)/100} ETB</strong></span></div>
            {error&&<div className="games-payment-error" role="alert">{error}</div>}
            <button className="games-payment-submit" disabled={busy}>{busy?"Connecting to A-Pay…":"Continue to payment instructions"}<ArrowRight size={16}/></button>
            <small className="games-payment-note"><ShieldCheck size={14}/> Your wallet is credited only after A-Pay verifies the payment.</small>
          </form>
        ) : (
          <div className="games-payment-result">
            <div className="games-payment-status"><Clock3 size={15}/> {status} · Ref {result.order_id}</div>
            {result.qr_data_url&&<div className="games-payment-qr"><img src={result.qr_data_url} alt="A-Pay deposit QR code"/><span><QrCode size={14}/> Scan with {rail === "telebirr_fast_p2p" ? "Telebirr" : "CBE Birr"}</span></div>}
            <h3>Complete your {rail === "telebirr_fast_p2p" ? "Telebirr" : "CBE Birr"} transfer</h3>
            <p>{result.instructions||"Follow the payment instructions in your wallet app."}</p>
            <div className="games-payment-details"><span>Amount<strong>{Number(amount).toLocaleString()} ETB</strong></span><span>Pay to<strong>{result.receiver_phone_number||result.ussd_code||"See your payment app"}</strong></span><span>Wallet credit after verification<strong>{Math.floor(Number(amount)*0.95*100)/100} ETB</strong></span></div>
            {error&&<div className="games-payment-error" role="alert">{error}</div>}
            <button className="games-payment-submit" disabled={busy} onClick={checkPayment}>{busy?"Checking…":"I’ve paid · Check status"}<CheckCircle2 size={16}/></button>
            <button className="games-payment-back" onClick={()=>{setResult(null);setError("");}}>Create another deposit</button>
            <small className="games-payment-note"><ExternalLink size={13}/> Keep this reference if you need help with the payment.</small>
          </div>
        )}
      </section>
    </div>
  );
}

function Login({
  onSignIn,
}: {
  onSignIn: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSignIn(email.trim(), password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="games-login">
      <div className="games-login-card">
        <a className="games-app-brand" href="/">
          <span className="games-app-mark">
            <Sparkles size={19} />
          </span>
          <span>
            <strong>
              A-Pay <em>Play</em>
            </strong>
            <small>GAMES & GOOD FORTUNE</small>
          </span>
        </a>
        <div className="games-login-art">
          <div className="games-login-orbit" />
          <div className="games-login-orbit games-login-orbit-two" />
          <span>
            <Gamepad2 size={34} />
          </span>
        </div>
        <span className="games-kicker">YOUR NEXT MOMENT STARTS HERE</span>
        <h1>
          Play for the
          <br />
          <em>possibility.</em>
        </h1>
        <p>
          Sign in with your A-Pay account. Play with your verified wallet
          balance and get winnings credited straight back.
        </p>
        <form onSubmit={submit}>
          <label>
            Email address
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your A-Pay password"
            />
          </label>
          {error && (
            <div className="games-login-error" role="alert">
              {error}
            </div>
          )}
          <button disabled={busy}>
            {busy ? "Signing in…" : "Continue to games"}
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="games-login-secure">
          <ShieldCheck size={14} />
          Your A-Pay session secures every entry and payout.
        </div>
      </div>
      <span className="games-login-caption">
        A-Pay Play · Lucky Draw & Bingo
      </span>
    </main>
  );
}
