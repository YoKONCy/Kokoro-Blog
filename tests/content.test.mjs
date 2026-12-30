import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import { applyChanges, assertPath, canonicalText, EditConflict, markdown, normalizeAvatarUrl, parseFiles, parsePost, revision, roots } from '../src/lib/content/model.ts';
import { editAbout } from '../src/lib/content/about.ts';
import { aboutPaths, getLocale } from '../src/lib/i18n/index.ts';
import { commitDisk, readDisk } from '../src/lib/content/disk.ts';
import { legacyArchive, materialize, readCloud, writeCloud } from '../src/lib/content/cloud.ts';
import { hashes, planSync, reviewChanges, snapshot, stageChanges, syncVersion } from '../src/lib/content/sync.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const fromProject = await readDisk(root);
const base = Object.fromEntries(roots.map(k => [k, fromProject[k]]));
const post = '---\ntitle: 初稿\npubDate: 2026-10-12\ntags: [笔记]\ncategory: 研究 # 请保留\n---\n\n正文\n\n---\n\n第二段\n';

async function workspace(t) {
  const path = await mkdtemp(join(tmpdir(), 'blog-content-'));
  t.after(async () => {
    if (dirname(resolve(path)) === resolve(tmpdir()) && basename(path).startsWith('blog-content-')) {
      await rm(path, { recursive: true, force: true });
    }
  });
  return path;
}

test('Markdown 保留正文、未知字段与注释，草稿不因缺少标志而发布', () => {
  const article = parsePost('drafts/2026/note.md', post);
  assert.equal(article.status, 'draft');
  const changed = markdown(post, { title: '终稿', draft: false, tags: ['随笔'] }, article.content);
  assert.match(changed, /category: 研究 # 请保留/);
  const next = parsePost('blog/2026/note.md', changed);
  assert.equal(next.content, article.content);
  assert.equal(next.status, 'published');
  assert.equal(next.id, article.id);
  assert.equal(next.title, '终稿');
  assert.equal(canonicalText('\uFEFF' + post.replaceAll('\n','\r\n')), post);
  assert.throws(() => parseFiles({ ...base, 'drafts/x.md': post, 'blog/x.md': post }), /重复/);
  assert.throws(() => parsePost('blog/a.md', post.replace('2026-10-12', '2026-02-31')), /日期/);
});

test('关于页优先使用显式语言，其次按请求头协商，未匹配时使用英文', () => {
  const resolveLanguage = (path, header) => getLocale(new URL(path, 'https://example.org'), header);
  assert.equal(resolveLanguage(aboutPaths.en, 'zh-CN'), 'en');
  assert.equal(resolveLanguage(aboutPaths.zh, 'en-GB'), 'zh');
  assert.equal(resolveLanguage('/about/?lang=zh-Hant'), 'zh');
  assert.equal(resolveLanguage('/about?lang=fr', 'zh-CN'), 'en');
  assert.equal(resolveLanguage('/about?lang=', 'zh'), 'en');
  assert.equal(resolveLanguage('/about', 'en-US;q=0.5,zh-CN;q=0.9'), 'zh');
  assert.equal(resolveLanguage('/about', 'zh-TW;q=0.3,en'), 'en');
  assert.equal(resolveLanguage('/about', 'ZH-hans, en'), 'zh');
  assert.equal(resolveLanguage('/about', 'zh;q=0,*;q=0.1'), 'en');
  assert.equal(resolveLanguage('/about', 'fr-CA, ja'), 'en');
  assert.equal(resolveLanguage('/about'), 'en');
  assert.equal(resolveLanguage('/blog?lang=en', 'en'), 'zh');
});

test('中英文原稿独立保存和合并，译稿不计入帖文', () => {
  const { about, aboutEn, posts } = parseFiles(base);
  assert.equal(posts.length, 0);
  const form = new FormData();
  form.set('setting.about.title', about.title);
  form.set('setting.about.avatar', about.avatar);
  if (about.showAvatar) form.set('setting.about.show_avatar', 'on');
  form.set('setting.about.content', about.content.replaceAll('\n', '\r\n'));
  for (const [key, value] of Object.entries(aboutEn)) {
    form.set('setting.about.en.' + key, Array.isArray(value) ? value.join('\n') : value);
  }
  assert.deepEqual(editAbout(form, parseFiles(base), base), {});
  form.set('setting.about.en.content', 'A new paragraph.\r\n');
  form.set('setting.about.en.society', '');
  const changes = editAbout(form, parseFiles(base), base);
  assert.deepEqual(Object.keys(changes), ['about.en.md']);
  const local = applyChanges(base, changes);
  const remote = { ...base, 'about.md': base['about.md'] + '\n中文补充' };
  const plan = planSync(local, remote, hashes(base), false);
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.outgoing, changes);
  const merged = parseFiles(applyChanges(local, plan.incoming));
  assert.equal(merged.aboutEn.content, 'A new paragraph.\n');
  assert.equal(merged.aboutEn.society, undefined);
  assert.equal(merged.about.content, about.content + '\n中文补充');
  assert.equal(merged.about.avatar, about.avatar);
  assert.throws(() => assertPath('about.fr.md'));
  form.set('setting.about.en.institute', 'javascript:void(0)');
  assert.throws(() => parseFiles(applyChanges(base, editAbout(form, parseFiles(base), base))), /about\.en\.md/);
});

test('研究方向、爱好和共用资料能从表单无损回写到各自的 Markdown 文件', () => {
  const library = parseFiles(base);
  const { about, aboutEn } = library;
  const form = new FormData();
  for (const [prefix, doc] of [['setting.about.', about], ['setting.about.en.', aboutEn]]) {
    for (const [key, value] of Object.entries(doc)) {
      if (key === 'showAvatar') {
        if (value) form.set(prefix + 'show_avatar', 'on');
      } else if (value != null) {
        form.set(prefix + key, Array.isArray(value) ? value.join('\r\n') : value);
      }
    }
  }
  assert.deepEqual(editAbout(form, library, base), {});
  form.set('setting.about.research', ' 图谱 \r\n\r\n检索 ');
  form.set('setting.about.hobbies', '音乐');
  form.set('setting.about.steam', 'https://steamcommunity.com/id/example/');
  const changes = editAbout(form, library, base);
  assert.deepEqual(Object.keys(changes), ['about.md']);
  const saved = parseFiles(applyChanges(base, changes));
  assert.deepEqual(saved.about.research, ['图谱', '检索']);
  assert.equal(saved.about.hobbies, '音乐');
  assert.equal(saved.about.steam, 'https://steamcommunity.com/id/example/');
  assert.equal(saved.about.content, about.content);
  assert.deepEqual(saved.aboutEn, aboutEn);
  form.set('setting.about.steam', 'javascript:void(0)');
  assert.throws(() => parseFiles(applyChanges(base, editAbout(form, library, base))), /about\.md/);
  form.set('setting.about.steam', '');
  form.set('setting.about.en.research', '');
  form.set('setting.about.en.hobbies', '');
  const cleared = parseFiles(applyChanges(base, editAbout(form, library, base)));
  assert.equal(cleared.about.steam, undefined);
  assert.deepEqual(cleared.aboutEn.research, []);
  assert.equal(cleared.aboutEn.hobbies, '');
});

test('同步只接受规定的内容目录与站点字段', () => {
  for (const key of ['../.env', 'blog/../../package.json', 'drafts\\x.md', 'blog/aux.md', 'blog/x.ts', 'admin.password', '__proto__']) {
    assert.throws(() => assertPath(key));
  }
  assert.throws(() => parseFiles({ ...base, 'site.json': JSON.stringify({ ...JSON.parse(base['site.json']), 'admin.password': '不可同步' }) }));
  assert.equal(normalizeAvatarUrl('/images/a.webp'), '/images/a.webp');
  assert.equal(normalizeAvatarUrl('//example.com/a'), null);
  assert.equal(normalizeAvatarUrl('data:text/plain,x'), null);
  assert.equal(normalizeAvatarUrl('https://user@example.com/avatar'), null);
});

test('不相交修改可交换，冲突不覆盖，首次拉取不删除未见过的旧文章', () => {
  const local = { ...base, 'about.md': base['about.md'] + '\n本地编辑' };
  const remote = { ...base, 'drafts/remote.md': post };
  const plan = planSync(local, remote, hashes(base), false);
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(Object.keys(plan.incoming), ['drafts/remote.md']);
  assert.deepEqual(Object.keys(plan.outgoing), ['about.md']);
  assert.deepEqual(applyChanges(local, plan.incoming), applyChanges(remote, plan.outgoing));
  assert.equal(Object.keys(planSync(local, remote, hashes(base), false, true).outgoing).length, 0);
  const conflict = planSync(local, { ...remote, 'about.md': base['about.md'] + '\n远端编辑' }, hashes(base), false);
  assert.deepEqual(conflict.conflicts, ['about.md']);
  const first = planSync(base, remote, hashes(remote), true);
  assert.equal(first.incoming['drafts/remote.md'], post);
  const deletion = planSync(base, remote, hashes(remote), false);
  assert.equal(deletion.outgoing['drafts/remote.md'], null);
});

test('本地批量保存校验版本，移动草稿后不存在重复稿件', async t => {
  const root = await workspace(t);
  const dir = join(root, 'src/content');
  await mkdir(dir, { recursive: true });
  for (const [path, text] of Object.entries(base)) await writeFile(join(dir, path), text);
  const first = await readDisk(root);
  const draft = await commitDisk(root, revision(first), { 'drafts/t.md': post });
  await assert.rejects(commitDisk(root, revision(first), { 'about.md': '过时稿件' }), EditConflict);
  await assert.rejects(commitDisk(root, revision(draft), { 'drafts/t.md': null, 'site.json': '{}' }));
  assert.equal(await readFile(join(dir, 'drafts/t.md'), 'utf8'), post);
  await commitDisk(root, revision(draft), { 'drafts/t.md': null, 'blog/t.md': post });
  assert.deepEqual(await readDisk(root), { ...base, 'blog/t.md': post });
});

test('D1 待确认、撤回、发布、冲突与旧内容导出使用隔离数据库', async t => {
  const repo = await workspace(t);
  const configPath = join(repo, 'wrangler.json');
  await writeFile(configPath, JSON.stringify({ name: 'content-test', compatibility_date: '2026-04-23',
    d1_databases: [{ binding: 'DB', database_id: crypto.randomUUID(), database_name: 'content-test' }] }));
  const platform = await getPlatformProxy({ configPath, persist: false, remoteBindings: false, envFiles: [] });
  try {
    const db = platform.env.DB;
    const state = await readCloud(db, base);
    const changes = { 'blog/first.md': post };
    await stageChanges(db, state, syncVersion(state), changes);
    const pending = await readCloud(db, base);
    assert.equal(pending.live['blog/first.md'], undefined);
    assert.equal(pending.working['blog/first.md'], post);
    await assert.rejects(writeCloud(db, state, 'live', { 'blog/old.md': post }), EditConflict);
    await reviewChanges(db, pending, syncVersion(pending), 'discard');
    const discarded = await readCloud(db, base);
    assert.deepEqual(discarded.working, base);
    assert.deepEqual(discarded.live, base);
    await stageChanges(db, discarded, syncVersion(discarded), changes);
    const second = await readCloud(db, base);
    await reviewChanges(db, second, syncVersion(second), 'publish');
    const saved = await readCloud(db, base);
    assert.equal(saved.live['blog/first.md'], post);
    assert.deepEqual(saved.live, saved.working);
    const redeployed = { ...base, 'blog/first.md': post.replace('初稿', '另一版') };
    const conflict = await readCloud(db, redeployed);
    assert.deepEqual(conflict.live, redeployed);
    assert.equal(snapshot(conflict).collisions[0].text, post);
    await reviewChanges(db, conflict, syncVersion(conflict), 'restage');
    const recovered = await readCloud(db, redeployed);
    assert.deepEqual(recovered.live, redeployed);
    assert.equal(recovered.working['blog/first.md'], post);
    assert.equal(recovered.collisions.length, 0);
    await db.prepare('CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
    await db.prepare("INSERT INTO site_settings VALUES ('site.title','旧站名'),('about.content','旧简介'),('admin.password','禁止导出')").run();
    const legacy = await legacyArchive(db, base);
    assert.equal(JSON.parse(legacy['site.json'])['site.title'], '旧站名');
    assert.match(legacy['about.md'], /旧简介/);
    assert(!JSON.stringify(legacy).includes('禁止导出'));
    assert.deepEqual(materialize(base, []).live, base);
  } finally {
    await platform.dispose();
  }
});
