/** 与 Host 的 JSON RPC(fetch 版 host.call)。 */
export declare function api<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T>;
