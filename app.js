/* Financial Automate - Main Application Controller */
(function (global) {
  'use strict';

  const DATA = global.FA_DATA;
  const PARSER = global.FA_PARSER;
  const CHARTS = global.FA_CHARTS;
  const STORE = global.FA_STORE;

  let state = STORE.loadState();
  let activeTab = 'overview';
  let txMethodFilter = 'all';
  let txCategoryFilter = 'all';
  let txSearchQuery = '';
  let lastSyncedWebhookCount = 0;
  let pendingImportPayload = null;

  function $(id) {
    return document.getElementById(id);
  }

  function formatRm(val) {
    return CHARTS.formatRm(val);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatMonthLabel(monthKey) {
    const parts = monthKey.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const d = new Date(year, month, 1);
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  function shiftMonth(monthKey, delta) {
    const parts = monthKey.split('-');
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1 + delta, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return y + '-' + m;
  }

  function formatTxDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short' }) + ' · ' +
      d.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' });
  }

  function showToast(message) {
    const container = $('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }, 3200);
  }

  function applyPrivacyClass() {
    const btn = $('privacyToggleBtn');
    if (btn) btn.classList.toggle('is-active', state.privacyMode);
    document.querySelectorAll('.privacy-target').forEach(function (el) {
      el.classList.toggle('privacy-blur', state.privacyMode);
    });
  }

 function switchTab(tabName) {
    activeTab = tabName;
    if ($('currentViewLabel')) {
      $('currentViewLabel').textContent = VIEW_LABELS[tabName] || 'Overview';
    }
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      const isMatch = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('is-active', isMatch);
      if (btn.getAttribute('role') === 'menuitemradio') {
        btn.setAttribute('aria-checked', isMatch ? 'true' : 'false');
      }
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('is-active', panel.id === 'tab-' + tabName);
    });
    closePopovers();
    render();
  }

  function getLocalIsoNow() {
    const d = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function addTransaction(txData) {
    const tx = {
      id: 'tx-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      date: txData.date || getLocalIsoNow(),
      merchant: txData.merchant || 'Merchant',
      amount: Number((Number(txData.amount) || 0).toFixed(2)),
      category: txData.category || 'dining',
      method: txData.method || 'manual',
      source: txData.source || 'Manual Entry',
      note: txData.note || ''
    };
    if (txData.ref) {
      tx.ref = String(txData.ref).trim();
    }
    state.transactions.unshift(tx);
    state.selectedMonth = tx.date.slice(0, 7);
    STORE.saveState(state);
    render();
    return tx;
  }

  function recordAutomatedTransaction(txData, labelPrefix) {
    if (!txData) return null;
    const normalizedMethod = PARSER.normalizePaymentMethod(txData.method || txData.channel) ||
      PARSER.detectPaymentMethod((txData.merchant || '') + ' ' + (txData.note || ''));
    const pm = getMethodObj(normalizedMethod);

    if (normalizedMethod !== 'manual' && state.autoCaptureEnabled[normalizedMethod] === false) {
      showToast(pm.name + ' auto-capture is paused. Enable it in Auto-Capture.');
      return null;
    }

    const candidate = Object.assign({}, txData, {
      method: normalizedMethod,
      category: txData.category || PARSER.detectCategory(txData.merchant, txData.note || ''),
      source: txData.source || ('Auto · ' + pm.short)
    });

    if (STORE.isDuplicateTransaction(state, candidate)) {
      return null;
    }

    const saved = addTransaction(candidate);
    showToast((labelPrefix || 'Auto-logged') + ': ' + formatRm(saved.amount) + ' at ' + saved.merchant + ' (' + pm.short + ')');
    return saved;
  }

  function updateTransaction(id, updates) {
    const idx = state.transactions.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return;
    state.transactions[idx] = Object.assign({}, state.transactions[idx], updates);
    STORE.saveState(state);
    render();
  }

  function deleteTransaction(id) {
    state.transactions = state.transactions.filter(function (t) { return t.id !== id; });
    STORE.saveState(state);
    render();
    showToast('Transaction removed');
  }
  
  function getCategoryObj(id) {
    return DATA.CATEGORIES.find(function (c) { return c.id === id; }) || DATA.CATEGORIES[0];
  }

  function getMethodObj(id) {
    return DATA.PAYMENT_METHODS.find(function (m) { return m.id === id; }) || DATA.PAYMENT_METHODS[3];
  }

  function renderTxRow(tx, allowActions) {
    const cat = getCategoryObj(tx.category);
    const pm = getMethodObj(tx.method);
    const initial = escapeHtml((tx.merchant || '?').charAt(0).toUpperCase());

    const actionsHtml = allowActions
      ? '<div class="tx-actions">' +
        '  <button class="icon-btn" data-edit-tx="' + escapeHtml(tx.id) + '" title="Edit">' +
        '    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 3.5a2.1 2.1 0 0 1 3 3L7 16l-4 1 1-4 9.5-9.5Z"/></svg>' +
        '  </button>' +
        '  <button class="icon-btn" data-delete-tx="' + escapeHtml(tx.id) + '" title="Delete">' +
        '    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/></svg>' +
        '  </button>' +
        '</div>'
      : '';

    return (
      '<div class="tx-row">' +
      '  <div class="tx-left">' +
      '    <div class="tx-avatar" style="background:' + cat.soft + ';color:' + cat.color + '">' + initial + '</div>' +
      '    <div class="tx-main">' +
      '      <div class="tx-merchant">' + escapeHtml(tx.merchant) + '</div>' +
      '      <div class="tx-meta">' +
      '        <span class="method-badge" style="background:' + pm.badgeBg + ';color:' + pm.badgeText + '">' + escapeHtml(pm.short) + '</span>' +
      '        <span>' + escapeHtml(cat.name) + '</span>' +
      '        <span>·</span>' +
      '        <span>' + escapeHtml(formatTxDate(tx.date)) + '</span>' +
      (tx.note ? '<span>· ' + escapeHtml(tx.note) + '</span>' : '') +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="tx-right">' +
      '    <span class="tx-amount privacy-target">-' + formatRm(tx.amount) + '</span>' +
      actionsHtml +
      '  </div>' +
      '</div>'
    );
  }

  function renderOverview(analytics) {
    // Hero Balance Card
    const balEl = $('heroBalanceValue');
    balEl.textContent = formatRm(analytics.remainingBudget);
    balEl.style.color = analytics.remainingBudget < 0 ? 'var(--apple-red)' : 'var(--text-primary)';

    const pill = $('heroStatusPill');
    const bar = $('heroProgressBar');
    const pct = Math.min(100, Math.max(0, analytics.budgetUsedPct));
    bar.style.width = pct.toFixed(1) + '%';
    bar.classList.remove('is-warn', 'is-over');
    pill.classList.remove('status-good', 'status-warn', 'status-over');

    if (analytics.remainingBudget < 0) {
      pill.textContent = 'Over Budget';
      pill.classList.add('status-over');
      bar.classList.add('is-over');
    } else if (analytics.budgetUsedPct >= 80) {
      pill.textContent = analytics.budgetUsedPct.toFixed(0) + '% Used · Tight';
      pill.classList.add('status-warn');
      bar.classList.add('is-warn');
    } else {
      const daysTxt = analytics.daysRemaining > 0 ? (' · ' + analytics.daysRemaining + 'd left') : '';
      pill.textContent = 'On Track' + daysTxt;
      pill.classList.add('status-good');
    }

    $('heroAllocatedValue').textContent = formatRm(analytics.budgetCfg.totalBudget);
    $('heroSpentValue').textContent = formatRm(analytics.totalSpent);
    $('heroDailySafeValue').textContent = analytics.daysRemaining > 0
      ? (formatRm(analytics.dailySafeSpend) + '/day')
      : 'Month Ended';

    // Salary Summary Card
    $('heroNetSalaryValue').textContent = formatRm(analytics.salary.netTakeHome);
    $('wfGross').textContent = formatRm(analytics.salary.gross);
    $('wfMandatory').textContent = '-' + formatRm(analytics.salary.mandatoryTotal);
    $('wfCommitments').textContent = '-' + formatRm(analytics.salary.commitmentsTotal);
    $('wfPlannedSavings').textContent = formatRm(analytics.plannedSavings);
    $('wfPlannedSavings').style.color = analytics.plannedSavings < 0 ? 'var(--apple-red)' : 'var(--apple-green)';

    // Rails Mini List
    const railsList = $('overviewRailsList');
    const mainRails = analytics.methodStats.filter(function (m) { return m.id !== 'manual'; });
    railsList.innerHTML = mainRails.map(function (m) {
      const active = state.autoCaptureEnabled[m.id] !== false;
      return (
        '<div class="rail-mini-item">' +
        '  <div class="rail-mini-left">' +
        '    <span class="rail-dot" style="background:' + m.accent + '"></span>' +
        '    <div>' +
        '      <div class="rail-mini-name">' + escapeHtml(m.name) + '</div>' +
        '      <div class="rail-mini-count">' + m.count + ' tx · ' + (active ? 'Auto-sync on' : 'Paused') + '</div>' +
        '    </div>' +
        '  </div>' +
        '  <div class="rail-mini-amt privacy-target">' + formatRm(m.spent) + '</div>' +
        '</div>'
      );
    }).join('');

    // Donut & Category Breakdown
    CHARTS.renderDonutChart($('donutChartContainer'), analytics.categoryStats, analytics.totalSpent, state.privacyMode);

    const catListEl = $('categoryBreakdownList');
    catListEl.innerHTML = analytics.categoryStats.map(function (cat) {
      const capPct = Math.min(100, cat.capPct);
      const barColor = cat.capPct > 100 ? '#FF3B30' : (cat.capPct > 85 ? '#FF9F0A' : cat.color);
      return (
        '<div class="cat-row">' +
        '  <div class="cat-row-top">' +
        '    <span class="cat-row-name">' +
        '      <span class="cat-dot" style="background:' + cat.color + '"></span>' +
        '      <span>' + escapeHtml(cat.name) + '</span>' +
        '    </span>' +
        '    <span class="cat-row-nums">' +
        '      <span class="cat-row-spent num privacy-target">' + formatRm(cat.spent) + '</span>' +
        '      <span class="cat-row-cap privacy-target">/ ' + formatRm(cat.allocated) + '</span>' +
        '    </span>' +
        '  </div>' +
        '  <div class="cat-bar-track">' +
        '    <div class="cat-bar-fill" style="width:' + capPct.toFixed(1) + '%;background:' + barColor + '"></div>' +
        '  </div>' +
        '</div>'
      );
    }).join('');

    // Daily Chart & Rail Share Bar
    $('dailyTxCountBadge').textContent = analytics.transactions.length + ' transaction' + (analytics.transactions.length === 1 ? '' : 's');
    CHARTS.renderDailyChart(
      $('dailyChartContainer'),
      analytics.dailyTotals,
      analytics.budgetCfg.totalBudget,
      analytics.daysInMonth,
      analytics.monthKey,
      state.privacyMode
    );

    const autoSpent = analytics.methodStats
      .filter(function (m) { return m.id !== 'manual'; })
      .reduce(function (s, m) { return s + m.spent; }, 0);
    const autoPct = analytics.totalSpent > 0 ? Math.round((autoSpent / analytics.totalSpent) * 100) : 0;
    $('railShareSummary').textContent = autoPct + '% via Apple/Samsung/DuitNow';

    $('railShareBar').innerHTML = analytics.methodStats
      .filter(function (m) { return m.spent > 0; })
      .map(function (m) {
        return '<div class="stacked-segment" style="width:' + m.sharePct.toFixed(1) + '%;background:' + m.accent + '" title="' + m.name + ': ' + formatRm(m.spent) + '"></div>';
      }).join('');

    $('railShareLegend').innerHTML = analytics.methodStats
      .filter(function (m) { return m.spent > 0; })
      .map(function (m) {
        return (
          '<span class="legend-item">' +
          '  <span class="rail-dot" style="background:' + m.accent + '"></span>' +
          '  <span>' + escapeHtml(m.short) + ' (' + m.sharePct.toFixed(0) + '%)</span>' +
          '</span>'
        );
      }).join('') || '<span class="muted-text">No spending recorded this month yet.</span>';

    // Recent Transactions
    const recentEl = $('recentTransactionsList');
    const recentTxs = analytics.transactions.slice(0, 6);
    recentEl.innerHTML = recentTxs.length
      ? recentTxs.map(function (t) { return renderTxRow(t, false); }).join('')
      : '<div class="empty-state">No transactions in ' + formatMonthLabel(analytics.monthKey) + '. Tap “Log / Parse” or simulate a tap above.</div>';
  }

  function renderTransactionsTab(analytics) {
    const resetBtn = $('resetMonthTxBtn');
    if (resetBtn) {
      const hasTxs = analytics.transactions.length > 0;
      resetBtn.disabled = !hasTxs;
      resetBtn.textContent = 'Reset ' + formatMonthLabel(state.selectedMonth);
    }

    const q = txSearchQuery.trim().toLowerCase();
    const filtered = analytics.transactions.filter(function (t) {
      if (txMethodFilter !== 'all' && t.method !== txMethodFilter) return false;
      if (txCategoryFilter !== 'all' && t.category !== txCategoryFilter) return false;
      if (q) {
        const hay = (t.merchant + ' ' + t.note + ' ' + t.source).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    const listEl = $('fullTransactionsList');
    listEl.innerHTML = filtered.length
      ? filtered.map(function (t) { return renderTxRow(t, true); }).join('')
      : '<div class="empty-state">No matching transactions for the selected filters.</div>';
  }

  function renderAutoCaptureTab() {
    document.querySelectorAll('[data-channel-toggle]').forEach(function (chk) {
      const ch = chk.getAttribute('data-channel-toggle');
      chk.checked = state.autoCaptureEnabled[ch] !== false;
    });
  }

  function renderSalaryAndBudgetsTab(analytics) {
    const p = state.payroll;
    const s = analytics.salary;

    $('grossSalaryInput').value = p.grossSalary;
    $('epfEnabledInput').checked = p.epfEnabled;
    $('epfRateInput').value = p.epfRate;
    $('epfRateInput').disabled = !p.epfEnabled;
    $('employerEpfHint').textContent = 'Employer contributes ' + (p.employerEpfRate || 13) + '% (' + formatRm(s.employerEpf) + ') separately';
    $('epfAmountPreview').textContent = '-' + formatRm(s.epf);

    $('socsoEnabledInput').checked = p.socsoEnabled;
    $('socsoAutoInput').checked = p.socsoAuto;
    $('socsoCustomInput').value = p.socsoAuto ? s.socso : p.socsoCustom;
    $('socsoCustomInput').disabled = !p.socsoEnabled || p.socsoAuto;
    $('socsoAmountPreview').textContent = '-' + formatRm(s.socso);

    $('eisEnabledInput').checked = p.eisEnabled;
    $('eisAutoInput').checked = p.eisAuto;
    $('eisCustomInput').value = p.eisAuto ? s.eis : p.eisCustom;
    $('eisCustomInput').disabled = !p.eisEnabled || p.eisAuto;
    $('eisAmountPreview').textContent = '-' + formatRm(s.eis);

    $('pcbEnabledInput').checked = p.pcbEnabled;
    $('pcbAmountInput').value = p.pcbAmount;
    $('pcbAmountInput').disabled = !p.pcbEnabled;
    $('pcbAmountPreview').textContent = '-' + formatRm(s.pcb);

    // Commitments list
    const commList = $('commitmentsList');
    commList.innerHTML = (p.commitments || []).map(function (c) {
      return (
        '<div class="commitment-item" data-commitment-id="' + escapeHtml(c.id) + '">' +
        '  <input type="checkbox" class="commitment-toggle" ' + (c.enabled !== false ? 'checked' : '') + ' />' +
        '  <input type="text" class="commitment-name-input" value="' + escapeHtml(c.name) + '" placeholder="Commitment name" />' +
        '  <input type="number" min="0" step="10" class="apple-input-sm commitment-amt-input" value="' + Number(c.amount || 0) + '" />' +
        '  <button type="button" class="icon-btn commitment-remove" title="Remove">' +
        '    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5 5 15"/></svg>' +
        '  </button>' +
        '</div>'
      );
    }).join('');

    // Dark Waterfall Summary
    $('salarySummaryCard').innerHTML =
      '<div class="wf-row"><span>Gross Monthly Salary</span><span class="num privacy-target">' + formatRm(s.gross) + '</span></div>' +
      '<div class="wf-row wf-deduct"><span>Total Mandatory Pay (EPF, SOCSO, EIS, PCB)</span><span class="num privacy-target">-' + formatRm(s.mandatoryTotal) + '</span></div>' +
      '<div class="wf-row"><span>Net Take-Home Pay</span><span class="num privacy-target">' + formatRm(s.netTakeHome) + '</span></div>' +
      '<div class="wf-row wf-deduct"><span>Fixed Monthly Commitments</span><span class="num privacy-target">-' + formatRm(s.commitmentsTotal) + '</span></div>' +
      '<div class="wf-divider"></div>' +
      '<div class="wf-row"><span>Spendable Pool After Commitments</span><span class="num privacy-target">' + formatRm(s.spendableAfterCommitments) + '</span></div>' +
      '<div class="wf-row"><span>Allocated Monthly Budget</span><span class="num privacy-target">-' + formatRm(analytics.budgetCfg.totalBudget) + '</span></div>' +
      '<div class="wf-row wf-highlight"><span>Planned Monthly Savings</span><span class="num privacy-target">' + formatRm(analytics.plannedSavings) + '</span></div>';

    // Budget Allocation
    const bCfg = analytics.budgetCfg;
    $('useCategorySumInput').checked = bCfg.useCategorySum;
    $('manualTotalBudgetInput').value = bCfg.manualTotalBudget;
    $('manualTotalBudgetInput').disabled = bCfg.useCategorySum;

    $('budgetTabAllocated').textContent = formatRm(bCfg.totalBudget);
    $('budgetTabSpent').textContent = formatRm(analytics.totalSpent);
    $('budgetTabRemaining').textContent = formatRm(analytics.remainingBudget);
    $('budgetTabRemaining').style.color = analytics.remainingBudget < 0 ? 'var(--apple-red)' : 'var(--apple-green)';

    $('categoryBudgetRows').innerHTML = DATA.CATEGORIES.map(function (cat) {
      const stat = analytics.categoryStats.find(function (cs) { return cs.id === cat.id; });
      const spent = stat ? stat.spent : 0;
      const cap = bCfg.categories[cat.id] || 0;
      const rem = cap - spent;
      return (
        '<div class="cat-budget-item">' +
        '  <div class="cat-budget-left">' +
        '    <span class="cat-dot" style="background:' + cat.color + '"></span>' +
        '    <div>' +
        '      <div class="channel-name">' + escapeHtml(cat.name) + '</div>' +
        '      <div class="cat-budget-meta privacy-target">Spent ' + formatRm(spent) + ' · Left ' + formatRm(rem) + '</div>' +
        '    </div>' +
        '  </div>' +
        '  <input type="number" min="0" step="25" class="apple-input-sm cat-cap-input" data-cat-cap="' + cat.id + '" value="' + cap + '" />' +
        '</div>'
      );
    }).join('');
  }

  function render() {
    $('currentMonthLabel').textContent = formatMonthLabel(state.selectedMonth);
    if ($('currentViewLabel')) {
      $('currentViewLabel').textContent = VIEW_LABELS[activeTab] || 'Overview';
    }

    const analytics = STORE.getMonthAnalytics(state, state.selectedMonth);

    if (activeTab === 'overview') renderOverview(analytics);
    else if (activeTab === 'transactions') renderTransactionsTab(analytics);
    else if (activeTab === 'autocapture') renderAutoCaptureTab();
    else if (activeTab === 'salary') renderSalaryAndBudgetsTab(analytics);

    applyPrivacyClass();
  }

  function simulateAutoTap(methodId) {
    if (state.autoCaptureEnabled[methodId] === false) {
      showToast('Auto-capture for ' + getMethodObj(methodId).name + ' is paused. Enable it in Auto-Capture.');
      return;
    }

    const scenarios = {
      apple_pay: [
        { merchant: 'Zus Coffee Pavilion', amount: 14.90, category: 'coffee', note: 'Apple Pay NFC' },
        { merchant: 'Jaya Grocer The Intermark', amount: 52.40, category: 'groceries', note: 'Apple Pay NFC' },
        { merchant: 'Grab Ride KL Sentral', amount: 19.00, category: 'transport', note: 'Apple Pay Express' }
      ],
      samsung_pay: [
        { merchant: 'Petronas Setel Station', amount: 60.00, category: 'transport', note: 'Samsung Pay NFC' },
        { merchant: 'Padini Concept Store', amount: 89.00, category: 'shopping', note: 'Samsung Pay Tap' },
        { merchant: 'Sushi Zanmai Mid Valley', amount: 46.80, category: 'dining', note: 'Samsung Pay Tap' }
      ],
      duitnow_qr: [
        { merchant: 'Restoran Nasi Kandar Kudu', amount: 15.50, category: 'dining', note: 'DuitNow QR Scan' },
        { merchant: 'Chagee TRX', amount: 17.90, category: 'coffee', note: 'DuitNow QR MAE' },
        { merchant: 'KK Super Mart', amount: 23.40, category: 'groceries', note: 'DuitNow QR TNG' }
      ]
    };

    const pool = scenarios[methodId] || scenarios.apple_pay;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const pm = getMethodObj(methodId);

    const now = new Date();
    const selParts = state.selectedMonth.split('-');
    const iso = selParts[0] + '-' + selParts[1] + '-' + String(Math.min(28, now.getDate())).padStart(2, '0') + 'T' +
      String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + ':00';

    addTransaction({
      merchant: pick.merchant,
      amount: pick.amount,
      category: pick.category,
      method: methodId,
      date: iso,
      source: 'Auto · ' + pm.short,
      note: pick.note
    });

    showToast('Captured ' + formatRm(pick.amount) + ' at ' + pick.merchant + ' via ' + pm.short);
  }

  function openQuickModal(txToEdit) {
    const backdrop = $('quickModalBackdrop');
    backdrop.classList.remove('hidden');

    if (txToEdit) {
      $('modalTitle').textContent = 'Edit Transaction';
      $('saveTxSubmitBtn').textContent = 'Update Transaction';
      $('editTxId').value = txToEdit.id;
      $('txAmountInput').value = txToEdit.amount;
      $('txMethodInput').value = txToEdit.method;
      $('txMerchantInput').value = txToEdit.merchant;
      $('txCategoryInput').value = txToEdit.category;
      $('txDateInput').value = (txToEdit.date || '').slice(0, 16);
      $('txNoteInput').value = txToEdit.note || '';
      setModalMode('manual');
    } else {
      $('modalTitle').textContent = 'Log or Parse Spending';
      $('saveTxSubmitBtn').textContent = 'Save Transaction';
      $('editTxId').value = '';
      $('manualTxForm').reset();
      const now = new Date();
      const localIso = state.selectedMonth + '-' + String(Math.min(28, now.getDate())).padStart(2, '0') + 'T' +
        String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      $('txDateInput').value = localIso;
      $('txCategoryInput').value = 'dining';
    }
  }

  function closeQuickModal() {
    $('quickModalBackdrop').classList.add('hidden');
  }

  function openResetMonthModal() {
    const monthLabel = formatMonthLabel(state.selectedMonth);
    const analytics = STORE.getMonthAnalytics(state, state.selectedMonth);
    const count = analytics.transactions.length;
    if (count === 0) {
      showToast('No transactions to reset for ' + monthLabel);
      return;
    }

    $('confirmResetTitle').textContent = 'Reset ' + monthLabel + ' Transactions?';
    const amountText = state.privacyMode ? 'RM ••••' : formatRm(analytics.totalSpent);
    $('confirmResetMessage').textContent =
      'This will permanently delete all ' + count + ' transaction' + (count === 1 ? '' : 's') +
      ' (' + amountText + ') in ' + monthLabel + '. Your salary, deductions, budget caps, and other months will stay intact.';
    $('confirmResetMonthBtn').textContent = 'Reset ' + monthLabel;
    $('confirmResetModalBackdrop').classList.remove('hidden');
  }

  function closeResetMonthModal() {
    $('confirmResetModalBackdrop').classList.add('hidden');
  }

  function resetSelectedMonthTransactions() {
    const targetMonth = state.selectedMonth;
    const monthLabel = formatMonthLabel(targetMonth);
    const beforeCount = state.transactions.length;
    state.transactions = state.transactions.filter(function (t) {
      return (t.date || '').slice(0, 7) !== targetMonth;
    });
    const removedCount = beforeCount - state.transactions.length;
    STORE.saveState(state);
    closeResetMonthModal();
    render();
    showToast('Reset ' + removedCount + ' transaction' + (removedCount === 1 ? '' : 's') + ' for ' + monthLabel);
  }

  function setModalMode(mode) {
    document.querySelectorAll('.modal-tab-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-modal-mode') === mode);
    });
    $('manualTxForm').classList.toggle('hidden', mode !== 'manual');
    $('modalParsePanel').classList.toggle('hidden', mode !== 'parse');
  }

  function populateStaticDropdowns() {
    const catSelects = [$('txCategoryFilter'), $('txCategoryInput')];
    catSelects.forEach(function (sel, idx) {
      if (!sel) return;
      const base = idx === 0 ? '<option value="all">All Categories</option>' : '';
      sel.innerHTML = base + DATA.CATEGORIES.map(function (c) {
        return '<option value="' + c.id + '">' + escapeHtml(c.name) + '</option>';
      }).join('');
    });

    const sampleWrap = $('sampleNotificationChips');
    if (sampleWrap) {
      sampleWrap.innerHTML = DATA.SAMPLE_NOTIFICATIONS.map(function (s, idx) {
        return '<button type="button" class="chip-action" data-sample-idx="' + idx + '">' + escapeHtml(s.label) + '</button>';
      }).join('');
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleUrlShortcutCapture() {
    if (!global.location || !global.location.search) return;
    const parsed = PARSER.parseUrlCapture(global.location.search);
    if (!parsed) return;
    recordAutomatedTransaction(parsed, 'Shortcut captured');
    try {
      const cleanUrl = global.location.pathname + global.location.hash;
      global.history.replaceState({}, document.title, cleanUrl);
    } catch (e) {
      // Ignore on file:// if restricted
    }
  }

  function pollLocalWebhookServer() {
    if (global.location.protocol !== 'http:' && global.location.protocol !== 'https:') return;
    fetch('/api/captures')
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (payload) {
        if (!payload || !Array.isArray(payload.items)) return;
        if (payload.items.length > lastSyncedWebhookCount) {
          const newItems = payload.items.slice(lastSyncedWebhookCount);
          lastSyncedWebhookCount = payload.items.length;
          newItems.forEach(function (item) {
            if (item.text) {
              const res = PARSER.parseNotificationText(item.text, item.date);
              if (res.ok) {
                recordAutomatedTransaction(Object.assign({}, res.transaction, { ref: item.ref }), 'Webhook captured');
              }
            } else if (item.amount) {
              recordAutomatedTransaction(item, 'Webhook captured');
            }
          });
        }
      })
      .catch(function () {
        // Not running with local PowerShell webhook server; ignore silently
      });
  }

  function bindEvents() {
    // Segmented nav tabs
    $('viewMenuBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      togglePopover('viewMenuPopover', 'viewMenuBtn');
    });

    $('viewMenuPopover').addEventListener('click', function (e) {
      const tabBtn = e.target.closest('[data-tab]');
      if (!tabBtn) return;
      switchTab(tabBtn.getAttribute('data-tab'));
    });

    $('currentMonthBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      togglePopover('monthPickerPopover', 'currentMonthBtn');
    });

    $('pickerPrevYearBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      pickerYear -= 1;
      renderMonthPicker();
    });

    $('pickerNextYearBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      pickerYear += 1;
      renderMonthPicker();
    });

    $('monthGridButtons').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-pick-month]');
      if (!btn) return;
      state.selectedMonth = btn.getAttribute('data-pick-month');
      STORE.saveState(state);
      closePopovers();
      render();
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.popover-anchor')) {
        closePopovers();
      }
    });

    document.addEventListener('click', function (e) {
      const gotoBtn = e.target.closest('[data-goto-tab]');
      if (gotoBtn) {
        switchTab(gotoBtn.getAttribute('data-goto-tab'));
        return;
      }

      const simBtn = e.target.closest('[data-simulate]');
      if (simBtn) {
        simulateAutoTap(simBtn.getAttribute('data-simulate'));
        return;
      }

      const sampleBtn = e.target.closest('[data-sample-idx]');
      if (sampleBtn) {
        const idx = parseInt(sampleBtn.getAttribute('data-sample-idx'), 10);
        const sample = DATA.SAMPLE_NOTIFICATIONS[idx];
        if (sample) {
          $('parserInput').value = sample.text;
          $('parsePreviewBtn').click();
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit-tx]');
      if (editBtn) {
        const id = editBtn.getAttribute('data-edit-tx');
        const tx = state.transactions.find(function (t) { return t.id === id; });
        if (tx) openQuickModal(tx);
        return;
      }

      const delBtn = e.target.closest('[data-delete-tx]');
      if (delBtn) {
        deleteTransaction(delBtn.getAttribute('data-delete-tx'));
      }
    });

    // Month stepper
    $('prevMonthBtn').addEventListener('click', function () {
      state.selectedMonth = shiftMonth(state.selectedMonth, -1);
      STORE.saveState(state);
      render();
    });

    $('nextMonthBtn').addEventListener('click', function () {
      state.selectedMonth = shiftMonth(state.selectedMonth, 1);
      STORE.saveState(state);
      render();
    });

    // Privacy toggle
    $('privacyToggleBtn').addEventListener('click', function () {
      state.privacyMode = !state.privacyMode;
      STORE.saveState(state);
      render();
    });

    // Quick modal
    $('openQuickModalBtn').addEventListener('click', function () { openQuickModal(null); });
    $('closeModalBtn').addEventListener('click', closeQuickModal);
    $('cancelModalBtn').addEventListener('click', closeQuickModal);
    $('cancelModalParseBtn').addEventListener('click', closeQuickModal);
    $('quickModalBackdrop').addEventListener('click', function (e) {
      if (e.target === $('quickModalBackdrop')) closeQuickModal();
    });

    document.querySelectorAll('.modal-tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setModalMode(btn.getAttribute('data-modal-mode'));
      });
    });

    $('txMerchantInput').addEventListener('input', function () {
      if (!$('editTxId').value) {
        $('txCategoryInput').value = PARSER.detectCategory($('txMerchantInput').value, '');
      }
    });

    $('manualTxForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const editId = $('editTxId').value;
      const method = $('txMethodInput').value;
      const pm = getMethodObj(method);
      const payload = {
        amount: parseFloat($('txAmountInput').value),
        method: method,
        merchant: $('txMerchantInput').value.trim(),
        category: $('txCategoryInput').value,
        date: $('txDateInput').value + ':00',
        note: $('txNoteInput').value.trim(),
        source: method === 'manual' ? 'Manual Entry' : ('Logged · ' + pm.short)
      };

      if (editId) {
        updateTransaction(editId, payload);
        showToast('Transaction updated');
      } else {
        addTransaction(payload);
        showToast('Saved ' + formatRm(payload.amount) + ' at ' + payload.merchant);
      }
      closeQuickModal();
    });

    $('modalParseSubmitBtn').addEventListener('click', function () {
      const raw = $('modalParserTextarea').value;
      const res = PARSER.parseNotificationText(raw);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      addTransaction(res.transaction);
      $('modalParserTextarea').value = '';
      closeQuickModal();
      showToast('Auto-captured ' + formatRm(res.transaction.amount) + ' at ' + res.transaction.merchant);
    });

    // Transactions tab filters & export
    $('txSearchInput').addEventListener('input', function (e) {
      txSearchQuery = e.target.value;
      render();
    });

    $('methodFilterPills').addEventListener('click', function (e) {
      const btn = e.target.closest('.filter-pill');
      if (!btn) return;
      txMethodFilter = btn.getAttribute('data-method');
      document.querySelectorAll('#methodFilterPills .filter-pill').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      render();
    });

    $('txCategoryFilter').addEventListener('change', function (e) {
      txCategoryFilter = e.target.value;
      render();
    });

    $('exportCsvBtn').addEventListener('click', function () {
      const txs = STORE.getMonthTransactions(state, state.selectedMonth);
      downloadFile('financial-automate-' + state.selectedMonth + '.csv', STORE.exportCsv(txs), 'text/csv;charset=utf-8;');
      showToast('CSV exported for ' + formatMonthLabel(state.selectedMonth));
    });

    $('exportJsonBtn').addEventListener('click', function () {
      downloadFile('financial-automate-backup.json', STORE.exportJson(state), 'application/json');
      showToast('Full JSON backup downloaded');
    });

    $('importJsonBtn').addEventListener('click', function () {
      $('importJsonInput').value = '';
      $('importJsonInput').click();
    });

    $('importJsonInput').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (!Array.isArray(parsed.transactions)) {
            showToast('Invalid backup file: missing transactions array');
            return;
          }
          pendingImportPayload = parsed;
          const count = parsed.transactions.length;
          $('importJsonSummary').textContent =
            'Found ' + count + ' transaction' + (count === 1 ? '' : 's') + ' in "' + file.name + '". Choose how to import:';
          $('importJsonModalBackdrop').classList.remove('hidden');
        } catch (err) {
          showToast('Could not read JSON file');
        }
      };
      reader.readAsText(file);
    });

    $('importMergeBtn').addEventListener('click', function () {
      if (!pendingImportPayload) return;
      const res = STORE.mergeImportedState(state, pendingImportPayload);
      state = res.state;
      pendingImportPayload = null;
      $('importJsonModalBackdrop').classList.add('hidden');
      render();
      showToast('Merged ' + res.added + ' new transaction' + (res.added === 1 ? '' : 's'));
    });

    $('importReplaceBtn').addEventListener('click', function () {
      if (!pendingImportPayload) return;
      state = STORE.replaceImportedState(pendingImportPayload);
      pendingImportPayload = null;
      $('importJsonModalBackdrop').classList.add('hidden');
      render();
      showToast('Restored full backup');
    });

    $('importCancelBtn').addEventListener('click', function () {
      pendingImportPayload = null;
      $('importJsonModalBackdrop').classList.add('hidden');
    });

    $('importJsonModalBackdrop').addEventListener('click', function (e) {
      if (e.target === $('importJsonModalBackdrop')) {
        pendingImportPayload = null;
        $('importJsonModalBackdrop').classList.add('hidden');
      }
    });

    $('resetMonthTxBtn').addEventListener('click', openResetMonthModal);
    $('cancelResetMonthBtn').addEventListener('click', closeResetMonthModal);
    $('confirmResetMonthBtn').addEventListener('click', resetSelectedMonthTransactions);
    $('confirmResetModalBackdrop').addEventListener('click', function (e) {
      if (e.target === $('confirmResetModalBackdrop')) closeResetMonthModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeQuickModal();
        closeResetMonthModal();
        pendingImportPayload = null;
        $('importJsonModalBackdrop').classList.add('hidden');
      }
    });

    // Auto-capture tab
    $('parsePreviewBtn').addEventListener('click', function () {
      const res = PARSER.parseNotificationText($('parserInput').value);
      const box = $('parserPreviewBox');
      box.classList.remove('hidden');
      if (!res.ok) {
        box.innerHTML = '<span style="color:var(--apple-red);font-weight:600">' + escapeHtml(res.error) + '</span>';
        return;
      }
      const tx = res.transaction;
      const cat = getCategoryObj(tx.category);
      const pm = getMethodObj(tx.method);
      box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">' +
        '  <div>' +
        '    <div style="font-weight:700;font-size:15px">' + escapeHtml(tx.merchant) + '</div>' +
        '    <div style="font-size:12.5px;color:var(--text-secondary);margin-top:3px">' +
        '      <span class="method-badge" style="background:' + pm.badgeBg + ';color:' + pm.badgeText + '">' + escapeHtml(pm.short) + '</span> ' +
        '      <span>' + escapeHtml(cat.name) + '</span>' +
        '    </div>' +
        '  </div>' +
        '  <div style="font-size:18px;font-weight:700" class="num">' + formatRm(tx.amount) + '</div>' +
        '</div>';
    });

    $('parseAndSaveBtn').addEventListener('click', function () {
      const res = PARSER.parseNotificationText($('parserInput').value);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      addTransaction(res.transaction);
      $('parserInput').value = '';
      $('parserPreviewBox').classList.add('hidden');
      showToast('Auto-logged ' + formatRm(res.transaction.amount) + ' at ' + res.transaction.merchant);
    });

    document.querySelectorAll('[data-channel-toggle]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        const ch = chk.getAttribute('data-channel-toggle');
        state.autoCaptureEnabled[ch] = chk.checked;
        STORE.saveState(state);
        showToast(getMethodObj(ch).name + (chk.checked ? ' auto-capture enabled' : ' auto-capture paused'));
      });
    });

    // Salary & Deductions inputs
    function bindPayrollChange(id, handler) {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', function () { handler(el); STORE.saveState(state); render(); });
      el.addEventListener('change', function () { handler(el); STORE.saveState(state); render(); });
    }

    bindPayrollChange('grossSalaryInput', function (el) { state.payroll.grossSalary = Math.max(0, Number(el.value) || 0); });
    bindPayrollChange('epfEnabledInput', function (el) { state.payroll.epfEnabled = el.checked; });
    bindPayrollChange('epfRateInput', function (el) { state.payroll.epfRate = Math.max(0, Number(el.value) || 0); });
    bindPayrollChange('socsoEnabledInput', function (el) { state.payroll.socsoEnabled = el.checked; });
    bindPayrollChange('socsoAutoInput', function (el) { state.payroll.socsoAuto = el.checked; });
    bindPayrollChange('socsoCustomInput', function (el) { state.payroll.socsoCustom = Math.max(0, Number(el.value) || 0); });
    bindPayrollChange('eisEnabledInput', function (el) { state.payroll.eisEnabled = el.checked; });
    bindPayrollChange('eisAutoInput', function (el) { state.payroll.eisAuto = el.checked; });
    bindPayrollChange('eisCustomInput', function (el) { state.payroll.eisCustom = Math.max(0, Number(el.value) || 0); });
    bindPayrollChange('pcbEnabledInput', function (el) { state.payroll.pcbEnabled = el.checked; });
    bindPayrollChange('pcbAmountInput', function (el) { state.payroll.pcbAmount = Math.max(0, Number(el.value) || 0); });

    $('addCommitmentBtn').addEventListener('click', function () {
      state.payroll.commitments = state.payroll.commitments || [];
      state.payroll.commitments.push({
        id: 'c-' + Date.now(),
        name: 'New Commitment',
        amount: 100,
        enabled: true
      });
      STORE.saveState(state);
      render();
    });

    $('commitmentsList').addEventListener('input', function (e) {
      const row = e.target.closest('[data-commitment-id]');
      if (!row) return;
      const id = row.getAttribute('data-commitment-id');
      const item = state.payroll.commitments.find(function (c) { return c.id === id; });
      if (!item) return;
      if (e.target.classList.contains('commitment-name-input')) item.name = e.target.value;
      if (e.target.classList.contains('commitment-amt-input')) item.amount = Math.max(0, Number(e.target.value) || 0);
      STORE.saveState(state);
      // Update summary card live without losing input focus
      const analytics = STORE.getMonthAnalytics(state, state.selectedMonth);
      const s = analytics.salary;
      $('salarySummaryCard').innerHTML =
        '<div class="wf-row"><span>Gross Monthly Salary</span><span class="num privacy-target">' + formatRm(s.gross) + '</span></div>' +
        '<div class="wf-row wf-deduct"><span>Total Mandatory Pay (EPF, SOCSO, EIS, PCB)</span><span class="num privacy-target">-' + formatRm(s.mandatoryTotal) + '</span></div>' +
        '<div class="wf-row"><span>Net Take-Home Pay</span><span class="num privacy-target">' + formatRm(s.netTakeHome) + '</span></div>' +
        '<div class="wf-row wf-deduct"><span>Fixed Monthly Commitments</span><span class="num privacy-target">-' + formatRm(s.commitmentsTotal) + '</span></div>' +
        '<div class="wf-divider"></div>' +
        '<div class="wf-row"><span>Spendable Pool After Commitments</span><span class="num privacy-target">' + formatRm(s.spendableAfterCommitments) + '</span></div>' +
        '<div class="wf-row"><span>Allocated Monthly Budget</span><span class="num privacy-target">-' + formatRm(analytics.budgetCfg.totalBudget) + '</span></div>' +
        '<div class="wf-row wf-highlight"><span>Planned Monthly Savings</span><span class="num privacy-target">' + formatRm(analytics.plannedSavings) + '</span></div>';
    });

    $('commitmentsList').addEventListener('change', function (e) {
      const row = e.target.closest('[data-commitment-id]');
      if (!row || !e.target.classList.contains('commitment-toggle')) return;
      const id = row.getAttribute('data-commitment-id');
      const item = state.payroll.commitments.find(function (c) { return c.id === id; });
      if (item) {
        item.enabled = e.target.checked;
        STORE.saveState(state);
        render();
      }
    });

    $('commitmentsList').addEventListener('click', function (e) {
      const rmBtn = e.target.closest('.commitment-remove');
      if (!rmBtn) return;
      const row = rmBtn.closest('[data-commitment-id]');
      const id = row.getAttribute('data-commitment-id');
      state.payroll.commitments = state.payroll.commitments.filter(function (c) { return c.id !== id; });
      STORE.saveState(state);
      render();
    });

    // Budget controls
    $('useCategorySumInput').addEventListener('change', function (e) {
      STORE.getMonthBudgetConfig(state, state.selectedMonth);
      state.monthlyBudgets[state.selectedMonth].useCategorySum = e.target.checked;
      STORE.saveState(state);
      render();
    });

    $('manualTotalBudgetInput').addEventListener('input', function (e) {
      STORE.getMonthBudgetConfig(state, state.selectedMonth);
      state.monthlyBudgets[state.selectedMonth].totalBudget = Math.max(0, Number(e.target.value) || 0);
      STORE.saveState(state);
      const analytics = STORE.getMonthAnalytics(state, state.selectedMonth);
      $('budgetTabAllocated').textContent = formatRm(analytics.budgetCfg.totalBudget);
      $('budgetTabRemaining').textContent = formatRm(analytics.remainingBudget);
    });

    $('categoryBudgetRows').addEventListener('input', function (e) {
      const catId = e.target.getAttribute('data-cat-cap');
      if (!catId) return;
      STORE.getMonthBudgetConfig(state, state.selectedMonth);
      state.monthlyBudgets[state.selectedMonth].categories[catId] = Math.max(0, Number(e.target.value) || 0);
      STORE.saveState(state);
      const analytics = STORE.getMonthAnalytics(state, state.selectedMonth);
      $('budgetTabAllocated').textContent = formatRm(analytics.budgetCfg.totalBudget);
      $('budgetTabRemaining').textContent = formatRm(analytics.remainingBudget);
    });

    $('resetDemoDataBtn').addEventListener('click', function () {
      state = STORE.resetToSeed();
      render();
      showToast('Restored default Malaysian demo dataset');
    });
  }

  function init() {
    populateStaticDropdowns();
    bindEvents();
    handleUrlShortcutCapture();
    render();
    pollLocalWebhookServer();
    setInterval(pollLocalWebhookServer, 5000);
  }

  document.addEventListener('DOMContentLoaded', init);

  let pickerYear = parseInt((state.selectedMonth || '2026-12').split('-')[0], 10) || 2026;

  const VIEW_LABELS = {
    overview: 'Overview',
    transactions: 'Transactions',
    autocapture: 'Auto-Capture',
    salary: 'Salary & Budgets'
  };

  function closePopovers() {
    const viewPop = $('viewMenuPopover');
    const monthPop = $('monthPickerPopover');
    const viewBtn = $('viewMenuBtn');
    const monthBtn = $('currentMonthBtn');
    if (viewPop) viewPop.classList.add('hidden');
    if (monthPop) monthPop.classList.add('hidden');
    if (viewBtn) viewBtn.setAttribute('aria-expanded', 'false');
    if (monthBtn) monthBtn.setAttribute('aria-expanded', 'false');
  }

  function togglePopover(popoverId, triggerId) {
    const target = $(popoverId);
    const trigger = $(triggerId);
    if (!target || !trigger) return;
    const willOpen = target.classList.contains('hidden');
    closePopovers();
    if (willOpen) {
      if (popoverId === 'monthPickerPopover') {
        pickerYear = parseInt(state.selectedMonth.split('-')[0], 10) || pickerYear;
        renderMonthPicker();
      }
      target.classList.remove('hidden');
      trigger.setAttribute('aria-expanded', 'true');
    }
  }

  function renderMonthPicker() {
    const yearEl = $('pickerYearLabel');
    const gridEl = $('monthGridButtons');
    if (!yearEl || !gridEl) return;

    yearEl.textContent = String(pickerYear);
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthsWithData = {};
    (state.transactions || []).forEach(function (tx) {
      if (tx.date && tx.date.length >= 7) {
        monthsWithData[tx.date.slice(0, 7)] = true;
      }
    });

    gridEl.innerHTML = shortMonths.map(function (label, idx) {
      const mm = String(idx + 1).padStart(2, '0');
      const key = pickerYear + '-' + mm;
      const isSelected = key === state.selectedMonth;
      const hasData = Boolean(monthsWithData[key]);
      return (
        '<button type="button" class="month-option-btn' + (isSelected ? ' is-active' : '') + (hasData ? ' has-data' : '') + '" data-pick-month="' + key + '">' +
        label +
        '</button>'
      );
    }).join('');
  }
})(window);
