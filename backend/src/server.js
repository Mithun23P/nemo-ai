import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { config } from './config.js';
import { initDatabase, getFullProfile, safeJsonParse } from './db.js';
import { createToken, hashPassword, requireAuth, verifyPassword } from './auth.js';
import { EXPENSE_CATEGORIES, INCOME_SOURCES, PAY_FREQUENCIES, CURRENCIES, categorizeDescription, isRecurringHint } from './categories.js';
import { buildAlerts, buildFinancialSnapshot, currentMonthKey, previousMonthKey } from './finance.js';
import { buildSampleStatementData, parseStatementBuffer, summarizeExtractedTransactions } from './statementParser.js';
import { generateNemoReply, parseVoiceOnboarding } from './aiEngine.js';
import { ensureDemoUser } from './seed.js';

const db = initDatabase();
ensureDemoUser(db);

const app = express();
const allowedOrigins = config.corsOrigin === '*'
  ? '*'
  : config.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins === '*'
      ? true
      : (origin, callback) => {
          // Allow mobile native requests (no Origin header) and allowlisted web origins
          if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
          return callback(new Error(`Origin not allowed by CORS: ${origin}`));
        },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '20mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 14 * 1024 * 1024 },
});

const auth = requireAuth(db);

const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

// ─── Health & Meta ─────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'nemo-ai-backend',
    message: 'Nemo AI backend is running.',
    health: '/api/health',
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'nemo-ai-backend',
    version: '1.0.0',
    aiMode: config.geminiApiKey ? 'gemini' : config.openaiApiKey ? 'openai' : 'nemo-engine',
    geminiConfigured: Boolean(config.geminiApiKey),
    geminiModel: config.geminiApiKey ? config.geminiModel : null,
    openaiConfigured: Boolean(config.openaiApiKey),
    time: new Date().toISOString(),
  });
});

app.get('/api/meta', (_req, res) => {
  res.json({
    expenseCategories: EXPENSE_CATEGORIES,
    incomeSources: INCOME_SOURCES,
    payFrequencies: PAY_FREQUENCIES,
    currencies: CURRENCIES,
  });
});

// ─── Authentication ────────────────────────────────────────────
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, currency = 'USD' } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (cleanPass.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) {
    return res.status(409).json({ error: 'An account with this email already exists. Try signing in instead.' });
  }

  const userId = newId('usr');
  const now = new Date().toISOString();
  const safeCurrency = CURRENCIES[currency] ? currency : 'USD';

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, currency, avatar_color, onboarding_completed, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, '#1ED7BE', 0, 0, ?)
  `).run(userId, cleanEmail, hashPassword(cleanPass), cleanName, safeCurrency, now);

  db.prepare(`
    INSERT INTO financial_profiles (user_id, updated_at) VALUES (?, ?)
  `).run(userId, now);

  db.prepare(`
    INSERT INTO notification_preferences (user_id, updated_at) VALUES (?, ?)
  `).run(userId, now);

  const token = createToken({ userId });
  const bundle = getFullProfile(db, userId);
  res.status(201).json({ token, ...bundle });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (!cleanEmail || !cleanPass) {
    return res.status(400).json({ error: 'Please enter both your email and password.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  if (!user || !verifyPassword(cleanPass, user.password_hash)) {
    return res.status(401).json({ error: 'Email or password didn\'t match. Please try again.' });
  }

  const token = createToken({ userId: user.id });
  const bundle = getFullProfile(db, user.id);
  res.json({ token, ...bundle });
});

app.post('/api/auth/demo', (_req, res) => {
  const userId = ensureDemoUser(db);
  const token = createToken({ userId });
  const bundle = getFullProfile(db, userId);
  res.json({ token, ...bundle });
});

app.get('/api/auth/me', auth, (req, res) => {
  const bundle = getFullProfile(db, req.user.id);
  res.json(bundle);
});

// ─── Profile & Onboarding ──────────────────────────────────────
app.get('/api/profile', auth, (req, res) => {
  res.json(getFullProfile(db, req.user.id));
});

app.put('/api/profile', auth, (req, res) => {
  const { name, currency, ageRange, employmentStatus, occupation } = req.body || {};
  const now = new Date().toISOString();

  if (name !== undefined && String(name).trim().length >= 2) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).trim(), req.user.id);
  }
  if (currency && CURRENCIES[currency]) {
    db.prepare('UPDATE users SET currency = ? WHERE id = ?').run(currency, req.user.id);
  }

  const existing = db.prepare('SELECT user_id FROM financial_profiles WHERE user_id = ?').get(req.user.id);
  if (!existing) {
    db.prepare('INSERT INTO financial_profiles (user_id, updated_at) VALUES (?, ?)').run(req.user.id, now);
  }

  const updates = [];
  const params = [];
  if (ageRange !== undefined) { updates.push('age_range = ?'); params.push(String(ageRange)); }
  if (employmentStatus !== undefined) { updates.push('employment_status = ?'); params.push(String(employmentStatus)); }
  if (occupation !== undefined) { updates.push('occupation = ?'); params.push(String(occupation)); }
  if (updates.length > 0) {
    updates.push('updated_at = ?');
    params.push(now, req.user.id);
    db.prepare(`UPDATE financial_profiles SET ${updates.join(', ')} WHERE user_id = ?`).run(...params);
  }

  res.json(getFullProfile(db, req.user.id));
});

app.put('/api/onboarding', auth, (req, res) => {
  const p = req.body || {};
  const now = new Date().toISOString();

  if (p.name && String(p.name).trim().length >= 2) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(p.name).trim(), req.user.id);
  }
  if (p.currency && CURRENCIES[p.currency]) {
    db.prepare('UPDATE users SET currency = ? WHERE id = ?').run(p.currency, req.user.id);
  }

  const exists = db.prepare('SELECT user_id FROM financial_profiles WHERE user_id = ?').get(req.user.id);
  if (!exists) {
    db.prepare('INSERT INTO financial_profiles (user_id, updated_at) VALUES (?, ?)').run(req.user.id, now);
  }

  db.prepare(`
    UPDATE financial_profiles SET
      age_range = COALESCE(?, age_range),
      employment_status = COALESCE(?, employment_status),
      occupation = COALESCE(?, occupation),
      primary_income_source = COALESCE(?, primary_income_source),
      additional_income_sources = COALESCE(?, additional_income_sources),
      pay_frequency = COALESCE(?, pay_frequency),
      estimated_monthly_income = COALESCE(?, estimated_monthly_income),
      estimated_expenses = COALESCE(?, estimated_expenses),
      current_savings = COALESCE(?, current_savings),
      existing_debt = COALESCE(?, existing_debt),
      monthly_debt_repayment = COALESCE(?, monthly_debt_repayment),
      other_commitments = COALESCE(?, other_commitments),
      goals = COALESCE(?, goals),
      challenges = COALESCE(?, challenges),
      onboarding_step = COALESCE(?, onboarding_step),
      onboarding_mode = COALESCE(?, onboarding_mode),
      updated_at = ?
    WHERE user_id = ?
  `).run(
    p.ageRange ?? null,
    p.employmentStatus ?? null,
    p.occupation ?? null,
    p.primaryIncomeSource ?? null,
    p.additionalIncomeSources ? JSON.stringify(p.additionalIncomeSources) : null,
    p.payFrequency ?? null,
    p.estimatedMonthlyIncome !== undefined ? Number(p.estimatedMonthlyIncome) : null,
    p.estimatedExpenses ? JSON.stringify(p.estimatedExpenses) : null,
    p.currentSavings !== undefined ? Number(p.currentSavings) : null,
    p.existingDebt !== undefined ? Number(p.existingDebt) : null,
    p.monthlyDebtRepayment !== undefined ? Number(p.monthlyDebtRepayment) : null,
    p.otherCommitments !== undefined ? Number(p.otherCommitments) : null,
    p.goals ? JSON.stringify(p.goals) : null,
    p.challenges ? JSON.stringify(p.challenges) : null,
    p.onboardingStep !== undefined ? Number(p.onboardingStep) : null,
    p.onboardingMode ?? null,
    now,
    req.user.id
  );

  if (p.completed) {
    db.prepare('UPDATE users SET onboarding_completed = 1 WHERE id = ?').run(req.user.id);

    // Seed initial category budgets from estimated expenses if none exist
    const existingBudgets = db.prepare('SELECT COUNT(*) as cnt FROM budgets WHERE user_id = ?').get(req.user.id);
    if (existingBudgets.cnt === 0 && p.estimatedExpenses) {
      const insertBudget = db.prepare('INSERT OR REPLACE INTO budgets (id, user_id, category, monthly_limit, updated_at) VALUES (?, ?, ?, ?, ?)');
      let sum = 0;
      for (const [cat, amt] of Object.entries(p.estimatedExpenses)) {
        const val = Number(amt) || 0;
        if (val > 0) {
          insertBudget.run(newId('bud'), req.user.id, cat, val, now);
          sum += val;
        }
      }
      if (sum > 0) {
        insertBudget.run(newId('bud'), req.user.id, '__overall__', sum, now);
      }
    }

    // Seed primary savings goal if user chose savings and has no goals yet
    const existingGoals = db.prepare('SELECT COUNT(*) as cnt FROM savings_goals WHERE user_id = ?').get(req.user.id);
    if (existingGoals.cnt === 0) {
      const saved = Number(p.currentSavings) || 0;
      const target = Math.max(saved + 2000, Math.round((Number(p.estimatedMonthlyIncome) || 3000) * 1.5));
      db.prepare(`
        INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, icon, color, created_at, updated_at)
        VALUES (?, ?, 'Build Savings Cushion', ?, ?, 'shield', '#0FB8A3', ?, ?)
      `).run(newId('goal'), req.user.id, target, saved, now, now);
    }

    // Seed welcome conversation if none exists
    const existingConvs = db.prepare('SELECT COUNT(*) as cnt FROM conversations WHERE user_id = ?').get(req.user.id);
    if (existingConvs.cnt === 0) {
      const snap = buildFinancialSnapshot(db, req.user.id);
      const convId = newId('conv');
      db.prepare(`
        INSERT INTO conversations (id, user_id, title, mood, created_at, updated_at)
        VALUES (?, ?, 'Welcome to Nemo', ?, ?, ?)
      `).run(convId, req.user.id, snap.nemoMood, now, now);
      db.prepare(`
        INSERT INTO messages (id, conversation_id, user_id, role, content, mood, followups_json, created_at)
        VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)
      `).run(
        newId('msg'),
        convId,
        req.user.id,
        `Welcome ${snap.user.name}! Your personal money picture is ready. ${snap.nemoBanner} Ask me anything about your month whenever you're curious.`,
        snap.nemoMood,
        JSON.stringify([
          'How much money do I have left this month?',
          'Where am I spending most of my money?',
          'How much should I save from my paycheck?',
        ]),
        now
      );
    }
  }

  res.json({
    ...getFullProfile(db, req.user.id),
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.post('/api/onboarding/voice-parse', auth, (req, res) => {
  const { transcript, currentStep } = req.body || {};
  res.json(parseVoiceOnboarding(transcript, currentStep));
});

// ─── Bank Statement Upload & Extraction ────────────────────────
app.get('/api/statements', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM bank_statements WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({
    statements: rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      fileType: r.file_type,
      fileSize: r.file_size,
      status: r.status,
      confirmed: Boolean(r.confirmed),
      summary: safeJsonParse(r.summary_json, {}),
      transactions: safeJsonParse(r.extracted_json, []),
      errorMessage: r.error_message,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/statements/upload', auth, (req, res, next) => {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('application/json')) return next();
  return upload.any()(req, res, next);
}, async (req, res) => {
  let fileBuffer = null;
  let originalname = 'statement.pdf';
  let mimetype = 'application/pdf';
  let size = 0;

  if (req.body && req.body.base64) {
    // Direct base64 JSON upload (bypasses Android multipart boundary issues)
    const rawB64 = String(req.body.base64).replace(/^data:[^;]+;base64,/, '').trim();
    fileBuffer = Buffer.from(rawB64, 'base64');
    originalname = String(req.body.filename || req.body.name || 'statement.pdf').trim();
    mimetype = String(req.body.mimeType || req.body.type || 'application/pdf').trim();
    size = fileBuffer.length;
  } else {
    const uploaded = req.file || (Array.isArray(req.files) && req.files.length > 0 ? req.files[0] : null);
    if (uploaded) {
      fileBuffer = uploaded.buffer;
      originalname = uploaded.originalname || 'statement.pdf';
      mimetype = uploaded.mimetype || 'application/pdf';
      size = uploaded.size || uploaded.buffer?.length || 0;
    }
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    console.warn('[Statement Upload] No file received in request', {
      contentType: req.headers['content-type'],
      bodyKeys: req.body ? Object.keys(req.body) : [],
      filesCount: Array.isArray(req.files) ? req.files.length : 0,
    });
    return res.status(400).json({ error: 'No file received. Please choose a PDF or CSV bank statement.' });
  }

  console.log('[Statement Upload] Received:', {
    originalname,
    mimetype,
    size,
    mode: req.body?.base64 ? 'base64-json' : 'multipart',
  });

  const parsed = await parseStatementBuffer(fileBuffer, originalname, mimetype);
  const now = new Date().toISOString();
  const stmtId = newId('stmt');

  if (!parsed.ok) {
    db.prepare(`
      INSERT INTO bank_statements (id, user_id, filename, file_type, file_size, status, error_message, confirmed, created_at)
      VALUES (?, ?, ?, ?, ?, 'error', ?, 0, ?)
    `).run(stmtId, req.user.id, originalname, mimetype || 'application/pdf', size, parsed.error, now);
    return res.status(422).json({ id: stmtId, error: parsed.error, previewText: parsed.previewText });
  }

  db.prepare(`
    INSERT INTO bank_statements (id, user_id, filename, file_type, file_size, status, summary_json, extracted_json, confirmed, created_at)
    VALUES (?, ?, ?, ?, ?, 'extracted', ?, ?, 0, ?)
  `).run(
    stmtId,
    req.user.id,
    originalname,
    mimetype || 'application/pdf',
    size,
    JSON.stringify(parsed.summary),
    JSON.stringify(parsed.transactions),
    now
  );

  res.status(201).json({
    id: stmtId,
    filename: originalname,
    fileType: mimetype || 'application/pdf',
    fileSize: size,
    status: 'extracted',
    parserMode: parsed.parserMode || 'universal',
    summary: parsed.summary,
    transactions: parsed.transactions,
    previewText: parsed.previewText,
  });
});

app.post('/api/statements/sample', auth, (req, res) => {
  const sample = buildSampleStatementData();
  const stmtId = newId('stmt');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO bank_statements (id, user_id, filename, file_type, file_size, status, summary_json, extracted_json, confirmed, created_at)
    VALUES (?, ?, ?, ?, ?, 'extracted', ?, ?, 0, ?)
  `).run(
    stmtId,
    req.user.id,
    sample.filename,
    sample.fileType,
    sample.fileSize,
    JSON.stringify(sample.summary),
    JSON.stringify(sample.transactions),
    now
  );

  res.status(201).json({
    id: stmtId,
    filename: sample.filename,
    fileType: sample.fileType,
    fileSize: sample.fileSize,
    status: 'extracted',
    summary: sample.summary,
    transactions: sample.transactions,
  });
});

app.post('/api/statements/:id/confirm', auth, (req, res) => {
  const stmt = db.prepare('SELECT * FROM bank_statements WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!stmt) return res.status(404).json({ error: 'Statement not found.' });

  const incoming = Array.isArray(req.body?.transactions)
    ? req.body.transactions
    : safeJsonParse(stmt.extracted_json, []);

  const valid = incoming
    .filter((t) => Number(t.amount) > 0 && t.description)
    .map((t) => ({
      id: newId('tx'),
      date: String(t.date || new Date().toISOString().slice(0, 10)),
      description: String(t.description).trim().slice(0, 80),
      amount: Math.round(Number(t.amount) * 100) / 100,
      type: t.type === 'income' ? 'income' : 'expense',
      category: t.category || categorizeDescription(t.description, t.type),
      isRecurring: Boolean(t.isRecurring),
    }));

  const summary = summarizeExtractedTransactions(valid);
  const now = new Date().toISOString();

  // Remove any previously committed rows for this statement to stay idempotent
  db.prepare('DELETE FROM transactions WHERE user_id = ? AND statement_id = ?').run(req.user.id, stmt.id);

  const insertTx = db.prepare(`
    INSERT INTO transactions (id, user_id, statement_id, type, amount, category, description, date, source, is_recurring, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'statement', ?, ?)
  `);
  for (const t of valid) {
    insertTx.run(t.id, req.user.id, stmt.id, t.type, t.amount, t.category, t.description, t.date, t.isRecurring ? 1 : 0, now);
  }

  db.prepare(`
    UPDATE bank_statements SET status = 'confirmed', confirmed = 1, summary_json = ?, extracted_json = ? WHERE id = ?
  `).run(JSON.stringify(summary), JSON.stringify(valid), stmt.id);

  res.json({
    ok: true,
    importedCount: valid.length,
    summary,
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

// ─── Dashboard & Insights ──────────────────────────────────────
app.get('/api/dashboard', auth, (req, res) => {
  const month = req.query.month || currentMonthKey();
  const snapshot = buildFinancialSnapshot(db, req.user.id, String(month));
  const alerts = buildAlerts(snapshot);
  res.json({ ...snapshot, alerts });
});

app.get('/api/insights', auth, (req, res) => {
  const snapshot = buildFinancialSnapshot(db, req.user.id);
  res.json({ insights: snapshot.insights, nemoMood: snapshot.nemoMood, nemoBanner: snapshot.nemoBanner });
});

// ─── Income CRUD ───────────────────────────────────────────────
app.get('/api/income', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM income_entries WHERE user_id = ? ORDER BY date DESC, created_at DESC').all(req.user.id);
  res.json({ income: rows });
});

app.post('/api/income', auth, (req, res) => {
  const { source = 'salary', label, amount, frequency = 'monthly', isEstimated = false, date } = req.body || {};
  const numAmt = Number(amount);
  if (!Number.isFinite(numAmt) || numAmt <= 0) {
    return res.status(400).json({ error: 'Please enter an income amount greater than zero.' });
  }
  const id = newId('inc');
  const now = new Date().toISOString();
  const cleanLabel = String(label || source).trim().slice(0, 60);
  const cleanDate = String(date || now.slice(0, 10));

  db.prepare(`
    INSERT INTO income_entries (id, user_id, source, label, amount, frequency, is_estimated, date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, source, cleanLabel, Math.round(numAmt * 100) / 100, frequency, isEstimated ? 1 : 0, cleanDate, now);

  res.status(201).json({
    entry: db.prepare('SELECT * FROM income_entries WHERE id = ?').get(id),
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.put('/api/income/:id', auth, (req, res) => {
  const existing = db.prepare('SELECT * FROM income_entries WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Income entry not found.' });

  const { source, label, amount, frequency, date, isEstimated } = req.body || {};
  const numAmt = amount !== undefined ? Number(amount) : existing.amount;
  if (!Number.isFinite(numAmt) || numAmt <= 0) {
    return res.status(400).json({ error: 'Income amount must be greater than zero.' });
  }

  db.prepare(`
    UPDATE income_entries SET source = ?, label = ?, amount = ?, frequency = ?, date = ?, is_estimated = ?
    WHERE id = ? AND user_id = ?
  `).run(
    source ?? existing.source,
    String(label ?? existing.label).trim().slice(0, 60),
    Math.round(numAmt * 100) / 100,
    frequency ?? existing.frequency,
    date ?? existing.date,
    isEstimated !== undefined ? (isEstimated ? 1 : 0) : existing.is_estimated,
    req.params.id,
    req.user.id
  );

  res.json({
    entry: db.prepare('SELECT * FROM income_entries WHERE id = ?').get(req.params.id),
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.delete('/api/income/:id', auth, (req, res) => {
  db.prepare('DELETE FROM income_entries WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

// ─── Transactions (Expenses & Income) CRUD ─────────────────────
app.get('/api/transactions', auth, (req, res) => {
  const { type, category, period = 'month', q } = req.query;
  let rows = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, created_at DESC').all(req.user.id);

  if (period === 'month') {
    const mk = currentMonthKey();
    rows = rows.filter((r) => (r.date || '').startsWith(mk));
  } else if (period === 'last_month') {
    const pm = previousMonthKey();
    rows = rows.filter((r) => (r.date || '').startsWith(pm));
  }
  if (type && (type === 'expense' || type === 'income')) {
    rows = rows.filter((r) => r.type === type);
  }
  if (category && category !== 'all') {
    rows = rows.filter((r) => r.category === category);
  }
  if (q && String(q).trim()) {
    const query = String(q).trim().toLowerCase();
    rows = rows.filter((r) => (r.description || '').toLowerCase().includes(query) || (r.category || '').toLowerCase().includes(query));
  }

  res.json({ transactions: rows });
});

app.post('/api/transactions', auth, (req, res) => {
  const { type = 'expense', amount, category, description, date, isRecurring } = req.body || {};
  const numAmt = Number(amount);
  if (!Number.isFinite(numAmt) || numAmt <= 0) {
    return res.status(400).json({ error: 'Please enter an amount greater than zero.' });
  }
  const cleanType = type === 'income' ? 'income' : 'expense';
  const cleanDesc = String(description || (cleanType === 'income' ? 'Income' : category || 'Expense')).trim().slice(0, 80);
  const cleanCat = category || categorizeDescription(cleanDesc, cleanType);
  const cleanDate = String(date || new Date().toISOString().slice(0, 10));
  const recurring = isRecurring !== undefined ? Boolean(isRecurring) : isRecurringHint(cleanDesc, cleanCat);
  const id = newId('tx');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO transactions (id, user_id, type, amount, category, description, date, source, is_recurring, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
  `).run(id, req.user.id, cleanType, Math.round(numAmt * 100) / 100, cleanCat, cleanDesc, cleanDate, recurring ? 1 : 0, now);

  res.status(201).json({
    transaction: db.prepare('SELECT * FROM transactions WHERE id = ?').get(id),
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.put('/api/transactions/:id', auth, (req, res) => {
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Transaction not found.' });

  const { type, amount, category, description, date, isRecurring } = req.body || {};
  const numAmt = amount !== undefined ? Number(amount) : existing.amount;
  if (!Number.isFinite(numAmt) || numAmt <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than zero.' });
  }

  db.prepare(`
    UPDATE transactions SET type = ?, amount = ?, category = ?, description = ?, date = ?, is_recurring = ?
    WHERE id = ? AND user_id = ?
  `).run(
    type === 'income' ? 'income' : type === 'expense' ? 'expense' : existing.type,
    Math.round(numAmt * 100) / 100,
    category ?? existing.category,
    String(description ?? existing.description).trim().slice(0, 80),
    date ?? existing.date,
    isRecurring !== undefined ? (isRecurring ? 1 : 0) : existing.is_recurring,
    req.params.id,
    req.user.id
  );

  res.json({
    transaction: db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id),
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.delete('/api/transactions/:id', auth, (req, res) => {
  db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

// ─── Budgets CRUD ──────────────────────────────────────────────
app.get('/api/budgets', auth, (req, res) => {
  const snap = buildFinancialSnapshot(db, req.user.id);
  res.json({
    overallBudgetLimit: snap.summary.overallBudgetLimit,
    totalExpenses: snap.summary.totalExpenses,
    budgetUsedPct: snap.summary.budgetUsedPct,
    categoryBudgets: snap.categoryBudgets,
  });
});

app.put('/api/budgets', auth, (req, res) => {
  const { overallLimit, categories } = req.body || {};
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO budgets (id, user_id, category, monthly_limit, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, category) DO UPDATE SET monthly_limit = excluded.monthly_limit, updated_at = excluded.updated_at
  `);

  if (overallLimit !== undefined) {
    upsert.run(newId('bud'), req.user.id, '__overall__', Math.max(0, Number(overallLimit) || 0), now);
  }
  if (categories && typeof categories === 'object') {
    for (const [cat, limit] of Object.entries(categories)) {
      upsert.run(newId('bud'), req.user.id, cat, Math.max(0, Number(limit) || 0), now);
    }
  }

  res.json({ ok: true, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

// ─── Savings Goals CRUD ────────────────────────────────────────
app.get('/api/goals', auth, (req, res) => {
  const snap = buildFinancialSnapshot(db, req.user.id);
  res.json({ goals: snap.goals });
});

app.post('/api/goals', auth, (req, res) => {
  const { title, targetAmount, currentAmount = 0, deadline = null, icon = 'piggy-bank', color = '#0FB8A3' } = req.body || {};
  const target = Number(targetAmount);
  if (!title || String(title).trim().length < 2) {
    return res.status(400).json({ error: 'Please give your savings goal a name.' });
  }
  if (!Number.isFinite(target) || target <= 0) {
    return res.status(400).json({ error: 'Target amount must be greater than zero.' });
  }
  const id = newId('goal');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, deadline, icon, color, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, String(title).trim().slice(0, 50), target, Math.max(0, Number(currentAmount) || 0), deadline, icon, color, now, now);

  res.status(201).json({ id, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

app.put('/api/goals/:id', auth, (req, res) => {
  const existing = db.prepare('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Goal not found.' });
  const { title, targetAmount, currentAmount, deadline, icon, color } = req.body || {};
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE savings_goals SET title = ?, target_amount = ?, current_amount = ?, deadline = ?, icon = ?, color = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    String(title ?? existing.title).trim().slice(0, 50),
    Math.max(1, Number(targetAmount ?? existing.target_amount) || 1),
    Math.max(0, Number(currentAmount ?? existing.current_amount) || 0),
    deadline !== undefined ? deadline : existing.deadline,
    icon ?? existing.icon,
    color ?? existing.color,
    now,
    req.params.id,
    req.user.id
  );

  res.json({ ok: true, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

app.post('/api/goals/:id/contribute', auth, (req, res) => {
  const existing = db.prepare('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Goal not found.' });
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Contribution must be greater than zero.' });
  }
  const next = Math.round((Number(existing.current_amount) + amount) * 100) / 100;
  const reached = next >= Number(existing.target_amount);
  db.prepare('UPDATE savings_goals SET current_amount = ?, updated_at = ? WHERE id = ?').run(next, new Date().toISOString(), existing.id);

  res.json({
    ok: true,
    reached,
    currentAmount: next,
    snapshot: buildFinancialSnapshot(db, req.user.id),
  });
});

app.delete('/api/goals/:id', auth, (req, res) => {
  db.prepare('DELETE FROM savings_goals WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true, snapshot: buildFinancialSnapshot(db, req.user.id) });
});

// ─── AI Companion Conversations & History ──────────────────────
app.get('/api/chat/conversations', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id);
  const enriched = rows.map((c) => {
    const lastMsg = db.prepare('SELECT content, role, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1').get(c.id);
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM messages WHERE conversation_id = ?').get(c.id);
    return {
      id: c.id,
      title: c.title,
      mood: c.mood,
      messageCount: countRow?.cnt || 0,
      lastMessage: lastMsg?.content || '',
      updatedAt: c.updated_at,
      createdAt: c.created_at,
    };
  });
  res.json({ conversations: enriched });
});

app.post('/api/chat/conversations', auth, (req, res) => {
  const snap = buildFinancialSnapshot(db, req.user.id);
  const id = newId('conv');
  const now = new Date().toISOString();
  const title = String(req.body?.title || 'New chat with Nemo').trim().slice(0, 60);

  db.prepare(`
    INSERT INTO conversations (id, user_id, title, mood, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, title, snap.nemoMood, now, now);

  const welcomeId = newId('msg');
  const welcomeText = `Hi ${snap.user.name}! I'm looking at your ${snap.summary.hasStatementData ? 'bank statement and logged entries' : snap.summary.hasActualExpenses ? 'recorded transactions' : 'onboarding estimates'} for this month. What's on your mind?`;
  const followups = [
    'How much money do I have left this month?',
    'Where am I spending most of my money?',
    'How much should I save from my paycheck?',
  ];
  db.prepare(`
    INSERT INTO messages (id, conversation_id, user_id, role, content, mood, followups_json, created_at)
    VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)
  `).run(welcomeId, id, req.user.id, welcomeText, snap.nemoMood, JSON.stringify(followups), now);

  res.status(201).json({
    conversation: { id, title, mood: snap.nemoMood, createdAt: now, updatedAt: now },
    messages: [{ id: welcomeId, role: 'assistant', content: welcomeText, mood: snap.nemoMood, card: null, followups, createdAt: now }],
  });
});

app.get('/api/chat/conversations/:id', auth, (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  const msgs = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(conv.id);
  res.json({
    conversation: conv,
    messages: msgs.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      mood: m.mood,
      card: safeJsonParse(m.card_json, null),
      followups: safeJsonParse(m.followups_json, []),
      createdAt: m.created_at,
    })),
  });
});

app.post('/api/chat/conversations/:id/messages', auth, async (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const content = String(req.body?.content || '').trim();
  if (!content) return res.status(400).json({ error: 'Please type or speak a message.' });

  const now = new Date().toISOString();
  const userMsgId = newId('msg');
  db.prepare(`
    INSERT INTO messages (id, conversation_id, user_id, role, content, created_at)
    VALUES (?, ?, ?, 'user', ?, ?)
  `).run(userMsgId, conv.id, req.user.id, content, now);

  // Pull previous turns for context
  const historyRows = db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(conv.id);
  const snapshot = buildFinancialSnapshot(db, req.user.id);
  const aiResult = await generateNemoReply(snapshot, historyRows.slice(0, -1), content);

  const aiTime = new Date(Date.now() + 5).toISOString();
  const aiMsgId = newId('msg');
  const mood = aiResult.mood || snapshot.nemoMood || 'wave';

  db.prepare(`
    INSERT INTO messages (id, conversation_id, user_id, role, content, mood, card_json, followups_json, created_at)
    VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)
  `).run(
    aiMsgId,
    conv.id,
    req.user.id,
    aiResult.reply,
    mood,
    aiResult.card ? JSON.stringify(aiResult.card) : null,
    aiResult.followups ? JSON.stringify(aiResult.followups) : '[]',
    aiTime
  );

  // Auto-title conversation on first user message
  const userTurns = historyRows.filter((m) => m.role === 'user').length;
  const nextTitle = userTurns === 1 ? content.slice(0, 42) + (content.length > 42 ? '…' : '') : conv.title;
  db.prepare('UPDATE conversations SET title = ?, mood = ?, updated_at = ? WHERE id = ?').run(nextTitle, mood, aiTime, conv.id);

  res.status(201).json({
    conversationTitle: nextTitle,
    userMessage: { id: userMsgId, role: 'user', content, createdAt: now },
    assistantMessage: {
      id: aiMsgId,
      role: 'assistant',
      content: aiResult.reply,
      mood,
      card: aiResult.card || null,
      followups: aiResult.followups || [],
      provider: aiResult.provider || 'nemo-engine',
      notice: aiResult.notice || null,
      createdAt: aiTime,
    },
  });
});

app.delete('/api/chat/conversations/:id', auth, (req, res) => {
  db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.delete('/api/chat/conversations', auth, (req, res) => {
  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ─── Notifications & Reminders ─────────────────────────────────
app.get('/api/notifications/preferences', auth, (req, res) => {
  let row = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.id);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO notification_preferences (user_id, updated_at) VALUES (?, ?)').run(req.user.id, now);
    row = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.id);
  }
  const snap = buildFinancialSnapshot(db, req.user.id);
  res.json({
    preferences: {
      budgetReminders: Boolean(row.budget_reminders),
      savingsReminders: Boolean(row.savings_reminders),
      spendingAlerts: Boolean(row.spending_alerts),
      monthlySummary: Boolean(row.monthly_summary),
      alertThresholdPct: Number(row.alert_threshold_pct) || 80,
      reminderHour: Number(row.reminder_hour) || 9,
    },
    alerts: buildAlerts(snap),
  });
});

app.put('/api/notifications/preferences', auth, (req, res) => {
  const p = req.body || {};
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO notification_preferences (user_id, budget_reminders, savings_reminders, spending_alerts, monthly_summary, alert_threshold_pct, reminder_hour, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      budget_reminders = excluded.budget_reminders,
      savings_reminders = excluded.savings_reminders,
      spending_alerts = excluded.spending_alerts,
      monthly_summary = excluded.monthly_summary,
      alert_threshold_pct = excluded.alert_threshold_pct,
      reminder_hour = excluded.reminder_hour,
      updated_at = excluded.updated_at
  `).run(
    req.user.id,
    p.budgetReminders === false ? 0 : 1,
    p.savingsReminders === false ? 0 : 1,
    p.spendingAlerts === false ? 0 : 1,
    p.monthlySummary === false ? 0 : 1,
    Math.min(100, Math.max(50, Number(p.alertThresholdPct) || 80)),
    Math.min(23, Math.max(0, Number(p.reminderHour) || 9)),
    now
  );
  res.json({ ok: true });
});

// ─── Account Management ────────────────────────────────────────
app.get('/api/account/export', auth, (req, res) => {
  const snap = buildFinancialSnapshot(db, req.user.id);
  const convs = db.prepare('SELECT id, title, created_at, updated_at FROM conversations WHERE user_id = ?').all(req.user.id);
  res.json({
    exportedAt: new Date().toISOString(),
    user: snap.user,
    profile: snap.profile,
    summary: snap.summary,
    goals: snap.goals,
    transactions: snap.allMonthTransactions,
    conversations: convs,
  });
});

app.delete('/api/account', auth, (req, res) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  res.json({ ok: true });
});

app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err?.message || 'Unexpected server error.' });
});

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`Nemo AI backend listening on http://0.0.0.0:${config.port}`);
  console.log(`Database path: ${config.dbPath}`);
  console.log(`CORS origin: ${config.corsOrigin}`);
  console.log(`AI Engine mode: ${config.geminiApiKey ? 'Gemini' : config.openaiApiKey ? 'OpenAI' : 'Built-in Nemo Financial Reasoning Engine'}`);
});

const shutdown = (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    try { db.close(); } catch { /* ignore */ }
    process.exit(0);
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
