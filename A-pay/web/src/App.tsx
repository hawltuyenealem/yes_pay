import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Menu,
  MoreHorizontal,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Wallet,
  Webhook,
  X,
  AlertCircle,
} from "lucide-react";
import ApiReference from "./ApiReference";
import MerchantOnboarding from "./MerchantOnboarding";

type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "merchant" | "viewer";
  merchant_name: string;
};
type Stats = {
  total_volume_etb: number;
  total_balance_etb?: number;
  total_deposits_etb?: number;
  total_deposits_net_etb?: number;
  total_withdrawals_etb?: number;
  total_withdrawals_net_etb?: number;
  total_transactions: number;
  success_rate: number;
  successful_transactions: number;
  failed_transactions: number;
  active_merchants?: number;
  total_system_fee_etb?: number;
  pending_approvals_count?: number;
  pending_deposits_count?: number;
  pending_withdrawals_count?: number;
};
type Transaction = {
  order_id: string;
  type: string;
  payment_system: string;
  amount: number;
  status: string;
  phone_number?: string;
  receiver_phone_number?: string;
  merchant_id?: string;
  merchant_name?: string;
  customer_name?: string;
  created_at: number;
  custom_transaction_id?: string;
  system_fee?: number;
  net_amount?: number;
  fee_rate?: number;
  telebirr_tx_id?: string;
  telebirr_receipt_url?: string;
  approved_by?: string;
  approved_at?: number;
  rejection_reason?: string;
};
type SettingsData = {
  telebirr_receiver_phone: string;
  cbebirr_receiver_phone: string;
  cbebirr_ussd_code: string;
  deposit_receiver_name?: string;
  system_fee_percent?: number;
  webhook_url: string;
  use_mock_sandbox: boolean;
};
type Section =
  | "overview"
  | "approvals"
  | "transactions"
  | "deposit"
  | "withdraw"
  | "payments"
  | "payouts"
  | "webhooks"
  | "settings"
  | "merchants"
  | "api";

type ApiResult<T> = T & { success?: boolean; message?: string };

const adminNavigation: {
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "approvals", label: "Approvals & Verify", icon: ShieldCheck },
  { id: "transactions", label: "Transactions", icon: Activity },
  { id: "payments", label: "Payment demo", icon: Wallet },
  { id: "payouts", label: "Payouts", icon: ArrowUpRight },
  { id: "merchants", label: "Merchants", icon: Store },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "webhooks", label: "Webhooks", icon: Webhook },
  { id: "api", label: "API reference", icon: FileText },
];

const merchantNavigation: {
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "transactions", label: "My Transactions", icon: Activity },
  { id: "deposit", label: "Deposit Funds", icon: ArrowDownLeft },
  { id: "withdraw", label: "Withdraw Funds", icon: ArrowUpRight },
];

const guestNavigation: {
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "payments", label: "Payment demo", icon: Wallet },
  { id: "api", label: "API reference", icon: FileText },
];

async function request<T>(
  path: string,
  token?: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data.message || "Something went wrong. Please try again.");
  return data as ApiResult<T>;
}

function formatMoney(amount = 0) {
  return `${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ETB`;
}

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp * 1000));
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [section, setSection] = useState<Section>("overview");
  const [showLogin, setShowLogin] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<Record<string, unknown>[]>([]);
  const [sandbox, setSandbox] = useState(true);
  const [notice, setNotice] = useState("");
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const isAdmin = user?.role === "admin";
  const isMerchant = user?.role === "merchant";

  useEffect(() => {
    const savedToken =
      localStorage.getItem("yespay_token") ||
      localStorage.getItem("apay_token");
    if (!savedToken) return;
    request<{ user: User }>("/api/auth/me", savedToken)
      .then(({ user: currentUser }) => {
        setToken(savedToken);
        setUser(currentUser);
        if (currentUser.role === "merchant") {
          setSection("transactions");
        }
      })
      .catch(() => localStorage.removeItem("yespay_token"));
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setStats(null);
      setTransactions([]);
      setWebhookLogs([]);
      return () => {
        active = false;
      };
    }
    const load = async () => {
      try {
        const [statsResponse, transactionsResponse] = await Promise.all([
          request<{ stats: Stats }>("/api/stats", token),
          request<{
            transactions: Transaction[];
            webhook_logs: Record<string, unknown>[];
            is_sandbox: boolean;
          }>("/api/transactions", token),
        ]);
        if (!active) return;
        setStats(statsResponse.stats);
        setTransactions(transactionsResponse.transactions || []);
        setWebhookLogs(transactionsResponse.webhook_logs || []);
        setSandbox(transactionsResponse.is_sandbox);
      } catch {
        if (active) setNotice("Could not refresh account activity.");
      }
    };
    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [token, refreshTrigger]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refreshData = () => setRefreshTrigger((c) => c + 1);

  const signIn = (nextToken: string, nextUser: User) => {
    localStorage.setItem("yespay_token", nextToken);
    localStorage.setItem("yespay_user", JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setShowLogin(false);
    if (nextUser.role === "merchant") {
      setSection("transactions");
    } else {
      setSection("overview");
    }
    setNotice(`Welcome back, ${nextUser.name.split(" ")[0]}.`);
  };

  const signOut = async () => {
    try {
      if (token) await request("/api/auth/logout", token, { method: "POST" });
    } catch {
      /* Session ends */
    }
    localStorage.removeItem("yespay_token");
    localStorage.removeItem("yespay_user");
    setToken(null);
    setUser(null);
    setSection("overview");
    setNotice("You have signed out.");
  };

  const navigate = (next: Section) => {
    if (!user && next !== "overview" && next !== "api" && next !== "payments") {
      setShowLogin(true);
      return;
    }
    if (
      isMerchant &&
      next !== "transactions" &&
      next !== "deposit" &&
      next !== "withdraw"
    ) {
      setSection("transactions");
      return;
    }
    if (next === "approvals" && !isAdmin) {
      setNotice("Admin access required.");
      return;
    }
    setSection(next);
    setMobileNavOpen(false);
  };

  if (showLogin)
    return <LoginPage onBack={() => setShowLogin(false)} onSignIn={signIn} />;

  // Select navigation items strictly by role:
  // - Merchant: only their transactions, deposit, and withdraw. NO OTHER MENUS!
  // - Admin: all management menus including approvals.
  // - Guest: overview, payment demo, api.
  const currentNavItems = user
    ? isAdmin
      ? adminNavigation
      : merchantNavigation
    : guestNavigation;

  const title =
    currentNavItems.find((item) => item.id === section)?.label ||
    (section === "approvals"
      ? "Approvals & Verify"
      : section === "deposit"
        ? "Deposit Funds"
        : section === "withdraw"
          ? "Withdraw Funds"
          : "Overview");

  const pendingApprovalsCount = stats?.pending_approvals_count || 0;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark" title="Yes Pay Ethiopia">Y</div>
          <div>
            <strong>yes pay</strong>
            <span>
              {isAdmin
                ? "ADMIN CONSOLE"
                : isMerchant
                  ? "MERCHANT PORTAL"
                  : "ETHIOPIAN RAILS"}
            </span>
          </div>
          <button
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <nav className="side-navigation" aria-label="Main navigation">
          {currentNavItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`side-link ${section === id ? "side-link-active" : ""}`}
              onClick={() => navigate(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === "transactions" && transactions.length > 0 && (
                <span className="nav-count">{transactions.length}</span>
              )}
              {id === "approvals" && pendingApprovalsCount > 0 && (
                <span
                  className="nav-count"
                  style={{ background: "#ae5e4d", color: "#fff" }}
                >
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-link">
            <LifeBuoy size={17} />
            <span>Payments support</span>
          </div>
          <div className="sidebar-divider" />
          <div className="sidebar-user">
            <div className="avatar avatar-small">
              {user ? initials(user.name) : "YP"}
            </div>
            <div className="sidebar-user-copy">
              <strong>{user?.name || "Guest access"}</strong>
              <span>
                {user?.merchant_name || "Yes Pay Ethiopia"} (
                {user?.role || "Guest"})
              </span>
            </div>
            {user && (
              <button
                className="icon-button sidebar-logout"
                aria-label="Sign out"
                title="Sign out"
                onClick={signOut}
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
          {!user && (
            <div style={{ padding: "10px 4px 2px" }}>
              <button
                className="button button-outline button-small"
                style={{
                  width: "100%",
                  borderColor: "rgba(255,255,255,0.22)",
                  background: "rgba(255,255,255,0.08)",
                  color: "#fff",
                }}
                onClick={() => setShowLogin(true)}
              >
                <LockKeyhole size={13} style={{ marginRight: 6 }} /> Sign in to
                Portal
              </button>
            </div>
          )}
        </div>
      </aside>
      {mobileNavOpen && (
        <button
          className="nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-trigger"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>
                {isAdmin ? "Admin" : isMerchant ? "Merchant" : "Public Gateway"}
              </span>
              <span className="breadcrumb-divider">/</span>
              <strong>{title}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div
              className={`environment-pill ${sandbox ? "environment-sandbox" : "environment-live"}`}
            >
              <span />
              {sandbox ? "Sandbox" : "Live"}
            </div>
            {user ? (
              <button className="top-user" onClick={signOut}>
                <span className="avatar avatar-top">{initials(user.name)}</span>
                <span className="top-user-name">{user.name}</span>
              </button>
            ) : (
              <button
                className="button button-primary button-small"
                onClick={() => setShowLogin(true)}
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        <div className="page-content">
          {section === "overview" && !isMerchant && (
            <Overview
              user={user}
              stats={stats}
              transactions={transactions}
              onNavigate={navigate}
              onSignIn={() => setShowLogin(true)}
            />
          )}


          {section === "approvals" && isAdmin && (
            <ApprovalsPage
              token={token}
              transactions={transactions}
              onNotice={setNotice}
              onRefresh={refreshData}
            />
          )}

          {section === "transactions" && (
            <TransactionsPage
              transactions={transactions}
              token={token}
              user={user}
              isAdmin={isAdmin}
              onRefresh={refreshData}
              onNotice={setNotice}
              onNavigate={navigate}
            />
          )}

          {section === "deposit" && (
            <DepositPage
              token={token}
              user={user}
              onNotice={setNotice}
              onRefresh={refreshData}
              onNavigate={navigate}
            />
          )}

          {section === "withdraw" && (
            <WithdrawPage
              token={token}
              user={user}
              onNotice={setNotice}
              onRefresh={refreshData}
              onNavigate={navigate}
            />
          )}

          {section === "payments" && !isMerchant && (
            <PaymentDemo token={token} userId={user?.id} onNotice={setNotice} onSignIn={() => setShowLogin(true)} />
          )}

          {section === "payouts" && isAdmin && (
            <PayoutPage
              token={token}
              adminId={user?.id}
              onNotice={setNotice}
              onRefresh={refreshData}
            />
          )}

          {section === "settings" && isAdmin && (
            <SettingsPage token={token} onNotice={setNotice} />
          )}

          {section === "webhooks" && isAdmin && (
            <WebhooksPage
              logs={webhookLogs}
              transactions={transactions}
              token={token}
              isAdmin={isAdmin}
              onNotice={setNotice}
            />
          )}

          {section === "merchants" && isAdmin && (
            <>
              <MerchantOnboarding token={token} onNotice={setNotice} />
              <MerchantsPage token={token} onNotice={setNotice} />
            </>
          )}

          {section === "api" && !isMerchant && <ApiReference />}
        </div>
        <footer className="app-footer">
          <span>Yes Pay Ethiopia &nbsp;•&nbsp; 5% Commission</span>
          <span><ShieldCheck size={13} /></span>
        </footer>
      </main>
      {notice && (
        <div className="toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} style={{ color: "#16745a", flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss" style={{ marginLeft: "auto" }}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function LoginPage({
  onBack,
  onSignIn,
}: {
  onBack: () => void;
  onSignIn: (token: string, user: User) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await request<{ token: string; user: User }>(
        "/api/auth/login",
        undefined,
        { method: "POST", body: JSON.stringify({ email, password }) },
      );
      if (!data.token || !data.user)
        throw new Error(data.message || "Unable to sign in.");
      onSignIn(data.token, data.user);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "Unable to sign in.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-screen">
      <section className="login-aside">
        <div className="login-brand">
          <div className="brand-mark brand-mark-light">Y</div>
          <strong>yes pay</strong>
        </div>
        <div className="login-aside-content">
          <span className="eyebrow">
            <span className="live-dot" /> ETHIOPIAN PAYMENT RAILS
          </span>
          <h1>
            Payments,
            <br />
            in clear view.
          </h1>
          <p>
            Manual approvals, automated Telebirr receipt verification, and
            real-time 5% commission handling.
          </p>
          <div className="rail-list">
            <span>
              <i className="rail-dot rail-telebirr" />
              Telebirr
            </span>
            <span>
              <i className="rail-dot rail-cbe" />
              CBE Birr
            </span>
            <span>
              <i className="rail-dot rail-etb" />
              5% System Fee
            </span>
          </div>
        </div>
        <div className="login-aside-foot">
          <ShieldCheck size={16} /> Secure access
        </div>
      </section>
      <section className="login-main">
        <button className="back-link" onClick={onBack}>
          <ArrowDownLeft size={16} /> Back to dashboard
        </button>
        <div className="login-form-wrap">
          <div className="login-heading">
            <div className="login-lock">
              <LockKeyhole size={19} />
            </div>
            <h2>Sign in</h2>
          </div>
          <form className="login-form" onSubmit={submit}>
            <label className="field-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              className="text-input"
              type="email"
              autoComplete="username"
              placeholder="admin@yespay.et or merchant@yespay.et"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <div className="password-label">
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
            </div>
            <input
              id="login-password"
              className="text-input"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button
              className="button button-primary login-submit"
              disabled={busy}
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <div className="login-demo">
            <div className="demo-divider">
              <span>DEMO</span>
            </div>
            <div className="demo-buttons">
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@yespay.et");
                  setPassword("admin123");
                }}
              >
                Admin <span>admin@yespay.et</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("merchant@yespay.et");
                  setPassword("merchant123");
                }}
              >
                Merchant <span>merchant@yespay.et</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  );
}
function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = "green",
}: {
  label: string;
  value: string;
  helper: string;
  icon: typeof Wallet;
  tone?: string;
}) {
  return (
    <div className="metric-card">
      <div className={`metric-icon metric-${tone}`}>
        <Icon size={18} />
      </div>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-helper">{helper}</span>
    </div>
  );
}

function Overview({
  user,
  stats,
  transactions,
  onNavigate,
  onSignIn,
}: {
  user: User | null;
  stats: Stats | null;
  transactions: Transaction[];
  onNavigate: (section: Section) => void;
  onSignIn: () => void;
}) {
  if (!user) {
    return <GuestOverview onNavigate={onNavigate} onSignIn={onSignIn} />;
  }
  return (
    <AdminOverview
      user={user}
      stats={stats}
      transactions={transactions}
      onNavigate={onNavigate}
    />
  );
}

function GuestOverview({
  onNavigate,
  onSignIn,
}: {
  onNavigate: (section: Section) => void;
  onSignIn: () => void;
}) {
  return (
    <>
      {/* 1. Public Hero Section */}
      <div className="guest-hero-card">
        <div className="guest-hero-content">
          <div className="guest-hero-badge">
            <ShieldCheck size={14} /> ETHIOPIAN PAYMENT RAILS
          </div>
          <h1>
            Accept Telebirr & CBE Birr with Automated Receipt Verification
          </h1>
          <p>
            The dedicated payment gateway built for Ethiopian platforms, betting
            sites, digital services, and merchants. Automate player deposits,
            verify Telebirr receipts with 5% platform fees, and disburse instant
            withdrawals.
          </p>
          <div className="guest-hero-actions">
            <button className="guest-hero-primary-btn" onClick={onSignIn}>
              <LockKeyhole size={16} /> Sign In to Portal
            </button>
            <button
              className="guest-hero-outline-btn"
              onClick={() => onNavigate("api")}
            >
              <Code2 size={16} /> Betting API & Swagger{" "}
              <ArrowUpRight size={14} />
            </button>
            <a
              className="guest-hero-outline-btn"
              href="/docs"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} /> Open Swagger UI (/docs)
            </a>
          </div>
        </div>
      </div>

      {/* 2. Live Rails & Interactive Verifier Grid */}
      <div className="guest-showcase-grid">
        <section className="content-panel guest-collection-card">
          <div className="eyebrow">PAYMENTS</div>
          <h2>Real payment activity, verified in your account</h2>
          <p>Sign in to create a payment request and verify receipts.</p>
          <button className="button button-primary" onClick={onSignIn}>Sign in</button>
        </section>

        {/* Right: Payment Rails & Developer Features */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <section
            className="content-panel rails-panel"
            style={{ padding: "16px" }}
          >
            <div className="panel-heading" style={{ padding: "0 0 12px" }}>
              <div>
                <h2>Active Payment Rails</h2>
                <p>Configured Ethiopian rails with 5% commission</p>
              </div>
            </div>

            <div className="guest-rail-card">
              <div className="guest-rail-row">
                <div
                  style={{ display: "flex", alignItems: "center", gap: "10px" }}
                >
                  <span className="rail-logo rail-logo-telebirr">TB</span>
                  <div>
                    <strong style={{ fontSize: "13px", color: "#1b3f30" }}>
                      Telebirr Mobile Money
                    </strong>
                    <div style={{ fontSize: "11px", color: "#7a8c82" }}>
                      Fast P2P & Automated Receipt Checks
                    </div>
                  </div>
                </div>
                <span className="availability">
                  <i />
                  Active
                </span>
              </div>

              <div className="guest-rail-row">
                <div
                  style={{ display: "flex", alignItems: "center", gap: "10px" }}
                >
                  <span className="rail-logo rail-logo-cbe">CBE</span>
                  <div>
                    <strong style={{ fontSize: "13px", color: "#1b3f30" }}>
                      CBE Birr (*847#)
                    </strong>
                    <div style={{ fontSize: "11px", color: "#7a8c82" }}>
                      USSD & Mobile Banking Transfer
                    </div>
                  </div>
                </div>
                <span className="availability">
                  <i />
                  Active
                </span>
              </div>
            </div>

            <div
              style={{
                marginTop: "14px",
                padding: "10px",
                background: "#fdfaf2",
                borderRadius: "6px",
                border: "1px solid #fae7c2",
                fontSize: "12px",
                color: "#684d1a",
              }}
            >
              Deposit account: <strong>Hawltu Yenelame · +251912846672</strong>
            </div>
          </section>

          <section className="content-panel" style={{ padding: "18px" }}>
            <div className="panel-heading" style={{ padding: "0 0 12px" }}>
              <div>
                <div className="eyebrow">INTEGRATIONS</div>
                <h2>Built for Betting Platforms</h2>
                <p>Connect your gaming or betting system in minutes</p>
              </div>
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: "18px",
                fontSize: "13px",
                color: "#4a5d54",
                lineHeight: "1.7",
              }}
            >
              <li>
                <strong>Player Deposits:</strong>{" "}
                <code>POST /api/v1/deposit</code> with instant QR & USSD.
              </li>
              <li>
                <strong>Receipt Verification:</strong>{" "}
                <code>POST /api/v1/verify</code> automatically validates player
                Telebirr receipts.
              </li>
              <li>
                <strong>Player Cashout:</strong>{" "}
                <code>POST /api/v1/withdraw</code> with 5% system fee and admin
                approval.
              </li>
              <li>
                <strong>Interactive Swagger:</strong> Live API testing at{" "}
                <code>/docs</code>.
              </li>
            </ul>
            <div style={{ marginTop: "14px" }}>
              <button
                className="button button-outline button-small"
                style={{ width: "100%" }}
                onClick={() => onNavigate("api")}
              >
                <Code2 size={14} /> Open Betting API Reference & Runner
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function AdminOverview({
  user,
  stats,
  transactions,
  onNavigate,
}: {
  user: User;
  stats: Stats | null;
  transactions: Transaction[];
  onNavigate: (section: Section) => void;
}) {
  const recent = transactions.slice(0, 5);
  const pendingCount = stats?.pending_approvals_count || 0;

  return (
    <>
      <PageHeading
        eyebrow="PLATFORM DASHBOARD"
        title={`Good day, ${user.name.split(" ")[0]}`}
        description="Platform overview with 5% revenue metrics and manual approval queues."
        action={
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              className="button button-primary"
              onClick={() => onNavigate("approvals")}
            >
              <ShieldCheck size={16} /> Review Approvals{" "}
              {pendingCount > 0 && `(${pendingCount})`}
            </button>
          </div>
        }
      />

      <div className="section-caption">
        <span>PERFORMANCE</span>
        <span className="updated-label">
          <span className="live-dot" />
          Live
        </span>
      </div>
      <div className="metrics-grid">
        <MetricCard
          label="Processed volume"
          value={formatMoney(stats?.total_volume_etb)}
          helper="Gross volume across all rails"
          icon={Banknote}
        />
        <MetricCard
          label="System revenue (5%)"
          value={formatMoney(stats?.total_system_fee_etb)}
          helper="Platform fees on deposits & payouts"
          icon={Banknote}
          tone="gold"
        />
        <MetricCard
          label="Pending approvals"
          value={String(pendingCount)}
          helper={
            pendingCount > 0
              ? "Requires admin action"
              : "All transactions reviewed"
          }
          icon={AlertCircle}
          tone={pendingCount > 0 ? "coral" : "green"}
        />
        <MetricCard
          label="Active merchants"
          value={String(stats?.active_merchants || 0)}
          helper="Onboarded business stores"
          icon={Store}
          tone="blue"
        />
      </div>

      <div className="overview-grid">
        <section className="content-panel activity-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent transactions</h2>
              <p>Activity across deposits, withdrawals, and client payments</p>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate("transactions")}
            >
              View all <ArrowUpRight size={14} />
            </button>
          </div>
          <TransactionTable transactions={recent} compact />
          {recent.length === 0 && (
            <EmptyState
              icon={FileText}
              title="No transactions yet"
              description="Transactions will appear here once processed."
            />
          )}
        </section>
        <section className="content-panel rails-panel">
          <div className="panel-heading">
            <div>
              <h2>Deposit & Payout Rails</h2>
              <p>5% Platform commission applied</p>
            </div>
            <button className="icon-button" aria-label="More options">
              <MoreHorizontal size={19} />
            </button>
          </div>
          <RailRow
            code="TB"
            name="Telebirr"
            detail="Fast P2P & Receipt Verification"
            tone="telebirr"
          />
          <RailRow
            code="CBE"
            name="CBE Birr"
            detail="Bank & USSD P2P (*847#)"
            tone="cbe"
          />
          <div className="rail-status-note">
            <span className="live-dot" />
            Manual approvals & automated verification active
          </div>
          <div className="rail-panel-footer">
            <span>
              Deposit account: <strong>Hawltu Yenelame · +251912846672</strong>
            </span>
            <button
              className="text-button"
              onClick={() => onNavigate("settings")}
            >
              Settings <ArrowUpRight size={14} />
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

function RailRow({
  code,
  name,
  detail,
  tone,
}: {
  code: string;
  name: string;
  detail: string;
  tone: string;
}) {
  return (
    <div className="rail-row">
      <span className={`rail-logo rail-logo-${tone}`}>{code}</span>
      <span className="rail-copy">
        <strong>{name}</strong>
        <small>{detail}</small>
      </span>
      <span className="availability">
        <i />
        Active
      </span>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={20} />
      </div>
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

// =========================================================================
// ADMIN APPROVALS & TELEBIRR VERIFICATION PAGE
// =========================================================================

function ApprovalsPage({
  token,
  transactions,
  onNotice,
  onRefresh,
}: {
  token: string | null;
  transactions: Transaction[];
  onNotice: (msg: string) => void;
  onRefresh: () => void;
}) {
  const [tab, setTab] = useState<"pending" | "verify">("pending");
  const [filterType, setFilterType] = useState<
    "all" | "deposit" | "withdrawal"
  >("all");
  const [busyId, setBusyId] = useState("");
  const [rejectingOrder, setRejectingOrder] = useState<Transaction | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");

  // Telebirr Verification state
  const [txInput, setTxInput] = useState("");
  const [messageInput, setMessageInput] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [verifyError, setVerifyError] = useState("");

  const pending = transactions.filter(
    (t) => t.status.toLowerCase() === "pending",
  );
  const pendingDeposits = pending.filter((t) => t.type === "deposit");
  const pendingWithdrawals = pending.filter((t) => t.type === "withdrawal");

  const displayedPending = pending.filter(
    (t) => filterType === "all" || t.type === filterType,
  );

  const approve = async (orderId: string) => {
    setBusyId(orderId);
    try {
      await request(
        `/api/admin/transactions/${orderId}/approve`,
        token || undefined,
        { method: "POST" },
      );
      onNotice(`Transaction ${orderId} approved successfully.`);
      onRefresh();
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : "Could not approve transaction.",
      );
    } finally {
      setBusyId("");
    }
  };

  const confirmReject = async () => {
    if (!rejectingOrder) return;
    setBusyId(rejectingOrder.order_id);
    try {
      await request(
        `/api/admin/transactions/${rejectingOrder.order_id}/reject`,
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            reason: rejectReason || "Rejected by administrator",
          }),
        },
      );
      onNotice(`Transaction ${rejectingOrder.order_id} rejected.`);
      setRejectingOrder(null);
      setRejectReason("");
      onRefresh();
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : "Could not reject transaction.",
      );
    } finally {
      setBusyId("");
    }
  };

  const verifyTelebirr = async (e: FormEvent) => {
    e.preventDefault();
    setVerifyBusy(true);
    setVerifyError("");
    setVerifyResult(null);
    try {
      const data = await request<Record<string, unknown>>(
        "/api/deposit/verify-telebirr",
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            transaction_id_or_url: txInput,
            message_text: messageInput,
          }),
        },
      );
      setVerifyResult(data);
      onNotice(
        `Telebirr deposit verified for customer: ${data.customer_name}! 5% fee calculated.`,
      );
      onRefresh();
    } catch (err) {
      setVerifyError(
        err instanceof Error ? err.message : "Verification failed.",
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Approvals & Verification"
        description="Review pending deposits & withdrawals manually, or verify customer Telebirr transaction receipts."
      />

      <div className="approvals-queue-tabs">
        <button
          className={`tab-pill ${tab === "pending" ? "tab-pill-active" : ""}`}
          onClick={() => setTab("pending")}
        >
          <Activity size={15} style={{ marginRight: 6 }} />
          Pending Approvals Queue
          <span className="badge">{pending.length}</span>
        </button>
        <button
          className={`tab-pill ${tab === "verify" ? "tab-pill-active" : ""}`}
          onClick={() => setTab("verify")}
        >
          <ShieldCheck size={15} style={{ marginRight: 6 }} />
          Verify Telebirr Receipt / SMS
        </button>
      </div>

      {tab === "pending" && (
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Manual Approvals Queue</h2>
              <p>
                Admins can review and approve or reject deposits and
                withdrawals.
              </p>
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                className={`button button-small ${filterType === "all" ? "button-primary" : "button-outline"}`}
                onClick={() => setFilterType("all")}
              >
                All ({pending.length})
              </button>
              <button
                className={`button button-small ${filterType === "deposit" ? "button-primary" : "button-outline"}`}
                onClick={() => setFilterType("deposit")}
              >
                Deposits ({pendingDeposits.length})
              </button>
              <button
                className={`button button-small ${filterType === "withdrawal" ? "button-primary" : "button-outline"}`}
                onClick={() => setFilterType("withdrawal")}
              >
                Withdrawals ({pendingWithdrawals.length})
              </button>
            </div>
          </div>

          {displayedPending.length === 0 ? (
            <EmptyState
              icon={Check}
              title="No pending transactions"
              description="All deposits and withdrawals have been reviewed."
            />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type / Order</th>
                    <th>Merchant / Client</th>
                    <th>Payment Rail</th>
                    <th>Gross Amount</th>
                    <th>5% System Fee</th>
                    <th>Net Amount</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedPending.map((item) => (
                    <tr key={item.order_id}>
                      <td>
                        <div className="transaction-reference">
                          <span
                            className={`transaction-type ${item.type === "withdrawal" ? "type-out" : ""}`}
                          >
                            {item.type === "withdrawal" ? (
                              <ArrowUpRight size={14} />
                            ) : (
                              <ArrowDownLeft size={14} />
                            )}
                          </span>
                          <span>
                            <strong>{item.order_id}</strong>
                            <small>{item.type.toUpperCase()}</small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong>
                          {item.merchant_name || "Direct / Merchant"}
                        </strong>
                        <div style={{ color: "#78847f", fontSize: "11px" }}>
                          {item.customer_name
                            ? `Customer: ${item.customer_name}`
                            : item.phone_number || "—"}
                        </div>
                      </td>
                      <td>
                        <span className="method-name">
                          {item.payment_system.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <span className="gross-text">
                          {formatMoney(item.amount)}
                        </span>
                      </td>
                      <td>
                        <span className="fee-badge">
                          5% (
                          {formatMoney(item.system_fee || item.amount * 0.05)})
                        </span>
                      </td>
                      <td>
                        <span className="net-badge">
                          {formatMoney(item.net_amount || item.amount * 0.95)}
                        </span>
                      </td>
                      <td className="date-cell">
                        {formatDate(item.created_at)}
                      </td>
                      <td>
                        <div className="action-buttons">
                          <button
                            className="button-approve"
                            disabled={busyId === item.order_id}
                            onClick={() => approve(item.order_id)}
                            title="Approve transaction"
                          >
                            <Check size={14} /> Approve
                          </button>
                          <button
                            className="button-reject"
                            disabled={busyId === item.order_id}
                            onClick={() => setRejectingOrder(item)}
                            title="Reject transaction"
                          >
                            <X size={14} /> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "verify" && (
        <section className="content-panel telebirr-verify-panel">
          <div className="telebirr-config-banner">
            <div>
              <strong>Expected Deposit Configuration:</strong>
              <div style={{ marginTop: "4px" }}>
              Matches receiver <strong>Hawltu Yenelame</strong> and phone{" "}
                <strong>+251912846672</strong> with{" "}
                <strong>5% system commission</strong>.
              </div>
            </div>
            <div className="telebirr-config-items">
              <span className="fee-badge">5% System Fee</span>
              <span className="net-badge">Automated Matching</span>
            </div>
          </div>

          <form onSubmit={verifyTelebirr}>
            <div className="form-group" style={{ marginBottom: "14px" }}>
              <label className="field-label" htmlFor="tx-url">
                Telebirr Transaction ID or Receipt URL
              </label>
              <input
                id="tx-url"
                className="text-input"
                type="text"
                placeholder="Paste the receipt link or transaction reference"
                value={txInput}
                onChange={(e) => setTxInput(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: "16px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <label className="field-label" htmlFor="tx-message">
                  Telebirr Confirmation SMS Text (optional / auto-parsing)
                </label>
              </div>
              <textarea
                id="tx-message"
                className="text-input"
                rows={4}
                placeholder="Paste the payment confirmation SMS"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                style={{ resize: "vertical" }}
              />
            </div>

            {verifyError && (
              <div
                className="form-error"
                role="alert"
                style={{ marginBottom: "14px" }}
              >
                {verifyError}
              </div>
            )}

            <button className="button button-primary" disabled={verifyBusy}>
              <ShieldCheck size={16} />
              {verifyBusy ? "Verifying Receipt…" : "Verify & Approve Deposit"}
            </button>
          </form>

          {verifyResult && (
            <div className="verified-summary">
              <div className="verified-summary-heading">
                <span className="status-badge status-success">
                  <Check size={14} /> Verification Passed
                </span>
                <span
                  style={{
                    fontSize: "13px",
                    color: "#16745a",
                    fontWeight: 600,
                  }}
                >
                  Order: {String(verifyResult.order_id || "")}
                </span>
              </div>

              <div className="verified-summary-grid">
                <div className="verified-item">
                  <span>Customer (Sender)</span>
                  <strong>
                    {String(verifyResult.customer_name || "—")}
                  </strong>
                </div>
                <div className="verified-item">
                  <span>Gross Amount</span>
                  <strong>
                    {formatMoney(Number(verifyResult.amount || 0))}
                  </strong>
                </div>
                <div className="verified-item">
                  <span>5% System Fee</span>
                  <strong style={{ color: "#9a6b22" }}>
                    {formatMoney(Number(verifyResult.system_fee || 0))} (5%)
                  </strong>
                </div>
                <div className="verified-item">
                  <span>Net Credited Amount</span>
                  <strong style={{ color: "#16745a" }}>
                    {formatMoney(Number(verifyResult.net_amount || 0))}
                  </strong>
                </div>
                <div className="verified-item">
                  <span>Receiver Account</span>
                  <strong>
                    {String(verifyResult.receiver_name || "A-Pay receiver")} (
                    {String(verifyResult.receiver_phone || "+251912846672")})
                  </strong>
                </div>
                <div className="verified-item">
                  <span>Telebirr Transaction #</span>
                  <strong>
                    {String(verifyResult.telebirr_tx_id || "—")}
                  </strong>
                </div>
              </div>

              {Array.isArray(verifyResult.details) && (
                <div className="verification-checks-grid">
                  {(
                    verifyResult.details as {
                      label: string;
                      expected: string;
                      actual: string;
                      passed: boolean;
                    }[]
                  ).map((c, i) => (
                    <div
                      key={i}
                      className={`check-item ${c.passed ? "check-item-passed" : "check-item-failed"}`}
                    >
                      <span>
                        <strong>{c.label}:</strong> {String(c.actual)}
                      </span>
                      <span
                        className={`check-item-badge ${c.passed ? "check-passed" : "check-failed"}`}
                      >
                        {c.passed ? <Check size={14} /> : <X size={14} />}{" "}
                        {c.passed ? "Verified" : "Mismatch"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Reject Reason Modal */}
      {rejectingOrder && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-heading">
              <h3>Reject Transaction {rejectingOrder.order_id}</h3>
              <button
                className="icon-button"
                onClick={() => setRejectingOrder(null)}
              >
                <X size={18} />
              </button>
            </div>
            <p
              style={{ color: "#78847f", fontSize: "13px", margin: "0 0 14px" }}
            >
              Provide a reason for rejecting this {rejectingOrder.type} of{" "}
              {formatMoney(rejectingOrder.amount)}.
            </p>
            <input
              className="text-input"
              type="text"
              placeholder="e.g. Invalid transfer proof, Mismatched name, Insufficient balance"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              autoFocus
            />
            <div className="modal-actions">
              <button
                className="button button-outline"
                onClick={() => setRejectingOrder(null)}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                style={{ background: "#ae5e4d" }}
                onClick={confirmReject}
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// =========================================================================
// DEPOSIT FUNDS PAGE (FOR MERCHANT AND ADMIN)
// =========================================================================

function DepositPage({
  token,
  user,
  onNotice,
  onRefresh,
  onNavigate,
}: {
  token: string | null;
  user: User | null;
  onNotice: (msg: string) => void;
  onRefresh: () => void;
  onNavigate: (s: Section) => void;
}) {
  const [method, setMethod] = useState<"verify" | "direct">("verify");
  const [txUrl, setTxUrl] = useState("");
  const [smsText, setSmsText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Record<string, unknown> | null>(null);

  // Direct deposit state
  const [directAmount, setDirectAmount] = useState("75");
  const [directPhone, setDirectPhone] = useState("");
  const [directSystem, setDirectSystem] = useState("telebirr_fast_p2p");
  const [directResult, setDirectResult] = useState<Record<
    string,
    unknown
  > | null>(null);

  const submitVerify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await request<Record<string, unknown>>(
        "/api/deposit/verify-telebirr",
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            transaction_id_or_url: txUrl,
            message_text: smsText,
          }),
        },
      );
      setResult(data);
      onNotice(
        `Deposit of ${formatMoney(Number(data.amount || 0))} confirmed! 5% system fee applied.`,
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitDirect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDirectResult(null);
    try {
      const data = await request<Record<string, unknown>>(
        "/api/deposit/direct",
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            amount: Number(directAmount),
            payment_system: directSystem,
            phone_number: directPhone,
            custom_user_id: user?.id,
          }),
        },
      );
      setDirectResult(data);
      onNotice("Deposit instructions generated.");
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create deposit.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="DEPOSITS & COLLECTIONS"
        title="Deposit Funds"
        description="Add funds to your account via Telebirr receipt verification or direct Ethiopian payment transfer. A 5% system fee applies."
      />

      <div className="approvals-queue-tabs">
        <button
          className={`tab-pill ${method === "verify" ? "tab-pill-active" : ""}`}
          onClick={() => setMethod("verify")}
        >
          <ShieldCheck size={15} style={{ marginRight: 6 }} />
          Verify Telebirr Receipt / SMS
        </button>
        <button
          className={`tab-pill ${method === "direct" ? "tab-pill-active" : ""}`}
          onClick={() => setMethod("direct")}
        >
          <Wallet size={15} style={{ marginRight: 6 }} />
          Direct QR & USSD Transfer
        </button>
      </div>

      {method === "verify" && (
        <div className="payment-layout">
          <section className="content-panel payment-form-panel">
            <div className="panel-heading">
              <div>
                <h2>Verify Telebirr Receipt</h2>
                <p>
                  Enter the transaction ID, receipt link, or SMS confirmation.
                </p>
              </div>
            </div>

            <form className="payment-form" onSubmit={submitVerify}>
              <div
                className="telebirr-config-banner"
                style={{ margin: "0 0 16px" }}
              >
                <div>
                  Confirm your transfer to A-Pay's configured receiver at{" "}
                  <strong>Hawltu Yenelame · +251912846672</strong>.
                </div>
              </div>

              <label className="field-label" htmlFor="dep-tx">
                Telebirr Transaction ID or Receipt URL
              </label>
              <input
                id="dep-tx"
                className="text-input"
                type="text"
                placeholder="Paste a real receipt URL or transaction ID"
                value={txUrl}
                onChange={(e) => setTxUrl(e.target.value)}
                required
              />

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: "14px",
                }}
              >
                <label className="field-label" htmlFor="dep-sms">
                  Paste Telebirr SMS Message (Optional)
                </label>
              </div>
              <textarea
                id="dep-sms"
                className="text-input"
                rows={3}
                placeholder="Paste the payment confirmation SMS"
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
              />

              {error && (
                <div
                  className="form-error"
                  role="alert"
                  style={{ marginTop: "12px" }}
                >
                  {error}
                </div>
              )}

              <button
                className="button button-primary payment-submit"
                disabled={busy}
                style={{ marginTop: "16px" }}
              >
                {busy ? "Verifying Receipt…" : "Verify & Credit Deposit"}{" "}
                <ArrowUpRight size={16} />
              </button>
            </form>
          </section>

          <aside className="content-panel payment-preview">
            <div className="preview-topline">
              <span>DEPOSIT CONFIRMATION</span>
              <span
                className={`preview-status ${result ? "status-success" : ""}`}
              >
                <span className="live-dot" />
                {result ? "Confirmed" : "Ready"}
              </span>
            </div>

            {!result ? (
              <div className="preview-empty">
                <div className="preview-illustration">
                  <Wallet size={25} />
                </div>
                <h3>Telebirr Receipt Details</h3>
                <p>
                  Deposit confirmation, customer information, and net credit
                  will be displayed once verified.
                </p>
                <div className="preview-detail">
                  <span>System Commission</span>
                  <strong>5% (Retained by platform)</strong>
                </div>
                <div className="preview-detail">
                  <span>Deposit Receiver</span>
                  <strong>Hawltu Yenelame · +251912846672</strong>
                </div>
              </div>
            ) : (
              <div className="payment-result">
                <div className="result-check status-success">
                  <Check size={22} />
                </div>
                <h3>Deposit Confirmed</h3>
                <p>
                  Verified from Telebirr receipt. Credited to your merchant
                  ledger.
                </p>
                <div className="result-amount">
                  {formatMoney(Number(result.amount || 0))}
                </div>

                <div className="fee-calc-box">
                  <div className="fee-calc-row">
                    <span>Gross Deposit:</span>
                    <strong>{formatMoney(Number(result.amount || 0))}</strong>
                  </div>
                  <div className="fee-calc-row">
                    <span>Platform Fee (5%):</span>
                    <strong style={{ color: "#9a6b22" }}>
                      - {formatMoney(Number(result.system_fee || 0))}
                    </strong>
                  </div>
                  <div className="fee-calc-divider" />
                  <div className="fee-calc-row fee-calc-total">
                    <span>Net Credited:</span>
                    <span>
                      {formatMoney(Number(result.net_amount || 0))}
                    </span>
                  </div>
                </div>

                <div className="result-info">
                  <span>Customer (Sender)</span>
                  <strong>{String(result.customer_name || "—")}</strong>
                </div>
                <div className="result-info">
                  <span>Transaction ID</span>
                  <strong>
                    {String(result.telebirr_tx_id || "—")}
                  </strong>
                </div>
                <div style={{ marginTop: "14px" }}>
                  <button
                    className="button button-outline button-small"
                    onClick={() => onNavigate("transactions")}
                  >
                    View in My Transactions <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {method === "direct" && (
        <div className="payment-layout">
          <section className="content-panel payment-form-panel">
            <div className="panel-heading">
              <div>
                <h2>Direct Deposit Transfer</h2>
                <p>Generate payment instructions for Telebirr or CBE Birr.</p>
              </div>
            </div>

            <form className="payment-form" onSubmit={submitDirect}>
              <fieldset className="method-fieldset">
                <legend>Payment method</legend>
                <div className="method-grid">
                  <button
                    type="button"
                    className={`method-option ${directSystem === "telebirr_fast_p2p" ? "method-selected" : ""}`}
                    onClick={() => setDirectSystem("telebirr_fast_p2p")}
                  >
                    <span className="rail-logo rail-logo-telebirr">TB</span>
                    <span>
                      <strong>Telebirr</strong>
                    </span>
                    <span className="radio-mark" />
                  </button>
                  <button
                    type="button"
                    className={`method-option ${directSystem === "cbebirr_p2p" ? "method-selected" : ""}`}
                    onClick={() => setDirectSystem("cbebirr_p2p")}
                  >
                    <span className="rail-logo rail-logo-cbe">CBE</span>
                    <span>
                      <strong>CBE Birr</strong>
                    </span>
                    <span className="radio-mark" />
                  </button>
                </div>
              </fieldset>

              <label className="field-label" htmlFor="direct-amt">
                Amount (ETB)
              </label>
              <div className="amount-input-wrap">
                <input
                  id="direct-amt"
                  className="text-input amount-input"
                  type="number"
                  min="10"
                  step="1"
                  value={directAmount}
                  onChange={(e) => setDirectAmount(e.target.value)}
                  required
                />
                <span>ETB</span>
              </div>

              <div className="fee-calc-box">
                <div className="fee-calc-row">
                  <span>Gross Amount:</span>
                  <strong>{formatMoney(Number(directAmount) || 0)}</strong>
                </div>
                <div className="fee-calc-row">
                  <span>System Fee (5%):</span>
                  <strong style={{ color: "#9a6b22" }}>
                    {formatMoney((Number(directAmount) || 0) * 0.05)}
                  </strong>
                </div>
                <div className="fee-calc-divider" />
                <div className="fee-calc-row fee-calc-total">
                  <span>Net Credited:</span>
                  <span>{formatMoney((Number(directAmount) || 0) * 0.95)}</span>
                </div>
              </div>

              <label className="field-label" htmlFor="direct-phone">
                Payer Mobile Number
              </label>
              <div className="phone-input-wrap">
                <span>+251</span>
                <input
                  id="direct-phone"
                  className="text-input"
                  type="tel"
                  placeholder="9XX XXX XXXX"
                  value={directPhone}
                  onChange={(e) => setDirectPhone(e.target.value)}
                  required
                />
              </div>

              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}

              <button
                className="button button-primary payment-submit"
                disabled={busy}
              >
                {busy
                  ? "Generating Details…"
                  : `Generate ${Number(directAmount || 0).toLocaleString()} ETB Request`}
                <ArrowUpRight size={16} />
              </button>
            </form>
          </section>

          <aside className="content-panel payment-preview">
            <div className="preview-topline">
              <span>PAYMENT DETAILS</span>
              <span
                className={`preview-status ${directResult ? "status-pending" : ""}`}
              >
                <span className="live-dot" />
                {directResult ? "Pending" : "Ready"}
              </span>
            </div>

            {!directResult ? (
              <div className="preview-empty">
                <div className="preview-illustration">
                  <Wallet size={25} />
                </div>
                <h3>Payment Summary</h3>
                <p>Transfer instructions and QR code will be generated here.</p>
              </div>
            ) : (
              <PaymentResult
                result={directResult}
                amount={Number(directAmount)}
              />
            )}
          </aside>
        </div>
      )}
    </>
  );
}

// =========================================================================
// WITHDRAW FUNDS PAGE (FOR MERCHANT AND ADMIN)
// =========================================================================

function WithdrawPage({
  token,
  user,
  onNotice,
  onRefresh,
  onNavigate,
}: {
  token: string | null;
  user: User | null;
  onNotice: (msg: string) => void;
  onRefresh: () => void;
  onNavigate: (s: Section) => void;
}) {
  const [amount, setAmount] = useState("500");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState("telebirr_fast_p2p");
  const [accountName, setAccountName] = useState(user?.name || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submittedTx, setSubmittedTx] = useState<Record<
    string,
    unknown
  > | null>(null);

  const numAmount = Number(amount) || 0;
  const systemFee = Math.round(numAmount * 0.05 * 100) / 100;
  const netPayout = Math.round((numAmount - systemFee) * 100) / 100;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSubmittedTx(null);
    try {
      const data = await request<Record<string, unknown>>(
        "/api/withdraw",
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            amount: numAmount,
            payment_system: method,
            phone_number: phone,
            account_name: accountName,
          }),
        },
      );
      setSubmittedTx(data);
      onNotice(
        "Withdrawal request submitted! Placed in pending queue for admin approval.",
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit withdrawal.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="DISBURSEMENTS"
        title="Withdraw Funds"
        description="Request a payout to your Telebirr or CBE Birr wallet. Withdrawals are subject to 5% system fee and are approved manually by administrators."
      />

      <div className="payment-layout">
        <section className="content-panel payment-form-panel">
          <div className="panel-heading">
            <div>
              <h2>New Withdrawal Request</h2>
              <p>
                Funds will be transferred to your designated Ethiopian wallet
                once approved.
              </p>
            </div>
          </div>

          <form className="payment-form" onSubmit={submit}>
            <label className="field-label" htmlFor="with-method">
              Payment rail
            </label>
            <select
              id="with-method"
              className="select-input full-select"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="telebirr_fast_p2p">Telebirr Mobile Money</option>
              <option value="cbebirr_p2p">CBE Birr Wallet</option>
            </select>

            <label className="field-label payout-label" htmlFor="with-amt">
              Amount to withdraw
            </label>
            <div className="amount-input-wrap">
              <input
                id="with-amt"
                className="text-input amount-input"
                type="number"
                min="10"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <span>ETB</span>
            </div>

            <div className="fee-calc-box">
              <div className="fee-calc-row">
                <span>Requested Amount:</span>
                <strong>{formatMoney(numAmount)}</strong>
              </div>
              <div className="fee-calc-row">
                <span>System Fee (5%):</span>
                <strong style={{ color: "#9a6b22" }}>
                  - {formatMoney(systemFee)}
                </strong>
              </div>
              <div className="fee-calc-divider" />
              <div className="fee-calc-row fee-calc-total">
                <span>Net Payout to Wallet:</span>
                <span>{formatMoney(netPayout)}</span>
              </div>
            </div>

            <label className="field-label payout-label" htmlFor="with-phone">
              Recipient mobile number
            </label>
            <div className="phone-input-wrap">
              <span>+251</span>
              <input
                id="with-phone"
                className="text-input"
                type="tel"
                placeholder="9XX XXX XXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>

            <label className="field-label payout-label" htmlFor="with-name">
              Beneficiary Name
            </label>
            <input
              id="with-name"
              className="text-input"
              type="text"
              placeholder="e.g. Tigist Assefa"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              required
            />

            {error && (
              <div
                className="form-error"
                role="alert"
                style={{ marginTop: "12px" }}
              >
                {error}
              </div>
            )}

            <button
              className="button button-primary payment-submit"
              disabled={busy}
              style={{ marginTop: "16px" }}
            >
              {busy
                ? "Submitting Request…"
                : `Submit ${formatMoney(numAmount)} Withdrawal`}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </section>

        <aside className="content-panel payout-note">
          <div className="preview-illustration">
            <ArrowUpRight size={23} />
          </div>
          <h3>Withdrawal Policy</h3>
          <ul>
            <li>
              System fee of <strong>5%</strong> is automatically deducted from
              withdrawals.
            </li>
            <li>
              All withdrawals are reviewed and approved manually by the system
              administrator.
            </li>
            <li>
              Track status in your <strong>Transactions Ledger</strong> as it
              changes from Pending to Success.
            </li>
          </ul>

          {submittedTx && (
            <div className="payout-created" style={{ marginTop: "20px" }}>
              <Check size={16} />
              <div>
                <strong>Withdrawal Request Submitted!</strong>
                <small>Reference: {String(submittedTx.order_id || "")}</small>
                <div style={{ marginTop: "8px" }}>
                  <button
                    className="button button-outline button-small"
                    onClick={() => onNavigate("transactions")}
                  >
                    View Transactions <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

// =========================================================================
// TRANSACTIONS PAGE WITH 5% SYSTEM FEE & ROLE SCOPING
// =========================================================================

function TransactionsPage({
  transactions,
  token,
  user,
  isAdmin,
  onRefresh,
  onNotice,
  onNavigate,
}: {
  transactions: Transaction[];
  token: string | null;
  user: User | null;
  isAdmin: boolean;
  onRefresh: () => void;
  onNotice: (msg: string) => void;
  onNavigate: (s: Section) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [typeFilter, setTypeFilter] = useState("All types");
  const [busyId, setBusyId] = useState("");

  const isMerchant = user?.role === "merchant";

  const approve = async (orderId: string) => {
    setBusyId(orderId);
    try {
      await request(
        `/api/admin/transactions/${orderId}/approve`,
        token || undefined,
        { method: "POST" },
      );
      onNotice(`Order ${orderId} approved successfully.`);
      onRefresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusyId("");
    }
  };

  const reject = async (orderId: string) => {
    const reason = window.prompt(
      "Enter reason for rejecting this transaction:",
      "Rejected by administrator",
    );
    if (reason === null) return;
    setBusyId(orderId);
    try {
      await request(
        `/api/admin/transactions/${orderId}/reject`,
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            reason: reason || "Rejected by administrator",
          }),
        },
      );
      onNotice(`Order ${orderId} rejected.`);
      onRefresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "Rejection failed.");
    } finally {
      setBusyId("");
    }
  };

  const filtered = transactions.filter((transaction) => {
    const text =
      `${transaction.order_id} ${transaction.customer_name || ""} ${transaction.phone_number || ""} ${transaction.telebirr_tx_id || ""} ${transaction.payment_system}`.toLowerCase();
    const matchesQuery = text.includes(query.toLowerCase());
    const matchesStatus =
      status === "All statuses" ||
      transaction.status.toLowerCase() === status.toLowerCase();
    const matchesType =
      typeFilter === "All types" ||
      transaction.type.toLowerCase() === typeFilter.toLowerCase();
    return matchesQuery && matchesStatus && matchesType;
  });

  return (
    <>
      <PageHeading
        eyebrow={isMerchant ? "MERCHANT ACCOUNT" : "ACCOUNT ACTIVITY"}
        title={isMerchant ? "My Transactions" : "All Transactions"}
        description={
          isMerchant
            ? "Viewing your store deposits, withdrawals, and customer client transactions only."
            : "Review payment status, 5% fee deductions, customer names, and manual approvals across all merchants."
        }
        action={
          <div style={{ display: "flex", gap: "8px" }}>
            {isMerchant && (
              <>
                <button
                  className="button button-primary button-small"
                  onClick={() => onNavigate("deposit")}
                >
                  <ArrowDownLeft size={14} /> Deposit
                </button>
                <button
                  className="button button-outline button-small"
                  onClick={() => onNavigate("withdraw")}
                >
                  <ArrowUpRight size={14} /> Withdraw
                </button>
              </>
            )}
            <a
              className="button button-outline button-small"
              href="/api/transactions/export/csv"
              onClick={(event) => {
                event.preventDefault();
                if (token) {
                  fetch("/api/transactions/export/csv", {
                    headers: { Authorization: `Bearer ${token}` },
                  })
                    .then((response) => response.blob())
                    .then((blob) => {
                      const url = URL.createObjectURL(blob);
                      const anchor = document.createElement("a");
                      anchor.href = url;
                      anchor.download = "yes-pay-transactions.csv";
                      anchor.click();
                      URL.revokeObjectURL(url);
                    });
                }
              }}
            >
              <Download size={14} /> Export CSV
            </a>
          </div>
        }
      />

      {isMerchant && (
        <div
          className="guest-notice"
          style={{
            marginBottom: "18px",
            background: "#f5faf7",
            borderColor: "#b5d9bb",
          }}
        >
          <div className="guest-notice-icon">
            <Store size={18} />
          </div>
          <div>
            <strong>
              Store Scoped View ({user?.merchant_name || "My Store"})
            </strong>
            <span>
              Showing only deposits and withdraws you made and your client
              transactions. Other menus are hidden.
            </span>
          </div>
        </div>
      )}

      <section className="content-panel transactions-panel">
        <div className="table-toolbar">
          <div className="table-count">
            <strong>{filtered.length}</strong> transactions
          </div>
          <div className="table-filters">
            <label className="search-field">
              <Search size={16} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search orders, customer, phone, tx ID"
              />
            </label>
            <select
              className="select-input"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option>All types</option>
              <option value="deposit">Deposits</option>
              <option value="withdrawal">Withdrawals</option>
              <option value="hosted">Hosted checkout</option>
            </select>
            <select
              className="select-input"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option>All statuses</option>
              <option>Success</option>
              <option>Pending</option>
              <option>Failed</option>
              <option>Rejected</option>
            </select>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>Sender / Client</th>
                <th>Method</th>
                <th>Date</th>
                <th>Gross Amount</th>
                <th>5% System Fee</th>
                <th>Net Amount</th>
                <th>Status</th>
                {isAdmin && <th>Admin Action</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.order_id}>
                  <td>
                    <div className="transaction-reference">
                      <span
                        className={`transaction-type ${item.type === "withdrawal" ? "type-out" : ""}`}
                      >
                        {item.type === "withdrawal" ? (
                          <ArrowUpRight size={14} />
                        ) : (
                          <ArrowDownLeft size={14} />
                        )}
                      </span>
                      <span>
                        <strong>{item.order_id}</strong>
                        <small>
                          {item.telebirr_tx_id
                            ? `TB: ${item.telebirr_tx_id}`
                            : item.type.toUpperCase()}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td>
                    <strong>
                      {item.customer_name ||
                        item.merchant_name ||
                        "Client payment"}
                    </strong>
                    <div style={{ color: "#78847f", fontSize: "11px" }}>
                      {item.phone_number ||
                        item.receiver_phone_number ||
                        "Direct"}
                    </div>
                  </td>
                  <td>
                    <span className="method-name">
                      {item.payment_system.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td className="date-cell">{formatDate(item.created_at)}</td>
                  <td>
                    <span className="gross-text">
                      {formatMoney(item.amount)}
                    </span>
                  </td>
                  <td>
                    <span className="fee-badge">
                      {formatMoney(item.system_fee || item.amount * 0.05)}
                    </span>
                  </td>
                  <td>
                    <span className="net-badge">
                      {formatMoney(item.net_amount || item.amount * 0.95)}
                    </span>
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                    {item.rejection_reason && (
                      <div
                        style={{
                          color: "#ae5e4d",
                          fontSize: "11px",
                          marginTop: "3px",
                        }}
                      >
                        {item.rejection_reason}
                      </div>
                    )}
                  </td>
                  {isAdmin && (
                    <td>
                      {item.status.toLowerCase() === "pending" ? (
                        <div className="action-buttons">
                          <button
                            className="button-approve"
                            disabled={busyId === item.order_id}
                            onClick={() => approve(item.order_id)}
                          >
                            <Check size={13} /> Approve
                          </button>
                          <button
                            className="button-reject"
                            disabled={busyId === item.order_id}
                            onClick={() => reject(item.order_id)}
                          >
                            <X size={13} /> Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: "#88958e", fontSize: "12px" }}>
                          {item.approved_by
                            ? `By ${item.approved_by}`
                            : "Processed"}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <EmptyState
            icon={FileText}
            title={
              transactions.length
                ? "No matching transactions"
                : "No transactions yet"
            }
            description={
              transactions.length
                ? "Try adjusting your search or filters."
                : "Transactions will appear here after orders are created."
            }
          />
        )}
      </section>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const variant = status.toLowerCase();
  return (
    <span className={`status-badge status-${variant}`}>
      <i />
      {status}
    </span>
  );
}

function TransactionTable({
  transactions,
  compact = false,
}: {
  transactions: Transaction[];
  compact?: boolean;
}) {
  const rows = compact ? transactions.slice(0, 5) : transactions;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Transaction</th>
            <th>Client / Phone</th>
            <th>Method</th>
            <th>Gross</th>
            <th>5% Fee</th>
            <th>Net</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.order_id}>
              <td>
                <div className="transaction-reference">
                  <span
                    className={`transaction-type ${item.type === "withdrawal" ? "type-out" : ""}`}
                  >
                    {item.type === "withdrawal" ? (
                      <ArrowUpRight size={14} />
                    ) : (
                      <ArrowDownLeft size={14} />
                    )}
                  </span>
                  <span>
                    <strong>{item.order_id}</strong>
                    <small>{item.type.toUpperCase()}</small>
                  </span>
                </div>
              </td>
              <td>
                <span>
                  {item.customer_name ||
                    item.phone_number ||
                    item.merchant_name ||
                    "Client"}
                </span>
              </td>
              <td>
                <span className="method-name">
                  {item.payment_system.replaceAll("_", " ")}
                </span>
              </td>
              <td>
                <span className="gross-text">{formatMoney(item.amount)}</span>
              </td>
              <td>
                <span className="fee-badge">
                  {formatMoney(item.system_fee || item.amount * 0.05)}
                </span>
              </td>
              <td>
                <span className="net-badge">
                  {formatMoney(item.net_amount || item.amount * 0.95)}
                </span>
              </td>
              <td>
                <StatusBadge status={item.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentDemo({
  token,
  userId,
  onNotice,
  onSignIn,
}: {
  token: string | null;
  userId?: string;
  onNotice: (message: string) => void;
  onSignIn: () => void;
}) {
  const [method, setMethod] = useState("telebirr_fast_p2p");
  const [amount, setAmount] = useState("100");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  if (!token) {
    return (
      <>
        <PageHeading eyebrow="PAYMENT TOOLS" title="Create a payment request" description="Use A-Pay's verified Telebirr and CBE Birr payment rails." />
        <section className="content-panel payment-access-card">
          <span className="settings-section-icon"><ShieldCheck size={20} /></span>
          <h2>Sign in to create a real payment request</h2>
          <p>Payment requests are linked to your A-Pay account and appear in your transaction history. No demo transactions are generated here.</p>
          <button className="button button-primary" onClick={onSignIn}><LockKeyhole size={15} /> Sign in to continue</button>
        </section>
      </>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/deposit/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: Number(amount),
          payment_system: method,
          phone_number: phone,
          custom_user_id: userId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Payment request failed");
      setResult(data);
      onNotice("Payment request created successfully.");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Could not create payment.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeading eyebrow="PAYMENT TOOLS" title="Create a payment request" description="Request a verified Telebirr or CBE Birr deposit and track it in your A-Pay transaction history." />
      <div className="payment-layout">
        <section className="content-panel payment-form-panel">
          <div className="panel-heading">
            <div>
              <h2>Deposit details</h2>
              <p>A-Pay updates your account after the gateway confirms payment.</p>
            </div>
          </div>
          <form className="payment-form" onSubmit={submit}>
            <fieldset className="method-fieldset">
              <legend>Payment method</legend>
              <div className="method-grid">
                <button
                  type="button"
                  className={`method-option ${method === "telebirr_fast_p2p" ? "method-selected" : ""}`}
                  onClick={() => setMethod("telebirr_fast_p2p")}
                >
                  <span className="rail-logo rail-logo-telebirr">TB</span>
                  <span>
                    <strong>Telebirr</strong>
                  </span>
                  <span className="radio-mark" />
                </button>
                <button
                  type="button"
                  className={`method-option ${method === "cbebirr_p2p" ? "method-selected" : ""}`}
                  onClick={() => setMethod("cbebirr_p2p")}
                >
                  <span className="rail-logo rail-logo-cbe">CBE</span>
                  <span>
                    <strong>CBE Birr</strong>
                  </span>
                  <span className="radio-mark" />
                </button>
              </div>
            </fieldset>
            <label className="field-label" htmlFor="payment-amount">
              Amount
            </label>
            <div className="amount-input-wrap">
              <input
                id="payment-amount"
                className="text-input amount-input"
                type="number"
                min="10"
                step="1"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
              <span>ETB</span>
            </div>
            <div className="payment-amount-presets" aria-label="Common deposit amounts">
              {[50, 100, 250, 500].map((value) => <button key={value} type="button" className={Number(amount) === value ? "selected" : ""} onClick={() => setAmount(String(value))}>{value} ETB</button>)}
            </div>
            <div className="payment-fee-preview">
              <span>Platform fee (5%)<strong>{formatMoney(Math.round((Number(amount || 0) * .05) * 100) / 100)}</strong></span>
              <span>Estimated wallet credit<strong>{formatMoney(Math.max(0, Number(amount || 0) - Math.round((Number(amount || 0) * .05) * 100) / 100))}</strong></span>
            </div>
            <label className="field-label" htmlFor="payment-phone">
              Payer mobile number
            </label>
            <div className="phone-input-wrap">
              <span>+251</span>
              <input
                id="payment-phone"
                className="text-input"
                type="tel"
                placeholder="9XX XXX XXXX"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
              />
            </div>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button
              className="button button-primary payment-submit"
              disabled={loading}
            >
              {loading ? "Connecting to A-Pay…" : "Create secure deposit request"}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </section>
        <aside className="content-panel payment-preview">
          <div className="preview-topline">
            <span>PAYMENT REQUEST</span>
            <span
              className={`preview-status ${result ? "status-pending" : ""}`}
            >
              <span className="live-dot" />
              {result ? "Ready" : "Idle"}
            </span>
          </div>
          {!result ? (
            <div className="preview-empty">
              <div className="preview-illustration">
                <Wallet size={25} />
              </div>
              <h3>Payment summary</h3>
              <p>Payment instructions and confirmation will appear here.</p>
            </div>
          ) : (
            <PaymentResult result={result} amount={Number(amount)} />
          )}
        </aside>
      </div>
    </>
  );
}

function PaymentResult({
  result,
  amount,
}: {
  result: Record<string, unknown>;
  amount: number;
}) {
  const data = (result.data || {}) as Record<string, unknown>;
  const receiverPhone =
    result.receiver_phone_number ||
    data.receiver_phone_number ||
    data.phone_number;
  const qrCode = result.qr_data_url;
  const instructions = result.instructions;
  const paymentStatus = String(result.status || "Pending");
  const [copied, setCopied] = useState(false);
  const copyOrder = async () => {
    await navigator.clipboard?.writeText(String(result.order_id || ""));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="payment-result">
      <div className={`result-check status-${paymentStatus.toLowerCase()}`}>
        {paymentStatus === "Success" ? (
          <Check size={22} />
        ) : (
          <Activity size={22} />
        )}
      </div>
      <h3>
        {paymentStatus === "Success"
          ? "Payment confirmed"
          : "Waiting for payment"}
      </h3>
      <div className="result-amount">{formatMoney(amount)}</div>
      <div className="result-info">
        <span>Order reference</span>
        <button onClick={copyOrder}>
          {String(result.order_id || "Created")}
          <Copy size={13} />
          {copied && "Copied"}
        </button>
      </div>
      {Boolean(receiverPhone) && (
        <div className="result-info">
          <span>Receiver number</span>
          <strong>{String(receiverPhone)}</strong>
        </div>
      )}
      {Boolean(instructions) && (
        <div className="local-payment-instructions">{String(instructions)}</div>
      )}
      {typeof qrCode === "string" && (
        <img className="payment-qr" src={qrCode} alt="QR code" />
      )}
    </div>
  );
}

function PayoutPage({
  token,
  adminId,
  onNotice,
  onRefresh,
}: {
  token: string | null;
  adminId?: string;
  onNotice: (message: string) => void;
  onRefresh: () => void;
}) {
  const [amount, setAmount] = useState("500");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState("telebirr_fast_p2p");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await request<Record<string, unknown>>(
        "/api/payout",
        token || undefined,
        {
          method: "POST",
          body: JSON.stringify({
            amount: Number(amount),
            payment_system: method,
            phone_number: phone,
            custom_user_id: adminId,
          }),
        },
      );
      setResult(data);
      onNotice("Direct payout submitted.");
      onRefresh();
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "Could not submit payout.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="DIRECT DISBURSEMENTS"
        title="Admin Payouts"
        description="Direct payouts to customer or merchant wallets across Ethiopia."
      />
      <div className="payment-layout">
        <section className="content-panel payment-form-panel">
          <div className="panel-heading">
            <div>
              <h2>New Payout</h2>
              <p>5% system fee is recorded.</p>
            </div>
          </div>
          <form className="payment-form" onSubmit={submit}>
            <label className="field-label" htmlFor="payout-method">
              Payment rail
            </label>
            <select
              id="payout-method"
              className="select-input full-select"
              value={method}
              onChange={(event) => setMethod(event.target.value)}
            >
              <option value="telebirr_fast_p2p">Telebirr</option>
              <option value="cbebirr_p2p">CBE Birr</option>
            </select>
            <label className="field-label payout-label" htmlFor="payout-amount">
              Amount
            </label>
            <div className="amount-input-wrap">
              <input
                id="payout-amount"
                className="text-input amount-input"
                type="number"
                min="10"
                step="1"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
              <span>ETB</span>
            </div>
            <label className="field-label payout-label" htmlFor="payout-phone">
              Recipient mobile number
            </label>
            <div className="phone-input-wrap">
              <span>+251</span>
              <input
                id="payout-phone"
                className="text-input"
                type="tel"
                placeholder="9XX XXX XXXX"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
              />
            </div>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button
              className="button button-primary payment-submit"
              disabled={busy}
            >
              {busy ? "Submitting payout…" : "Submit payout"}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </section>
        <aside className="content-panel payout-note">
          <div className="preview-illustration">
            <ArrowUpRight size={23} />
          </div>
          <h3>Payout notes</h3>
          <ul>
            <li>Processed in whole Ethiopian Birr.</li>
            <li>5% system fee applied.</li>
            <li>Track in transactions ledger.</li>
          </ul>
          {result && (
            <div className="payout-created">
              <Check size={16} />
              <span>
                <strong>Payout submitted</strong>
                <small>Order: {String(result.order_id || "")}</small>
              </span>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function SettingsPage({
  token,
  onNotice,
}: {
  token: string | null;
  onNotice: (message: string) => void;
}) {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    request<{ settings: SettingsData }>("/api/settings", token || undefined)
      .then((data) => setSettings(data.settings))
      .catch((problem) =>
        setError(
          problem instanceof Error
            ? problem.message
            : "Unable to load settings.",
        ),
      );
  }, [token]);

  const update = (key: keyof SettingsData, value: string | number | boolean) =>
    setSettings((current) =>
      current ? { ...current, [key]: value } : current,
    );
  const updateReceiverPhone = (value: string) =>
    setSettings((current) => current ? {
      ...current,
      telebirr_receiver_phone: value,
      cbebirr_receiver_phone: value,
    } : current);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ settings: SettingsData }>(
        "/api/settings",
        token || undefined,
        { method: "PUT", body: JSON.stringify(settings) },
      );
      setSettings(result.settings);
      onNotice("Settings saved successfully.");
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "Unable to save settings.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="SYSTEM CONFIGURATION"
        title="Settings"
        description="Manage the shared Telebirr and CBE Birr receiver, transaction fees, and gateway connections."
      />
      {error && (
        <div className="form-error settings-error" role="alert">
          {error}
        </div>
      )}
      {!settings ? (
        <div className="content-panel settings-loading">Loading settings…</div>
      ) : (
        <form className="settings-form" onSubmit={submit}>
          <section className="content-panel settings-section">
            <div className="settings-section-heading">
              <span className="settings-section-icon">
                <Wallet size={18} />
              </span>
              <div>
                <h2>Payment Receiver</h2>
                <p>Telebirr and CBE Birr use the same receiver details.</p>
              </div>
            </div>
            <div className="settings-fields two-columns">
              <Field
                label="Deposit Receiver Name"
                value={settings.deposit_receiver_name || "Hawltu Yenelame"}
                onChange={(value) => update("deposit_receiver_name", value)}
              />
              <Field
                label="Shared Receiver Phone (+251912846672)"
                value={settings.telebirr_receiver_phone}
                onChange={updateReceiverPhone}
              />
              <Field
                label="System Fee Commission (%)"
                value={String(settings.system_fee_percent ?? 5.0)}
                onChange={(value) =>
                  update("system_fee_percent", Number(value))
                }
                type="number"
              />
              <Field
                label="CBE Birr USSD Code"
                value={settings.cbebirr_ussd_code}
                onChange={(value) => update("cbebirr_ussd_code", value)}
              />
            </div>
          </section>

          <section className="content-panel settings-section">
            <div className="settings-section-heading">
              <span className="settings-section-icon settings-icon-blue">
                <Webhook size={18} />
              </span>
              <div>
                <h2>Gateway & Webhooks</h2>
                <p>Server-side configuration and sandbox simulator mode.</p>
              </div>
            </div>
            <div className="settings-fields">
              <Field
                label="Webhook URL"
                value={settings.webhook_url}
                onChange={(value) => update("webhook_url", value)}
              />
            </div>
            <label className="toggle-row">
              <span>
                <strong>Sandbox mode</strong>
                <small>Use mock simulator for offline testing.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.use_mock_sandbox}
                onChange={(event) =>
                  update("use_mock_sandbox", event.target.checked)
                }
              />
              <i />
            </label>
          </section>

          <div className="settings-actions">
            <span>
              Changes apply immediately to new payments and verification.
            </span>
            <button className="button button-primary" disabled={busy}>
              <Check size={15} />
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="field-group">
      <span className="field-label">{label}</span>
      <input
        className="text-input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function WebhooksPage({
  logs,
  transactions,
  token,
  isAdmin,
  onNotice,
}: {
  logs: Record<string, unknown>[];
  transactions: Transaction[];
  token: string | null;
  isAdmin: boolean;
  onNotice: (message: string) => void;
}) {
  const [orderId, setOrderId] = useState("");
  const [status, setStatus] = useState("Success");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const simulate = async () => {
    if (!orderId) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/webhook/simulate-callback", token || undefined, {
        method: "POST",
        body: JSON.stringify({ order_id: orderId, status }),
      });
      onNotice("Signed webhook callback dispatched.");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Unable to simulate callback.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="INTEGRATION HEALTH"
        title="Webhook activity"
        description="Monitor payment notifications delivered to your endpoint."
      />
      <div className="webhook-summary">
        <div className="webhook-summary-icon">
          <Webhook size={19} />
        </div>
        <div>
          <strong>Postback delivery</strong>
          <span>
            Webhook events are recorded when a payment status changes.
          </span>
        </div>
        <span className="availability">
          <i />
          Listening
        </span>
      </div>
      {isAdmin && (
        <section className="content-panel webhook-simulator">
          <div>
            <strong>Test a signed callback</strong>
            <span>
              Sandbox only. Update status and verify postback handler.
            </span>
          </div>
          <select
            className="select-input"
            aria-label="Transaction to simulate"
            value={orderId}
            onChange={(event) => setOrderId(event.target.value)}
          >
            <option value="">Choose a transaction</option>
            {transactions.map((transaction) => (
              <option key={transaction.order_id} value={transaction.order_id}>
                {transaction.order_id}
              </option>
            ))}
          </select>
          <select
            className="select-input"
            aria-label="Callback status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option>Success</option>
            <option>Failed</option>
            <option>Rejected</option>
          </select>
          <button
            className="button button-outline button-small"
            disabled={!orderId || busy}
            onClick={simulate}
          >
            {busy ? "Sending…" : "Send test callback"}
          </button>
          {error && <span className="form-error">{error}</span>}
        </section>
      )}
      <section className="content-panel webhook-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent events</h2>
            <p>Latest webhook delivery attempts</p>
          </div>
          <span className="table-count">{logs.length} events</span>
        </div>
        {logs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Order reference</th>
                  <th>Received</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, index) => (
                  <tr key={String(log.id || index)}>
                    <td>
                      <div className="event-name">
                        <Webhook size={15} />
                        Payment status update
                      </div>
                    </td>
                    <td>
                      {String(
                        log.order_id || log.transaction_id || "Payment event",
                      )}
                    </td>
                    <td>
                      {log.created_at
                        ? formatDate(Number(log.created_at))
                        : "Recently"}
                    </td>
                    <td>
                      <StatusBadge status={String(log.status || "Received")} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Webhook}
            title="No webhook events"
            description="Webhook notifications will appear here as payment statuses change."
          />
        )}
      </section>
    </>
  );
}

function MerchantsPage({
  token,
  onNotice,
}: {
  token: string | null;
  onNotice: (message: string) => void;
}) {
  const [merchants, setMerchants] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  useEffect(() => {
    request<{ merchants: Record<string, unknown>[] }>(
      "/api/merchants",
      token || undefined,
    )
      .then((data) => setMerchants(data.merchants || []))
      .catch((problem) =>
        setError(
          problem instanceof Error
            ? problem.message
            : "Unable to load merchants.",
        ),
      );
  }, [token]);

  const toggle = async (merchant: Record<string, unknown>) => {
    const id = String(merchant.id || "");
    setBusyId(id);
    try {
      await request(`/api/merchants/${id}/status`, token || undefined, {
        method: "PUT",
        body: JSON.stringify({ is_active: !merchant.is_active }),
      });
      setMerchants((current) =>
        current.map((item) =>
          item.id === merchant.id
            ? { ...item, is_active: !merchant.is_active }
            : item,
        ),
      );
      onNotice("Merchant status updated.");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Unable to update merchant.",
      );
    } finally {
      setBusyId("");
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="PLATFORM ADMINISTRATION"
        title="Merchants"
        description="Review onboarded businesses and manage account access."
      />
      <section className="content-panel merchant-panel">
        {error && <div className="form-error">{error}</div>}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Contact</th>
                <th>Transactions</th>
                <th>Volume</th>
                <th>Account</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {merchants.map((merchant, index) => (
                <tr key={String(merchant.id || index)}>
                  <td>
                    <div className="merchant-cell">
                      <span className="merchant-avatar">
                        {initials(
                          String(
                            merchant.merchant_name || merchant.name || "M",
                          ),
                        )}
                      </span>
                      <span>
                        <strong>
                          {String(
                            merchant.merchant_name ||
                              merchant.name ||
                              "Merchant",
                          )}
                        </strong>
                        <small>
                          {String(merchant.name || "Business account")}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td>{String(merchant.email || "—")}</td>
                  <td>{String(merchant.total_transactions || 0)}</td>
                  <td>{formatMoney(Number(merchant.total_volume_etb || 0))}</td>
                  <td>
                    <StatusBadge
                      status={merchant.is_active ? "Active" : "Suspended"}
                    />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      disabled={busyId === String(merchant.id)}
                      onClick={() => toggle(merchant)}
                    >
                      {merchant.is_active ? "Suspend" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {merchants.length === 0 && !error && (
          <EmptyState
            icon={Store}
            title="No merchant accounts"
            description="Merchant accounts will appear here when onboarded."
          />
        )}
      </section>
    </>
  );
}

export default App;
