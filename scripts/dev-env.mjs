import { getPlatformProxy } from 'wrangler';

// 热更新时共用同一个本地数据库代理，禁止连接生产绑定。
const key = Symbol.for('blog.local.bindings');
globalThis[key] ??= getPlatformProxy({ remoteBindings: false });
export const { env } = await globalThis[key];
