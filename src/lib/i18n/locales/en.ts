import type { Messages } from '../types';

// 英文只用于关于页，其他页面沿用中文。
export default {
  'about.language': 'Page language',
  'about.profiles': 'Profiles',
  'about.society': 'Astrmira Research Society',
  'about.research': 'What am I researching?',
  'about.hobbies': 'What are my hobbies?',
  'common.skip': 'Skip to content',
} as const satisfies Partial<Messages>;
