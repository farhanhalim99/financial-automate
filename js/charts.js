/* Financial Automate - Minimalist Apple-Style SVG Charts */
(function (global) {
  'use strict';

  function formatRm(value) {
    const n = Number(value) || 0;
    const sign = n < 0 ? '-' : '';
    return sign + 'RM ' + Math.abs(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function renderDonutChart(container, categoryStats, totalSpent, privacyMode) {
    if (!container) return;

    const size = 188;
    const strokeWidth = 20;
    const center = size / 2;
    const radius = (size - strokeWidth) / 2 - 4;
    const circumference = 2 * Math.PI * radius;

    const active = categoryStats.filter(function (c) { return c.spent > 0; });

    let segmentsSvg = '';
    if (totalSpent <= 0 || active.length === 0) {
      segmentsSvg =
        '<circle cx="' + center + '" cy="' + center + '" r="' + radius + '" fill="none" stroke="#E5E5EA" stroke-width="' + strokeWidth + '" />';
    } else {
      const gap = active.length > 1 ? 4 : 0;
      let offset = 0;
      segmentsSvg = active.map(function (cat) {
        const rawLen = (cat.spent / totalSpent) * circumference;
        const dashLen = Math.max(2, rawLen - gap);
        const dashArray = dashLen.toFixed(2) + ' ' + (circumference - dashLen).toFixed(2);
        const dashOffset = (-offset).toFixed(2);
        offset += rawLen;
        return (
          '<circle class="donut-segment" cx="' + center + '" cy="' + center + '" r="' + radius + '" ' +
          'fill="none" stroke="' + cat.color + '" stroke-width="' + strokeWidth + '" ' +
          'stroke-linecap="round" stroke-dasharray="' + dashArray + '" stroke-dashoffset="' + dashOffset + '" ' +
          'data-category="' + cat.id + '">' +
          '<title>' + cat.name + ': ' + formatRm(cat.spent) + ' (' + cat.sharePct.toFixed(1) + '%)</title>' +
          '</circle>'
        );
      }).join('');
    }

    const centerAmount = privacyMode ? 'RM ••••' : formatRm(totalSpent);

    container.innerHTML =
      '<div class="donut-wrap">' +
      '  <svg class="donut-svg" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" aria-label="Spending by category">' +
      '    <circle cx="' + center + '" cy="' + center + '" r="' + radius + '" fill="none" stroke="#F2F2F7" stroke-width="' + strokeWidth + '" />' +
      '    <g transform="rotate(-90 ' + center + ' ' + center + ')">' + segmentsSvg + '</g>' +
      '  </svg>' +
      '  <div class="donut-center">' +
      '    <span class="donut-center-label">Spent</span>' +
      '    <span class="donut-center-value ' + (privacyMode ? 'privacy-blur' : '') + '">' + centerAmount + '</span>' +
      '  </div>' +
      '</div>';
  }

  function renderDailyChart(container, dailyTotals, budgetTotal, daysInMonth, monthKey, privacyMode) {
    if (!container) return;

    const width = 560;
    const height = 178;
    const padLeft = 8;
    const padRight = 8;
    const padTop = 18;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const dailyPace = daysInMonth > 0 ? (budgetTotal / daysInMonth) : 0;
    const maxVal = Math.max(dailyPace * 1.4, Math.max.apply(null, dailyTotals.concat([20])));

    const barSlot = plotW / daysInMonth;
    const barW = Math.max(5, Math.min(12, barSlot * 0.58));

    const paceY = padTop + plotH - (dailyPace / maxVal) * plotH;

    let barsHtml = '';
    for (let i = 0; i < daysInMonth; i++) {
      const val = dailyTotals[i] || 0;
      const barH = val > 0 ? Math.max(4, (val / maxVal) * plotH) : 3;
      const x = padLeft + i * barSlot + (barSlot - barW) / 2;
      const y = padTop + plotH - barH;
      const isOverPace = val > dailyPace * 1.15;
      const fill = val === 0 ? '#ECECF0' : (isOverPace ? '#FF9F0A' : '#0071E3');
      const dayNum = i + 1;
      const labelDate = monthKey + '-' + (dayNum < 10 ? '0' + dayNum : dayNum);

      barsHtml +=
        '<rect class="daily-bar" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="' + (barW / 2).toFixed(1) + '" fill="' + fill + '">' +
        '<title>' + labelDate + ': ' + (privacyMode ? 'RM •••' : formatRm(val)) + '</title>' +
        '</rect>';
    }

    // X-axis landmark ticks (1, 8, 15, 22, end)
    const ticks = [1, 8, 15, 22, daysInMonth];
    const ticksHtml = ticks.map(function (d) {
      const x = padLeft + (d - 1) * barSlot + barSlot / 2;
      return '<text x="' + x.toFixed(1) + '" y="' + (height - 6) + '" text-anchor="middle" class="chart-axis-label">' + d + '</text>';
    }).join('');

    const paceLabel = privacyMode ? 'Daily pace' : ('Pace ' + formatRm(dailyPace) + '/day');

    container.innerHTML =
      '<svg class="daily-chart-svg" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" aria-label="Daily spending rhythm">' +
      '  <line x1="' + padLeft + '" y1="' + paceY.toFixed(1) + '" x2="' + (width - padRight) + '" y2="' + paceY.toFixed(1) + '" stroke="#AEAEB2" stroke-width="1" stroke-dasharray="4 4" />' +
      '  <text x="' + (width - padRight) + '" y="' + Math.max(11, paceY - 5).toFixed(1) + '" text-anchor="end" class="chart-pace-label">' + paceLabel + '</text>' +
      barsHtml +
      ticksHtml +
      '</svg>';
  }

  global.FA_CHARTS = {
    formatRm: formatRm,
    renderDonutChart: renderDonutChart,
    renderDailyChart: renderDailyChart
  };
})(window);
