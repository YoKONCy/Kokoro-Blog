import { createHash } from 'node:crypto';
import { isMap, parseDocument, stringify } from 'yaml';
import { z } from 'zod';
import type { Post, Link } from '../cloudflare/d1.ts';

/** 同步边界仅包含站长编辑的文档。文件名一律相对于 src/content。 */
export type Files = Record<string, string>;
export type Changes = Record<string, string | null>;
export const roots = ['site.json', 'about.md', 'about.en.md', 'home.json', 'links.json'] as const;
export class EditConflict extends Error {}

export function digest(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

export function revision(files: Files) {
  return digest(JSON.stringify(Object.keys(files).sort().map(path => [path, digest(files[path])])));
}

export function validSlug(slug: string) {
  return slug.length <= 200 && /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(slug)
    && !slug.split('/').some(part => /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(part));
}

export function assertPath(path: string) {
  if ((roots as readonly string[]).includes(path)) return;
  const match = /^(blog|drafts)\/(.+)\.md$/.exec(path);
  if (!match || !validSlug(match[2])) throw new Error('不支持的内容路径 ' + path);
}

export function canonicalText(text: string) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function applyChanges(base: Files, changes: Changes) {
  const next = { ...base };
  for (const [key, value] of Object.entries(changes)) {
    assertPath(key);
    if (value === null) delete next[key];
    else if (typeof value === 'string') next[key] = canonicalText(value);
    else throw new Error('文件内容必须是文本');
  }
  return next;
}

export function diffFiles(before: Files, after: Files): Changes {
  const changes: Changes = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[key] !== after[key]) changes[key] = after[key] ?? null;
  }
  return changes;
}

/** 允许站内绝对路径及常规网址，避免保存带有登录信息的地址。 */
export function normalizeAvatarUrl(value: string): string | null {
  const url = value.trim();
  if (!url) return '';
  if (/[\\\u0000-\u001f\u007f]/.test(url)) return null;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    return parsed.username || parsed.password ? null : parsed.href;
  } catch {
    return null;
  }
}

const text = z.string().trim().min(1, '此项不能为空');
const asset = z.string().trim().refine(v => normalizeAvatarUrl(v) !== null, '请输入站内绝对路径或 HTTP(S) 网址');
const url = asset.refine(v => /^https?:\/\//i.test(v), '请填写完整网址');
const resource = asset.refine(v => !!v, '请输入图片地址');
const scene = z.strictObject({ title: text, src: resource, alt: text });
export const homeSchema = z.strictObject({
  profile: z.strictObject({
    name: text, role: text, organizationName: text, github: url, organization: url,
    institute: url, society: url, scholar: url, orcid: url,
  }),
  scenes: z.strictObject({ light: scene, dark: scene }),
  projects: z.array(z.strictObject({
    key: z.enum(['infos', 'trivium']), title: text, topic: text, description: text,
    tools: z.array(text), keywords: z.string(), url, guide: url, guideTitle: text,
  })),
  story: z.strictObject({
    title: text, subtitle: text,
    steps: z.array(z.strictObject({ project: text, title: text, text })),
  }),
  studies: z.array(z.strictObject({
    figure: z.enum(['disk', 'steps', 'layers']), title: text, topic: text, description: text,
    paper: text, id: text.regex(/^\d{4}\.\d{4,5}(?:v\d+)?$/, '请检查 arXiv 编号'), url,
  })),
});
export type Home = z.infer<typeof homeSchema>;
const integer = (max: number) => z.string().regex(/^[1-9]\d*$/, '请填写正整数')
  .refine(n => Number(n) <= max, '数值超出范围');
export const siteSchema = z.strictObject({
  'site.title': text, 'site.logo_text': z.string(), 'site.description': z.string(),
  'hero.title': z.string(), 'hero.description': z.string(),
  'footer.motto_zh': z.string().trim().default(''), 'footer.motto_en': z.string().trim().default(''),
  'footer.text': z.string(),
  'comment.tpm_limit': integer(100), 'comment.tpm_window': integer(86400),
});
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/, '请使用字母、数字、下划线或连字符作为标识');
const linkSchema = z.strictObject({
  id: identifier.optional(), name: text, url,
  avatar: asset.nullish(), description: z.string().nullish(), sort_order: z.number().int().optional(),
});
const aboutFields = z.object({
  title: text, research: z.array(text).default([]), hobbies: z.string().trim().default(''),
});
const aboutSchema = aboutFields.extend({
  role: text.optional(), description: text.max(500).optional(),
  avatar: asset.default(''), showAvatar: z.boolean().default(true), steam: url.optional(),
});
const englishAboutSchema = aboutFields.extend({
  role: text, description: text.max(500),
  institute: url.optional(), society: url.optional(),
});
const date = z.string().refine(value => {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ].+)?$/.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const day = value.slice(0, 10);
  return new Date(day).toISOString().slice(0, 10) === day;
}, '日期格式应为 YYYY-MM-DD 或 ISO 时间');
const postSchema = z.object({
  id: identifier.optional(), title: text.max(200), description: z.string().max(500).default(''),
  tags: z.array(text.max(30)).max(20).default([]), heroImage: asset.nullish(),
  pubDate: date, updatedDate: date.optional(), draft: z.boolean().optional(),
});
export interface Article extends Post { path: string }

export function pretty(data: unknown) {
  return JSON.stringify(data, null, 2) + '\n';
}

/** 保留 Markdown 原文、未知元数据和 YAML 注释，不经 HTML 往返。 */
function splitMarkdown(raw: string) {
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(canonicalText(raw));
  if (!match) throw new Error('缺少由 --- 包围的 YAML 文件头');
  const document = parseDocument(match[1], { prettyErrors: false });
  if (document.errors.length || document.warnings.length || !isMap(document.contents)) {
    throw new Error('请检查 YAML 文件头中的字段、缩进或重复键');
  }
  const attributes = document.toJS({ maxAliasCount: 0 });
  const body = match.input.slice(match[0].length).replace(/^\n/, '');
  return { document, attributes, body };
}

export function markdown(original: string | undefined, fields: Record<string, unknown>, body: string) {
  const parsed = original ? splitMarkdown(original) : null;
  if (parsed) {
    const { document, attributes } = parsed;
    for (const [key, value] of Object.entries(fields)) {
      if (value == null) document.delete(key);
      else if (JSON.stringify(attributes[key]) !== JSON.stringify(value)) document.set(key, value);
    }
  }
  const yaml = parsed ? parsed.document.toString({ lineWidth: 0 }) : stringify(fields, { lineWidth: 0 });
  return '---\n' + yaml + '---\n\n' + canonicalText(body);
}

export function parseAbout(raw: string) {
  const { attributes, body } = splitMarkdown(raw);
  return { ...aboutSchema.parse(attributes), content: body };
}

function parseEnglishAbout(raw: string) {
  const { attributes, body } = splitMarkdown(raw);
  return { ...englishAboutSchema.parse(attributes), content: body };
}

export function parsePost(path: string, raw: string): Article {
  assertPath(path);
  const { attributes, body } = splitMarkdown(raw);
  const meta = postSchema.parse(attributes);
  const slug = path.slice(path.indexOf('/') + 1, -3);
  const draft = path.startsWith('drafts/') || meta.draft === true;
  return {
    id: meta.id || digest(slug).slice(0, 32), path, slug, title: meta.title,
    description: meta.description, content: body, tags: JSON.stringify(meta.tags),
    hero_image: meta.heroImage || null, status: draft ? 'draft' : 'published',
    created_at: new Date(meta.pubDate).toISOString(),
    updated_at: new Date(meta.updatedDate || meta.pubDate).toISOString(),
  };
}

export function parseLinks(raw: string): Link[] {
  const result: Link[] = z.array(linkSchema).parse(JSON.parse(raw)).map((link, index) => ({
    ...link, id: link.id || digest(link.url).slice(0, 32), avatar: link.avatar || null,
    description: link.description || null, sort_order: link.sort_order ?? index,
  }));
  if (new Set(result.map(link => link.id)).size !== result.length) throw new Error('友链标识重复');
  return result.sort((a, b) => a.sort_order - b.sort_order);
}

export function checked<T>(path: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    const reason = error instanceof z.ZodError
      ? error.issues.map(i => i.path.join('.') + ' ' + i.message).join('，')
      : error instanceof SyntaxError ? '请检查 JSON 的逗号、引号和括号'
      : error instanceof Error ? error.message : '内容格式不正确';
    throw new Error(path + ' · ' + reason);
  }
}

export function parseFiles(files: Files) {
  const site = checked('site.json', () => siteSchema.parse(JSON.parse(files['site.json'])));
  const home = checked('home.json', () => homeSchema.parse(JSON.parse(files['home.json'])));
  const about = checked('about.md', () => parseAbout(files['about.md']));
  const aboutEn = checked('about.en.md', () => parseEnglishAbout(files['about.en.md']));
  const links = checked('links.json', () => parseLinks(files['links.json']));
  const posts: Article[] = [];
  const slugs = new Set<string>();
  const ids = new Set<string>();
  for (const [path, source] of Object.entries(files)) {
    assertPath(path);
    if (!path.startsWith('blog/') && !path.startsWith('drafts/')) continue;
    const post = checked(path, () => parsePost(path, source));
    if (ids.has(post.id) || slugs.has(post.slug)) throw new Error('文章路径或标识重复 ' + path);
    ids.add(post.id);
    slugs.add(post.slug);
    posts.push(post);
  }
  posts.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.slug.localeCompare(b.slug));
  return { site, about, aboutEn, home, links, posts };
}
export type Library = ReturnType<typeof parseFiles>;
