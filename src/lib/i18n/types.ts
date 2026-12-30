/**
 * i18n 类型定义
 */
import type zh from './locales/zh';

export type TranslationKey = keyof typeof zh;
export type Locale = 'zh' | 'en';
export type Messages = Record<TranslationKey, string>;
