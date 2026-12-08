/* Financial Automate - Data Model, Malaysian Statutory Helpers & Seed Data */
(function (global) {
  'use strict';

  const CATEGORIES = [
    { id: 'dining', name: 'Food & Dining', color: '#FF9F0A', soft: 'rgba(255, 159, 10, 0.12)', defaultBudget: 750, icon: 'utensils' },
    { id: 'coffee', name: 'Coffee & Cafes', color: '#AF52DE', soft: 'rgba(175, 82, 222, 0.12)', defaultBudget: 250, icon: 'coffee' },
    { id: 'groceries', name: 'Groceries', color: '#34C759', soft: 'rgba(52, 199, 89, 0.12)', defaultBudget: 600, icon: 'bag' },
    { id: 'transport', name: 'Transport & Fuel', color: '#0071E3', soft: 'rgba(0, 113, 227, 0.12)', defaultBudget: 450, icon: 'car' },
    { id: 'shopping', name: 'Shopping & Lifestyle', color: '#FF375F', soft: 'rgba(255, 55, 95, 0.12)', defaultBudget: 500, icon: 'tag' },
    { id: 'bills', name: 'Bills & Utilities', color: '#5856D6', soft: 'rgba(88, 86, 214, 0.12)', defaultBudget: 550, icon: 'bolt' },
    { id: 'transfers', name: 'Transfers & Others', color: '#32ADE6', soft: 'rgba(50, 173, 230, 0.12)', defaultBudget: 300, icon: 'swap' }
  ];

  const PAYMENT_METHODS = [
    { id: 'apple_pay', name: 'Apple Pay', short: 'Apple Pay', badgeBg: '#1D1D1F', badgeText: '#FFFFFF', accent: '#1D1D1F' },
    { id: 'samsung_pay', name: 'Samsung Pay', short: 'Samsung Pay', badgeBg: '#034EA2', badgeText: '#FFFFFF', accent: '#034EA2' },
    { id: 'duitnow_qr', name: 'DuitNow QR', short: 'DuitNow QR', badgeBg: '#ED006C', badgeText: '#FFFFFF', accent: '#ED006C' },
    { id: 'manual', name: 'Card / Manual', short: 'Manual', badgeBg: '#E5E5EA', badgeText: '#1D1D1F', accent: '#86868B' }
  ];

  const MERCHANT_CATEGORY_RULES = [
    { category: 'coffee', keywords: ['zus', 'starbucks', 'coffee bean', 'gigi', 'kenangan', 'luckin', 'bask bear', 'chagee', 'tealive', 'mixue', 'cafe', 'roastery', 'kopi'] },
    { category: 'groceries', keywords: ['jaya grocer', 'village grocer', 'lotus', 'aeon big', 'mydin', '99 speedmart', 'kk mart', 'familymart', 'family mart', '7-eleven', '7 eleven', 'grocer', 'supermarket', 'bens independent', 'mercato'] },
    { category: 'transport', keywords: ['shell', 'petronas', 'petron', 'caltex', 'bhp', 'setel', 'grab', 'indrive', 'touch n go', 'tng', 'rapidkl', 'mrt', 'ktm', 'parking', 'plus', 'toll', 'airasia'] },
    { category: 'bills', keywords: ['tnb', 'tenaga', 'syabas', 'air selangor', 'indah water', 'maxis', 'celcom', 'digi', 'u mobile', 'unifi', 'time', 'astro', 'icloud', 'apple.com', 'spotify', 'netflix', 'youtube'] },
    { category: 'shopping', keywords: ['uniqlo', 'zara', 'h&m', 'padini', 'mr diy', 'mr. diy', 'daiso', 'watsons', 'guardian', 'apple store', 'machines', 'switch', 'shopee', 'lazada', 'ikea', 'decathlon', 'sephora', 'cotton on'] },
    { category: 'dining', keywords: ['pelita', 'mamak', 'nasi kandar', 'kfc', 'mcdonald', 'mcd', 'burger king', 'nando', 'sushi', 'ramen', 'grill', 'kitchen', 'restaurant', 'restoran', 'bistro', 'foodpanda', 'grabfood', 'hawker', 'bakery', 'secret recipe', 'oriental kopi'] },
    { category: 'transfers', keywords: ['duitnow', 'transfer', 'tabung', 'gift', 'split', 'refund', 'topup', 'reload'] }
  ];

  const SAMPLE_NOTIFICATIONS = [
    {
      label: 'Apple Pay · Zus Coffee',
      text: 'Maybank: Your Apple Pay card ending 4821 was charged MYR 13.90 at ZUS COFFEE - KLCC on 08/12/2026 09:14.'
    },
    {
      label: 'Samsung Pay · Shell',
      text: 'CIMB Alert: Samsung Pay transaction of RM 65.00 at SHELL STATION JALAN AMPANG approved on 08 Dec 2026.'
    },
    {
      label: 'DuitNow QR · Nasi Kandar',
      text: 'MAE: DuitNow QR payment of RM 16.50 to NASI KANDAR PELITA SDN BHD was successful. Ref: DN20261208991.'
    },
    {
      label: 'Apple Pay · Village Grocer',
      text: 'Apple Wallet: RM 124.80 paid to Village Grocer Bangsar via Apple Pay (Visa •••• 1094).'
    },
    {
      label: 'DuitNow QR · Chagee',
      text: 'TNG eWallet: You paid RM 17.90 via DuitNow QR to CHAGEE PAVILION KL.'
    }
  ];

  function estimateSocso(gross) {
    const g = Math.max(0, Number(gross) || 0);
    if (g === 0) return 0;
    // Malaysian PERKESO insured wage ceiling (RM 6,000 cap -> ~RM 29.75 employee share)
    const capped = Math.min(g, 6000);
    return Number((capped * 0.00496).toFixed(2));
  }

  function estimateEis(gross) {
    const g = Math.max(0, Number(gross) || 0);
    if (g === 0) return 0;
    // Malaysian EIS/SIP 0.2% employee contribution capped at RM 6,000 (~RM 11.90)
    const capped = Math.min(g, 6000);
    return Number((Math.min(11.9, capped * 0.002)).toFixed(2));
  }

  function calculateSalaryBreakdown(payroll) {
    const gross = Math.max(0, Number(payroll.grossSalary) || 0);
    const epfRate = payroll.epfEnabled ? Math.max(0, Number(payroll.epfRate) || 0) : 0;
    const epf = Number(((gross * epfRate) / 100).toFixed(2));
    const employerEpf = Number(((gross * (Number(payroll.employerEpfRate) || 12)) / 100).toFixed(2));

    const socso = payroll.socsoEnabled
      ? (payroll.socsoAuto ? estimateSocso(gross) : Math.max(0, Number(payroll.socsoCustom) || 0))
      : 0;

    const eis = payroll.eisEnabled
      ? (payroll.eisAuto ? estimateEis(gross) : Math.max(0, Number(payroll.eisCustom) || 0))
      : 0;

    const pcb = payroll.pcbEnabled ? Math.max(0, Number(payroll.pcbAmount) || 0) : 0;

    const mandatoryTotal = Number((epf + socso + eis + pcb).toFixed(2));
    const netTakeHome = Number(Math.max(0, gross - mandatoryTotal).toFixed(2));

    const commitments = Array.isArray(payroll.commitments) ? payroll.commitments : [];
    const commitmentsTotal = Number(
      commitments
        .filter((c) => c.enabled !== false)
        .reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0)
        .toFixed(2)
    );

    const spendableAfterCommitments = Number(Math.max(0, netTakeHome - commitmentsTotal).toFixed(2));

    return {
      gross,
      epf,
      employerEpf,
      socso,
      eis,
      pcb,
      mandatoryTotal,
      netTakeHome,
      commitmentsTotal,
      spendableAfterCommitments
    };
  }

  function getDefaultCategoryBudgets() {
    const budgets = {};
    CATEGORIES.forEach((cat) => {
      budgets[cat.id] = cat.defaultBudget;
    });
    return budgets;
  }

  function createSeedState() {
    const defaultCategoryBudgets = getDefaultCategoryBudgets();

    const defaultPayroll = {
      grossSalary: 6800,
      epfEnabled: true,
      epfRate: 11,
      employerEpfRate: 13,
      socsoEnabled: true,
      socsoAuto: true,
      socsoCustom: 29.75,
      eisEnabled: true,
      eisAuto: true,
      eisCustom: 11.9,
      pcbEnabled: true,
      pcbAmount: 215,
      commitments: [
        { id: 'c-rent', name: 'Room / Residence', amount: 1100, enabled: true },
        { id: 'c-ptptn', name: 'PTPTN / Education', amount: 200, enabled: true },
        { id: 'c-takaful', name: 'Medical Takaful', amount: 180, enabled: true }
      ]
    };

    const transactions = [
      // December 2026 (current month up to Dec 8)
      { id: 'tx-101', date: '2026-12-08T09:12:00', merchant: 'Zus Coffee KLCC', amount: 13.90, category: 'coffee', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Spanish Latte' },
      { id: 'tx-102', date: '2026-12-07T20:15:00', merchant: 'Village Grocer Bangsar', amount: 138.40, category: 'groceries', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Weekly groceries' },
      { id: 'tx-103', date: '2026-12-07T13:20:00', merchant: 'Nasi Kandar Pelita', amount: 18.50, category: 'dining', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Lunch with colleagues' },
      { id: 'tx-104', date: '2026-12-06T18:45:00', merchant: 'Uniqlo Pavilion', amount: 129.90, category: 'shopping', method: 'samsung_pay', source: 'Auto · Samsung Pay', note: 'AIRism tee & socks' },
      { id: 'tx-105', date: '2026-12-06T11:05:00', merchant: 'Shell Jalan Ampang', amount: 70.00, category: 'transport', method: 'samsung_pay', source: 'Auto · Samsung Pay', note: 'RON95 full tank' },
      { id: 'tx-106', date: '2026-12-05T19:30:00', merchant: 'Oriental Kopi Mid Valley', amount: 54.60, category: 'dining', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Dinner' },
      { id: 'tx-107', date: '2026-12-05T08:50:00', merchant: 'Gigi Coffee Nu Sentral', amount: 12.50, category: 'coffee', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Americano' },
      { id: 'tx-108', date: '2026-12-04T21:10:00', merchant: 'TNB & Unifi Auto-Debit', amount: 248.00, category: 'bills', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Electricity + Fibre' },
      { id: 'tx-109', date: '2026-12-04T12:40:00', merchant: 'Grab Ride to Sentral', amount: 22.00, category: 'transport', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Morning commute' },
      { id: 'tx-110', date: '2026-12-03T17:15:00', merchant: '99 Speedmart', amount: 46.20, category: 'groceries', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Household essentials' },
      { id: 'tx-111', date: '2026-12-02T15:00:00', merchant: 'Apple iCloud+ & Music', amount: 29.80, category: 'bills', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Monthly subscriptions' },
      { id: 'tx-112', date: '2026-12-02T13:05:00', merchant: 'Restoran Ali Maju', amount: 14.20, category: 'dining', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Teh tarik & roti' },
      { id: 'tx-113', date: '2026-12-01T19:40:00', merchant: 'Watsons TRX', amount: 64.50, category: 'shopping', method: 'samsung_pay', source: 'Auto · Samsung Pay', note: 'Skincare & toiletries' },
      { id: 'tx-114', date: '2026-12-01T10:15:00', merchant: 'Split Dinner Transfer', amount: 45.00, category: 'transfers', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Paid to Arif via DuitNow' },

      // November 2026 (previous month for comparison)
      { id: 'tx-201', date: '2026-11-29T19:00:00', merchant: 'Jaya Grocer Starling', amount: 215.60, category: 'groceries', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Monthly restock' },
      { id: 'tx-202', date: '2026-11-26T13:10:00', merchant: 'Sushi Zanmai', amount: 88.40, category: 'dining', method: 'samsung_pay', source: 'Auto · Samsung Pay', note: 'Lunch' },
      { id: 'tx-203', date: '2026-11-22T10:30:00', merchant: 'Petronas Setel', amount: 140.00, category: 'transport', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Fuel & Touch n Go reload' },
      { id: 'tx-204', date: '2026-11-18T16:15:00', merchant: 'Starbucks Reserve', amount: 42.00, category: 'coffee', method: 'apple_pay', source: 'Auto · Apple Pay', note: 'Coffee & pastry' },
      { id: 'tx-205', date: '2026-11-15T14:20:00', merchant: 'Maxis & TNB', amount: 310.00, category: 'bills', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Monthly utilities' },
      { id: 'tx-206', date: '2026-11-10T20:05:00', merchant: 'Mr. DIY Mid Valley', amount: 74.80, category: 'shopping', method: 'duitnow_qr', source: 'Auto · DuitNow QR', note: 'Home organizers' }
    ];

    return {
      appName: 'Financial Automate',
      currency: 'RM',
      autoCaptureEnabled: {
        apple_pay: true,
        samsung_pay: true,
        duitnow_qr: true
      },
      privacyMode: false,
      selectedMonth: '2026-12',
      monthlyBudgets: {
        '2026-12': {
          useCategorySum: true,
          totalBudget: 3400,
          categories: Object.assign({}, defaultCategoryBudgets)
        },
        '2026-11': {
          useCategorySum: true,
          totalBudget: 3400,
          categories: Object.assign({}, defaultCategoryBudgets)
        }
      },
      payroll: defaultPayroll,
      transactions
    };
  }

  global.FA_DATA = {
    CATEGORIES,
    PAYMENT_METHODS,
    MERCHANT_CATEGORY_RULES,
    SAMPLE_NOTIFICATIONS,
    estimateSocso,
    estimateEis,
    calculateSalaryBreakdown,
    getDefaultCategoryBudgets,
    createSeedState
  };
})(window);
