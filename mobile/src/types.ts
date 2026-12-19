export type NemoMood = 'wave' | 'savings' | 'celebrate' | 'check' | 'thinking' | 'listening';

export type TabKey = 'home' | 'money' | 'chat' | 'plan' | 'settings';

export type CurrencyCode = 'USD' | 'INR' | 'EUR' | 'GBP';

export interface User {
  id: string;
  email: string;
  name: string;
  currency: CurrencyCode;
  avatar_color?: string;
  onboarding_completed: number | boolean;
  is_demo?: number | boolean;
  created_at?: string;
}

export interface FinancialProfile {
  ageRange: string;
  employmentStatus: string;
  occupation: string;
  primaryIncomeSource: string;
  additionalIncomeSources: string[];
  payFrequency: string;
  estimatedMonthlyIncome: number | null;
  estimatedExpenses: Record<string, number>;
  currentSavings: number;
  existingDebt: number;
  monthlyDebtRepayment: number;
  otherCommitments: number;
  goals: string[];
  challenges: string[];
  onboardingStep: number;
  onboardingMode: 'manual' | 'voice';
  updatedAt?: string;
}

export interface IncomeEntry {
  id: string;
  source: string;
  label: string;
  amount: number;
  frequency: string;
  is_estimated: number;
  date: string;
  created_at?: string;
}

export interface TransactionItem {
  id: string;
  statement_id?: string | null;
  type: 'expense' | 'income';
  amount: number;
  category: string;
  description: string;
  date: string;
  source?: string;
  is_recurring?: number | boolean;
  created_at?: string;
}

export interface BreakdownItem {
  category: string;
  label: string;
  color: string;
  softBg: string;
  essential: boolean;
  amount: number;
  sharePct: number;
}

export interface CategoryBudget {
  category: string;
  label: string;
  color: string;
  softBg: string;
  essential: boolean;
  spent: number;
  limit: number;
  remaining: number;
  pct: number;
  status: 'ok' | 'warning' | 'over' | 'unset';
}

export interface SavingsGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  remaining: number;
  pct: number;
  deadline?: string | null;
  icon: string;
  color: string;
}

export interface InsightItem {
  id: string;
  tone: 'mint' | 'coral' | 'lavender' | 'gold';
  title: string;
  body: string;
  actionLabel: string;
  actionTab: TabKey;
  prompt?: string;
}

export interface AlertItem {
  id: string;
  type: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  body: string;
  route: TabKey;
}

export interface DashboardSummary {
  monthlyIncome: number;
  totalExpenses: number;
  availableBalance: number;
  totalSavings: number;
  essentialsTotal: number;
  wantsTotal: number;
  savingsPotential: number;
  savingsRatePct: number;
  overallBudgetLimit: number;
  budgetUsedPct: number;
  budgetRemaining: number;
  dailySafeToSpend: number;
  daysRemaining: number;
  subscriptionsMonthly: number;
  subscriptionCount: number;
  existingDebt: number;
  monthlyDebtRepayment: number;
  incomeProvenance: 'actual' | 'statement' | 'estimate';
  expenseProvenance: 'actual' | 'statement' | 'estimate';
  hasActualExpenses: boolean;
  hasStatementData: boolean;
  isEstimated: boolean;
}

export interface DashboardSnapshot {
  month: string;
  currency: CurrencyCode;
  user: User;
  profile: FinancialProfile;
  summary: DashboardSummary;
  breakdown: BreakdownItem[];
  categoryBudgets: CategoryBudget[];
  incomeEntries: IncomeEntry[];
  recentTransactions: TransactionItem[];
  allMonthTransactions: TransactionItem[];
  recurringItems: TransactionItem[];
  subscriptionItems: TransactionItem[];
  goals: SavingsGoal[];
  insights: InsightItem[];
  alerts: AlertItem[];
  nemoMood: NemoMood;
  nemoBanner: string;
}

export interface ChatCard {
  type: 'metrics' | 'affordability' | 'bars' | 'split' | 'list';
  title: string;
  badge?: string;
  verdict?: string;
  rows?: { label: string; value: string; tone?: string }[];
  items?: { label: string; value: string; pct: number; color: string }[];
  essentials?: number;
  wants?: number;
  savings?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mood?: NemoMood;
  card?: ChatCard | null;
  followups?: string[];
  provider?: string;
  notice?: string | null;
  createdAt?: string;
}

export interface ConversationItem {
  id: string;
  title: string;
  mood: NemoMood;
  messageCount: number;
  lastMessage: string;
  updatedAt: string;
  createdAt: string;
}

export interface ExtractedTx {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: 'expense' | 'income';
  category: string;
  isRecurring?: boolean;
  confidence?: number;
}

export interface StatementPreview {
  id: string;
  filename: string;
  fileType: string;
  fileSize: number;
  status: string;
  summary: {
    transactionCount: number;
    incomeCount: number;
    expenseCount: number;
    totalIncome: number;
    totalExpenses: number;
    netCashFlow: number;
    recurringCount: number;
    categorySummary: { category: string; label: string; color: string; amount: number; sharePct: number }[];
  };
  transactions: ExtractedTx[];
}

export interface NotificationPrefs {
  budgetReminders: boolean;
  savingsReminders: boolean;
  spendingAlerts: boolean;
  monthlySummary: boolean;
  alertThresholdPct: number;
  reminderHour: number;
}
