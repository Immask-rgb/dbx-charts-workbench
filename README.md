# DBX Charts Workbench

[简体中文](#简体中文) | [English](#english)

> ECharts-based scientific & computing data visualization workbench plugin for [DBX](https://dbxio.com): manage chart projects, reuse your saved DBX connections for **read-only** queries, configure and render charts live, and expose chart tools to DBX's built-in AI and external MCP clients.

---

## 简体中文

### 简介

**DBX Charts Workbench** 是一个 DBX 插件（`io.github.immask-rgb.dbx-charts-workbench`），基于 ECharts 6 构建。它把「项目 → 文件夹 → 图表文件」的可视化工作台搬进 DBX：复用 DBX 已保存的数据库连接做只读取数，实时配置并渲染图表，同时通过 MCP 工具让内置 AI / 外部 AI 客户端帮你生成图表。

插件**严格只读**：不申请任何写数据库权限，没有数据库驱动，也拿不到连接串或凭据；所有查询都经过 DBX 宿主的只读闸门。

### 功能

- **图表工作台**：三栏布局（项目树 / 多图表画布 / 右侧配置面板）
  - 项目树：项目 → 目录（最多 3 层）→ 图表文件；右键菜单支持新建项目 / 目录 / 图表文件、复制、剪切、粘贴、重命名、删除
  - 配置面板：① 基础（标题、图例、动画、配色）② 坐标轴（轴名、线性 / 对数、网格线、双 Y 轴）③ 数据源（多数据集并列，可来自不同连接；表模式 / 只读 SQL；字段映射；刷新）④ 测试图表（按当前配置试绘预览 + 配置检查，不修改画布）
- **新建图表（子页面）**：在目录上右键「新建图表文件」，可多选图表类型，一次创建多个图表
- **结果视图（子页面）**：查询结果工具栏「图表」按钮 → 自动推荐图表 → 可保存到项目
- **表转图表**：
  - 工作台顶栏「表转图表」按钮：选择连接 → 数据库 → Schema → 表 → X/Y 字段，一键新建图表「<表名> · 图表」并自动取数（图表类型按 X 字段推荐：时间类字段折线图，其余柱状图；大表会进入分页取数设置）
  - 也可在 DBX 连接树的表节点右键「用图表打开」，由宿主原生菜单打开工作台并预填数据源（需 DBX 已重启加载插件菜单；右键对象必须是具体的表节点）
- **AI 助手**：工作区推荐问题；MCP 工具 `chart_get_guide`、`chart_list_projects`、`chart_read`、`chart_create_project`、`chart_upsert`；`external_tools: true`，外部 MCP 客户端（Claude Code / Cursor 等）可通过 DBX 的 MCP 服务器调用
- **编辑数据源**：数据源卡片右上角「编辑」打开配置窗口，可查看并修改完整配置：连接、数据库 / Schema、表或只读 SQL、X / Y 字段、行数上限与名称；改动取数方式、连接或字段映射后保存会清空旧数据并重新取数（只改名称不重新取数）
- **外部菜单入口**：manifest 声明 `command`（打开图表工作台）与 `menus` 项 —— 顶部工具栏（`appToolbar`）、命令面板（`commandPalette`）与侧栏（`appSidebar`），可在 DBX 中直接打开图表工作台（工具栏插件快捷方式需在 DBX 设置中启用「插件快捷方式」）
- **导出 / 复制图片**：图表卡片右上角下载按钮、⋮ 菜单（复制图片 / 保存图片为 PNG / 导出数据为 CSV）、图表右键菜单、测试图表弹窗、结果视图均可导出白底 2x PNG 或复制完整图表图片；桌面端通过 DBX `fileTransfer`（原生保存对话框、分块写入）与 `copyImage`（系统剪贴板图片）完成，Dev/Web 宿主回退到浏览器下载；右键复制不再使用原生 canvas 复制（WebView 里会得到不完整/空白图片），复制的是 ECharts `getDataURL` 生成的完整图
- **复制图表（树右键复制/粘贴）**：粘贴副本会带上完整数据快照；大数据集缓存独立复制一份（独立 `cacheId`），刷新或删除原图不影响副本
- **「图表工作区」锚点连接**：纯本地的 connection-provider，不需要网络与凭据，用于把插件 MCP 工具附加到 AI 会话
- **数据库 / Schema / 表 / 字段联动下拉**：元数据来自只读查询，随连接、数据库、Schema、表的选择自动刷新，并自动猜测 X / Y 字段
- **大数据量分页取数**：先 `COUNT(*)`，超过每页行数时自动分页（OFFSET / Keyset）取回全量并缓存在 sidecar；超 5 万行时提示优先使用 SQL 聚合 / 下推；支持降采样与原始点切换、渐进式绘制、可取消
- **可调设置**：每页行数、同连接并发、每系列 / 总点数预算、原始模式上限、大表提示阈值、单次任务最大行数、缓存上限、默认渲染模式、渐进式绘制

### 支持的图表类型

折线图、散点图、柱状图、条形图、面积图、饼图 / 环图。雷达图、热力图以及误差棒 / 拟合线 / 直方图在后续版本提供（新建图表页的雷达图、热力图卡片当前置灰并标注「后续」）。

> 画布显示当前项目内的全部图表文件（每个文件一张图，多张图平铺成网格）；点选哪张卡片，右侧面板就配置哪张。

### 支持的数据库

所有通过 DBX 支持、且 DBX 只读闸门允许 SQL 查询的连接都可作为数据源（MySQL / MariaDB / TiDB / OceanBase / Doris / StarRocks / GoldenDB、PostgreSQL / Kingbase / openGauss、SQL Server、SQLite、Oracle、达梦、ClickHouse、TDengine 等）。不同方言的元数据查询、标识符引号与分页语法已做适配：

| 方言 | 数据库 / Schema / 表清单来源 |
| --- | --- |
| MySQL 系（MySQL / MariaDB / TiDB / OceanBase / Doris / StarRocks / GoldenDB） | `information_schema.SCHEMATA / TABLES`（Schema 与数据库同义） |
| PostgreSQL 系（PostgreSQL / Kingbase / openGauss） | `pg_database`、`information_schema.schemata / tables` |
| SQL Server | `sys.databases / sys.schemas`、`INFORMATION_SCHEMA.TABLES`；分页 `OFFSET … FETCH` |
| SQLite | `sqlite_master` |
| Oracle / 达梦 | `all_users` / `user_tables`；Oracle 分页 `OFFSET … FETCH` |
| ClickHouse | `system.databases / system.tables` |
| TDengine（涛思数据） | `information_schema.ins_databases / ins_tables / ins_columns`；标识符 `` `db`.`table` `` |
| 其他 | 回退 `information_schema`；字段优先用宿主 `getTableMetadata`，失败回退零行 `SELECT … WHERE 1=0` |

> TDengine 与真实桌面 DBX 的完整授权 / 右键菜单 / AI 工具流程尚需在真实环境中最终确认（见「已知限制」）。

### 安装与使用

要求 DBX **≥ 0.5.68**；数据源查询需要 Host API **1.4+**（插件按运行期能力探测，缺失时给出降级提示）。

1. 在 DBX 插件中心安装 / 导入发布页的 `.dbxp` 包（或本地 `dbx-plugin package .` 后导入）。
2. 在 DBX 中打开一个已保存的数据库连接。
3. 打开「图表工作台」：右键项目树新建项目 / 目录 / 图表文件，或右键表节点「用图表打开」。
4. 在右侧「数据源」里添加数据源（选择连接 → 数据库 → Schema → 表 → X/Y 字段），点「刷新」取数；数据超过每页行数时会弹出分页取数设置。
5. 需要更大数据量时，可在设置里调整展示预算 / 原始上限 / 分页参数；超过 5 万行建议先在 SQL 里做聚合或分桶。

**AI / MCP 启用步骤**：① 在插件中心为本插件添加一个「图表工作区」连接并打开（纯本地锚点，无凭据、不联网）；② 在「插件中心 → 已安装 → 内置 AI 工具」开启 DBX Charts；③ 在 AI 会话中附加「图表工作区」连接（或直接点工作台「AI 助手」按钮，会自动带上该连接）；④ Agent 先调只读的 `chart_get_guide / chart_list_projects / chart_read`，再用 `chart_upsert` 写入图表文件（写操作由宿主弹确认）。外部 MCP：在「设置 → MCP → 能力」授权后以 `dbx_charts__chart_upsert` 等名称调用。

### 数据与权限（只读保证）

- 仅声明 `host.workbench`、`host.connections:read`、`host.data:read`、`host.schema:read`、`host.events`、`host.ai`；没有写 SQL / DDL / 编辑连接之类的权限（Host API 本身也不提供写接口），不申请网络权限
- 所有取数走 `window.dbxPlugin.queryData`（`host.data:read`）：宿主只接受单条被 DBX SQL 风险分类器判定为只读的语句；`INSERT / UPDATE / DELETE / DDL / SELECT … FOR UPDATE / 多语句 / USE` 会被宿主拒绝；只允许已打开连接，首次按连接由用户弹窗授权
- 表模式只生成 `SELECT * FROM <带引号的安全标识符>`（引号转义）；SQL 模式发送前做一次本地首关键字检查（仅 `SELECT / WITH / SHOW / DESCRIBE / EXPLAIN / PRAGMA / VALUES` 放行），最终以宿主分类器为准
- Sidecar（Rust）依赖只有 `dbx-plugin-sdk / serde / serde_json`，没有任何数据库客户端；只读写 `DBX_PLUGIN_DATA_DIR` 下的 JSON 文件（`projects/`、`datasets/`、`settings.json`），不接收数据库凭据
- MCP 工具不执行 SQL：`chart_upsert` 等只读写图表项目文件，数据由 AI 取得后以 `{columns, rows}` 传入
- 「图表工作区」连接是纯本地锚点：`connection/test|connect|disconnect` 直接返回成功，不拨号

### 大数据量说明

- 每次查询先执行 `COUNT(*)`（表模式 `COUNT(*) FROM 表`，SQL 模式包装子查询）；若用户 SQL 里已有 `LIMIT` 则不自动分页，按单次查询（≤5000 行）取回
- **分页取全量**（总数 > 每页行数，默认 2000 行）：OFFSET 分页（默认，按设置并发成批并行，默认同连接 2 路）或 Keyset 游标（需用户确认唯一且可排序的排序键，顺序拉取，深页成本恒定）；超过 5 万行先提示优先 SQL 聚合 / 分桶
- **渐进式绘制**：第 1 页立刻出预览，后台按页取数并每 ~500ms 合并更新一次，可随时取消
- **缓存与展示**：原始 X/Y 数据分页缓存在 `DBX_PLUGIN_DATA_DIR/datasets/<id>/`（`pages/NNNNNN.json` + `meta.json`），超缓存上限（默认 200 MB）按 LRU 淘汰；图表文件只存配置 + 当前展示层快照
- **降采样 / 原始切换**：默认降采样（折线 / 面积用 min-max 包络保留尖峰，散点均匀步长抽样；每系列默认 3000 点、总 20000 点上限）；原始模式超过上限（默认 50000 点）先确认“可能卡顿”，可确认后渲染全部原始点；>2000 关动画 / 隐藏 symbol，散点启用 ECharts `large`，>20000 关 tooltip

### 开发

需要 Node.js 22+、Rust 工具链，以及 `dbx-plugin` CLI（`npm install -g @dbx-app/plugin-cli`）。

```bash
# 安装前端依赖
npm --prefix web install

# 构建前端（输出到根目录 ui/；也可以 node web/scripts/build.mjs --watch）
node web/scripts/build.mjs

# 启动本地开发宿主（自动构建 Rust sidecar；加载现有 ui/）
dbx-plugin dev --path . --port 5190

# 构建未签名安装包（当前平台，同样先确保 ui/ 已构建）
dbx-plugin package .
```

> **Windows 注意**：`dbx-plugin dev` 会把工作目录规范成 `\\?\D:\...` 形式，CMD / npm 在该目录下会报 `UNC paths are not supported` / `lstat 'D:'`。因此本项目没有在 `dbx-plugin.toml` 里启用 `[dev].ui_build` 自动构建，请先手动构建前端，再启动 dev 宿主或打包。

`dbx-plugin dev` 只模拟 Host API 1.0：可以验证项目树、图表文件、ECharts 渲染、配置实时更新、测试图表与自动保存；它**不提供** `connectionsApi` / `dataApi` / `schemaMetadataApi`，数据源查询、表转图表预填、结果视图与 AI 工具需在真实 DBX（Host API 1.4+）中验证。界面在能力缺失时会给出降级提示。

`manifest.json` 声明 `engines.host_api: "1"` 以兼容 dev 宿主与较旧 DBX；数据源查询按运行期能力探测（`capabilities.dataApi` 等）。

**界面**：图标使用 Font Awesome Free 6.5.1 子集（`web/src/styles/fa.css`，woff2 由 Vite 以 `assetsInlineLimit` 内联为 data URL）——DBX 沙箱的 CSP 为 `font-src data: blob:`，外部字体文件会被拦截；新增图标时把对应 class 与码点补进 `fa.css`。

### 目录结构

```text
.
├── manifest.json            # 运行时契约
├── dbx-plugin.toml          # 打包与 dev 构建配置
├── .dbx-store.json          # DBX Store 上架文案
├── assets/                  # 图标等包内资源
├── ui/                      # 前端构建输出（vite 构建到根目录 ui/，不提交）
├── web/                     # Svelte 5 + Vite + TypeScript + ECharts 前端源码
├── backend/                 # Rust sidecar：项目/图表存储、数据集缓存、设置、工作区连接、MCP 工具
├── .github/workflows/       # 发布工作流
└── LICENSE                  # Apache-2.0
```

### 已知限制（后续）

- 缩放区间下钻（dataZoom 区间 → sidecar 原始点切片；sidecar `slice` 接口已就绪，前端缩放联动未接）
- 散点超阈值自动切 2D 密度热力（当前为散点降采样 + ECharts `large`）、WebGL 性能模式、CSV 导出
- Keyset 排序键需用户手填，未自动猜主键；OFFSET 深页在超大表上可能较慢
- TDengine 适配基于源码与文档实现，尚未在真实 TDengine 实例上实机验证；真实桌面 DBX 的右键菜单、AI 工具授权与连接类型名称需最终确认

### 许可证

[Apache-2.0](LICENSE)

---

## English

### Overview

**DBX Charts Workbench** is a DBX plugin (`io.github.immask-rgb.dbx-charts-workbench`) built on ECharts 6. It brings a project → folder → chart-file visualization workbench into DBX: reuse your saved DBX connections for **read-only** queries, configure and render charts live, and let DBX's built-in AI or external MCP clients create charts for you.

The plugin is **strictly read-only**: it requests no database-write permissions, ships no database drivers, and never sees connection strings or credentials. Every query goes through DBX's host read-only gate.

### Features

- **Chart workbench**: three-column layout (project tree / multi-chart canvas / right config panel)
  - Project tree: project → folders (max 3 levels) → chart files; context menu supports new project / folder / chart, copy, cut, paste, rename, delete
  - Config panel: ① Basic (title, legend, animation, palette) ② Axes (names, linear/log, grid, dual Y axis) ③ Data sources (multiple datasets side by side, possibly from different connections; table mode / read-only SQL; field mapping; refresh) ④ Test chart (dry-run preview + config checks without touching the canvas)
- **New chart (sub-page)**: right-click a folder → "新建图表文件", pick multiple chart types and create several chart files at once
- **Result view (sub-page)**: the "图表" button in the query result toolbar recommends charts and saves them to a project
- **Table to chart**:
  - Workbench titlebar button "表转图表": pick connection → database → schema → table → X/Y fields, and create a chart "<table> · 图表" with a prefilled table-mode dataset that is fetched automatically (chart type follows the X field: time-like → line, otherwise bar; large tables open the paging dialog)
  - Or right-click a concrete table node in DBX's connection tree → "用图表打开" (host native menu; DBX must be restarted after installing/updating the plugin to pick up the new menu entry)
- **Edit data source**: the "编辑" button on a data source card opens a config dialog showing and editing the full configuration: connection, database / schema, table or read-only SQL, X / Y fields, max rows and name; saving changes to the source or field mapping clears the old data/cache and refetches (renaming only does not refetch)
- **External menu entries**: the manifest declares a `command` (open Charts Workbench) and `menus` items for the app toolbar (`appToolbar`), command palette (`commandPalette`) and sidebar (`appSidebar`), so the workbench can be opened directly from DBX (enable "plugin shortcuts" in DBX settings for toolbar placement)
- **Export / copy image**: download button on each workbench chart card, the ⋮ menu (copy image / save PNG / export CSV), the chart right-click menu, the test-chart dialog and the result view all export a white-background 2x PNG or copy the complete chart image; desktop DBX uses `fileTransfer` (native save dialog, chunked writes) and `copyImage` (system clipboard image), while the dev/web host falls back to a browser download; the custom right-click copy replaces native canvas copying (which yields incomplete/blank images in the WebView) by copying a full image generated from ECharts `getDataURL`
- **Copy chart (tree copy/paste)**: the pasted copy keeps the full data snapshot; large-dataset caches are duplicated with their own `cacheId`, so refreshing or deleting the original does not affect the copy
- **AI assistant**: workspace recommendations; MCP tools `chart_get_guide`, `chart_list_projects`, `chart_read`, `chart_create_project`, `chart_upsert`; `external_tools: true` lets external MCP clients (Claude Code / Cursor, etc.) call them through DBX's MCP server
- **"图表工作区" anchor connection**: a purely local connection provider (no network, no credentials) used to attach the plugin's MCP tools to an AI conversation
- **Cascading dropdowns** for database / schema / table / X-Y fields, loaded from read-only metadata queries and refreshed when the selection changes
- **Large-dataset paging**: `COUNT(*)` first, then automatic paging (OFFSET / Keyset) into a sidecar cache; a hint suggests SQL-side aggregation when the result exceeds 50k rows; downsampled and raw rendering, progressive drawing, cancel anytime
- **Tunable settings**: rows per page, per-connection concurrency, per-series/total point budgets, raw-mode limit, large-table hint threshold, max rows per job, cache limit, default render mode, progressive drawing

### Chart types

Line, scatter, vertical bar, horizontal bar, area, pie/donut. Radar, heatmap, and error bars / fit lines / histograms will come in later versions (radar and heatmap cards are currently disabled and marked "后续").

> The canvas shows every chart file in the current project (one chart per file, tiled in a grid); click a card to edit it in the right panel.

### Supported databases

Any DBX connection that supports SQL queries through DBX's read-only gate can be used as a data source (MySQL / MariaDB / TiDB / OceanBase / Doris / StarRocks / GoldenDB, PostgreSQL / Kingbase / openGauss, SQL Server, SQLite, Oracle, Dameng, ClickHouse, TDengine, …). Dialect-specific metadata queries, identifier quoting, and paging syntax are adapted:

| Dialect | Database / schema / table listing |
| --- | --- |
| MySQL family | `information_schema.SCHEMATA / TABLES` (schema == database) |
| PostgreSQL family | `pg_database`, `information_schema.schemata / tables` |
| SQL Server | `sys.databases / sys.schemas`, `INFORMATION_SCHEMA.TABLES`; paging with `OFFSET … FETCH` |
| SQLite | `sqlite_master` |
| Oracle / Dameng | `all_users` / `user_tables`; Oracle paging with `OFFSET … FETCH` |
| ClickHouse | `system.databases / system.tables` |
| TDengine | `information_schema.ins_databases / ins_tables / ins_columns`; identifiers as `` `db`.`table` `` |
| Others | Fallback to `information_schema`; columns prefer host `getTableMetadata`, falling back to a zero-row `SELECT … WHERE 1=0` |

> Full TDengine and real desktop DBX flows (authorization dialogs, context-menu handoff, AI tool authorization) still need final verification in a real environment (see Known limitations).

### Installation & usage

Requires DBX **≥ 0.5.68**; data-source queries need Host API **1.4+** (capabilities are probed at runtime; the UI degrades gracefully when unavailable).

1. Install/import the `.dbxp` from the releases page in DBX's Plugin Center (or run `dbx-plugin package .` locally and import it).
2. Open a saved database connection in DBX.
3. Open the Chart Workbench: create projects/folders/chart files from the project tree context menu, or right-click a table node → "用图表打开".
4. In the "数据源" panel, add a data source (connection → database → schema → table → X/Y fields) and click "刷新"; when the row count exceeds the page size, a paging dialog appears.
5. Tune budgets / raw limit / paging parameters in Settings; for more than 50k rows, prefer SQL aggregation or bucketing first.

**Enabling AI / MCP**: ① add and open a "图表工作区" connection for this plugin in Plugin Center (local anchor, no credentials, no network); ② enable DBX Charts under Plugin Center → Installed → Built-in AI tools; ③ attach the "图表工作区" connection to the AI conversation (or click the workbench "AI 助手" button, which attaches it automatically); ④ the agent calls read-only `chart_get_guide / chart_list_projects / chart_read`, then writes chart files with `chart_upsert` (the host asks for confirmation on writes). External MCP: authorize under Settings → MCP → Capabilities, then call tools such as `dbx_charts__chart_upsert`.

### Data & permissions (read-only guarantee)

- Declares only `host.workbench`, `host.connections:read`, `host.data:read`, `host.schema:read`, `host.events`, `host.ai`; no write-SQL / DDL / connection-edit permissions (the Host API exposes none), and no network permission
- All queries go through `window.dbxPlugin.queryData` (`host.data:read`): the host accepts only a single statement classified as read-only by DBX's SQL risk classifier; `INSERT / UPDATE / DELETE / DDL / SELECT … FOR UPDATE / multiple statements / USE` are rejected; only open connections are allowed, with per-connection user consent on first use
- Table mode only builds `SELECT * FROM <quoted identifier>` (quotes escaped); SQL mode runs a local first-keyword check (`SELECT / WITH / SHOW / DESCRIBE / EXPLAIN / PRAGMA / VALUES`) before the host classifier has the final say
- The Rust sidecar depends only on `dbx-plugin-sdk / serde / serde_json` and contains no database client; it only reads/writes JSON files under `DBX_PLUGIN_DATA_DIR` (`projects/`, `datasets/`, `settings.json`) and never receives credentials
- MCP tools never execute SQL: `chart_upsert` etc. only read/write chart project files; data is fetched by the AI and passed in as `{columns, rows}`
- The "图表工作区" connection is a local anchor: `connection/test|connect|disconnect` return success without dialing

### Large datasets

- Each refresh starts with `COUNT(*)` (table mode `COUNT(*) FROM table`, SQL mode subquery wrapper); a user SQL that already contains `LIMIT` skips paging and runs as one query (≤5000 rows)
- **Paged full fetch** (total > page size, default 2000 rows): OFFSET paging (default; parallel batches limited by the concurrency setting, default 2 per connection) or Keyset pagination (user confirms a unique sortable key; sequential, constant cost on deep pages); above 50k rows the UI first suggests SQL aggregation / bucketing
- **Progressive drawing**: the first page renders immediately as a preview; further pages arrive in the background and are merged into the chart about every 500 ms; cancel anytime and keep what was fetched
- **Cache & display**: raw X/Y data is cached per page under `DBX_PLUGIN_DATA_DIR/datasets/<id>/` (`pages/NNNNNN.json` + `meta.json`); oldest datasets are evicted LRU when the cache limit (default 200 MB) is exceeded; chart files store only the config plus the current display snapshot
- **Downsample / raw toggle**: default downsampled (line/area use a min-max envelope to keep spikes; scatter uses uniform stride sampling; default budget 3000 points per series / 20000 total); switching to raw above the raw limit (default 50000 points) asks for confirmation because it may lag, then renders all raw points; >2000 points disables animation/symbols and enables ECharts `large` for scatter; >20000 disables tooltip

### Development

Requires Node.js 22+, the Rust toolchain, and the `dbx-plugin` CLI (`npm install -g @dbx-app/plugin-cli`).

```bash
# install frontend dependencies
npm --prefix web install

# build the frontend (outputs to ./ui; or node web/scripts/build.mjs --watch)
node web/scripts/build.mjs

# start the local dev host (builds the Rust sidecar; serves the existing ui/)
dbx-plugin dev --path . --port 5190

# build an unsigned package for the current platform (build ui/ first)
dbx-plugin package .
```

> **Windows note**: `dbx-plugin dev` canonicalizes the working directory to `\\?\D:\...`, which makes CMD/npm fail with `UNC paths are not supported` / `lstat 'D:'`. Therefore `[dev].ui_build` is not enabled in `dbx-plugin.toml`; build the frontend manually first, then start the dev host or package.

`dbx-plugin dev` only emulates Host API 1.0: it covers the project tree, chart files, ECharts rendering, live config, test chart and autosave. It does **not** provide `connectionsApi` / `dataApi` / `schemaMetadataApi`, so data-source queries, table-to-chart prefill, the result view and AI tools must be verified in real DBX (Host API 1.4+); the UI shows graceful degradation hints when capabilities are missing.

`manifest.json` declares `engines.host_api: "1"` to stay compatible with the dev host and older DBX; data-source queries probe capabilities at runtime (`capabilities.dataApi`, etc.).

**UI**: icons come from a Font Awesome Free 6.5.1 subset (`web/src/styles/fa.css`; woff2 inlined as data URLs by Vite via `assetsInlineLimit`) because DBX's sandbox CSP is `font-src data: blob:` and blocks external font files; add new icons' classes and code points to `fa.css`.

### Project layout

```text
.
├── manifest.json            # runtime contract
├── dbx-plugin.toml          # packaging / dev build config
├── .dbx-store.json          # DBX Store listing text
├── assets/                  # icons and other package assets
├── ui/                      # frontend build output (vite builds to ./ui, not committed)
├── web/                     # Svelte 5 + Vite + TypeScript + ECharts frontend source
├── backend/                 # Rust sidecar: project/chart store, dataset cache, settings, workspace connection, MCP tools
├── .github/workflows/       # release workflow
└── LICENSE                  # Apache-2.0
```

### Known limitations (roadmap)

- Viewport zoom down-drill (dataZoom range → sidecar raw slice; the sidecar `slice` API exists, the frontend zoom wiring does not yet)
- Automatic 2D density heatmap for huge scatter sets (currently scatter downsampling + ECharts `large`), WebGL performance mode, CSV export
- Keyset sort key is entered manually (no auto primary-key detection); deep OFFSET pages can be slow on very large tables — use Keyset or SQL aggregation
- The TDengine adaptation is based on DBX source code and TDengine docs and has not been verified against a live TDengine instance; context-menu handoff, AI tool authorization and connection type names still need final confirmation in real desktop DBX

### License

[Apache-2.0](LICENSE)
