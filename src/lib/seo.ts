/**
 * SEO 工具函数
 */
import type { SiteConfig } from './settings';
import { t as _t } from '@/lib/i18n';

export interface SEOProps {
  title: string;
  description: string;
  image?: string;
  article?: {
    publishedTime: string;
    modifiedTime?: string;
    tags?: string[];
    author?: string;
  };
  canonicalUrl?: string;
  noindex?: boolean;
}

/**
 * 站点默认配置
 * title/description 从 i18n 获取，避免重复定义
 * 站点地址以当前请求为准，兼容自定义域名。
 */
export const SITE = {
  get title() { return _t('site.title'); },
  get description() { return _t('site.description'); },
  author: 'Wenxuan Xiao',
  locale: 'zh-CN',
  ogImage: '/images/study.webp',
} as const;

/**
 * 生成页面完整标题
 */
export function getPageTitle(pageTitle?: string, siteTitle = SITE.title): string {
  if (!pageTitle) return siteTitle;
  return `${pageTitle} | ${siteTitle}`;
}

/**
 * 生成文章的 JSON-LD 结构化数据
 */
export function generateArticleSchema(post: {
  title: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  heroImage?: string;
  tags?: string[];
}, origin = '', config?: SiteConfig) {
  const image = post.heroImage || config?.home.scenes.dark.src || SITE.ogImage;
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    datePublished: post.pubDate.toISOString(),
    dateModified: post.updatedDate?.toISOString() ?? post.pubDate.toISOString(),
    author: {
      '@type': 'Person',
      name: config?.home.profile.name ?? SITE.author,
      url: origin + '/about',
    },
    publisher: {
      '@type': 'Organization',
      name: config?.get('site.title') ?? SITE.title,
      url: origin,
    },
    image: origin ? new URL(image, origin).href : image,
    keywords: post.tags?.join(', '),
    mainEntityOfPage: {
      '@type': 'WebPage',
    },
  };
}

/**
 * 生成网站的 JSON-LD 结构化数据
 */
export function generateWebsiteSchema(origin = '') {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.title,
    description: SITE.description,
    url: origin,
    author: {
      '@type': 'Person',
      name: SITE.author,
    },
  };
}
