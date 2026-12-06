import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ErrorCode, Locale } from '../shared/types.ts';
import { en, type Messages } from './en.ts';
import { ta } from './ta.ts';

interface I18nContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: Messages;
  formatError: (code?: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = 'khata_locale';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'ta' ? 'ta' : 'en';
  });

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, loc);
      document.documentElement.lang = loc;
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const t = locale === 'ta' ? ta : en;

  const formatError = (code?: string, fallback?: string) => {
    if (code && code in t.errors) {
      return t.errors[code as ErrorCode];
    }
    return fallback || t.errors.ERR_INTERNAL;
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, formatError }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
