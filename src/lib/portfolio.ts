import type { Home } from './content/model';

/** 首页、搜索和个人资料引用同一份首页文档。 */
export function searchPortfolio(query: string, { projects, studies }: Home) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const matches = [...projects, ...studies].filter(item => {
    const extra = 'paper' in item ? [item.paper, item.id] : [item.keywords, ...item.tools, item.url];
    const text = [item.title, item.topic, item.description, ...extra].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
  const exact = (title: string) => Number(title.toLowerCase() === terms.join(' '));
  return matches.sort((a, b) => exact(b.title) - exact(a.title));
}
