import { EXPENSE_CATEGORIES, formatMoney, getCategoryMeta, normalizeToMonthly } from './categories.js';
import { getFullProfile } from './db.js';

export function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function previousMonthKey() {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function buildFinancialSnapshot(db, userId, targetMonth = currentMonthKey()) {
  const bundle = getFullProfile(db, userId);
  if (!bundle) return null;
  const { user, profile } = bundle;
  const currency = user.currency || 'USD';

  const incomeRows = db
    .prepare('SELECT * FROM income_entries WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(userId);
  const txRows = db
    .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(userId);
  const budgetRows = db
    .prepare('SELECT * FROM budgets WHERE user_id = ?')
    .all(userId);
  const goalRows = db
    .prepare('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId);
  const statementCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM bank_statements WHERE user_id = ? AND confirmed = 1')
    .get(userId);

  const monthTx = txRows.filter((t) => (t.date || '').startsWith(targetMonth));
  const actualMonthExpenses = monthTx.filter((t) => t.type === 'expense');
  const actualMonthIncomeTx = monthTx.filter((t) => t.type === 'income');

  // Determine income: actual recorded monthly entries + statement income tx OR profile estimate
  const monthlyFromIncomeEntries = incomeRows.reduce((sum, entry) => {
    return sum + normalizeToMonthly(entry.amount, entry.frequency);
  }, 0);
  const statementIncomeMonth = actualMonthIncomeTx
    .filter((t) => t.source === 'statement')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const manualIncomeTxMonth = actualMonthIncomeTx
    .filter((t) => t.source !== 'statement')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  let monthlyIncome = 0;
  let incomeProvenance = 'estimate';
  if (monthlyFromIncomeEntries > 0) {
    monthlyIncome = monthlyFromIncomeEntries + manualIncomeTxMonth;
    const anyActual = incomeRows.some((r) => !r.is_estimated) || manualIncomeTxMonth > 0;
    incomeProvenance = anyActual ? 'actual' : 'estimate';
  } else if (statementIncomeMonth + manualIncomeTxMonth > 0) {
    monthlyIncome = statementIncomeMonth + manualIncomeTxMonth;
    incomeProvenance = statementIncomeMonth > 0 ? 'statement' : 'actual';
  } else if (profile.estimatedMonthlyIncome) {
    monthlyIncome = Number(profile.estimatedMonthlyIncome) || 0;
    incomeProvenance = 'estimate';
  }

  // Category spend: use actual transactions when present; fall back to onboarding estimates if no actual expense transactions exist this month
  const actualExpenseByCategory = {};
  for (const tx of actualMonthExpenses) {
    actualExpenseByCategory[tx.category] = (actualExpenseByCategory[tx.category] || 0) + Number(tx.amount || 0);
  }
  const hasActualExpenses = actualMonthExpenses.length > 0;
  const hasStatementData = Number(statementCountRow?.cnt || 0) > 0 || actualMonthExpenses.some((t) => t.source === 'statement');

  const estimatedExpensesMap = profile.estimatedExpenses || {};
  const estimatedExpensesTotal = Object.values(estimatedExpensesMap).reduce((s, v) => s + (Number(v) || 0), 0);

  const effectiveByCategory = {};
  let expenseProvenance = 'estimate';
  if (hasActualExpenses) {
    expenseProvenance = hasStatementData ? 'statement' : 'actual';
    for (const [k, v] of Object.entries(actualExpenseByCategory)) {
      effectiveByCategory[k] = Math.round(v * 100) / 100;
    }
  } else {
    expenseProvenance = 'estimate';
    for (const [k, v] of Object.entries(estimatedExpensesMap)) {
      const n = Number(v) || 0;
      if (n > 0) effectiveByCategory[k] = n;
    }
    if ((Number(profile.monthlyDebtRepayment) || 0) > 0 && !effectiveByCategory.debt) {
      effectiveByCategory.debt = Number(profile.monthlyDebtRepayment);
    }
  }

  const totalExpenses = Math.round(Object.values(effectiveByCategory).reduce((s, v) => s + v, 0) * 100) / 100;
  const availableBalance = Math.round((monthlyIncome - totalExpenses) * 100) / 100;

  // Category breakdown sorted descending
  const breakdown = Object.entries(effectiveByCategory)
    .map(([category, amount]) => {
      const meta = getCategoryMeta(category);
      return {
        category,
        label: meta.label,
        color: meta.color,
        softBg: meta.softBg,
        essential: meta.essential,
        amount: Math.round(amount * 100) / 100,
        sharePct: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  // Essentials vs Wants vs Savings
  const essentialsTotal = breakdown.filter((b) => b.essential).reduce((s, b) => s + b.amount, 0);
  const wantsTotal = breakdown.filter((b) => !b.essential).reduce((s, b) => s + b.amount, 0);
  const savingsPotential = Math.max(0, availableBalance);

  // Budgets
  const budgetMap = {};
  let overallBudgetLimit = 0;
  for (const b of budgetRows) {
    if (b.category === '__overall__') {
      overallBudgetLimit = Number(b.monthly_limit) || 0;
    } else {
      budgetMap[b.category] = Number(b.monthly_limit) || 0;
    }
  }
  if (!overallBudgetLimit) {
    const sumCats = Object.values(budgetMap).reduce((s, v) => s + v, 0);
    overallBudgetLimit = sumCats > 0 ? sumCats : Math.round(Math.max(totalExpenses, monthlyIncome * 0.8));
  }

  const categoryBudgets = EXPENSE_CATEGORIES.map((cat) => {
    const spent = effectiveByCategory[cat.id] || 0;
    const limit = budgetMap[cat.id] ?? 0;
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    return {
      category: cat.id,
      label: cat.label,
      color: cat.color,
      softBg: cat.softBg,
      essential: cat.essential,
      spent: Math.round(spent * 100) / 100,
      limit: Math.round(limit * 100) / 100,
      remaining: Math.round((limit - spent) * 100) / 100,
      pct,
      status: limit <= 0 ? 'unset' : pct > 100 ? 'over' : pct >= 80 ? 'warning' : 'ok',
    };
  });

  const budgetUsedPct = overallBudgetLimit > 0 ? Math.round((totalExpenses / overallBudgetLimit) * 100) : 0;

  // Days left in month for safe-to-spend
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = Math.max(1, daysInMonth - now.getDate() + 1);
  const dailySafeToSpend = Math.max(0, Math.round((availableBalance / daysRemaining) * 100) / 100);

  // Recurring / subscriptions
  const recurringTx = actualMonthExpenses.filter((t) => Boolean(t.is_recurring) || t.category === 'subscriptions');
  const subscriptionTx = actualMonthExpenses.filter((t) => t.category === 'subscriptions');
  const subscriptionsMonthly = subscriptionTx.length > 0
    ? subscriptionTx.reduce((s, t) => s + Number(t.amount || 0), 0)
    : Number(effectiveByCategory.subscriptions || 0);

  // Savings goals
  const goals = goalRows.map((g) => {
    const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
    return {
      id: g.id,
      title: g.title,
      targetAmount: Number(g.target_amount),
      currentAmount: Number(g.current_amount),
      remaining: Math.max(0, Math.round((g.target_amount - g.current_amount) * 100) / 100),
      pct,
      deadline: g.deadline,
      icon: g.icon,
      color: g.color,
    };
  });
  const totalGoalSaved = goals.reduce((s, g) => s + g.currentAmount, 0);
  const totalSavings = Math.max(Number(profile.currentSavings) || 0, totalGoalSaved);
  const savingsRatePct = monthlyIncome > 0 ? Math.round((availableBalance / monthlyIncome) * 100) : 0;

  // Generate personalized insights grounded strictly in real figures
  const insights = generateInsights({
    currency,
    monthlyIncome,
    totalExpenses,
    availableBalance,
    breakdown,
    categoryBudgets,
    subscriptionsMonthly,
    subscriptionCount: subscriptionTx.length,
    wantsTotal,
    savingsRatePct,
    goals,
    hasActualExpenses,
    hasStatementData,
    profile,
  });

  // Nemo contextual mood based on financial health
  let nemoMood = 'wave';
  let nemoBanner = '';
  if (monthlyIncome <= 0 && totalExpenses <= 0) {
    nemoMood = 'wave';
    nemoBanner = 'Add your income or upload a bank statement so I can map your month clearly.';
  } else if (availableBalance < 0) {
    nemoMood = 'check';
    nemoBanner = `Heads up — your spending is ${formatMoney(Math.abs(availableBalance), currency)} above income this month. Let's look at easy wins together.`;
  } else if (savingsRatePct >= 25 || goals.some((g) => g.pct >= 80)) {
    nemoMood = 'celebrate';
    nemoBanner = `Amazing pace! You have ${formatMoney(availableBalance, currency)} left (${savingsRatePct}% of income) this month.`;
  } else if (categoryBudgets.some((b) => b.status === 'over')) {
    nemoMood = 'check';
    const over = categoryBudgets.find((b) => b.status === 'over');
    nemoBanner = `${over.label} is ${formatMoney(Math.abs(over.remaining), currency)} over your planned budget — tap to tweak it.`;
  } else if (totalSavings > 0) {
    nemoMood = 'savings';
    nemoBanner = `You're on track with ${formatMoney(availableBalance, currency)} left this month — about ${formatMoney(dailySafeToSpend, currency)}/day.`;
  }

  return {
    month: targetMonth,
    currency,
    user,
    profile,
    summary: {
      monthlyIncome: Math.round(monthlyIncome * 100) / 100,
      totalExpenses,
      availableBalance,
      totalSavings: Math.round(totalSavings * 100) / 100,
      essentialsTotal: Math.round(essentialsTotal * 100) / 100,
      wantsTotal: Math.round(wantsTotal * 100) / 100,
      savingsPotential: Math.round(savingsPotential * 100) / 100,
      savingsRatePct,
      overallBudgetLimit: Math.round(overallBudgetLimit * 100) / 100,
      budgetUsedPct,
      budgetRemaining: Math.round((overallBudgetLimit - totalExpenses) * 100) / 100,
      dailySafeToSpend,
      daysRemaining,
      subscriptionsMonthly: Math.round(subscriptionsMonthly * 100) / 100,
      subscriptionCount: subscriptionTx.length,
      existingDebt: Number(profile.existingDebt) || 0,
      monthlyDebtRepayment: Number(profile.monthlyDebtRepayment) || 0,
      incomeProvenance,
      expenseProvenance,
      hasActualExpenses,
      hasStatementData,
      isEstimated: !hasActualExpenses && estimatedExpensesTotal > 0,
    },
    breakdown,
    categoryBudgets,
    incomeEntries: incomeRows,
    recentTransactions: txRows.slice(0, 8),
    allMonthTransactions: monthTx,
    recurringItems: recurringTx.slice(0, 12),
    subscriptionItems: subscriptionTx,
    goals,
    insights,
    nemoMood,
    nemoBanner,
  };
}

function generateInsights(ctx) {
  const {
    currency,
    monthlyIncome,
    totalExpenses,
    availableBalance,
    breakdown,
    categoryBudgets,
    subscriptionsMonthly,
    subscriptionCount,
    wantsTotal,
    savingsRatePct,
    goals,
    hasActualExpenses,
    hasStatementData,
    profile,
  } = ctx;

  const list = [];

  if (breakdown.length > 0) {
    const top = breakdown[0];
    list.push({
      id: 'top-category',
      tone: 'mint',
      title: `Largest expense: ${top.label}`,
      body: `${top.label} makes up ${top.sharePct}% of your monthly spending (${formatMoney(top.amount, currency)}).`,
      actionLabel: 'Inspect category',
      actionTab: 'money',
      prompt: `Where am I spending most of my money?`,
    });
  }

  const overBudgets = categoryBudgets.filter((b) => b.status === 'over');
  if (overBudgets.length > 0) {
    const worst = overBudgets.sort((a, b) => b.pct - a.pct)[0];
    list.push({
      id: 'over-budget',
      tone: 'coral',
      title: `${worst.label} is over budget`,
      body: `You've spent ${formatMoney(worst.spent, currency)} of your ${formatMoney(worst.limit, currency)} ${worst.label.toLowerCase()} plan (${worst.pct}%).`,
      actionLabel: 'Adjust budget',
      actionTab: 'plan',
      prompt: `How can I reduce my ${worst.label.toLowerCase()} spending?`,
    });
  }

  if (subscriptionsMonthly > 0) {
    list.push({
      id: 'subscriptions',
      tone: 'lavender',
      title: subscriptionCount > 0 ? `${subscriptionCount} recurring subscriptions` : 'Subscription check-in',
      body: `Subscriptions cost ${formatMoney(subscriptionsMonthly, currency)}/month (${formatMoney(subscriptionsMonthly * 12, currency)}/year).`,
      actionLabel: 'Review',
      actionTab: 'chat',
      prompt: `How much am I spending on subscriptions?`,
    });
  }

  if (availableBalance > 0 && monthlyIncome > 0) {
    list.push({
      id: 'surplus',
      tone: 'gold',
      title: `${formatMoney(availableBalance, currency)} left after expenses`,
      body: `That's ${savingsRatePct}% of your income. Moving even half (${formatMoney(availableBalance * 0.5, currency)}) to savings builds real momentum.`,
      actionLabel: 'Plan split',
      actionTab: 'chat',
      prompt: `How much should I save from my paycheck?`,
    });
  } else if (availableBalance < 0) {
    list.push({
      id: 'shortfall',
      tone: 'coral',
      title: `Spending exceeds income`,
      body: `Your recorded expenses are ${formatMoney(Math.abs(availableBalance), currency)} higher than income. Reviewing ${wantsTotal > 0 ? `${formatMoney(wantsTotal, currency)} in flexible wants` : 'your top bills'} can close the gap.`,
      actionLabel: 'Get a plan',
      actionTab: 'chat',
      prompt: `Am I spending more than I earn?`,
    });
  }

  if (wantsTotal > 0 && totalExpenses > 0) {
    const wantsPct = Math.round((wantsTotal / totalExpenses) * 100);
    if (wantsPct >= 25) {
      list.push({
        id: 'discretionary',
        tone: 'mint',
        title: `Discretionary spend is ${wantsPct}%`,
        body: `Trimming just 15% from dining, shopping, and subscriptions frees up ${formatMoney(wantsTotal * 0.15, currency)}/month.`,
        actionLabel: 'See tips',
        actionTab: 'chat',
        prompt: `How can I reduce my monthly expenses?`,
      });
    }
  }

  if (!hasActualExpenses && !hasStatementData && profile.onboardingMode) {
    list.push({
      id: 'estimate-note',
      tone: 'gold',
      title: 'Currently using your estimates',
      body: 'Upload a bank statement PDF or log expenses to upgrade these figures to actual transaction tracking.',
      actionLabel: 'Add statement',
      actionTab: 'money',
      prompt: `What are my biggest financial commitments?`,
    });
  }

  if (goals.length > 0) {
    const active = goals.find((g) => g.pct < 100) || goals[0];
    if (active && active.pct < 100) {
      list.push({
        id: 'goal-nudge',
        tone: 'lavender',
        title: `${active.title}: ${active.pct}% there`,
        body: `${formatMoney(active.remaining, currency)} left to reach your ${formatMoney(active.targetAmount, currency)} target.`,
        actionLabel: 'Add funds',
        actionTab: 'plan',
        prompt: `How fast can I reach my ${active.title} goal?`,
      });
    }
  }

  return list.slice(0, 5);
}

export function buildAlerts(snapshot) {
  const alerts = [];
  if (!snapshot) return alerts;
  const { currency, summary, categoryBudgets, goals } = snapshot;

  for (const b of categoryBudgets) {
    if (b.status === 'over') {
      alerts.push({
        id: `alert-over-${b.category}`,
        type: 'spending_limit',
        severity: 'high',
        title: `${b.label} budget exceeded`,
        body: `${formatMoney(b.spent, currency)} spent of ${formatMoney(b.limit, currency)} (${b.pct}%).`,
        route: 'plan',
      });
    } else if (b.status === 'warning') {
      alerts.push({
        id: `alert-warn-${b.category}`,
        type: 'spending_limit',
        severity: 'medium',
        title: `${b.label} nearing limit`,
        body: `${b.pct}% used — ${formatMoney(b.remaining, currency)} remaining this month.`,
        route: 'plan',
      });
    }
  }

  if (summary.budgetUsedPct >= 80 && summary.overallBudgetLimit > 0) {
    alerts.push({
      id: 'alert-monthly-budget',
      type: 'budget_reminder',
      severity: summary.budgetUsedPct > 100 ? 'high' : 'medium',
      title: 'Monthly budget check-in',
      body: `You've used ${summary.budgetUsedPct}% of your ${formatMoney(summary.overallBudgetLimit, currency)} monthly plan.`,
      route: 'home',
    });
  }

  const nextGoal = goals.find((g) => g.pct < 100);
  if (nextGoal && summary.availableBalance > 50) {
    alerts.push({
      id: `alert-goal-${nextGoal.id}`,
      type: 'savings_reminder',
      severity: 'info',
      title: `Keep momentum on ${nextGoal.title}`,
      body: `You have ${formatMoney(summary.availableBalance, currency)} available. ${formatMoney(nextGoal.remaining, currency)} left to hit your goal!`,
      route: 'plan',
    });
  }

  alerts.push({
    id: 'alert-summary',
    type: 'monthly_summary',
    severity: 'info',
    title: 'Your monthly summary is ready',
    body: `Income ${formatMoney(summary.monthlyIncome, currency)} · Spent ${formatMoney(summary.totalExpenses, currency)} · Left ${formatMoney(summary.availableBalance, currency)}.`,
    route: 'home',
  });

  return alerts;
}
