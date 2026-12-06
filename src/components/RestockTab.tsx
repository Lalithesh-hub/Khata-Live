import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Settings } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR, getTodayDateString, rupeesToPaise } from '../shared/money.ts';
import type {
  ItemDTO,
  RestockOrderDTO,
  RestockPaymentMode,
  ShopDTO,
  ShopSettingsDTO,
  UserRole,
} from '../shared/types.ts';

const StockShelf3D = lazy(() => import('./three/StockShelf3D.tsx'));

interface RestockTabProps {
  items: ItemDTO[];
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  role: UserRole;
  onGoToSettings: () => void;
  onPurchaseRecorded: () => Promise<void>;
}

const RESTOCK_PAYMENT_MODES: RestockPaymentMode[] = ['cash_drawer', 'upi', 'supplier_credit'];

export default function RestockTab({
  items,
  shop,
  settings,
  role,
  onGoToSettings,
  onPurchaseRecorded,
}: RestockTabProps) {
  const { locale, t, formatError } = useI18n();
  const [orderQtyMap, setOrderQtyMap] = useState<Record<string, number>>({});
  const [batchMap, setBatchMap] = useState<Record<string, string>>({});
  const [expiryMap, setExpiryMap] = useState<Record<string, string>>({});
  const [mount3D, setMount3D] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waUrl, setWaUrl] = useState<string | null>(null);

  // Completed restock purchase recording state
  const [supplierName, setSupplierName] = useState(settings.supplierName || '');
  const [totalAmountRupees, setTotalAmountRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState<RestockPaymentMode>('cash_drawer');
  const [invoiceNote, setInvoiceNote] = useState('');
  const [recordingPurchase, setRecordingPurchase] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseSaved, setPurchaseSaved] = useState(false);
  const [orders, setOrders] = useState<RestockOrderDTO[]>([]);

  useEffect(() => {
    const id = window.setTimeout(() => setMount3D(true), 80);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (settings.supplierName && !supplierName) {
      setSupplierName(settings.supplierName);
    }
  }, [settings.supplierName, supplierName]);

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiFetch<{ orders: RestockOrderDTO[] }>('/api/restock/orders');
      setOrders(res.orders);
    } catch {
      // Non-fatal if user cannot access
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const fillLowStock = () => {
    const next: Record<string, number> = { ...orderQtyMap };
    for (const it of items) {
      if (it.status === 'low' || it.status === 'out') {
        const suggested = Math.max(1, it.alertLevel * 2 - it.stock);
        next[it.id] = suggested;
      }
    }
    setOrderQtyMap(next);
    setWaUrl(null);
  };

  const activeLines = useMemo(
    () =>
      items
        .map((it) => ({
          item: it,
          qty: orderQtyMap[it.id] || 0,
          batchNumber: (batchMap[it.id] || '').trim() || null,
          expiryDate: (expiryMap[it.id] || '').trim() || null,
        }))
        .filter((x) => x.qty > 0),
    [items, orderQtyMap, batchMap, expiryMap],
  );

  const previewMessage = useMemo(() => {
    if (activeLines.length === 0) return '';
    const rows = activeLines.map(
      ({ item, qty }) =>
        `- ${locale === 'ta' ? item.nameTa : item.nameEn}: ${qty} ${item.unit}`,
    );
    const supplierGreeting = settings.supplierName ? ` ${settings.supplierName}` : '';
    return locale === 'ta'
      ? `வணக்கம்${supplierGreeting},\n${shop.name} கடைக்கான சரக்கு ஆர்டர்:\n${rows.join('\n')}\nநன்றி.`
      : `Hello${supplierGreeting},\nRestock order from ${shop.name}:\n${rows.join('\n')}\nThank you.`;
  }, [activeLines, locale, settings.supplierName, shop.name]);

  const hasSupplierWhatsapp =
    Boolean(settings.supplierWhatsapp) && settings.supplierWhatsapp.trim().length === 10;

  const handleGenerateAndOpen = async () => {
    setErrorMsg(null);
    if (activeLines.length === 0) return;
    setSending(true);
    try {
      const res = await apiFetch<{ whatsappUrl: string; message: string }>(
        '/api/restock/message',
        {
          method: 'POST',
          body: JSON.stringify({
            locale,
            lines: activeLines.map((x) => ({ itemId: x.item.id, qty: x.qty })),
          }),
        },
      );
      setWaUrl(res.whatsappUrl);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSending(false);
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError(null);
    setPurchaseSaved(false);

    if (activeLines.length === 0 || !supplierName.trim()) {
      setPurchaseError(t.errors.ERR_INVALID_INPUT);
      return;
    }

    const totalAmountPaise = rupeesToPaise(totalAmountRupees);
    if (totalAmountPaise <= 0) {
      setPurchaseError(t.errors.ERR_INVALID_INPUT);
      return;
    }

    setRecordingPurchase(true);
    try {
      await apiFetch('/api/restock/orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: supplierName.trim(),
          paymentMode,
          totalAmountPaise,
          invoiceNote: invoiceNote.trim() || null,
          date: getTodayDateString(),
          lines: activeLines.map((x) => ({
            itemId: x.item.id,
            qty: x.qty,
            ...(x.batchNumber ? { batchNumber: x.batchNumber } : {}),
            ...(x.expiryDate ? { expiryDate: x.expiryDate } : {}),
          })),
        }),
      });
      setOrderQtyMap({});
      setBatchMap({});
      setExpiryMap({});
      setTotalAmountRupees('');
      setInvoiceNote('');
      setWaUrl(null);
      setPurchaseSaved(true);
      await Promise.all([loadOrders(), onPurchaseRecorded()]);
    } catch (err) {
      if (err instanceof ApiClientError) setPurchaseError(formatError(err.code));
      else setPurchaseError(t.errors.ERR_INTERNAL);
    } finally {
      setRecordingPurchase(false);
    }
  };

  const formatLineTitle = (snapshot: string) => {
    const parts = snapshot.split(' / ');
    if (parts.length === 2) {
      return (locale === 'ta' ? parts[1] : parts[0]).trim();
    }
    return snapshot;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.restock.title}</h1>
        <button
          type="button"
          onClick={fillLowStock}
          data-testid="fill-low-stock-btn"
          className="min-h-[44px] rounded-lg border border-teal-700 px-4 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-300 dark:hover:bg-teal-950/50"
        >
          {t.restock.fillLowStock}
        </button>
      </div>

      {!hasSupplierWhatsapp && (
        <div
          data-testid="missing-supplier-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/50"
        >
          <div>
            <div className="text-sm font-semibold text-amber-950 dark:text-amber-200">
              {t.restock.missingSupplierTitle}
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {t.restock.missingSupplierBody}
            </p>
          </div>
          {role === 'admin' && (
            <button
              type="button"
              onClick={onGoToSettings}
              data-testid="restock-go-settings"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{t.restock.goToSettings}</span>
            </button>
          )}
        </div>
      )}

      {items.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {t.restock.shelfHint}
          </p>
          {mount3D ? (
            <Suspense
              fallback={
                <div className="h-64 w-full rounded-xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-950" />
              }
            >
              <StockShelf3D
                items={items}
                mode="restock"
                orderQtyMap={orderQtyMap}
                locale={locale}
                altText={t.restock.shelfAlt}
              />
            </Suspense>
          ) : (
            <div className="h-64 w-full rounded-xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-950" />
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.restock.empty}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const statusColor =
                  item.status === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : item.status === 'low'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-red-700 dark:text-red-400';

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {locale === 'ta' ? item.nameTa : item.nameEn}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono-num">
                          {item.stock} {item.unit}
                        </span>{' '}
                        · <span className={`font-semibold ${statusColor}`}>{t.stock.statuses[item.status]}</span>
                        {item.batchNumber ? ` · ${t.restock.batchShort}: ${item.batchNumber}` : ''}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 sm:flex sm:items-end">
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.restock.batchShort}
                        <input
                          type="text"
                          data-testid={`restock-batch-${item.id}`}
                          value={batchMap[item.id] ?? ''}
                          placeholder={item.batchNumber ?? ''}
                          onChange={(e) =>
                            setBatchMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 sm:w-20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.restock.expiryShort}
                        <input
                          type="date"
                          data-testid={`restock-expiry-${item.id}`}
                          value={expiryMap[item.id] ?? ''}
                          onChange={(e) =>
                            setExpiryMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 text-xs text-slate-900 sm:w-32 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      <label className="flex flex-col text-[11px] text-slate-500 dark:text-slate-400">
                        {t.restock.orderQty}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          data-testid={`restock-qty-${item.id}`}
                          value={orderQtyMap[item.id] ?? 0}
                          onChange={(e) => {
                            setOrderQtyMap((prev) => ({
                              ...prev,
                              [item.id]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            }));
                            setWaUrl(null);
                            setPurchaseSaved(false);
                          }}
                          className="font-mono-num mt-0.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 sm:w-20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-6 lg:col-span-5">
          {/* WhatsApp Preview Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold">{t.restock.previewTitle}</h2>

            {errorMsg && (
              <div
                role="alert"
                data-testid="restock-error"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
              >
                {errorMsg}
              </div>
            )}

            {activeLines.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                {t.restock.noOrderSelected}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <pre
                  data-testid="restock-preview"
                  className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                >
                  {previewMessage}
                </pre>

                {waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="restock-whatsapp-link"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    <span>{t.restock.sendWhatsapp}</span>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleGenerateAndOpen}
                    data-testid="restock-send-btn"
                    className="min-h-[44px] w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {sending ? t.common.loading : t.restock.sendWhatsapp}
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Record Completed Purchase Card */}
          <section
            data-testid="restock-purchase-form"
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-semibold">
              {t.restock.recordPurchaseTitle}
            </h2>

            {purchaseError && (
              <div
                role="alert"
                data-testid="restock-purchase-error"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
              >
                {purchaseError}
              </div>
            )}

            {purchaseSaved && (
              <div
                role="status"
                data-testid="restock-purchase-saved"
                className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                {t.restock.purchaseSaved}
              </div>
            )}

            <form onSubmit={handleRecordPurchase} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.restock.supplierNameLabel}
                </label>
                <input
                  type="text"
                  data-testid="restock-supplier-name"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.restock.totalAmountLabel}
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  data-testid="restock-total-amount"
                  value={totalAmountRupees}
                  onChange={(e) => setTotalAmountRupees(e.target.value)}
                  className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.restock.paymentModeLabel}
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {RESTOCK_PAYMENT_MODES.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`restock-payment-${mode}`}
                      onClick={() => setPaymentMode(mode)}
                      className={`min-h-[44px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                        paymentMode === mode
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {t.restock.paymentModes[mode]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.restock.invoiceNoteLabel} ({t.common.optional})
                </label>
                <input
                  type="text"
                  data-testid="restock-invoice-note"
                  value={invoiceNote}
                  onChange={(e) => setInvoiceNote(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={recordingPurchase || activeLines.length === 0}
                data-testid="restock-record-btn"
                className="min-h-[44px] w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-700 dark:hover:bg-teal-800"
              >
                {recordingPurchase ? t.common.saving : t.restock.recordPurchaseBtn}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Recent Restock Purchases */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold">{t.restock.recentOrdersTitle}</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            {t.restock.noOrdersYet}
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800" data-testid="restock-orders-list">
            {orders.map((ord) => (
              <div
                key={ord.id}
                data-testid={`restock-order-${ord.id}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {ord.supplierName} · {t.restock.paymentModes[ord.paymentMode]}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num">{ord.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {ord.items
                        .map((li) => `${formatLineTitle(li.itemNameSnapshot)} × ${li.qty}`)
                        .join(', ')}
                    </span>
                    {ord.invoiceNote && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{ord.invoiceNote}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="font-mono-num text-base font-bold text-slate-900 dark:text-white">
                  {formatINR(ord.totalAmountPaise)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
