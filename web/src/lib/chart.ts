// Chart document helpers: constants, dataset construction and the ECharts option builder.
// The canvas card, the "test chart" preview and the result view all share `buildOption`
// so a preview can never drift from what the canvas renders.

import type { CheckItem, ChartDoc, ChartKind, Dataset, QueryResult } from "./types";

export const DEFAULT_WORKBENCH_ID = "io.github.immask-rgb.dbx-charts-workbench.workbench";
export const RESULT_VIEW_ID = "io.github.immask-rgb.dbx-charts-workbench.result";
export const WORKSPACE_DB_TYPE = "dbx-charts-workspace";

export interface ChartTypeInfo {
  kind: ChartKind;
  label: string;
  desc: string;
  coming?: boolean;
}

export const CHART_TYPES: ChartTypeInfo[] = [
  { kind: "line", label: "折线图", desc: "趋势 / 时间序列" },
  { kind: "area", label: "面积图", desc: "趋势与累计量" },
  { kind: "bar", label: "柱状图", desc: "类别对比 / 堆叠" },
  { kind: "hbar", label: "条形图", desc: "排名 / 类别对比" },
  { kind: "combo", label: "组合图", desc: "柱 + 线 / 双轴混搭" },
  { kind: "scatter", label: "散点图", desc: "相关性 / 分布 / 拟合" },
  { kind: "bubble", label: "气泡图", desc: "第三维大小对比" },
  { kind: "pie", label: "饼图 / 环图", desc: "占比构成" },
  { kind: "boxplot", label: "箱线图", desc: "分布 / 四分位 / 离群" },
  { kind: "histogram", label: "直方图", desc: "数值频数分布" },
  { kind: "radar", label: "雷达图", desc: "多指标评估" },
  { kind: "heatmap", label: "热力图", desc: "二维矩阵 / 强度分布" },
  { kind: "kline", label: "K 线图", desc: "开盘 / 最高 / 最低 / 收盘" },
  { kind: "pareto", label: "帕累托图", desc: "降序柱 + 累计占比" },
  { kind: "waterfall", label: "瀑布图", desc: "增减构成 / 累计变化" },
];

export const KIND_LABELS: Record<string, string> = {
  line: "折线图",
  scatter: "散点图",
  bubble: "气泡图",
  bar: "柱状图",
  hbar: "条形图",
  area: "面积图",
  combo: "组合图",
  boxplot: "箱线图",
  histogram: "直方图",
  radar: "雷达图",
  heatmap: "热力图",
  kline: "K 线图",
  pareto: "帕累托图",
  waterfall: "瀑布图",
  pie: "饼图 / 环图",
};

export const PALETTES: string[][] = [
  ["#165DFF", "#00B42A", "#FF7D00", "#F53F3F"],
  ["#7C3AED", "#EC4899", "#F59E0B", "#06B6D4"],
  ["#0F766E", "#14B8A6", "#F59E0B", "#EF4444"],
  ["#1D2129", "#4E5969", "#86909C", "#C9CDD4"],
];
export const PALETTE_LABELS = ["蓝绿", "紫粉", "青橙", "墨色"];

let idCounter = 0;
export function uid(prefix = "id"): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function nowHM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] || kind;
}

/** Font Awesome icon class for a chart kind (matches the prototype's tree icons). */
export function kindIcon(kind: string | undefined): string {
  switch (kind) {
    case "scatter":
    case "bubble":
      return "fa-solid fa-braille";
    case "bar":
    case "hbar":
    case "combo":
    case "boxplot":
    case "histogram":
      return "fa-solid fa-chart-simple";
    case "radar":
      return "fa-solid fa-bullseye";
    case "heatmap":
      return "fa-solid fa-table-columns";
    case "kline":
      return "fa-solid fa-chart-line";
    case "pareto":
    case "waterfall":
      return "fa-solid fa-chart-simple";
    case "pie":
      return "fa-solid fa-chart-pie";
    case "area":
    case "line":
    default:
      return "fa-solid fa-chart-line";
  }
}

export function defaultChartDoc(kind: ChartKind, name: string): ChartDoc {
  return {
    schemaVersion: 1,
    id: "",
    name,
    kind,
    title: name,
    legend: true,
    anim: true,
    palette: 0,
    dual: false,
    yLog: false,
    grid: true,
    xName: "X",
    yName: "Y",
    datasets: [],
    fit: { enabled: false, degree: 1, mode: "linear", outliers: true, threshold: 3, formula: "a*exp(-b*x)+c", params: [{ name: "a", initial: 1 }, { name: "b", initial: 0.5 }, { name: "c", initial: 0 }] },
  };
}

export function emptyDataset(partial: Partial<Dataset> = {}): Dataset {
  return {
    id: partial.id ?? uid("ds"),
    name: partial.name ?? "数据集",
    connectionId: partial.connectionId ?? null,
    conn: partial.conn ?? "未选择连接",
    connKey: partial.connKey ?? "other",
    database: partial.database ?? null,
    schema: partial.schema ?? null,
    mode: partial.mode ?? "sql",
    table: partial.table ?? "",
    sql: partial.sql ?? "",
    columns: partial.columns ?? [],
    xField: partial.xField ?? "",
    yField: partial.yField ?? "",
    rows: partial.rows ?? 0,
    fetchedAt: partial.fetchedAt ?? "",
    truncated: partial.truncated ?? false,
    maxRows: partial.maxRows ?? 5000,
    xValues: partial.xValues ?? [],
    values: partial.values ?? [],
    error: partial.error,
  };
}

// ---------------------------------------------------------------------------
// Types, numbers and field guessing
// ---------------------------------------------------------------------------

export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof v === "boolean") return v ? 1 : 0;
  return null;
}

export function isNumericType(dataType: string | undefined | null): boolean {
  if (!dataType) return false;
  return /(^|[^a-z])(int|integer|bigint|smallint|tinyint|mediumint|int2|int4|int8|serial|bigserial|smallserial|numeric|decimal|number|real|float|float4|float8|double|money|long|short)([^a-z]|$)/i.test(
    dataType,
  );
}

export function connKeyOf(dbType: string | undefined | null): string {
  const t = String(dbType || "").toLowerCase();
  if (/mysql|maria|tidb|oceanbase|doris|starrocks|goldendb|clickhouse/.test(t)) return "mysql";
  if (/postgres|pg/.test(t)) return "pg";
  if (/sqlite/.test(t)) return "sqlite";
  return "other";
}

/** Pick default X (category/text) and Y (numeric) columns. */
export function guessFields(columns: string[], rows: unknown[][], numericHints?: (boolean | undefined)[]): { xField: string; yField: string } {
  const n = columns.length;
  if (!n) return { xField: "", yField: "" };
  const isNum = (i: number): boolean => {
    const hint = numericHints?.[i];
    if (hint !== undefined) return hint;
    return rows.some((r) => toNumber(Array.isArray(r) ? r[i] : null) !== null);
  };
  const numeric = columns.map((_, i) => isNum(i));
  if (numeric.every(Boolean)) {
    return { xField: columns[0], yField: columns[1] ?? columns[0] };
  }
  const xIdx = Math.max(0, numeric.findIndex((v) => !v));
  // Prefer a numeric column to the right of X (avoids picking a leading `id` column as Y).
  let yIdx = numeric.findIndex((v, i) => v && i !== xIdx && i > xIdx);
  if (yIdx < 0) yIdx = numeric.findIndex((v, i) => v && i !== xIdx);
  if (yIdx < 0) yIdx = columns.findIndex((_, i) => i !== xIdx);
  if (yIdx < 0) yIdx = xIdx;
  return { xField: columns[xIdx], yField: columns[yIdx] };
}

export interface ConnLite {
  id: string;
  name: string;
  dbType: string;
  database?: string | null;
  schema?: string | null;
}

/** Convert a `host.data:read` result into a chart dataset, preserving field mapping where possible. */
export function datasetFromQuery(
  conn: ConnLite,
  name: string,
  mode: "sql" | "table",
  table: string,
  sql: string,
  result: QueryResult,
  prev?: Dataset,
): Dataset {
  const rawColumns: any[] = Array.isArray(result?.columns) ? result.columns : [];
  const columns: string[] = rawColumns.map((c) => (typeof c === "string" ? c : String(c?.name ?? ""))).filter(Boolean);
  const typeHints: (boolean | undefined)[] = rawColumns.map((c) => (typeof c === "string" ? undefined : isNumericType(c?.dataType)));
  const rows: unknown[][] = Array.isArray(result?.rows) ? result.rows : [];
  const guessed = guessFields(columns, rows, typeHints);
  const xField = prev && columns.includes(prev.xField) ? prev.xField : guessed.xField;
  const yField = prev && columns.includes(prev.yField) ? prev.yField : guessed.yField;
  const xi = columns.indexOf(xField);
  const yi = columns.indexOf(yField);
  const xValues = rows.map((r) => {
    if (xi < 0 || !Array.isArray(r)) return null;
    const v = r[xi];
    if (v === null || v === undefined) return null;
    return typeof v === "object" ? JSON.stringify(v) : (v as string | number);
  });
  const values = rows.map((r) => (yi >= 0 && Array.isArray(r) ? toNumber(r[yi]) : null));
  const sizeField = prev?.sizeField && columns.includes(prev.sizeField) ? prev.sizeField : "";
  const si = sizeField ? columns.indexOf(sizeField) : -1;
  const sizeValues = si >= 0 ? rows.map((r) => (Array.isArray(r) ? toNumber(r[si]) : null)) : [];
  const cellText = (v: any) => {
    if (v === null || v === undefined) return null;
    return typeof v === "object" ? JSON.stringify(v) : (v as string | number);
  };
  // Heatmap: Y category column (X category = xField, numeric value = yField)
  const heatYField = prev?.heatYField && columns.includes(prev.heatYField) ? prev.heatYField : "";
  const hyi = heatYField ? columns.indexOf(heatYField) : -1;
  const heatYValues = hyi >= 0 ? rows.map((r) => cellText(Array.isArray(r) ? r[hyi] : null)) : [];
  // K-line: OHLC columns
  const kf = prev?.klineFields || {};
  const kcol = (name?: string) => (name && columns.includes(name) ? columns.indexOf(name) : -1);
  const kOpen = kcol(kf.open);
  const kHigh = kcol(kf.high);
  const kLow = kcol(kf.low);
  const kClose = kcol(kf.close);
  const klineValues =
    kOpen >= 0 && kHigh >= 0 && kLow >= 0 && kClose >= 0
      ? {
          open: rows.map((r) => toNumber(Array.isArray(r) ? r[kOpen] : null)),
          high: rows.map((r) => toNumber(Array.isArray(r) ? r[kHigh] : null)),
          low: rows.map((r) => toNumber(Array.isArray(r) ? r[kLow] : null)),
          close: rows.map((r) => toNumber(Array.isArray(r) ? r[kClose] : null)),
        }
      : undefined;
  // Error bars: ± error column
  const errField = prev?.errField && columns.includes(prev.errField) ? prev.errField : "";
  const ei = errField ? columns.indexOf(errField) : -1;
  const errValues = ei >= 0 ? rows.map((r) => toNumber(Array.isArray(r) ? r[ei] : null)) : [];
  return {
    id: prev?.id ?? uid("ds"),
    name: prev?.name || name,
    connectionId: conn.id,
    conn: `${conn.dbType || "DB"} · ${conn.name}`,
    connKey: connKeyOf(conn.dbType),
    database: prev?.database ?? conn.database ?? null,
    schema: prev?.schema ?? conn.schema ?? null,
    mode,
    table,
    sql,
    columns,
    xField,
    yField,
    rows: rows.length,
    fetchedAt: nowHM(),
    truncated: Boolean(result?.truncated),
    maxRows: prev?.maxRows ?? 5000,
    xValues,
    values,
    sizeField: sizeField || undefined,
    sizeValues,
    heatYField: heatYField || undefined,
    heatYValues,
    klineValues,
    errField: errField || undefined,
    errValues,
    error: undefined,
  };
}

/** First SQL keyword, skipping leading whitespace and comments. */
export function firstSqlKeyword(sql: string): string {
  let s = String(sql || "");
  for (;;) {
    s = s.replace(/^\s+/, "");
    if (s.startsWith("--")) {
      const i = s.indexOf("\n");
      s = i < 0 ? "" : s.slice(i + 1);
      continue;
    }
    if (s.startsWith("/*")) {
      const i = s.indexOf("*/");
      s = i < 0 ? "" : s.slice(i + 2);
      continue;
    }
    break;
  }
  const m = s.match(/^([A-Za-z]+)/);
  return m ? m[1].toUpperCase() : "";
}

/**
 * Client-side first-word guard used before calling `host.data:read`.
 * The authoritative read-only gate is DBX's host SQL risk classifier (writes, DDL,
 * locking reads, multiple statements and USE are rejected there); this guard only
 * stops obviously non-read statements early and is not a security boundary.
 */
export function isLikelyReadOnlySql(sql: string): boolean {
  return ["SELECT", "WITH", "SHOW", "DESCRIBE", "DESC", "EXPLAIN", "PRAGMA", "VALUES"].includes(firstSqlKeyword(sql));
}

function quoteIdent(dbType: string, name: string): string {
  const t = dbType.toLowerCase();
  if (/mysql|maria|tidb|oceanbase|doris|starrocks|goldendb|clickhouse|tdengine|taos/.test(t)) return "`" + name.replace(/`/g, "``") + "`";
  if (/sqlserver|mssql/.test(t)) return "[" + name.replace(/]/g, "]]") + "]";
  return '"' + name.replace(/"/g, '""') + '"';
}

/** Quoted, qualified table reference (database/schema prefixes depend on the dialect). */
export function qualifiedTableName(
  conn: { dbType?: string; database?: string | null; schema?: string | null },
  ds: { table?: string; database?: string | null; schema?: string | null },
): string {
  const dbType = String(conn.dbType || "");
  const table = String(ds.table || "").trim();
  if (!table) return "";
  const t = dbType.toLowerCase();
  const q = (s: string) => quoteIdent(dbType, s);
  if (/sqlite/.test(t)) return q(table);
  if (/mysql|maria|tidb|oceanbase|doris|starrocks|goldendb|clickhouse|tdengine|taos/.test(t)) {
    const db = ds.database || conn.database || "";
    return `${db ? q(db) + "." : ""}${q(table)}`;
  }
  if (/sqlserver|mssql/.test(t)) {
    const parts = [ds.database || conn.database || "", ds.schema || conn.schema || "", table].filter(Boolean);
    return parts.map(q).join(".");
  }
  const schema = ds.schema || conn.schema || "";
  return `${schema ? q(schema) + "." : ""}${q(table)}`;
}

/** Build a simple read-only SELECT for table-mode datasets. Row count is bounded by host `maxRows`. */
export function buildTableSql(conn: { dbType?: string; database?: string | null; schema?: string | null }, ds: { table?: string; database?: string | null; schema?: string | null }): string {
  const qualified = qualifiedTableName(conn, ds);
  return qualified ? `SELECT * FROM ${qualified}` : "";
}

/** Zero-row SELECT used to discover column names when `host.schema:read` metadata is unavailable. */
export function zeroRowSql(conn: { dbType?: string; database?: string | null; schema?: string | null }, ds: { table?: string; database?: string | null; schema?: string | null }): string {
  const qualified = qualifiedTableName(conn, ds);
  return qualified ? `SELECT * FROM ${qualified} WHERE 1=0` : "";
}

/**
 * Read-only metadata query that lists tables/views of the selected connection (and optional
 * database/schema). It goes through `host.data:read`, so the DBX read-only gate and the
 * per-connection user consent still apply.
 */
export function listTablesSql(
  conn: { dbType?: string; database?: string | null; schema?: string | null },
  database?: string | null,
  schema?: string | null,
): string {
  const t = String(conn.dbType || "").toLowerCase();
  const esc = (v: string) => v.replace(/'/g, "''");
  const db = String(database ?? conn.database ?? "").trim();
  const sch = String(schema ?? conn.schema ?? "").trim();
  if (/sqlite/.test(t)) {
    return "SELECT name AS table_name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name";
  }
  if (/mysql|maria|tidb|oceanbase|doris|starrocks|goldendb/.test(t)) {
    return `SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ${db ? `'${esc(db)}'` : "DATABASE()"} AND TABLE_TYPE IN ('BASE TABLE','VIEW') ORDER BY TABLE_NAME`;
  }
  if (/postgres|kingbase|opengauss/.test(t)) {
    return `SELECT table_name FROM information_schema.tables WHERE table_schema = ${sch ? `'${esc(sch)}'` : "current_schema()"} AND table_type IN ('BASE TABLE','VIEW') ORDER BY table_name`;
  }
  if (/sqlserver|mssql/.test(t)) {
    return `SELECT TABLE_NAME AS table_name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ${sch ? `'${esc(sch)}'` : "SCHEMA_NAME()"} AND TABLE_TYPE IN ('BASE TABLE','VIEW') ORDER BY TABLE_NAME`;
  }
  if (/oracle|dameng/.test(t)) {
    return "SELECT table_name FROM user_tables ORDER BY table_name";
  }
  if (/clickhouse/.test(t)) {
    return `SELECT name AS table_name FROM system.tables WHERE database = ${db ? `'${esc(db)}'` : "currentDatabase()"} ORDER BY name`;
  }
  if (/tdengine|taos/.test(t)) {
    return db
      ? `SELECT table_name FROM information_schema.ins_tables WHERE db_name = '${esc(db)}' ORDER BY table_name`
      : "SELECT table_name FROM information_schema.ins_tables ORDER BY table_name";
  }
  return "SELECT table_name FROM information_schema.tables ORDER BY table_name";
}

// ---------------------------------------------------------------------------
// Paged fetch SQL (count / offset / keyset pagination), all read-only
// ---------------------------------------------------------------------------

export interface PagedSqlOptions {
  strategy: "offset" | "keyset";
  pageSize: number;
  offset: number;
  sortKey?: string;
  lastKey?: unknown;
}

function cleanSqlText(sql: string | undefined | null): string {
  return String(sql || "").trim().replace(/;+\s*$/, "").trim();
}

/** SQL literal for a cursor value coming back from a query result. */
function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "object") return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** COUNT(*) over the same base query (table mode or the user's read-only SQL). */
export function countSql(conn: { dbType?: string }, ds: { mode?: string; table?: string; sql?: string; database?: string | null; schema?: string | null }): string {
  if (ds.mode === "table") {
    const q = qualifiedTableName(conn, ds);
    return q ? `SELECT COUNT(*) AS total FROM ${q}` : "";
  }
  const base = cleanSqlText(ds.sql);
  return base ? `SELECT COUNT(*) AS total FROM (${base}) __dbx_charts_src` : "";
}

/** Parse the total from a COUNT(*) result (first row, first column). */
export function parseCount(result: { columns?: unknown[]; rows?: unknown[][] } | null | undefined): number | null {
  const cell = result && Array.isArray(result.rows) && Array.isArray(result.rows[0]) ? result.rows[0][0] : null;
  const n = toNumber(cell);
  return n === null ? null : Math.max(0, Math.floor(n));
}

function pagedSubquery(base: string, dbType: string): string {
  const t = dbType.toLowerCase();
  if (/oracle/.test(t) && !/sqlserver|mssql/.test(t)) return `(${base}) __dbx_src`;
  return `(${base}) AS __dbx_src`;
}

/**
 * Build the SQL for one page of a paged fetch.
 * - offset: LIMIT/OFFSET (dialect aware; TDengine uses `LIMIT offset, rows`)
 * - keyset: `WHERE <sortKey> > <lastKey> ORDER BY <sortKey> LIMIT n` (stable across pages;
 *   requires a unique, sortable column confirmed by the user)
 * Only read-only SELECT statements are produced.
 */
export function buildPagedSql(
  conn: { dbType?: string; database?: string | null; schema?: string | null },
  ds: { mode?: string; table?: string; sql?: string; database?: string | null; schema?: string | null },
  opts: PagedSqlOptions,
): string {
  const dbType = String(conn.dbType || "");
  const t = dbType.toLowerCase();
  const limit = Math.min(5000, Math.max(1, Math.round(opts.pageSize || 2000)));
  const offset = Math.max(0, Math.floor(opts.offset || 0));
  const isSqlServer = /sqlserver|mssql/.test(t);
  const isOracle = /oracle/.test(t);
  const isTdengine = /tdengine|taos/.test(t);
  const base = ds.mode === "table" ? buildTableSql(conn, ds) : cleanSqlText(ds.sql);
  if (!base) throw new Error(ds.mode === "table" ? "请填写表名" : "请填写只读 SQL");

  const tailOffset = (off: number) => {
    if (isSqlServer || isOracle) return `OFFSET ${off} ROWS FETCH NEXT ${limit} ROWS ONLY`;
    if (isTdengine) return `LIMIT ${off}, ${limit}`;
    return `LIMIT ${limit} OFFSET ${off}`;
  };

  if (opts.strategy === "keyset" && opts.sortKey) {
    const key = quoteIdent(dbType, opts.sortKey);
    const hasLast = opts.lastKey !== null && opts.lastKey !== undefined && opts.lastKey !== "";
    const where = hasLast ? ` WHERE ${key} > ${sqlLiteral(opts.lastKey)}` : "";
    if (ds.mode === "table") {
      return `${base}${where} ORDER BY ${key} ASC ${tailOffset(0)}`;
    }
    const src = pagedSubquery(base, dbType);
    return `SELECT * FROM ${src}${where} ORDER BY ${key} ASC ${tailOffset(0)}`;
  }

  // OFFSET paging
  if (ds.mode === "table") {
    // SQL Server OFFSET/FETCH requires ORDER BY.
    if (isSqlServer) return `${base} ORDER BY (SELECT NULL) ${tailOffset(offset)}`;
    return `${base} ${tailOffset(offset)}`;
  }
  if (isSqlServer) {
    const hasOrderBy = /\border\s+by\b/i.test(base);
    return `${base} ${hasOrderBy ? "" : "ORDER BY (SELECT NULL) "}${tailOffset(offset)}`;
  }
  if (isOracle || isTdengine) return `${base} ${tailOffset(offset)}`;
  return `${base} LIMIT ${limit} OFFSET ${offset}`;
}

/** Column-name query for engines where neither host metadata nor a zero-row SELECT is available. */
export function listColumnsSql(
  conn: { dbType?: string },
  table: string,
  database?: string | null,
): string {
  const t = String(conn.dbType || "").toLowerCase();
  if (/tdengine|taos/.test(t)) {
    const esc = (v: string) => v.replace(/'/g, "''");
    const where = database ? `db_name = '${esc(database)}' AND ` : "";
    return `SELECT col_name, col_type FROM information_schema.ins_columns WHERE ${where}table_name = '${esc(table)}' ORDER BY col_id`;
  }
  return "";
}

/**
 * Read-only metadata query listing databases (or "schemas" for engines where the two are
 * the same, e.g. MySQL / ClickHouse) of a connection. Returns "" when the engine has no
 * database layer (SQLite).
 */
export function listDatabasesSql(conn: { dbType?: string }): string {
  const t = String(conn.dbType || "").toLowerCase();
  if (/sqlite/.test(t)) return "";
  if (/mysql|maria|tidb|oceanbase|doris|starrocks|goldendb/.test(t)) return "SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA ORDER BY SCHEMA_NAME";
  if (/postgres|kingbase|opengauss/.test(t)) return "SELECT datname AS name FROM pg_database WHERE datallowconn = true ORDER BY datname";
  if (/sqlserver|mssql/.test(t)) return "SELECT name FROM sys.databases ORDER BY name";
  if (/oracle/.test(t)) return "SELECT username AS name FROM all_users ORDER BY username";
  if (/dameng/.test(t)) return "SELECT DISTINCT OWNER AS name FROM all_tables ORDER BY OWNER";
  if (/clickhouse/.test(t)) return "SELECT name FROM system.databases ORDER BY name";
  if (/tdengine|taos/.test(t)) return "SELECT name FROM information_schema.ins_databases ORDER BY name";
  return "SELECT schema_name AS name FROM information_schema.schemata ORDER BY schema_name";
}

/**
 * Read-only metadata query listing schemas of the current database. Returns "" for engines
 * where schema == database (MySQL / ClickHouse) or that have no schemas (SQLite).
 */
export function listSchemasSql(conn: { dbType?: string }): string {
  const t = String(conn.dbType || "").toLowerCase();
  if (/sqlite|mysql|maria|tidb|oceanbase|doris|starrocks|goldendb|clickhouse|tdengine|taos/.test(t)) return "";
  if (/postgres|kingbase|opengauss/.test(t)) return "SELECT schema_name AS name FROM information_schema.schemata WHERE schema_name NOT LIKE 'pg_%' AND schema_name <> 'information_schema' ORDER BY schema_name";
  if (/sqlserver|mssql/.test(t)) return "SELECT name FROM sys.schemas WHERE name NOT IN ('guest','INFORMATION_SCHEMA','sys') AND name NOT LIKE 'db_%' ORDER BY name";
  if (/oracle/.test(t)) return "SELECT username AS name FROM all_users ORDER BY username";
  if (/dameng/.test(t)) return "SELECT DISTINCT OWNER AS name FROM all_tables ORDER BY OWNER";
  return "SELECT schema_name AS name FROM information_schema.schemata ORDER BY schema_name";
}

// ---------------------------------------------------------------------------
// ECharts option builder
// ---------------------------------------------------------------------------

const AXIS_TEXT = "#86909C";
const AXIS_LINE = "#E0E3E8";
const SPLIT_LINE = "#EEF0F4";

function categoryKey(x: unknown): string {
  return x === null || x === undefined ? "" : String(x);
}

export function categoriesOf(datasets: Dataset[]): (string | number)[] {
  const seen = new Map<string, string | number>();
  for (const ds of datasets) {
    const xs = Array.isArray(ds.xValues) ? ds.xValues : [];
    for (const x of xs) {
      const k = categoryKey(x);
      if (!seen.has(k)) seen.set(k, x === null || x === undefined ? "" : x);
    }
  }
  return [...seen.values()];
}

function alignedData(ds: Dataset, categories: (string | number)[]): (number | null)[] {
  const map = new Map<string, number | null>();
  const xs = Array.isArray(ds.xValues) ? ds.xValues : [];
  const vs = Array.isArray(ds.values) ? ds.values : [];
  for (let i = 0; i < xs.length; i++) {
    map.set(categoryKey(xs[i]), toNumber(vs[i]));
  }
  return categories.map((c) => map.get(categoryKey(c)) ?? null);
}

/**
 * Escape dynamic text before it is interpolated into an HTML string.
 * ECharts HTML tooltips (tooltip.renderMode = "html", the default) assign the formatter's
 * return value via innerHTML, so any category / series / step label coming from query data
 * must be escaped to prevent stored XSS inside the plugin workbench iframe.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function tooltipBase(trigger: "axis" | "item") {
  return {
    trigger,
    confine: true,
    backgroundColor: "rgba(255,255,255,.97)",
    borderColor: "#E5E6EB",
    borderWidth: 1,
    textStyle: { color: "#1D2129", fontSize: 12 },
    axisPointer: trigger === "axis" ? { type: "line", lineStyle: { color: "#C9CDD4" } } : undefined,
  };
}

function legendBase(doc: ChartDoc, extra: string[] = [], useData = true) {
  const bottom = doc.legendPos === "bottom";
  const out: any = {
    show: doc.legend !== false,
    ...(bottom ? { bottom: 2, left: "center" } : { top: 2, left: 52 }),
    itemWidth: 14,
    itemHeight: 8,
    itemGap: 14,
    icon: "roundRect",
    textStyle: { color: "#4E5969", fontSize: 11 },
  };
  if (useData) out.data = [...doc.datasets.map((d) => d.name), ...extra];
  return out;
}

// ---------------------------------------------------------------------------
// Scatter fitting (least squares polynomial, degree 1 / 2) + robust outliers
// ---------------------------------------------------------------------------

export interface ScatterPoint {
  x: number;
  y: number;
}

export interface ScatterFitResult {
  degree: number;
  coeffs: number[];
  /** display label for the fit series, e.g. 拟合直线（线性） / 拟合曲线（自定义） */
  label: string;
  formula?: string;
  params?: Array<{ name: string; value: number }>;
  n: number;
  r2: number;
  /** robust residual scale (1.4826 * MAD) */
  sigma: number;
  threshold: number;
  residuals: number[];
  outliers: ScatterPoint[];
  predict: (x: number) => number;
  xMin: number;
  xMax: number;
}

function solveLinearSystem(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let piv = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) < 1e-12) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      if (!f) continue;
      for (let c = col; c <= n; c += 1) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

function medianOf(sorted: number[]): number {
  const n = sorted.length;
  if (!n) return 0;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

/** All finite numeric (x, y) pairs across the chart datasets. */
export function collectScatterPoints(datasets: Array<{ xValues?: unknown[]; values?: unknown[] }>): ScatterPoint[] {
  const pts: ScatterPoint[] = [];
  for (const ds of datasets || []) {
    const xs = ds.xValues || [];
    const ys = ds.values || [];
    for (let i = 0; i < xs.length; i += 1) {
      const x = toNumber(xs[i]);
      const y = toNumber(ys[i]);
      if (x !== null && y !== null) pts.push({ x, y });
    }
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Safe custom formula parser (no eval; whitelisted identifiers / functions)
// ---------------------------------------------------------------------------

interface FormulaAst {
  t: "num" | "var" | "param" | "neg" | "op" | "call";
  v?: number;
  name?: string;
  op?: string;
  a?: FormulaAst;
  l?: FormulaAst;
  r?: FormulaAst;
  args?: FormulaAst[];
}

const FIT_FUNCS: Record<string, number> = {
  sin: 1,
  cos: 1,
  tan: 1,
  asin: 1,
  acos: 1,
  atan: 1,
  sinh: 1,
  cosh: 1,
  tanh: 1,
  exp: 1,
  ln: 1,
  log: 1,
  log10: 1,
  sqrt: 1,
  abs: 1,
  floor: 1,
  ceil: 1,
  round: 1,
  pow: 2,
  min: 2,
  max: 2,
};
const FIT_CONSTS: Record<string, number> = { pi: Math.PI };

/**
 * Parse a fit formula like `a*exp(-b*x)+c`.
 * - variable: x
 * - every other identifier (except whitelisted functions and `pi`) is a parameter
 * - operators: + - * / ^ and parentheses; explicit `*` required (no implicit multiplication)
 * Returns `{ ast, params, error }`; never executes user code.
 */
export function parseFitFormula(input: string): { ast?: FormulaAst; params: string[]; error?: string } {
  const src = String(input || "").trim();
  if (!src) return { params: [], error: "公式不能为空" };
  if (src.length > 300) return { params: [], error: "公式过长（最多 300 字符）" };
  let i = 0;
  const params: string[] = [];
  let error = "";
  const fail = (msg: string): never => {
    throw new Error(msg);
  };
  const skip = () => {
    while (i < src.length && /\s/.test(src[i])) i += 1;
  };
  const parseExpr = (): FormulaAst => {
    let left = parseTerm();
    for (;;) {
      skip();
      const c = src[i];
      if (c === "+" || c === "-") {
        i += 1;
        left = { t: "op", op: c, l: left, r: parseTerm() };
        continue;
      }
      return left;
    }
  };
  const parseTerm = (): FormulaAst => {
    let left = parseUnary();
    for (;;) {
      skip();
      const c = src[i];
      if (c === "*" || c === "/") {
        i += 1;
        left = { t: "op", op: c, l: left, r: parseUnary() };
        continue;
      }
      return left;
    }
  };
  const parseUnary = (): FormulaAst => {
    skip();
    const c = src[i];
    if (c === "+") {
      i += 1;
      return parseUnary();
    }
    if (c === "-") {
      i += 1;
      return { t: "neg", a: parseUnary() };
    }
    return parsePower();
  };
  const parsePower = (): FormulaAst => {
    const base = parsePrimary();
    skip();
    if (src[i] === "^") {
      i += 1;
      return { t: "op", op: "^", l: base, r: parseUnary() };
    }
    return base;
  };
  const parsePrimary = (): FormulaAst => {
    skip();
    const c = src[i];
    if (c === undefined) fail("公式不完整");
    if (c === "(") {
      i += 1;
      const e = parseExpr();
      skip();
      if (src[i] !== ")") fail("缺少右括号");
      i += 1;
      return e;
    }
    if (/[0-9.]/.test(c)) {
      const m = src.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!m) fail("数字格式错误");
      i += m![0].length;
      const v = Number(m![0]);
      if (!Number.isFinite(v)) fail(`无效数字 ${m![0]}`);
      return { t: "num", v };
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)!;
      const name = m[0];
      i += name.length;
      skip();
      if (src[i] === "(") {
        const fnName = name.toLowerCase();
        const arity = FIT_FUNCS[fnName];
        if (!arity) fail(`不支持的函数 ${name}()`);
        i += 1;
        const args: FormulaAst[] = [];
        skip();
        if (src[i] !== ")") {
          for (;;) {
            args.push(parseExpr());
            skip();
            if (src[i] === ",") {
              i += 1;
              continue;
            }
            break;
          }
        }
        if (src[i] !== ")") fail(`函数 ${name} 缺少右括号`);
        i += 1;
        if (args.length !== arity) fail(`函数 ${name} 需要 ${arity} 个参数`);
        return { t: "call", name: fnName, args };
      }
      if (name.toLowerCase() === "x") return { t: "var" };
      if (name in FIT_CONSTS) return { t: "num", v: FIT_CONSTS[name] };
      if (!params.includes(name)) params.push(name);
      return { t: "param", name };
    }
    fail(`无法识别的字符 “${c}”`);
    return { t: "num", v: 0 };
  };
  try {
    const ast = parseExpr();
    skip();
    if (i < src.length) fail(`多余内容 “${src.slice(i, i + 12)}”`);
    return { ast, params };
  } catch (e) {
    return { params: [], error: error || (e instanceof Error ? e.message : "公式解析失败") };
  }
}

function evalFitAst(ast: FormulaAst, x: number, vals: Record<string, number>): number {
  switch (ast.t) {
    case "num":
      return ast.v ?? NaN;
    case "var":
      return x;
    case "param":
      return vals[ast.name as string];
    case "neg":
      return -evalFitAst(ast.a as FormulaAst, x, vals);
    case "op": {
      const l = evalFitAst(ast.l as FormulaAst, x, vals);
      const r = evalFitAst(ast.r as FormulaAst, x, vals);
      switch (ast.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return l / r;
        case "^":
          return Math.pow(l, r);
        default:
          return NaN;
      }
    }
    case "call": {
      const a = (ast.args || []).map((n) => evalFitAst(n, x, vals));
      switch (ast.name) {
        case "sin":
          return Math.sin(a[0]);
        case "cos":
          return Math.cos(a[0]);
        case "tan":
          return Math.tan(a[0]);
        case "asin":
          return Math.asin(a[0]);
        case "acos":
          return Math.acos(a[0]);
        case "atan":
          return Math.atan(a[0]);
        case "sinh":
          return Math.sinh(a[0]);
        case "cosh":
          return Math.cosh(a[0]);
        case "tanh":
          return Math.tanh(a[0]);
        case "exp":
          return Math.exp(a[0]);
        case "ln":
        case "log":
          return Math.log(a[0]);
        case "log10":
          return Math.log10(a[0]);
        case "sqrt":
          return Math.sqrt(a[0]);
        case "abs":
          return Math.abs(a[0]);
        case "floor":
          return Math.floor(a[0]);
        case "ceil":
          return Math.ceil(a[0]);
        case "round":
          return Math.round(a[0]);
        case "pow":
          return Math.pow(a[0], a[1]);
        case "min":
          return Math.min(a[0], a[1]);
        case "max":
          return Math.max(a[0], a[1]);
        default:
          return NaN;
      }
    }
  }
  return NaN;
}

export interface CustomFormulaFit {
  coeffs?: number[];
  params?: Array<{ name: string; value: number }>;
  predict?: (x: number) => number;
  error?: string;
}

/**
 * Nonlinear least squares (Levenberg–Marquardt, numeric Jacobian) for a custom formula.
 * Parameters start from `initials` (default 1); at most 6 parameters. For large point sets
 * the parameters are estimated on a 2000-point stride sample and the caller evaluates
 * residuals / R² / outliers on the full data set.
 */
export function fitCustomFormula(points: ScatterPoint[], formula: string, initials: Array<{ name: string; initial: number }>): CustomFormulaFit {
  const parsed = parseFitFormula(formula);
  if (parsed.error || !parsed.ast) return { error: parsed.error || "公式无效" };
  const names = parsed.params;
  if (!names.length) return { error: "公式里至少需要一个参数（例如 a、b）" };
  if (names.length > 6) return { error: `参数过多（最多 6 个，当前 ${names.length} 个）` };
  if (points.length < names.length + 1) return { error: "数据点不足，无法拟合这么多参数" };
  const initMap = new Map(initials.map((p) => [p.name, p.initial]));
  let theta = names.map((n) => {
    const v = initMap.get(n);
    return v !== undefined && Number.isFinite(Number(v)) ? Number(v) : 1;
  });
  let fitPts = points;
  if (points.length > 2000) {
    fitPts = [];
    const step = points.length / 2000;
    for (let k = 0; k < 2000; k += 1) fitPts.push(points[Math.min(points.length - 1, Math.floor(k * step))]);
  }
  const p = names.length;
  const evalAt = (x: number, th: number[]): number => {
    const map: Record<string, number> = {};
    names.forEach((n, idx) => (map[n] = th[idx]));
    return evalFitAst(parsed.ast as FormulaAst, x, map);
  };
  const residualVector = (th: number[]): number[] | null => {
    const r = new Array<number>(fitPts.length);
    for (let idx = 0; idx < fitPts.length; idx += 1) {
      const v = evalAt(fitPts[idx].x, th);
      if (!Number.isFinite(v)) return null;
      r[idx] = v - fitPts[idx].y;
    }
    return r;
  };
  let r = residualVector(theta);
  if (!r) return { error: "公式在当前 x 范围无定义（检查 log/sqrt 定义域、分母是否为 0 等）" };
  let cost = r.reduce((s, v) => s + v * v, 0);
  if (!Number.isFinite(cost)) return { error: "拟合初始值导致残差非有限，请调整初值" };
  let lambda = 1e-2;
  const maxIter = 80;
  for (let iter = 0; iter < maxIter; iter += 1) {
    // numeric Jacobian (forward differences), one row per parameter
    const J: number[][] = Array.from({ length: p }, () => new Array<number>(fitPts.length));
    for (let j = 0; j < p; j += 1) {
      const h = 1e-6 * Math.max(1, Math.abs(theta[j]));
      const th2 = theta.slice();
      th2[j] += h;
      for (let idx = 0; idx < fitPts.length; idx += 1) {
        const base = evalAt(fitPts[idx].x, theta);
        const v2 = evalAt(fitPts[idx].x, th2);
        if (!Number.isFinite(v2) || !Number.isFinite(base)) return { error: "公式在参数扰动下无定义，请检查公式定义域或调整初值" };
        J[j][idx] = (v2 - base) / h;
      }
    }
    let improved = false;
    for (let tries = 0; tries < 8; tries += 1) {
      const A: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
      const g: number[] = new Array<number>(p).fill(0);
      for (let a = 0; a < p; a += 1) {
        for (let b = 0; b < p; b += 1) {
          let s = 0;
          for (let idx = 0; idx < fitPts.length; idx += 1) s += J[a][idx] * J[b][idx];
          A[a][b] = s;
        }
        let s2 = 0;
        for (let idx = 0; idx < fitPts.length; idx += 1) s2 += J[a][idx] * r![idx];
        g[a] = -s2;
      }
      for (let a = 0; a < p; a += 1) A[a][a] += lambda * Math.max(A[a][a], 1e-9);
      const delta = solveLinearSystem(A, g);
      if (!delta || delta.some((v) => !Number.isFinite(v))) {
        lambda *= 10;
        continue;
      }
      const thNew = theta.map((v, idx) => v + delta[idx]);
      const rNew = residualVector(thNew);
      if (!rNew) {
        lambda *= 10;
        continue;
      }
      const costNew = rNew.reduce((s, v) => s + v * v, 0);
      if (Number.isFinite(costNew) && costNew < cost) {
        const stepNorm = Math.sqrt(delta.reduce((s, v) => s + v * v, 0));
        theta = thNew;
        r = rNew;
        cost = costNew;
        lambda = Math.max(lambda / 3, 1e-12);
        improved = true;
        if (stepNorm < 1e-10 * (1 + Math.sqrt(theta.reduce((s, v) => s + v * v, 0)))) iter = maxIter;
        break;
      }
      lambda *= 10;
    }
    if (!improved) break;
  }
  const finalMap: Record<string, number> = {};
  names.forEach((n, idx) => (finalMap[n] = theta[idx]));
  const predict = (x: number): number => evalFitAst(parsed.ast as FormulaAst, x, finalMap);
  for (const pt of points) {
    if (!Number.isFinite(predict(pt.x))) return { error: "拟合结果在某些 x 处无定义（公式定义域或参数异常，请调整公式 / 初值）" };
  }
  return {
    coeffs: theta,
    params: names.map((n, idx) => ({ name: n, value: theta[idx] })),
    predict,
  };
}

/** Shared residual / R² / robust-sigma / outlier statistics for any fit model. */
function buildScatterFitResult(
  points: ScatterPoint[],
  predict: (x: number) => number,
  threshold: number,
  base: { degree: number; coeffs: number[]; label: string; formula?: string; params?: Array<{ name: string; value: number }> },
): ScatterFitResult | null {
  const n = points.length;
  if (!n) return null;
  const residuals: number[] = new Array(n);
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  for (let idx = 0; idx < n; idx += 1) {
    const yhat = predict(points[idx].x);
    if (!Number.isFinite(yhat)) return null;
    residuals[idx] = points[idx].y - yhat;
    ssRes += residuals[idx] * residuals[idx];
    ssTot += (points[idx].y - meanY) ** 2;
  }
  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : ssRes < 1e-12 ? 1 : 0;
  const sorted = [...residuals].sort((a, b) => a - b);
  const med = medianOf(sorted);
  const absDev = residuals.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  let sigma = 1.4826 * medianOf(absDev);
  const dof = Math.max(1, n - (base.degree > 0 ? base.degree + 1 : 0));
  if (!(sigma > 1e-12)) sigma = Math.sqrt(ssRes / dof);
  if (!(sigma > 1e-12)) sigma = 1e-12;
  const t = Math.round(Math.min(10, Math.max(0.1, Number(threshold) || 3)) * 10) / 10;
  const outliers: ScatterPoint[] = [];
  for (let idx = 0; idx < n; idx += 1) if (Math.abs(residuals[idx] - med) > t * sigma) outliers.push(points[idx]);
  let xMin = Infinity;
  let xMax = -Infinity;
  for (const pt of points) {
    if (pt.x < xMin) xMin = pt.x;
    if (pt.x > xMax) xMax = pt.x;
  }
  return { ...base, n, r2, sigma, threshold: t, residuals, outliers, predict, xMin, xMax };
}

/**
 * Least-squares polynomial fit (degree 1 or 2) with robust outlier detection.
 * sigma = 1.4826 * MAD(residuals) (falls back to RMS residual when MAD = 0);
 * a point is an outlier when |residual - median(residual)| > threshold * sigma.
 */
export function fitScatterPoints(points: ScatterPoint[], degree: 1 | 2 = 1, threshold = 3): ScatterFitResult | null {
  const n = points.length;
  const deg = degree === 2 ? 2 : 1;
  const size = deg + 1;
  if (n < size + 1) return null;
  const sx = new Array(2 * deg + 1).fill(0);
  for (const p of points) {
    let xp = 1;
    for (let k = 0; k <= 2 * deg; k += 1) {
      sx[k] += xp;
      xp *= p.x;
    }
  }
  const sy = new Array(size).fill(0);
  for (const p of points) {
    let xp = 1;
    for (let k = 0; k <= deg; k += 1) {
      sy[k] += p.y * xp;
      xp *= p.x;
    }
  }
  const A: number[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: number[] = [];
    for (let c = 0; c < size; c += 1) row.push(sx[r + c]);
    A.push(row);
  }
  const coeffs = solveLinearSystem(A, sy);
  if (!coeffs || coeffs.some((c) => !Number.isFinite(c))) return null;
  const predict = (x: number) => {
    let v = 0;
    for (let k = coeffs.length - 1; k >= 0; k -= 1) v = v * x + coeffs[k];
    return v;
  };
  return buildScatterFitResult(points, predict, threshold, {
    degree: deg,
    coeffs,
    label: deg === 1 ? "拟合直线（线性）" : "拟合曲线（二次）",
  });
}

/** Fit info for a chart document according to its scatter `fit` config. */
export function scatterFitInfo(doc: ChartDoc): { points: number; fit: ScatterFitResult | null; error?: string } {
  const points = collectScatterPoints(doc.datasets || []);
  const cfg = doc.fit;
  if (!cfg?.enabled) return { points: points.length, fit: null };
  const mode = cfg.mode ?? (cfg.degree === 2 ? "quadratic" : "linear");
  if (mode === "custom") {
    if (points.length < 3) return { points: points.length, fit: null, error: "点数不足（至少 3 个数值点）" };
    const formula = String(cfg.formula || "").trim();
    if (!formula) return { points: points.length, fit: null, error: "请填写自定义公式（变量 x，例如 a*exp(-b*x)+c）" };
    const parsed = parseFitFormula(formula);
    if (parsed.error || !parsed.ast) return { points: points.length, fit: null, error: parsed.error || "公式无效" };
    const initials = parsed.params.map((n) => ({ name: n, initial: cfg.params?.find((p) => p.name === n)?.initial ?? 1 }));
    const res = fitCustomFormula(points, formula, initials);
    if (res.error || !res.predict) return { points: points.length, fit: null, error: res.error || "拟合失败" };
    const fit = buildScatterFitResult(points, res.predict, cfg.threshold ?? 3, {
      degree: 0,
      coeffs: res.coeffs || [],
      label: "拟合曲线（自定义）",
      formula,
      params: res.params,
    });
    if (!fit) return { points: points.length, fit: null, error: "拟合结果无法计算（存在无定义点）" };
    return { points: points.length, fit };
  }
  if (points.length < 3) return { points: points.length, fit: null, error: "点数不足（至少 3 个数值点）" };
  return { points: points.length, fit: fitScatterPoints(points, mode === "quadratic" ? 2 : 1, cfg.threshold ?? 3) };
}

/** Build the full ECharts option for a chart document. */
// ---------------------------------------------------------------------------
// Statistical helpers for boxplot / histogram
// ---------------------------------------------------------------------------

function percentileSorted(sorted: number[], p: number): number {
  const n = sorted.length;
  if (!n) return 0;
  if (n === 1) return sorted[0];
  const idx = (n - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export interface BoxStats {
  low: number;
  q1: number;
  median: number;
  q3: number;
  high: number;
  mean: number;
  outliers: number[];
  count: number;
}

/** Five-number summary (Tukey boxplot). whisker=iqr: 1.5*IQR fences; minmax: data extremes. */
export function boxStats(values: number[], whisker: "iqr" | "minmax" = "iqr"): BoxStats | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const q1 = percentileSorted(v, 0.25);
  const median = percentileSorted(v, 0.5);
  const q3 = percentileSorted(v, 0.75);
  const iqr = q3 - q1;
  let low = v[0];
  let high = v[v.length - 1];
  const outliers: number[] = [];
  if (whisker === "iqr" && iqr > 0) {
    const fLow = q1 - 1.5 * iqr;
    const fHigh = q3 + 1.5 * iqr;
    low = v.find((x) => x >= fLow) ?? v[0];
    const rev = [...v].reverse();
    high = rev.find((x) => x <= fHigh) ?? v[v.length - 1];
    for (const x of v) if (x < low || x > high) outliers.push(x);
  }
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  return { low, q1, median, q3, high, mean, outliers, count: v.length };
}

export interface HistogramBin {
  lo: number;
  hi: number;
  count: number;
  label: string;
}

/** Equal-width histogram bins (default Sturges rule). */
export function histogramBins(values: number[], requested?: number | null): { bins: HistogramBin[]; total: number; mean: number; median: number } {
  const v = values.filter((x) => Number.isFinite(x));
  const total = v.length;
  if (!total) return { bins: [], total: 0, mean: 0, median: 0 };
  const min = Math.min(...v);
  const max = Math.max(...v);
  const auto = Math.max(4, Math.min(30, Math.ceil(Math.log2(total) + 1)));
  let n = requested !== null && requested !== undefined && Number.isFinite(Number(requested)) ? Math.round(Number(requested)) : auto;
  n = Math.max(1, Math.min(100, n));
  let lo = min;
  let hi = max;
  if (hi - lo < 1e-12) {
    lo -= 0.5;
    hi += 0.5;
  }
  const step = (hi - lo) / n;
  const fmt = (x: number) => {
    const a = Math.abs(x);
    if (a >= 1e6 || (a > 0 && a < 1e-3)) return x.toExponential(1);
    return String(Math.round(x * 1000) / 1000);
  };
  const bins: HistogramBin[] = Array.from({ length: n }, (_, i) => ({
    lo: lo + i * step,
    hi: lo + (i + 1) * step,
    count: 0,
    label: "",
  }));
  for (const x of v) {
    let i = Math.floor((x - lo) / step);
    if (i >= n) i = n - 1;
    if (i < 0) i = 0;
    bins[i].count += 1;
  }
  for (const b of bins) b.label = `${fmt(b.lo)}~${fmt(b.hi)}`;
  return { bins, total, mean: v.reduce((s, x) => s + x, 0) / total, median: percentileSorted([...v].sort((a, b) => a - b), 0.5) };
}

/** Build the full ECharts option for a chart document. */
export function buildOption(doc: ChartDoc): any {
  const colors = PALETTES[Math.abs(doc.palette | 0) % PALETTES.length] || PALETTES[0];
  const animation = doc.anim !== false;
  const grid = doc.grid !== false;
  // Large-data rendering switches: no animation above 2000 points, no hover/tooltip above 20000.
  const maxPoints = (doc.datasets || []).reduce((m, d) => Math.max(m, d.values?.length || 0), 0);
  const bigData = maxPoints > 2000;
  const hugeData = maxPoints > 20000;
  const legendPos = doc.legendPos === "bottom" ? "bottom" : "top";
  const showLabels = doc.dataLabels === true;
  const axisText = { color: AXIS_TEXT, fontSize: 10 };
  const cartesianKinds = new Set(["line", "area", "bar", "hbar", "scatter", "bubble", "combo", "boxplot", "histogram", "heatmap", "kline", "pareto", "waterfall"]);
  const zoomKinds = new Set(["line", "area", "bar", "hbar", "scatter", "bubble", "combo", "boxplot", "histogram", "kline", "pareto", "waterfall"]);
  const isCartesian = cartesianKinds.has(doc.kind);
  const zoomOn = doc.zoom === true && zoomKinds.has(doc.kind);

  // ------------------------------------------------------------------ pie
  if (doc.kind === "pie") {
    const ds = doc.datasets[0];
    const data = ds
      ? (ds.xValues || []).map((x, i) => ({ name: x === null || x === undefined ? "" : String(x), value: toNumber(ds.values?.[i]) ?? 0 }))
      : [];
    const pieLabels = doc.dataLabels !== false;
    return {
      color: colors,
      animation: bigData ? false : animation,
      tooltip: hugeData ? { show: false } : tooltipBase("item"),
      legend: legendBase(doc, [], false),
      series: ds
        ? [
            {
              name: ds.name,
              type: "pie",
              radius: ["38%", "66%"],
              center: ["50%", legendPos === "bottom" ? "48%" : "56%"],
              avoidLabelOverlap: true,
              itemStyle: { borderColor: "#fff", borderWidth: 1, borderRadius: 4 },
              label: { show: pieLabels, color: "#4E5969", fontSize: 11, formatter: "{b}: {d}%" },
              labelLine: { show: pieLabels },
              data,
            },
          ]
        : [],
    };
  }

  // ------------------------------------------------------------------ radar
  if (doc.kind === "radar") {
    const categories = categoriesOf(doc.datasets);
    const allVals: number[] = [];
    for (const ds of doc.datasets) for (const v of alignedData(ds, categories)) if (v !== null) allVals.push(v);
    const autoMax = allVals.length ? Math.max(1e-9, Math.max(...allVals.map((v) => Math.abs(v))) * 1.15) : 1;
    const customMax = doc.radarMax !== null && doc.radarMax !== undefined && Number.isFinite(Number(doc.radarMax)) && Number(doc.radarMax) > 0 ? Number(doc.radarMax) : null;
    const indicator = categories.map((c) => ({ name: c === null || c === undefined ? "" : String(c), max: customMax ?? autoMax }));
    const areaOpacity = doc.radarArea ?? 0.18;
    return {
      color: colors,
      animation: bigData ? false : animation,
      tooltip: hugeData ? { show: false } : tooltipBase("item"),
      legend: legendBase(doc),
      radar: {
        shape: doc.radarShape === "circle" ? "circle" : "polygon",
        indicator,
        radius: "62%",
        center: ["50%", legendPos === "bottom" ? "46%" : "54%"],
        splitNumber: 4,
        axisName: { color: AXIS_TEXT, fontSize: 11 },
        splitLine: { lineStyle: { color: SPLIT_LINE } },
        splitArea: { show: false },
      },
      series: [
        {
          name: "系列",
          type: "radar",
          symbolSize: 4,
          lineStyle: { width: 2 },
          label: showLabels ? { show: true, fontSize: 10 } : { show: false },
          data: doc.datasets.map((ds) => ({
            name: ds.name,
            value: alignedData(ds, categories).map((v) => v ?? 0),
            areaStyle: { opacity: areaOpacity },
          })),
        },
      ],
    };
  }

  // ------------------------------------------------------------- cartesian
  const categories = categoriesOf(doc.datasets);
  const dualActive = (doc.dual && doc.datasets.length > 1) || (doc.kind === "combo" && doc.datasets.some((d) => d.yAxis === "right"));
  const gridBottom = zoomOn ? (legendPos === "bottom" ? 84 : 64) : legendPos === "bottom" ? 68 : 50;
  const base: any = {
    color: colors,
    animation: bigData ? false : animation,
    tooltip: hugeData ? { show: false } : tooltipBase(doc.kind === "scatter" || doc.kind === "bubble" || doc.kind === "boxplot" ? "item" : "axis"),
    legend: legendBase(doc),
    grid: {
      left: 56,
      right: dualActive && doc.kind !== "hbar" ? 58 : 24,
      top: 44,
      bottom: gridBottom,
      containLabel: false,
    },
  };
  const zoomOption: any = zoomOn
    ? {
        dataZoom: [
          { type: "inside", ...(doc.kind === "hbar" ? { yAxisIndex: 0 } : { xAxisIndex: 0 }) },
          {
            type: "slider",
            ...(doc.kind === "hbar" ? { yAxisIndex: 0 } : { xAxisIndex: 0 }),
            height: 14,
            bottom: legendPos === "bottom" ? 24 : 6,
            borderColor: "#E5E6EB",
            fillerColor: "rgba(22,93,255,.12)",
            handleSize: "90%",
          },
        ],
      }
    : {};
  const valueAxis = (extra: any = {}) => ({
    type: doc.yLog ? "log" : "value",
    name: doc.yName,
    nameLocation: "middle",
    nameGap: 38,
    nameTextStyle: { color: AXIS_TEXT, fontSize: 11 },
    axisLine: { show: false, lineStyle: { color: AXIS_LINE } },
    axisTick: { show: false },
    axisLabel: { ...axisText },
    splitLine: { show: grid, lineStyle: { color: SPLIT_LINE } },
    ...extra,
  });
  const categoryAxis = (extra: any = {}) => ({
    type: "category",
    data: categories,
    name: doc.xName,
    nameLocation: "middle",
    nameGap: 28,
    nameTextStyle: { color: AXIS_TEXT, fontSize: 11 },
    axisTick: { show: false },
    axisLine: { lineStyle: { color: AXIS_LINE } },
    axisLabel: { ...axisText, hideOverlap: true },
    ...extra,
  });

  // stacking (bar / hbar / area)
  const stackMode = doc.stack === "stack" || doc.stack === "percent" ? doc.stack : "none";
  const useStack = stackMode !== "none" && (doc.kind === "bar" || doc.kind === "hbar" || doc.kind === "area");
  const stackedData = new Map<string, (number | null)[]>();
  if (useStack) {
    const raw = doc.datasets.map((ds) => alignedData(ds, categories));
    const totals = categories.map((_, ci) => raw.reduce((s, arr) => s + (arr[ci] ?? 0), 0));
    doc.datasets.forEach((ds, di) => {
      stackedData.set(
        ds.id,
        raw[di].map((v, ci) => {
          if (v === null) return null;
          if (stackMode === "percent") {
            const t = totals[ci];
            return t ? Math.round((v / t) * 1000) / 10 : 0;
          }
          return v;
        }),
      );
    });
  }
  const dataOf = (ds: Dataset) => (useStack ? stackedData.get(ds.id) ?? [] : alignedData(ds, categories));
  const percentAxis = useStack && stackMode === "percent";
  const barRadius = Math.max(0, Number(doc.barRadius ?? 4) || 0);
  const customBarWidth = doc.barWidth !== null && doc.barWidth !== undefined && Number(doc.barWidth) > 0 ? Number(doc.barWidth) : null;
  const lineMode = doc.lineMode === "smooth" || doc.lineMode === "step" ? doc.lineMode : "straight";
  const lineProps = (data: any[]) => {
    const autoSymbol = !bigData && data.length <= 40;
    const show = doc.showSymbol === undefined ? autoSymbol : doc.showSymbol && !bigData;
    return {
      type: "line",
      smooth: lineMode === "smooth",
      step: lineMode === "step" ? doc.stepPos || "middle" : undefined,
      showSymbol: show,
      symbol: show ? "circle" : "none",
      symbolSize: Math.max(2, Number(doc.symbolSize ?? 6) || 6),
      lineStyle: { width: Math.max(1, Number(doc.lineWidth ?? (bigData ? 1.4 : 2.2)) || 2) },
      connectNulls: false,
      progressive: 800,
      progressiveThreshold: 5000,
      emphasis: bigData ? { disabled: true } : undefined,
      label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969" } : { show: false },
    };
  };
  const scatterSeriesProps = (data: any[]) => {
    const many = data.length > 2000;
    return {
      type: "scatter",
      symbolSize: many ? 5 : 8,
      large: many,
      largeThreshold: 2000,
      progressive: 400,
      progressiveThreshold: 3000,
      emphasis: many ? { disabled: true } : undefined,
      itemStyle: { opacity: 0.85 },
    };
  };
  const labelTop = { show: showLabels, position: "top", fontSize: 10, color: "#4E5969", formatter: percentAxis ? "{c}%" : "{c}" };
  const labelRight = { show: showLabels, position: "right", fontSize: 10, color: "#4E5969", formatter: percentAxis ? "{c}%" : "{c}" };

  // Error bars (± error column) as a custom series: vertical line with caps per datum.
  const errorBarKinds = new Set(["line", "area", "bar", "scatter", "combo"]);
  function errorBarSeries(xMode: "category" | "value", axisIndexFor: (di: number) => number): any[] {
    if (doc.errorBars !== true || !errorBarKinds.has(doc.kind)) return [];
    const catIndex = new Map<string, number>();
    categories.forEach((c, idx) => catIndex.set(categoryKey(c), idx));
    const out: any[] = [];
    const color = "#4E5969";
    doc.datasets.forEach((ds, di) => {
      const errs = ds.errValues || [];
      if (!errs.length || !errs.some((v) => v !== null)) return;
      const xs = ds.xValues || [];
      const ys = ds.values || [];
      const data: any[] = [];
      for (let k = 0; k < xs.length; k += 1) {
        const y = toNumber(ys[k]);
        const e = toNumber(errs[k]);
        if (y === null || e === null) continue;
        const xv = xMode === "value" ? toNumber(xs[k]) : catIndex.get(categoryKey(xs[k]));
        if (xv === null || xv === undefined) continue;
        data.push([xv, y, Math.abs(e)]);
      }
      if (!data.length) return;
      out.push({
        name: `${ds.name} · 误差`,
        type: "custom",
        yAxisIndex: axisIndexFor(di),
        silent: true,
        z: 8,
        encode: { x: 0, y: 1 },
        data,
        renderItem: (params: any, api: any) => {
          const xv = api.value(0);
          const yv = api.value(1);
          const ev = api.value(2);
          const hi = api.coord([xv, yv + ev]);
          const lo = api.coord([xv, yv - ev]);
          const half = 4;
          return {
            type: "group",
            children: [
              { type: "line", shape: { x1: hi[0], y1: hi[1], x2: lo[0], y2: lo[1] }, style: { stroke: color, lineWidth: 1.2 } },
              { type: "line", shape: { x1: hi[0] - half, y1: hi[1], x2: hi[0] + half, y2: hi[1] }, style: { stroke: color, lineWidth: 1.2 } },
              { type: "line", shape: { x1: lo[0] - half, y1: lo[1], x2: lo[0] + half, y2: lo[1] }, style: { stroke: color, lineWidth: 1.2 } },
            ],
          };
        },
      });
    });
    return out;
  }

  // ---------------------------------------------------------------- scatter
  if (doc.kind === "scatter") {
    const series: any[] = doc.datasets.map((ds, i) => {
      const data = (ds.xValues || [])
        .map((x, idx) => [toNumber(x), toNumber(ds.values?.[idx])])
        .filter((p) => p[0] !== null && p[1] !== null);
      // ECharts' optimized large-scatter path keeps 10k+ raw points interactive.
      const many = data.length > 2000;
      return {
        ...scatterSeriesProps(data),
        name: ds.name,
        large: many,
        symbolSize: many ? 5 : 8,
        label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969", formatter: (p: any) => (Array.isArray(p.value) ? String(p.value[1]) : "") } : { show: false },
        yAxisIndex: dualActive && i === 1 ? 1 : 0,
        data,
      };
    });
    // Scatter fit curve + outlier marking (least-squares polynomial, robust MAD outliers)
    const fitInfo = scatterFitInfo(doc);
    const extraLegend: string[] = [];
    if (fitInfo.fit) {
      const fit = fitInfo.fit;
      const fitName = fit.label || (fit.degree === 1 ? "拟合直线（线性）" : "拟合曲线（二次）");
      const samples = fit.degree === 1 ? 2 : 80;
      const fitData: [number, number][] = [];
      for (let k = 0; k < samples; k += 1) {
        const x = samples === 2 ? (k === 0 ? fit.xMin : fit.xMax) : fit.xMin + ((fit.xMax - fit.xMin) * k) / (samples - 1);
        fitData.push([x, fit.predict(x)]);
      }
      series.push({
        name: fitName,
        type: "line",
        showSymbol: false,
        symbol: "none",
        smooth: false,
        connectNulls: false,
        lineStyle: { width: 2.2, color: "#FA8C16" },
        itemStyle: { color: "#FA8C16" },
        emphasis: { disabled: true },
        label: { show: false },
        z: 5,
        data: fitData,
      });
      extraLegend.push(fitName);
      if ((doc.fit?.outliers ?? true) && fit.outliers.length) {
        const outName = `离群点（${fit.outliers.length} 个）`;
        const manyOut = fit.outliers.length > 2000;
        series.push({
          name: outName,
          type: "scatter",
          symbol: manyOut ? "circle" : "diamond",
          symbolSize: manyOut ? 6 : 12,
          large: manyOut,
          largeThreshold: 2000,
          progressive: 400,
          progressiveThreshold: 3000,
          emphasis: { disabled: true },
          itemStyle: { color: "#E5484D", opacity: 0.95 },
          label: { show: false },
          z: 6,
          data: fit.outliers.map((p) => [p.x, p.y]),
        });
        extraLegend.push(outName);
      }
    }
    const eb = errorBarSeries("value", (di) => (dualActive && di === 1 ? 1 : 0));
    series.push(...eb);
    extraLegend.push(...eb.map((s) => s.name));
    const xAxis = valueAxis({ name: doc.xName, nameGap: 28, splitLine: { show: grid, lineStyle: { color: SPLIT_LINE } } });
    const yAxis: any[] = [valueAxis()];
    if (dualActive) {
      yAxis.push(valueAxis({ position: "right", name: doc.datasets[1]?.yField || "", splitLine: { show: false } }));
    }
    return { ...base, legend: legendBase(doc, extraLegend), ...zoomOption, xAxis, yAxis, series };
  }

  // ---------------------------------------------------------------- bubble
  if (doc.kind === "bubble") {
    const minSize = Math.max(2, Number(doc.bubbleSizeMin ?? 6) || 6);
    const maxSize = Math.max(minSize + 1, Number(doc.bubbleSizeMax ?? 26) || 26);
    const opacity = Math.min(1, Math.max(0.1, Number(doc.bubbleOpacity ?? 0.65) || 0.65));
    const series = doc.datasets.map((ds, i) => {
      const xs = ds.xValues || [];
      const ys = ds.values || [];
      const ss = ds.sizeValues || [];
      const pts: any[] = [];
      for (let k = 0; k < xs.length; k += 1) {
        const x = toNumber(xs[k]);
        const y = toNumber(ys[k]);
        if (x === null || y === null) continue;
        pts.push([x, y, toNumber(ss[k])]);
      }
      const sizes = pts.map((p) => p[2]).filter((v): v is number => typeof v === "number");
      const smin = sizes.length ? Math.min(...sizes) : 0;
      const smax = sizes.length ? Math.max(...sizes) : 1;
      const span = smax - smin || 1;
      const symbolSize = (val: any) => {
        const s = Number(Array.isArray(val) ? val[2] : val);
        if (!Number.isFinite(s)) return Math.round((minSize + maxSize) / 2);
        const t = Math.min(1, Math.max(0, (s - smin) / span));
        return Math.round(minSize + Math.sqrt(t) * (maxSize - minSize));
      };
      return {
        name: ds.name,
        type: "scatter" as const,
        symbolSize,
        itemStyle: { opacity },
        emphasis: { disabled: true },
        label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969", formatter: (p: any) => (Array.isArray(p.value) ? String(p.value[2] ?? "") : "") } : { show: false },
        yAxisIndex: dualActive && i === 1 ? 1 : 0,
        data: pts,
      };
    });
    const xAxis = valueAxis({ name: doc.xName, nameGap: 28, splitLine: { show: grid, lineStyle: { color: SPLIT_LINE } } });
    const yAxis: any[] = [valueAxis()];
    if (dualActive) yAxis.push(valueAxis({ position: "right", splitLine: { show: false } }));
    return { ...base, ...zoomOption, xAxis, yAxis, series };
  }

  // ---------------------------------------------------------------- combo
  if (doc.kind === "combo") {
    const series: any[] = [];
    doc.datasets.forEach((ds, i) => {
      const kind = ds.seriesKind || (i === 0 ? "bar" : "line");
      const yAxisIndex = ds.yAxis === "right" || (!ds.yAxis && doc.dual && i === 1) ? 1 : 0;
      const data = alignedData(ds, categories);
      if (kind === "bar") {
        series.push({
          name: ds.name,
          type: "bar",
          ...(customBarWidth ? { barWidth: customBarWidth } : { barMaxWidth: 30 }),
          itemStyle: { borderRadius: [barRadius, barRadius, 0, 0] },
          label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969" } : { show: false },
          yAxisIndex,
          data,
        });
      } else if (kind === "scatter") {
        series.push({
          ...scatterSeriesProps(data),
          name: ds.name,
          label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969" } : { show: false },
          yAxisIndex,
          data,
        });
      } else {
        series.push({
          name: ds.name,
          ...lineProps(data),
          areaStyle: kind === "area" ? { opacity: 0.16 } : undefined,
          yAxisIndex,
          data,
        });
      }
    });
    const eb = errorBarSeries("category", (di) => (doc.datasets[di]?.yAxis === "right" || (!doc.datasets[di]?.yAxis && doc.dual && di === 1) ? 1 : 0));
    series.push(...eb);
    const ebNames = eb.map((s) => s.name);
    const rightDs = doc.datasets.find((d, i) => d.yAxis === "right" || (!d.yAxis && doc.dual && i === 1));
    const yAxis: any[] = [valueAxis()];
    if (dualActive) yAxis.push(valueAxis({ position: "right", name: rightDs?.yField || "", splitLine: { show: false } }));
    return { ...base, legend: legendBase(doc, ebNames), ...zoomOption, xAxis: categoryAxis(), yAxis, series };
  }

  // ------------------------------------------------------------- boxplot
  if (doc.kind === "boxplot") {
    const whisker = doc.boxWhisker === "minmax" ? "minmax" : "iqr";
    const showOutliers = doc.boxOutliers !== false;
    const boxWidth = doc.boxWidth !== null && doc.boxWidth !== undefined && Number(doc.boxWidth) > 0 ? Number(doc.boxWidth) : undefined;
    const groups = doc.datasets.map((ds) => {
      const m = new Map<string, number[]>();
      const xs = ds.xValues || [];
      const ys = ds.values || [];
      for (let k = 0; k < xs.length; k += 1) {
        const xv = xs[k];
        if (xv === null || xv === undefined) continue;
        const y = toNumber(ys[k]);
        if (y === null) continue;
        const key = categoryKey(xv);
        if (!m.has(key)) m.set(key, []);
        m.get(key)!.push(y);
      }
      return m;
    });
    const extraLegend: string[] = [];
    const series: any[] = [];
    doc.datasets.forEach((ds, di) => {
      const m = groups[di];
      const stats = categories.map((c) => boxStats(m.get(categoryKey(c)) || [], whisker));
      series.push({
        name: ds.name,
        type: "boxplot",
        ...(boxWidth ? { boxWidth } : {}),
        itemStyle: { borderWidth: 1.6 },
        emphasis: { disabled: bigData },
        data: stats.map((st) => (st ? [st.low, st.q1, st.median, st.q3, st.high] : "-")),
      });
      const means: any[] = [];
      const outs: any[] = [];
      stats.forEach((st, ci) => {
        if (!st) return;
        if (doc.boxMean) means.push([ci, Math.round(st.mean * 1e6) / 1e6]);
        if (showOutliers && st.outliers.length) for (const o of st.outliers) outs.push([ci, o]);
      });
      if (doc.boxMean) {
        series.push({ name: `${ds.name} · 均值`, type: "scatter", symbol: "diamond", symbolSize: 9, itemStyle: { color: "#165DFF" }, data: means });
        extraLegend.push(`${ds.name} · 均值`);
      }
      if (showOutliers) {
        series.push({ name: `${ds.name} · 离群`, type: "scatter", symbol: "circle", symbolSize: 5, itemStyle: { color: "#E5484D", opacity: 0.85 }, data: outs });
        extraLegend.push(`${ds.name} · 离群`);
      }
    });
    return { ...base, legend: legendBase(doc, extraLegend), ...zoomOption, xAxis: categoryAxis(), yAxis: [valueAxis()], series };
  }

  // ------------------------------------------------------------ histogram
  if (doc.kind === "histogram") {
    const ds = doc.datasets[0];
    const vals = (ds?.values || []).map((v) => toNumber(v)).filter((v): v is number => v !== null);
    const hist = histogramBins(vals, doc.histBins ?? null);
    const percent = doc.histMode === "percent";
    const fmtNum = (x: number) => {
      const a = Math.abs(x);
      if (a >= 1e6 || (a > 0 && a < 1e-3)) return x.toExponential(1);
      return String(Math.round(x * 1000) / 1000);
    };
    const data = hist.bins.map((b) => (percent ? (hist.total ? Math.round((b.count / hist.total) * 1000) / 10 : 0) : b.count));
    const labels = hist.bins.map((b) => b.label);
    const refData: any[] = [];
    if (doc.histRefLines && hist.total) {
      const meanIdx = hist.bins.findIndex((b) => hist.mean >= b.lo && hist.mean <= b.hi);
      const medIdx = hist.bins.findIndex((b) => hist.median >= b.lo && hist.median <= b.hi);
      if (meanIdx >= 0) refData.push({ xAxis: meanIdx, lineStyle: { color: "#165DFF", type: "dashed", width: 1.3 }, label: { formatter: `均值 ${fmtNum(hist.mean)}`, color: "#165DFF", fontSize: 10 } });
      if (medIdx >= 0) refData.push({ xAxis: medIdx, lineStyle: { color: "#FF7D00", type: "dashed", width: 1.3 }, label: { formatter: `中位数 ${fmtNum(hist.median)}`, color: "#FF7D00", fontSize: 10 } });
    }
    const markLine = refData.length ? { symbol: "none", silent: true, label: { position: "insideEndTop" }, data: refData } : undefined;
    const series =
      ds && hist.total
        ? [
            {
              name: percent ? "频率 %" : "频数",
              type: "bar",
              barMaxWidth: 40,
              itemStyle: { borderRadius: [barRadius, barRadius, 0, 0] },
              label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969", formatter: percent ? "{c}%" : "{c}" } : { show: false },
              markLine,
              data,
            },
          ]
        : [];
    return {
      ...base,
      tooltip: hugeData ? { show: false } : tooltipBase("axis"),
      ...zoomOption,
      xAxis: categoryAxis({
        data: labels,
        name: doc.xName || "区间",
        axisLabel: { ...axisText, interval: labels.length > 10 ? "auto" : 0, rotate: labels.length > 8 ? 30 : 0 },
      }),
      yAxis: [valueAxis({ name: percent ? "频率 %" : "频数", axisLabel: { ...axisText, formatter: percent ? "{value}%" : "{value}" } })],
      series,
    };
  }

  // ------------------------------------------------------------- heatmap
  if (doc.kind === "heatmap") {
    const ds = doc.datasets[0];
    const xs = ds?.xValues || [];
    const ys = ds?.values || [];
    const hys = ds?.heatYValues || [];
    const xCats: string[] = [];
    const yCats: string[] = [];
    const xi = new Map<string, number>();
    const yi = new Map<string, number>();
    const cells = new Map<string, { x: number; y: number; v: number }>();
    for (let k = 0; k < xs.length; k += 1) {
      const xv = xs[k];
      const yv = hys[k];
      const val = toNumber(ys[k]);
      if (xv === null || xv === undefined || yv === null || yv === undefined || val === null) continue;
      const xk = String(xv);
      const yk = String(yv);
      if (!xi.has(xk)) {
        xi.set(xk, xCats.length);
        xCats.push(xk);
      }
      if (!yi.has(yk)) {
        yi.set(yk, yCats.length);
        yCats.push(yk);
      }
      const key = `${xk}\u0001${yk}`;
      const prevCell = cells.get(key);
      cells.set(key, { x: xi.get(xk)!, y: yi.get(yk)!, v: Math.round(((prevCell?.v ?? 0) + val) * 1e6) / 1e6 });
    }
    const cellVals = [...cells.values()].map((c) => c.v);
    const autoMin = cellVals.length ? Math.min(...cellVals) : 0;
    const autoMax = cellVals.length ? Math.max(...cellVals) : 1;
    const minV = doc.heatMin !== null && doc.heatMin !== undefined && Number.isFinite(Number(doc.heatMin)) ? Number(doc.heatMin) : autoMin;
    const maxV = doc.heatMax !== null && doc.heatMax !== undefined && Number.isFinite(Number(doc.heatMax)) ? Number(doc.heatMax) : autoMax;
    const heatRamps = [
      ["#E8F3FF", "#94BFFF", "#165DFF", "#0E2F8A"],
      ["#E8FFEA", "#7BE188", "#00B42A", "#0A5C1F"],
      ["#FFF3E8", "#FFB65C", "#FF7D00", "#B83280"],
    ];
    const ramp = heatRamps[Math.abs(Number(doc.heatPalette ?? 0)) % heatRamps.length];
    const data = [...cells.values()].map((c) => [c.x, c.y, c.v]);
    const showHeatLabels = doc.heatLabels === true;
    const series =
      ds && data.length
        ? [
            {
              name: ds.name,
              type: "heatmap",
              data,
              label: { show: showHeatLabels, fontSize: 10, color: "#1D2129", formatter: (p: any) => String(p.value[2]) },
              itemStyle: { borderColor: "#fff", borderWidth: 1, borderRadius: 2 },
              emphasis: { itemStyle: { borderColor: "#1D2129", borderWidth: 1 } },
            },
          ]
        : [];
    return {
      ...base,
      legend: { show: false },
      grid: { ...base.grid, right: 80, top: 44, bottom: legendPos === "bottom" ? 68 : 54, left: 74 },
      tooltip: {
        ...tooltipBase("item"),
        formatter: (p: any) => {
          const v = p.value || [];
          return `${escapeHtml(xCats[v[0]] ?? "")} / ${escapeHtml(yCats[v[1]] ?? "")}: <b>${escapeHtml(v[2])}</b>`;
        },
      },
      xAxis: categoryAxis({ data: xCats }),
      yAxis: [
        categoryAxis({
          data: yCats,
          name: ds?.heatYField || "Y 类别",
          nameGap: 52,
          axisLabel: { ...axisText, hideOverlap: true },
          splitLine: { show: false },
        }),
      ],
      visualMap: {
        min: minV,
        max: maxV === minV ? minV + 1 : maxV,
        calculable: true,
        orient: "vertical",
        right: 4,
        top: "middle",
        itemWidth: 10,
        itemHeight: 90,
        textStyle: { color: AXIS_TEXT, fontSize: 10 },
        inRange: { color: ramp },
        precision: 2,
      },
      series,
    };
  }

  // ---------------------------------------------------------------- kline
  if (doc.kind === "kline") {
    const ds = doc.datasets[0];
    const xs = ds?.xValues || [];
    const kv = ds?.klineValues;
    const data: any[] = [];
    if (kv) {
      for (let k = 0; k < xs.length; k += 1) {
        const o = toNumber(kv.open?.[k]);
        const h = toNumber(kv.high?.[k]);
        const l = toNumber(kv.low?.[k]);
        const c = toNumber(kv.close?.[k]);
        if (o === null || h === null || l === null || c === null) data.push("-");
        else data.push([o, c, l, h]);
      }
    }
    const cn = doc.klineColors !== "us";
    const upColor = cn ? "#F53F3F" : "#00B42A";
    const downColor = cn ? "#00B42A" : "#F53F3F";
    const cats = xs.map((x) => (x === null || x === undefined ? "" : String(x)));
    const series: any[] = [];
    if (data.length) {
      series.push({
        name: ds?.name || "K 线",
        type: "candlestick",
        data,
        barMaxWidth: 14,
        itemStyle: { color: upColor, color0: downColor, borderColor: upColor, borderColor0: downColor },
      });
    }
    if (doc.klineMA && kv) {
      const closes = kv.close.map((v) => toNumber(v));
      const mas: Array<[number, string]> = [
        [5, "#165DFF"],
        [10, "#FF7D00"],
        [20, "#7C3AED"],
      ];
      for (const [n, color] of mas) {
        if (closes.length < n) continue;
        const ma: (number | null)[] = closes.map((_, k) => {
          if (k < n - 1) return null;
          let s = 0;
          let cnt = 0;
          for (let j = k - n + 1; j <= k; j += 1) {
            const v = closes[j];
            if (v !== null) {
              s += v;
              cnt += 1;
            }
          }
          return cnt === n ? Math.round((s / n) * 1e4) / 1e4 : null;
        });
        series.push({
          name: `MA${n}`,
          type: "line",
          data: ma,
          smooth: true,
          showSymbol: false,
          symbol: "none",
          lineStyle: { width: 1.2, color },
          itemStyle: { color },
          emphasis: { disabled: true },
        });
      }
    }
    const maNames = series.filter((s) => s.type === "line").map((s) => s.name);
    return {
      ...base,
      ...zoomOption,
      legend: legendBase(doc, maNames),
      xAxis: categoryAxis({ data: cats }),
      yAxis: [valueAxis({ scale: true })],
      series,
    };
  }

  // --------------------------------------------------------------- pareto
  if (doc.kind === "pareto") {
    const ds = doc.datasets[0];
    const xs = ds?.xValues || [];
    const ys = ds?.values || [];
    const rows: Array<{ name: string; v: number }> = [];
    const idxMap = new Map<string, number>();
    xs.forEach((x, k) => {
      const v = toNumber(ys[k]);
      if (v === null) return;
      const name = x === null || x === undefined ? "" : String(x);
      if (idxMap.has(name)) rows[idxMap.get(name)!].v += v;
      else {
        idxMap.set(name, rows.length);
        rows.push({ name, v });
      }
    });
    rows.sort((a, b) => b.v - a.v);
    const total = rows.reduce((s, r) => s + Math.max(0, r.v), 0);
    let acc = 0;
    const cum = rows.map((r) => {
      acc += Math.max(0, r.v);
      return total > 0 ? Math.round((acc / total) * 1000) / 10 : 0;
    });
    const labels = rows.map((r) => r.name);
    const series: any[] = [];
    if (rows.length) {
      series.push({
        name: ds?.name || "数值",
        type: "bar",
        barMaxWidth: 34,
        itemStyle: { borderRadius: [barRadius, barRadius, 0, 0] },
        label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969" } : { show: false },
        data: rows.map((r) => r.v),
      });
      series.push({
        name: "累计占比",
        type: "line",
        yAxisIndex: 1,
        data: cum,
        smooth: false,
        showSymbol: rows.length <= 40,
        symbolSize: 5,
        lineStyle: { width: 2, color: "#FF7D00" },
        itemStyle: { color: "#FF7D00" },
        label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#FF7D00", formatter: "{c}%" } : { show: false },
      });
    }
    const yAxis: any[] = [valueAxis()];
    yAxis.push(
      valueAxis({
        position: "right",
        name: "累计占比",
        nameGap: 42,
        min: 0,
        max: 100,
        splitLine: { show: false },
        axisLabel: { ...axisText, formatter: "{value}%" },
      }),
    );
    return {
      ...base,
      legend: legendBase(doc, ["累计占比"]),
      ...zoomOption,
      xAxis: categoryAxis({
        data: labels,
        axisLabel: { ...axisText, interval: labels.length > 12 ? "auto" : 0, rotate: labels.length > 8 ? 30 : 0 },
      }),
      yAxis,
      series,
    };
  }

  // ------------------------------------------------------------ waterfall
  if (doc.kind === "waterfall") {
    const ds = doc.datasets[0];
    const xs = ds?.xValues || [];
    const ys = ds?.values || [];
    interface WfStep {
      name: string;
      start: number;
      end: number;
      delta: number;
      kind: "up" | "down" | "total";
    }
    const steps: WfStep[] = [];
    let run = 0;
    xs.forEach((x, k) => {
      const v = toNumber(ys[k]);
      if (v === null) return;
      const name = x === null || x === undefined ? "" : String(x);
      const start = run;
      run = Math.round((run + v) * 1e6) / 1e6;
      steps.push({ name, start, end: run, delta: v, kind: v >= 0 ? "up" : "down" });
    });
    if (doc.waterfallTotal !== false && steps.length) steps.push({ name: "总计", start: 0, end: run, delta: run, kind: "total" });
    const baseData = steps.map((s) => Math.min(s.start, s.end));
    const barData = steps.map((s) => ({
      value: Math.round(Math.abs(s.end - s.start) * 1e6) / 1e6,
      itemStyle: {
        color: s.kind === "total" ? "#165DFF" : s.kind === "up" ? "#00B42A" : "#F53F3F",
        borderRadius: [barRadius, barRadius, 0, 0],
      },
    }));
    const labels = steps.map((s) => s.name);
    const series: any[] = [];
    if (steps.length) {
      series.push({ name: "占位", type: "bar", stack: "total", silent: true, itemStyle: { color: "transparent" }, emphasis: { disabled: true }, tooltip: { show: false }, data: baseData });
      series.push({
        name: ds?.name || "增减",
        type: "bar",
        stack: "total",
        barMaxWidth: 34,
        label: showLabels ? { show: true, position: "top", fontSize: 10, color: "#4E5969", formatter: (p: any) => String(steps[p.dataIndex]?.delta ?? "") } : { show: false },
        data: barData,
      });
    }
    return {
      ...base,
      ...zoomOption,
      legend: { show: false },
      tooltip: hugeData
        ? { show: false }
        : {
            ...tooltipBase("axis"),
            formatter: (params: any) => {
              const arr = Array.isArray(params) ? params : [params];
              const hit = arr.find((p: any) => p.seriesType === "bar" && p.seriesName !== "占位");
              const st = hit ? steps[hit.dataIndex] : undefined;
              if (!st) return "";
              return `${escapeHtml(st.name)}<br/>变化: <b>${escapeHtml(st.delta)}</b><br/>累计: <b>${escapeHtml(st.end)}</b>`;
            },
          },
      xAxis: categoryAxis({
        data: labels,
        axisLabel: { ...axisText, interval: labels.length > 12 ? "auto" : 0, rotate: labels.length > 8 ? 30 : 0 },
      }),
      yAxis: [valueAxis()],
      series,
    };
  }

  // --------------------------------------------------------- hbar / bar / line / area
  if (doc.kind === "hbar") {
    const series = doc.datasets.map((ds) => ({
      name: ds.name,
      type: "bar",
      ...(customBarWidth ? { barWidth: customBarWidth } : { barMaxWidth: 30 }),
      ...(useStack ? { stack: "total" } : {}),
      itemStyle: { borderRadius: [0, barRadius, barRadius, 0] },
      label: labelRight,
      data: dataOf(ds),
    }));
    return {
      ...base,
      ...zoomOption,
      xAxis: valueAxis({
        name: doc.yName,
        ...(percentAxis ? { max: 100, axisLabel: { ...axisText, formatter: "{value}%" } } : {}),
      }),
      yAxis: [categoryAxis({ name: doc.xName, nameGap: 48, inverse: true })],
      series,
    };
  }

  const series = doc.datasets.map((ds, i) => {
    const data = dataOf(ds);
    if (doc.kind === "bar") {
      return {
        name: ds.name,
        type: "bar",
        ...(customBarWidth ? { barWidth: customBarWidth } : { barMaxWidth: 30 }),
        ...(useStack ? { stack: "total" } : {}),
        progressive: 400,
        progressiveThreshold: 3000,
        emphasis: bigData ? { disabled: true } : undefined,
        itemStyle: { borderRadius: [barRadius, barRadius, 0, 0] },
        label: labelTop,
        yAxisIndex: dualActive && i === 1 ? 1 : 0,
        data,
      };
    }
    return {
      name: ds.name,
      ...lineProps(data),
      areaStyle: doc.kind === "area" ? { opacity: 0.16 } : undefined,
      ...(doc.kind === "area" && useStack ? { stack: "total" } : {}),
      yAxisIndex: dualActive && i === 1 ? 1 : 0,
      data,
    };
  });
  const eb = errorBarSeries("category", (di) => (dualActive && di === 1 ? 1 : 0));
  series.push(...eb);
  const yAxis: any[] = [valueAxis(percentAxis ? { max: 100, axisLabel: { ...axisText, formatter: "{value}%" } } : {})];
  if (dualActive) {
    yAxis.push(valueAxis({ position: "right", name: doc.datasets[1]?.yField || "", splitLine: { show: false } }));
  }
  return { ...base, legend: legendBase(doc, eb.map((s) => s.name)), ...zoomOption, xAxis: categoryAxis(), yAxis, series };
}

/** Validate the current configuration and describe what the test render will look like. */
export function validateChart(doc: ChartDoc): CheckItem[] {
  const checks: CheckItem[] = [];
  const ok = (text: string) => checks.push({ level: "ok", icon: "✓", text });
  const warn = (text: string) => checks.push({ level: "warn", icon: "!", text });
  const err = (text: string) => checks.push({ level: "err", icon: "✗", text });
  const info = (text: string) => checks.push({ level: "info", icon: "·", text });

  const datasets = doc.datasets || [];
  if (!datasets.length) {
    err("没有可用的数据源：请先在「数据源」中添加连接与数据集并取数");
  } else {
    const rows = datasets.reduce((n, d) => n + (d.rows || 0), 0);
    const connKeys = new Set(datasets.map((d) => d.conn || ""));
    ok(`数据源：${datasets.length} 个数据集，共 ${rows} 行${connKeys.size > 1 ? `，来自 ${connKeys.size} 个连接（并列）` : ""}`);
    let badMap = 0;
    datasets.forEach((d) => {
      const bad: string[] = [];
      if (!d.columns || !d.columns.length) {
        badMap++;
        err(`数据集「${d.name}」还没有列信息：请点击「刷新」取数`);
        return;
      }
      if (!d.columns.includes(d.xField)) bad.push(`X 字段「${d.xField || "未选择"}」`);
      if (!d.columns.includes(d.yField)) bad.push(`Y 字段「${d.yField || "未选择"}」`);
      if (bad.length) {
        badMap++;
        err(`数据集「${d.name}」字段映射无效：${bad.join("、")} 不在结果列中`);
      }
    });
    if (!badMap) ok(`字段映射：所有数据集的 X / Y 字段都在结果列中`);

    const yVals = datasets.flatMap((d) => (d.values || []).map(toNumber)).filter((v): v is number => v !== null);
    const nullPoints = datasets.reduce((n, d) => n + (d.values || []).filter((v) => toNumber(v) === null).length, 0);
    if (!yVals.length) err("Y 字段没有可绘制的数值：请检查字段映射或取数结果");
    else if (nullPoints > 0) warn(`有 ${nullPoints} 个 Y 值为空或非数值，会在图上显示为空点`);
    else ok("Y 值：全部可转换为数值");

    if (doc.kind === "scatter" || doc.kind === "bubble") {
      const badX = datasets.some((d) => (d.xValues || []).some((x) => x !== null && x !== undefined && toNumber(x) === null));
      if (badX) err(`${kindLabel(doc.kind)}的 X 字段必须是数值：它同时作为 X 坐标，类别型 X 请改用折线图 / 柱状图`);
      else if (doc.kind === "bubble") {
        const noSize = datasets.filter((d) => !d.sizeField || !d.columns.includes(d.sizeField));
        if (noSize.length) warn(`气泡图有 ${noSize.length} 个数据集未选择大小字段（这些数据集用默认点大小）；可在数据源卡片选择「大小字段」`);
        else ok("图表类型：气泡图（X / Y 为坐标，第三列映射点大小）");
      } else ok("图表类型：散点图（X / Y 均按数值坐标映射）");
    } else if (doc.kind === "pie") {
      if (datasets.length > 1) warn("饼图只使用第一个数据集，其余数据集不会出现在图中");
      ok("图表类型：饼图 / 环图（用第一列类别做名称、Y 列做数值）");
    } else if (doc.kind === "boxplot") {
      ok("图表类型：箱线图（按 X 类别分组统计 Y 的四分位；须线 " + (doc.boxWhisker === "minmax" ? "min/max" : "1.5×IQR") + "）");
    } else if (doc.kind === "histogram") {
      if (datasets.length > 1) warn("直方图只使用第一个数据集的 Y 值，其余数据集不会出现在图中");
      ok(`图表类型：直方图（对 Y 值等宽分箱，分箱数 ${doc.histBins ? doc.histBins : "自动"}，显示${doc.histMode === "percent" ? "频率 %" : "频数"}）`);
    } else if (doc.kind === "radar") {
      ok(`图表类型：雷达图（${categoriesOf(datasets).length} 个指标 · ${datasets.length} 个系列）`);
    } else if (doc.kind === "combo") {
      const rightN = datasets.filter((d) => d.yAxis === "right").length || (doc.dual && datasets.length > 1 ? 1 : 0);
      ok(`图表类型：组合图（${datasets.length} 个系列，${rightN ? "启用右侧 Y 轴" : "单 Y 轴"}；系列类型在数据源卡片设置）`);
    } else if (doc.kind === "heatmap") {
      if (datasets.length > 1) warn("热力图只使用第一个数据集，其余数据集不会出现在图中");
      if (!datasets[0]?.heatYField) warn("热力图尚未选择「Y 类别」字段：请在数据源卡片选择热力 Y 类别列");
      else ok("图表类型：热力图（X 类别 × Y 类别 → 颜色强度，右侧 visualMap 色带）");
    } else if (doc.kind === "kline") {
      if (datasets.length > 1) warn("K 线图只使用第一个数据集，其余数据集不会出现在图中");
      const d0 = datasets[0];
      const kf = d0?.klineFields || {};
      const miss = (["open", "high", "low", "close"] as const).filter((k) => !kf[k] || !d0?.columns?.includes(kf[k] as string));
      if (miss.length) err("K 线图的字段映射不完整：请在数据源卡片选择开盘 / 最高 / 最低 / 收盘列");
      else ok("图表类型：K 线图（开盘 / 最高 / 最低 / 收盘；可选 MA5/10/20 均线）");
    } else if (doc.kind === "pareto") {
      if (datasets.length > 1) warn("帕累托图只使用第一个数据集，其余数据集不会出现在图中");
      ok("图表类型：帕累托图（按数值降序排列的柱 + 累计占比折线，右轴 0–100%）");
    } else if (doc.kind === "waterfall") {
      if (datasets.length > 1) warn("瀑布图只使用第一个数据集，其余数据集不会出现在图中");
      ok("图表类型：瀑布图（每个数值作为增减量，绿色增加 / 红色减少；可显示总计）");
    } else {
      ok(`图表类型：${kindLabel(doc.kind)} · ${datasets.length} 个系列`);
    }
  }

  if (yValsOf(doc).some((v) => v <= 0) && doc.yLog) {
    err("Y 轴对数刻度：数据中存在 ≤ 0 的值，无法映射到对数轴");
  } else if (yValsOf(doc).length) {
    info(`轴刻度：Y 轴${doc.yLog ? "对数" : "线性"}，${doc.grid !== false ? "显示" : "隐藏"}网格线，X 轴映射 ${datasets[0]?.xField || "--"}`);
  }

  if (doc.dual) {
    if (["pie", "hbar", "radar", "histogram", "boxplot", "heatmap", "kline", "pareto", "waterfall"].includes(doc.kind)) warn("当前图表类型不使用右侧 Y 轴（双 Y 轴在折线 / 面积 / 柱状 / 散点 / 气泡 / 组合图生效）");
    else if (datasets.length < 2) warn(`已启用右侧 Y 轴，但当前只有 ${datasets.length} 个系列，第二条系列不存在`);
    else info(`双 Y 轴：第 2 个系列「${datasets[1].name}」映射到右轴`);
  }

  info(`图例：${doc.legend !== false ? `显示（${doc.legendPos === "bottom" ? "底部" : "顶部"}）` : "隐藏"} · 数据标签：${doc.dataLabels === true ? "显示" : "隐藏"} · 缩放：${doc.zoom === true ? "开" : "关"} · 配色：${PALETTE_LABELS[doc.palette] || PALETTE_LABELS[0]} · ${doc.anim !== false ? "开启动画" : "关闭动画"}`);
  return checks;
}

function yValsOf(doc: ChartDoc): number[] {
  return (doc.datasets || []).flatMap((d) => (d.values || []).map(toNumber)).filter((v): v is number => v !== null);
}

/** Trigger a browser download for a data URL / object URL. */
export function downloadDataURL(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** File-name safe label for exported chart images. */
export function safeFileName(name: string, fallback = "chart"): string {
  return (String(name || "").trim() || fallback).replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
}

/** Guess OHLC columns from common names (open/high/low/close, 开盘/最高/最低/收盘). */
export function guessKlineFields(columns: string[]): { open?: string; high?: string; low?: string; close?: string } {
  const cols = columns || [];
  const find = (names: RegExp[], exclude: string[] = []) => {
    for (const re of names) {
      const hit = cols.find((c) => re.test(c) && !exclude.includes(c));
      if (hit) return hit;
    }
    return undefined;
  };
  const open = find([/^open(_?price)?$/i, /开盘/, /^开/]);
  const high = find([/^high(_?price)?$/i, /最高/, /^高/], [open || ""]);
  const low = find([/^low(_?price)?$/i, /最低/, /^低/], [open || "", high || ""]);
  const close = find([/^close(_?price)?$/i, /^adj\s*close$/i, /收盘/, /^收/], [open || "", high || "", low || ""]);
  return { open, high, low, close };
}
