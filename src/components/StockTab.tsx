import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { ApiClientError } from '../lib/api.ts';
import { formatINR, paiseToRupees, rupeesToPaise } from '../shared/money.ts';
import type { ItemDTO, UserRole } from '../shared/types.ts';

interface StockTabProps {
  items: ItemDTO[];
  role: UserRole;
  highlightedItemId: string | null;
  onAddItem: (payload: {
    nameEn: string;
    nameTa: string;
    unit: string;
    pricePaise: number | null;
    stock: number;
    alertLevel: number;
    batchNumber?: string | null;
    expiryDate?: string | null;
  }) => Promise<void>;
  onUpdateItem: (
    id: string,
    payload: {
      pricePaise?: number | null;
      stock?: number;
      alertLevel?: number;
      batchNumber?: string | null;
      expiryDate?: string | null;
    },
  ) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

interface RowDraft {
  price: string;
  stock: string;
  alertLevel: string;
  batchNumber: string;
  expiryDate: string;
}

export default function StockTab({
  items,
  role,
  highlightedItemId,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
}: StockTabProps) {
  const { locale, t, formatError } = useI18n();
  const canEdit = role === 'admin' || role === 'manager';

  const [nameEn, setNameEn] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [unit, setUnit] = useState('kg');
  const [priceRupees, setPriceRupees] = useState('');
  const [stock, setStock] = useState('0');
  const [alertLevel, setAlertLevel] = useState('5');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'expiring'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    const next: Record<string, RowDraft> = {};
    for (const it of items) {
      next[it.id] = {
        price: it.pricePaise !== null ? String(paiseToRupees(it.pricePaise)) : '',
        stock: String(it.stock),
        alertLevel: String(it.alertLevel),
        batchNumber: it.batchNumber ?? '',
        expiryDate: it.expiryDate ?? '',
      };
    }
    setDrafts(next);
  }, [items]);

  const expiringCount = useMemo(
    () =>
      items.filter(
        (it) => it.expiryStatus === 'expiring_soon' || it.expiryStatus === 'expired',
      ).length,
    [items],
  );

  const visibleItems = useMemo(() => {
    if (filterMode === 'expiring') {
      return items.filter(
        (it) => it.expiryStatus === 'expiring_soon' || it.expiryStatus === 'expired',
      );
    }
    return items;
  }, [items, filterMode]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!nameEn.trim() || !unit.trim()) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }
    setSubmitting(true);
    try {
      await onAddItem({
        nameEn: nameEn.trim(),
        nameTa: nameTa.trim() || nameEn.trim(),
        unit: unit.trim(),
        pricePaise: priceRupees.trim() === '' ? null : rupeesToPaise(priceRupees),
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
        alertLevel: Math.max(0, Math.floor(Number(alertLevel) || 5)),
        batchNumber: batchNumber.trim() || null,
        expiryDate: expiryDate.trim() || null,
      });
      setNameEn('');
      setNameTa('');
      setUnit('kg');
      setPriceRupees('');
      setStock('0');
      setAlertLevel('5');
      setBatchNumber('');
      setExpiryDate('');
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRow = async (id: string) => {
    const d = drafts[id];
    if (!d) return;
    setErrorMsg(null);
    setSavingId(id);
    try {
      await onUpdateItem(id, {
        pricePaise: d.price.trim() === '' ? null : rupeesToPaise(d.price),
        stock: Math.max(0, Math.floor(Number(d.stock) || 0)),
        alertLevel: Math.max(0, Math.floor(Number(d.alertLevel) || 0)),
        batchNumber: d.batchNumber.trim() || null,
        expiryDate: d.expiryDate.trim() || null,
      });
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold tracking-tight">{t.stock.title}</h1>

      {!canEdit && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          {t.stock.readOnlyHint}
        </div>
      )}

      {canEdit && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display mb-4 text-base font-semibold">{t.stock.addTitle}</h2>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 sm:grid-cols-6 sm:items-end">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.stock.nameEn}
              </label>
              <input
                type="text"
                data-testid="stock-add-name-en"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.stock.nameTa} ({t.common.optional})
              </label>
              <input
                type="text"
                data-testid="stock-add-name-ta"
                value={nameTa}
                onChange={(e) => setNameTa(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.common.unit}
              </label>
              <input
                type="text"
                data-testid="stock-add-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.stock.priceRupees}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                data-testid="stock-add-price"
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                placeholder={t.common.unset}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.common.stock}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                data-testid="stock-add-stock"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.common.alertLevel}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                data-testid="stock-add-alert"
                value={alertLevel}
                onChange={(e) => setAlertLevel(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.stock.batchNumber} ({t.common.optional})
              </label>
              <input
                type="text"
                data-testid="stock-add-batch"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.stock.expiryDate} ({t.common.optional})
              </label>
              <input
                type="date"
                data-testid="stock-add-expiry"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-1" />
            <button
              type="submit"
              disabled={submitting}
              data-testid="stock-add-submit"
              className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.common.saving : t.common.add}
            </button>
          </form>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              data-testid="stock-filter-all"
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium ${
                filterMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.stock.filterAll} ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('expiring')}
              data-testid="stock-filter-expiring"
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium ${
                filterMode === 'expiring'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.stock.filterExpiring} ({expiringCount})
            </button>
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {filterMode === 'expiring' ? t.stock.emptyFiltered : t.stock.empty}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="stock-list">
            {visibleItems.map((item) => {
              const d = drafts[item.id] || {
                price: item.pricePaise !== null ? String(paiseToRupees(item.pricePaise)) : '',
                stock: String(item.stock),
                alertLevel: String(item.alertLevel),
                batchNumber: item.batchNumber ?? '',
                expiryDate: item.expiryDate ?? '',
              };
              const isHighlighted = highlightedItemId === item.id;
              const statusColor =
                item.status === 'ok'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : item.status === 'low'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-red-700 dark:text-red-400';

              return (
                <div
                  key={item.id}
                  data-testid={`stock-row-${item.id}`}
                  className={`flex flex-col gap-3 py-4 xl:flex-row xl:items-center xl:justify-between ${
                    isHighlighted ? 'rounded-lg bg-teal-50/70 px-3 dark:bg-teal-950/40' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {locale === 'ta' ? item.nameTa : item.nameEn}
                      </span>
                      {(item.expiryStatus === 'expiring_soon' || item.expiryStatus === 'expired') && (
                        <span
                          data-testid={`stock-expiry-badge-${item.id}`}
                          className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] font-semibold rounded ${
                            item.expiryStatus === 'expired'
                              ? 'border-red-500/40 text-red-700 dark:text-red-400'
                              : 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            {item.expiryStatus === 'expired' ? t.stock.expired : t.stock.expiringSoon}
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{item.unit}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${statusColor}`} data-testid={`stock-status-${item.id}`}>
                        {t.stock.statuses[item.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {item.pricePaise !== null ? formatINR(item.pricePaise) : t.common.unset}
                      </span>
                      {item.batchNumber && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            {t.restock.batchShort}: {item.batchNumber}
                          </span>
                        </>
                      )}
                      {item.expiryDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            {t.restock.expiryShort}: {item.expiryDate}
                            {item.daysUntilExpiry !== null && item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= 30
                              ? ` (${t.stock.expiresInDays.replace('{days}', String(item.daysUntilExpiry))})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {canEdit ? (
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.stock.priceRupees}
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          data-testid={`stock-price-${item.id}`}
                          value={d.price}
                          placeholder={t.common.unset}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...d, price: e.target.value },
                            }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 sm:w-20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.common.stock}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          data-testid={`stock-qty-${item.id}`}
                          value={d.stock}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...d, stock: e.target.value },
                            }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 sm:w-16 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.common.alertLevel}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          data-testid={`stock-alert-${item.id}`}
                          value={d.alertLevel}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...d, alertLevel: e.target.value },
                            }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 sm:w-16 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.stock.batchNumber}
                        <input
                          type="text"
                          data-testid={`stock-batch-${item.id}`}
                          value={d.batchNumber}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...d, batchNumber: e.target.value },
                            }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 sm:w-24 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.stock.expiryDate}
                        <input
                          type="date"
                          data-testid={`stock-expiry-${item.id}`}
                          value={d.expiryDate}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...d, expiryDate: e.target.value },
                            }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900 sm:w-36 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <div className="flex items-end gap-2 sm:pt-4">
                        <button
                          type="button"
                          onClick={() => handleSaveRow(item.id)}
                          disabled={savingId === item.id}
                          data-testid={`stock-save-${item.id}`}
                          className="min-h-[44px] flex-1 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:flex-none dark:bg-teal-700 dark:hover:bg-teal-800"
                        >
                          {savingId === item.id ? t.common.saving : t.stock.saveRow}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={t.common.delete}
                          data-testid={`stock-delete-${item.id}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:border-red-400 hover:text-red-700 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
                      {item.stock} {item.unit}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
