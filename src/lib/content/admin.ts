import type { Changes, Library, Files } from './model';
import { contentOf, getState, problem, requireVersion, saveChanges } from './store';

export function field(form: FormData, key: string) {
  return form.get(key)?.toString() ?? '';
}

type FormEditor = (form: FormData, content: Library, files: Files) => Changes;

/** 后台表单共用文件版本校验。保存失败时返回输入，供原表单回显。 */
export async function editForm(db: D1Database | undefined, request: Request, editor: FormEditor) {
  let state = await getState(db);
  let submitted: FormData | null = null;
  let message = '';
  let messageType = '';
  if (request.method === 'POST' && db) {
    try {
      submitted = await request.formData();
      const expected = field(submitted, 'version');
      requireVersion(state, expected);
      const changes = editor(submitted, contentOf(state), state.live);
      await saveChanges(db, state, expected, changes);
      state = await getState(db);
      submitted = null;
      message = import.meta.env.DEV ? '已写入本地内容文件' : '已保存，可通过内容同步命令取回原稿';
      messageType = 'success';
    } catch (error) {
      message = problem(error);
      messageType = 'error';
    }
  }
  // 回显的是旧稿时保留它原来的版本，重复提交不能覆盖别人的新稿。
  const version = submitted ? field(submitted, 'version') : state.version;
  return { ...contentOf(state), version, message, messageType, submitted };
}
