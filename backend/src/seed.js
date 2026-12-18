import crypto from 'node:crypto';
import { hashPassword } from './auth.js';
import { initDatabase } from './db.js';
import { buildSampleStatementData } from './statementParser.js';

export function ensureDemoUser(db) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('maya@nemo.app');
  if (existing) return existing.id;

  const userId = 'user_demo_maya';
  const now = new Date().toISOString();
  const today = new Date();
  const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const day = (d) => `${ym}-${String(Math.min(d, Math.max(1, today.getDate()))).padStart(2, '0')}`;

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, currency, avatar_color, onboarding_completed, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)
  `).run(userId, 'maya@nemo.app', hashPassword('demo1234'), 'Maya Chen', 'USD', '#1ED7BE', now);

  db.prepare(`
    INSERT INTO financial_profiles (
      user_id, age_range, employment_status, occupation, primary_income_source,
      additional_income_sources, pay_frequency, estimated_monthly_income,
      estimated_expenses, current_savings, existing_debt, monthly_debt_repayment,
      other_commitments, goals, challenges, onboarding_step, onboarding_mode, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 6, 'manual', ?)
  `).run(
    userId,
    '25-34',
    'employed',
    'Product Designer',
    'salary',
    JSON.stringify(['freelance']),
    'monthly',
    5070,
    JSON.stringify({
      housing: 1550,
      groceries: 420,
      transport: 150,
      utilities: 170,
      subscriptions: 67,
      shopping: 260,
      entertainment: 190,
      healthcare: 65,
      debt: 220,
    }),
    6450,
    4200,
    220,
    0,
    JSON.stringify(['Build savings', 'Reduce unnecessary spending', 'Save for a major purchase']),
    JSON.stringify(['Spending more than planned']),
    now
  );

  // Income entries
  db.prepare(`
    INSERT INTO income_entries (id, user_id, source, label, amount, frequency, is_estimated, date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run('inc_demo_1', userId, 'salary', 'Acme Studio Payroll', 4650, 'monthly', day(1), now);

  db.prepare(`
    INSERT INTO income_entries (id, user_id, source, label, amount, frequency, is_estimated, date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run('inc_demo_2', userId, 'freelance', 'Freelance UI Sprint', 420, 'monthly', day(15), now);

  // Seed confirmed sample statement & extracted transactions
  const sample = buildSampleStatementData();
  const stmtId = 'stmt_demo_1';
  db.prepare(`
    INSERT INTO bank_statements (id, user_id, filename, file_type, file_size, status, summary_json, extracted_json, confirmed, created_at)
    VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, 1, ?)
  `).run(
    stmtId,
    userId,
    sample.filename,
    sample.fileType,
    sample.fileSize,
    JSON.stringify(sample.summary),
    JSON.stringify(sample.transactions),
    now
  );

  const insertTx = db.prepare(`
    INSERT INTO transactions (id, user_id, statement_id, type, amount, category, description, date, source, is_recurring, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'statement', ?, ?)
  `);
  for (const t of sample.transactions) {
    insertTx.run(t.id, userId, stmtId, t.type, t.amount, t.category, t.description, t.date, t.isRecurring ? 1 : 0, now);
  }

  // Budgets (shopping deliberately slightly over so Nemo showcases smart budget alert!)
  const budgets = [
    ['__overall__', 3250],
    ['housing', 1600],
    ['groceries', 450],
    ['transport', 180],
    ['utilities', 190],
    ['subscriptions', 60],
    ['shopping', 250],
    ['entertainment', 220],
    ['healthcare', 100],
    ['debt', 220],
  ];
  const insertBudget = db.prepare(`
    INSERT INTO budgets (id, user_id, category, monthly_limit, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const [cat, limit] of budgets) {
    insertBudget.run(`bud_demo_${cat}`, userId, cat, limit, now);
  }

  // Savings goals
  const goals = [
    ['goal_demo_1', 'Emergency Cushion', 10000, 6450, `${today.getFullYear() + 1}-06-30`, 'shield', '#0FB8A3'],
    ['goal_demo_2', 'Japan Autumn Trip', 3200, 1840, `${today.getFullYear() + 1}-10-01`, 'airplane', '#8B72FF'],
    ['goal_demo_3', 'New Laptop Fund', 1800, 1490, `${today.getFullYear() + 1}-03-15`, 'laptop', '#F59E0B'],
  ];
  const insertGoal = db.prepare(`
    INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, deadline, icon, color, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const g of goals) {
    insertGoal.run(g[0], userId, g[1], g[2], g[3], g[4], g[5], g[6], now, now);
  }

  // Notification preferences
  db.prepare(`
    INSERT INTO notification_preferences (user_id, budget_reminders, savings_reminders, spending_alerts, monthly_summary, alert_threshold_pct, reminder_hour, updated_at)
    VALUES (?, 1, 1, 1, 1, 80, 9, ?)
  `).run(userId, now);

  // Initial conversation
  const convId = 'conv_demo_1';
  db.prepare(`
    INSERT INTO conversations (id, user_id, title, mood, created_at, updated_at)
    VALUES (?, ?, ?, 'savings', ?, ?)
  `).run(convId, userId, 'Monthly paycheck check-in', now, now);

  db.prepare(`
    INSERT INTO messages (id, conversation_id, user_id, role, content, mood, card_json, followups_json, created_at)
    VALUES (?, ?, ?, 'assistant', ?, 'savings', ?, ?, ?)
  `).run(
    `msg_${crypto.randomBytes(5).toString('hex')}`,
    convId,
    userId,
    `Hey Maya! I finished reading your ${sample.filename} statement — nice job keeping your month calm and visible. You have 4 recurring subscriptions totaling $67.46/mo and your Shopping budget is slightly over ($318.50 of $250). Ask me anything about your month!`,
    JSON.stringify({
      type: 'metrics',
      title: 'Statement check-in',
      rows: [
        { label: 'Income detected', value: `$${sample.summary.totalIncome.toLocaleString('en-US')}`, tone: 'mint' },
        { label: 'Spending tracked', value: `$${sample.summary.totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, tone: 'default' },
        { label: 'Subscriptions', value: '$67.46/mo', tone: 'lavender' },
      ],
    }),
    JSON.stringify([
      'How much money do I have left this month?',
      'How much am I spending on subscriptions?',
      'Can I afford a $300 weekend trip?',
    ]),
    now
  );

  return userId;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const db = initDatabase();
  const id = ensureDemoUser(db);
  console.log('Seeded demo user:', id);
}
