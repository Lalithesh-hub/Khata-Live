import React, { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { ApiClientError } from '../lib/api.ts';
import { formatINR, normalizeMobile, rupeesToPaise } from '../shared/money.ts';
import type { CustomerDTO, ShopDTO, ShopSettingsDTO } from '../shared/types.ts';
import CustomerStatementModal from './CustomerStatementModal.tsx';

interface CustomersTabProps {
  customers: CustomerDTO[];
  shop: ShopDTO;
  settings: ShopSettingsDTO;
  onAddCustomer: (payload: {
    name: string;
    mobile: string;
    creditLimitPaise: number | null;
  }) => Promise<void>;
}

export default function CustomersTab({
  customers,
  shop,
  settings,
  onAddCustomer,
}: CustomersTabProps) {
  const { locale, t, formatError } = useI18n();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [creditLimitRupees, setCreditLimitRupees] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<CustomerDTO | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanMobile = normalizeMobile(mobile);
    if (!name.trim() || !/^\d{10}$/.test(cleanMobile)) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }

    const limitPaise =
      creditLimitRupees.trim() === '' ? null : rupeesToPaise(creditLimitRupees);
    setSubmitting(true);
    try {
      await onAddCustomer({
        name: name.trim(),
        mobile: cleanMobile,
        creditLimitPaise: limitPaise,
      });
      setName('');
      setMobile('');
      setCreditLimitRupees('');
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSubmitting(false);
    }
  };

  const buildReminderUrl = (customer: CustomerDTO) => {
    const due = formatINR(customer.balancePaise);
    const msg =
      locale === 'ta'
        ? `வணக்கம் ${customer.name}, ${shop.name} கடையில் உங்கள் நிலுவைத் தொகை ${due}.${
            settings.upiId ? ` யுபிஐ: ${settings.upiId}` : ''
          } நன்றி.`
        : `Hello ${customer.name}, gentle reminder from ${shop.name}: your pending balance is ${due}.${
            settings.upiId ? ` Pay via UPI: ${settings.upiId}` : ''
          } Thank you.`;
    return `https://wa.me/91${customer.mobile}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold tracking-tight">{t.customers.title}</h1>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display mb-4 text-base font-semibold">{t.customers.addTitle}</h2>

        {errorMsg && (
          <div
            role="alert"
            data-testid="customer-error"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-4 sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.name}
            </label>
            <input
              type="text"
              data-testid="customer-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.mobile}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              data-testid="customer-mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.customers.creditLimit} ({t.common.optional})
            </label>
            <input
              type="number"
              min="0"
              step="1"
              data-testid="customer-credit-limit"
              value={creditLimitRupees}
              onChange={(e) => setCreditLimitRupees(e.target.value)}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            data-testid="customer-submit"
            className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? t.common.saving : t.customers.addBtn}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {customers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400" data-testid="customers-empty">
            {t.customers.empty}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="customers-list">
            {customers.map((c) => {
              const isOver =
                c.creditLimitPaise !== null && c.balancePaise > c.creditLimitPaise;
              const statusText = isOver
                ? t.customers.statusOverLimit
                : c.balancePaise > 0
                  ? t.customers.statusDue
                  : t.customers.statusClear;
              const statusColor = isOver
                ? 'text-red-700 dark:text-red-400'
                : c.balancePaise > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-400';

              return (
                <div
                  key={c.id}
                  data-testid={`customer-row-${c.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {c.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num">{c.mobile}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t.customers.creditLimit}:{' '}
                        <span className="font-mono-num">
                          {c.creditLimitPaise !== null ? formatINR(c.creditLimitPaise) : t.customers.noLimit}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${statusColor}`}>{statusText}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.customers.balance}
                      </div>
                      <div
                        data-testid={`customer-balance-${c.id}`}
                        className="font-mono-num text-base font-bold text-slate-900 dark:text-white"
                      >
                        {formatINR(c.balancePaise)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setStatementCustomer(c)}
                        data-testid={`statement-btn-${c.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-teal-700 px-3 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-500 dark:text-teal-300 dark:hover:bg-teal-950/50 whitespace-nowrap"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{t.customers.monthlyStatement}</span>
                      </button>
                      <a
                        href={buildReminderUrl(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`remind-whatsapp-${c.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <span>{t.customers.remindWhatsapp}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {statementCustomer && (
        <CustomerStatementModal
          customer={statementCustomer}
          shop={shop}
          settings={settings}
          onClose={() => setStatementCustomer(null)}
        />
      )}
    </div>
  );
}
