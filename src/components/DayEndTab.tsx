import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR, getTodayDateString, paiseToRupees, rupeesToPaise } from '../shared/money.ts';
import type { DaySummaryDTO } from '../shared/types.ts';

interface DayEndTabProps {
  onDayLocked: () => void;
}

const DENOMS = ['500', '200', '100', '50', '20', '10'] as const;

export default function DayEndTab({ onDayLocked }: DayEndTabProps) {
  const { t, formatError } = useI18n();
  const [date, setDate] = useState(getTodayDateString());
  const [summary, setSummary] = useState<DaySummaryDTO | null>(null);
  const [openingRupees, setOpeningRupees] = useState('0');
  const [notes, setNotes] = useState<Record<(typeof DENOMS)[number], string>>({
    '500': '0',
    '200': '0',
    '100': '0',
    '50': '0',
    '20': '0',
    '10': '0',
  });
  const [coinsRupees, setCoinsRupees] = useState('0');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSummary = async (targetDate: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<DaySummaryDTO>(`/api/day/summary?date=${targetDate}`);
      setSummary(res);
      if (res.dayClose) {
        setOpeningRupees(String(paiseToRupees(res.dayClose.openingCashPaise)));
        setCoinsRupees(String(paiseToRupees(res.dayClose.coinsPaise)));
        setNotes({
          '500': String(res.dayClose.notes['500'] ?? 0),
          '200': String(res.dayClose.notes['200'] ?? 0),
          '100': String(res.dayClose.notes['100'] ?? 0),
          '50': String(res.dayClose.notes['50'] ?? 0),
          '20': String(res.dayClose.notes['20'] ?? 0),
          '10': String(res.dayClose.notes['10'] ?? 0),
        });
      } else {
        setOpeningRupees(String(paiseToRupees(res.suggestedOpeningCashPaise)));
      }
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary(date);
  }, [date]);

  const openingPaise = rupeesToPaise(openingRupees);
  const expectedPaise =
    openingPaise +
    (summary?.cashSalesPaise ?? 0) -
    (summary?.cashRestockPaise ?? 0) -
    (summary?.cashExpensesPaise ?? 0) -
    (summary?.cashRefundsPaise ?? 0);
  const notesPaise =
    DENOMS.reduce((acc, d) => {
      const count = Math.max(0, Math.floor(Number(notes[d]) || 0));
      return acc + count * Number(d);
    }, 0) * 100;
  const countedPaise = notesPaise + rupeesToPaise(coinsRupees);
  const variancePaise = countedPaise - expectedPaise;

  const isLocked = Boolean(summary?.dayClose);

  const handleCloseDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/day/close', {
        method: 'POST',
        body: JSON.stringify({
          date,
          openingCashPaise: openingPaise,
          notes: {
            '500': Math.max(0, Math.floor(Number(notes['500']) || 0)),
            '200': Math.max(0, Math.floor(Number(notes['200']) || 0)),
            '100': Math.max(0, Math.floor(Number(notes['100']) || 0)),
            '50': Math.max(0, Math.floor(Number(notes['50']) || 0)),
            '20': Math.max(0, Math.floor(Number(notes['20']) || 0)),
            '10': Math.max(0, Math.floor(Number(notes['10']) || 0)),
          },
          coinsPaise: rupeesToPaise(coinsRupees),
        }),
      });
      await loadSummary(date);
      onDayLocked();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.dayEnd.title}</h1>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="font-mono-num min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {summary?.dayClose && (
        <div
          data-testid="day-end-locked-banner"
          className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {t.dayEnd.lockedBanner
              .replace('{name}', summary.dayClose.lockedByName)
              .replace('{time}', new Date(summary.dayClose.lockedAt).toLocaleTimeString())}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCloseDay}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.dayEnd.openingCash}
            </label>
            <input
              type="number"
              min="0"
              step="1"
              disabled={isLocked || loading}
              data-testid="dayend-opening-cash"
              value={openingRupees}
              onChange={(e) => setOpeningRupees(e.target.value)}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <h2 className="font-display mb-3 text-sm font-semibold">
              {t.dayEnd.denominationTitle}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {DENOMS.map((d) => (
                <div key={d}>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
                    {t.dayEnd.noteLabel.replace('{denom}', d)}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={isLocked || loading}
                    data-testid={`note-${d}`}
                    value={notes[d]}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [d]: e.target.value }))
                    }
                    className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.dayEnd.coinsRupees}
            </label>
            <input
              type="number"
              min="0"
              step="1"
              disabled={isLocked || loading}
              data-testid="dayend-coins"
              value={coinsRupees}
              onChange={(e) => setCoinsRupees(e.target.value)}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {!isLocked && (
            <button
              type="submit"
              disabled={submitting || loading}
              data-testid="dayend-lock-btn"
              className="min-h-[48px] w-full rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.common.saving : t.dayEnd.lockDayBtn}
            </button>
          )}
        </form>

        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.dayEnd.cashSalesLabel}</span>
                <span className="font-mono-num">+{formatINR(summary?.cashSalesPaise ?? 0)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.dayEnd.cashRestockLabel}</span>
                <span className="font-mono-num">-{formatINR(summary?.cashRestockPaise ?? 0)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.dayEnd.cashExpensesLabel}</span>
                <span className="font-mono-num">-{formatINR(summary?.cashExpensesPaise ?? 0)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.dayEnd.cashRefundsLabel}</span>
                <span className="font-mono-num">-{formatINR(summary?.cashRefundsPaise ?? 0)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">{t.dayEnd.expectedCash}</span>
                <span className="font-mono-num font-semibold" data-testid="dayend-expected">
                  {formatINR(summary?.dayClose?.expectedCashPaise ?? expectedPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">{t.dayEnd.countedCash}</span>
                <span className="font-mono-num font-semibold" data-testid="dayend-counted">
                  {formatINR(summary?.dayClose?.countedCashPaise ?? countedPaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base dark:border-slate-800">
                <span className="font-semibold">{t.dayEnd.variance}</span>
                <span
                  data-testid="dayend-variance"
                  className={`font-mono-num font-bold ${
                    (summary?.dayClose?.variancePaise ?? variancePaise) === 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {formatINR(summary?.dayClose?.variancePaise ?? variancePaise)}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t.dayEnd.restockSpendLabel}
                </div>
                <div
                  data-testid="dayend-restock-spend"
                  className="font-mono-num mt-1 text-sm font-bold text-slate-900 dark:text-white"
                >
                  {formatINR(summary?.restockSpendPaise ?? 0)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t.dayEnd.netCashFlowLabel}
                </div>
                <div
                  data-testid="dayend-net-cash-flow"
                  className={`font-mono-num mt-1 text-sm font-bold ${
                    (summary?.netCashFlowPaise ?? 0) >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {formatINR(summary?.netCashFlowPaise ?? 0)}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold">{t.dayEnd.auditTitle}</h2>
            {!summary || summary.auditEvents.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                {t.dayEnd.noAudit}
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {summary.auditEvents.map((ev) => (
                  <div key={ev.id} className="py-2.5 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {ev.action} · {ev.actorName}
                    </div>
                    <div className="font-mono-num text-slate-500 dark:text-slate-400">
                      {new Date(ev.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
