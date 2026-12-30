import zh from './locales/zh.ts';
import en from './locales/en.ts';
import type { TranslationKey, Locale, Messages } from './types';

const messages: Record<Locale, Partial<Messages>> = { zh, en };
export const languages = {
  zh: { label: '中文', lang: 'zh-CN', og: 'zh_CN' },
  en: { label: 'English', lang: 'en', og: 'en_US' },
} as const satisfies Record<Locale, { label: string; lang: string; og: string }>;
export const aboutPaths = { zh: '/about', en: '/about?lang=en' } as const satisfies Record<Locale, string>;
export const locales = Object.keys(languages) as Locale[];

/** 每次按请求选择，避免 Worker 在不同访客之间共享语言状态。 */
export function getLocale(url?: URL): Locale {
  if (url?.pathname.replace(/\/$/, '') !== aboutPaths.zh) return 'zh';
  return url.searchParams.get('lang') === 'en' ? 'en' : 'zh';
}

export function t(key: TranslationKey, locale: Locale = 'zh'): string {
  return messages[locale][key] ?? zh[key];
}

export type { TranslationKey, Locale };
