import crypto from 'node:crypto';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { categorizeDescription, getCategoryMeta, isRecurringHint } from './categories.js';

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function normalizeDate(raw) {
  const s = String(raw || '').trim();
  const now = new Date();
  const defaultYear = now.getFullYear();

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  // DD/MM/YYYY or MM/DD/YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    let a = Number(m[1]);
    let b = Number(m[2]);
    let y = m[3].length === 2 ? `20${m[3]}` : m[3];
    // Assume MM/DD if second <= 31 and first <= 12 unless first > 12
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    return `${y}-${String(Math.min(12, Math.max(1, month))).padStart(2, '0')}-${String(Math.min(31, Math.max(1, day))).padStart(2, '0')}`;
  }

  // "Dec 04" or "04 Dec 2026"
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2})(?:[,\s]+(\d{4}))?$/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) {
    const mm = MONTHS[m[1].slice(0, 3).toLowerCase()];
    const dd = m[2].padStart(2, '0');
    const yy = m[3] || defaultYear;
    return `${yy}-${mm}-${dd}`;
  }

  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})(?:[,\s]+(\d{4}))?$/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) {
    const mm = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const dd = m[1].padStart(2, '0');
    const yy = m[3] || defaultYear;
    return `${yy}-${mm}-${dd}`;
  }

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function parseAmountToken(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  const isParenNeg = s.startsWith('(') && s.endsWith(')');
  const isCR = /\bCR\b/i.test(s);
  const isDR = /\bDR\b/i.test(s);
  const isPlus = s.startsWith('+');
  const isMinus = s.startsWith('-') || isParenNeg;
  const cleaned = s.replace(/[^0-9.,]/g, '').replace(/,/g, '');
  const value = parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return {
    amount: Math.round(value * 100) / 100,
    isCredit: isPlus || isCR,
    isDebit: isMinus || isDR,
  };
}

function inferType(description, parsedAmt) {
  const lower = description.toLowerCase();
  if (parsedAmt.isCredit && !parsedAmt.isDebit) return 'income';
  if (/(payroll|direct deposit|salary|paycheck|wage|employer|refund|dividend|interest earned|bonus|client payment|stripe payout|upwork deposit)/.test(lower)) {
    return 'income';
  }
  return 'expense';
}

function parseCsvLines(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].toLowerCase();
  if (!header.includes(',') || (!header.includes('date') && !header.includes('desc') && !header.includes('amount'))) {
    return [];
  }

  const splitCsv = (row) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const cols = splitCsv(lines[0]).map((c) => c.toLowerCase());
  const dateIdx = cols.findIndex((c) => c.includes('date'));
  const descIdx = cols.findIndex((c) => c.includes('desc') || c.includes('merchant') || c.includes('memo') || c.includes('narration'));
  const amtIdx = cols.findIndex((c) => c === 'amount' || c.includes('amount'));
  const debitIdx = cols.findIndex((c) => c.includes('debit') || c.includes('withdrawal'));
  const creditIdx = cols.findIndex((c) => c.includes('credit') || c.includes('deposit'));

  const items = [];
  for (let i = 1; i < lines.length; i++) {
    const row = splitCsv(lines[i]);
    if (row.length < 2) continue;
    const rawDate = dateIdx >= 0 ? row[dateIdx] : row[0];
    const desc = descIdx >= 0 ? row[descIdx] : (row[1] || 'Transaction');
    if (!desc) continue;

    let parsedAmt = null;
    if (amtIdx >= 0 && row[amtIdx]) {
      parsedAmt = parseAmountToken(row[amtIdx]);
    } else if (debitIdx >= 0 && row[debitIdx] && parseAmountToken(row[debitIdx])) {
      parsedAmt = { ...parseAmountToken(row[debitIdx]), isDebit: true, isCredit: false };
    } else if (creditIdx >= 0 && row[creditIdx] && parseAmountToken(row[creditIdx])) {
      parsedAmt = { ...parseAmountToken(row[creditIdx]), isCredit: true, isDebit: false };
    }
    if (!parsedAmt) continue;

    const type = inferType(desc, parsedAmt);
    const category = categorizeDescription(desc, type);
    items.push({
      id: `tx_${crypto.randomBytes(5).toString('hex')}`,
      date: normalizeDate(rawDate),
      description: desc.slice(0, 80),
      amount: parsedAmt.amount,
      type,
      category,
      isRecurring: type === 'expense' && isRecurringHint(desc, category),
      confidence: category === 'other' ? 0.65 : 0.92,
    });
  }
  return items;
}

function parseFreeformLines(text) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const items = [];

  const linePatterns = [
    // 2026-12-01  Description  -1,250.00 / +3,200.00 / $45.20
    /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|[A-Za-z]{3}\s+\d{1,2}(?:,?\s+\d{4})?|\d{1,2}\s+[A-Za-z]{3}(?:\s+\d{4})?)\s+(.+?)\s+([+-]?\s*[$₹€£]?\s*\(?\d{1,3}(?:,\d{3})*(?:\.\d{2})?\)?(?:\s*(?:CR|DR))?)$/i,
  ];

  for (const line of lines) {
    // Ignore headers/balances
    if (/(opening balance|closing balance|beginning balance|ending balance|account summary|statement period|page \d|total debits|total credits)/i.test(line)) {
      continue;
    }

    for (const pattern of linePatterns) {
      const m = line.match(pattern);
      if (!m) continue;
      const rawDate = m[1];
      let desc = m[2].replace(/\s{2,}/g, ' ').trim();
      const rawAmt = m[3];

      // Strip trailing currency symbols / debit labels accidentally captured
      desc = desc.replace(/[-–—|•]+$/, '').trim();
      if (desc.length < 2) continue;

      const parsedAmt = parseAmountToken(rawAmt);
      if (!parsedAmt || parsedAmt.amount > 10000000) continue;

      const type = inferType(desc, parsedAmt);
      const category = categorizeDescription(desc, type);
      items.push({
        id: `tx_${crypto.randomBytes(5).toString('hex')}`,
        date: normalizeDate(rawDate),
        description: desc.slice(0, 80),
        amount: parsedAmt.amount,
        type,
        category,
        isRecurring: type === 'expense' && isRecurringHint(desc, category),
        confidence: category === 'other' ? 0.62 : 0.9,
      });
      break;
    }
  }
  return items;
}

export function summarizeExtractedTransactions(items) {
  let totalIncome = 0;
  let totalExpenses = 0;
  const byCategory = {};
  const recurring = [];

  for (const item of items) {
    const amt = Number(item.amount) || 0;
    if (item.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpenses += amt;
      byCategory[item.category] = (byCategory[item.category] || 0) + amt;
      if (item.isRecurring) recurring.push(item);
    }
  }

  const categorySummary = Object.entries(byCategory)
    .map(([category, amount]) => {
      const meta = getCategoryMeta(category);
      return {
        category,
        label: meta.label,
        color: meta.color,
        amount: Math.round(amount * 100) / 100,
        sharePct: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    transactionCount: items.length,
    incomeCount: items.filter((i) => i.type === 'income').length,
    expenseCount: items.filter((i) => i.type === 'expense').length,
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netCashFlow: Math.round((totalIncome - totalExpenses) * 100) / 100,
    recurringCount: recurring.length,
    categorySummary,
  };
}

export async function parseStatementBuffer(buffer, filename = 'statement.pdf', mimetype = '') {
  const lowerName = String(filename || '').toLowerCase();
  const lowerMime = String(mimetype || '').toLowerCase();

  if (!buffer || buffer.length === 0) {
    return {
      ok: false,
      error: 'The selected file is empty. Please choose a valid PDF or CSV bank statement.',
    };
  }

  // Detect PDF by extension, MIME type, OR PDF magic header bytes (%PDF-)
  const hasPdfHeader = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isPdf = lowerName.endsWith('.pdf') || lowerMime.includes('pdf') || hasPdfHeader;
  const isCsv =
    lowerName.endsWith('.csv') ||
    lowerMime === 'text/csv' ||
    lowerMime === 'text/comma-separated-values' ||
    lowerMime === 'application/csv';
  const isTxt = lowerName.endsWith('.txt') || lowerMime.startsWith('text/plain');
  const isCsvOrTxt = isCsv || isTxt;

  if (!isPdf && !isCsvOrTxt) {
    return {
      ok: false,
      error: `Unsupported file format (${filename || lowerMime || 'unknown'}). Please choose a .pdf or .csv bank statement.`,
    };
  }

  let extractedText = '';
  try {
    if (isPdf) {
      const result = await pdfParse(buffer);
      extractedText = result?.text || '';
    } else {
      extractedText = buffer.toString('utf8');
    }
  } catch (err) {
    const errName = String(err?.name || '');
    const errMsg = String(err?.message || '');
    console.warn('[Statement Parser] Read failed:', { filename, mimetype, size: buffer.length, errName, errMsg });

    if (isPdf && (errName === 'PasswordException' || /password|encrypt/i.test(errMsg))) {
      return {
        ok: false,
        error: 'This PDF is password-protected. Please unlock it or export an unprotected PDF/CSV from your bank and upload it again.',
      };
    }

    return {
      ok: false,
      error: isPdf
        ? 'Could not read this PDF file — it may be corrupted or exported in an unsupported format. Try re-downloading a digital PDF or CSV from your bank.'
        : 'Could not read this text/CSV file. Please check the file encoding (UTF-8) and try again.',
    };
  }

  if (!extractedText || extractedText.replace(/\s+/g, '').length < 15) {
    return {
      ok: false,
      error: isPdf
        ? 'This PDF looks like a scanned or image-only document with no selectable text. Please upload a digital PDF downloaded from your bank or a CSV export.'
        : 'This file appears to be empty or has no readable transaction text.',
    };
  }

  let items = [];
  if (isCsv || extractedText.slice(0, 250).includes(',')) {
    items = parseCsvLines(extractedText);
  }
  if (items.length === 0) {
    items = parseFreeformLines(extractedText);
  }

  if (items.length === 0) {
    return {
      ok: false,
      error: 'We read your statement, but couldn\'t match any transaction rows (date, description, and amount). Try a standard digital bank statement or CSV export.',
      previewText: extractedText.slice(0, 300),
    };
  }

  return {
    ok: true,
    transactions: items,
    summary: summarizeExtractedTransactions(items),
    previewText: extractedText.slice(0, 400),
  };
}

export function buildSampleStatementData() {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const day = (d) => `${ym}-${String(Math.min(d, now.getDate() || 1)).padStart(2, '0')}`;

  const rawRows = [
    { date: day(1), description: 'ACME STUDIO PAYROLL DIRECT DEP', amount: 4650.0, type: 'income', category: 'salary', isRecurring: true },
    { date: day(2), description: 'OAKWOOD APARTMENTS RENT', amount: 1550.0, type: 'expense', category: 'housing', isRecurring: true },
    { date: day(3), description: 'WHOLE FOODS MARKET #108', amount: 148.6, type: 'expense', category: 'groceries', isRecurring: false },
    { date: day(4), description: 'COMCAST INTERNET WIFI', amount: 74.99, type: 'expense', category: 'utilities', isRecurring: true },
    { date: day(5), description: 'NETFLIX.COM SUBSCRIPTION', amount: 15.49, type: 'expense', category: 'subscriptions', isRecurring: true },
    { date: day(6), description: 'SPOTIFY PREMIUM FAMILY', amount: 16.99, type: 'expense', category: 'subscriptions', isRecurring: true },
    { date: day(7), description: 'CITY METRO TRANSIT PASS', amount: 88.0, type: 'expense', category: 'transport', isRecurring: true },
    { date: day(8), description: 'STARBUCKS COFFEE #441', amount: 14.8, type: 'expense', category: 'entertainment', isRecurring: false },
    { date: day(9), description: 'PACIFIC ELECTRIC UTILITY', amount: 96.4, type: 'expense', category: 'utilities', isRecurring: true },
    { date: day(10), description: 'TRADER JOES GROCERY', amount: 124.35, type: 'expense', category: 'groceries', isRecurring: false },
    { date: day(11), description: 'PLANET FITNESS MEMBERSHIP', amount: 24.99, type: 'expense', category: 'subscriptions', isRecurring: true },
    { date: day(12), description: 'AMAZON MARKETPLACE ORDER', amount: 186.5, type: 'expense', category: 'shopping', isRecurring: false },
    { date: day(13), description: 'CVS PHARMACY HEALTH', amount: 42.2, type: 'expense', category: 'healthcare', isRecurring: false },
    { date: day(14), description: 'DOORDASH THAI KITCHEN', amount: 49.75, type: 'expense', category: 'entertainment', isRecurring: false },
    { date: day(15), description: 'UPWORK FREELANCE PAYOUT', amount: 420.0, type: 'income', category: 'freelance', isRecurring: false },
    { date: day(16), description: 'UBER RIDE DOWNTOWN', amount: 34.2, type: 'expense', category: 'transport', isRecurring: false },
    { date: day(17), description: 'ICLOUD+ 2TB STORAGE', amount: 9.99, type: 'expense', category: 'subscriptions', isRecurring: true },
    { date: day(18), description: 'ZARA APPAREL STORE', amount: 132.0, type: 'expense', category: 'shopping', isRecurring: false },
  ];

  const items = rawRows.map((r) => ({
    id: `tx_${crypto.randomBytes(5).toString('hex')}`,
    ...r,
    confidence: 0.96,
  }));

  return {
    filename: `Sample_Bank_Statement_${ym}.pdf`,
    fileType: 'application/pdf',
    fileSize: 84210,
    transactions: items,
    summary: summarizeExtractedTransactions(items),
  };
}
