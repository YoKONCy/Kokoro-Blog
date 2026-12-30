import zh from './locales/zh.ts';
import en from './locales/en.ts';
import type { TranslationKey, Locale, Messages } from './types';

const messages: Record<Locale, Partial<Messages>> = { zh, en };
export const languages = {
  zh: { label: '中文', lang: 'zh-CN', og: 'zh_CN' },
  en: { label: 'English', lang: 'en', og: 'en_US' },
} as const satisfies Record<Locale, { label: string; lang: string; og: string }>;
export const aboutPaths = { zh: '/about?lang=zh', en: '/about?lang=en' } as const satisfies Record<Locale, string>;
export const locales = Object.keys(languages) as Locale[];

function supported(tag: string) {
  const primary = tag.trim().toLowerCase().split(/[-_]/, 1)[0];
  return locales.find(code => code === primary);
}

/** 直达链接优先。普通访问按浏览器偏好选择，权重相同保留原始顺序。 */
export function getLocale(url?: URL, acceptLanguage?: string | null): Locale {
  if (url?.pathname.replace(/\/$/, '') !== '/about') return 'zh';
  const requested = url.searchParams.get('lang');
  if (requested !== null) return supported(requested) ?? 'en';

  let selected: Locale = 'en';
  let best = 0;
  for (const item of (acceptLanguage ?? '').split(',')) {
    const [tag, weight] = item.trim().split(/\s*;\s*q\s*=\s*/i);
    const locale = supported(tag);
    const quality = weight === undefined ? 1 : Number(weight);
    if (locale && quality > best && quality <= 1) {
      selected = locale;
      best = quality;
    }
  }
  return selected;
}

export function t(key: TranslationKey, locale: Locale = 'zh'): string {
  return messages[locale][key] ?? zh[key];
}

export type { TranslationKey, Locale };
