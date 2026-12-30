import { applyChanges, canonicalText, diffFiles, EditConflict, parseFiles, revision, type Changes, type Files, type Library } from './model.ts';
import { legacyFiles, materialize, mergeLegacy, readCloud, writeCloud, type CloudState } from './cloud.ts';
import { getCloudflareEnv } from '../cloudflare/env';

// 线上只打包明确允许的文档。drafts 目录不进入构建产物。
const bundled: Files = {};
if (import.meta.env.PROD) {
  const sources = import.meta.glob<string>([
    '/src/content/site.json', '/src/content/about.md', '/src/content/about.en.md', '/src/content/home.json',
    '/src/content/links.json', '/src/content/blog/**/*.md',
  ], { eager: true, query: '?raw', import: 'default' });
  for (const [name, text] of Object.entries(sources)) {
    bundled[name.slice('/src/content/'.length)] = canonicalText(text);
  }
}

const sourceCache = new WeakMap<D1Database, Promise<Files>>();
const parsed = new WeakMap<Files, Library>();
const cached = new WeakMap<D1Database, CloudState>();

async function deployedSource(db: D1Database) {
  let source = sourceCache.get(db);
  if (!source) {
    source = getCloudflareEnv().then(async env => env.BLOG_SOURCE_ONLY === '1'
      ? bundled : mergeLegacy(bundled, await legacyFiles(db)));
    sourceCache.set(db, source);
    source.catch(() => sourceCache.delete(db));
  }
  return source;
}

export function contentOf(state: CloudState) {
  let data = parsed.get(state.live);
  if (!data) {
    data = parseFiles(state.live);
    parsed.set(state.live, data);
  }
  return data;
}

export async function getState(db: D1Database | null | undefined): Promise<CloudState> {
  if (import.meta.env.DEV) {
    const { readDisk } = await import('./disk');
    return materialize(await readDisk(process.cwd()), []);
  }
  if (!db) return materialize(bundled, []);
  const previous = cached.get(db);
  if (previous) {
    try {
      const row = await db.prepare("SELECT base FROM content_documents WHERE layer='meta' AND path='revision'").first<{ base: string }>();
      if ((row?.base ?? '0') === previous.generation) return previous;
    } catch (error) {
      if (previous.generation === '0' && error instanceof Error && error.message.includes('no such table')) return previous;
      throw error;
    }
  }
  const state = await readCloud(db, await deployedSource(db));
  cached.set(db, state);
  return state;
}

export async function library(db?: D1Database | null) {
  return contentOf(await getState(db));
}

export function requireVersion(state: CloudState, expected: unknown) {
  if (!expected || state.version !== expected) throw new EditConflict('内容已被更改，请先保留当前编辑，再载入最新版本');
}

export async function saveChanges(db: D1Database, state: CloudState, expected: unknown, changes: Changes) {
  requireVersion(state, expected);
  const pending = diffFiles(state.live, state.working);
  for (const key of Object.keys(changes)) {
    if (key in pending || state.collisions.some(c => c.path === key)) throw new EditConflict('此文件有待处理的同步修改，请先在「内容同步」中确认');
  }
  const next = applyChanges(state.live, changes);
  parseFiles(next);
  const changed = diffFiles(state.live, next);
  if (Object.keys(changed).length === 0) return state.version;
  if (import.meta.env.DEV) {
    const { commitDisk } = await import('./disk');
    await commitDisk(process.cwd(), state.version, changed);
  } else {
    await writeCloud(db, state, 'live', changed);
    cached.delete(db);
  }
  return revision(next);
}

export function problem(error: unknown) {
  if (error instanceof EditConflict) return error.message;
  if (error instanceof Error && /^(?:site\.json|about(?:\.en)?\.md|home\.json|links\.json|blog\/|drafts\/|文章路径或标识重复|不支持的内容路径)/.test(error.message)) return error.message;
  console.error('保存内容失败', error);
  return '保存失败，请检查文件权限和数据库配置';
}
