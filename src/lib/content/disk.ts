/** 仅供本机开发服务和命令行使用。线上 Worker 不访问本机磁盘。 */
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { applyChanges, assertPath, canonicalText, EditConflict, parseFiles, revision, roots, type Changes, type Files } from './model.ts';

async function verifyEntry(path: string) {
  try {
    const stat = await lstat(path);
    if (stat.isSymbolicLink()) throw new Error('内容目录不允许符号链接 ' + path);
    return stat;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function contentPath(repo: string, key: string) {
  assertPath(key);
  let path = repo;
  for (const part of ['src', 'content', ...key.split('/')]) {
    path = join(path, part);
    await verifyEntry(path);
  }
  return path;
}

export async function readDisk(repo: string): Promise<Files> {
  const files: Files = {};
  async function read(key: string) {
    const path = await contentPath(repo, key);
    files[key] = canonicalText(await readFile(path, 'utf8'));
  }
  async function collect(name: string) {
    const path = join(repo, 'src/content', name);
    if (!await verifyEntry(path)) return;
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('内容目录不允许符号链接 ' + entry.name);
      const key = name + '/' + entry.name;
      if (entry.isDirectory()) await collect(key);
      else if (entry.isFile() && entry.name.endsWith('.md')) await read(key);
    }
  }
  for (const key of roots) await read(key);
  await collect('blog');
  await collect('drafts');
  return files;
}

export async function syncDirectory(repo: string, create = true) {
  const folder = join(repo, '.content-sync');
  await verifyEntry(folder);
  if (create) await mkdir(folder, { recursive: true, mode: 0o700 });
  return folder;
}

export async function atomicWrite(path: string, data: string) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
  try {
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

async function replace(repo: string, key: string, text: string | null) {
  const path = await contentPath(repo, key);
  if (text === null) await unlink(path);
  else await atomicWrite(path, text);
}

/** 写前复查版本。批量改名先创建新文件，失败时还原已完成的步骤。 */
export async function commitDisk(repo: string, expected: string, changes: Changes) {
  const state = await syncDirectory(repo);
  const lock = join(state, 'write.lock');
  let handle;
  try {
    handle = await open(lock, 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new EditConflict('另一项保存正在执行，请稍后重试');
    throw error;
  }
  try {
    const before = await readDisk(repo);
    if (revision(before) !== expected) throw new EditConflict('本地文件已变更，请保留编辑内容并重新载入');
    const after = applyChanges(before, changes);
    parseFiles(after);
    const keys = Object.keys(changes).filter(key => before[key] !== after[key]);
    keys.sort((a, b) => Number(changes[a] === null) - Number(changes[b] === null));
    const backup = join(state, 'backups', Date.now() + '-' + randomUUID());
    const written: string[] = [];
    try {
      for (const key of keys) {
        const path = await contentPath(repo, key);
        const present = await verifyEntry(path) ? canonicalText(await readFile(path, 'utf8')) : undefined;
        if (present !== before[key]) throw new EditConflict(key + ' 已被其他编辑器修改');
        if (present !== undefined) await atomicWrite(join(backup, key), present);
        await replace(repo, key, after[key] ?? null);
        written.push(key);
      }
    } catch (error) {
      for (const key of written.reverse()) {
        const path = await contentPath(repo, key);
        const current = await verifyEntry(path) ? canonicalText(await readFile(path, 'utf8')) : undefined;
        if (current === after[key]) await replace(repo, key, before[key] ?? null);
      }
      throw error;
    }
    return after;
  } finally {
    await handle.close();
    await unlink(lock);
  }
}
