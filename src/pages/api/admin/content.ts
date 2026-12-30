/**
 * 站长使用的内容同步端点。专用密钥不授予发布或修改后台账号的权限。
 */
import { timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getCloudflareEnv } from '@/lib/cloudflare/env';
import { EditConflict, type Changes } from '@/lib/content/model';
import { getState, problem } from '@/lib/content/store';
import { snapshot, stageChanges } from '@/lib/content/sync';
import { legacyArchive } from '@/lib/content/cloud';

export const prerender = false;

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Authorization',
  } });
}

const handle: APIRoute = async ({ request, url }) => {
  const { DB, BLOG_CONTENT_TOKEN: secret } = await getCloudflareEnv();
  if (import.meta.env.DEV || typeof secret !== 'string' || !/^[!-~]{32,}$/.test(secret)) {
    return reply({ error: '远程内容同步未启用' }, 404);
  }
  const encoder = new TextEncoder();
  const expected = encoder.encode('Bearer ' + secret);
  const actual = encoder.encode(request.headers.get('authorization') ?? '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return reply({ error: '请检查内容同步密钥' }, 401);
  }
  if (!DB) return reply({ error: '内容存储暂时不可用' }, 503);
  try {
    const state = await getState(DB);
    if (request.method === 'GET' && url.searchParams.has('legacy')) {
      return reply({ format: 1, legacy: await legacyArchive(DB, state.source) });
    }
    if (request.method === 'GET') return reply(snapshot(state));
    if (!request.headers.get('content-type')?.startsWith('application/json')) {
      return reply({ error: '请提交 JSON 内容' }, 415);
    }
    const { version, changes } = await request.json() as { version: string; changes: Changes };
    if (!version || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
      return reply({ error: '缺少同步版本或变更文件' }, 400);
    }
    await stageChanges(DB, state, version, changes);
    return reply({ staged: true });
  } catch (error) {
    return reply({ error: problem(error) }, error instanceof EditConflict ? 409 : 400);
  }
};

export const GET = handle;
export const POST = handle;
