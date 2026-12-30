import { applyChanges, assertPath, diffFiles, digest, EditConflict, parseFiles, revision, type Changes, type Files } from './model.ts';
import { hashFile, writeCloud, type CloudState } from './cloud.ts';

/** 只用文件指纹比较版本，时间戳和两端时钟不参与冲突判定。 */
export type Fingerprints = Record<string, string>;
export function hashes(files: Files): Fingerprints {
  return Object.fromEntries(Object.entries(files).map(([path, file]) => [path, digest(file)]));
}

export function syncVersion(state: CloudState) {
  return digest([state.generation, revision(state.source), state.version, revision(state.working)].join('/'));
}

export function snapshot(state: CloudState) {
  return {
    format: 1 as const, base: hashes(state.source), files: state.working,
    version: syncVersion(state), collisions: state.collisions,
  };
}

export function planSync(local: Files, remote: Files, base: Fingerprints, first: boolean, pullOnly = false) {
  const incoming: Changes = {};
  const outgoing: Changes = {};
  const conflicts: string[] = [];
  const next = { ...base };
  const paths = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const path of [...paths].sort()) {
    assertPath(path);
    const left = hashFile(local[path]);
    const right = hashFile(remote[path]);
    const previous = base[path] ?? '-';
    if (left === right) {
      next[path] = left;
    } else if (left === previous || (first && left === '-')) {
      incoming[path] = remote[path] ?? null;
      next[path] = right;
    } else if (right === previous) {
      if (!pullOnly) {
        outgoing[path] = local[path] ?? null;
        next[path] = left;
      }
    } else {
      conflicts.push(path);
    }
  }
  if (!conflicts.length) {
    parseFiles(applyChanges(local, incoming));
    parseFiles(applyChanges(remote, outgoing));
  }
  return { incoming, outgoing, conflicts, next };
}

/** 同步令牌只允许写入待确认区，正式发布必须由后台登录会话确认。 */
export async function stageChanges(db: D1Database, state: CloudState, expected: string, updates: Changes) {
  if (state.collisions.length || syncVersion(state) !== expected) throw new EditConflict('线上内容有新修改或待处理的冲突，请重新同步');
  const proposed = applyChanges(state.working, updates);
  const changes = diffFiles(state.working, proposed);
  if (!Object.keys(changes).length) return state.working;
  return writeCloud(db, state, 'stage', changes);
}

export async function reviewChanges(db: D1Database, state: CloudState, expected: string, action: string) {
  if (syncVersion(state) !== expected) throw new EditConflict('待确认的内容已变化，请重新载入后核对');
  if (action === 'publish' && !state.collisions.length) {
    return writeCloud(db, state, 'live', diffFiles(state.live, state.working), { clearStage: true });
  }
  if (action === 'discard' && !state.collisions.length) {
    return writeCloud(db, state, 'live', {}, { clearStage: true });
  }
  if (state.collisions.length && (action === 'keep-source' || action === 'restage')) {
    const changes: Changes = {};
    if (action === 'restage') {
      for (const item of state.collisions) changes[item.path] = item.text;
    }
    return writeCloud(db, state, 'stage', changes, { archiveConflicts: true });
  }
  throw new EditConflict('请先处理冲突或选择有效操作');
}
