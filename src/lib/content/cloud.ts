import { applyChanges, canonicalText, digest, EditConflict, markdown, parseAbout, parseFiles, pretty, revision, siteSchema, type Files, type Changes, validSlug } from './model.ts';
import type { Link, Post } from '../cloudflare/d1.ts';

/** Worker 文件只读。后台保存的改动以构建时原稿为基准，待发布稿与前台内容分开存储。 */
export const tableSQL = `CREATE TABLE IF NOT EXISTS content_documents (
  layer TEXT NOT NULL,
  path TEXT NOT NULL,
  base TEXT NOT NULL,
  body TEXT,
  PRIMARY KEY(layer, path)
)`;
type Layer = 'live' | 'stage';
type Row = { layer: Layer | 'meta'; path: string; base: string; body: string | null };
export type Collision = { layer: Layer; path: string; text: string | null };
export const hashFile = (text: string | null | undefined) => text == null ? '-' : digest(text);

function missingTable(e: unknown) {
  return e instanceof Error && /no such table/i.test(e.message);
}

/** 旧库只读，密码、评论、会话及统计表永远不进入同步集。 */
export async function legacyFiles(db: D1Database) {
  const files: Files = {};
  try {
    const { results } = await db.prepare('SELECT id,slug,title,description,content,hero_image,tags,status,created_at,updated_at FROM posts').all<Post>();
    for (const p of results) {
      if (!validSlug(p.slug)) continue;
      const draft = p.status !== 'published';
      const path = (draft ? 'drafts/' : 'blog/') + p.slug + '.md';
      let tags: string[] = [];
      try { tags = JSON.parse(p.tags || '[]'); } catch { /* 兼容旧版空标签 */ }
      files[path] = markdown(undefined, {
        id: p.id, title: p.title, description: p.description ?? '', tags, draft,
        pubDate: p.created_at, updatedDate: p.updated_at,
        ...(p.hero_image ? { heroImage: p.hero_image } : {}),
      }, p.content);
    }
    const links = await db.prepare('SELECT id,name,url,avatar,description,sort_order FROM links ORDER BY sort_order, created_at DESC').all<Link>();
    if (links.results.length) files['links.json'] = pretty(links.results);
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return files;
}

/** 单独导出旧版可编辑文案。查询时限定字段，避免读取后台凭据。 */
export async function legacyArchive(db: D1Database, source: Files): Promise<Files> {
  const files = await legacyFiles(db);
  const site = siteSchema.parse(JSON.parse(source['site.json']));
  const keys = [...Object.keys(site), 'about.title', 'about.avatar', 'about.content'];
  const query = 'SELECT key,value FROM site_settings WHERE key IN (' + keys.map(() => '?').join(',') + ')';
  const { results } = await db.prepare(query).bind(...keys).all<{ key: string; value: string }>();
  const values = Object.fromEntries(results.map(row => [row.key, row.value]));
  const overrides = Object.keys(site).filter(key => Object.hasOwn(values, key));
  if (overrides.length) {
    files['site.json'] = pretty({ ...site, ...Object.fromEntries(overrides.map(key => [key, values[key]])) });
  }
  if (results.some(row => row.key.startsWith('about.'))) {
    const about = parseAbout(source['about.md']);
    files['about.md'] = markdown(source['about.md'], {
      title: values['about.title'] || about.title,
      avatar: values['about.avatar'] ?? about.avatar,
      showAvatar: Object.hasOwn(values, 'about.avatar') ? !!values['about.avatar'] : about.showAvatar,
    }, values['about.content'] ?? about.content);
  }
  return files;
}

export function mergeLegacy(source: Files, legacy: Files): Files {
  const files = { ...source };
  const posts = new Set(Object.keys(source).filter(k => k.includes('/')).map(k => k.slice(k.indexOf('/') + 1)));
  for (const [path, text] of Object.entries(legacy)) {
    if (path === 'links.json') {
      if (JSON.parse(source[path]).length === 0) files[path] = text;
    } else if (!posts.has(path.slice(path.indexOf('/') + 1))) {
      files[path] = text;
    }
  }
  return files;
}

export function materialize(source: Files, rows: Row[]) {
  const collisions: Collision[] = [];
  function overlay(base: Files, layer: Layer) {
    const changes: Changes = {};
    const results = rows.filter(row => row.layer === layer);
    for (const row of results) {
      if (hashFile(base[row.path]) === hashFile(row.body)) continue;
      if (hashFile(base[row.path]) !== row.base) {
        collisions.push({ layer, path: row.path, text: row.body });
      } else changes[row.path] = row.body;
    }
    if (!Object.keys(changes).length) return base;
    const next = applyChanges(base, changes);
    try {
      parseFiles(next);
    } catch {
      // 跨文件改名和草稿切换必须成组保留，不能只接受一半。
      for (const [path, text] of Object.entries(changes)) collisions.push({ layer, path, text });
      return base;
    }
    return next;
  }
  const live = overlay(source, 'live');
  const working = overlay(live, 'stage');
  const generation = rows.find(row => row.layer === 'meta')?.base ?? '0';
  return { source, live, working, collisions, generation, version: revision(live) };
}

export type CloudState = ReturnType<typeof materialize>;

export async function readCloud(db: D1Database, source: Files) {
  let rows: Row[] = [];
  try {
    rows = (await db.prepare("SELECT layer,path,base,body FROM content_documents WHERE layer IN ('meta','live','stage')").all<Row>()).results;
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
  return materialize(source, rows);
}

/** D1 事务先比较整批版本，过时的提交会触发非空约束，整批回滚。 */
export async function writeCloud(db: D1Database, state: CloudState, layer: Layer, changes: Changes,
  options: { clearStage?: boolean; archiveConflicts?: boolean } = {}) {
  const base = layer === 'live' ? state.source : state.live;
  const updated = applyChanges(layer === 'live' ? state.live : state.working, changes);
  parseFiles(updated);
  await db.prepare(tableSQL).run();
  const batch = [
    db.prepare("INSERT OR IGNORE INTO content_documents(layer,path,base) VALUES ('meta','revision','0')"),
    db.prepare("UPDATE content_documents SET base = CASE WHEN base = ? THEN ? ELSE NULL END WHERE layer='meta' AND path='revision'")
      .bind(state.generation, crypto.randomUUID()),
  ];
  if (options.archiveConflicts) {
    const archive = 'archive-' + crypto.randomUUID();
    for (const item of state.collisions) {
      batch.push(db.prepare('UPDATE content_documents SET layer=? WHERE layer=? AND path=?')
        .bind(archive + '-' + item.layer, item.layer, item.path));
    }
  }
  for (const [path, text] of Object.entries(changes)) {
    if (hashFile(base[path]) === hashFile(text)) {
      batch.push(db.prepare('DELETE FROM content_documents WHERE layer=? AND path=?').bind(layer, path));
    } else {
      batch.push(db.prepare('INSERT OR REPLACE INTO content_documents(layer,path,base,body) VALUES (?,?,?,?)')
        .bind(layer, path, hashFile(base[path]), text === null ? null : canonicalText(text)));
    }
  }
  if (options.clearStage) batch.push(db.prepare("DELETE FROM content_documents WHERE layer='stage'"));
  try {
    await db.batch(batch);
  } catch (error) {
    if (error instanceof Error && error.message.includes('NOT NULL constraint failed: content_documents.base')) {
      throw new EditConflict('服务器上已有新的修改，请重新同步');
    }
    throw error;
  }
  return updated;
}
