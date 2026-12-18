import { CurrencyCode } from './types';

export interface CategoryMeta {
  id: string;
  label: string;
  icon: string;
  color: string;
  softBg: string;
  essential: boolean;
}

export const EXPENSE_CATEGORIES: CategoryMeta[] = [
  { id: 'housing', label: 'Housing', icon: 'home-outline', color: '#0FB8A3', softBg: '#E3FBF6', essential: true },
  { id: 'groceries', label: 'Groceries', icon: 'basket-outline', color: '#27B973', softBg: '#E6F9EF', essential: true },
  { id: 'transport', label: 'Transport', icon: 'car-outline', color: '#4A90E2', softBg: '#EBF3FE', essential: true },
  { id: 'utilities', label: 'Utilities', icon: 'flash-outline', color: '#F59E0B', softBg: '#FEF6E7', essential: true },
  { id: 'subscriptions', label: 'Subscriptions', icon: 'repeat-outline', color: '#8B72FF', softBg: '#F1EEFF', essential: false },
  { id: 'shopping', label: 'Shopping', icon: 'bag-handle-outline', color: '#FF7C8A', softBg: '#FFF0F2', essential: false },
  { id: 'entertainment', label: 'Dining & Fun', icon: 'cafe-outline', color: '#F26B4D', softBg: '#FFF1EC', essential: false },
  { id: 'healthcare', label: 'Healthcare', icon: 'medkit-outline', color: '#14B8A6', softBg: '#E6FAF8', essential: true },
  { id: 'debt', label: 'Debt Repayment', icon: 'card-outline', color: '#64748B', softBg: '#F1F5F9', essential: true },
  { id: 'other', label: 'Other', icon: 'ellipsis-horizontal-circle-outline', color: '#94A3B8', softBg: '#F4F6F8', essential: false },
];

export const INCOME_SOURCES = [
  { id: 'salary', label: 'Salary', icon: 'briefcase-outline', color: '#0FB8A3' },
  { id: 'freelance', label: 'Freelance', icon: 'sparkles-outline', color: '#4A90E2' },
  { id: 'business', label: 'Business', icon: 'storefront-outline', color: '#8B72FF' },
  { id: 'investments', label: 'Investments', icon: 'trending-up-outline', color: '#27B973' },
  { id: 'rental', label: 'Rental Income', icon: 'home-outline', color: '#F59E0B' },
  { id: 'scholarship', label: 'Allowance / Aid', icon: 'school-outline', color: '#FF7C8A' },
  { id: 'other', label: 'Other Income', icon: 'cash-outline', color: '#94A3B8' },
];

export const PAY_FREQUENCIES = [
  { id: 'weekly', label: 'Weekly', mult: 52 / 12 },
  { id: 'biweekly', label: 'Every 2 weeks', mult: 26 / 12 },
  { id: 'semimonthly', label: 'Twice a month', mult: 2 },
  { id: 'monthly', label: 'Monthly', mult: 1 },
  { id: 'annual', label: 'Yearly', mult: 1 / 12 },
];

export const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'];

export const EMPLOYMENT_OPTIONS = [
  { id: 'employed', label: 'Employed', desc: 'Regular paycheck', icon: 'briefcase-outline', bg: '#E3FBF6', color: '#0A8B7C' },
  { id: 'self-employed', label: 'Self-employed', desc: 'Variable monthly income', icon: 'laptop-outline', bg: '#EBF3FE', color: '#3B7DD8' },
  { id: 'student', label: 'Student', desc: 'Studying with some income', icon: 'school-outline', bg: '#F2EEFF', color: '#7155E8' },
  { id: 'between-roles', label: 'Between roles', desc: 'Planning the next step', icon: 'compass-outline', bg: '#FFF0F2', color: '#E05A6D' },
];

export const GOAL_OPTIONS = [
  { id: 'Build savings', desc: 'A calm cushion for surprises', icon: 'shield-checkmark-outline', color: '#0FB8A3', bg: '#E3FBF6' },
  { id: 'Reduce unnecessary spending', desc: 'Spot sneaky leaks early', icon: 'cut-outline', color: '#F26B4D', bg: '#FFF1EC' },
  { id: 'Manage monthly expenses', desc: 'Know where the paycheck goes', icon: 'pie-chart-outline', color: '#4A90E2', bg: '#EBF3FE' },
  { id: 'Reduce debt', desc: 'Make a steady payoff plan', icon: 'trending-down-outline', color: '#8B72FF', bg: '#F1EEFF' },
  { id: 'Save for a major purchase', desc: 'Home, car, trip, or upgrade', icon: 'airplane-outline', color: '#F59E0B', bg: '#FEF6E7' },
  { id: 'Improve overall financial wellness', desc: 'Less stress around money', icon: 'heart-outline', color: '#FF7C8A', bg: '#FFF0F2' },
];

export const CHALLENGE_OPTIONS = [
  { id: 'Difficulty saving money', icon: 'wallet-outline' },
  { id: 'Spending more than planned', icon: 'alert-circle-outline' },
  { id: 'Not knowing how to allocate a paycheck', icon: 'layers-outline' },
  { id: 'Difficulty managing expenses', icon: 'receipt-outline' },
  { id: 'Not having a clear financial plan', icon: 'map-outline' },
];

export const CURRENCIES: Record<CurrencyCode, { code: CurrencyCode; symbol: string; name: string }> = {
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
};

export const GOAL_ICONS = [
  { id: 'shield', icon: 'shield-checkmark-outline', color: '#0FB8A3' },
  { id: 'airplane', icon: 'airplane-outline', color: '#8B72FF' },
  { id: 'laptop', icon: 'laptop-outline', color: '#F59E0B' },
  { id: 'home', icon: 'home-outline', color: '#4A90E2' },
  { id: 'car', icon: 'car-sport-outline', color: '#F26B4D' },
  { id: 'heart', icon: 'heart-outline', color: '#FF7C8A' },
];

export function getCategoryMeta(id: string): CategoryMeta {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function getIncomeSourceMeta(id: string) {
  return INCOME_SOURCES.find((s) => s.id === id) || INCOME_SOURCES[INCOME_SOURCES.length - 1];
}

export function getGoalIconName(id: string) {
  return GOAL_ICONS.find((g) => g.id === id)?.icon || 'wallet-outline';
}

export function formatMoney(amount: number | null | undefined, currency: CurrencyCode = 'USD', compact = false): string {
  const num = Number(amount) || 0;
  const meta = CURRENCIES[currency] || CURRENCIES.USD;
  const abs = Math.abs(num);
  if (compact && abs >= 1000) {
    const k = abs >= 10000 ? Math.round(abs / 1000) : Math.round(abs / 100) / 10;
    return `${num < 0 ? '-' : ''}${meta.symbol}${k}k`;
  }
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}${meta.symbol}${formatted}`;
}

export function toMonthly(amount: number, frequency: string): number {
  const f = PAY_FREQUENCIES.find((x) => x.id === frequency);
  return Math.round((Number(amount) || 0) * (f ? f.mult : 1));
}

export function shortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
