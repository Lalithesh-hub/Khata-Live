import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Upload, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR } from '../shared/money.ts';
import type { PaymentTransactionDTO, UserRole } from '../shared/types.ts';

interface TransactionsTabProps {
  role: UserRole;
  onDataChanged: () => Promise<void>;
}

const STATUS_BADGE: Record<PaymentTransactionDTO['status'], string> = {
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
  failed: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900',
  pending: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
  cancelled: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  refunded: 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-900',
};

export default function TransactionsTab({ role, onDataChanged }: TransactionsTabProps) {
  const { t, formatError } = useI18n();
  const [transactions, setTransactions] = useState<PaymentTransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [dateFilter, setDateFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');

  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvSource, setCsvSource] = useState<'csv_import' | 'google_pay_business'>('google_pay_business');
  const [importing, setImporting] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canManageSync = role === 'admin' || role === 'manager';

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set('date', dateFilter);
      if (methodFilter) params.set('method', methodFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (sourceFilter) params.set('source', sourceFilter);
      const qs = params.toString();
      const res = await apiFetch<{ transactions: PaymentTransactionDTO[] }>(
        `/api/transactions${qs ? `?${qs}` : ''}`,
      );
      setTransactions(res.transactions);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    } finally {
      setLoading(false);
    }
  }, [dateFilter, formatError, methodFilter, sourceFilter, statusFilter]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        inserted: number;
        duplicatesSkipped: number;
        successfulUpiCount: number;
      }>('/api/integrations/payment/sync', { method: 'POST' });
      setNotice(
        t.transactions.importResult
          .replace('{inserted}', String(res.inserted))
          .replace('{successful}', String(res.successfulUpiCount))
          .replace('{duplicates}', String(res.duplicatesSkipped)),
      );
      await Promise.all([loadTransactions(), onDataChanged()]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detail = typeof err.extra?.detail === 'string' ? err.extra.detail : '';
        setErrorMsg(detail || formatError(err.code));
      } else {
        setErrorMsg(t.errors.ERR_INTERNAL);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setImporting(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        inserted: number;
        duplicatesSkipped: number;
        successfulUpiCount: number;
      }>('/api/integrations/payment/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csvText, source: csvSource }),
      });
      setNotice(
        t.transactions.importResult
          .replace('{inserted}', String(res.inserted))
          .replace('{successful}', String(res.successfulUpiCount))
          .replace('{duplicates}', String(res.duplicatesSkipped)),
      );
      setCsvText('');
      setShowCsvModal(false);
      await Promise.all([loadTransactions(), onDataChanged()]);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {t.transactions.title}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.transactions.subtitle}
          </p>
        </div>

        {canManageSync && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCsvModal(true)}
              data-testid="open-csv-import-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" />
              <span>{t.transactions.importCsv}</span>
            </button>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              data-testid="transactions-sync-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? t.transactions.syncing : t.transactions.syncNow}</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Filters */}
      <section className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.transactions.filterDate}
          </label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.transactions.filterMethod}
          </label>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="">{t.transactions.all}</option>
            <option value="cash">{t.transactions.methods.cash}</option>
            <option value="upi">{t.transactions.methods.upi}</option>
            <option value="other_digital">{t.transactions.methods.other_digital}</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.transactions.filterStatus}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="">{t.transactions.all}</option>
            <option value="success">{t.transactions.statuses.success}</option>
            <option value="failed">{t.transactions.statuses.failed}</option>
            <option value="pending">{t.transactions.statuses.pending}</option>
            <option value="cancelled">{t.transactions.statuses.cancelled}</option>
            <option value="refunded">{t.transactions.statuses.refunded}</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.transactions.filterSource}
          </label>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="">{t.transactions.all}</option>
            <option value="auto">{t.transactions.autoSynced}</option>
            <option value="manual">{t.transactions.manual}</option>
          </select>
        </div>
      </section>

      {/* Transactions Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.loading}
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.transactions.empty}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th className="px-4 py-3 font-semibold">{t.transactions.colTxnId}</th>
                  <th className="px-4 py-3 font-semibold">{t.transactions.colMethod}</th>
                  <th className="px-4 py-3 font-semibold">{t.transactions.colAmount}</th>
                  <th className="px-4 py-3 font-semibold">{t.transactions.colDateTime}</th>
                  <th className="px-4 py-3 font-semibold">{t.transactions.colStatus}</th>
                  <th className="px-4 py-3 font-semibold">{t.transactions.colSource}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((txn) => (
                  <tr key={txn.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono-num font-medium text-slate-900 dark:text-white">
                        {txn.externalTxnId || txn.id.slice(0, 8)}
                      </div>
                      {txn.referenceNumber && (
                        <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          Ref: {txn.referenceNumber}
                        </div>
                      )}
                      {txn.note && (
                        <div className="truncate max-w-[220px] text-[11px] text-slate-500 dark:text-slate-400">
                          {txn.note}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {t.transactions.methods[txn.paymentMethod]}
                      </span>
                      {txn.upiApp && (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {txn.upiApp}
                        </span>
                      )}
                    </td>
                    <td className="font-mono-num px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatINR(txn.amountPaise)}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div>{txn.date}</div>
                      <div className="text-[11px] text-slate-400">
                        {txn.txnTimestamp.slice(11, 19)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[txn.status]}`}
                      >
                        {t.transactions.statuses[txn.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          txn.isAutoSynced
                            ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {txn.isAutoSynced ? `${t.transactions.autoSynced} (${txn.source})` : t.transactions.manual}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleImportCsv}
            className="w-full max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                {t.transactions.importTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.transactions.importHint}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={csvSource}
                onChange={(e) => setCsvSource(e.target.value as 'csv_import' | 'google_pay_business')}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="google_pay_business">Google Pay for Business CSV</option>
                <option value="csv_import">PhonePe / Paytm / Bank UPI CSV</option>
              </select>
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                <span>{t.transactions.uploadCsvFile}</span>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="sr-only" />
              </label>
            </div>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'Transaction ID,UTR,Amount,Method,UPI App,Status,Date\ntxn_101,UTR998877,250.00,UPI,GPay,SUCCESS,2026-12-06'}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={importing || !csvText.trim()}
                data-testid="submit-csv-import-btn"
                className="min-h-[40px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {importing ? t.common.saving : t.transactions.importBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
