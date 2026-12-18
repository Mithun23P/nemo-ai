export const EXPENSE_CATEGORIES = [
  { id: 'housing', label: 'Housing', color: '#0FB8A3', softBg: '#E3FBF6', essential: true, keywords: ['rent', 'mortgage', 'landlord', 'apartment', 'lease', 'housing', 'property', 'hoa'] },
  { id: 'groceries', label: 'Groceries', color: '#27B973', softBg: '#E6F9EF', essential: true, keywords: ['grocery', 'groceries', 'trader joe', 'whole foods', 'walmart', 'costco', 'aldi', 'kroger', 'target market', 'supermarket', 'fresh', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart'] },
  { id: 'transport', label: 'Transport', color: '#4A90E2', softBg: '#EBF3FE', essential: true, keywords: ['uber', 'lyft', 'ola', 'rapido', 'metro', 'subway', 'transit', 'bus', 'train', 'fuel', 'gas', 'shell', 'chevron', 'bp', 'parking', 'toll', 'commute', 'petrol'] },
  { id: 'utilities', label: 'Utilities', color: '#F59E0B', softBg: '#FEF6E7', essential: true, keywords: ['electric', 'electricity', 'water', 'gas bill', 'internet', 'wifi', 'comcast', 'verizon', 'at&t', 't-mobile', 'jio', 'airtel', 'utility', 'utilities', 'power', 'phone bill', 'broadband'] },
  { id: 'subscriptions', label: 'Subscriptions', color: '#8B72FF', softBg: '#F1EEFF', essential: false, keywords: ['netflix', 'spotify', 'apple.com', 'icloud', 'youtube', 'disney', 'hulu', 'hbo', 'max', 'prime', 'amazon prime', 'chatgpt', 'openai', 'notion', 'adobe', 'gym', 'planet fitness', 'cult', 'dropbox', 'subscription', 'membership'] },
  { id: 'shopping', label: 'Shopping', color: '#FF7C8A', softBg: '#FFF0F2', essential: false, keywords: ['amazon', 'target', 'zara', 'h&m', 'nike', 'apple store', 'best buy', 'flipkart', 'myntra', 'etsy', 'shop', 'store', 'mall', 'uniqlo', 'sephora', 'clothing', 'apparel', 'electronics'] },
  { id: 'entertainment', label: 'Dining & Fun', color: '#F26B4D', softBg: '#FFF1EC', essential: false, keywords: ['starbucks', 'coffee', 'cafe', 'restaurant', 'chipotle', 'mcdonald', 'domino', 'pizza', 'swiggy', 'zomato', 'doordash', 'ubereats', 'movie', 'cinema', 'amc', 'concert', 'bar', 'brewery', 'bowling', 'game', 'steam', 'dining', 'lunch', 'dinner'] },
  { id: 'healthcare', label: 'Healthcare', color: '#14B8A6', softBg: '#E6FAF8', essential: true, keywords: ['pharmacy', 'cvs', 'walgreens', 'apollo', 'hospital', 'clinic', 'doctor', 'dental', 'dentist', 'vision', 'health', 'medical', 'insurance', 'lab'] },
  { id: 'debt', label: 'Debt Repayment', color: '#64748B', softBg: '#F1F5F9', essential: true, keywords: ['loan', 'credit card', 'emi', 'chase card', 'amex', 'student loan', 'navient', 'sofi', 'repayment', 'installment', 'auto loan'] },
  { id: 'other', label: 'Other', color: '#94A3B8', softBg: '#F4F6F8', essential: false, keywords: [] },
];

export const INCOME_SOURCES = [
  { id: 'salary', label: 'Salary', color: '#0FB8A3' },
  { id: 'freelance', label: 'Freelance', color: '#4A90E2' },
  { id: 'business', label: 'Business', color: '#8B72FF' },
  { id: 'investments', label: 'Investments', color: '#27B973' },
  { id: 'rental', label: 'Rental Income', color: '#F59E0B' },
  { id: 'scholarship', label: 'Allowance / Aid', color: '#FF7C8A' },
  { id: 'other', label: 'Other Income', color: '#94A3B8' },
];

export const PAY_FREQUENCIES = [
  { id: 'weekly', label: 'Weekly', monthlyMultiplier: 52 / 12 },
  { id: 'biweekly', label: 'Every 2 weeks', monthlyMultiplier: 26 / 12 },
  { id: 'semimonthly', label: 'Twice a month', monthlyMultiplier: 2 },
  { id: 'monthly', label: 'Monthly', monthlyMultiplier: 1 },
  { id: 'annual', label: 'Yearly', monthlyMultiplier: 1 / 12 },
];

export const CURRENCIES = {
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
};

export function getCategoryMeta(id) {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function normalizeToMonthly(amount, frequency = 'monthly') {
  const num = Number(amount) || 0;
  const freq = PAY_FREQUENCIES.find((f) => f.id === frequency);
  return Math.round(num * (freq ? freq.monthlyMultiplier : 1) * 100) / 100;
}

export function categorizeDescription(description = '', type = 'expense') {
  const lower = description.toLowerCase();
  if (type === 'income') {
    if (/(payroll|salary|direct dep|wages|paycheck|employer|stipend)/.test(lower)) return 'salary';
    if (/(upwork|fiverr|freelance|consulting|client|invoice)/.test(lower)) return 'freelance';
    if (/(dividend|interest|robinhood|vanguard|fidelity|zerodha|mutual fund)/.test(lower)) return 'investments';
    if (/(rent received|tenant|airbnb)/.test(lower)) return 'rental';
    return 'other';
  }
  for (const cat of EXPENSE_CATEGORIES) {
    if (cat.id === 'other') continue;
    for (const kw of cat.keywords) {
      if (lower.includes(kw)) return cat.id;
    }
  }
  return 'other';
}

export function isRecurringHint(description = '', category = '') {
  if (category === 'subscriptions' || category === 'housing' || category === 'utilities' || category === 'debt') {
    return true;
  }
  return /(netflix|spotify|icloud|apple\.com|youtube|disney|hulu|prime|gym|membership|monthly|subscription|insurance|internet|mobile|rent|loan|emi)/i.test(description);
}

export function formatMoney(amount, currency = 'USD') {
  const meta = CURRENCIES[currency] || CURRENCIES.USD;
  const abs = Math.abs(Number(amount) || 0);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${amount < 0 ? '-' : ''}${meta.symbol}${formatted}`;
}
