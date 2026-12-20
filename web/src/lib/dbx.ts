// Thin wrapper around the DBX Host Bridge (`window.dbxPlugin`).
// Capabilities are always probed before privileged calls so old hosts / the dev
// host degrade gracefully instead of throwing.

import type { ConnectionInfo, QueryResult, TableMeta } from "./types";

export interface DbxApi {
  ready: Promise<unknown>;
  contributionId?: string;
  context?: Record<string, any>;
  locale?: string;
  capabilities?: Record<string, any>;
  invoke(method: string, params?: unknown, options?: { timeoutMs?: number }): Promise<any>;
  request(method: string, params?: unknown): Promise<any>;
  onEvent?(fn: (evt: any) => void): () => void;
  onContext?(fn: (ctx: any) => void): () => void;
  queryData?(req: any): Promise<QueryResult>;
  getConnections?(): Promise<ConnectionInfo[]>;
  connections?: { list?(): Promise<ConnectionInfo[]> };
  getTableMetadata?(req: any): Promise<TableMeta>;
  openWorkbench?(id: string, context?: unknown): Promise<any>;
  setTitle?(title: string | null): Promise<any>;
  copy?(text: string): Promise<any>;
  /** Clipboard image write (desktop host; gated by capabilities.clipboardImageWrite). */
  copyImage?(options: any, data?: any): Promise<any>;
  /** File save transfer handles (desktop host; gated by capabilities.fileTransfer.beginSave). */
  fileTransfer?: {
    beginSave?(options: { name?: string; contentType?: string; size?: number }): Promise<{ handleId: string; chunkBytes?: number } | null>;
    write?(handleId: string, offset: number, data: Uint8Array | string): Promise<any>;
    finish?(handleId: string): Promise<any>;
    cancel?(handleId: string): Promise<any>;
  };
  ai?: {
    openConversation?(opts: any): Promise<any>;
    setRecommendations?(opts: any): Promise<any>;
    clearRecommendations?(): Promise<any>;
  };
}

export interface DbxEnv {
  api: DbxApi;
  capabilities: Record<string, any>;
  context: Record<string, any>;
  contributionId: string;
  locale: string;
}

declare global {
  interface Window {
    dbxPlugin?: DbxApi;
  }
}

export async function initDbx(): Promise<DbxEnv> {
  const api = window.dbxPlugin;
  if (!api) {
    throw new Error("未检测到 DBX 宿主桥（window.dbxPlugin）。请在 DBX 中打开本插件。");
  }
  await api.ready;
  return {
    api,
    capabilities: api.capabilities || {},
    context: api.context || {},
    contributionId: api.contributionId || "",
    locale: api.locale || "zh-CN",
  };
}

export function errorText(error: unknown): string {
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return String(error);
}

/** Saved DBX connections, or `null` when the host does not support the API. */
export async function listConnections(env: DbxEnv): Promise<ConnectionInfo[] | null> {
  if (!env.capabilities.connectionsApi) return null;
  const api = env.api;
  try {
    let raw: any;
    if (typeof api.getConnections === "function") raw = await api.getConnections();
    else if (api.connections && typeof api.connections.list === "function") raw = await api.connections.list();
    else return null;
    const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.connections) ? raw.connections : [];
    return list.map((c) => ({
      id: String(c.id),
      name: String(c.name ?? c.id),
      dbType: String(c.dbType ?? c.dialect ?? ""),
      dialect: c.dialect,
      connected: Boolean(c.connected ?? c.isConnected),
      readOnly: Boolean(c.readOnly),
      database: c.database ?? null,
      schema: c.schema ?? null,
    }));
  } catch {
    return null;
  }
}

export function hasDataApi(env: DbxEnv): boolean {
  return Boolean(env.capabilities.dataApi) && typeof env.api.queryData === "function";
}

export async function queryData(
  env: DbxEnv,
  req: { connectionId: string; database?: string | null; schema?: string | null; sql: string; maxRows?: number; timeoutMs?: number },
): Promise<QueryResult> {
  if (!hasDataApi(env)) {
    throw new Error("当前宿主不支持只读数据查询（需要 Host API 1.4 与 host.data:read 权限）");
  }
  const params: Record<string, unknown> = {
    connectionId: req.connectionId,
    sql: req.sql,
    maxRows: req.maxRows ?? 1000,
    timeoutMs: req.timeoutMs ?? 20000,
  };
  if (req.database) params.database = req.database;
  if (req.schema) params.schema = req.schema;
  return await env.api.queryData!(params);
}

export async function getTableMetadata(
  env: DbxEnv,
  req: { connectionId: string; database?: string | null; schema?: string | null; table: string },
): Promise<TableMeta | null> {
  if (!env.capabilities.schemaMetadataApi || typeof env.api.getTableMetadata !== "function") return null;
  try {
    return await env.api.getTableMetadata(req);
  } catch {
    return null;
  }
}
