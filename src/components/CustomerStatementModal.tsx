import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { formatINR } from '../shared/money.ts';
import { buildUpiPaymentUri } from '../shared/receipt.ts';
import { generateUpiQrDataUrl } from '../lib/receiptPng.ts';
import { renderCustomerStatementPng } from '../lib/statementPng.ts';
import type {
  CustomerDTO,
  CustomerStatementDTO,
  ShopDTO,
  ShopSettingsDTO,
} from '../shared/types.ts';

interface CustomerStatementModalProps {
  customer: CustomerDTO;
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  onClose: () => void;
}

function PerforatedEdge({ flip = false }: { flip?: boolean }) {
  const points: string[] = [];
  const step = 12;
  const count = 28;
  if (!flip) {
    points.push('0,8');
    for (let i = 0; i < count; i++) {
      points.push(`${i * step + step / 2},0`);
      points.push(`${(i + 1) * step},8`);
    }
  } else {
    points.push('0,0');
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
      <polyline points={points.join(' ')} fill="none" stroke="#cbd5e1" strokeWidth="1" />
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

export default function CustomerStatementModal({
  customer,
  shop,
  settings,
  onClose,
}: CustomerStatementModalProps) {
  const { locale, t, formatError } = useI18n();
  const [statement, setStatement] = useState<CustomerStatementDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    apiFetch<CustomerStatementDTO>(`/api/customers/${customer.id}/statement`)
      .then((res) => {
        if (!cancelled) setStatement(res);
      })
      .catch((err) => {
        if (!cancelled) {
          if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
          else setErrorMsg(t.errors.ERR_INTERNAL);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  useEffect(() => {
    let cancelled = false;
    const duePaise = statement?.closingBalancePaise ?? customer.balancePaise;
    if (!settings.qrUrl && settings.upiId.trim() && duePaise > 0) {
      const uri = buildUpiPaymentUri({
        upiId: settings.upiId,
        shopName: shop.name,
        amountPaise: duePaise,
        receiptId: `STMT-${customer.mobile.slice(-4)}`,
      });
      generateUpiQrDataUrl(uri)
        .then((url) => {
          if (!cancelled) setGeneratedQrDataUrl(url);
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
  }, [settings.qrUrl, settings.upiId, shop.name, customer.mobile, customer.balancePaise, statement]);

  const activeQrSrc = settings.qrUrl || generatedQrDataUrl || null;
  const shopMobile = settings.whatsapp || shop.ownerMobile;
  const safeSlug = customer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || 'customer';
  const fileName = `khata-statement-${safeSlug}.png`;

  const buildPngBlob = async (): Promise<Blob> => {
    if (!statement) throw new Error('statement_not_loaded');
    return renderCustomerStatementPng({
      shopName: shop.name,
      shopMobile,
      upiId: settings.upiId.trim(),
      logoUrl: settings.logoUrl,
      qrSrc: activeQrSrc,
      locale,
      statement,
      labels: {
        title: t.customers.statementTitle,
        categoryLabel: t.categories[shop.category],
        mobileLabel: t.common.mobile,
        customerLabel: t.ledger.receiptCustomer,
        periodLabel: t.customers.statementPeriod,
        openingLabel: t.customers.statementOpening,
        totalBilledLabel: t.customers.statementTotalBilled,
        totalPaidLabel: t.customers.statementTotalPaid,
        closingLabel: t.customers.statementClosing,
        dateCol: t.customers.statementDateCol,
        descCol: t.customers.statementDescCol,
        debitCol: t.customers.statementDebitCol,
        creditCol: t.customers.statementCreditCol,
        balCol: t.customers.statementBalCol,
        emptyLabel: t.customers.statementEmpty,
        scanToPayLabel: t.ledger.receiptPayViaUpi,
        footerBilingual: t.ledger.receiptFooterBilingual,
        creditSaleLabel: t.ledger.types.credit_sale,
        paymentLabel: t.ledger.types.payment_received,
        returnLabel: t.ledger.types.sale_return,
      },
    });
  };

  const handleDownload = async () => {
    if (!statement) return;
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
    if (!statement) return;
    setActionNotice(null);
    setBusyAction('share');
    try {
      const blob = await buildPngBlob();
      const file = new File([blob], fileName, { type: 'image/png' });
      const caption =
        locale === 'ta'
          ? `${shop.name} · ${customer.name} (${statement.startDate} - ${statement.endDate}) · நிலுவை: ${formatINR(statement.closingBalancePaise)}`
          : `${shop.name} · Statement for ${customer.name} (${statement.startDate} to ${statement.endDate}) · Balance due: ${formatINR(statement.closingBalancePaise)}`;

      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        try {
          await nav.share({
            files: [file],
            title: `${shop.name} · ${customer.name}`,
            text: caption,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      triggerBlobDownload(blob, fileName);
      setActionNotice(t.customers.statementDownloadedNotice);
      const waLink = document.createElement('a');
      waLink.href = `https://wa.me/91${customer.mobile}?text=${encodeURIComponent(caption)}`;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      document.body.appendChild(waLink);
      waLink.click();
      waLink.remove();
    } finally {
      setBusyAction(null);
    }
  };

  const formatTxDescription = (tx: CustomerStatementDTO['transactions'][number]) => {
    if (tx.itemNameSnapshot) {
      const parts = tx.itemNameSnapshot.split(' / ');
      const itemTitle =
        parts.length === 2 ? (locale === 'ta' ? parts[1] : parts[0]).trim() : tx.itemNameSnapshot;
      return tx.qty ? `${itemTitle} × ${tx.qty}` : itemTitle;
    }
    const baseLabel = t.ledger.types[tx.type];
    return tx.note ? `${baseLabel} · ${tx.note}` : baseLabel;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="statement-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-slate-100 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.customers.statementTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            data-testid="statement-close-btn"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-600 dark:text-slate-300">
              {t.common.loading}
            </div>
          ) : errorMsg ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          ) : statement ? (
            <div data-testid="statement-card" className="mx-auto w-full max-w-[420px] drop-shadow-md">
              <PerforatedEdge />
              <div className="border-x border-slate-300 bg-white px-4 py-4 text-slate-900">
                {/* Header */}
                <div className="text-center">
                  {settings.logoUrl && (
                    <img
                      src={settings.logoUrl}
                      alt={shop.name}
                      className="mx-auto mb-2 h-12 w-12 rounded-md border border-slate-200 bg-white object-contain p-0.5"
                    />
                  )}
                  <div className="font-display text-lg font-bold leading-tight text-slate-900">
                    {shop.name}
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-slate-600">
                    {t.categories[shop.category]}
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-slate-600">
                    {t.common.mobile}: {shopMobile}
                  </div>
                </div>

                <div className="my-3 border-t border-dashed border-slate-300" />

                <div className="text-center text-xs font-bold uppercase tracking-wider text-slate-900">
                  {t.customers.statementTitle}
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{t.ledger.receiptCustomer}</span>
                    <span className="font-semibold text-slate-900">
                      {statement.customer.name} ({statement.customer.mobile})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{t.customers.statementPeriod}</span>
                    <span className="font-mono-num font-medium text-slate-900" data-testid="statement-period">
                      {statement.startDate} → {statement.endDate}
                    </span>
                  </div>
                </div>

                {/* Opening / Billed / Paid / Closing Box */}
                <div className="mt-3 space-y-1.5 border border-slate-900 bg-slate-50 p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t.customers.statementOpening}</span>
                    <span className="font-mono-num font-semibold text-slate-900" data-testid="statement-opening">
                      {formatINR(statement.openingBalancePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t.customers.statementTotalBilled}</span>
                    <span className="font-mono-num font-medium text-slate-900">
                      +{formatINR(statement.totalDebitsPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t.customers.statementTotalPaid}</span>
                    <span className="font-mono-num font-medium text-emerald-700">
                      -{formatINR(statement.totalCreditsPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-1.5 font-bold text-slate-900">
                    <span>{t.customers.statementClosing}</span>
                    <span className="font-mono-num text-sm" data-testid="statement-closing">
                      {formatINR(statement.closingBalancePaise)}
                    </span>
                  </div>
                </div>

                {/* Transactions Table */}
                <div className="mt-3">
                  <table className="w-full text-[11px]" data-testid="statement-table">
                    <thead>
                      <tr className="border-b border-slate-300 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="pb-1.5 text-left">{t.customers.statementDateCol}</th>
                        <th className="pb-1.5 text-left">{t.customers.statementDescCol}</th>
                        <th className="pb-1.5 text-right">{t.customers.statementDebitCol}</th>
                        <th className="pb-1.5 text-right">{t.customers.statementCreditCol}</th>
                        <th className="pb-1.5 text-right">{t.customers.statementBalCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statement.transactions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-xs text-slate-500">
                            {t.customers.statementEmpty}
                          </td>
                        </tr>
                      ) : (
                        statement.transactions.map((tx) => (
                          <tr key={tx.entryId} className="border-b border-slate-100 last:border-b-0">
                            <td className="font-mono-num py-1.5 pr-1 whitespace-nowrap text-slate-600">
                              {tx.date.slice(5)}
                            </td>
                            <td className="py-1.5 pr-2 font-medium text-slate-900">
                              {formatTxDescription(tx)}
                            </td>
                            <td className="font-mono-num py-1.5 text-right whitespace-nowrap text-slate-900">
                              {tx.balanceDeltaPaise > 0 ? formatINR(tx.amountPaise) : '-'}
                            </td>
                            <td className="font-mono-num py-1.5 text-right whitespace-nowrap text-emerald-700">
                              {tx.balanceDeltaPaise < 0 ? formatINR(tx.amountPaise) : '-'}
                            </td>
                            <td className="font-mono-num py-1.5 text-right font-semibold whitespace-nowrap text-slate-900">
                              {formatINR(tx.runningBalancePaise)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="my-3 border-t border-dashed border-slate-300" />

                <div className="text-center">
                  {activeQrSrc && (
                    <>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                        {t.ledger.receiptPayViaUpi}
                      </div>
                      <img
                        src={activeQrSrc}
                        alt={t.settings.qrTitle}
                        className="mx-auto mt-2 h-28 w-28 border border-slate-200 bg-white object-contain p-1"
                      />
                    </>
                  )}
                  {settings.upiId && (
                    <div className="font-mono-num mt-1.5 text-xs font-semibold text-slate-900">
                      UPI: {settings.upiId}
                    </div>
                  )}
                  <div className="mt-2.5 text-[11px] font-medium text-slate-700">
                    {t.ledger.receiptFooterBilingual}
                  </div>
                </div>
              </div>
              <PerforatedEdge flip />
            </div>
          ) : null}

          {actionNotice && (
            <div
              role="status"
              data-testid="statement-action-notice"
              className="mt-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-center text-xs text-teal-900 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
            >
              {actionNotice}
            </div>
          )}
        </div>

        <div className="rounded-b-2xl border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleShareWhatsapp}
              disabled={loading || !statement || busyAction !== null}
              data-testid="statement-whatsapp-share"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4 shrink-0" />
              <span>
                {busyAction === 'share'
                  ? t.ledger.receiptPreparing
                  : t.customers.statementShareWhatsapp}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || !statement || busyAction !== null}
              data-testid="statement-download-btn"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>
                {busyAction === 'download'
                  ? t.ledger.receiptPreparing
                  : t.customers.statementDownload}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
