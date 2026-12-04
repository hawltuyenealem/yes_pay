/**
 * Yes Pay Ethiopia Frontend Application
 * Handles:
 * 1. Public vs. Authenticated Merchant views & Access Gating
 * 2. Real-time Transactions Ledger with Filters & Search
 * 3. Merchant Settings Configuration (Telebirr, CBE Birr Wallets, API Keys, USSD)
 * 4. Merchant Pulse & Statistics KPIs (Authenticated Only)
 * 5. Direct API (H2H) Customer Checkout Flow with QR & USSD
 * 6. Hosted Payment Gateway Link Generator
 * 7. Automated Payouts & Disbursements (Authenticated Only)
 * 8. Cryptographic Postback Webhook Inspector & Simulator
 */

document.addEventListener('DOMContentLoaded', () => {
  // -------------------------------------------------------------
  // Global State
  // -------------------------------------------------------------
  let currentOrderId = null;
  let currentPayoutOrderId = null;
  let orderPollingInterval = null;
  let dataRefreshInterval = null;
  let searchDebounceTimeout = null;
  let currentModalTxData = null;

  // Authentication State
  let auth = {
    token: localStorage.getItem('yespay_token') || localStorage.getItem('apay_token') || null,
    user: null,
  };

  try {
    const cachedUser = localStorage.getItem('yespay_user') || localStorage.getItem('apay_user');
    if (cachedUser) auth.user = JSON.parse(cachedUser);
  } catch {
    auth.user = null;
  }

  // -------------------------------------------------------------
  // 1. Navigation & Tab Switching
  // -------------------------------------------------------------
  const navButtons = document.querySelectorAll('.nav-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const merchantTabs = ['transactions', 'settings', 'payouts', 'webhooks'];
  const adminTabs = ['merchants'];
  const protectedTabs = [...merchantTabs, ...adminTabs];

  function switchTab(targetTab) {
    // If protected tab requested but not logged in, prompt login
    if (protectedTabs.includes(targetTab) && !auth.token) {
      openLoginModal();
      showToast('Authentication required to access this portal section', 'info');
      return;
    }

    // Gated admin tabs
    if (adminTabs.includes(targetTab) && (!auth.user || auth.user.role !== 'admin')) {
      showToast('System Owner (Admin) permissions required', 'error');
      return;
    }

    navButtons.forEach((b) => b.classList.remove('active'));
    tabPanels.forEach((p) => p.classList.remove('active'));

    const activeBtn = document.querySelector(`.nav-btn[data-tab="${targetTab}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    const panel = document.getElementById(`tab-${targetTab}`);
    if (panel) panel.classList.add('active');

    // Load data if authenticated
    if (auth.token) {
      if (targetTab === 'transactions') {
        loadTransactions();
      } else if (targetTab === 'settings') {
        loadSettings();
      } else if (targetTab === 'merchants') {
        loadMerchants();
      }
    }
  }

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      switchTab(targetTab);
    });
  });

  // Shortcut from pulse bar to settings
  document.getElementById('btn-pulse-settings')?.addEventListener('click', () => {
    switchTab('settings');
  });

  // Shortcut from pulse bar to merchants (Admin only)
  document.getElementById('btn-pulse-merchants')?.addEventListener('click', () => {
    switchTab('merchants');
  });

  // Wire security gate login triggers
  document.querySelectorAll('.btn-open-login-trigger').forEach((btn) => {
    btn.addEventListener('click', openLoginModal);
  });

  // -------------------------------------------------------------
  // 2. Authentication & Gating System
  // -------------------------------------------------------------
  const modalLogin = document.getElementById('modal-login');
  const btnOpenLogin = document.getElementById('btn-open-login');
  const btnCloseLogin = document.getElementById('btn-close-login');
  const btnQuickDemoFill = document.getElementById('btn-quick-demo-fill');
  const btnFillAdmin = document.getElementById('btn-fill-admin');
  const btnFillMerchant = document.getElementById('btn-fill-merchant');
  const loginForm = document.getElementById('merchant-login-form');
  const loginEmailInput = document.getElementById('login-email');
  const loginPasswordInput = document.getElementById('login-password');
  const loginErrorBox = document.getElementById('login-error-box');
  const btnSubmitLogin = document.getElementById('btn-submit-login');
  const btnLogout = document.getElementById('btn-logout');

  const authGuestBox = document.getElementById('auth-guest-box');
  const authUserBox = document.getElementById('auth-user-box');
  const navUserName = document.getElementById('nav-user-name');
  const navUserMerchant = document.getElementById('nav-user-merchant');
  const navUserAvatar = document.getElementById('nav-user-avatar');

  function openLoginModal() {
    modalLogin.classList.remove('hidden');
    loginErrorBox.classList.add('hidden');
    loginErrorBox.textContent = '';
  }

  function closeLoginModal() {
    modalLogin.classList.add('hidden');
  }

  btnOpenLogin?.addEventListener('click', openLoginModal);
  btnCloseLogin?.addEventListener('click', closeLoginModal);

  modalLogin?.addEventListener('click', (e) => {
    if (e.target === modalLogin) closeLoginModal();
  });

  // Quick Demo Autofills
  btnFillAdmin?.addEventListener('click', () => {
    loginEmailInput.value = 'admin@yespay.et';
    loginPasswordInput.value = 'admin123';
    showToast('Autofilled System Owner (Admin) credentials', 'info');
  });

  btnFillMerchant?.addEventListener('click', () => {
    loginEmailInput.value = 'merchant@yespay.et';
    loginPasswordInput.value = 'merchant123';
    showToast('Autofilled Merchant Store (Lucy Coffee) credentials', 'info');
  });

  btnQuickDemoFill?.addEventListener('click', () => {
    loginEmailInput.value = 'admin@yespay.et';
    loginPasswordInput.value = 'admin123';
    showToast('Demo admin credentials autofilled!', 'info');
  });

  // Update UI & Toggle Public vs. Private Features
  function updateAuthUI() {
    const isAuthenticated = !!(auth.token && auth.user);
    const isAdmin = isAuthenticated && auth.user.role === 'admin';
    const merchantElements = document.querySelectorAll('.merchant-only');
    const adminElements = document.querySelectorAll('.admin-only');

    const pulseBadgeRole = document.getElementById('pulse-badge-role');
    const pulseSubtitleText = document.getElementById('pulse-subtitle-text');

    if (isAuthenticated) {
      // Header state
      authGuestBox?.classList.add('hidden');
      authUserBox?.classList.remove('hidden');
      if (navUserName) navUserName.textContent = auth.user.name;

      if (isAdmin) {
        if (navUserMerchant) navUserMerchant.textContent = '👑 System Owner (Yes Pay)';
        if (pulseBadgeRole) pulseBadgeRole.textContent = 'SYSTEM OWNER PULSE';
        if (pulseSubtitleText) pulseSubtitleText.textContent = 'Platform Ledger & Merchant Performance';
        adminElements.forEach((el) => el.classList.remove('hidden'));

        const gateMerchants = document.getElementById('gate-merchants');
        const contentMerchants = document.getElementById('content-merchants');
        if (gateMerchants) gateMerchants.classList.add('hidden');
        if (contentMerchants) contentMerchants.classList.remove('hidden');
      } else {
        if (navUserMerchant) navUserMerchant.textContent = `🏬 ${auth.user.merchant_name || 'Store'} (Merchant)`;
        if (pulseBadgeRole) pulseBadgeRole.textContent = 'MERCHANT PULSE';
        if (pulseSubtitleText) pulseSubtitleText.textContent = `${auth.user.merchant_name || 'Store'} Ledger Analytics`;
        adminElements.forEach((el) => el.classList.add('hidden'));

        const gateMerchants = document.getElementById('gate-merchants');
        const contentMerchants = document.getElementById('content-merchants');
        if (gateMerchants) gateMerchants.classList.remove('hidden');
        if (contentMerchants) contentMerchants.classList.add('hidden');
      }

      if (navUserAvatar && auth.user.name) {
        const parts = auth.user.name.trim().split(' ');
        const initials = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].substring(0, 2);
        navUserAvatar.textContent = initials.toUpperCase();
      }

      // Show merchant-only UI components for any authenticated user
      merchantElements.forEach((el) => el.classList.remove('hidden'));

      // Switch gated tabs to show content
      merchantTabs.forEach((tabName) => {
        const gate = document.getElementById(`gate-${tabName}`);
        const content = document.getElementById(`content-${tabName}`);
        if (gate) gate.classList.add('hidden');
        if (content) content.classList.remove('hidden');
      });

      // Start auto-refresh interval (every 5 seconds)
      startDataRefresh();

      // Immediately fetch fresh data
      loadStats();
      loadSettings();
      loadTransactions();
      if (isAdmin) {
        loadMerchants();
      }
    } else {
      // Guest state
      authGuestBox?.classList.remove('hidden');
      authUserBox?.classList.add('hidden');

      // Hide all merchant-only and admin-only UI elements
      merchantElements.forEach((el) => el.classList.add('hidden'));
      adminElements.forEach((el) => el.classList.add('hidden'));

      // Switch gated tabs to show security gate
      [...merchantTabs, 'merchants'].forEach((tabName) => {
        const gate = document.getElementById(`gate-${tabName}`);
        const content = document.getElementById(`content-${tabName}`);
        if (gate) gate.classList.remove('hidden');
        if (content) content.classList.add('hidden');
      });

      // Stop auto-refresh interval
      stopDataRefresh();

      // If on a protected tab, gracefully switch back to checkout demo
      const activeNav = document.querySelector('.nav-btn.active');
      const activeTab = activeNav?.getAttribute('data-tab');
      if (activeTab && (merchantTabs.includes(activeTab) || activeTab === 'merchants')) {
        switchTab('checkout-direct');
      }
    }
  }

  function startDataRefresh() {
    stopDataRefresh();
    dataRefreshInterval = setInterval(() => {
      if (auth.token) {
        loadTransactions();
        loadStats();
        if (auth.user?.role === 'admin') {
          loadMerchants();
        }
      }
    }, 5000);
  }

  function stopDataRefresh() {
    if (dataRefreshInterval) {
      clearInterval(dataRefreshInterval);
      dataRefreshInterval = null;
    }
  }

  // Handle Login Submit
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value.trim();

    btnSubmitLogin.disabled = true;
    const btnText = btnSubmitLogin.querySelector('.btn-text');
    const btnSpinner = btnSubmitLogin.querySelector('.btn-spinner');
    if (btnText) btnText.textContent = 'Verifying...';
    if (btnSpinner) btnSpinner.classList.remove('hidden');
    loginErrorBox.classList.add('hidden');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        loginErrorBox.textContent = data.message || 'Login failed. Please check credentials.';
        loginErrorBox.classList.remove('hidden');
        return;
      }

      // Success
      auth.token = data.token;
      auth.user = data.user;
      localStorage.setItem('yespay_token', data.token);
      localStorage.setItem('yespay_user', JSON.stringify(data.user));

      updateAuthUI();
      closeLoginModal();
      showToast(`Welcome, ${data.user.name}! Merchant access unlocked.`, 'success');
      switchTab('transactions');
    } catch {
      loginErrorBox.textContent = 'Network error while logging in.';
      loginErrorBox.classList.remove('hidden');
    } finally {
      btnSubmitLogin.disabled = false;
      if (btnText) btnText.textContent = 'Sign In to Merchant Hub';
      if (btnSpinner) btnSpinner.classList.add('hidden');
    }
  });

  // Handle Logout
  btnLogout?.addEventListener('click', async () => {
    try {
      if (auth.token) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
        });
      }
    } catch {
      // Ignore
    } finally {
      auth.token = null;
      auth.user = null;
      localStorage.removeItem('yespay_token');
      localStorage.removeItem('yespay_user');
      localStorage.removeItem('apay_token');
      localStorage.removeItem('apay_user');
      updateAuthUI();
      showToast('Signed out of Merchant Portal.', 'info');
      switchTab('checkout-direct');
    }
  });

  // Session verification on page boot
  async function checkSession() {
    if (!auth.token) {
      updateAuthUI();
      return;
    }

    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        auth.user = data.user;
        localStorage.setItem('yespay_user', JSON.stringify(data.user));
        updateAuthUI();
      } else {
        auth.token = null;
        auth.user = null;
        localStorage.removeItem('yespay_token');
        localStorage.removeItem('yespay_user');
        localStorage.removeItem('apay_token');
        localStorage.removeItem('apay_user');
        updateAuthUI();
      }
    } catch {
      updateAuthUI();
    }
  }

  // -------------------------------------------------------------
  // 3. Merchant Pulse & Stats KPIs (Authenticated Only)
  // -------------------------------------------------------------
  async function loadStats() {
    if (!auth.token) return;

    try {
      const headers = auth.token ? { Authorization: `Bearer ${auth.token}` } : {};
      const res = await fetch('/api/stats', { headers });
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const stats = data.stats;
      const volumeEl = document.getElementById('pulse-total-volume');
      const countEl = document.getElementById('pulse-total-count');
      const rateEl = document.getElementById('pulse-success-rate');
      const activeMerchEl = document.getElementById('pulse-active-merchants');
      const cardPlatformVol = document.getElementById('card-platform-volume');

      if (volumeEl) volumeEl.textContent = `${stats.total_volume_etb.toLocaleString()} ETB`;
      if (countEl) countEl.textContent = stats.total_transactions;
      if (rateEl) rateEl.textContent = `${stats.success_rate}%`;
      if (activeMerchEl && stats.active_merchants !== undefined) {
        activeMerchEl.textContent = stats.active_merchants;
      }
      if (cardPlatformVol) {
        cardPlatformVol.textContent = `${stats.total_volume_etb.toLocaleString()} ETB`;
      }
    } catch {
      // Ignore stats error
    }
  }

  // -------------------------------------------------------------
  // 4. Merchant Settings Configuration (Authenticated Only)
  // -------------------------------------------------------------
  const settingsForm = document.getElementById('merchant-settings-form');
  const btnSaveSettings = document.getElementById('btn-save-settings');
  const btnResetSettings = document.getElementById('btn-reset-settings');

  const settingTelebirrPhone = document.getElementById('setting-telebirr-phone');
  const settingCbebirrPhone = document.getElementById('setting-cbebirr-phone');
  const settingCbebirrUssd = document.getElementById('setting-cbebirr-ussd');
  const settingProjectId = document.getElementById('setting-project-id');
  const settingAccessKey = document.getElementById('setting-access-key');
  const settingApiKey = document.getElementById('setting-api-key');
  const settingPrivateKey = document.getElementById('setting-private-key');
  const settingWebhookUrl = document.getElementById('setting-webhook-url');
  const settingUseMockSandbox = document.getElementById('setting-use-mock-sandbox');

  const previewDisplayTelebirr = document.getElementById('preview-display-telebirr');
  const previewDisplayCbebirr = document.getElementById('preview-display-cbebirr');
  const previewDisplayUssd = document.getElementById('preview-display-ussd');

  const pulseTbReceiver = document.getElementById('pulse-tb-receiver');
  const pulseCbeReceiver = document.getElementById('pulse-cbe-receiver');
  const pulseCbeUssd = document.getElementById('pulse-cbe-ussd');

  async function loadSettings() {
    try {
      const headers = auth.token ? { Authorization: `Bearer ${auth.token}` } : {};
      const res = await fetch('/api/settings', { headers });
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const s = data.settings;

      if (settingTelebirrPhone) settingTelebirrPhone.value = s.telebirr_receiver_phone;
      if (settingCbebirrPhone) settingCbebirrPhone.value = s.cbebirr_receiver_phone;
      if (settingCbebirrUssd) settingCbebirrUssd.value = s.cbebirr_ussd_code;
      if (settingProjectId) settingProjectId.value = s.project_id;
      if (settingAccessKey) settingAccessKey.value = s.access_key;
      if (settingApiKey) settingApiKey.value = s.api_key;
      if (settingPrivateKey) settingPrivateKey.value = s.private_key;
      if (settingWebhookUrl) settingWebhookUrl.value = s.webhook_url;
      if (settingUseMockSandbox) settingUseMockSandbox.checked = s.use_mock_sandbox;

      updateReceiverDisplays(s);
    } catch {
      // Ignore
    }
  }

  function updateReceiverDisplays(s) {
    if (previewDisplayTelebirr) previewDisplayTelebirr.textContent = s.telebirr_receiver_phone;
    if (previewDisplayCbebirr) previewDisplayCbebirr.textContent = s.cbebirr_receiver_phone;
    if (previewDisplayUssd) previewDisplayUssd.textContent = s.cbebirr_ussd_code;

    if (pulseTbReceiver) pulseTbReceiver.textContent = s.telebirr_receiver_phone;
    if (pulseCbeReceiver) pulseCbeReceiver.textContent = s.cbebirr_receiver_phone;
    if (pulseCbeUssd) pulseCbeUssd.textContent = `(${s.cbebirr_ussd_code})`;

    const sysModePill = document.getElementById('system-mode-pill');
    if (sysModePill) {
      sysModePill.textContent = s.use_mock_sandbox ? 'Sandbox Active' : 'Live Gateway';
    }
  }

  settingsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    btnSaveSettings.disabled = true;
    const btnText = btnSaveSettings.querySelector('.btn-text');
    const btnSpinner = btnSaveSettings.querySelector('.btn-spinner');
    if (btnText) btnText.textContent = 'Saving...';
    if (btnSpinner) btnSpinner.classList.remove('hidden');

    const updates = {
      telebirr_receiver_phone: settingTelebirrPhone.value.trim(),
      cbebirr_receiver_phone: settingCbebirrPhone.value.trim(),
      cbebirr_ussd_code: settingCbebirrUssd.value.trim(),
      project_id: parseInt(settingProjectId.value, 10),
      access_key: settingAccessKey.value.trim(),
      api_key: settingApiKey.value.trim(),
      private_key: settingPrivateKey.value.trim(),
      webhook_url: settingWebhookUrl.value.trim(),
      use_mock_sandbox: settingUseMockSandbox.checked,
    };

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers,
        body: JSON.stringify(updates),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.message || 'Failed to update settings', 'error');
        return;
      }

      showToast('Merchant settings saved and updated successfully!', 'success');
      updateReceiverDisplays(data.settings);
    } catch {
      showToast('Network error while saving settings', 'error');
    } finally {
      btnSaveSettings.disabled = false;
      if (btnText) btnText.textContent = 'Save Settings';
      if (btnSpinner) btnSpinner.classList.add('hidden');
    }
  });

  btnResetSettings?.addEventListener('click', async () => {
    if (confirm('Reset merchant receiver configuration and keys to default values?')) {
      const defaults = {
        telebirr_receiver_phone: '251912846672',
        cbebirr_receiver_phone: '251912846672',
        cbebirr_ussd_code: '*847#',
        project_id: 10842,
        access_key: 'mrOYReXJphqo7lkL',
        api_key: 'test_apikey_ethiopia_88726',
        private_key: 'sec_key_sample_7493a8e91',
        webhook_url: `${window.location.origin}/api/webhook/postback`,
        use_mock_sandbox: true,
      };

      try {
        const headers = { 'Content-Type': 'application/json' };
        if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;

        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers,
          body: JSON.stringify(defaults),
        });

        const data = await res.json();
        if (data.success) {
          showToast('Settings reset to defaults', 'success');
          loadSettings();
        }
      } catch {
        showToast('Failed to reset settings', 'error');
      }
    }
  });

  // -------------------------------------------------------------
  // 5. Transactions Management Ledger (Authenticated Only)
  // -------------------------------------------------------------
  const txSearchInput = document.getElementById('tx-search-input');
  const txFilterStatus = document.getElementById('tx-filter-status');
  const txFilterSystem = document.getElementById('tx-filter-system');
  const txFilterType = document.getElementById('tx-filter-type');
  const txTableBody = document.getElementById('tx-table-body');
  const txLedgerCount = document.getElementById('tx-ledger-count');
  const txCountNav = document.getElementById('tx-count');
  const btnRefreshTx = document.getElementById('btn-refresh-tx');
  const txFilterMerchant = document.getElementById('tx-filter-merchant');

  async function loadTransactions() {
    const search = txSearchInput ? txSearchInput.value.trim() : '';
    const status = txFilterStatus ? txFilterStatus.value : 'All';
    const system = txFilterSystem ? txFilterSystem.value : 'All';
    const type = txFilterType ? txFilterType.value : 'All';
    const merchantFilter = (auth.user?.role === 'admin' && txFilterMerchant) ? txFilterMerchant.value : 'All';

    const queryParams = new URLSearchParams();
    if (search) queryParams.append('search', search);
    if (status && status !== 'All') queryParams.append('status', status);
    if (system && system !== 'All') queryParams.append('system', system);
    if (type && type !== 'All') queryParams.append('type', type);
    if (merchantFilter && merchantFilter !== 'All') queryParams.append('merchant_id', merchantFilter);

    try {
      const headers = auth.token ? { Authorization: `Bearer ${auth.token}` } : {};
      const res = await fetch(`/api/transactions?${queryParams.toString()}`, { headers });
      const data = await res.json();

      const transactions = data.transactions || [];

      if (txCountNav) txCountNav.textContent = transactions.length;
      if (txLedgerCount) txLedgerCount.textContent = `Showing ${transactions.length} transactions`;

      const webhookBadge = document.getElementById('webhook-count');
      if (webhookBadge && data.webhook_logs) webhookBadge.textContent = data.webhook_logs.length;

      // Update merchant filter dropdown if merchants list returned
      if (data.merchants && auth.user?.role === 'admin') {
        updateMerchantFilterOptions(data.merchants);
      }

      renderTransactionsTable(transactions);
      if (data.webhook_logs) renderWebhooksFeed(data.webhook_logs);
    } catch {
      const colCount = auth.user?.role === 'admin' ? 10 : 9;
      if (txTableBody) {
        txTableBody.innerHTML = `<tr><td colspan="${colCount}" class="table-empty">Error loading transactions.</td></tr>`;
      }
    }
  }

  function renderTransactionsTable(transactions) {
    if (!txTableBody) return;
    const isAdmin = auth.user?.role === 'admin';
    const colCount = isAdmin ? 10 : 9;

    if (transactions.length === 0) {
      txTableBody.innerHTML = `
        <tr>
          <td colspan="${colCount}" class="table-empty">
            No transactions found matching your filter criteria.
          </td>
        </tr>
      `;
      return;
    }

    txTableBody.innerHTML = transactions
      .map((t) => {
        const dateStr = new Date(t.created_at * 1000).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        const statusClass =
          t.status === 'Success' ? 'success' : t.status === 'Pending' ? 'pending' : 'failed';

        const customerPhone = t.phone_number || '-';
        const receiverPhone = t.receiver_phone_number || '-';

        const merchantCell = isAdmin
          ? `<td class="col-merchant admin-only"><span class="store-tag">${t.merchant_name || 'Direct / Platform'}</span></td>`
          : '';

        return `
          <tr>
            <td><code class="tx-order-pill">${t.order_id}</code></td>
            ${merchantCell}
            <td><span class="tx-method-pill">${t.type}</span></td>
            <td><strong>${t.payment_system}</strong></td>
            <td class="tx-amount-col">${t.amount.toLocaleString()} ETB</td>
            <td><code>${customerPhone}</code></td>
            <td><span class="tx-receiver-tag">${receiverPhone}</span></td>
            <td><span class="badge-pill ${statusClass}">${t.status}</span></td>
            <td><small>${dateStr}</small></td>
            <td>
              <button type="button" class="btn-outline-sm btn-view-tx" data-order-id="${t.order_id}">
                View Details
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    document.querySelectorAll('.btn-view-tx').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.getAttribute('data-order-id');
        openTransactionDetailModal(orderId);
      });
    });
  }

  txSearchInput?.addEventListener('input', () => {
    clearTimeout(searchDebounceTimeout);
    searchDebounceTimeout = setTimeout(loadTransactions, 250);
  });

  txFilterStatus?.addEventListener('change', loadTransactions);
  txFilterSystem?.addEventListener('change', loadTransactions);
  txFilterType?.addEventListener('change', loadTransactions);
  txFilterMerchant?.addEventListener('change', loadTransactions);

  btnRefreshTx?.addEventListener('click', () => {
    loadTransactions();
    loadStats();
    showToast('Transactions refreshed', 'info');
  });

  // -------------------------------------------------------------
  // 5b. Merchants Management (System Owner / Admin Only)
  // -------------------------------------------------------------
  const modalAddMerchant = document.getElementById('modal-add-merchant');
  const btnOpenAddMerchant = document.getElementById('btn-open-add-merchant');
  const btnCloseAddMerchant = document.getElementById('btn-close-add-merchant');
  const formAddMerchant = document.getElementById('merchant-add-form');
  const addMerchantErrorBox = document.getElementById('add-merchant-error-box');
  const btnSubmitAddMerchant = document.getElementById('btn-submit-add-merchant');
  const merchantsTableBody = document.getElementById('merchants-table-body');
  const merchantsCountNav = document.getElementById('merchants-count');
  const cardTotalMerchants = document.getElementById('card-total-merchants');
  const cardActiveMerchants = document.getElementById('card-active-merchants');
  const merchantsTableCount = document.getElementById('merchants-table-count');
  const btnRefreshMerchants = document.getElementById('btn-refresh-merchants');

  function openAddMerchantModal() {
    modalAddMerchant?.classList.remove('hidden');
    addMerchantErrorBox?.classList.add('hidden');
    if (addMerchantErrorBox) addMerchantErrorBox.textContent = '';
  }

  function closeAddMerchantModal() {
    modalAddMerchant?.classList.add('hidden');
  }

  btnOpenAddMerchant?.addEventListener('click', openAddMerchantModal);
  btnCloseAddMerchant?.addEventListener('click', closeAddMerchantModal);
  btnRefreshMerchants?.addEventListener('click', loadMerchants);

  modalAddMerchant?.addEventListener('click', (e) => {
    if (e.target === modalAddMerchant) closeAddMerchantModal();
  });

  async function loadMerchants() {
    if (!auth.token || auth.user?.role !== 'admin') return;

    try {
      const res = await fetch('/api/merchants', {
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const merchants = data.merchants || [];
      const activeCount = data.active_count ?? merchants.filter((m) => m.is_active).length;

      if (merchantsCountNav) merchantsCountNav.textContent = merchants.length;
      if (cardTotalMerchants) cardTotalMerchants.textContent = merchants.length;
      if (cardActiveMerchants) cardActiveMerchants.textContent = activeCount;
      if (merchantsTableCount) merchantsTableCount.textContent = `Showing ${merchants.length} registered merchant accounts`;

      renderMerchantsTable(merchants);
      updateMerchantFilterOptions(merchants);
    } catch {
      if (merchantsTableBody) {
        merchantsTableBody.innerHTML = `<tr><td colspan="8" class="table-empty">Error loading merchants.</td></tr>`;
      }
    }
  }

  function updateMerchantFilterOptions(merchants) {
    if (!txFilterMerchant) return;
    const currentVal = txFilterMerchant.value;
    const options = [
      '<option value="All">All Stores (Platform View)</option>',
      ...merchants.map((m) => `<option value="${m.id}">${m.merchant_name} (${m.name})</option>`),
    ];
    txFilterMerchant.innerHTML = options.join('');
    if (currentVal && txFilterMerchant.querySelector(`option[value="${currentVal}"]`)) {
      txFilterMerchant.value = currentVal;
    }
  }

  function renderMerchantsTable(merchants) {
    if (!merchantsTableBody) return;

    if (merchants.length === 0) {
      merchantsTableBody.innerHTML = `<tr><td colspan="8" class="table-empty">No merchants found. Click "Onboard New Merchant" to create one.</td></tr>`;
      return;
    }

    merchantsTableBody.innerHTML = merchants
      .map((m) => {
        const dateStr = new Date(m.created_at * 1000).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });

        const isOwner = m.role === 'admin';
        const roleBadge = isOwner
          ? `<span class="badge-role owner">👑 System Owner</span>`
          : `<span class="badge-role store">🏬 Merchant Store</span>`;

        const statusBadge = m.is_active
          ? `<span class="badge-pill success"><span class="status-pulse-dot small"></span> Active</span>`
          : `<span class="badge-pill failed">Suspended</span>`;

        const volumeEtb = (m.total_volume_etb || 0).toLocaleString();
        const txCount = m.total_transactions || 0;

        const actionButtons = isOwner
          ? `<span class="text-muted text-xs">Primary Admin</span>`
          : `
            <div class="table-actions-row">
              <button type="button" class="btn-sm-action btn-toggle-merchant ${m.is_active ? 'btn-action-suspend' : 'btn-action-activate'}" data-id="${m.id}" data-active="${m.is_active}">
                ${m.is_active ? '⏸ Suspend' : '▶ Activate'}
              </button>
              <button type="button" class="btn-sm-action btn-filter-store" data-id="${m.id}" title="Filter ledger by this store">
                📊 Orders
              </button>
            </div>
          `;

        return `
          <tr>
            <td>
              <div class="merchant-cell-name">
                <span class="store-brand">${m.merchant_name}</span>
                <span class="store-stats-sub">${txCount} orders &bull; ${volumeEtb} ETB</span>
              </div>
            </td>
            <td><strong>${m.name}</strong></td>
            <td><code>${m.email}</code></td>
            <td>${roleBadge}</td>
            <td><code class="code-xs">${m.id}</code></td>
            <td>${statusBadge}</td>
            <td><small>${dateStr}</small></td>
            <td>${actionButtons}</td>
          </tr>
        `;
      })
      .join('');

    // Wire toggle status buttons
    document.querySelectorAll('.btn-toggle-merchant').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const currentActive = btn.getAttribute('data-active') === '1';
        const newStatus = !currentActive;

        btn.disabled = true;
        try {
          const res = await fetch(`/api/merchants/${id}/status`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${auth.token}`,
            },
            body: JSON.stringify({ is_active: newStatus }),
          });

          const data = await res.json();
          if (res.ok && data.success) {
            showToast(data.message || 'Merchant status updated', 'success');
            loadMerchants();
          } else {
            showToast(data.message || 'Failed to update merchant status', 'error');
          }
        } catch {
          showToast('Network error while updating merchant status', 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Wire filter store buttons
    document.querySelectorAll('.btn-filter-store').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (txFilterMerchant) {
          txFilterMerchant.value = id;
        }
        switchTab('transactions');
      });
    });
  }

  // Handle Add Merchant Form
  formAddMerchant?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const merchant_name = document.getElementById('new-merchant-business')?.value.trim();
    const name = document.getElementById('new-merchant-name')?.value.trim();
    const email = document.getElementById('new-merchant-email')?.value.trim();
    const password = document.getElementById('new-merchant-password')?.value.trim();

    if (!merchant_name || !name || !email || !password) {
      if (addMerchantErrorBox) {
        addMerchantErrorBox.textContent = 'Please fill out all fields.';
        addMerchantErrorBox.classList.remove('hidden');
      }
      return;
    }

    btnSubmitAddMerchant.disabled = true;
    const btnText = btnSubmitAddMerchant.querySelector('.btn-text');
    const btnSpinner = btnSubmitAddMerchant.querySelector('.btn-spinner');
    if (btnText) btnText.textContent = 'Registering...';
    if (btnSpinner) btnSpinner.classList.remove('hidden');
    addMerchantErrorBox?.classList.add('hidden');

    try {
      const res = await fetch('/api/merchants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ merchant_name, name, email, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (addMerchantErrorBox) {
          addMerchantErrorBox.textContent = data.message || 'Failed to create merchant.';
          addMerchantErrorBox.classList.remove('hidden');
        }
        return;
      }

      showToast(`Merchant '${merchant_name}' registered successfully!`, 'success');
      formAddMerchant.reset();
      closeAddMerchantModal();
      loadMerchants();
    } catch {
      if (addMerchantErrorBox) {
        addMerchantErrorBox.textContent = 'Network error while registering merchant.';
        addMerchantErrorBox.classList.remove('hidden');
      }
    } finally {
      btnSubmitAddMerchant.disabled = false;
      if (btnText) btnText.textContent = 'Register & Provision Store';
      if (btnSpinner) btnSpinner.classList.add('hidden');
    }
  });

  // -------------------------------------------------------------
  // 6. Transaction Details Modal
  // -------------------------------------------------------------
  const modalTxDetail = document.getElementById('modal-tx-detail');
  const btnCloseTxModal = document.getElementById('btn-close-tx-modal');
  const btnModalCloseFoot = document.getElementById('btn-modal-close-foot');
  const btnModalCopyJson = document.getElementById('btn-modal-copy-json');

  const modalTxOrderId = document.getElementById('tx-modal-order-id');
  const modalTxStatusBadge = document.getElementById('tx-modal-status-badge');
  const modalTxAmount = document.getElementById('tx-modal-amount');
  const modalTxSystem = document.getElementById('tx-modal-system');
  const modalTxType = document.getElementById('tx-modal-type');
  const modalTxCustomerPhone = document.getElementById('tx-modal-customer-phone');
  const modalTxReceiverPhone = document.getElementById('tx-modal-receiver-phone');
  const modalTxCreated = document.getElementById('tx-modal-created');

  const modalCbeBox = document.getElementById('tx-modal-cbe-box');
  const modalUssdStr = document.getElementById('tx-modal-ussd-str');
  const modalQrWrap = document.getElementById('tx-modal-qr-wrap');
  const modalQrImg = document.getElementById('tx-modal-qr-img');

  const modalSimBar = document.getElementById('tx-modal-sim-bar');
  const btnModalSimSuccess = document.getElementById('btn-modal-sim-success');
  const btnModalSimFail = document.getElementById('btn-modal-sim-fail');
  const modalWebhookList = document.getElementById('tx-modal-webhook-list');

  function closeTxDetailModal() {
    modalTxDetail.classList.add('hidden');
    currentModalTxData = null;
  }

  btnCloseTxModal?.addEventListener('click', closeTxDetailModal);
  btnModalCloseFoot?.addEventListener('click', closeTxDetailModal);
  modalTxDetail?.addEventListener('click', (e) => {
    if (e.target === modalTxDetail) closeTxDetailModal();
  });

  async function openTransactionDetailModal(orderId) {
    try {
      const headers = auth.token ? { Authorization: `Bearer ${auth.token}` } : {};
      const res = await fetch(`/api/transactions/${orderId}`, { headers });
      const data = await res.json();

      if (!res.ok || !data.success) {
        showToast('Failed to fetch transaction details', 'error');
        return;
      }

      currentModalTxData = data;
      const tx = data.transaction;
      const webhooks = data.webhook_history || [];

      modalTxOrderId.textContent = tx.order_id;
      modalTxAmount.textContent = `${tx.amount.toLocaleString()} ETB`;
      modalTxSystem.textContent = tx.payment_system;
      modalTxType.textContent = tx.type.toUpperCase();
      modalTxCustomerPhone.textContent = tx.phone_number || 'N/A';
      modalTxReceiverPhone.textContent = tx.receiver_phone_number || 'N/A';

      const dateStr = new Date(tx.created_at * 1000).toLocaleString();
      modalTxCreated.textContent = dateStr;

      const statusClass =
        tx.status === 'Success' ? 'success' : tx.status === 'Pending' ? 'pending' : 'failed';
      modalTxStatusBadge.className = `tx-status-pill ${statusClass}`;
      modalTxStatusBadge.textContent = tx.status;

      // CBE Birr Details
      if (tx.payment_system.includes('cbebirr') || tx.ussd_code || tx.qr_data_url) {
        modalCbeBox.classList.remove('hidden');
        if (modalUssdStr) modalUssdStr.textContent = tx.ussd_code || '*847#';
        if (tx.qr_data_url) {
          modalQrImg.src = tx.qr_data_url;
          modalQrWrap.classList.remove('hidden');
        } else {
          modalQrWrap.classList.add('hidden');
        }
      } else {
        modalCbeBox.classList.add('hidden');
      }

      // Simulation Bar (show inside modal only if pending and user authenticated)
      if (tx.status === 'Pending' && auth.token) {
        modalSimBar.classList.remove('hidden');
      } else {
        modalSimBar.classList.add('hidden');
      }

      // Webhook History
      if (webhooks.length === 0) {
        modalWebhookList.innerHTML = `<p class="text-muted">No webhook received for this order yet.</p>`;
      } else {
        modalWebhookList.innerHTML = webhooks
          .map((hook) => {
            const hDate = new Date(hook.received_at * 1000).toLocaleTimeString();
            return `
              <div class="webhook-mini-item" style="padding:8px 0; border-bottom:1px solid var(--border-subtle)">
                <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                  <strong style="color:var(--accent-primary)">POST /api/webhook/postback</strong>
                  <span style="color:${hook.signature_valid ? 'var(--color-success)' : 'var(--color-danger)'}">
                    ${hook.signature_valid ? '✓ SHA1-MD5 Valid' : '✗ Invalid'}
                  </span>
                </div>
                <div style="font-size:11px; color:var(--text-muted)">
                  Time: ${hDate} &bull; Signature: <code>${hook.signature.substring(0, 16)}...</code>
                </div>
              </div>
            `;
          })
          .join('');
      }

      modalTxDetail.classList.remove('hidden');
    } catch {
      showToast('Error loading transaction details', 'error');
    }
  }

  btnModalCopyJson?.addEventListener('click', () => {
    if (!currentModalTxData) return;
    navigator.clipboard.writeText(JSON.stringify(currentModalTxData, null, 2));
    showToast('Transaction JSON copied to clipboard!', 'info');
  });

  btnModalSimSuccess?.addEventListener('click', async () => {
    if (!currentModalTxData?.transaction?.order_id) return;
    await simulateWebhook(currentModalTxData.transaction.order_id, 'Success');
    openTransactionDetailModal(currentModalTxData.transaction.order_id);
    loadTransactions();
    loadStats();
  });

  btnModalSimFail?.addEventListener('click', async () => {
    if (!currentModalTxData?.transaction?.order_id) return;
    await simulateWebhook(currentModalTxData.transaction.order_id, 'Failed');
    openTransactionDetailModal(currentModalTxData.transaction.order_id);
    loadTransactions();
    loadStats();
  });

  // -------------------------------------------------------------
  // 7. Direct Deposit Form & Customer Checkout
  // -------------------------------------------------------------
  const directForm = document.getElementById('direct-deposit-form');
  const amountInput = document.getElementById('deposit-amount');
  const phoneInput = document.getElementById('deposit-phone');
  const presetButtons = document.querySelectorAll('.btn-preset');
  const methodOptions = document.querySelectorAll('.method-option[data-method]');
  const submitBtn = document.getElementById('btn-submit-deposit');
  const submitBtnText = submitBtn?.querySelector('.btn-text');

  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const amount = btn.getAttribute('data-amount');
      if (amountInput) {
        amountInput.value = amount;
        updateSubmitButtonText();
      }
    });
  });

  amountInput?.addEventListener('input', () => {
    presetButtons.forEach((b) => b.classList.remove('active'));
    updateSubmitButtonText();
  });

  function updateSubmitButtonText() {
    if (!submitBtnText) return;
    const val = amountInput ? amountInput.value : 0;
    submitBtnText.textContent = `Pay ${val} ETB`;
  }

  methodOptions.forEach((opt) => {
    opt.addEventListener('click', () => {
      methodOptions.forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      const radio = opt.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;

      const method = opt.getAttribute('data-method');
      const hint = document.getElementById('phone-validation-hint');
      if (hint) {
        if (method === 'telebirr_fast_p2p') {
          hint.textContent = 'Format: 9 digits starting with 9 (e.g. 0912345678 or 912345678)';
        } else {
          hint.textContent = 'Format: CBE Birr mobile number (e.g. 0912345678 or 912345678)';
        }
      }
    });
  });

  // Direct Deposit Submission
  directForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!auth.token || !auth.user?.id) {
      openLoginModal();
      showToast('Sign in before creating a payment request.', 'info');
      return;
    }

    const selectedRadio = document.querySelector('input[name="payment_system"]:checked');
    const selectedMethod = selectedRadio ? selectedRadio.value : 'telebirr_fast_p2p';
    const amount = parseInt(amountInput.value, 10);
    const phoneNumber = phoneInput.value.trim();

    if (!amount || amount <= 0) {
      showToast('Please enter a valid amount', 'error');
      return;
    }

    submitBtn.disabled = true;
    if (submitBtnText) submitBtnText.textContent = 'Connecting...';

    try {
      const res = await fetch('/api/deposit/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({
          amount,
          payment_system: selectedMethod,
          phone_number: phoneNumber,
          custom_user_id: auth.user.id,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        showToast(data.message || 'Deposit creation failed', 'error');
        submitBtn.disabled = false;
        updateSubmitButtonText();
        return;
      }

      showToast(`Payment request created! Order ID: ${data.order_id}`, 'success');
      currentOrderId = data.order_id;

      renderDirectDepositResult(data, amount, selectedMethod);
      startOrderPolling(data.order_id);

      if (auth.token) {
        loadTransactions();
        loadStats();
      }
    } catch {
      showToast('Network error while creating deposit', 'error');
    } finally {
      submitBtn.disabled = false;
      updateSubmitButtonText();
    }
  });

  function renderDirectDepositResult(data, amount, method) {
    document.getElementById('deposit-placeholder')?.classList.add('hidden');
    const activeBox = document.getElementById('deposit-active-box');
    activeBox?.classList.remove('hidden');

    const orderIdVal = document.getElementById('tx-order-id-val');
    const amountVal = document.getElementById('tx-amount-val');
    const methodVal = document.getElementById('tx-method-val');
    if (orderIdVal) orderIdVal.textContent = data.order_id;
    if (amountVal) amountVal.textContent = amount.toLocaleString();
    if (methodVal) methodVal.textContent = method;

    const statusBadge = document.getElementById('tx-status-badge');
    if (statusBadge) {
      statusBadge.className = 'tx-status-pill pending';
      statusBadge.innerHTML = '<span class="status-pulse-dot"></span> Pending Payment';
    }

    // QR Image
    const qrWrapper = document.getElementById('tx-qr-wrapper');
    const qrImg = document.getElementById('tx-qr-image');
    if (data.qr_data_url && qrImg && qrWrapper) {
      qrImg.src = data.qr_data_url;
      qrWrapper.classList.remove('hidden');
    } else if (qrWrapper) {
      qrWrapper.classList.add('hidden');
    }

    // Instructions & USSD button
    const instructionsText = document.getElementById('tx-instructions-text');
    const ussdBtn = document.getElementById('btn-launch-ussd');

    if (method === 'cbebirr_p2p') {
      if (instructionsText) {
        instructionsText.innerHTML = data.instructions ||
          `Dial <strong>*847#</strong> or scan QR code in CBE Mobile app to transfer <strong>${amount} ETB</strong>.`;
      }
      if (ussdBtn) {
        ussdBtn.classList.remove('hidden');
        ussdBtn.href = data.data?.paymentpage_url || 'tel:*847#';
      }
    } else {
      if (instructionsText) {
        instructionsText.innerHTML = data.instructions ||
          `Open Telebirr mobile app and transfer <strong>${amount} ETB</strong> to merchant receiver.`;
      }
      if (ussdBtn) ussdBtn.classList.add('hidden');
    }
  }

  // -------------------------------------------------------------
  // 8. Order Status Polling & Simulator
  // -------------------------------------------------------------
  function startOrderPolling(orderId) {
    if (orderPollingInterval) clearInterval(orderPollingInterval);

    orderPollingInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/order/status/${orderId}`);
        const data = await res.json();

        if (data.success && data.status) {
          const statusBadge = document.getElementById('tx-status-badge');
          if (data.status === 'Success') {
            if (statusBadge) {
              statusBadge.className = 'tx-status-pill success';
              statusBadge.textContent = 'Completed (Success)';
            }
            clearInterval(orderPollingInterval);
            if (auth.token) {
              loadTransactions();
              loadStats();
            }
          } else if (data.status === 'Failed' || data.status === 'Rejected') {
            if (statusBadge) {
              statusBadge.className = 'tx-status-pill failed';
              statusBadge.textContent = data.status;
            }
            clearInterval(orderPollingInterval);
            if (auth.token) {
              loadTransactions();
              loadStats();
            }
          }
        }
      } catch {
        // Ignore
      }
    }, 3000);
  }

  document.getElementById('btn-sim-success')?.addEventListener('click', async () => {
    if (!currentOrderId) {
      showToast('No active deposit order to simulate', 'error');
      return;
    }
    await simulateWebhook(currentOrderId, 'Success');
    if (auth.token) {
      loadTransactions();
      loadStats();
    }
  });

  document.getElementById('btn-sim-fail')?.addEventListener('click', async () => {
    if (!currentOrderId) {
      showToast('No active deposit order to simulate', 'error');
      return;
    }
    await simulateWebhook(currentOrderId, 'Failed');
    if (auth.token) {
      loadTransactions();
      loadStats();
    }
  });

  async function simulateWebhook(orderId, status) {
    try {
      const res = await fetch('/api/webhook/simulate-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: orderId, status }),
      });

      const data = await res.json();
      if (data.success) {
        showToast(`Postback dispatched with status: ${status}`, 'success');
      } else {
        showToast(data.error || 'Failed to dispatch postback', 'error');
      }
    } catch {
      showToast('Error sending simulation request', 'error');
    }
  }

  // -------------------------------------------------------------
  // 9. Hosted Payment Page Generator
  // -------------------------------------------------------------
  const hostedForm = document.getElementById('hosted-page-form');
  const btnSubmitHosted = document.getElementById('btn-submit-hosted');

  hostedForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const checkedSystems = Array.from(
      document.querySelectorAll('input[name="hosted_systems"]:checked')
    ).map((cb) => cb.value);

    const buttonsStr = document.getElementById('hosted-buttons').value;
    const buttons = buttonsStr
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));

    const language = document.getElementById('hosted-language').value;
    const returnUrl = document.getElementById('hosted-return-url').value;

    btnSubmitHosted.disabled = true;
    btnSubmitHosted.textContent = 'Generating link...';

    try {
      const res = await fetch('/api/deposit/hosted', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_systems: checkedSystems,
          buttons,
          language,
          return_url: returnUrl,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        showToast(data.message || 'Failed to generate hosted link', 'error');
        return;
      }

      showToast('Hosted link generated successfully!', 'success');

      document.getElementById('hosted-placeholder')?.classList.add('hidden');
      const activeBox = document.getElementById('hosted-active-box');
      activeBox?.classList.remove('hidden');

      const orderEl = document.getElementById('hosted-order-id-val');
      if (orderEl) orderEl.textContent = data.order_id || '-';
      const urlInput = document.getElementById('hosted-url-display');
      if (urlInput) urlInput.value = data.url || '';

      const openBtn = document.getElementById('btn-open-hosted');
      if (openBtn) openBtn.href = data.url || '#';

      if (auth.token) {
        loadTransactions();
        loadStats();
      }
    } catch {
      showToast('Network error while generating hosted link', 'error');
    } finally {
      btnSubmitHosted.disabled = false;
      btnSubmitHosted.textContent = 'Generate Hosted Gateway Link';
    }
  });

  document.getElementById('btn-copy-hosted-url')?.addEventListener('click', () => {
    const url = document.getElementById('hosted-url-display')?.value;
    if (url) {
      navigator.clipboard.writeText(url);
      showToast('Checkout link copied to clipboard!', 'info');
    }
  });

  window.simulateReturn = function (status) {
    showToast(`Simulated customer return with status=${status}`, 'info');
  };

  // -------------------------------------------------------------
  // 10. Payouts (Withdrawals) Form (Authenticated Only)
  // -------------------------------------------------------------
  const payoutForm = document.getElementById('payout-form');
  const payoutAmountInput = document.getElementById('payout-amount');
  const payoutPhoneInput = document.getElementById('payout-phone');
  const payoutMethodOptions = document.querySelectorAll('.method-option[data-payout-method]');
  const submitPayoutBtn = document.getElementById('btn-submit-payout');

  payoutMethodOptions.forEach((opt) => {
    opt.addEventListener('click', () => {
      payoutMethodOptions.forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      const radio = opt.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    });
  });

  payoutAmountInput?.addEventListener('input', () => {
    if (!submitPayoutBtn) return;
    const val = payoutAmountInput.value || 0;
    submitPayoutBtn.textContent = `Send Instant Payout (${val} ETB)`;
  });

  payoutForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const selectedRadio = document.querySelector('input[name="payout_system"]:checked');
    const selectedMethod = selectedRadio ? selectedRadio.value : 'telebirr_fast_p2p';
    const amount = parseInt(payoutAmountInput.value, 10);
    const phoneNumber = payoutPhoneInput.value.trim();

    submitPayoutBtn.disabled = true;
    submitPayoutBtn.textContent = 'Processing Payout...';

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;

      const res = await fetch('/api/payout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          amount,
          payment_system: selectedMethod,
          phone_number: phoneNumber,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        showToast(data.message || 'Payout request failed', 'error');
        return;
      }

      showToast(`Payout initiated! Order ID: ${data.order_id}`, 'success');
      currentPayoutOrderId = data.order_id;

      document.getElementById('payout-placeholder')?.classList.add('hidden');
      const activeBox = document.getElementById('payout-active-box');
      activeBox?.classList.remove('hidden');

      const orderEl = document.getElementById('payout-order-id-val');
      const amountEl = document.getElementById('payout-amount-val');
      const methodEl = document.getElementById('payout-method-val');
      const recipientEl = document.getElementById('payout-recipient-val');

      if (orderEl) orderEl.textContent = data.order_id;
      if (amountEl) amountEl.textContent = amount;
      if (methodEl) methodEl.textContent = selectedMethod;
      if (recipientEl) recipientEl.textContent = phoneNumber;

      const badge = document.getElementById('payout-status-badge');
      if (badge) {
        badge.className = 'tx-status-pill pending';
        badge.textContent = 'Pending Settlement';
      }

      loadTransactions();
      loadStats();
    } catch {
      showToast('Network error processing payout', 'error');
    } finally {
      submitPayoutBtn.disabled = false;
      submitPayoutBtn.textContent = `Send Instant Payout (${payoutAmountInput.value} ETB)`;
    }
  });

  document.getElementById('btn-sim-payout-success')?.addEventListener('click', async () => {
    if (!currentPayoutOrderId) {
      showToast('No active payout order to simulate', 'error');
      return;
    }
    await simulateWebhook(currentPayoutOrderId, 'Success');
    const badge = document.getElementById('payout-status-badge');
    if (badge) {
      badge.className = 'tx-status-pill success';
      badge.textContent = 'Completed';
    }
    loadTransactions();
    loadStats();
  });

  document.getElementById('btn-sim-payout-fail')?.addEventListener('click', async () => {
    if (!currentPayoutOrderId) {
      showToast('No active payout order to simulate', 'error');
      return;
    }
    await simulateWebhook(currentPayoutOrderId, 'Failed');
    const badge = document.getElementById('payout-status-badge');
    if (badge) {
      badge.className = 'tx-status-pill failed';
      badge.textContent = 'Failed';
    }
    loadTransactions();
    loadStats();
  });

  // -------------------------------------------------------------
  // 11. Webhook Feed Rendering (Authenticated Only)
  // -------------------------------------------------------------
  function renderWebhooksFeed(logs) {
    const feed = document.getElementById('webhook-feed');
    if (!feed) return;

    if (!logs || logs.length === 0) {
      feed.innerHTML = `
        <div class="empty-state">
          <svg width="40" height="40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p>No postbacks received yet. Initiate a transaction and complete payment to inspect incoming signed payloads.</p>
        </div>
      `;
      return;
    }

    feed.innerHTML = logs
      .map((log) => {
        const dateStr = new Date(log.received_at * 1000).toLocaleTimeString();
        const txList = log.transactions || [];
        const txStatus = txList[0]?.status || 'Unknown';
        const txOrder = txList[0]?.order_id || '-';
        const txAmount = txList[0]?.amount || 0;
        const txSystem = txList[0]?.payment_system || '-';

        return `
          <div class="webhook-item">
            <div class="hook-header">
              <span class="hook-badge ${log.signature_valid ? 'valid' : 'invalid'}">
                ${log.signature_valid ? '✓ SHA1-MD5 Valid' : '✗ Invalid Signature'}
              </span>
              <span class="hook-time">${dateStr}</span>
            </div>

            <div class="hook-details-grid">
              <div class="hook-detail-item">
                <span>Order ID:</span>
                <strong>${txOrder}</strong>
              </div>
              <div class="hook-detail-item">
                <span>Status:</span>
                <strong>${txStatus}</strong>
              </div>
              <div class="hook-detail-item">
                <span>Amount:</span>
                <strong>${txAmount} ETB</strong>
              </div>
              <div class="hook-detail-item">
                <span>System:</span>
                <strong>${txSystem}</strong>
              </div>
            </div>

            <pre class="hook-raw-json"><code>${JSON.stringify(log.raw_body, null, 2)}</code></pre>
          </div>
        `;
      })
      .join('');
  }

  // -------------------------------------------------------------
  // 12. Toast Notifications
  // -------------------------------------------------------------
  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  // -------------------------------------------------------------
  // Initial Boot
  // -------------------------------------------------------------
  checkSession();
});
