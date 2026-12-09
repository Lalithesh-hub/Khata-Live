import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { addDaysIsoDate } from '../shared/expiry.ts';
import { getTodayDateString } from '../shared/money.ts';
import type {
  PaymentConnectionStatus,
  PaymentIntegrationDTO,
  PaymentProvider,
  PaymentTransactionDTO,
  PaymentTransactionMethod,
  PaymentTransactionSource,
  PaymentTransactionStatus,
  VoiceConnectionStatus,
  VoiceIntegrationDTO,
  VoiceProvider,
} from '../shared/types.ts';
import { decryptSecret, maskSecretHint } from './crypto.ts';

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getVoiceIntegrationStatus(
  db: DatabaseSync,
  shopId: string,
): VoiceIntegrationDTO {
  const row = db
    .prepare('SELECT * FROM voice_integrations WHERE shop_id = ?')
    .get(shopId) as Record<string, unknown> | undefined;

  const envKey = process.env.VOICE_AGENT_API_KEY || process.env.GEMINI_API_KEY || '';
  const envFallbackActive = Boolean(envKey);

  if (!row) {
    return {
      provider: 'gemini',
      agentId: '',
      apiEndpoint: '',
      hasApiKey: false,
      keyHint: null,
      envFallbackActive,
      connectionStatus: envFallbackActive ? 'connected' : 'disconnected',
      lastTestedAt: null,
      updatedAt: null,
    };
  }

  const hasApiKey = Boolean(row.encrypted_api_key);
  let status = String(row.connection_status || 'disconnected') as VoiceConnectionStatus;
  if (!hasApiKey && envFallbackActive && status === 'disconnected') {
    status = 'connected';
  }

  return {
    provider: (String(row.provider || 'gemini') as VoiceProvider),
    agentId: String(row.agent_id || ''),
    apiEndpoint: String(row.api_endpoint || ''),
    hasApiKey,
    keyHint: row.key_hint ? String(row.key_hint) : null,
    envFallbackActive,
    connectionStatus: status,
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export function resolveVoiceCredentials(db: DatabaseSync, shopId: string): {
  provider: VoiceProvider;
  apiKey: string | null;
  agentId: string;
  apiEndpoint: string;
} {
  const row = db
    .prepare('SELECT * FROM voice_integrations WHERE shop_id = ?')
    .get(shopId) as Record<string, unknown> | undefined;

  const envKey = (process.env.VOICE_AGENT_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  const decrypted = row?.encrypted_api_key
    ? decryptSecret(String(row.encrypted_api_key))
    : null;

  return {
    provider: (row?.provider ? String(row.provider) : 'gemini') as VoiceProvider,
    apiKey: decrypted || envKey || null,
    agentId: row?.agent_id ? String(row.agent_id) : '',
    apiEndpoint: row?.api_endpoint ? String(row.api_endpoint) : '',
  };
}

export async function testVoiceConnection(params: {
  provider: VoiceProvider;
  apiKey: string;
  apiEndpoint?: string;
}): Promise<{ ok: boolean; status: VoiceConnectionStatus; detail?: string }> {
  const key = params.apiKey.trim();
  if (!key) {
    return { ok: false, status: 'disconnected', detail: 'No API key configured.' };
  }

  try {
    if (params.provider === 'gemini') {
      const ai = new GoogleGenAI({ apiKey: key });
      const res = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: 'Reply with OK',
      });
      if (res.text) {
        return { ok: true, status: 'connected' };
      }
      return { ok: false, status: 'invalid_key', detail: 'Empty response from Gemini.' };
    }

    const endpoint =
      params.apiEndpoint?.trim() || 'https://api.openai.com/v1/chat/completions';
    if (!isSafeExternalUrl(endpoint)) {
      return { ok: false, status: 'invalid_key', detail: 'Invalid or unsafe API endpoint.' };
    }
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'OK' }],
        max_tokens: 5,
      }),
    });
    if (resp.ok) {
      return { ok: true, status: 'connected' };
    }
    return {
      ok: false,
      status: resp.status === 401 || resp.status === 403 ? 'invalid_key' : 'disconnected',
      detail: `Provider returned HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'invalid_key',
      detail: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export function getPaymentIntegrationStatus(
  db: DatabaseSync,
  shopId: string,
): PaymentIntegrationDTO {
  const row = db
    .prepare('SELECT * FROM payment_integrations WHERE shop_id = ?')
    .get(shopId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      provider: 'csv_import',
      merchantId: '',
      apiEndpoint: '',
      hasApiKey: false,
      hasApiSecret: false,
      hasWebhookSecret: false,
      keyHint: null,
      autoSyncEnabled: false,
      syncIntervalMinutes: 15,
      connectionStatus: 'disconnected',
      lastSyncAt: null,
      lastSyncError: null,
      updatedAt: null,
    };
  }

  return {
    provider: String(row.provider || 'csv_import') as PaymentProvider,
    merchantId: String(row.merchant_id || ''),
    apiEndpoint: String(row.api_endpoint || ''),
    hasApiKey: Boolean(row.encrypted_api_key),
    hasApiSecret: Boolean(row.encrypted_api_secret),
    hasWebhookSecret: Boolean(row.encrypted_webhook_secret),
    keyHint: row.key_hint ? String(row.key_hint) : null,
    autoSyncEnabled: Number(row.auto_sync_enabled) === 1,
    syncIntervalMinutes: Number(row.sync_interval_minutes || 15),
    connectionStatus: String(row.connection_status || 'disconnected') as PaymentConnectionStatus,
    lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : null,
    lastSyncError: row.last_sync_error ? String(row.last_sync_error) : null,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export interface NormalizedTxnInput {
  externalTxnId: string | null;
  referenceNumber: string | null;
  source: PaymentTransactionSource;
  paymentMethod: PaymentTransactionMethod;
  upiApp: string | null;
  amountPaise: number;
  status: PaymentTransactionStatus;
  txnTimestamp: string;
  date: string;
  customerName: string | null;
  note: string | null;
  rawPayloadJson?: string | null;
}

export function normalizeStatus(raw: string): PaymentTransactionStatus {
  const s = raw.trim().toLowerCase();
  if (['success', 'succeeded', 'captured', 'settled', 'completed', 'paid', 'credit'].includes(s)) {
    return 'success';
  }
  if (['refunded', 'refund', 'reversed'].includes(s)) return 'refunded';
  if (['cancelled', 'canceled', 'void'].includes(s)) return 'cancelled';
  if (['pending', 'created', 'authorized', 'initiated', 'processing'].includes(s)) {
    return 'pending';
  }
  return 'failed';
}

export function normalizePaymentMethod(raw: string): PaymentTransactionMethod {
  const s = raw.trim().toLowerCase();
  if (s === 'cash') return 'cash';
  if (
    s.includes('upi') ||
    s.includes('gpay') ||
    s.includes('google pay') ||
    s.includes('phonepe') ||
    s.includes('paytm') ||
    s.includes('bhim')
  ) {
    return 'upi';
  }
  return 'other_digital';
}

export function detectUpiApp(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (s.includes('gpay') || s.includes('google')) return 'gpay';
  if (s.includes('phonepe')) return 'phonepe';
  if (s.includes('paytm')) return 'paytm';
  if (s.includes('bhim')) return 'bhim';
  if (s.includes('upi')) return 'upi';
  return null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseIsoDateAndTimestamp(raw: string): { date: string; timestamp: string } {
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) {
    const parsed = Date.parse(trimmed);
    return {
      date: isoMatch[1],
      timestamp: Number.isFinite(parsed) ? new Date(parsed).toISOString() : `${isoMatch[1]}T12:00:00.000Z`,
    };
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(.*))?$/.exec(trimmed);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    const date = `${yyyy}-${mm}-${dd}`;
    const parsed = Date.parse(`${date}T${(dmyMatch[4] || '12:00:00').trim()}`);
    return {
      date,
      timestamp: Number.isFinite(parsed) ? new Date(parsed).toISOString() : `${date}T12:00:00.000Z`,
    };
  }
  const today = getTodayDateString();
  return { date: today, timestamp: new Date().toISOString() };
}

export function parseCsvTransactions(
  csvText: string,
  source: PaymentTransactionSource,
): NormalizedTxnInput[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const idxId = findCol(['transaction id', 'txn id', 'txn_id', 'payment id', 'id']);
  const idxRef = findCol(['utr', 'reference', 'rrn', 'ref']);
  const idxAmount = findCol(['amount', 'amt', 'value', 'total']);
  const idxStatus = findCol(['status', 'state']);
  const idxMethod = findCol(['method', 'mode', 'payment type', 'type']);
  const idxApp = findCol(['upi app', 'app', 'channel', 'provider']);
  const idxDate = findCol(['date', 'timestamp', 'time', 'created']);
  const idxCust = findCol(['customer', 'payer', 'name']);
  const idxNote = findCol(['note', 'description', 'remarks']);

  const out: NormalizedTxnInput[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 2) continue;

    const rawAmount = (idxAmount >= 0 ? cols[idxAmount] : cols[1] || '')
      .replace(/[₹,\s]/g, '');
    const numericAmount = Number.parseFloat(rawAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) continue;
    const amountPaise = Math.round(numericAmount * 100);

    const extId = idxId >= 0 ? cols[idxId] || null : null;
    const refNo = idxRef >= 0 ? cols[idxRef] || null : null;
    const statusRaw = idxStatus >= 0 ? cols[idxStatus] || 'success' : 'success';
    const methodRaw = idxMethod >= 0 ? cols[idxMethod] || 'upi' : 'upi';
    const appRaw = idxApp >= 0 ? cols[idxApp] || methodRaw : methodRaw;
    const dateRaw = idxDate >= 0 ? cols[idxDate] || '' : '';
    const { date, timestamp } = parseIsoDateAndTimestamp(dateRaw);

    const syntheticId =
      extId ||
      refNo ||
      `csv_${date}_${amountPaise}_${i}_${crypto
        .createHash('sha1')
        .update(lines[i])
        .digest('hex')
        .slice(0, 8)}`;

    const paymentMethod = normalizePaymentMethod(methodRaw);
    out.push({
      externalTxnId: syntheticId,
      referenceNumber: refNo,
      source,
      paymentMethod,
      upiApp:
        paymentMethod === 'upi'
          ? detectUpiApp(appRaw) || (source === 'google_pay_business' ? 'gpay' : null)
          : null,
      amountPaise,
      status: normalizeStatus(statusRaw),
      txnTimestamp: timestamp,
      date,
      customerName: idxCust >= 0 && cols[idxCust] ? cols[idxCust] : null,
      note: idxNote >= 0 && cols[idxNote] ? cols[idxNote] : null,
      rawPayloadJson: JSON.stringify(cols),
    });
  }
  return out;
}

export function ingestNormalizedTransactions(params: {
  db: DatabaseSync;
  shopId: string;
  actorId: string;
  txns: NormalizedTxnInput[];
}): { inserted: number; duplicatesSkipped: number; successfulUpiCount: number } {
  const { db, shopId, actorId, txns } = params;
  let inserted = 0;
  let duplicatesSkipped = 0;
  let successfulUpiCount = 0;
  const now = new Date().toISOString();

  // One query each for the whole batch instead of up to three per transaction.
  const existing = (sql: string, values: unknown[]) =>
    new Set(
      (db.prepare(sql).all(shopId, JSON.stringify(values.filter(Boolean))) as { v: string }[]).map((r) => r.v),
    );
  const seenExt = existing(
    'SELECT external_txn_id AS v FROM payment_transactions WHERE shop_id = ? AND external_txn_id IN (SELECT value FROM json_each(?))',
    txns.map((t) => t.externalTxnId),
  );
  const seenRef = existing(
    'SELECT reference_number AS v FROM payment_transactions WHERE shop_id = ? AND reference_number IN (SELECT value FROM json_each(?))',
    txns.map((t) => t.referenceNumber),
  );
  const lockedDates = existing(
    'SELECT date AS v FROM day_closes WHERE shop_id = ? AND date IN (SELECT value FROM json_each(?))',
    txns.map((t) => t.date),
  );
  const insertEntry = db.prepare(
    `INSERT INTO entries (
       id, shop_id, type, customer_id, item_id, item_name_snapshot, qty,
       amount_paise, note, payment_mode, expense_category, parent_entry_id,
       status, created_by, approved_by, reversed_by, date, created_at, updated_at
     ) VALUES (?, ?, 'upi_sale', NULL, NULL, NULL, NULL, ?, ?, NULL, NULL, NULL, 'done', ?, NULL, NULL, ?, ?, ?)`,
  );
  const insertTxn = db.prepare(
    `INSERT INTO payment_transactions (
       id, shop_id, external_txn_id, reference_number, source, payment_method, upi_app,
       amount_paise, status, txn_timestamp, date, linked_entry_id, customer_name, note,
       raw_payload_json, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const txn of txns) {
    if (txn.externalTxnId && seenExt.has(txn.externalTxnId)) {
      duplicatesSkipped++;
      continue;
    }
    if (txn.referenceNumber && seenRef.has(txn.referenceNumber)) {
      duplicatesSkipped++;
      continue;
    }

    if (txn.externalTxnId) seenExt.add(txn.externalTxnId);
    if (txn.referenceNumber) seenRef.add(txn.referenceNumber);

    let linkedEntryId: string | null = null;
    if (txn.status === 'success' && txn.paymentMethod === 'upi') {
      const locked = lockedDates.has(txn.date);
      if (!locked) {
        linkedEntryId = crypto.randomUUID();
        const label = txn.upiApp ? txn.upiApp.toUpperCase() : 'UPI';
        const refLabel = txn.referenceNumber ? ` (${txn.referenceNumber})` : '';
        const noteText = `[Auto-Sync ${label}]${refLabel}${txn.note ? ` ${txn.note}` : ''}`.slice(
          0,
          240,
        );
        insertEntry.run(
          linkedEntryId,
          shopId,
          txn.amountPaise,
          noteText,
          actorId,
          txn.date,
          txn.txnTimestamp,
          now,
        );
        successfulUpiCount++;
      }
    }

    insertTxn.run(
      crypto.randomUUID(),
      shopId,
      txn.externalTxnId,
      txn.referenceNumber,
      txn.source,
      txn.paymentMethod,
      txn.upiApp,
      txn.amountPaise,
      txn.status,
      txn.txnTimestamp,
      txn.date,
      linkedEntryId,
      txn.customerName,
      txn.note,
      txn.rawPayloadJson ?? null,
      now,
    );
    inserted++;
  }

  return { inserted, duplicatesSkipped, successfulUpiCount };
}

export function mapPaymentTransaction(row: Record<string, unknown>): PaymentTransactionDTO {
  const source = String(row.source) as PaymentTransactionSource;
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    externalTxnId: row.external_txn_id ? String(row.external_txn_id) : null,
    referenceNumber: row.reference_number ? String(row.reference_number) : null,
    source,
    paymentMethod: String(row.payment_method) as PaymentTransactionMethod,
    upiApp: row.upi_app ? String(row.upi_app) : null,
    amountPaise: Number(row.amount_paise),
    status: String(row.status) as PaymentTransactionStatus,
    txnTimestamp: String(row.txn_timestamp),
    date: String(row.date),
    linkedEntryId: row.linked_entry_id ? String(row.linked_entry_id) : null,
    customerName: row.customer_name ? String(row.customer_name) : null,
    note: row.note ? String(row.note) : null,
    isAutoSynced: source !== 'manual',
  };
}

export function computeExtendedMetrics(
  db: DatabaseSync,
  shopId: string,
  date: string,
) {
  const otherDigitalRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) AS amt, COUNT(*) AS cnt
       FROM payment_transactions
       WHERE shop_id = ? AND date = ? AND payment_method = 'other_digital' AND status = 'success' AND linked_entry_id IS NULL`,
    )
    .get(shopId, date) as { amt: number; cnt: number };

  const gpayRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) AS amt
       FROM payment_transactions
       WHERE shop_id = ? AND date = ? AND payment_method = 'upi' AND upi_app = 'gpay' AND status = 'success'`,
    )
    .get(shopId, date) as { amt: number };

  const refundedTxnRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) AS amt
       FROM payment_transactions
       WHERE shop_id = ? AND date = ? AND status = 'refunded' AND linked_entry_id IS NULL`,
    )
    .get(shopId, date) as { amt: number };

  const entryCounts = db
    .prepare(
      `SELECT
         COUNT(*) AS total_cnt,
         COALESCE(SUM(CASE WHEN type = 'upi_sale' THEN 1 ELSE 0 END), 0) AS upi_cnt
       FROM entries
       WHERE shop_id = ? AND date = ? AND type IN ('cash_sale', 'upi_sale', 'credit_sale') AND status IN ('done', 'approved')`,
    )
    .get(shopId, date) as { total_cnt: number; upi_cnt: number };

  const weekStart = addDaysIsoDate(date, -6);
  const monthStart = `${date.slice(0, 7)}-01`;
  const yesterday = addDaysIsoDate(date, -1);

  const rangeGross = (from: string, to: string): number => {
    const eSum = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS amt
         FROM entries
         WHERE shop_id = ? AND date >= ? AND date <= ? AND type IN ('cash_sale', 'upi_sale') AND status IN ('done', 'approved')`,
      )
      .get(shopId, from, to) as { amt: number };
    const pSum = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS amt
         FROM payment_transactions
         WHERE shop_id = ? AND date >= ? AND date <= ? AND payment_method = 'other_digital' AND status = 'success' AND linked_entry_id IS NULL`,
      )
      .get(shopId, from, to) as { amt: number };
    return Number(eSum.amt || 0) + Number(pSum.amt || 0);
  };

  const custBalRow = db
    .prepare('SELECT COALESCE(SUM(balance_paise), 0) AS bal FROM customers WHERE shop_id = ?')
    .get(shopId) as { bal: number };

  const prevClose = db
    .prepare(
      `SELECT counted_cash_paise FROM day_closes
       WHERE shop_id = ? AND date < ?
       ORDER BY date DESC LIMIT 1`,
    )
    .get(shopId, date) as { counted_cash_paise: number } | undefined;

  return {
    otherDigitalSalesPaise: Number(otherDigitalRow.amt || 0),
    otherDigitalCount: Number(otherDigitalRow.cnt || 0),
    gpaySalesPaise: Number(gpayRow.amt || 0),
    extraRefundsPaise: Number(refundedTxnRow.amt || 0),
    entrySaleCount: Number(entryCounts.total_cnt || 0),
    upiSaleCount: Number(entryCounts.upi_cnt || 0),
    weeklySalesPaise: rangeGross(weekStart, date),
    monthlySalesPaise: rangeGross(monthStart, date),
    yesterdaySalesPaise: rangeGross(yesterday, yesterday),
    totalCustomerBalancePaise: Number(custBalRow.bal || 0),
    previousCountedCashPaise: prevClose ? Number(prevClose.counted_cash_paise) : 0,
  };
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export { maskSecretHint };
