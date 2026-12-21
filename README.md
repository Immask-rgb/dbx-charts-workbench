# DBX Charts Workbench

English | [简体中文](README_CN.md)

An ECharts-based visualization workbench plugin for DBX (package id: `io.github.immask-rgb.dbx-charts-workbench`): manage chart projects inside DBX, reuse your saved DBX connections for **read-only** queries, configure and render charts live, and expose chart tools to DBX's built-in AI and external MCP clients.

## Screenshots

Table to chart → automatic fetch → open the large chart view (demo data comes from a mock database, UI is the real plugin):

![Table to chart → chart → large view](screenshots/demo.gif)

| Workbench overview | Chart types (1) |
| --- | --- |
| ![Workbench](screenshots/workbench.png) | ![Chart types 1](screenshots/chart-types-1.png) |
| **Chart types (3): heatmap / K-line / Pareto / waterfall** | **Error bars (± error column)** |
| ![Chart types 3](screenshots/chart-types-3.png) | ![Error bars](screenshots/error-bars.png) |
| **Chart types (2)** | **Scatter fit & outliers (large view)** |
| ![Chart types 2](screenshots/chart-types-2.png) | ![Scatter fit](screenshots/scatter-fit.png) |
| **100k-point scatter (raw mode)** | **Table to chart** |
| ![100k-point scatter](screenshots/scatter-100k.png) | ![Table to chart](screenshots/table-to-chart.png) |
| **Edit data source** | **Paged fetch (OFFSET / Keyset)** |
| ![Edit data source](screenshots/dataset-edit.png) | ![Paging](screenshots/pagination.png) |
| **Result view** | **Export / copy image** |
| ![Result view](screenshots/result-view.png) | ![Export menu](screenshots/export-menu.png) |

## Features

- **Chart workbench**: project tree (project → folders up to 3 levels → chart files, right-click new / copy / cut / paste / rename / delete), multi-chart canvas, right-side config panel (basic / axes / chart-type options / multiple data sources / test chart)
- **Chart types & options**: line / area (smooth or step line, line width, symbol size, data points), bar / hbar (stacked, 100% stacked, bar width, corner radius), combo (per-dataset series type bar / line / area / scatter and left / right Y axis), bubble (third-column size field), boxplot (1.5×IQR or min/max whiskers, outliers, mean marker), histogram (auto / manual bins, count / percent, mean & median reference lines), radar (shape, max, fill), heatmap (color ramp / value range / cell labels), K-line (open / high / low / close column mapping, Cn or US up/down colors, MA5/10/20; single query up to 5000 rows), Pareto (sorted bars + cumulative share line), waterfall (deltas + total bar); error bars (± error column) can be overlaid on line / area / bar / scatter / combo; common options: legend position (top / bottom), data labels, zoom toolbar (dataZoom)
- **Open chart (large view)**: the open button on a chart card, double-clicking the card, or "打开大图查看" in the ⋮ menu opens a large chart page (like the result view) with a big canvas, a data table (first 500 rows preview), copy / export PNG, export CSV and a right-click menu; close with "返回工作台" or Esc
- **Scatter fit & outliers**: scatter charts can enable a linear or quadratic least-squares fit or a **custom formula** (e.g. `a*exp(-b*x)+c` with parameter initial values; safe expression parser + Levenberg–Marquardt, showing fitted parameters and R²; above 2000 points the parameters are estimated on a 2000-point sample and residuals use all points); points whose residual exceeds threshold × robust sigma (MAD × 1.4826, default 3σ, step 0.1, adjustable) are marked as red diamonds, and marking can be turned off separately
- **Data sources**: reuse saved DBX connections with table mode or read-only SQL; database / schema / table / field dropdowns load automatically; each data source has an **Edit** dialog for its full configuration (changing source or field mapping clears the cache and refetches)
- **New chart / result view**: create several chart types at once; the result toolbar turns query results into a recommended chart that can be saved to a project
- **Table to chart**: the "表转图表" button in the workbench titlebar, or right-click a table node in DBX's connection tree → "用图表打开" (host native menu; restart DBX after installing/updating the plugin)
- **AI / MCP**: `chart_get_guide`, `chart_list_projects`, `chart_read`, `chart_create_project`, `chart_upsert`; the local "图表工作区" anchor connection attaches these tools to an AI conversation
- **External entry**: the "打开图表工作台" command in the DBX toolbar / command palette
- **Export & copy**: workbench chart cards, the test-chart dialog and the result view export PNG (native save dialog on desktop DBX), copy the full chart image, or export the displayed data as CSV; copying a chart node in the tree keeps the full data snapshot and duplicates its dataset cache
- **Large datasets**: `COUNT(*)` then paged full fetch (OFFSET / Keyset), chunked sidecar cache with LRU, progressive drawing, downsampled / raw point switch
- **Settings**: rows per page, per-connection concurrency, per-series / total point budgets, raw limit, large-table hint threshold, max rows per job, cache limit, progressive drawing

## Chart types

Line, area, vertical bar, horizontal bar, combo, scatter (with fit / outliers / custom formula), bubble, pie / donut, boxplot, histogram, radar, heatmap, K-line, Pareto, waterfall; error bars (± error column) can be overlaid on line / area / bar / scatter / combo.

## Supported databases

Any DBX connection where read-only SQL is allowed: MySQL family (MySQL / MariaDB / TiDB / OceanBase / Doris / StarRocks / GoldenDB), PostgreSQL family (PostgreSQL / Kingbase / openGauss), SQL Server, SQLite, Oracle, Dameng, ClickHouse, TDengine. Metadata dropdowns, identifier quoting and paging syntax are dialect-aware; columns prefer host `getTableMetadata` and fall back to a read-only query.

> The TDengine adaptation follows DBX source and TDengine docs and has not been verified against a live instance; native context menus and AI tool authorization still need confirmation on real desktop DBX.

## Installation & usage

Requires DBX **≥ 0.5.68**; data queries need Host API **1.4+** (capabilities are probed at runtime; the UI degrades gracefully when missing).

1. Import the `.dbxp` from Releases in DBX's Plugin Center (or run `dbx-plugin package .` and import it)
2. Open a saved database connection in DBX and open the chart workbench
3. Create projects / folders / chart files from the project-tree context menu, or use "表转图表" in the titlebar; add a data source in the "数据源" panel and click refresh
4. When the result exceeds the page size, a paging dialog appears; above 50k rows prefer SQL aggregation / bucketing first

**Per-platform packages**: `.dbxp` files are not interchangeable across Windows / Linux / macOS — download the package for your platform (Windows x64 only, no Windows ARM; Linux and macOS ship x64 + arm64). The repository's GitHub Actions workflow "Build plugin packages" is **manually triggered** (Actions → Build plugin packages → Run workflow); one run builds all 5 targets and uploads them as run artifacts. The "Release DBX plugin" workflow attaches the platform packages to a GitHub Release when one is published.

**AI / MCP**: add and open a "图表工作区" connection for the plugin in Plugin Center (local anchor, no credentials) → enable the plugin's built-in AI tools → attach that connection to the conversation (or click "AI 助手" in the workbench). Authorize external MCP under Settings → MCP → Capabilities.

## Read-only guarantee

- Requests only `host.workbench`, `host.connections:read`, `host.data:read`, `host.schema:read`, `host.events`, `host.ai`; no database-write permissions and no network permission
- All queries go through `host.data:read`: the host accepts only a single statement it classifies as read-only; writes, DDL, locking reads, multiple statements and `USE` are rejected; the user grants each connection on first use
- The Rust sidecar ships no database driver and never sees credentials; it only reads/writes JSON under `DBX_PLUGIN_DATA_DIR`. MCP tools only read/write chart project files and never execute SQL

## Large datasets

Count → paging (OFFSET by default; Keyset requires the user to confirm a unique sort key) → per-page sidecar cache (LRU eviction above the 200 MB default) → downsampling (min-max envelope for lines, stride sampling for scatter; default 3000 points per series, 20000 total) or switch to raw points (above the 50000 default raw limit a confirmation dialog warns about lag). All parameters live in the titlebar "设置".

Not yet implemented: raw viewport down-drill on zoom, automatic 2D density heatmap for huge scatter sets, WebGL performance mode.

## Development

Requires Node.js 22+, the Rust toolchain, and the `dbx-plugin` CLI (`npm install -g @dbx-app/plugin-cli`).

```bash
npm --prefix web install
node web/scripts/build.mjs      # build frontend to ui/ (--watch to watch)
dbx-plugin dev --path . --port 5190
dbx-plugin package .            # build ui/ first
```

On Windows `[dev].ui_build` is disabled (verbatim paths break cmd/npm), so build the frontend manually first. `dbx-plugin dev` only emulates Host API 1.0 and has no data-query APIs; data sources, table-to-chart, the result view and AI tools must be verified in real DBX (Host API 1.4+).

## Project layout

```text
manifest.json / dbx-plugin.toml / .dbx-store.json / assets/
web/      Svelte 5 + Vite + TypeScript + ECharts frontend
backend/  Rust sidecar: project store, dataset cache, settings, MCP tools
.github/  release workflow
```

## License

[Apache-2.0](LICENSE)
