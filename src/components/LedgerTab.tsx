import React, { useMemo, useState } from 'react';
import { Mic, MicOff, Receipt, RotateCcw, Undo2, Check, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR, getTodayDateString, paiseToRupees, rupeesToPaise } from '../shared/money.ts';
import type {
  CustomerDTO,
  EntryDTO,
  EntryType,
  ExpenseCategory,
  ItemDTO,
  PaymentOutMode,
  ShopDTO,
  ShopSettingsDTO,
  UserRole,
  VoiceDraftDTO,
} from '../shared/types.ts';
import ReceiptModal from './ReceiptModal.tsx';
import ReturnModal from './ReturnModal.tsx';

interface LedgerTabProps {
  entries: EntryDTO[];
  items: ItemDTO[];
  customers: CustomerDTO[];
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  role: UserRole;
  isDayLocked: boolean;
  isOnline: boolean;
  onCreateEntry: (payload: {
    type: EntryType;
    customerId: string | null;
    itemId: string | null;
    qty: number | null;
    amountPaise: number;
    note: string | null;
    date: string;
    paymentMode?: PaymentOutMode | null;
    expenseCategory?: ExpenseCategory | null;
  }) => Promise<void>;
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onReverse: (id: string) => Promise<void>;
  onEntryReturned: () => Promise<void>;
}

const ENTRY_TYPES: EntryType[] = [
  'cash_sale',
  'upi_sale',
  'credit_sale',
  'payment_received',
  'expense',
];

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'transport',
  'electricity',
  'packaging',
  'tea_petty_cash',
  'other',
];

export default function LedgerTab({
  entries,
  items,
  customers,
  shop,
  settings,
  role,
  isDayLocked,
  onCreateEntry,
  onApprove,
  onReject,
  onReverse,
  onEntryReturned,
}: LedgerTabProps) {
  const { locale, t, formatError } = useI18n();
  const [type, setType] = useState<EntryType>('cash_sale');
  const [itemId, setItemId] = useState<string>('');
  const [qty, setQty] = useState<string>('1');
  const [customerId, setCustomerId] = useState<string>('');
  const [amountRupees, setAmountRupees] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('transport');
  const [expensePaymentMode, setExpensePaymentMode] = useState<PaymentOutMode>('cash');
  const [filter, setFilter] = useState<'all' | 'pending'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptEntry, setReceiptEntry] = useState<EntryDTO | null>(null);
  const [returnEntry, setReturnEntry] = useState<EntryDTO | null>(null);

  // Voice Entry state
  const [voiceText, setVoiceText] = useState('');
  const [listening, setListening] = useState(false);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraftDTO | null>(null);

  const canManage = role === 'admin' || role === 'manager';

  const selectedItem = useMemo(
    () => items.find((i) => i.id === itemId) || null,
    [items, itemId],
  );

  const handleItemOrQtyChange = (nextItemId: string, nextQty: string) => {
    setItemId(nextItemId);
    setQty(nextQty);
    const it = items.find((i) => i.id === nextItemId);
    const parsedQty = Math.max(1, Number(nextQty) || 1);
    if (it && it.pricePaise !== null) {
      setAmountRupees(String(paiseToRupees(it.pricePaise * parsedQty)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if ((type === 'credit_sale' || type === 'payment_received') && !customerId) {
      setErrorMsg(t.errors.ERR_CUSTOMER_REQUIRED);
      return;
    }

    const amountPaise = rupeesToPaise(amountRupees);
    if (amountPaise <= 0) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }

    const parsedQty =
      type !== 'payment_received' && type !== 'expense' && itemId
        ? Math.max(1, Math.floor(Number(qty) || 1))
        : null;
    if (type !== 'expense' && selectedItem && parsedQty !== null && parsedQty > selectedItem.stock) {
      setErrorMsg(t.errors.ERR_INSUFFICIENT_STOCK);
      return;
    }

    setSubmitting(true);
    try {
      await onCreateEntry({
        type,
        customerId: type === 'expense' ? null : customerId || null,
        itemId: type === 'payment_received' || type === 'expense' ? null : itemId || null,
        qty: parsedQty,
        amountPaise,
        note: note.trim() || null,
        date: getTodayDateString(),
        ...(type === 'expense'
          ? { paymentMode: expensePaymentMode, expenseCategory }
          : {}),
      });
      setItemId('');
      setQty('1');
      setAmountRupees('');
      setNote('');
      setVoiceDraft(null);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(formatError(err.code));
      } else {
        setErrorMsg(t.errors.ERR_INTERNAL);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startSpeechRecognition = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMsg(t.errors.ERR_VOICE_FAILED);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = locale === 'ta' ? 'ta-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    setErrorMsg(null);

    rec.onresult = async (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const spoken = event.results[0]?.[0]?.transcript || '';
      setVoiceText(spoken);
      setListening(false);
      if (spoken.trim()) {
        await parseTranscript(spoken);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setErrorMsg(t.errors.ERR_VOICE_FAILED);
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const parseTranscript = async (transcriptText: string) => {
    if (!transcriptText.trim()) return;
    setParsingVoice(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ draft: VoiceDraftDTO }>('/api/voice/parse', {
        method: 'POST',
        body: JSON.stringify({ transcript: transcriptText.trim(), locale }),
      });
      setVoiceDraft(res.draft);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_VOICE_FAILED);
    } finally {
      setParsingVoice(false);
    }
  };

  const applyVoiceDraft = () => {
    if (!voiceDraft) return;
    setType(voiceDraft.type);
    setItemId(voiceDraft.itemId || '');
    setQty(voiceDraft.qty ? String(voiceDraft.qty) : '1');
    if (voiceDraft.amountPaise) {
      setAmountRupees(String(paiseToRupees(voiceDraft.amountPaise)));
    }
    setCustomerId(voiceDraft.customerId || '');
    setNote(voiceDraft.note || '');
    setVoiceDraft(null);
  };

  const filteredEntries = useMemo(() => {
    if (filter === 'pending') return entries.filter((e) => e.status === 'pending');
    return entries;
  }, [entries, filter]);

  const customerMap = useMemo(() => {
    const m = new Map<string, CustomerDTO>();
    customers.forEach((c) => m.set(c.id, c));
    return m;
  }, [customers]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold tracking-tight">{t.ledger.title}</h1>

      {isDayLocked && (
        <div
          role="status"
          data-testid="day-locked-banner"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        >
          {t.ledger.dayLockedNotice}
        </div>
      )}

      {/* New Entry Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">{t.ledger.newEntry}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startSpeechRecognition}
              disabled={isDayLocked || listening}
              data-testid="voice-mic-btn"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {listening ? <MicOff className="h-4 w-4 text-red-600" /> : <Mic className="h-4 w-4" />}
              <span>{listening ? t.ledger.voiceListening : t.ledger.voiceEntry}</span>
            </button>
          </div>
        </div>

        {/* Voice transcript input + draft confirmation */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
            placeholder={t.ledger.voicePlaceholder}
            disabled={isDayLocked}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="button"
            disabled={isDayLocked || parsingVoice || !voiceText.trim()}
            onClick={() => parseTranscript(voiceText)}
            className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {parsingVoice ? t.common.loading : t.ledger.voiceParseBtn}
          </button>
        </div>

        {voiceDraft && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-300 bg-teal-50 p-3 text-sm dark:border-teal-800 dark:bg-teal-950/50">
            <div>
              <div className="font-semibold text-teal-900 dark:text-teal-200">
                {t.ledger.voiceDraftTitle}
              </div>
              <div className="text-xs text-teal-800 dark:text-teal-300">{voiceDraft.summary}</div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={applyVoiceDraft}
                className="min-h-[40px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {t.ledger.voiceApply}
              </button>
              <button
                type="button"
                onClick={() => setVoiceDraft(null)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            data-testid="entry-error"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {ENTRY_TYPES.map((et) => (
              <button
                key={et}
                type="button"
                data-testid={`entry-type-${et}`}
                onClick={() => {
                  setType(et);
                  setErrorMsg(null);
                }}
                className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  type === et
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {t.ledger.types[et]}
              </button>
            ))}
          </div>

          {type === 'expense' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.ledger.expenseCategoryLabel}
                </label>
                <select
                  data-testid="expense-category-select"
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t.ledger.expenseCategories[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.ledger.paymentModeLabel}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['cash', 'upi'] as PaymentOutMode[]).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      data-testid={`expense-payment-${pm}`}
                      onClick={() => setExpensePaymentMode(pm)}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        expensePaymentMode === pm
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {t.ledger.paymentModes[pm]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.ledger.amountRupees}
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  data-testid="entry-amount"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              {type !== 'payment_received' && (
                <>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.ledger.selectItem}
                    </label>
                    <select
                      data-testid="entry-item-select"
                      value={itemId}
                      onChange={(e) => handleItemOrQtyChange(e.target.value, qty)}
                      className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="">{t.ledger.noItem}</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {locale === 'ta' ? it.nameTa : it.nameEn} ({it.stock} {it.unit}
                          {it.pricePaise !== null ? ` · ${formatINR(it.pricePaise)}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.common.qty}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      data-testid="entry-qty"
                      disabled={!itemId}
                      value={qty}
                      onChange={(e) => handleItemOrQtyChange(itemId, e.target.value)}
                      className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div className={type === 'payment_received' ? 'sm:col-span-6' : 'sm:col-span-3'}>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.ledger.selectCustomer}
                  {type === 'cash_sale' || type === 'upi_sale' ? ` (${t.common.optional})` : ' *'}
                </label>
                <select
                  data-testid="entry-customer-select"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="">{t.ledger.chooseCustomer}</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
              </div>

              <div className={type === 'payment_received' ? 'sm:col-span-6' : 'sm:col-span-3'}>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.ledger.amountRupees}
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  data-testid="entry-amount"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              data-testid="entry-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={`${t.common.notes} (${t.common.optional})`}
              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={submitting || isDayLocked}
              data-testid="entry-submit"
              className="min-h-[44px] rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? t.common.saving : t.ledger.submitEntry}
            </button>
          </div>
        </form>
      </section>

      {/* Ledger Entries List */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium ${
                filter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.ledger.filterAll}
            </button>
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium ${
                filter === 'pending'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.ledger.filterPending}
            </button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.ledger.empty}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="entries-list">
            {filteredEntries.map((entry) => {
              const statusTone =
                entry.status === 'pending'
                  ? 'text-amber-700 dark:text-amber-300'
                  : entry.status === 'rejected' || entry.status === 'reversed'
                    ? 'text-slate-400 line-through dark:text-slate-500'
                    : 'text-emerald-700 dark:text-emerald-400';

              const isSaleType =
                entry.type === 'cash_sale' ||
                entry.type === 'upi_sale' ||
                entry.type === 'credit_sale';
              const remainingPaise = Math.max(0, entry.amountPaise - entry.returnedPaise);
              const remainingQty = entry.itemId && entry.qty ? Math.max(0, entry.qty - entry.returnedQty) : 1;
              const canReturn =
                isSaleType &&
                (entry.status === 'done' || entry.status === 'approved') &&
                !isDayLocked &&
                remainingPaise > 0 &&
                remainingQty > 0;

              return (
                <div
                  key={entry.id}
                  data-testid={`entry-row-${entry.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span className="text-slate-900 dark:text-white">
                        {t.ledger.types[entry.type]}
                      </span>
                      {entry.type === 'expense' && entry.expenseCategory && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 dark:text-slate-300">
                            {t.ledger.expenseCategories[entry.expenseCategory]}
                          </span>
                        </>
                      )}
                      {entry.type === 'expense' && entry.paymentMode && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {t.ledger.paymentModes[entry.paymentMode]}
                          </span>
                        </>
                      )}
                      {entry.itemNameSnapshot && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 dark:text-slate-300">
                            {entry.itemNameSnapshot}
                            {entry.qty ? ` × ${entry.qty}` : ''}
                          </span>
                        </>
                      )}
                      {entry.customerName && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 dark:text-slate-300">
                            {entry.customerName}
                          </span>
                        </>
                      )}
                      {entry.type === 'sale_return' && entry.paymentMode && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {t.ledger.paymentModes[entry.paymentMode]}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num">{entry.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.createdByName}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${statusTone}`} data-testid={`entry-status-${entry.id}`}>
                        {t.ledger.statuses[entry.status]}
                      </span>
                      {entry.returnedPaise > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num font-medium text-amber-700 dark:text-amber-300">
                            {t.ledger.alreadyReturnedLabel}: {formatINR(entry.returnedPaise)}
                          </span>
                        </>
                      )}
                      {entry.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{entry.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono-num mr-2 text-base font-bold ${
                        entry.type === 'expense' || entry.type === 'sale_return'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {entry.type === 'expense' || entry.type === 'sale_return' ? '-' : ''}
                      {formatINR(entry.amountPaise)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setReceiptEntry(entry)}
                      data-testid={`receipt-btn-${entry.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>{t.ledger.receipt}</span>
                    </button>

                    {canReturn && (
                      <button
                        type="button"
                        onClick={() => setReturnEntry(entry)}
                        data-testid={`return-btn-${entry.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-amber-300 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950/50"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span>{t.ledger.returnBtn}</span>
                      </button>
                    )}

                    {canManage && entry.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onApprove(entry.id)}
                          data-testid={`ledger-approve-${entry.id}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>{t.dashboard.approve}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onReject(entry.id)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>{t.dashboard.reject}</span>
                        </button>
                      </>
                    )}

                    {canManage && (entry.status === 'done' || entry.status === 'approved') && !isDayLocked && (
                      <button
                        type="button"
                        onClick={() => onReverse(entry.id)}
                        data-testid={`reverse-btn-${entry.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t.ledger.reverse}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {receiptEntry && (
        <ReceiptModal
          entry={receiptEntry}
          shop={shop}
          settings={settings}
          items={items}
          customer={receiptEntry.customerId ? customerMap.get(receiptEntry.customerId) || null : null}
          onClose={() => setReceiptEntry(null)}
        />
      )}

      {returnEntry && (
        <ReturnModal
          entry={returnEntry}
          role={role}
          onClose={() => setReturnEntry(null)}
          onReturned={onEntryReturned}
        />
      )}
    </div>
  );
}
