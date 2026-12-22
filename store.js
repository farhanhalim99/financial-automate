/* Financial Automate - State Persistence & Budget Calculations */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'financial_automate_state_v1';

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = global.FA_DATA.createSeedState();
        saveState(seed);
        return seed;
      }
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (e) {
      return global.FA_DATA.createSeedState();
    }
  }

  function normalizeState(parsed) {
    const seed = global.FA_DATA.createSeedState();
    return {
      appName: parsed.appName || seed.appName,
      currency: parsed.currency || 'RM',
      autoCaptureEnabled: Object.assign({}, seed.autoCaptureEnabled, parsed.autoCaptureEnabled || {}),
      privacyMode: Boolean(parsed.privacyMode),
      selectedMonth: parsed.selectedMonth || seed.selectedMonth,
      monthlyBudgets: parsed.monthlyBudgets || seed.monthlyBudgets,
      payroll: Object.assign({}, seed.payroll, parsed.payroll || {}),
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : seed.transactions
    };
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore quota errors
    }
  }

  function resetToSeed() {
    const seed = global.FA_DATA.createSeedState();
    saveState(seed);
    return seed;
  }

  function getMonthBudgetConfig(state, monthKey) {
    if (!state.monthlyBudgets[monthKey]) {
      state.monthlyBudgets[monthKey] = {
        useCategorySum: true,
        totalBudget: 3400,
        categories: global.FA_DATA.getDefaultCategoryBudgets()
      };
    }
    const cfg = state.monthlyBudgets[monthKey];
    const catSum = Object.keys(cfg.categories || {}).reduce(function (sum, key) {
      return sum + (Number(cfg.categories[key]) || 0);
    }, 0);
    const effectiveTotal = cfg.useCategorySum ? catSum : (Number(cfg.totalBudget) || 0);
    return {
      useCategorySum: Boolean(cfg.useCategorySum),
      totalBudget: Number(effectiveTotal.toFixed(2)),
      manualTotalBudget: Number((cfg.totalBudget || effectiveTotal).toFixed(2)),
      categorySum: Number(catSum.toFixed(2)),
      categories: cfg.categories
    };
  }

  function getMonthTransactions(state, monthKey) {
    return state.transactions
      .filter(function (tx) {
        return (tx.date || '').slice(0, 7) === monthKey;
      })
      .sort(function (a, b) {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });
  }

  function getMonthAnalytics(state, monthKey) {
    const txs = getMonthTransactions(state, monthKey);
    const budgetCfg = getMonthBudgetConfig(state, monthKey);
    const salary = global.FA_DATA.calculateSalaryBreakdown(state.payroll);

    const totalSpent = Number(txs.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0).toFixed(2));
    const remainingBudget = Number((budgetCfg.totalBudget - totalSpent).toFixed(2));
    const budgetUsedPct = budgetCfg.totalBudget > 0 ? Math.min(999, (totalSpent / budgetCfg.totalBudget) * 100) : 0;

    // Days in month & safe daily spend
    const parts = monthKey.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const daysInMonth = new Date(year, month, 0).getDate();

    const now = new Date('2026-12-08T10:55:00');
    const currentKey = '2026-12';
    let daysRemaining = daysInMonth;
    if (monthKey === currentKey) {
      daysRemaining = Math.max(1, daysInMonth - now.getDate() + 1);
    } else if (monthKey < currentKey) {
      daysRemaining = 0;
    }

    const dailySafeSpend = daysRemaining > 0
      ? Number(Math.max(0, remainingBudget / daysRemaining).toFixed(2))
      : 0;

    // Category breakdown
    const categoryStats = global.FA_DATA.CATEGORIES.map(function (cat) {
      const catTxs = txs.filter(function (t) { return t.category === cat.id; });
      const spent = Number(catTxs.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0).toFixed(2));
      const allocated = Number(budgetCfg.categories[cat.id] || 0);
      const remaining = Number((allocated - spent).toFixed(2));
      const sharePct = totalSpent > 0 ? (spent / totalSpent) * 100 : 0;
      const capPct = allocated > 0 ? (spent / allocated) * 100 : 0;
      return {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        soft: cat.soft,
        icon: cat.icon,
        count: catTxs.length,
        spent: spent,
        allocated: allocated,
        remaining: remaining,
        sharePct: sharePct,
        capPct: capPct
      };
    }).sort(function (a, b) {
      return b.spent - a.spent;
    });

    // Payment method breakdown
    const methodStats = global.FA_DATA.PAYMENT_METHODS.map(function (pm) {
      const pmTxs = txs.filter(function (t) { return t.method === pm.id; });
      const spent = Number(pmTxs.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0).toFixed(2));
      const sharePct = totalSpent > 0 ? (spent / totalSpent) * 100 : 0;
      return {
        id: pm.id,
        name: pm.name,
        short: pm.short,
        badgeBg: pm.badgeBg,
        badgeText: pm.badgeText,
        accent: pm.accent,
        count: pmTxs.length,
        spent: spent,
        sharePct: sharePct
      };
    });

    // Daily spending array (1..daysInMonth)
    const dailyTotals = new Array(daysInMonth).fill(0);
    txs.forEach(function (t) {
      const day = parseInt((t.date || '').slice(8, 10), 10);
      if (day >= 1 && day <= daysInMonth) {
        dailyTotals[day - 1] = Number((dailyTotals[day - 1] + (Number(t.amount) || 0)).toFixed(2));
      }
    });

    const netAfterSpend = Number((salary.netTakeHome - totalSpent).toFixed(2));
    const plannedSavings = Number((salary.spendableAfterCommitments - budgetCfg.totalBudget).toFixed(2));

    return {
      monthKey: monthKey,
      daysInMonth: daysInMonth,
      daysRemaining: daysRemaining,
      transactions: txs,
      budgetCfg: budgetCfg,
      salary: salary,
      totalSpent: totalSpent,
      remainingBudget: remainingBudget,
      budgetUsedPct: budgetUsedPct,
      dailySafeSpend: dailySafeSpend,
      categoryStats: categoryStats,
      methodStats: methodStats,
      dailyTotals: dailyTotals,
      netAfterSpend: netAfterSpend,
      plannedSavings: plannedSavings
    };
  }

  function exportJson(state) {
    return JSON.stringify(state, null, 2);
  }

  function exportCsv(transactions) {
    const header = ['ID', 'Date', 'Merchant', 'Category', 'Payment Method', 'Amount (RM)', 'Source', 'Note'];
    const rows = transactions.map(function (t) {
      return [
        t.id,
        t.date,
        '"' + String(t.merchant || '').replace(/"/g, '""') + '"',
        t.category,
        t.method,
        Number(t.amount || 0).toFixed(2),
        '"' + String(t.source || '').replace(/"/g, '""') + '"',
        '"' + String(t.note || '').replace(/"/g, '""') + '"'
      ].join(',');
    });
    return [header.join(',')].concat(rows).join('\n');
  }

  function isDuplicateTransaction(state, candidate) {
    if (!state || !Array.isArray(state.transactions) || !candidate) return false;
    const candRef = String(candidate.ref || '').trim();
    const candAmount = Number(candidate.amount || 0).toFixed(2);
    const candMerchant = String(candidate.merchant || '').trim().toLowerCase();
    const candMethod = String(candidate.method || '');
    const candTime = new Date(candidate.date || '').getTime();

    return state.transactions.some(function (existing) {
      if (candRef && existing.ref && String(existing.ref).trim() === candRef) {
        return true;
      }
      const sameAmount = Number(existing.amount || 0).toFixed(2) === candAmount;
      const sameMerchant = String(existing.merchant || '').trim().toLowerCase() === candMerchant;
      const sameMethod = String(existing.method || '') === candMethod;
      const existingTime = new Date(existing.date || '').getTime();
      const withinWindow = !isNaN(candTime) && !isNaN(existingTime) && Math.abs(candTime - existingTime) <= 30000;
      return sameAmount && sameMerchant && sameMethod && withinWindow;
    });
  }

  function mergeImportedState(currentState, importedRaw) {
    const incoming = normalizeState(importedRaw || {});
    const merged = clone(currentState);
    let added = 0;

    incoming.transactions.forEach(function (tx) {
      const existsById = merged.transactions.some(function (e) { return e.id === tx.id; });
      if (!existsById && !isDuplicateTransaction(merged, tx)) {
        merged.transactions.push(tx);
        added += 1;
      }
    });

    merged.transactions.sort(function (a, b) {
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
    saveState(merged);
    return { state: merged, added: added };
  }

  function replaceImportedState(importedRaw) {
    const next = normalizeState(importedRaw || {});
    saveState(next);
    return next;
  }

  global.FA_STORE = {
    clone: clone,
    loadState: loadState,
    saveState: saveState,
    resetToSeed: resetToSeed,
    getMonthBudgetConfig: getMonthBudgetConfig,
    getMonthTransactions: getMonthTransactions,
    getMonthAnalytics: getMonthAnalytics,
    exportJson: exportJson,
    exportCsv: exportCsv,
    isDuplicateTransaction: isDuplicateTransaction,
    mergeImportedState: mergeImportedState,
    replaceImportedState: replaceImportedState
  };
})(window);
