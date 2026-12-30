import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyChanges, assertPath, digest, parseFiles, pretty, revision } from '../src/lib/content/model.ts';
import { atomicWrite, commitDisk, readDisk, syncDirectory } from '../src/lib/content/disk.ts';
import { planSync } from '../src/lib/content/sync.ts';
import { hashFile } from '../src/lib/content/cloud.ts';

const repo = fileURLToPath(new URL('../', import.meta.url));
const [command, ...args] = process.argv.slice(2);

function configuration() {
  for (const name of ['.env.local', '.env']) {
    const path = join(repo, name);
    if (existsSync(path)) process.loadEnvFile(path);
  }
  const host = process.env.BLOG_CONTENT_URL;
  const token = process.env.BLOG_CONTENT_TOKEN;
  if (!host || !token || !/^[!-~]{32,}$/.test(token)) {
    throw new Error('本地文件已可直接编辑。若需同步线上后台，请在 .env.local 配置 BLOG_CONTENT_URL 和 BLOG_CONTENT_TOKEN，详见 src/content/README.md。');
  }
  const url = new URL(host);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) || url.username || url.password) {
    throw new Error('只允许 HTTPS 站点或本机开发地址，网址不能包含账号和密码');
  }
  const endpoint = new URL('/api/admin/content', url);
  if (command === 'legacy') endpoint.searchParams.set('legacy', '1');
  async function request(body) {
    const response = await fetch(endpoint, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('站点未提供内容同步接口，请检查部署版本和站点地址');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '远程内容同步失败');
    return data;
  }
  return { request, origin: endpoint.origin, id: digest(endpoint.origin).slice(0, 20) };
}

async function main() {
  const local = await readDisk(repo);
  const { posts, home, links } = parseFiles(local);
  const drafts = posts.filter(p => p.status === 'draft');
  console.log('本地内容已校验。帖文 %d 篇，草稿 %d 篇，作品 %d 项，研究 %d 项，友链 %d 条。',
    posts.length - drafts.length, drafts.length, home.projects.length, home.studies.length, links.length);
  for (const p of drafts) {
    if (p.path.startsWith('blog/')) console.warn('草稿位于 Git 可跟踪目录，建议移至 drafts 目录', p.path);
  }
  if (command === 'check') return;
  if (!['sync', 'pull', 'legacy'].includes(command)) throw new Error('未知命令');
  const preview = args.includes('--dry-run');
  const merge = args.filter(a => a.startsWith('--resolved=')).map(a => a.slice('--resolved='.length));
  if (args.some(a => a !== '--dry-run' && !a.startsWith('--resolved='))) throw new Error('不支持的同步参数');
  if (command === 'pull' && merge.length) throw new Error('只读拉取不能提交冲突处理结果');
  const { request, origin, id } = configuration();
  const state = await syncDirectory(repo, !preview);
  const baselinePath = join(state, id + '.json');
  const conflictPath = join(state, id + '.conflicts.json');
  const first = !existsSync(baselinePath);
  const remote = await request();
  if (command === 'legacy') {
    if (remote.format !== 1 || !remote.legacy) throw new Error('站点未提供旧版内容导出接口');
    const files = applyChanges({}, remote.legacy);
    const output = join(state, 'legacy', id, String(Date.now()));
    for (const [path, text] of Object.entries(files)) {
      if (!preview) await atomicWrite(join(output, path), text);
      console.log('旧版内容', path);
    }
    console.log(preview ? '仅列出旧版内容。' : '原稿未改动，旧版内容保存到 ' + output);
    return;
  }
  if (remote.format !== 1 || !remote.version || !remote.base || !remote.files || !Array.isArray(remote.collisions)) {
    throw new Error('远端同步格式不匹配');
  }
  const files = applyChanges({}, remote.files);
  parseFiles(files);
  if (remote.collisions.length) {
    if (!preview) await atomicWrite(join(state, id + '.server.json'), pretty(remote.collisions));
    throw new Error('源文件和云端编辑发生冲突，请到后台「内容同步」选择保留版本。');
  }
  const base = first ? { ...remote.base } : JSON.parse(await readFile(baselinePath, 'utf8')).hashes;
  if (merge.length) {
    if (!existsSync(conflictPath)) throw new Error('没有待合并的冲突记录');
    const conflicts = JSON.parse(await readFile(conflictPath, 'utf8'));
    for (const path of merge) {
      assertPath(path);
      if (!Object.hasOwn(conflicts, path) || hashFile(files[path]) !== conflicts[path]) {
        throw new Error(path + ' 线上版本已变化，请先重新同步');
      }
      base[path] = conflicts[path];
    }
  }
  const plan = planSync(local, files, base, first && !merge.length, command === 'pull');
  const show = (label, entries) => {
    for (const [path, text] of Object.entries(entries)) console.log(label, text == null ? '移除' : '更新', path);
  };
  console.log('目标站点', origin);
  show('取回到本地', plan.incoming);
  show('送到后台待确认区', plan.outgoing);
  if (plan.conflicts.length) {
    const records = {};
    const folder = join(state, 'conflicts', id, String(Date.now()));
    for (const path of plan.conflicts) {
      records[path] = hashFile(files[path]);
      console.error('双方都已修改', path);
      if (!preview) {
        if (local[path] !== undefined) await atomicWrite(join(folder, 'local', path), local[path]);
        if (files[path] !== undefined) await atomicWrite(join(folder, 'remote', path), files[path]);
      }
    }
    if (!preview) {
      await atomicWrite(conflictPath, pretty(records));
      console.error('两份内容已保留在', folder);
    }
    throw new Error('未改动两端原稿。合并后运行 npm run content:sync -- --resolved=相对路径，多处冲突可重复传入参数。');
  }
  if (preview) return console.log('仅列出变更，未写入文件或线上内容。');
  if (Object.keys(plan.outgoing).length) {
    if (revision(await readDisk(repo)) !== revision(local)) throw new Error('文件在同步期间有变化，请重新同步');
    const result = await request({ version: remote.version, changes: plan.outgoing });
    if (!result.staged) throw new Error('服务器未确认保存');
  }
  if (Object.keys(plan.incoming).length) await commitDisk(repo, revision(local), plan.incoming);
  await atomicWrite(baselinePath, pretty({ origin, hashes: plan.next }));
  if (existsSync(conflictPath)) await atomicWrite(conflictPath, '{}\n');
  console.log('同步完成。未提交 Git，未发布任何内容。');
  if (Object.keys(plan.outgoing).length) console.log('待确认的修改可在后台查看', origin + '/admin/content');
}

main().catch(error => {
  console.error('内容处理失败', error.message);
  process.exitCode = 1;
});
