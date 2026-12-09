import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sun,
  Truck,
  Users,
  UserCog,
} from 'lucide-react';
import { I18nProvider, useI18n } from './i18n/index.tsx';
import { apiFetch, ApiClientError } from './lib/api.ts';
import { testConnection } from './lib/firebase.ts';
import {
  enqueueOfflineEntry,
  getQueuedEntries,
  removeQueuedEntry,
} from './lib/offlineQueue.ts';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWA.ts';
import type {
  CustomerDTO,
  EntryDTO,
  EntryType,
  ExpenseCategory,
  ItemDTO,
  PaymentOutMode,
  ShopDTO,
  ShopSettingsDTO,
  TodayReportDTO,
  UserDTO,
  UserRole,
} from './shared/types.ts';
import AuthScreen from './components/AuthScreen.tsx';
import InsightsPanel from './components/InsightsPanel.tsx';
import NotificationPrompt from './components/NotificationPrompt.tsx';
import { syncPushSubscription, removePushSubscription } from './lib/push.ts';

const DashboardTab = lazy(() => import('./components/DashboardTab.tsx'));
const LedgerTab = lazy(() => import('./components/LedgerTab.tsx'));
const TransactionsTab = lazy(() => import('./components/TransactionsTab.tsx'));
const CustomersTab = lazy(() => import('./components/CustomersTab.tsx'));
const StockTab = lazy(() => import('./components/StockTab.tsx'));
const RestockTab = lazy(() => import('./components/RestockTab.tsx'));
const DayEndTab = lazy(() => import('./components/DayEndTab.tsx'));
const TeamTab = lazy(() => import('./components/TeamTab.tsx'));
const SettingsTab = lazy(() => import('./components/SettingsTab.tsx'));
const ShopVoiceAgent = lazy(() => import('./components/ShopVoiceAgent.tsx'));

type TabId =
  | 'dashboard'
  | 'ledger'
  | 'transactions'
  | 'customers'
  | 'stock'
  | 'restock'
  | 'day-end'
  | 'team'
  | 'settings';

const VALID_TABS: TabId[] = [
  'dashboard',
  'ledger',
  'transactions',
  'customers',
  'stock',
  'restock',
  'day-end',
  'team',
  'settings',
];

function getTabFromLocation(): TabId {
  if (typeof window === 'undefined') return 'dashboard';
  const pathPart = window.location.pathname.replace(/^\/+|\/+$/g, '');
  if (VALID_TABS.includes(pathPart as TabId)) {
    return pathPart as TabId;
  }
  const params = new URLSearchParams(window.location.search);
  const queryTab = params.get('tab');
  if (queryTab && VALID_TABS.includes(queryTab as TabId)) {
    return queryTab as TabId;
  }
  return 'dashboard';
}

function isTabAllowed(tab: TabId, role: UserRole): boolean {
  if (tab === 'team' || tab === 'settings') {
    return role === 'admin';
  }
  if (tab === 'restock' || tab === 'day-end') {
    return role === 'admin' || role === 'manager';
  }
  return true;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
            <h1 className="font-display text-lg font-bold">Khata Live</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Something went wrong rendering this screen. Please reload to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-[44px] rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function KhataShell() {
  const { locale, setLocale, t } = useI18n();
  const isOnline = useOnlineStatus();
  const { isInstallable, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('khata_theme') === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    window.localStorage.setItem('khata_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    void testConnection();
  }, []);

  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserDTO | null>(null);
  const [shop, setShop] = useState<ShopDTO | null>(null);
  const [shops, setShops] = useState<ShopDTO[]>([]);
  const [settings, setSettings] = useState<ShopSettingsDTO | null>(null);

  const [items, setItems] = useState<ItemDTO[]>([]);
  const [customers, setCustomers] = useState<CustomerDTO[]>([]);
  const [entries, setEntries] = useState<EntryDTO[]>([]);
  const [report, setReport] = useState<TodayReportDTO | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>(getTabFromLocation);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const navigateTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    const nextUrl = `/${tab}`;
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({ tab }, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(getTabFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshData = useCallback(async () => {
    const [reportRes, itemsRes, customersRes, entriesRes, settingsRes] = await Promise.all([
      apiFetch<TodayReportDTO>('/api/reports/today'),
      apiFetch<{ items: ItemDTO[] }>('/api/items'),
      apiFetch<{ customers: CustomerDTO[] }>('/api/customers'),
      apiFetch<{ entries: EntryDTO[] }>('/api/entries'),
      apiFetch<{ settings: ShopSettingsDTO }>('/api/settings'),
    ]);
    setReport(reportRes);
    setItems(itemsRes.items);
    setCustomers(customersRes.customers);
    setEntries(entriesRes.entries);
    setSettings(settingsRes.settings);
  }, []);

  useEffect(() => {
    if (user?.id) void syncPushSubscription();
  }, [user?.id, user?.shopId]);

  const loadSession = useCallback(async () => {
    setBooting(true);
    try {
      const me = await apiFetch<{
        user: UserDTO;
        shop: ShopDTO;
        shops: ShopDTO[];
        settings: ShopSettingsDTO;
      }>('/api/auth/me');
      setUser(me.user);
      setShop(me.shop);
      setShops(me.shops);
      setSettings(me.settings);
      setQueuedCount(getQueuedEntries(me.shop.id).length);
      await refreshData();
    } catch {
      setUser(null);
      setShop(null);
      setShops([]);
      setSettings(null);
    } finally {
      setBooting(false);
    }
  }, [refreshData]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const flushOfflineQueue = useCallback(async () => {
    if (!shop || !isOnline || syncingQueue) return;
    const queued = getQueuedEntries(shop.id);
    if (queued.length === 0) {
      setQueuedCount(0);
      return;
    }
    setSyncingQueue(true);
    try {
      for (const item of queued) {
        try {
          await apiFetch('/api/entries', {
            method: 'POST',
            body: JSON.stringify({
              type: item.type,
              customerId: item.customerId,
              itemId: item.itemId,
              qty: item.qty,
              amountPaise: item.amountPaise,
              note: item.note,
              date: item.date,
              ...(item.paymentMode ? { paymentMode: item.paymentMode } : {}),
              ...(item.expenseCategory ? { expenseCategory: item.expenseCategory } : {}),
            }),
          });
          removeQueuedEntry(item.localId);
        } catch (err) {
          if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
            removeQueuedEntry(item.localId);
          } else {
            break;
          }
        }
      }
      setQueuedCount(getQueuedEntries(shop.id).length);
      await refreshData();
    } finally {
      setSyncingQueue(false);
    }
  }, [isOnline, refreshData, shop, syncingQueue]);

  useEffect(() => {
    if (isOnline && shop && queuedCount > 0) {
      void flushOfflineQueue();
    }
  }, [flushOfflineQueue, isOnline, queuedCount, shop]);

  const handleAuthenticated = async () => {
    setActiveTab(getTabFromLocation());
    await loadSession();
  };

  const handleSignOut = async () => {
    await removePushSubscription().catch(() => undefined);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setShop(null);
      setShops([]);
      setSettings(null);
      setItems([]);
      setCustomers([]);
      setEntries([]);
      setReport(null);
      window.history.replaceState(null, '', '/');
      setActiveTab('dashboard');
    }
  };

  const handleCreateEntry = async (payload: {
    type: EntryType;
    customerId: string | null;
    itemId: string | null;
    qty: number | null;
    amountPaise: number;
    note: string | null;
    date: string;
    paymentMode?: PaymentOutMode | null;
    expenseCategory?: ExpenseCategory | null;
  }) => {
    if (!shop) return;
    if (!isOnline) {
      enqueueOfflineEntry({ shopId: shop.id, ...payload });
      setQueuedCount(getQueuedEntries(shop.id).length);
      return;
    }
    try {
      await apiFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshData();
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      enqueueOfflineEntry({ shopId: shop.id, ...payload });
      setQueuedCount(getQueuedEntries(shop.id).length);
    }
  };

  const handleApprove = async (id: string) => {
    const before = entries.find((e) => e.id === id)?.status;
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, status: 'approved' } : e)));
    try {
      await apiFetch(`/api/entries/${id}/approve`, { method: 'POST' });
    } catch (err) {
      if (before) setEntries((list) => list.map((e) => (e.id === id ? { ...e, status: before } : e)));
      throw err;
    }
    await refreshData();
  };

  const handleReject = async (id: string) => {
    const before = entries.find((e) => e.id === id)?.status;
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, status: 'rejected' } : e)));
    try {
      await apiFetch(`/api/entries/${id}/reject`, { method: 'POST' });
    } catch (err) {
      if (before) setEntries((list) => list.map((e) => (e.id === id ? { ...e, status: before } : e)));
      throw err;
    }
    await refreshData();
  };

  const handleReverse = async (id: string) => {
    await apiFetch(`/api/entries/${id}/reverse`, { method: 'POST' });
    await refreshData();
  };

  const handleAddCustomer = async (payload: {
    name: string;
    mobile: string;
    creditLimitPaise: number | null;
  }) => {
    await apiFetch('/api/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshData();
  };

  const handleAddItem = async (payload: {
    nameEn: string;
    nameTa: string;
    unit: string;
    pricePaise: number | null;
    stock: number;
    alertLevel: number;
    batchNumber?: string | null;
    expiryDate?: string | null;
  }) => {
    await apiFetch('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshData();
  };

  const handleUpdateItem = async (
    id: string,
    payload: {
      pricePaise?: number | null;
      stock?: number;
      alertLevel?: number;
      batchNumber?: string | null;
      expiryDate?: string | null;
    },
  ) => {
    await apiFetch(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await refreshData();
  };

  const handleDeleteItem = async (id: string) => {
    const removed = items.find((i) => i.id === id);
    setItems((list) => list.filter((i) => i.id !== id));
    try {
      await apiFetch(`/api/items/${id}`, { method: 'DELETE' });
    } catch (err) {
      if (removed) setItems((list) => [...list, removed]);
      throw err;
    }
    await refreshData();
  };

  const navItems = useMemo(() => {
    if (!user) return [];
    const all: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
      { id: 'ledger', label: t.nav.ledger, icon: BookOpen },
      { id: 'transactions', label: t.nav.transactions, icon: ArrowLeftRight },
      { id: 'customers', label: t.nav.customers, icon: Users },
      { id: 'stock', label: t.nav.stock, icon: Package },
      { id: 'restock', label: t.nav.restock, icon: Truck },
      { id: 'day-end', label: t.nav.dayEnd, icon: CalendarCheck },
      { id: 'team', label: t.nav.team, icon: UserCog },
      { id: 'settings', label: t.nav.settings, icon: Settings },
    ];
    return all.filter((item) => isTabAllowed(item.id, user.role));
  }, [t.nav, user]);

  const pendingEntries = useMemo(
    () => entries.filter((e) => e.status === 'pending'),
    [entries],
  );

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-[#090D16] dark:text-slate-300">
        <span className="text-sm font-medium">{t.common.loading}</span>
      </div>
    );
  }

  if (!user || !shop || !settings) {
    return (
      <AuthScreen
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const allowedCurrentTab = isTabAllowed(activeTab, user.role);

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 p-5 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
              <div className="min-w-0">
                <div className="font-display truncate text-base font-bold tracking-tight">
                  {t.appName}
                </div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {shop.name}
                </div>
              </div>
            </div>
            {shops.length > 1 && (
              <select
                aria-label={t.settings.switchShopLabel}
                value={shop.id}
                onChange={async (e) => {
                  await apiFetch('/api/auth/switch-shop', {
                    method: 'POST',
                    body: JSON.stringify({ shopId: e.target.value }),
                  });
                  await loadSession();
                }}
                className="mt-3 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id}`}
                  onClick={() => navigateTab(item.id)}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 px-1">
              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {user.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t.roles[user.role]} · <span className="font-mono-num">{user.mobile}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              data-testid="sign-out-btn"
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.common.signOut}</span>
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-2 lg:hidden">
              <img src="/icon.svg" alt="" className="h-7 w-7 shrink-0 rounded-md" />
              <div className="min-w-0">
                <div className="font-display truncate text-sm font-bold">{shop.name}</div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user.name} · {t.roles[user.role]}
                </div>
              </div>
            </div>
            <div className="hidden text-sm font-medium text-slate-500 lg:block dark:text-slate-400">
              {t.categories[shop.category]}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="min-h-[40px] rounded-lg border border-teal-700 px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-300 whitespace-nowrap"
                >
                  {t.common.installApp}
                </button>
              )}
              {!isInstallable && isIOS && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 whitespace-nowrap"
                >
                  {t.common.installIOS}
                </button>
              )}

              <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  data-testid="lang-en"
                  className={`min-h-[36px] rounded-md px-2.5 text-xs font-medium whitespace-nowrap ${
                    locale === 'en'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('ta')}
                  data-testid="lang-ta"
                  className={`min-h-[36px] rounded-md px-2.5 text-xs font-medium whitespace-nowrap ${
                    locale === 'ta'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  தமிழ்
                </button>
              </div>

              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                aria-label={dark ? t.common.lightMode : t.common.darkMode}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                aria-label={t.common.signOut}
                data-testid="mobile-sign-out"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Offline & Sync Banner */}
          {(!isOnline || queuedCount > 0) && (
            <div
              role="status"
              data-testid="offline-banner"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950 sm:px-6 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <span>
                {t.common.offlineBanner}{' '}
                {queuedCount > 0 && `(${t.common.queuedCount.replace('{count}', String(queuedCount))})`}
              </span>
              {isOnline && queuedCount > 0 && (
                <button
                  type="button"
                  onClick={() => void flushOfflineQueue()}
                  disabled={syncingQueue}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-amber-900 px-3 py-1 text-xs font-semibold text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t.common.syncNow}</span>
                </button>
              )}
            </div>
          )}

          {/* Content Area */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-10">
            {!allowedCurrentTab ? (
              <div
                role="alert"
                data-testid="role-forbidden-banner"
                className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
              >
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="font-semibold">{t.errors.ERR_FORBIDDEN}</div>
                  <button
                    type="button"
                    onClick={() => navigateTab('dashboard')}
                    className="mt-3 min-h-[40px] rounded-lg bg-red-800 px-4 py-2 text-xs font-semibold text-white hover:bg-red-900"
                  >
                    {t.nav.dashboard}
                  </button>
                </div>
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex min-h-[240px] items-center justify-center text-sm font-medium text-slate-500 dark:text-slate-400">
                    {t.common.loading}
                  </div>
                }
              >
                {activeTab === 'dashboard' && (
                  <>
                  <DashboardTab
                    report={report}
                    items={items}
                    pendingEntries={pendingEntries}
                    role={user.role}
                    onQuickNewEntry={() => navigateTab('ledger')}
                    onSelectStockItem={(id) => {
                      setHighlightedItemId(id);
                      navigateTab('stock');
                    }}
                    onApproveEntry={handleApprove}
                    onRejectEntry={handleReject}
                  />
                  {user.role !== 'cashier' && <InsightsPanel locale={locale} />}
                  </>
                )}
                {activeTab === 'ledger' && (
                  <LedgerTab
                    entries={entries}
                    items={items}
                    customers={customers}
                    shop={shop}
                    settings={settings}
                    role={user.role}
                    isDayLocked={Boolean(report?.isDayLocked)}
                    isOnline={isOnline}
                    onCreateEntry={handleCreateEntry}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onReverse={handleReverse}
                    onEntryReturned={refreshData}
                  />
                )}
                {activeTab === 'transactions' && (
                  <TransactionsTab role={user.role} onDataChanged={refreshData} />
                )}
                {activeTab === 'customers' && (
                  <CustomersTab
                    customers={customers}
                    shop={shop}
                    settings={settings}
                    onAddCustomer={handleAddCustomer}
                  />
                )}
                {activeTab === 'stock' && (
                  <StockTab
                    items={items}
                    role={user.role}
                    highlightedItemId={highlightedItemId}
                    onAddItem={handleAddItem}
                    onUpdateItem={handleUpdateItem}
                    onDeleteItem={handleDeleteItem}
                  />
                )}
                {activeTab === 'restock' && (
                  <RestockTab
                    items={items}
                    shop={shop}
                    settings={settings}
                    role={user.role}
                    onGoToSettings={() => navigateTab('settings')}
                    onPurchaseRecorded={refreshData}
                  />
                )}
                {activeTab === 'day-end' && (
                  <DayEndTab onDayLocked={() => void refreshData()} />
                )}
                {activeTab === 'team' && <TeamTab currentUserId={user.id} />}
                {activeTab === 'settings' && (
                  <SettingsTab
                    shop={shop}
                    shops={shops}
                    settings={settings}
                    onSettingsUpdated={setSettings}
                    onShopSwitched={loadSession}
                  />
                )}
              </Suspense>
            )}
          </main>
          <NotificationPrompt locale={locale} />
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 flex items-center overflow-x-auto border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => navigateTab(item.id)}
              className={`flex min-h-[56px] min-w-[74px] flex-1 flex-col items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                active
                  ? 'text-teal-700 dark:text-teal-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <Suspense fallback={null}>
        <ShopVoiceAgent
          items={items}
          customers={customers}
          isDayLocked={Boolean(report?.isDayLocked)}
          onCreateEntry={handleCreateEntry}
          onAddCustomer={handleAddCustomer}
          onNavigate={navigateTab}
        />
      </Suspense>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold">{t.common.installIOS}</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {t.common.installIOSGuide}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 min-h-[44px] w-full rounded-lg bg-slate-100 py-2 text-sm font-medium text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-white"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <KhataShell />
      </I18nProvider>
    </ErrorBoundary>
  );
}
