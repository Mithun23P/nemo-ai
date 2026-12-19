import crypto from 'node:crypto';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { config } from './config.js';
import { categorizeDescription, getCategoryMeta, isRecurringHint } from './categories.js';

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

const VALID_EXPENSE_CATS = new Set([
  'housing', 'groceries', 'transport', 'utilities', 'subscriptions',
  'shopping', 'entertainment', 'healthcare', 'debt', 'other',
]);
const VALID_INCOME_CATS = new Set([
  'salary', 'freelance', 'business', 'investments', 'rental', 'scholarship', 'other',
]);

// Matches almost every real-world bank statement date at the start of a line
const DATE_START_RE = /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[\s-]+[A-Za-z]{3,9}[\s,-]+\d{2,4}|[A-Za-z]{3,9}[\s.]+\d{1,2}(?:[,\s]+\d{2,4})?|\d{1,2}[-/]\d{1,2})\b/i;

// Matches currency amounts anywhere in text (supports Indian 1,25,000.00, US 1,250.00, Dr/Cr, +/-, parentheses, Rs./INR/₹/$)
const AMOUNT_TOKEN_RE = /(?:^|[\s|;:,])([+-]?\s*(?:INR|USD|EUR|GBP|Rs\.?|₹|\$|€|£)?\s*\(?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})\)?(?:\s*(?:CR|DR))?|[+-]?\s*(?:INR|USD|EUR|GBP|Rs\.?|₹|\$|€|£)\s*\d+(?:\.\d{1,2})?|\d+\.\d{2}(?:\s*(?:CR|DR))?)(?=$|[\s|;:,])/gi;

const SKIP_LINE_RE = /(opening\s+balance|closing\s+balance|beginning\s+balance|ending\s+balance|available\s+balance|total\s+balance|statement\s+(?:period|summary|of\s+account)|account\s+(?:summary|number|holder|statement|type)|branch\s+code|ifsc\s+code|micr\s+code|customer\s+id|generated\s+on|page\s+\d+\s*(?:of\s*\d+)?|total\s+(?:debits?|credits?|withdrawals?|deposits?)|brought\s+forward|carried\s+forward|b\/f\b|c\/f\b|important\s+notice|disclaimer|computer\s+generated)/i;

function normalizeDate(raw) {
  const s = String(raw || '').trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  const now = new Date();
  const defaultYear = now.getFullYear();

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  // DD-MM-YYYY or MM/DD/YYYY or DD.MM.YY
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    // If first > 12 it's definitely DD/MM; if second > 12 it's definitely MM/DD; default DD/MM for dot/dash formats
    let day = a;
    let month = b;
    if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (a <= 12 && b <= 12 && s.includes('/') && !s.includes('-')) {
      // Ambiguous slash date — keep as month/day only if month valid
      day = a;
      month = b;
    }
    return `${y}-${String(Math.min(12, Math.max(1, month))).padStart(2, '0')}-${String(Math.min(31, Math.max(1, day))).padStart(2, '0')}`;
  }

  // DD MMM YYYY / DD-MMM-YY
  m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})(?:[\s-]+(\d{2,4}))?$/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) {
    const mm = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const dd = m[1].padStart(2, '0');
    const yy = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : defaultYear;
    return `${yy}-${mm}-${dd}`;
  }

  // MMM DD YYYY
  m = s.match(/^([A-Za-z]{3,9})[\s.]+(\d{1,2})(?:[\s]+(\d{2,4}))?$/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) {
    const mm = MONTHS[m[1].slice(0, 3).toLowerCase()];
    const dd = m[2].padStart(2, '0');
    const yy = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : defaultYear;
    return `${yy}-${mm}-${dd}`;
  }

  // DD/MM (no year)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const day = a > 12 ? a : b > 12 ? b : a;
    const month = a > 12 ? b : b > 12 ? a : b;
    return `${defaultYear}-${String(Math.min(12, Math.max(1, month))).padStart(2, '0')}-${String(Math.min(31, Math.max(1, day))).padStart(2, '0')}`;
  }

  return `${defaultYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function parseAmountToken(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const isParenNeg = s.startsWith('(') && s.endsWith(')');
  const isCR = /\bCR\b/i.test(s);
  const isDR = /\bDR\b/i.test(s);
  const isPlus = s.startsWith('+');
  const isMinus = s.startsWith('-') || isParenNeg;
  const cleaned = s.replace(/[^0-9.]/g, '');
  if (!cleaned || (cleaned.match(/\./g) || []).length > 1) return null;
  const value = parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > 100000000) return null;
  // Ignore bare 4-digit years like "2026" unless it has decimals or currency symbol
  const hasDecimal = /\.\d{1,2}/.test(s);
  const hasCurrency = /(INR|USD|EUR|GBP|Rs\.?|₹|\$|€|£|CR|DR|\+|-)/i.test(s);
  if (!hasDecimal && !hasCurrency && value >= 1990 && value <= 2035) return null;
  return {
    raw: s,
    amount: Math.round(value * 100) / 100,
    isCredit: isPlus || isCR,
    isDebit: isMinus || isDR,
    hasDecimal,
    hasCurrency,
  };
}

function inferType(description, parsedAmt, balanceDelta = null) {
  const lower = String(description || '').toLowerCase();
  if (parsedAmt?.isCredit && !parsedAmt?.isDebit) return 'income';
  if (parsedAmt?.isDebit && !parsedAmt?.isCredit) return 'expense';

  // If running balance is available, balance increase = income, decrease = expense
  if (balanceDelta !== null && Math.abs(balanceDelta) > 0.01) {
    return balanceDelta > 0 ? 'income' : 'expense';
  }

  if (/(payroll|direct\s*dep|salary|paycheck|wage|employer|refund|cashback|reversal|dividend|interest\s*(?:earned|paid|credit)|bonus|client\s*payment|stripe\s*payout|upwork|received\s*from|cr\s*\/|neft\s*cr|imps\s*cr|by\s*transfer|deposit)/i.test(lower)) {
    return 'income';
  }
  return 'expense';
}

function sanitizeDescription(desc = '') {
  return String(desc)
    .replace(/\s+/g, ' ')
    .replace(/^[-–—|:•,\s]+/, '')
    .replace(/[-–—|:•,\s]+$/, '')
    .trim()
    .slice(0, 90);
}

function normalizeTransaction(item) {
  const amount = Math.round(Math.abs(Number(item.amount) || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const description = sanitizeDescription(item.description || '');
  if (description.length < 2) return null;

  const type = item.type === 'income' || item.type === 'credit' ? 'income' : 'expense';
  let category = String(item.category || '').toLowerCase().trim();
  if (type === 'income' && !VALID_INCOME_CATS.has(category)) {
    category = categorizeDescription(description, 'income');
  } else if (type === 'expense' && !VALID_EXPENSE_CATS.has(category)) {
    category = categorizeDescription(description, 'expense');
  }

  return {
    id: `tx_${crypto.randomBytes(5).toString('hex')}`,
    date: normalizeDate(item.date),
    description,
    amount,
    type,
    category,
    isRecurring: item.isRecurring !== undefined
      ? Boolean(item.isRecurring)
      : (type === 'expense' && isRecurringHint(description, category)),
    confidence: Number(item.confidence) || 0.9,
  };
}

// ─── Universal Gemini Multimodal Statement Extractor (ALL PDFs + Scanned PDFs + Images!) ───
async function callGeminiStatementExtractor(model, parts) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      console.warn(`[Statement AI] Gemini (${model}) returned ${res.status}:`, errBody?.error?.message || res.statusText);
      return { ok: false, status: res.status };
    }
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return { ok: false, status: 502 };
    const parsed = JSON.parse(rawText);
    const arr = Array.isArray(parsed) ? parsed : (parsed.transactions || parsed.items || []);
    if (!Array.isArray(arr)) return { ok: false, status: 502 };
    const normalized = arr.map(normalizeTransaction).filter(Boolean);
    return { ok: true, transactions: normalized };
  } catch (err) {
    console.warn(`[Statement AI] Gemini (${model}) failed:`, err?.name === 'AbortError' ? 'timeout' : err?.message);
    return { ok: false, status: 500 };
  } finally {
    clearTimeout(timer);
  }
}

async function extractWithGemini({ buffer, mimeType, extractedText, isImage, isPdf }) {
  if (!config.geminiApiKey) return null;

  const prompt = `You are a precise bank statement parser and OCR engine.
Extract EVERY real financial transaction from the attached bank statement (works for ANY bank worldwide, multi-column tables, multi-line rows, Indian/US/EU formats, scanned PDFs, and photos/screenshots).

Rules:
- IGNORE headers, footers, account numbers, IFSC/branch info, opening balance, closing balance, summary totals, and running balance columns.
- NEVER put a running balance as the transaction amount — use only the actual debit/withdrawal or credit/deposit amount.
- Convert dates to YYYY-MM-DD format.
- Use a short, clean merchant/payee description (preserve meaningful names like Swiggy, Rent, Payroll, Netflix, Amazon, UPI merchant).
- type must be "expense" (debit/withdrawal/payment/purchase/fee/EMI) or "income" (credit/deposit/salary/payroll/refund/cashback/interest).
- category for expense must be one of: housing, groceries, transport, utilities, subscriptions, shopping, entertainment, healthcare, debt, other.
- category for income must be one of: salary, freelance, business, investments, rental, scholarship, other.
- Set isRecurring true for rent, utilities, subscriptions, EMIs, insurance, memberships, or regular salary.
- Amount must be a positive number (no currency symbols or commas).

Return STRICTLY JSON in this shape:
{
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": "Merchant or payee",
      "amount": 123.45,
      "type": "expense",
      "category": "groceries",
      "isRecurring": false
    }
  ]
}`;

  const parts = [{ text: prompt }];
  if ((isPdf || isImage) && buffer && buffer.length > 0 && buffer.length <= 14 * 1024 * 1024) {
    parts.push({
      inline_data: {
        mime_type: mimeType,
        data: buffer.toString('base64'),
      },
    });
  } else if (extractedText && extractedText.trim().length > 0) {
    parts.push({ text: `Bank statement text:\n${extractedText.slice(0, 45000)}` });
  } else {
    return null;
  }

  let res = await callGeminiStatementExtractor(config.geminiModel, parts);
  if (!res.ok && res.status === 404 && config.geminiModel !== 'gemini-2.0-flash') {
    res = await callGeminiStatementExtractor('gemini-2.0-flash', parts);
  }
  if (res.ok && res.transactions.length > 0) {
    console.log(`[Statement AI] Gemini extracted ${res.transactions.length} transactions!`);
    return res.transactions;
  }
  return null;
}

// ─── Universal CSV / TSV / Semicolon Parser ─────────────────────────────
function parseDelimitedLines(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];

  // Detect delimiter from first 5 lines
  const sample = lines.slice(0, 5).join('\n');
  const delim = (sample.match(/\t/g) || []).length > (sample.match(/,/g) || []).length
    ? '\t'
    : (sample.match(/;/g) || []).length > (sample.match(/,/g) || []).length
      ? ';'
      : ',';

  const splitRow = (row) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delim && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCols = splitRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some((c) => /(date|desc|narration|particular|merchant|memo|amount|debit|credit|withdrawal|deposit)/.test(c));
  const startIdx = hasHeader ? 1 : 0;

  let dateIdx = firstCols.findIndex((c) => c.includes('date'));
  let descIdx = firstCols.findIndex((c) => /(desc|narration|particular|merchant|memo|remark|detail|payee|name)/.test(c));
  let amtIdx = firstCols.findIndex((c) => c === 'amount' || (c.includes('amount') && !c.includes('balance')));
  let debitIdx = firstCols.findIndex((c) => /(debit|withdrawal|paid\s*out|dr\b|outflow)/.test(c));
  let creditIdx = firstCols.findIndex((c) => /(credit|deposit|paid\s*in|cr\b|inflow)/.test(c));
  let typeIdx = firstCols.findIndex((c) => /(^type$|dr\/cr|cr\/dr|d\/c)/.test(c));

  if (!hasHeader) {
    dateIdx = 0;
    descIdx = 1;
    amtIdx = 2;
  }

  const items = [];
  for (let i = startIdx; i < lines.length; i++) {
    const row = splitRow(lines[i]);
    if (row.length < 2) continue;

    // Locate date column dynamically if header was absent
    let rawDate = dateIdx >= 0 ? row[dateIdx] : '';
    if (!DATE_START_RE.test(String(rawDate || '').trim())) {
      const foundDateIdx = row.findIndex((cell) => DATE_START_RE.test(String(cell || '').trim()));
      if (foundDateIdx === -1) continue;
      rawDate = row[foundDateIdx];
    }

    const desc = sanitizeDescription(descIdx >= 0 && row[descIdx] ? row[descIdx] : row.find((c, idx) => idx !== dateIdx && c.length > 2) || 'Transaction');
    if (!desc || SKIP_LINE_RE.test(desc)) continue;

    let parsedAmt = null;
    let forcedType = null;

    if (debitIdx >= 0 && row[debitIdx]) {
      const d = parseAmountToken(row[debitIdx]);
      if (d) { parsedAmt = d; forcedType = 'expense'; }
    }
    if (!parsedAmt && creditIdx >= 0 && row[creditIdx]) {
      const c = parseAmountToken(row[creditIdx]);
      if (c) { parsedAmt = c; forcedType = 'income'; }
    }
    if (!parsedAmt && amtIdx >= 0 && row[amtIdx]) {
      parsedAmt = parseAmountToken(row[amtIdx]);
    }
    if (!parsedAmt) continue;

    if (!forcedType && typeIdx >= 0 && row[typeIdx]) {
      const tv = String(row[typeIdx]).toLowerCase();
      if (/(cr|credit|deposit|in)/.test(tv)) forcedType = 'income';
      else if (/(dr|debit|withdraw|out)/.test(tv)) forcedType = 'expense';
    }

    const type = forcedType || inferType(desc, parsedAmt);
    const item = normalizeTransaction({ date: rawDate, description: desc, amount: parsedAmt.amount, type });
    if (item) items.push(item);
  }
  return items;
}

// ─── Universal Multi-Line Freeform Bank Statement Parser ────────────────
function extractAmountsFromText(str) {
  const results = [];
  AMOUNT_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = AMOUNT_TOKEN_RE.exec(str)) !== null) {
    const token = m[1].trim();
    // Skip reference IDs with 8+ digits and no decimal (e.g. UPI Ref 412345678901)
    const digitsOnly = token.replace(/[^0-9]/g, '');
    if (digitsOnly.length >= 9 && !token.includes('.')) continue;
    const parsed = parseAmountToken(token);
    if (parsed) {
      results.push({ ...parsed, index: m.index });
    }
  }
  return results;
}

function parseUniversalFreeformText(text) {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Step 1: Group multi-line rows starting with a date
  const blocks = [];
  let current = null;
  for (const line of rawLines) {
    if (SKIP_LINE_RE.test(line)) {
      if (current) { blocks.push(current); current = null; }
      continue;
    }
    const dm = line.match(DATE_START_RE);
    if (dm) {
      if (current) blocks.push(current);
      current = {
        rawDate: dm[1],
        text: line.slice(dm[0].length).trim(),
      };
    } else if (current) {
      // Append continuation lines (up to reasonable cap)
      if (current.text.length < 320) {
        current.text = `${current.text} ${line}`.trim();
      }
    }
  }
  if (current) blocks.push(current);

  // Step 2: Parse each block, handling 1, 2, or 3+ amounts (e.g., Debit + Balance or Debit + Credit + Balance)
  const items = [];
  let prevBalance = null;

  for (const block of blocks) {
    // Remove optional second value-date right at start of description (common in Indian bank PDFs)
    const body = block.text.replace(DATE_START_RE, '').trim();
    const amounts = extractAmountsFromText(body);
    if (amounts.length === 0) continue;

    // Prioritize amounts that look like real currency values (have decimals or currency symbol)
    const strongAmounts = amounts.filter((a) => a.hasDecimal || a.hasCurrency);
    const pool = strongAmounts.length > 0 ? strongAmounts : amounts;

    let txAmt = pool[0];
    let balanceDelta = null;

    if (pool.length >= 2) {
      // Common bank layout: [..., transactionAmount, runningBalance]
      const possibleBal = pool[pool.length - 1];
      txAmt = pool[pool.length - 2];
      if (prevBalance !== null) {
        balanceDelta = possibleBal.amount - prevBalance;
      }
      prevBalance = possibleBal.amount;
    } else if (pool.length === 1) {
      txAmt = pool[0];
    }

    // Build clean description by stripping trailing numeric columns and ref numbers
    let desc = body;
    const firstAmtIdx = txAmt.index;
    if (firstAmtIdx > 2) {
      desc = body.slice(0, firstAmtIdx);
    } else {
      desc = body.replace(AMOUNT_TOKEN_RE, ' ');
    }
    desc = sanitizeDescription(desc);
    if (desc.length < 2) desc = 'Bank transaction';

    const type = inferType(body, txAmt, balanceDelta);
    const normalized = normalizeTransaction({
      date: block.rawDate,
      description: desc,
      amount: txAmt.amount,
      type,
    });
    if (normalized) items.push(normalized);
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

function detectImageMime(buffer, lowerName, lowerMime) {
  if (lowerMime.startsWith('image/')) return lowerMime;
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg';
  return null;
}

export async function parseStatementBuffer(buffer, filename = 'statement.pdf', mimetype = '') {
  const lowerName = String(filename || '').toLowerCase();
  const lowerMime = String(mimetype || '').toLowerCase();

  if (!buffer || buffer.length === 0) {
    return {
      ok: false,
      error: 'The selected file is empty. Please choose a valid PDF, CSV, or image statement.',
    };
  }

  // Detect PDF, Image, CSV, or TXT by extension, MIME type, OR magic bytes
  const hasPdfHeader = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const imageMime = detectImageMime(buffer, lowerName, lowerMime);
  const isImage = Boolean(imageMime);
  const isPdf = !isImage && (lowerName.endsWith('.pdf') || lowerMime.includes('pdf') || hasPdfHeader);
  const isCsv =
    !isPdf && !isImage && (
      lowerName.endsWith('.csv') ||
      lowerMime === 'text/csv' ||
      lowerMime === 'text/comma-separated-values' ||
      lowerMime === 'application/csv'
    );
  const isTxt = !isPdf && !isImage && (lowerName.endsWith('.txt') || lowerMime.startsWith('text/plain'));

  if (!isPdf && !isImage && !isCsv && !isTxt) {
    return {
      ok: false,
      error: `Unsupported file format (${filename || lowerMime || 'unknown'}). Please choose a PDF, CSV, or statement screenshot (PNG/JPG).`,
    };
  }

  // 1) Extract embedded text for PDF / CSV / TXT (keep errors soft if PDF is scanned/image-only!)
  let extractedText = '';
  let pdfPasswordProtected = false;
  if (isPdf) {
    try {
      const result = await pdfParse(buffer);
      extractedText = result?.text || '';
    } catch (err) {
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '');
      console.warn('[Statement Parser] pdf-parse warning:', { filename, errName, errMsg });
      if (errName === 'PasswordException' || /password|encrypt/i.test(errMsg)) {
        pdfPasswordProtected = true;
      }
    }
  } else if (isCsv || isTxt) {
    extractedText = buffer.toString('utf8');
  }

  if (pdfPasswordProtected) {
    return {
      ok: false,
      error: 'This PDF is password-protected. Please unlock it (save without password) or upload a screenshot/CSV instead.',
    };
  }

  // 2) For PDFs & Images, try Gemini Multimodal AI first (handles ANY bank layout, tables, multi-line rows & scanned OCR!)
  if (config.geminiApiKey && (isPdf || isImage)) {
    const aiTx = await extractWithGemini({
      buffer,
      mimeType: isImage ? imageMime : 'application/pdf',
      extractedText,
      isImage,
      isPdf,
    });
    if (aiTx && aiTx.length > 0) {
      return {
        ok: true,
        transactions: aiTx,
        summary: summarizeExtractedTransactions(aiTx),
        parserMode: isImage ? 'gemini-vision-ocr' : 'gemini-pdf-ai',
        previewText: extractedText.slice(0, 400),
      };
    }
  }

  // If it's an image and Gemini wasn't available or couldn't read it
  if (isImage) {
    return {
      ok: false,
      error: config.geminiApiKey
        ? 'Could not detect clear transaction rows in this image. Try a sharper screenshot of your statement or upload the PDF/CSV.'
        : 'Image scanning requires GEMINI_API_KEY configured on the server. Please add the key on Render or upload a CSV/text-based PDF.',
    };
  }

  // 3) For CSV/TXT or text-based PDFs (or fallback if Gemini is rate-limited/unset), use universal local parsers
  let items = [];
  if (isCsv) {
    items = parseDelimitedLines(extractedText);
  }
  if (items.length === 0 && extractedText.length > 0) {
    items = parseUniversalFreeformText(extractedText);
  }
  if (items.length === 0 && extractedText.length > 0 && /[,;\t]/.test(extractedText.slice(0, 300))) {
    items = parseDelimitedLines(extractedText);
  }

  if (items.length > 0) {
    return {
      ok: true,
      transactions: items,
      summary: summarizeExtractedTransactions(items),
      parserMode: isCsv ? 'universal-csv' : 'universal-text',
      previewText: extractedText.slice(0, 400),
    };
  }

  // Final friendly error tailored to exact situation
  if (isPdf && extractedText.replace(/\s+/g, '').length < 15) {
    return {
      ok: false,
      error: config.geminiApiKey
        ? 'This PDF appears to be a blurry scanned document with no readable transactions. Try a clearer PDF or screenshot from your bank app.'
        : 'This PDF is a scanned/image-only document with no selectable text. Enable GEMINI_API_KEY on the server for OCR scanning, or upload a digital PDF/CSV.',
    };
  }

  return {
    ok: false,
    error: 'Could not extract transactions from this file automatically. Try uploading a clear screenshot (PNG/JPG), digital PDF, or CSV export from your bank.',
    previewText: extractedText.slice(0, 300),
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
