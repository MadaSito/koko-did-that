'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Globe2 } from 'lucide-react';
import { isLocale, localeMeta, locales as baseLocales, translate, type CustomLocale, type LocaleCode, type LocaleMeta, type TranslationKey } from '@/lib/i18n';

type LocaleContextValue = {
 locale: string; dir: 'ltr'|'rtl'; locales: LocaleMeta[]; setLocale: (code: string) => void;
 t: (key: TranslationKey, variables?: Record<string,string|number>) => string;
 registerLocales: (custom: Record<string, CustomLocale>) => void;
};
const LocaleContext = createContext<LocaleContextValue | null>(null);
export function LocaleProvider({ children, initialLocale = 'en' }: { children: ReactNode; initialLocale?: string }) {
 const [locale, setLocaleState] = useState<string>(isLocale(initialLocale) ? initialLocale : 'en');
 const [custom, setCustom] = useState<Record<string, CustomLocale>>({});
 const meta = custom[locale] ?? localeMeta(locale);
 const setLocale = useCallback((code: string) => {
  const next = isLocale(code) || custom[code] ? code : 'en';
  setLocaleState(next);
  document.cookie = `kdt_locale=${encodeURIComponent(next)}; Path=/; SameSite=Lax; Max-Age=31536000`;
  try { localStorage.setItem('kdt_locale', next); } catch { /* storage may be disabled */ }
 }, [custom]);
 useEffect(() => {
  const selected = custom[locale] ?? localeMeta(locale);
  document.documentElement.lang = locale;
  document.documentElement.dir = selected.dir;
 }, [locale, custom]);
 useEffect(() => {
  if (!isLocale(initialLocale)) {
   try { const saved = localStorage.getItem('kdt_locale'); if (saved && (isLocale(saved))) setLocaleState(saved); } catch { /* storage may be disabled */ }
  }
 }, [initialLocale]);
 const registerLocales = useCallback((next: Record<string, CustomLocale>) => setCustom(previous => ({ ...previous, ...next })), []);
 const t = useCallback((key: TranslationKey, variables?: Record<string,string|number>) => {
  const dictionary = custom[locale]?.dictionary;
  let value = dictionary?.[key] ?? translate(locale, key, variables);
  if (variables) value = value.replace(/\{(\w+)\}/g, (_, name: string) => String(variables[name] ?? `{${name}}`));
  return value;
 }, [locale, custom]);
 const list = useMemo<LocaleMeta[]>(() => [...baseLocales, ...Object.entries(custom).filter(([code]) => !baseLocales.some(l => l.code === code)).map(([code, value]) => ({ code: code as LocaleCode, label: value.label, native: value.native, dir: value.dir }))], [custom]);
 const value = useMemo<LocaleContextValue>(() => ({ locale, dir: meta.dir, locales: list, setLocale, t, registerLocales }), [locale, meta.dir, list, setLocale, t, registerLocales]);
 return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export function useI18n() {
 const context = useContext(LocaleContext);
 if (!context) throw new Error('useI18n must be used inside LocaleProvider');
 return context;
}
export function LanguageSwitcher({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
 const { locale, locales, setLocale, t } = useI18n();
 return <label className={`kdt-language ${compact ? 'compact' : ''} ${dark ? 'dark' : ''}`}>
  <Globe2 size={16} aria-hidden="true" />
  <span className="kdt-sr-only">{t('language')}</span>
  <select value={locale} onChange={event => setLocale(event.target.value)} aria-label={t('language')}>
   {locales.map(item => <option key={item.code} value={item.code}>{item.native}</option>)}
  </select>
 </label>;
}
