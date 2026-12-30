import { contentOf, getState } from './content/store';
import type { Home } from './content/model';
import type { Locale } from './i18n';

export { normalizeAvatarUrl } from './content/model';

export interface SiteConfig {
  home: Home;
  about: Record<Locale, {
    title: string; content: string; description: string; role: string; institute: string; society: string;
    research: string[]; hobbies: string; steam?: string;
  }>;
  get(key: string): string;
  getCommentLimit(): { maxCount: number; windowSeconds: number };
  getAll(): Record<string, string>;
}

/** 只向模板提供公开内容，登录凭据不属于站点文案。 */
export async function loadSiteConfig(db: D1Database | null): Promise<SiteConfig> {
  const { home, site, about, aboutEn } = contentOf(await getState(db));
  const { profile } = home;
  const values: Record<string, string> = {
    ...site,
    'about.title': about.title,
    'about.content': about.content,
    'about.avatar': about.avatar,
    'about.show_avatar': about.showAvatar ? '1' : '0',
  };
  return {
    home,
    about: {
      zh: {
        ...about, description: about.description ?? site['site.description'],
        role: about.role ?? profile.role, institute: profile.institute, society: profile.society,
      },
      en: {
        ...aboutEn, steam: about.steam, institute: aboutEn.institute ?? profile.institute, society: aboutEn.society ?? profile.society,
      },
    },
    get: key => values[key] ?? '',
    getCommentLimit: () => ({
      maxCount: Number(site['comment.tpm_limit']),
      windowSeconds: Number(site['comment.tpm_window']),
    }),
    getAll: () => ({ ...values }),
  };
}
