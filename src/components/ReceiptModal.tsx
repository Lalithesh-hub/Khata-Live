import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Share2, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { formatINR } from '../shared/money.ts';
import { buildUpiPaymentUri, computeReceipt } from '../shared/receipt.ts';
import { generateUpiQrDataUrl, renderThermalReceiptPng } from '../lib/receiptPng.ts';
import type {
  CustomerDTO,
  EntryDTO,
  ItemDTO,
  ShopDTO,
  ShopSettingsDTO,
} from '../shared/types.ts';

interface ReceiptModalProps {
  entry: EntryDTO;
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  items?: ItemDTO[];
  customer: CustomerDTO | null;
  onClose: () => void;
}

function PerforatedEdge({ flip = false }: { flip?: boolean }) {
  const points: string[] = [];
  const step = 12;
  const count = 28;
  if (!flip) {
    points.push(`0,8`);
    for (let i = 0; i < count; i++) {
      points.push(`${i * step + step / 2},0`);
      points.push(`${(i + 1) * step},8`);
    }
  } else {
    points.push(`0,0`);
    for (let i = 0; i < count; i++) {
      points.push(`${i * step + step / 2},8`);
      points.push(`${(i + 1) * step},0`);
    }
  }
  return (
    <svg
      viewBox={`0 0 ${count * step} 8`}
      preserveAspectRatio="none"
      className="block h-2 w-full"
      aria-hidden="true"
    >
      <polygon points={points.join(' ')} fill="#ffffff" />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="#cbd5e1"
        strokeWidth="1"
      />
    </svg>
  );
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReceiptModal({
  entry,
  shop,
  settings,
  items = [],
  customer,
  onClose,
}: ReceiptModalProps) {
  const { locale, t } = useI18n();
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const matchedItem = useMemo(
    () => (entry.itemId ? items.find((i) => i.id === entry.itemId) || null : null),
    [entry.itemId, items],
  );

  const computed = useMemo(
    () =>
      computeReceipt({
        entry,
        shop,
        settings,
        customer,
        matchedItem,
        locale,
        fallbackItemLabel: t.ledger.types[entry.type],
      }),
    [entry, shop, settings, customer, matchedItem, locale, t.ledger.types],
  );

  useEffect(() => {
    let cancelled = false;
    if (!settings.qrUrl && settings.upiId.trim()) {
      const uri = buildUpiPaymentUri({
        upiId: settings.upiId,
        shopName: shop.name,
        amountPaise: computed.upiQrPayAmountPaise,
        receiptId: computed.receiptId,
      });
      generateUpiQrDataUrl(uri)
        .then((dataUrl) => {
          if (!cancelled) setGeneratedQrDataUrl(dataUrl);
        })
        .catch(() => {
          if (!cancelled) setGeneratedQrDataUrl(null);
        });
    } else {
      setGeneratedQrDataUrl(null);
    }
    return () => {
      cancelled = true;
    };
  }, [settings.qrUrl, settings.upiId, shop.name, computed.upiQrPayAmountPaise, computed.receiptId]);

  const activeQrSrc = settings.qrUrl || generatedQrDataUrl || null;
  const customerDisplayName = customer?.name || entry.customerName || null;
  const customerDisplayMobile = customer?.mobile || entry.customerMobile || null;
  const modeLabel = t.ledger.receiptModes[computed.modeKey];
  const fileName = `khata-receipt-${computed.receiptId.replace('#', '')}.png`;

  const shortCaption =
    locale === 'ta'
      ? `${shop.name} · ரசீது ${computed.receiptId} · ${formatINR(computed.grandTotalPaise)}${
          computed.creditBreakdown
            ? ` (நிலுவை: ${formatINR(computed.creditBreakdown.totalOutstandingPaise)})`
            : ''
        }`
      : `${shop.name} · Receipt ${computed.receiptId} · ${formatINR(computed.grandTotalPaise)}${
          computed.creditBreakdown
            ? ` (Balance due: ${formatINR(computed.creditBreakdown.totalOutstandingPaise)})`
            : ''
        }`;

  const targetMobile = customerDisplayMobile || '';
  const waFallbackHref = targetMobile
    ? `https://wa.me/91${targetMobile}?text=${encodeURIComponent(shortCaption)}`
    : `https://wa.me/?text=${encodeURIComponent(shortCaption)}`;

  const buildPngBlob = async (): Promise<Blob> => {
    return renderThermalReceiptPng({
      shopName: shop.name,
      cashierName: entry.createdByName,
      customerName: customerDisplayName,
      customerMobile: customerDisplayMobile,
      upiId: settings.upiId.trim(),
      logoUrl: settings.logoUrl,
      qrSrc: activeQrSrc,
      computed,
      labels: {
        categoryLabel: t.categories[shop.category],
        mobileLabel: t.common.mobile,
        receiptIdLabel: t.ledger.receiptIdLabel,
        dateTimeLabel: t.ledger.receiptDateTime,
        cashierLabel: t.ledger.receiptCashier,
        customerLabel: t.ledger.receiptCustomer,
        modeLabel,
        itemCol: t.ledger.receiptItemCol,
        qtyCol: t.ledger.receiptQtyCol,
        rateCol: t.ledger.receiptRateCol,
        totalCol: t.ledger.receiptTotalCol,
        subtotalLabel: t.ledger.receiptSubtotal,
        roundOffLabel: t.ledger.receiptDiscountRoundOff,
        grandTotalLabel: t.ledger.receiptGrandTotal,
        prevBalanceLabel: t.ledger.receiptPrevBalance,
        currentBillLabel: computed.creditBreakdown?.isPayment
          ? t.ledger.receiptCurrentPayment
          : t.ledger.receiptCurrentBill,
        totalDueLabel: t.ledger.receiptTotalDue,
        scanToPayLabel: t.ledger.receiptPayViaUpi,
        footerBilingual: t.ledger.receiptFooterBilingual,
      },
    });
  };

  const handleDownloadPng = async () => {
    setActionNotice(null);
    setBusyAction('download');
    try {
      const blob = await buildPngBlob();
      triggerBlobDownload(blob, fileName);
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareWhatsapp = async () => {
    setActionNotice(null);
    setBusyAction('share');
    try {
      const blob = await buildPngBlob();
      const file = new File([blob], fileName, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        try {
          await nav.share({
            files: [file],
            title: `${shop.name} ${computed.receiptId}`,
            text: shortCaption,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Fall through to download + wa.me fallback if file sharing rejects
        }
      }

      triggerBlobDownload(blob, fileName);
      setActionNotice(t.ledger.receiptDownloadedNotice);
      const waLink = document.createElement('a');
      waLink.href = waFallbackHref;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      document.body.appendChild(waLink);
      waLink.click();
      waLink.remove();
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="receipt-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-slate-100 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 rounded-t-2xl dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.ledger.receiptTitle}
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

        {/* Scrollable Thermal Paper Preview */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div
            id="thermal-receipt-print-area"
            data-testid="thermal-receipt-card"
            className="mx-auto w-full max-w-[340px] drop-shadow-md"
          >
            <PerforatedEdge />
            <div className="border-x border-slate-300 bg-white px-4 py-4 text-slate-900">
              {/* Shop Header */}
              <div className="text-center">
                {settings.logoUrl && (
                  <img
                    src={settings.logoUrl}
                    alt={shop.name}
                    data-testid="receipt-shop-logo"
                    className="mx-auto mb-2 h-14 w-14 rounded-md border border-slate-200 bg-white object-contain p-0.5"
                  />
                )}
                <div className="font-display text-lg font-bold leading-tight text-slate-900">
                  {shop.name}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-600">
                  {t.categories[shop.category]}
                </div>
                <div className="font-mono-num mt-0.5 text-xs text-slate-600">
                  {t.common.mobile}: {computed.shopMobile}
                </div>
              </div>

              <div className="my-3 border-t border-dashed border-slate-300" />

              {/* Transaction Metadata */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-num font-bold text-slate-900"
                    data-testid="receipt-id"
                  >
                    {t.ledger.receiptIdLabel}: {computed.receiptId}
                  </span>
                  <span
                    data-testid="receipt-mode-badge"
                    className="rounded-sm border border-slate-900 px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-900"
                  >
                    {modeLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.ledger.receiptDateTime}</span>
                  <span className="font-mono-num font-medium text-slate-900">
                    {computed.dateTimeLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.ledger.receiptCashier}</span>
                  <span className="font-medium text-slate-900">{entry.createdByName}</span>
                </div>
                {customerDisplayName && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{t.ledger.receiptCustomer}</span>
                    <span className="font-medium text-slate-900">
                      {customerDisplayName}
                      {customerDisplayMobile ? ` (${customerDisplayMobile})` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="my-3 border-t border-dashed border-slate-300" />

              {/* Itemized Table */}
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="pb-1.5 text-left">{t.ledger.receiptItemCol}</th>
                    <th className="pb-1.5 text-right">{t.ledger.receiptQtyCol}</th>
                    <th className="pb-1.5 text-right">{t.ledger.receiptRateCol}</th>
                    <th className="pb-1.5 text-right">{t.ledger.receiptTotalCol}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-2 pr-2 font-medium text-slate-900">
                      {computed.lineItem.name}
                    </td>
                    <td className="font-mono-num py-2 text-right whitespace-nowrap text-slate-700">
                      {computed.lineItem.qtyLabel}
                    </td>
                    <td className="font-mono-num py-2 text-right whitespace-nowrap text-slate-700">
                      {formatINR(computed.lineItem.ratePaise)}
                    </td>
                    <td className="font-mono-num py-2 text-right font-semibold whitespace-nowrap text-slate-900">
                      {formatINR(computed.lineItem.totalPaise)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="my-2.5 border-t border-dashed border-slate-300" />

              {/* Totals Section */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.ledger.receiptSubtotal}</span>
                  <span className="font-mono-num font-medium text-slate-900">
                    {formatINR(computed.subtotalPaise)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.ledger.receiptDiscountRoundOff}</span>
                  <span className="font-mono-num font-medium text-slate-900">
                    {computed.roundOffPaise === 0
                      ? formatINR(0)
                      : `${computed.roundOffPaise > 0 ? '+' : ''}${formatINR(computed.roundOffPaise)}`}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between border-t border-slate-900 pt-2">
                  <span className="font-display text-sm font-bold text-slate-900">
                    {t.ledger.receiptGrandTotal}
                  </span>
                  <span
                    className="font-mono-num text-lg font-bold text-slate-900"
                    data-testid="receipt-grand-total"
                  >
                    {formatINR(computed.grandTotalPaise)}
                  </span>
                </div>
              </div>

              {/* Credit Udhaar Balance Breakdown */}
              {computed.creditBreakdown && (
                <div
                  data-testid="receipt-credit-breakdown"
                  className="mt-3 space-y-1 border border-slate-900 bg-slate-50 p-2.5 text-xs"
                >
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t.ledger.receiptPrevBalance}</span>
                    <span className="font-mono-num font-medium text-slate-900">
                      {formatINR(computed.creditBreakdown.previousBalancePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      {computed.creditBreakdown.isPayment
                        ? t.ledger.receiptCurrentPayment
                        : t.ledger.receiptCurrentBill}
                    </span>
                    <span className="font-mono-num font-medium text-slate-900">
                      {computed.creditBreakdown.isPayment
                        ? `-${formatINR(computed.creditBreakdown.currentBillPaise)}`
                        : formatINR(computed.creditBreakdown.currentBillPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 font-bold text-slate-900">
                    <span>{t.ledger.receiptTotalDue}</span>
                    <span className="font-mono-num">
                      {formatINR(computed.creditBreakdown.totalOutstandingPaise)}
                    </span>
                  </div>
                </div>
              )}

              <div className="my-3 border-t border-dashed border-slate-300" />

              {/* Footer QR & Bilingual Thank You */}
              <div className="text-center">
                {activeQrSrc ? (
                  <>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                      {t.ledger.receiptPayViaUpi}
                    </div>
                    <img
                      src={activeQrSrc}
                      alt={t.settings.qrTitle}
                      data-testid="receipt-qr-img"
                      className="mx-auto mt-2 h-32 w-32 border border-slate-200 bg-white object-contain p-1"
                    />
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500">{t.ledger.receiptNoQr}</p>
                )}
                {settings.upiId && (
                  <div className="font-mono-num mt-1.5 text-xs font-semibold text-slate-900">
                    UPI: {settings.upiId}
                  </div>
                )}
                <div
                  data-testid="receipt-bilingual-footer"
                  className="mt-3 text-[11px] font-medium text-slate-700"
                >
                  {t.ledger.receiptFooterBilingual}
                </div>
              </div>
            </div>
            <PerforatedEdge flip />
          </div>

          {actionNotice && (
            <div
              role="status"
              data-testid="receipt-action-notice"
              className="mt-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-center text-xs text-teal-900 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
            >
              {actionNotice}
            </div>
          )}
        </div>

        {/* One-Tap Share, Download & Print Actions */}
        <div className="border-t border-slate-200 bg-white px-4 py-3 rounded-b-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={handleShareWhatsapp}
              disabled={busyAction !== null}
              data-testid="receipt-whatsapp-share"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {busyAction === 'share' ? t.ledger.receiptPreparing : t.ledger.receiptShareWhatsapp}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={busyAction !== null}
              data-testid="receipt-download-btn"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {busyAction === 'download' ? t.ledger.receiptPreparing : t.ledger.receiptDownload}
              </span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              data-testid="receipt-print-btn"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span className="truncate">{t.ledger.receiptPrint}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
