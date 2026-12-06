import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR, paiseToRupees, rupeesToPaise, sanitizePastedPin } from '../shared/money.ts';
import type { EntryDTO, RefundMode, UserRole } from '../shared/types.ts';

interface ReturnModalProps {
  entry: EntryDTO;
  role: UserRole;
  onClose: () => void;
  onReturned: () => Promise<void>;
}

export default function ReturnModal({
  entry,
  role,
  onClose,
  onReturned,
}: ReturnModalProps) {
  const { locale, t, formatError } = useI18n();
  const hasItemQty = Boolean(entry.itemId && entry.qty && entry.qty > 0);
  const remainingQty = hasItemQty ? Math.max(0, (entry.qty ?? 0) - entry.returnedQty) : 0;
  const remainingPaise = Math.max(0, entry.amountPaise - entry.returnedPaise);

  const [returnQty, setReturnQty] = useState<string>(hasItemQty ? String(Math.max(1, remainingQty)) : '1');
  const [refundRupees, setRefundRupees] = useState<string>(String(paiseToRupees(remainingPaise)));
  const [refundMode, setRefundMode] = useState<RefundMode>(
    entry.type === 'credit_sale' && entry.customerId
      ? 'credit_balance'
      : entry.type === 'upi_sale'
        ? 'upi'
        : 'cash',
  );
  const [note, setNote] = useState<string>('');
  const [managerPin, setManagerPin] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const needsManagerPin = role === 'cashier';

  const resolvedItemTitle = useMemo(() => {
    if (!entry.itemNameSnapshot) return t.ledger.types[entry.type];
    const parts = entry.itemNameSnapshot.split(' / ');
    if (parts.length === 2) {
      return (locale === 'ta' ? parts[1] : parts[0]).trim();
    }
    return entry.itemNameSnapshot;
  }, [entry.itemNameSnapshot, entry.type, locale, t.ledger.types]);

  const handleQtyChange = (val: string) => {
    setReturnQty(val);
    if (hasItemQty && entry.qty && entry.qty > 0) {
      const parsed = Math.max(1, Math.min(remainingQty, Math.floor(Number(val) || 1)));
      const suggestedPaise =
        parsed === remainingQty
          ? remainingPaise
          : Math.min(remainingPaise, Math.round((entry.amountPaise * parsed) / entry.qty));
      setRefundRupees(String(paiseToRupees(suggestedPaise)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const refundAmountPaise = rupeesToPaise(refundRupees);
    if (refundAmountPaise <= 0 || refundAmountPaise > remainingPaise) {
      setErrorMsg(t.errors.ERR_RETURN_EXCEEDS_ORIGINAL);
      return;
    }

    const parsedQty = hasItemQty ? Math.floor(Number(returnQty) || 0) : null;
    if (hasItemQty && (parsedQty === null || parsedQty <= 0 || parsedQty > remainingQty)) {
      setErrorMsg(t.errors.ERR_RETURN_EXCEEDS_ORIGINAL);
      return;
    }

    if (needsManagerPin && !/^\d{4}$/.test(managerPin)) {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/entries/${entry.id}/return`, {
        method: 'POST',
        body: JSON.stringify({
          returnQty: parsedQty,
          refundAmountPaise,
          refundMode,
          note: note.trim() || null,
          ...(needsManagerPin ? { managerPin } : {}),
        }),
      });
      await onReturned();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSubmitting(false);
    }
  };

  const modeOptions: RefundMode[] = entry.customerId
    ? ['cash', 'upi', 'credit_balance']
    : ['cash', 'upi'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="return-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.ledger.returnTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
            <div className="font-semibold text-slate-900 dark:text-white">
              {resolvedItemTitle}
              {entry.customerName ? ` · ${entry.customerName}` : ''}
            </div>
            <div className="font-mono-num mt-1 text-slate-600 dark:text-slate-400">
              {t.common.amount}: {formatINR(remainingPaise)}
              {hasItemQty ? ` · ${t.common.qty}: ${remainingQty}` : ''}
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="return-error"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {hasItemQty && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.ledger.returnQtyLabel} (1 – {remainingQty})
              </label>
              <input
                type="number"
                min={1}
                max={remainingQty}
                step={1}
                data-testid="return-qty-input"
                value={returnQty}
                onChange={(e) => handleQtyChange(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                required
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.ledger.refundAmountLabel}
            </label>
            <input
              type="number"
              min="0.01"
              max={paiseToRupees(remainingPaise)}
              step="0.01"
              data-testid="return-amount-input"
              value={refundRupees}
              onChange={(e) => setRefundRupees(e.target.value)}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.ledger.refundModeLabel}
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {modeOptions.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`return-mode-${mode}`}
                  onClick={() => setRefundMode(mode)}
                  className={`min-h-[44px] rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                    refundMode === mode
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {t.ledger.paymentModes[mode]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.notes} ({t.common.optional})
            </label>
            <input
              type="text"
              data-testid="return-note-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {needsManagerPin && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
              <label className="mb-1 block text-xs font-semibold text-amber-950 dark:text-amber-200">
                {t.ledger.managerPinLabel}
              </label>
              <p className="mb-2 text-[11px] text-amber-800 dark:text-amber-300">
                {t.ledger.managerPinHint}
              </p>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                data-testid="return-manager-pin"
                value={managerPin}
                onChange={(e) => setManagerPin(sanitizePastedPin(e.target.value))}
                placeholder="••••"
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-3 py-2 tracking-widest text-slate-900 dark:border-amber-700 dark:bg-slate-950 dark:text-white"
                required
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="return-submit-btn"
              className="min-h-[44px] rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.common.saving : t.ledger.confirmReturnBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
