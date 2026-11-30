import zh, { type Dict } from './locales/zh';
import en from './locales/en';

export type Locale = 'zh' | 'en' | 'auto';

export const LOCALES: Array<{ value: Locale; label: string }> = [
  { value: 'auto', label: '跟随系统' },
  { value: 'zh', label: '简体中文' },
  { value: 'en', label: 'English' },
];

const DICTS: Record<'zh' | 'en', Dict> = { zh, en };

const STORAGE_KEY = 'momo-locale';

export function detectLocale(): 'zh' | 'en' {
  const languages = typeof navigator === 'undefined' ? [] : [navigator.language, ...(navigator.languages ?? [])];
  return languages.some((item) => String(item).toLowerCase().startsWith('zh')) ? 'zh' : 'en';
}

export function readLocaleMode(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'zh' || stored === 'en' || stored === 'auto') return stored;
  return 'auto';
}

export function writeLocaleMode(mode: Locale): void {
  localStorage.setItem(STORAGE_KEY, mode);
}

export function resolveLocale(mode: Locale): 'zh' | 'en' {
  return mode === 'auto' ? detectLocale() : mode;
}

export function translate(locale: 'zh' | 'en', key: string, vars?: Record<string, string | number>): string {
  const dict = DICTS[locale] ?? zh;
  const value = key.split('.').reduce<unknown>((acc, part) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined), dict);
  let text = typeof value === 'string' ? value : undefined;
  if (text === undefined) {
    const fallback = key.split('.').reduce<unknown>((acc, part) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined), zh);
    text = typeof fallback === 'string' ? fallback : key;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}
