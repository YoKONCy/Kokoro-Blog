import { parseTags } from '../cloudflare/d1';
import { library } from './store';
import { type Article, type Changes, type Files, markdown, validSlug } from './model';
import type { CreatePostInput, UpdatePostInput } from '../validation';
type Database = D1Database | undefined | null;

function summary({ path, content, ...post }: Article) {
  return post;
}

export async function published(db: Database) {
  return (await library(db)).posts.filter(post => post.status === 'published');
}

export async function getPublishedPosts(db: Database, limit = 50, offset = 0, tag?: string) {
  const posts = (await published(db)).filter(post => !tag || parseTags(post.tags).includes(tag));
  return { total: posts.length, items: posts.slice(offset, offset + limit).map(summary) };
}

export async function getAllTags(db: Database) {
  const tags = (await published(db)).flatMap(post => parseTags(post.tags));
  return Array.from(new Set(tags)).sort();
}

export async function getAdjacentPosts(db: Database, slug: string) {
  const posts = await published(db);
  const index = posts.findIndex(p => p.slug === slug);
  return {
    prev: index >= 0 ? posts[index + 1] : undefined,
    next: index > 0 ? posts[index - 1] : undefined,
  };
}

export function editPost(files: Files, data: CreatePostInput | UpdatePostInput, old?: Article) {
  const slug = data.slug ?? old?.slug;
  if (!slug || !validSlug(slug)) throw new Error('不支持的内容路径 ' + slug);
  const draft = (data.status ?? old?.status ?? 'draft') === 'draft';
  const path = (draft ? 'drafts/' : 'blog/') + slug + '.md';
  if (files[path] !== undefined && path !== old?.path) throw new Error('文章路径或标识重复 ' + path);
  const id = old?.id || crypto.randomUUID().replaceAll('-', '');
  const now = new Date().toISOString();
  const fields = {
    id, title: data.title ?? old?.title, description: data.description ?? old?.description ?? '',
    tags: data.tags ?? parseTags(old?.tags || '[]'), draft,
    heroImage: (data.heroImage ?? old?.hero_image) || undefined,
    ...(!old ? { pubDate: data.pubDate || now } : { updatedDate: now }),
    ...(old && data.pubDate && data.pubDate !== old.created_at ? { pubDate: data.pubDate } : {}),
  };
  const changes: Changes = {
    [path]: markdown(old ? files[old.path] : undefined, fields, data.content ?? old?.content ?? ''),
  };
  if (old && old.path !== path) changes[old.path] = null;
  return { changes, id };
}

export interface SearchResult {
  slug: string;
  title: string;
  description: string;
  pub_date: string;
  excerpt: string;
}

/** 只搜索已发布的最新正文，避免旧数据库索引泄露草稿或显示旧标题。 */
export async function searchPosts(db: Database, query: string, limit = 20): Promise<SearchResult[]> {
  const phrase = query.trim().toLowerCase();
  if (!phrase) return [];
  const terms = [...new Set(phrase.split(/\s+/))];
  const matches = [];
  for (const post of await published(db)) {
    const title = post.title.toLowerCase();
    const tags = parseTags(post.tags).join(' ').toLowerCase();
    const text = [title, tags, post.description, post.content].join('\n').toLowerCase();
    if (!terms.every(term => text.includes(term))) continue;
    const rank = Number(title === phrase) * 10 + Number(title.includes(phrase)) * 5
      + terms.reduce((sum, term) => sum + Number(title.includes(term)) * 2 + Number(tags.includes(term)), 0);
    matches.push({ post, rank });
  }
  const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(escaped.join('|'), 'gi');
  return matches.sort((a, b) => b.rank - a.rank).slice(0, limit).map(({ post }) => {
    const text = post.description + ' ' + post.content;
    const start = Math.max(0, text.search(pattern) - 45);
    const fragment = (start ? '…' : '') + text.slice(start, start + 145).trim() + (text.length > start + 145 ? '…' : '');
    return {
      slug: post.slug, title: post.title, description: post.description, pub_date: post.created_at,
      excerpt: fragment.replace(pattern, '<mark>$&</mark>'),
    };
  });
}
