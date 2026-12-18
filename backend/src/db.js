import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export function initDatabase(dbPath = config.dbPath) {
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      avatar_color TEXT NOT NULL DEFAULT '#1ED7BE',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_profiles (
      user_id TEXT PRIMARY KEY,
      age_range TEXT DEFAULT '',
      employment_status TEXT DEFAULT '',
      occupation TEXT DEFAULT '',
      primary_income_source TEXT DEFAULT 'salary',
      additional_income_sources TEXT DEFAULT '[]',
      pay_frequency TEXT DEFAULT 'monthly',
      estimated_monthly_income REAL,
      estimated_expenses TEXT DEFAULT '{}',
      current_savings REAL DEFAULT 0,
      existing_debt REAL DEFAULT 0,
      monthly_debt_repayment REAL DEFAULT 0,
      other_commitments REAL DEFAULT 0,
      goals TEXT DEFAULT '[]',
      challenges TEXT DEFAULT '[]',
      onboarding_step INTEGER DEFAULT 0,
      onboarding_mode TEXT DEFAULT 'manual',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS income_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      source TEXT NOT NULL,
      label TEXT NOT NULL,
      amount REAL NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'monthly',
      is_estimated INTEGER NOT NULL DEFAULT 0,
      date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      statement_id TEXT,
      type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      date TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      is_recurring INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bank_statements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'extracted',
      summary_json TEXT DEFAULT '{}',
      extracted_json TEXT DEFAULT '[]',
      error_message TEXT,
      confirmed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      monthly_limit REAL NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, category),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL NOT NULL DEFAULT 0,
      deadline TEXT,
      icon TEXT DEFAULT 'piggy-bank',
      color TEXT DEFAULT '#0FB8A3',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      mood TEXT NOT NULL DEFAULT 'wave',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      mood TEXT,
      card_json TEXT,
      followups_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY,
      budget_reminders INTEGER NOT NULL DEFAULT 1,
      savings_reminders INTEGER NOT NULL DEFAULT 1,
      spending_alerts INTEGER NOT NULL DEFAULT 1,
      monthly_summary INTEGER NOT NULL DEFAULT 1,
      alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
      reminder_hour INTEGER NOT NULL DEFAULT 9,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  return db;
}

export function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getFullProfile(db, userId) {
  const user = db
    .prepare('SELECT id, email, name, currency, avatar_color, onboarding_completed, is_demo, created_at FROM users WHERE id = ?')
    .get(userId);
  if (!user) return null;

  const profileRow = db.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').get(userId);
  const profile = profileRow
    ? {
        ageRange: profileRow.age_range || '',
        employmentStatus: profileRow.employment_status || '',
        occupation: profileRow.occupation || '',
        primaryIncomeSource: profileRow.primary_income_source || 'salary',
        additionalIncomeSources: safeJsonParse(profileRow.additional_income_sources, []),
        payFrequency: profileRow.pay_frequency || 'monthly',
        estimatedMonthlyIncome: profileRow.estimated_monthly_income,
        estimatedExpenses: safeJsonParse(profileRow.estimated_expenses, {}),
        currentSavings: Number(profileRow.current_savings) || 0,
        existingDebt: Number(profileRow.existing_debt) || 0,
        monthlyDebtRepayment: Number(profileRow.monthly_debt_repayment) || 0,
        otherCommitments: Number(profileRow.other_commitments) || 0,
        goals: safeJsonParse(profileRow.goals, []),
        challenges: safeJsonParse(profileRow.challenges, []),
        onboardingStep: Number(profileRow.onboarding_step) || 0,
        onboardingMode: profileRow.onboarding_mode || 'manual',
        updatedAt: profileRow.updated_at,
      }
    : {
        ageRange: '',
        employmentStatus: '',
        occupation: '',
        primaryIncomeSource: 'salary',
        additionalIncomeSources: [],
        payFrequency: 'monthly',
        estimatedMonthlyIncome: null,
        estimatedExpenses: {},
        currentSavings: 0,
        existingDebt: 0,
        monthlyDebtRepayment: 0,
        otherCommitments: 0,
        goals: [],
        challenges: [],
        onboardingStep: 0,
        onboardingMode: 'manual',
      };

  return { user, profile };
}
