/* Financial Automate - Notification, SMS & Receipt Auto-Parser */
(function (global) {
  'use strict';

  function detectCategory(merchant, rawText) {
    const haystack = ((merchant || '') + ' ' + (rawText || '')).toLowerCase();
    const rules = global.FA_DATA.MERCHANT_CATEGORY_RULES;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      for (let j = 0; j < rule.keywords.length; j++) {
        if (haystack.indexOf(rule.keywords[j]) !== -1) {
          return rule.category;
        }
      }
    }
    if (haystack.indexOf('duitnow') !== -1 && haystack.indexOf('transfer') !== -1) {
      return 'transfers';
    }
    return 'dining';
  }

  function detectPaymentMethod(text) {
    const lower = (text || '').toLowerCase();
    if (lower.indexOf('apple pay') !== -1 || lower.indexOf('apple wallet') !== -1 || lower.indexOf('applepay') !== -1) {
      return 'apple_pay';
    }
    if (lower.indexOf('samsung pay') !== -1 || lower.indexOf('samsung wallet') !== -1 || lower.indexOf('samsungpay') !== -1) {
      return 'samsung_pay';
    }
    if (lower.indexOf('duitnow') !== -1 || lower.indexOf('qr pay') !== -1 || lower.indexOf('qrpay') !== -1 || lower.indexOf('tng ewallet') !== -1 || lower.indexOf('mae') !== -1) {
      return 'duitnow_qr';
    }
    return 'manual';
  }

  function extractAmount(text) {
    const patterns = [
      /(?:RM|MYR)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
      /(?:amount|total|charged|paid)\s*(?:of|:)?\s*(?:RM|MYR)?\s*([0-9]+(?:\.[0-9]{1,2})?)/i
    ];
    for (let i = 0; i < patterns.length; i++) {
      const match = (text || '').match(patterns[i]);
      if (match && match[1]) {
        const val = parseFloat(match[1].replace(/,/g, ''));
        if (!isNaN(val) && val > 0) return Number(val.toFixed(2));
      }
    }
    return null;
  }

  function cleanMerchantName(raw) {
    if (!raw) return 'Unknown Merchant';
    return raw
      .replace(/\s+(?:on\s+\d{1,2}[\/-]\d{1,2}.*|via\s+.*|was\s+successful.*|approved.*|\(visa.*|\(mastercard.*|ref[:\s].*)$/i, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s\-:]+|[\s\-:.]+$/g, '')
      .split(' ')
      .map(function (w) {
        if (w.length <= 3 && w === w.toUpperCase()) return w;
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ') || 'Unknown Merchant';
  }

  function extractMerchant(text) {
    const patterns = [
      /(?:\bat\b|\bto\b)\s+([A-Za-z0-9&'.,\-\/\s]{2,55}?)(?=\s+(?:on\s+\d|via\s+|was\s+|approved|ref\b|\(|\d{2}[\/\-]\d{2}|$)|[.\n]|$)/i,
      /merchant\s*:\s*([^\n,]+)/i,
      /recipient\s*:\s*([^\n,]+)/i
    ];
    for (let i = 0; i < patterns.length; i++) {
      const match = (text || '').match(patterns[i]);
      if (match && match[1]) {
        const cleaned = cleanMerchantName(match[1]);
        if (cleaned && cleaned.toLowerCase() !== 'apple pay' && cleaned.toLowerCase() !== 'samsung pay' && cleaned.toLowerCase() !== 'duitnow qr') {
          return cleaned;
        }
      }
    }
    return 'Quick Capture Merchant';
  }

  function getLocalIsoNow() {
    const d = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function parseNotificationText(text, fallbackDateIso) {
    const trimmed = (text || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Paste a bank SMS, Apple Pay/Samsung Pay alert, or DuitNow QR receipt first.' };
    }

    const amount = extractAmount(trimmed);
    if (!amount) {
      return { ok: false, error: 'Could not detect an amount (e.g. RM 18.50 or MYR 42.00).' };
    }

    const method = detectPaymentMethod(trimmed);
    const merchant = extractMerchant(trimmed);
    const category = detectCategory(merchant, trimmed);

    const methodObj = global.FA_DATA.PAYMENT_METHODS.find(function (m) { return m.id === method; });
    const sourceLabel = method === 'manual' ? 'Parsed · Manual' : ('Auto · ' + methodObj.short);

    return {
      ok: true,
      transaction: {
        merchant: merchant,
        amount: amount,
        category: category,
        method: method,
        date: fallbackDateIso || getLocalIsoNow(),
        source: sourceLabel,
        note: 'Captured from notification text'
      }
    };
  }

  function parseUrlCapture(searchString) {
    if (!searchString) return null;
    const params = new URLSearchParams(searchString);
    if (params.get('auto') !== '1' && !params.get('capture') && !params.get('amount')) return null;

    const amount = parseFloat(params.get('amount') || '0');
    if (isNaN(amount) || amount <= 0) return null;

    const rawMethod = params.get('channel') || params.get('method') || params.get('rail') || '';
    const detectedFromText = detectPaymentMethod((params.get('merchant') || '') + ' ' + (params.get('note') || ''));
    const method = normalizePaymentMethod(rawMethod) || (detectedFromText !== 'manual' ? detectedFromText : 'apple_pay');

    const methodObj = global.FA_DATA.PAYMENT_METHODS.find(function (m) { return m.id === method; });
    const merchant = (params.get('merchant') || ((methodObj ? methodObj.short : 'Auto') + ' Payment')).trim();
    const category = params.get('category') || detectCategory(merchant, params.get('note') || '');
    const ref = (params.get('ref') || '').trim();

    return {
      merchant: merchant,
      amount: Number(amount.toFixed(2)),
      category: category,
      method: method,
      date: params.get('date') || getLocalIsoNow(),
      source: 'Auto · ' + (methodObj ? methodObj.short : 'Rail'),
      note: params.get('note') || 'Captured via URL automation',
      ref: ref
    };
  }

  function normalizePaymentMethod(raw) {
    const lower = String(raw || '').toLowerCase().trim();
    if (!lower) return null;
    if (
      lower.indexOf('apple pay') !== -1 ||
      lower.indexOf('apple wallet') !== -1 ||
      lower.indexOf('applepay') !== -1 ||
      lower === 'ap' ||
      lower === 'apple_pay'
    ) {
      return 'apple_pay';
    }
    if (
      lower.indexOf('samsung pay') !== -1 ||
      lower.indexOf('samsung wallet') !== -1 ||
      lower.indexOf('samsungpay') !== -1 ||
      lower.indexOf('galaxy pay') !== -1 ||
      lower === 'sp' ||
      lower === 'samsung_pay'
    ) {
      return 'samsung_pay';
    }
    if (
      lower.indexOf('duitnow') !== -1 ||
      lower.indexOf('duit now') !== -1 ||
      lower.indexOf('qr pay') !== -1 ||
      lower.indexOf('qrpay') !== -1 ||
      /\bqr\b/.test(lower) ||
      lower.indexOf('tng ewallet') !== -1 ||
      lower.indexOf('tng') !== -1 ||
      lower.indexOf('mae') !== -1 ||
      lower === 'dn' ||
      lower === 'duitnow_qr'
    ) {
      return 'duitnow_qr';
    }
    if (lower === 'manual' || lower === 'card') {
      return 'manual';
    }
    return null;
  }

  function detectPaymentMethod(text) {
    return normalizePaymentMethod(text) || 'manual';
  }

 global.FA_PARSER = {
    normalizePaymentMethod: normalizePaymentMethod,
    detectCategory: detectCategory,
    detectPaymentMethod: detectPaymentMethod,
    parseNotificationText: parseNotificationText,
    parseUrlCapture: parseUrlCapture
  };
})(window);
