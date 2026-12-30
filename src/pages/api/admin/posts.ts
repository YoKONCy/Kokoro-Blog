/** 帖文管理接口。草稿与已发布原稿共用文件版本保护。 */
import type { APIRoute } from 'astro';
import { validateSession } from '@/lib/cloudflare/d1';
import { getDB } from '@/lib/cloudflare/env';
import { createPostSchema, updatePostSchema, validateInput } from '@/lib/validation';
import { contentOf, getState, problem, requireVersion, saveChanges } from '@/lib/content/store';
import { EditConflict } from '@/lib/content/model';
import { editPost } from '@/lib/content/posts';

export const prerender = false;
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

const handle: APIRoute = async ({ request, cookies, url }) => {
  const db = await getDB();
  const token = cookies.get('session')?.value;
  if (!db || !token || !(await validateSession(db, token))) {
    return reply({ success: false, error: '请先登录' }, 401);
  }
  try {
    const state = await getState(db);
    const { posts } = contentOf(state);
    if (request.method === 'GET') {
      return reply({ success: true, version: state.version, data: posts.map(({ content, path, ...post }) => post) });
    }
    const expected = request.headers.get('X-Content-Version');
    requireVersion(state, expected);
    if (request.method === 'DELETE') {
      const article = posts.find(post => post.id === url.searchParams.get('id'));
      if (!article) return reply({ success: false, error: '帖文不存在' }, 404);
      const version = await saveChanges(db, state, expected, { [article.path]: null });
      return reply({ success: true, data: { version, message: '删除成功' } });
    }
    const body = await request.json();
    const data = request.method === 'POST' ? validateInput(createPostSchema, body) : validateInput(updatePostSchema, body);
    if (data instanceof Response) return data;
    const old = 'id' in data ? posts.find(post => post.id === data.id) : undefined;
    if ('id' in data && !old) return reply({ success: false, error: '帖文不存在' }, 404);
    if (data.slug && posts.some(p => p.slug === data.slug && p.id !== old?.id)) {
      return reply({ success: false, error: '该路径已有帖文或草稿' }, 409);
    }
    const { changes, id } = editPost(state.live, data, old);
    const version = await saveChanges(db, state, expected, changes);
    return reply({ success: true, data: { id, version, message: '已保存' } }, old ? 200 : 201);
  } catch (error) {
    return reply({ success: false, error: problem(error) }, error instanceof EditConflict ? 409 : 400);
  }
};

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
