import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Check, Lock, Plus, Unlock, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { formatINR } from '../shared/money.ts';
import type { EntryDTO, ItemDTO, TodayReportDTO, UserRole } from '../shared/types.ts';

const DashboardCoinStack3D = lazy(() => import('./three/DashboardCoinStack3D.tsx'));
const StockShelf3D = lazy(() => import('./three/StockShelf3D.tsx'));

interface DashboardTabProps {
  report: TodayReportDTO | null;
  items: ItemDTO[];
  pendingEntries: EntryDTO[];
  role: UserRole;
  onQuickNewEntry: () => void;
  onSelectStockItem: (itemId: string) => void;
  onApproveEntry: (entryId: string) => Promise<void>;
  onRejectEntry: (entryId: string) => Promise<void>;
}

export default function DashboardTab({
  report,
  items,
  pendingEntries,
  role,
  onQuickNewEntry,
  onSelectStockItem,
  onApproveEntry,
  onRejectEntry,
}: DashboardTabProps) {
  const { locale, t } = useI18n();
  const [mount3D, setMount3D] = useState(false);
  const [force2DShelf, setForce2DShelf] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setMount3D(true), 80);
    return () => window.clearTimeout(id);
  }, []);

  const canApprove = role === 'admin' || role === 'manager';
  const totalSalesStr = formatINR(report?.totalSalesPaise ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {t.dashboard.title}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{report?.date || t.common.today}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              {report?.isDayLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5 text-amber-600" />
                  <span>{t.dashboard.dayLocked}</span>
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{t.dashboard.dayOpen}</span>
                </>
              )}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onQuickNewEntry}
          data-testid="dashboard-new-entry"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{t.dashboard.quickEntry}</span>
        </button>
      </div>

      {/* Hero Total Sales + Coin Stack + 4 Breakdown KPIs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.totalSales}
            </div>
            <div
              data-testid="kpi-total-sales"
              className="font-mono-num mt-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {totalSalesStr}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {t.dashboard.pendingApprovals}:{' '}
                <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                  {report?.pendingCount ?? 0}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.dashboard.lowStock}:{' '}
                <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                  {(report?.lowStockCount ?? 0) + (report?.outOfStockCount ?? 0)}
                </strong>
              </span>
            </div>
          </div>
          {mount3D ? (
            <Suspense
              fallback={
                <div className="h-28 w-28 shrink-0 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950" />
              }
            >
              <DashboardCoinStack3D
                totalSalesPaise={report?.totalSalesPaise ?? 0}
                altText={t.dashboard.coinStackAlt.replace('{amount}', totalSalesStr)}
              />
            </Suspense>
          ) : (
            <div className="h-28 w-28 shrink-0 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950" />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 lg:col-span-7 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.cashSales}
            </div>
            <div
              data-testid="kpi-cash-sales"
              className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
            >
              {formatINR(report?.cashSalesPaise ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.upiSales}
            </div>
            <div
              data-testid="kpi-upi-sales"
              className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
            >
              {formatINR(report?.upiSalesPaise ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.creditSales}
            </div>
            <div
              data-testid="kpi-credit-sales"
              className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
            >
              {formatINR(report?.creditSalesPaise ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.paymentsReceived}
            </div>
            <div
              data-testid="kpi-payments-received"
              className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
            >
              {formatINR(report?.paymentsReceivedPaise ?? 0)}
            </div>
          </div>
        </div>
      </div>

      {/* Restock Spend, Net Cash Flow, Expenses & Expiry Alerts */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.restockSpend}
          </div>
          <div
            data-testid="kpi-restock-spend"
            className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
          >
            {formatINR(report?.restockSpendPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.netCashFlow}
          </div>
          <div
            data-testid="kpi-net-cash-flow"
            className={`font-mono-num mt-2 text-xl font-bold ${
              (report?.netCashFlowPaise ?? 0) >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatINR(report?.netCashFlowPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.todayExpenses}
          </div>
          <div
            data-testid="kpi-expenses"
            className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-white"
          >
            {formatINR(report?.expensesPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.expiringAlerts}
          </div>
          <div
            data-testid="kpi-expiring-alerts"
            className={`font-mono-num mt-2 text-xl font-bold ${
              (report?.expiredCount ?? 0) > 0
                ? 'text-red-700 dark:text-red-400'
                : (report?.expiringSoonCount ?? 0) > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-slate-900 dark:text-white'
            }`}
          >
            {(report?.expiringSoonCount ?? 0) + (report?.expiredCount ?? 0)}
          </div>
        </div>
      </div>

      {/* Automatic Daily Sales, Net Sales & Weekly/Monthly Revenue Breakdown */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.grossSales}
          </div>
          <div
            data-testid="kpi-gross-sales"
            className="font-mono-num mt-2 text-lg font-bold text-slate-900 dark:text-white"
          >
            {formatINR(report?.totalGrossSalesPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.netSales}
          </div>
          <div
            data-testid="kpi-net-sales"
            className="font-mono-num mt-2 text-lg font-bold text-teal-700 dark:text-teal-300"
          >
            {formatINR(report?.netSalesPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.gpaySales}
          </div>
          <div
            data-testid="kpi-gpay-sales"
            className="font-mono-num mt-2 text-lg font-bold text-slate-900 dark:text-white"
          >
            {formatINR(report?.gpaySalesPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.otherDigitalSales}
          </div>
          <div
            data-testid="kpi-other-digital-sales"
            className="font-mono-num mt-2 text-lg font-bold text-slate-900 dark:text-white"
          >
            {formatINR(report?.otherDigitalSalesPaise ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.transactionCount}
          </div>
          <div
            data-testid="kpi-transaction-count"
            className="font-mono-num mt-2 text-lg font-bold text-slate-900 dark:text-white"
          >
            {report?.transactionCount ?? 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.weeklySales} / {t.dashboard.monthlySales}
          </div>
          <div className="font-mono-num mt-2 text-sm font-bold text-slate-900 dark:text-white">
            {formatINR(report?.weeklySalesPaise ?? 0)} · {formatINR(report?.monthlySalesPaise ?? 0)}
          </div>
        </div>
      </div>

      {/* 3D Stock Shelf */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">{t.dashboard.shelfTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.shelfHint}</p>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setForce2DShelf((v) => !v)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {force2DShelf ? t.common.view3d : t.common.view2d}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.dashboard.shelfEmpty}
          </p>
        ) : force2DShelf ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStockItem(item.id)}
                className="flex min-h-[44px] flex-col justify-between rounded-lg border border-slate-200 p-3 text-left hover:border-teal-600 dark:border-slate-700"
              >
                <span className="truncate text-xs font-medium">
                  {locale === 'ta' ? item.nameTa : item.nameEn}
                </span>
                <span className="font-mono-num mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {item.stock} {item.unit} · {t.stock.statuses[item.status]}
                </span>
                {(item.expiryStatus === 'expiring_soon' || item.expiryStatus === 'expired') && (
                  <span
                    className={`mt-1 text-[11px] font-semibold ${
                      item.expiryStatus === 'expired'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.expiryStatus === 'expired' ? t.stock.expired : t.stock.expiringSoon}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : mount3D ? (
          <Suspense
            fallback={
              <div className="h-64 w-full rounded-xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-950" />
            }
          >
            <StockShelf3D
              items={items}
              mode="stock"
              locale={locale}
              altText={t.dashboard.shelfAlt.replace('{count}', String(items.length))}
              onSelectItem={onSelectStockItem}
            />
          </Suspense>
        ) : (
          <div className="h-64 w-full rounded-xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-950" />
        )}
      </section>

      {/* Pending Credit Approvals */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold">
          {t.dashboard.pendingApprovals}
        </h2>
        {pendingEntries.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            {t.dashboard.noPending}
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {entry.customerName || '-'} · {formatINR(entry.amountPaise)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {entry.itemNameSnapshot ? `${entry.itemNameSnapshot} × ${entry.qty}` : t.ledger.types[entry.type]}
                    {' · '}
                    {entry.createdByName}
                  </div>
                </div>
                {canApprove ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onApproveEntry(entry.id)}
                      data-testid={`approve-${entry.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <Check className="h-4 w-4" />
                      <span>{t.dashboard.approve}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectEntry(entry.id)}
                      data-testid={`reject-${entry.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/50"
                    >
                      <X className="h-4 w-4" />
                      <span>{t.dashboard.reject}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {t.ledger.statuses.pending}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
