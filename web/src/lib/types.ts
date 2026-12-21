// Shared domain types between the Workbench UI, Result view and the Rust sidecar.

export type ChartKind = "line" | "scatter" | "bar" | "hbar" | "area" | "pie" | "combo" | "bubble" | "boxplot" | "histogram" | "radar" | "heatmap" | "kline" | "pareto" | "waterfall";

/** Series kind for combo charts and the y-axis it maps to. */
export type ComboSeriesKind = "line" | "bar" | "area" | "scatter";

export interface Dataset {
  id: string;
  name: string;
  /** DBX connection id; absent for datasets that were provided by AI tools. */
  connectionId?: string | null;
  /** Display label such as "MySQL · analytics" or "AI 提供的数据". */
  conn: string;
  connKey: string;
  database?: string | null;
  schema?: string | null;
  mode: "sql" | "table";
  table?: string;
  sql?: string;
  columns: string[];
  xField: string;
  yField: string;
  rows: number;
  fetchedAt: string;
  truncated?: boolean;
  /** Max rows requested per query (1–5000; DBX host caps a single read-only query at 5000 rows). */
  maxRows?: number;
  xValues: (string | number | null)[];
  values: (number | null)[];
  error?: string;
  /** Sidecar dataset cache id (large / paged datasets). When set, xValues/values hold the display level. */
  cacheId?: string | null;
  /** Exact or estimated row count of the whole query result. */
  totalRows?: number | null;
  /** Rows fetched so far into the cache. */
  fetchedRows?: number;
  /** Currently rendered layer for cached datasets. */
  displayMode?: "downsample" | "raw";
  /** Paging strategy remembered for refresh. */
  fetchStrategy?: "offset" | "keyset" | "";
  /** Sort key column confirmed by the user for keyset pagination. */
  sortKey?: string;
  /** Page size used for paged fetch. */
  pageSize?: number;
  /** Combo chart: series type of this dataset (default: first dataset bar, others line). */
  seriesKind?: ComboSeriesKind;
  /** Combo chart: which Y axis this dataset maps to. */
  yAxis?: "left" | "right";
  /** Bubble chart: column mapped to bubble size. */
  sizeField?: string;
  /** Bubble chart: numeric values of `sizeField`, aligned with xValues/values. */
  sizeValues?: (number | null)[];
  /** Heatmap: column mapped to the Y category (X category = xField, value = yField). */
  heatYField?: string;
  /** Heatmap: Y category values aligned with xValues. */
  heatYValues?: (string | number | null)[];
  /** K-line: OHLC column mapping. */
  klineFields?: { open?: string; high?: string; low?: string; close?: string };
  /** K-line: OHLC numeric values aligned with xValues. */
  klineValues?: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[] };
  /** Error bars: column with ± error values. */
  errField?: string;
  /** Error bars: error values aligned with xValues/values. */
  errValues?: (number | null)[];
}

export interface Settings {
  pageSize: number;
  concurrency: number;
  perSeriesPoints: number;
  totalPoints: number;
  /** Raw rendering cap in points (0 = unlimited). */
  rawLimit: number;
  /** Above this row count the UI suggests SQL-side aggregation first. */
  largePromptThreshold: number;
  maxFetchRows: number;
  cacheLimitMb: number;
  cacheRaw: boolean;
  progressive: boolean;
  defaultMode: "downsample" | "raw";
}

export const DEFAULT_SETTINGS: Settings = {
  pageSize: 2000,
  concurrency: 2,
  perSeriesPoints: 3000,
  totalPoints: 20000,
  rawLimit: 50000,
  largePromptThreshold: 50000,
  maxFetchRows: 1000000,
  cacheLimitMb: 200,
  cacheRaw: true,
  progressive: true,
  defaultMode: "downsample",
};

export interface ScatterFit {
  enabled: boolean;
  /** 1 = linear, 2 = quadratic polynomial (legacy selector; `mode` wins when present) */
  degree: 1 | 2;
  /** mark points whose residual exceeds threshold * robust sigma */
  outliers: boolean;
  /** robust z-score threshold (default 3, step 0.1) */
  threshold: number;
  /** fit model: linear / quadratic / custom formula */
  mode?: "linear" | "quadratic" | "custom";
  /** custom formula, y = f(x); parameters are the other identifiers, e.g. "a*exp(-b*x)+c" */
  formula?: string;
  /** initial values for the custom formula parameters */
  params?: Array<{ name: string; initial: number }>;
}

export interface ChartDoc {
  schemaVersion: number;
  id: string;
  name: string;
  kind: ChartKind;
  title: string;
  legend: boolean;
  anim: boolean;
  palette: number;
  dual: boolean;
  yLog: boolean;
  grid: boolean;
  xName: string;
  yName: string;
  datasets: Dataset[];
  /** Scatter-only: least-squares fit curve + robust outlier marking. */
  fit?: ScatterFit;
  // ---- common chart options (all optional; defaults keep old documents unchanged) ----
  /** bar / hbar / area: stack mode */
  stack?: "none" | "stack" | "percent";
  /** line / area: straight, smooth or step line */
  lineMode?: "straight" | "smooth" | "step";
  /** line / area: step position when lineMode = step */
  stepPos?: "start" | "middle" | "end";
  /** line / area: force show data point symbols (undefined = auto) */
  showSymbol?: boolean;
  /** line / area: line width in px */
  lineWidth?: number;
  /** line / area / combo-line: symbol size in px */
  symbolSize?: number;
  /** bar / hbar: fixed bar width in px (null/undefined = auto) */
  barWidth?: number | null;
  /** bar / hbar: corner radius in px */
  barRadius?: number;
  /** show value labels on series (default off except pie) */
  dataLabels?: boolean;
  /** legend position (default top) */
  legendPos?: "top" | "bottom";
  /** show dataZoom inside+slider for cartesian charts */
  zoom?: boolean;
  // ---- bubble ----
  bubbleSizeMin?: number;
  bubbleSizeMax?: number;
  bubbleOpacity?: number;
  // ---- boxplot ----
  boxWhisker?: "iqr" | "minmax";
  boxOutliers?: boolean;
  boxMean?: boolean;
  boxWidth?: number | null;
  // ---- histogram ----
  histBins?: number | null;
  histMode?: "count" | "percent";
  histRefLines?: boolean;
  // ---- radar ----
  radarShape?: "polygon" | "circle";
  radarMax?: number | null;
  radarArea?: number;
  // ---- heatmap ----
  heatLabels?: boolean;
  heatPalette?: number;
  heatMin?: number | null;
  heatMax?: number | null;
  // ---- kline ----
  klineColors?: "cn" | "us";
  klineMA?: boolean;
  // ---- error bars ----
  errorBars?: boolean;
  // ---- waterfall ----
  waterfallTotal?: boolean;
  revision?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  folderCount?: number;
  chartCount?: number;
}

export interface FolderNode {
  id: string;
  name: string;
  parentId?: string | null;
}

export interface ChartNode {
  id: string;
  name: string;
  parentId?: string | null;
}

export interface Project {
  schemaVersion?: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  folders: FolderNode[];
  charts: ChartNode[];
}

export interface ConnectionInfo {
  id: string;
  name: string;
  dbType: string;
  dialect?: string;
  connected: boolean;
  readOnly?: boolean;
  database?: string | null;
  schema?: string | null;
}

export interface QueryColumn {
  name: string;
  dataType?: string;
}

export interface QueryResult {
  dbType?: string;
  columns: (QueryColumn | string)[];
  rows: unknown[][];
  truncated?: boolean;
  elapsedMs?: number;
}

export interface TableMeta {
  columns: { name: string; dataType?: string; nullable?: boolean }[];
}

export interface CheckItem {
  level: "ok" | "warn" | "err" | "info";
  icon: string;
  text: string;
}
