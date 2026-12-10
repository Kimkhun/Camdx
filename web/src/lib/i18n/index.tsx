import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  createTranslator,
  formatDate as formatKhDate,
  formatDateTime as formatKhDateTime,
  formatTime as formatKhTime,
  resolveInitialLang,
} from './core.ts';
import type { InterpolationVars, Lang } from './core.ts';
import { DICTIONARIES } from './dictionaries/index.ts';
import type { TranslationKey } from './dictionaries/index.ts';
import { serviceLabel } from './service-text.ts';

export type { Lang, TranslationKey };

const STORAGE_KEY = 'br-lang';

type I18nContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey, vars?: InterpolationVars) => string;
  label: (value: string, translated?: string | null) => string;
  formatDate: (v: string) => string;
  formatDateTime: (v: string) => string;
  formatTime: (v: string) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return resolveInitialLang(localStorage.getItem(STORAGE_KEY), 'en');
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    setLangState(next);
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const t = createTranslator(DICTIONARIES, lang);
    return {
      lang,
      setLang,
      t,
      label: (value, translated) => serviceLabel(lang, value, translated),
      formatDate: (v: string) => formatKhDate(v, lang),
      formatDateTime: (v: string) => formatKhDateTime(v, lang),
      formatTime: (v: string) => formatKhTime(v, lang),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
