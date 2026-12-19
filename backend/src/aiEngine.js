import { config } from './config.js';
import { EXPENSE_CATEGORIES, formatMoney } from './categories.js';

function buildSystemPrompt(snapshot) {
  const { currency, user, profile, summary, breakdown, categoryBudgets, subscriptionItems, goals } = snapshot;
  const provNote = summary.hasStatementData
    ? 'Data source: Confirmed bank statement transactions + manual entries (ACTUAL).'
    : summary.hasActualExpenses
      ? 'Data source: Manually logged transactions (ACTUAL).'
      : 'Data source: Onboarding estimates (ESTIMATE — remind user when relevant).';

  return `You are Nemo, a warm, upbeat, deeply supportive AI personal finance companion who makes money feel calm and approachable.
Tone & style:
- Greet warmly when natural, celebrate small wins, and stay reassuring if spending feels tight — never robotic, lecturing, or judgmental.
- Speak concisely (2-4 friendly sentences, plus crisp bullet points only when listing numbers or options).
- Use the user's exact numbers below and NEVER invent financial figures, transactions, or balances that aren't listed.
- When helpful, end with one practical, doable next step or a gentle follow-up question.
- If data needed to answer is missing, kindly explain what you'd need and ask a quick clarifying question.

User: ${user.name} (${profile.occupation || profile.employmentStatus || 'member'}, currency ${currency})
Goals: ${(profile.goals || []).join(', ') || 'Not specified'}
Challenges: ${(profile.challenges || []).join(', ') || 'Not specified'}
${provNote}

Monthly Snapshot (${snapshot.month}):
- Monthly Income: ${formatMoney(summary.monthlyIncome, currency)} (${summary.incomeProvenance})
- Monthly Expenses: ${formatMoney(summary.totalExpenses, currency)} (${summary.expenseProvenance})
- Available Balance Left: ${formatMoney(summary.availableBalance, currency)} (${summary.savingsRatePct}% of income)
- Total Savings: ${formatMoney(summary.totalSavings, currency)}
- Existing Debt: ${formatMoney(summary.existingDebt, currency)}, Monthly Repayment: ${formatMoney(summary.monthlyDebtRepayment, currency)}
- Monthly Budget: ${formatMoney(summary.overallBudgetLimit, currency)} (${summary.budgetUsedPct}% used)
- Daily Safe-to-Spend: ${formatMoney(summary.dailySafeToSpend, currency)}/day (${summary.daysRemaining} days left)
- Subscriptions: ${formatMoney(summary.subscriptionsMonthly, currency)}/month (${subscriptionItems.length} items)

Top Categories:
${breakdown.map((b) => `- ${b.label}: ${formatMoney(b.amount, currency)} (${b.sharePct}%)`).join('\n') || '- No expenses recorded yet'}

Category Budgets:
${categoryBudgets.filter((b) => b.limit > 0).map((b) => `- ${b.label}: ${formatMoney(b.spent, currency)} / ${formatMoney(b.limit, currency)} (${b.pct}%, ${b.status})`).join('\n') || '- None configured'}

Subscriptions:
${subscriptionItems.map((s) => `- ${s.description}: ${formatMoney(s.amount, currency)}`).join('\n') || '- None detected'}

Savings Goals:
${goals.map((g) => `- ${g.title}: ${formatMoney(g.currentAmount, currency)} / ${formatMoney(g.targetAmount, currency)} (${g.pct}%)`).join('\n') || '- None yet'}

Respond STRICTLY in JSON with keys:
{
  "reply": "string (warm plain readable text, short paragraphs)",
  "mood": "wave" | "savings" | "celebrate" | "check",
  "followups": ["short friendly question 1", "short friendly question 2", "short friendly question 3"]
}`;
}

function buildGeminiContents(history, userMessage) {
  // Gemini requires contents to start with role "user" and strictly alternate user/model turns.
  const rawTurns = [
    ...history.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      text: String(m.content || '').trim(),
    })),
    { role: 'user', text: String(userMessage || '').trim() },
  ].filter((t) => t.text.length > 0);

  // Drop leading model turns (e.g., seeded welcome greeting)
  const firstUserIdx = rawTurns.findIndex((t) => t.role === 'user');
  const trimmed = firstUserIdx >= 0 ? rawTurns.slice(firstUserIdx) : [{ role: 'user', text: String(userMessage || '') }];

  // Collapse consecutive same-role turns so Gemini never returns HTTP 400
  const merged = [];
  for (const turn of trimmed) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text += `\n\n${turn.text}`;
    } else {
      merged.push({ role: turn.role, parts: [{ text: turn.text }] });
    }
  }
  return merged;
}

async function callGeminiModel(model, systemPrompt, contents) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.55,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const status = res.status;
      const reason = errBody?.error?.message || `HTTP ${status}`;
      console.warn(`[Nemo AI] Gemini (${model}) returned ${status}: ${reason}`);
      return { ok: false, status, reason };
    }
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return { ok: false, status: 502, reason: 'Empty Gemini response' };
    try {
      const parsed = JSON.parse(rawText);
      if (parsed.reply) {
        return {
          ok: true,
          result: {
            reply: String(parsed.reply).trim(),
            mood: ['wave', 'savings', 'celebrate', 'check'].includes(parsed.mood) ? parsed.mood : 'wave',
            followups: Array.isArray(parsed.followups) ? parsed.followups.slice(0, 3).map(String) : [],
          },
        };
      }
    } catch {
      return { ok: true, result: { reply: rawText.trim(), mood: 'wave', followups: [] } };
    }
    return { ok: false, status: 502, reason: 'Malformed Gemini JSON' };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    console.warn(`[Nemo AI] Gemini (${model}) request failed:`, isTimeout ? 'timeout' : err?.message);
    return { ok: false, status: isTimeout ? 504 : 500, reason: isTimeout ? 'timeout' : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

async function tryGemini(snapshot, history, userMessage) {
  if (!config.geminiApiKey) return { result: null, notice: null };
  const systemPrompt = buildSystemPrompt(snapshot);
  const contents = buildGeminiContents(history, userMessage);

  const primary = await callGeminiModel(config.geminiModel, systemPrompt, contents);
  if (primary.ok) return { result: primary.result, notice: null };

  // Fallback to gemini-2.0-flash if the configured model isn't enabled for this key (HTTP 404)
  if (primary.status === 404 && config.geminiModel !== 'gemini-2.0-flash') {
    const fallback = await callGeminiModel('gemini-2.0-flash', systemPrompt, contents);
    if (fallback.ok) return { result: fallback.result, notice: null };
  }

  if (primary.status === 429) {
    return {
      result: null,
      notice: 'Gemini is briefly busy (rate limit), so Nemo answered using your live data directly.',
    };
  }
  if (primary.status === 401 || primary.status === 403) {
    return {
      result: null,
      notice: 'Gemini API key needs attention on the server — Nemo used its built-in money engine.',
    };
  }
  return {
    result: null,
    notice: 'Using Nemo’s built-in money engine right now while Gemini reconnects.',
  };
}

async function tryOpenAI(snapshot, history, userMessage) {
  if (!config.openaiApiKey) return null;
  const systemPrompt = buildSystemPrompt(snapshot);
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiModel,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages,
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const rawText = data?.choices?.[0]?.message?.content;
  if (!rawText) return null;
  try {
    const parsed = JSON.parse(rawText);
    if (parsed.reply) return parsed;
  } catch {
    return { reply: rawText, mood: 'wave', followups: [] };
  }
  return null;
}

function extractAmountFromText(text) {
  const m = text.match(/[$₹€£]\s*(\d[\d,]*(?:\.\d{1,2})?)/) || text.match(/\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?:dollars|usd|bucks|rupees|inr|rs|euros|pounds)?\b/i);
  if (!m) return null;
  const val = parseFloat(m[1].replace(/,/g, ''));
  return Number.isFinite(val) && val > 0 ? val : null;
}

function findMentionedCategory(lower) {
  for (const cat of EXPENSE_CATEGORIES) {
    if (lower.includes(cat.id) || lower.includes(cat.label.toLowerCase())) return cat;
  }
  if (/(food|dining|eat|coffee|restaurant|takeout|swiggy|zomato|fun)/.test(lower)) {
    return EXPENSE_CATEGORIES.find((c) => c.id === 'entertainment');
  }
  if (/(rent|house|apartment|home)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'housing');
  if (/(uber|car|gas|commute|bus|metro)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'transport');
  if (/(clothes|amazon|shopping|online)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'shopping');
  if (/(bill|electric|wifi|internet|phone)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'utilities');
  if (/(sub|netflix|spotify|gym|membership)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'subscriptions');
  if (/(loan|card|emi|debt)/.test(lower)) return EXPENSE_CATEGORIES.find((c) => c.id === 'debt');
  return null;
}

function localReasoningEngine(snapshot, history, rawMessage) {
  const text = String(rawMessage || '').trim();
  const lower = text.toLowerCase();
  const { currency, user, profile, summary, breakdown, categoryBudgets, subscriptionItems, goals } = snapshot;
  const fmt = (n) => formatMoney(n, currency);
  const dataLabel = summary.hasStatementData
    ? 'your bank statement & logged entries'
    : summary.hasActualExpenses
      ? 'your recorded transactions'
      : 'your onboarding estimates';

  // If no financial data at all
  if (summary.monthlyIncome <= 0 && summary.totalExpenses <= 0) {
    return {
      reply: `Hi ${user.name}! I don't have your income or spending numbers yet, so I won't guess. Could you tell me your monthly take-home pay or upload a bank statement? Once that's in, I can give you exact answers.`,
      mood: 'wave',
      card: null,
      followups: ['How do I upload a statement?', 'What counts as a fixed expense?', 'Help me set my first budget'],
    };
  }

  // Contextual follow-up detection
  const lastAssistant = [...history].reverse().find((m) => m.role === 'assistant');
  const mentionedCat = findMentionedCategory(lower);

  // 1. Affordability question ("Can I afford $300 weekend trip?" / "buy a phone for 500")
  if (/(can i afford|afford|should i buy|worth buying|spend .* on|safe to spend)/.test(lower)) {
    const askAmount = extractAmountFromText(text);
    if (!askAmount && !/(more this month|extra)/.test(lower)) {
      return {
        reply: `Right now you have ${fmt(summary.availableBalance)} left this month (based on ${dataLabel}), which is about ${fmt(summary.dailySafeToSpend)}/day for the next ${summary.daysRemaining} days.\n\nHow much is the purchase you're considering? Give me a number and I'll check the exact impact on your month and goals.`,
        mood: summary.availableBalance > 0 ? 'check' : 'check',
        card: {
          type: 'metrics',
          title: 'Available right now',
          rows: [
            { label: 'Left this month', value: fmt(summary.availableBalance), tone: summary.availableBalance >= 0 ? 'mint' : 'coral' },
            { label: 'Daily safe spend', value: `${fmt(summary.dailySafeToSpend)}/day`, tone: 'default' },
            { label: 'Days remaining', value: `${summary.daysRemaining} days`, tone: 'default' },
          ],
        },
        followups: [`Can I afford ${fmt(Math.max(50, Math.round(summary.availableBalance * 0.25)))}?`, 'Where can I free up cash?', 'How much should I save first?'],
      };
    }

    const amount = askAmount ?? Math.max(0, summary.availableBalance);
    const after = Math.round((summary.availableBalance - amount) * 100) / 100;
    const newDaily = Math.max(0, Math.round((after / summary.daysRemaining) * 100) / 100);
    const activeGoal = goals.find((g) => g.pct < 100);

    let verdict = 'comfortable';
    let mood = 'celebrate';
    let explanation = '';
    if (after < 0) {
      verdict = 'stretch';
      mood = 'check';
      explanation = `A ${fmt(amount)} purchase would put you ${fmt(Math.abs(after))} past your income this month. Unless it's urgent, waiting for next payday or cutting back on flexible spending (${fmt(summary.wantsTotal)}) keeps you protected.`;
    } else if (after < summary.monthlyIncome * 0.1) {
      verdict = 'tight';
      mood = 'check';
      explanation = `Technically yes, a ${fmt(amount)} spend fits — leaving ${fmt(after)} (${fmt(newDaily)}/day) for the next ${summary.daysRemaining} days. It leaves a thin cushion, though${activeGoal ? `, and it could slow down "${activeGoal.title}" (${fmt(activeGoal.remaining)} left)` : ''}.`;
    } else {
      verdict = 'yes';
      mood = 'savings';
      explanation = `Yes, ${fmt(amount)} fits comfortably! You'd still have ${fmt(after)} left this month (${fmt(newDaily)}/day across ${summary.daysRemaining} days)${activeGoal ? ` and stay on track for "${activeGoal.title}"` : ''}.`;
    }

    return {
      reply: explanation,
      mood,
      card: {
        type: 'affordability',
        title: `Impact of ${fmt(amount)}`,
        verdict,
        rows: [
          { label: 'Left right now', value: fmt(summary.availableBalance), tone: 'default' },
          { label: 'After purchase', value: fmt(after), tone: after >= 0 ? 'mint' : 'coral' },
          { label: 'New daily pace', value: `${fmt(newDaily)}/day`, tone: after < 50 ? 'gold' : 'default' },
        ],
      },
      followups: after < 0 ? ['How can I reduce my monthly expenses?', 'Where am I spending most?'] : ['How much should I save from my paycheck?', 'What about my subscriptions?'],
    };
  }

  // 2. Subscriptions check
  if (/(subscription|recurring|netflix|spotify|membership|cancel)/.test(lower)) {
    const monthly = summary.subscriptionsMonthly;
    const yearly = monthly * 12;
    if (monthly <= 0) {
      return {
        reply: `I don't see any recurring subscriptions recorded in ${dataLabel} yet. If you have streaming apps, cloud storage, or a gym membership, add them under Money → Subscriptions (or upload a bank statement) so I can track the yearly total for you.`,
        mood: 'check',
        card: null,
        followups: ['Where am I spending most?', 'How much do I have left this month?'],
      };
    }
    const itemLines = subscriptionItems.slice(0, 6).map((s) => `• ${s.description}: ${fmt(s.amount)}/mo`).join('\n');
    return {
      reply: `You're spending ${fmt(monthly)}/month on subscriptions — that's ${fmt(yearly)}/year${subscriptionItems.length ? ` across ${subscriptionItems.length} tracked item${subscriptionItems.length === 1 ? '' : 's'}` : ''}.\n${itemLines ? `\n${itemLines}\n` : ''}\nEven pausing one unused service frees up cash every single month automatically.`,
      mood: monthly > summary.monthlyIncome * 0.05 ? 'check' : 'savings',
      card: {
        type: 'list',
        title: 'Subscriptions snapshot',
        badge: `${fmt(yearly)}/yr`,
        rows: (subscriptionItems.length > 0
          ? subscriptionItems.slice(0, 5).map((s) => ({ label: s.description.slice(0, 26), value: fmt(s.amount), tone: 'lavender' }))
          : [{ label: 'Subscriptions total', value: fmt(monthly), tone: 'lavender' }]),
      },
      followups: ['How can I reduce my monthly expenses?', 'What are my biggest financial commitments?'],
    };
  }

  // 3. Specific category follow-up ("what about groceries?" / "how much on shopping?")
  if (mentionedCat && !/(how can i reduce|cut|lower|save on)/.test(lower)) {
    const b = categoryBudgets.find((c) => c.category === mentionedCat.id);
    const spent = b?.spent || 0;
    const share = summary.totalExpenses > 0 ? Math.round((spent / summary.totalExpenses) * 100) : 0;
    if (spent <= 0) {
      return {
        reply: `I don't see any ${mentionedCat.label.toLowerCase()} spending recorded in ${dataLabel} for this month yet. You can add it anytime from the Money tab.`,
        mood: 'check',
        card: null,
        followups: ['Where am I spending most of my money?', 'How much money do I have left this month?'],
      };
    }
    const budgetLine = b?.limit > 0
      ? b.status === 'over'
        ? `That's ${fmt(Math.abs(b.remaining))} over your ${fmt(b.limit)} ${mentionedCat.label.toLowerCase()} budget (${b.pct}%).`
        : `That's ${b.pct}% of your ${fmt(b.limit)} budget — ${fmt(b.remaining)} remaining.`
      : `You haven't set a specific ${mentionedCat.label.toLowerCase()} budget yet.`;
    return {
      reply: `Your ${mentionedCat.label.toLowerCase()} total is ${fmt(spent)} this month (${share}% of total spending, from ${dataLabel}). ${budgetLine}`,
      mood: b?.status === 'over' ? 'check' : 'wave',
      card: {
        type: 'metrics',
        title: `${mentionedCat.label} this month`,
        rows: [
          { label: 'Spent', value: fmt(spent), tone: b?.status === 'over' ? 'coral' : 'mint' },
          { label: 'Share of total', value: `${share}%`, tone: 'default' },
          ...(b?.limit > 0 ? [{ label: 'Budget', value: `${fmt(b.limit)} (${b.pct}%)`, tone: b.status === 'over' ? 'coral' : 'default' }] : []),
        ],
      },
      followups: [`How can I reduce my ${mentionedCat.label.toLowerCase()} spending?`, 'Where am I spending most of my money?'],
    };
  }

  // 4. How much left / balance / spending more than I earn
  if (/(how much .* left|left this month|remaining|balance|spending more than i earn|over budget|overspend)/.test(lower)) {
    const over = summary.availableBalance < 0;
    const reply = over
      ? `Yes — right now your spending (${fmt(summary.totalExpenses)}) exceeds your income (${fmt(summary.monthlyIncome)}) by ${fmt(Math.abs(summary.availableBalance))}, based on ${dataLabel}.\n\nYour flexible spending (dining, shopping, subscriptions) is ${fmt(summary.wantsTotal)} — trimming part of that is the fastest way back to positive cash flow.`
      : `You have ${fmt(summary.availableBalance)} left this month (${summary.savingsRatePct}% of your ${fmt(summary.monthlyIncome)} income, based on ${dataLabel}).\n\nSpread across the next ${summary.daysRemaining} days, that's about ${fmt(summary.dailySafeToSpend)}/day if you want to finish the month balanced.`;
    return {
      reply,
      mood: over ? 'check' : summary.savingsRatePct >= 20 ? 'celebrate' : 'savings',
      card: {
        type: 'metrics',
        title: over ? 'Monthly gap' : 'Monthly breathing room',
        rows: [
          { label: 'Income', value: fmt(summary.monthlyIncome), tone: 'mint' },
          { label: 'Expenses', value: fmt(summary.totalExpenses), tone: 'default' },
          { label: over ? 'Shortfall' : 'Available left', value: fmt(summary.availableBalance), tone: over ? 'coral' : 'mint' },
        ],
      },
      followups: over
        ? ['How can I reduce my monthly expenses?', 'Where am I spending most of my money?']
        : ['How much should I save from my paycheck?', 'Can I afford a $250 weekend trip?'],
    };
  }

  // 5. Where am I spending most?
  if (/(where .* spending|most of my money|top expense|breakdown|biggest expense)/.test(lower)) {
    const top3 = breakdown.slice(0, 3);
    const listText = top3.map((b, idx) => `${idx + 1}. ${b.label} — ${fmt(b.amount)} (${b.sharePct}%)`).join('\n');
    return {
      reply: `Based on ${dataLabel}, your top spending categories this month are:\n${listText}\n\nTogether, those top ${top3.length} make up ${top3.reduce((s, b) => s + b.sharePct, 0)}% of your ${fmt(summary.totalExpenses)} total.`,
      mood: 'check',
      card: {
        type: 'bars',
        title: 'Where your money goes',
        items: breakdown.slice(0, 4).map((b) => ({
          label: b.label,
          value: fmt(b.amount),
          pct: b.sharePct,
          color: b.color,
        })),
      },
      followups: ['How can I reduce my monthly expenses?', 'How much am I spending on subscriptions?', 'How much should I save from my paycheck?'],
    };
  }

  // 6. How much should I save / paycheck split
  if (/(how much should i save|save from my paycheck|split my paycheck|savings rate|reach my .* goal|paycheck plan)/.test(lower)) {
    if (summary.availableBalance <= 0) {
      return {
        reply: `Since your listed expenses (${fmt(summary.totalExpenses)}) currently meet or exceed your income (${fmt(summary.monthlyIncome)}), focus first on freeing up ${fmt(Math.abs(summary.availableBalance) + Math.round(summary.monthlyIncome * 0.1))} before locking in a fixed savings target. Let's look at your ${fmt(summary.wantsTotal)} in flexible spending.`,
        mood: 'check',
        card: null,
        followups: ['How can I reduce my monthly expenses?', 'Where am I spending most of my money?'],
      };
    }
    const recommendedSave = Math.round(Math.min(summary.availableBalance * 0.65, summary.monthlyIncome * 0.25));
    const guiltFree = Math.round(summary.availableBalance - recommendedSave);
    const activeGoal = goals.find((g) => g.pct < 100);
    const monthsToGoal = activeGoal && recommendedSave > 0 ? Math.ceil(activeGoal.remaining / recommendedSave) : null;

    return {
      reply: `With ${fmt(summary.availableBalance)} remaining after expenses, a realistic target is saving ${fmt(recommendedSave)}/month (${Math.round((recommendedSave / Math.max(1, summary.monthlyIncome)) * 100)}% of income) and keeping ${fmt(guiltFree)} as guilt-free buffer.${monthsToGoal ? `\n\nAt that pace, you could reach "${activeGoal.title}" (${fmt(activeGoal.remaining)} left) in about ${monthsToGoal} month${monthsToGoal === 1 ? '' : 's'}!` : ''}`,
      mood: 'savings',
      card: {
        type: 'split',
        title: 'Suggested paycheck split',
        essentials: summary.essentialsTotal,
        wants: summary.wantsTotal,
        savings: recommendedSave,
        rows: [
          { label: 'Core bills & needs', value: fmt(summary.essentialsTotal), tone: 'mint' },
          { label: 'Recommended savings', value: fmt(recommendedSave), tone: 'lavender' },
          { label: 'Flexible buffer', value: fmt(guiltFree), tone: 'gold' },
        ],
      },
      followups: ['Am I spending more than I earn?', 'What about my subscriptions?', 'Can I afford a $200 treat?'],
    };
  }

  // 7. Reduce expenses / cut spending / follow-up tips
  if (/(reduce|cut|lower|save more|trim|stop spending|tips)/.test(lower) || (mentionedCat && /(reduce|cut|lower)/.test(lower))) {
    const targetCat = mentionedCat
      ? breakdown.find((b) => b.category === mentionedCat.id)
      : breakdown.find((b) => !b.essential) || breakdown[0];

    const overBudgets = categoryBudgets.filter((b) => b.status === 'over');
    const flexTotal = summary.wantsTotal;
    const trim15 = Math.round(flexTotal * 0.15);
    const trim25 = Math.round(flexTotal * 0.25);

    const tips = [];
    if (overBudgets.length > 0) {
      const o = overBudgets[0];
      tips.push(`• Bring ${o.label} back toward ${fmt(o.limit)} (currently ${fmt(o.spent)}, ${fmt(Math.abs(o.remaining))} over).`);
    }
    if (targetCat) {
      tips.push(`• Cap ${targetCat.label} around ${fmt(Math.round(targetCat.amount * 0.8))}/mo to free up ${fmt(Math.round(targetCat.amount * 0.2))}.`);
    }
    if (summary.subscriptionsMonthly > 0) {
      tips.push(`• Audit your ${fmt(summary.subscriptionsMonthly)}/mo in subscriptions for anything unused.`);
    }
    if (flexTotal > 0) {
      tips.push(`• Trimming 15%–25% of discretionary spending frees ${fmt(trim15)}–${fmt(trim25)}/mo.`);
    }

    return {
      reply: `Here are the highest-leverage ways to cut back using your actual numbers:\n${tips.join('\n')}\n\nWant me to help test a smaller budget for one of these categories?`,
      mood: 'check',
      card: {
        type: 'metrics',
        title: 'Realistic monthly savings',
        rows: [
          { label: 'Flexible spend now', value: fmt(flexTotal), tone: 'default' },
          { label: 'Trim 15% saves', value: `${fmt(trim15)}/mo`, tone: 'mint' },
          { label: 'Yearly impact', value: `${fmt(trim15 * 12)}/yr`, tone: 'lavender' },
        ],
      },
      followups: ['How much am I spending on subscriptions?', 'How much should I save from my paycheck?'],
    };
  }

  // 8. Biggest financial commitments / debt
  if (/(commitment|fixed|debt|loan|emi|obligation|must pay)/.test(lower)) {
    const fixedItems = breakdown.filter((b) => b.essential);
    const fixedTotal = summary.essentialsTotal;
    const pctIncome = summary.monthlyIncome > 0 ? Math.round((fixedTotal / summary.monthlyIncome) * 100) : 0;
    const debtLine = summary.existingDebt > 0
      ? ` You also carry ${fmt(summary.existingDebt)} in total debt (${fmt(summary.monthlyDebtRepayment)}/mo repayment).`
      : '';
    return {
      reply: `Your essential commitments total ${fmt(fixedTotal)}/month — about ${pctIncome}% of your ${fmt(summary.monthlyIncome)} income.${debtLine}\n\nBiggest fixed bills: ${fixedItems.slice(0, 3).map((i) => `${i.label} (${fmt(i.amount)})`).join(', ') || 'none recorded yet'}.`,
      mood: pctIncome > 65 ? 'check' : 'wave',
      card: {
        type: 'bars',
        title: 'Fixed commitments',
        items: fixedItems.slice(0, 4).map((b) => ({
          label: b.label,
          value: fmt(b.amount),
          pct: b.sharePct,
          color: b.color,
        })),
      },
      followups: ['How much money do I have left this month?', 'How much should I save from my paycheck?'],
    };
  }

  // 9. Follow-up referencing previous answer ("why?", "tell me more", "what next")
  if (lastAssistant && /^(why|more|explain|how|what next|and\?|ok what now)/.test(lower)) {
    return {
      reply: `Zooming in on your ${dataLabel}: income is ${fmt(summary.monthlyIncome)}, expenses are ${fmt(summary.totalExpenses)}, and your #1 lever is ${breakdown[0]?.label || 'top spending'} (${fmt(breakdown[0]?.amount || 0)}). Pick a category or give me a purchase amount and I'll walk through the exact math.`,
      mood: 'wave',
      card: null,
      followups: ['Where am I spending most of my money?', 'How can I reduce my monthly expenses?', 'Can I afford a $150 dinner?'],
    };
  }

  // 10. Friendly grounded fallback (never generic fluff!)
  return {
    reply: `Here's your quick snapshot from ${dataLabel}: ${fmt(summary.monthlyIncome)} coming in, ${fmt(summary.totalExpenses)} going out, and ${fmt(summary.availableBalance)} left this month (${summary.budgetUsedPct}% of your budget used).\n\nTry asking something specific like "Can I afford a ${fmt(250)} trip?", "Where am I spending most?", or "How much should I save?"`,
    mood: summary.availableBalance >= 0 ? 'wave' : 'check',
    card: {
      type: 'metrics',
      title: 'Quick money snapshot',
      rows: [
        { label: 'Income', value: fmt(summary.monthlyIncome), tone: 'mint' },
        { label: 'Expenses', value: fmt(summary.totalExpenses), tone: 'default' },
        { label: 'Left this month', value: fmt(summary.availableBalance), tone: summary.availableBalance >= 0 ? 'mint' : 'coral' },
      ],
    },
    followups: ['Where am I spending most of my money?', 'How much should I save from my paycheck?', 'How much am I spending on subscriptions?'],
  };
}

export async function generateNemoReply(snapshot, history, userMessage) {
  let aiNotice = null;
  if (config.geminiApiKey) {
    const geminiAttempt = await tryGemini(snapshot, history, userMessage);
    if (geminiAttempt.result) {
      return { ...geminiAttempt.result, card: null, provider: 'gemini', notice: null };
    }
    aiNotice = geminiAttempt.notice;
  }
  if (config.openaiApiKey) {
    try {
      const openai = await tryOpenAI(snapshot, history, userMessage);
      if (openai) return { ...openai, card: null, provider: 'openai', notice: null };
    } catch {
      // Fallback cleanly
    }
  }
  const local = localReasoningEngine(snapshot, history, userMessage);
  return { ...local, provider: 'nemo-engine', notice: aiNotice };
}

export function parseVoiceOnboarding(transcript = '', currentStep = 0) {
  const text = String(transcript || '').trim();
  const lower = text.toLowerCase();
  const extracted = {};

  // Name
  const nameMatch = text.match(/(?:my name is|i am|i'm|call me)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (nameMatch) extracted.name = nameMatch[1].trim();

  // Age
  const ageMatch = lower.match(/(?:i am|i'm|age is|aged?)\s*(\d{2})\b/);
  if (ageMatch) {
    const age = Number(ageMatch[1]);
    if (age >= 18 && age <= 24) extracted.ageRange = '18-24';
    else if (age >= 25 && age <= 34) extracted.ageRange = '25-34';
    else if (age >= 35 && age <= 44) extracted.ageRange = '35-44';
    else if (age >= 45 && age <= 54) extracted.ageRange = '45-54';
    else if (age >= 55) extracted.ageRange = '55+';
  }

  // Employment
  if (/(self[- ]?employed|freelanc|business owner|founder)/.test(lower)) extracted.employmentStatus = 'self-employed';
  else if (/(student|college|university|studying)/.test(lower)) extracted.employmentStatus = 'student';
  else if (/(between roles|unemployed|job hunting|looking for work)/.test(lower)) extracted.employmentStatus = 'between-roles';
  else if (/(employed|full[- ]?time|work as|software|designer|engineer|nurse|teacher|manager|analyst)/.test(lower)) extracted.employmentStatus = 'employed';

  // Occupation
  const occMatch = text.match(/(?:work as a|work as an|i'm a|i'm an|i am a|i am an)\s+([a-zA-Z\s]{3,28})(?:[.,]| and| making| earning|$)/i);
  if (occMatch && !/(student|freelancer)/i.test(occMatch[1])) {
    extracted.occupation = occMatch[1].trim();
  }

  // Income & frequency
  const incPatterns = [
    /(?:earn|make|take home|salary is|income is|get paid)\s*[$₹€£]?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i,
    /[$₹€£]\s*([\d,]+(?:\.\d+)?)\s*(k)?\s*(?:a month|per month|monthly|every two weeks|biweekly|a week|per week|a year|annually)/i,
  ];
  for (const pat of incPatterns) {
    const m = text.match(pat);
    if (m) {
      let val = parseFloat(m[1].replace(/,/g, ''));
      if (m[2]) val *= 1000;
      if (val > 0) extracted.incomeAmount = Math.round(val);
      break;
    }
  }
  if (/(weekly|every week|per week|a week)/.test(lower)) extracted.payFrequency = 'weekly';
  else if (/(every two weeks|biweekly|bi-weekly|every 2 weeks)/.test(lower)) extracted.payFrequency = 'biweekly';
  else if (/(twice a month|semi-?monthly)/.test(lower)) extracted.payFrequency = 'semimonthly';
  else if (/(year|annual|yearly|per annum)/.test(lower)) extracted.payFrequency = 'annual';
  else if (/(month|monthly|per month)/.test(lower)) extracted.payFrequency = 'monthly';

  // Expenses extraction
  const expMap = {};
  const expenseRegexes = [
    ['housing', /(?:rent|housing|mortgage)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['groceries', /(?:groceries|grocery|food)\s*(?:is|are|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['transport', /(?:transport|transportation|commute|uber|gas|fuel)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['utilities', /(?:utilities|bills|electricity|internet|wifi)\s*(?:is|are|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['subscriptions', /(?:subscriptions|netflix|spotify)\s*(?:is|are|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['shopping', /(?:shopping|clothes|amazon)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['entertainment', /(?:entertainment|dining|eating out|fun|restaurants)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
    ['healthcare', /(?:healthcare|medical|doctor|health)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i],
  ];
  for (const [cat, re] of expenseRegexes) {
    const m = text.match(re);
    if (m) {
      let val = parseFloat(m[1].replace(/,/g, ''));
      if (m[2]) val *= 1000;
      if (val >= 0) expMap[cat] = Math.round(val);
    }
  }
  if (Object.keys(expMap).length > 0) extracted.estimatedExpenses = expMap;

  // Savings & Debt
  const savMatch = text.match(/(?:savings?|saved|have saved)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i);
  if (savMatch) {
    let val = parseFloat(savMatch[1].replace(/,/g, ''));
    if (savMatch[2]) val *= 1000;
    extracted.currentSavings = Math.round(val);
  }
  const debtMatch = text.match(/(?:debt|loan|loans|owe)\s*(?:is|of|around|about)?\s*[$₹€£]?\s*([\d,]+)\s*(k)?/i);
  if (debtMatch) {
    let val = parseFloat(debtMatch[1].replace(/,/g, ''));
    if (debtMatch[2]) val *= 1000;
    extracted.existingDebt = Math.round(val);
  }

  // Goals
  const goals = [];
  if (/(build savings|save money|emergency fund|saving more)/.test(lower)) goals.push('Build savings');
  if (/(reduce unnecessary|cut spending|spend less)/.test(lower)) goals.push('Reduce unnecessary spending');
  if (/(manage monthly|budget|track expenses)/.test(lower)) goals.push('Manage monthly expenses');
  if (/(reduce debt|pay off debt|pay debt)/.test(lower)) goals.push('Reduce debt');
  if (/(major purchase|car|house|home|vacation|trip|wedding)/.test(lower)) goals.push('Save for a major purchase');
  if (/(wellness|peace of mind|financial health)/.test(lower)) goals.push('Improve overall financial wellness');
  if (goals.length > 0) extracted.goals = goals;

  // Challenges
  const challenges = [];
  if (/(hard to save|difficulty saving|can't save|struggle to save)/.test(lower)) challenges.push('Difficulty saving money');
  if (/(spend more|overspend|more than planned)/.test(lower)) challenges.push('Spending more than planned');
  if (/(allocate|split.*paycheck|don't know where)/.test(lower)) challenges.push('Not knowing how to allocate a paycheck');
  if (/(managing expenses|track|keep up)/.test(lower)) challenges.push('Difficulty managing expenses');
  if (/(no plan|clear plan|financial plan)/.test(lower)) challenges.push('Not having a clear financial plan');
  if (challenges.length > 0) extracted.challenges = challenges;

  const detectedCount = Object.keys(extracted).length;
  return {
    extracted,
    detectedCount,
    currentStep,
    summary: detectedCount > 0
      ? `Got it! I filled in ${detectedCount} field${detectedCount === 1 ? '' : 's'} from what you said — review and adjust anything below.`
      : `I heard you clearly, though I didn't catch specific numbers or details yet. Try saying something like "I'm a product designer earning $4,800 a month, rent is $1,500 and groceries are $420."`,
  };
}
