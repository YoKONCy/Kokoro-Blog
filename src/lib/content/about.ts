import { canonicalText, markdown, normalizeAvatarUrl, type Changes, type Files, type Library } from './model.ts';

/** 两种语言独立保存。未改动的原稿保留原有 YAML 格式和注释。 */
export function editAbout(form: FormData, { about, aboutEn }: Library, files: Files): Changes {
  const changes: Changes = {};
  const field = (key: string, fallback = '') => String(form.get('setting.about.' + key) ?? fallback).trim();

  function interests(prefix: string) {
    const fields: { research?: string[]; hobbies?: string } = {};
    if (form.has('setting.about.' + prefix + 'research')) {
      fields.research = field(prefix + 'research').split(/\r?\n/).map(topic => topic.trim()).filter(Boolean);
    }
    if (form.has('setting.about.' + prefix + 'hobbies')) fields.hobbies = field(prefix + 'hobbies');
    return fields;
  }

  function update(path: string, current: Record<string, unknown>, fields: Record<string, unknown>, key: string) {
    const raw = form.get('setting.about.' + key);
    if (typeof raw !== 'string') return;
    const content = canonicalText(raw);
    if (content === current.content && Object.entries(fields).every(([name, value]) =>
      JSON.stringify(current[name]) === JSON.stringify(value))) return;
    changes[path] = markdown(files[path], fields, content);
  }

  const avatar = normalizeAvatarUrl(field('avatar'));
  if (avatar === null) throw new Error('about.md · 请填写站内图片路径或 HTTP(S) 网址');
  update('about.md', about, {
    title: field('title') || '关于我', avatar, showAvatar: form.has('setting.about.show_avatar'),
    role: field('role', about.role) || undefined, description: field('description', about.description) || undefined,
    steam: field('steam', about.steam) || undefined, ...interests(''),
  }, 'content');
  update('about.en.md', aboutEn, {
    title: field('en.title') || 'About Me', role: field('en.role'),
    description: field('en.description'),
    institute: field('en.institute') || undefined, society: field('en.society') || undefined,
    ...interests('en.'),
  }, 'en.content');
  return changes;
}
