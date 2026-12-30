/** 前端按成功标记区分接口返回的数据和错误。 */
export type ApiResult<T> = { success: true; data: T } | { success: false; error: string };
