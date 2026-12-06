import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Moon, Sun, X } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { normalizeMobile, sanitizePastedPin } from '../shared/money.ts';
import { STARTER_INVENTORY, type StarterItemTemplate } from '../shared/starterInventory.ts';
import type { ShopCategory, ShopDTO, UserDTO } from '../shared/types.ts';
import { usePWAInstall } from '../hooks/usePWA.ts';

const AuthHero3D = lazy(() => import('./three/AuthHero3D.tsx'));

interface AuthScreenProps {
  dark: boolean;
  onToggleDark: () => void;
  onAuthenticated: (user: UserDTO, shop: ShopDTO) => void;
}

const CATEGORIES: ShopCategory[] = ['grocery', 'tailoring', 'hardware', 'pharmacy', 'other'];

export default function AuthScreen({
  dark,
  onToggleDark,
  onAuthenticated,
}: AuthScreenProps) {
  const { locale, setLocale, t, formatError } = useI18n();
  const { isInstallable, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [mount3D, setMount3D] = useState(false);

  // Sign in state
  const [loginMobile, setLoginMobile] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // Sign up state
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [signupMobile, setSignupMobile] = useState('');
  const [signupPin, setSignupPin] = useState('');
  const [category, setCategory] = useState<ShopCategory>('grocery');
  const [starterItems, setStarterItems] = useState<StarterItemTemplate[]>(
    () => [...STARTER_INVENTORY.grocery],
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setMount3D(true), 120);
    return () => window.clearTimeout(id);
  }, []);

  const handleCategoryChange = (nextCat: ShopCategory) => {
    setCategory(nextCat);
    setStarterItems([...STARTER_INVENTORY[nextCat]]);
  };

  const removeStarterItem = (key: string) => {
    setStarterItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handlePinInputChange = (
    val: string,
    setter: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    if (/[^0-9]/.test(val)) {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
      return;
    }
    setErrorMsg(null);
    setter(val.slice(0, 4));
  };

  const handlePinPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    e.preventDefault();
    const raw = e.clipboardData.getData('text');
    const clean = sanitizePastedPin(raw);
    if (clean.length === 4) {
      setErrorMsg(null);
      setter(clean);
    } else {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const mobile = normalizeMobile(loginMobile);
    if (!/^\d{10}$/.test(mobile)) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }
    if (!/^\d{4}$/.test(loginPin)) {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: UserDTO; shop: ShopDTO }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ mobile, pin: loginPin }),
      });
      onAuthenticated(res.user, res.shop);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'ERR_ACCOUNT_LOCKED' && typeof err.extra.retryAfterSeconds === 'number') {
          setErrorMsg(
            t.auth.lockedMessage.replace('{seconds}', String(err.extra.retryAfterSeconds)),
          );
        } else if (
          err.code === 'ERR_INVALID_CREDENTIALS' &&
          typeof err.extra.attemptsRemaining === 'number'
        ) {
          setErrorMsg(
            t.auth.attemptsLeft.replace('{count}', String(err.extra.attemptsRemaining)),
          );
        } else {
          setErrorMsg(formatError(err.code));
        }
      } else {
        setErrorMsg(t.errors.ERR_INTERNAL);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const mobile = normalizeMobile(signupMobile);
    if (shopName.trim().length < 2 || ownerName.trim().length < 2 || !/^\d{10}$/.test(mobile)) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }
    if (!/^\d{4}$/.test(signupPin)) {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: UserDTO; shop: ShopDTO }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          shopName: shopName.trim(),
          ownerName: ownerName.trim(),
          mobile,
          pin: signupPin,
          category,
          starterItems: starterItems.map((it) => ({
            nameEn: it.nameEn,
            nameTa: it.nameTa,
            unit: it.unit,
          })),
        }),
      });
      onAuthenticated(res.user, res.shop);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(formatError(err.code));
      } else {
        setErrorMsg(t.errors.ERR_INTERNAL);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 sm:px-6 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            {t.appName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isInstallable && (
            <button
              type="button"
              onClick={install}
              className="min-h-[44px] rounded-lg border border-teal-700 px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-300 dark:hover:bg-teal-950/50 whitespace-nowrap"
            >
              {t.common.installApp}
            </button>
          )}
          {!isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t.common.installIOS}
            </button>
          )}
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setLocale('en')}
              data-testid="lang-en"
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                locale === 'en'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLocale('ta')}
              data-testid="lang-ta"
              className={`min-h-[40px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                locale === 'ta'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              தமிழ்
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={dark ? t.common.lightMode : t.common.darkMode}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:items-start lg:py-12">
        <section className="space-y-4 lg:col-span-5">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {mode === 'signin' ? t.auth.signInTitle : t.auth.signUpTitle}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {t.appTagline}
          </p>
          <div className="h-48 w-full">
            {mount3D ? (
              <Suspense
                fallback={
                  <div className="h-48 w-full rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/70" />
                }
              >
                <AuthHero3D altText={t.auth.heroAlt} dark={dark} />
              </Suspense>
            ) : (
              <div className="h-48 w-full rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/70" />
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              data-testid="tab-signin"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] flex-1 rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.auth.signInTab}
            </button>
            <button
              type="button"
              data-testid="tab-signup"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] flex-1 rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.auth.signUpTab}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="auth-error"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {t.common.mobile}
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  data-testid="signin-mobile"
                  value={loginMobile}
                  onChange={(e) => setLoginMobile(e.target.value)}
                  placeholder={t.auth.mobileHint}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {t.common.pin}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  data-testid="signin-pin"
                  value={loginPin}
                  onChange={(e) => handlePinInputChange(e.target.value, setLoginPin)}
                  onPaste={(e) => handlePinPaste(e, setLoginPin)}
                  placeholder={t.auth.pinHint}
                  className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 tracking-widest focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="signin-submit"
                className="min-h-[48px] w-full rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                {submitting ? t.common.loading : t.auth.signInBtn}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t.auth.shopName}
                  </label>
                  <input
                    type="text"
                    data-testid="signup-shop-name"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t.auth.ownerName}
                  </label>
                  <input
                    type="text"
                    data-testid="signup-owner-name"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t.common.mobile}
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    data-testid="signup-mobile"
                    value={signupMobile}
                    onChange={(e) => setSignupMobile(e.target.value)}
                    placeholder={t.auth.mobileHint}
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t.common.pin}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    data-testid="signup-pin"
                    value={signupPin}
                    onChange={(e) => handlePinInputChange(e.target.value, setSignupPin)}
                    onPaste={(e) => handlePinPaste(e, setSignupPin)}
                    placeholder={t.auth.pinHint}
                    className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 tracking-widest focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {t.auth.category}
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      data-testid={`cat-${cat}`}
                      onClick={() => handleCategoryChange(cat)}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        category === cat
                          ? 'border-teal-700 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {t.categories[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.auth.starterTitle}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.auth.starterHint}
                </p>
                <div className="mt-3 flex flex-wrap gap-2" data-testid="starter-items-list">
                  {starterItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`starter-chip-${item.key}`}
                      onClick={() => removeStarterItem(item.key)}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-red-400 hover:bg-red-50 hover:text-red-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-200"
                    >
                      <span>{locale === 'ta' ? item.nameTa : item.nameEn}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{item.unit}</span>
                      <X className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="signup-submit"
                className="min-h-[48px] w-full rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                {submitting ? t.common.loading : t.auth.createShopBtn}
              </button>
            </form>
          )}
        </section>
      </main>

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
