# DBX Charts

基于 ECharts 的 DBX 可视化插件：在 DBX 里管理图表项目，复用已保存的数据库连接取数，实时配置并渲染图表，同时把图表工具暴露给内置 AI 与外部 MCP 客户端。

## 功能

- **图表工作台**：三栏布局（项目树 / 多图表画布 / 右侧配置面板）
  - 项目树：项目 → 目录（最多 3 层）→ 图表文件；右键菜单支持新建项目/目录/图表文件、复制、剪切、粘贴、重命名、删除
  - 配置面板：① 基础（标题、图例、动画、配色）② 坐标轴（轴名、线性/对数、网格线、双 Y 轴）③ 数据源（多数据集并列，可来自不同连接；表模式 / 只读 SQL；字段映射；刷新）④ 测试图表（基于当前配置试绘预览 + 配置检查，不修改画布）
- **新建图表（子页面）**：在目录上右键「新建图表文件」，可多选图表类型，一次创建多个图表
- **结果视图（子页面）**：查询结果工具栏「图表」按钮 → 自动推荐图表 → 可保存到项目
- **表转图表**：在连接树的表节点右键「用图表打开」，打开工作台并预填数据源
- **AI 助手**：工作区推荐问题；MCP 工具 `chart_get_guide`、`chart_list_projects`、`chart_read`、`chart_create_project`、`chart_upsert`；`external_tools: true`，外部 MCP 客户端（Claude Code / Cursor 等）可通过 DBX 的 MCP 服务器直接调用
- **「图表工作区」锚点连接**：纯本地的 connection-provider，不需要网络与凭据，用于把插件 MCP 工具附加到 AI 会话

## 首版图表类型

折线图、散点图、柱状图、条形图、面积图、饼图/环图。雷达图、热力图以及误差棒/拟合线/直方图在后续版本提供
（新建图表页的雷达图、热力图卡片当前置灰并标注「后续」）。

> 画布显示当前项目内的全部图表文件（每个文件一张图，多张图平铺成网格）；点选哪张卡片，右侧面板就配置哪张。

## 目录结构

```text
.
├── manifest.json            # 运行时契约
├── dbx-plugin.toml          # 打包与 dev 构建配置
├── assets/                  # 图标等包内资源
├── ui/                      # 前端构建输出（vite 构建到根目录 ui/，不提交）
├── web/                     # Svelte 5 + Vite + TypeScript + ECharts 前端源码
├── backend/                 # Rust sidecar：项目/图表文件存储、工作区连接、MCP 工具
└── .github/workflows/       # 发布工作流
```

## 开发

需要 Node.js 22+、Rust 工具链，以及 `dbx-plugin` CLI（`npm install -g @dbx-app/plugin-cli`）。

```bash
# 安装前端依赖
npm --prefix web install

# 构建前端（输出到根目录 ui/；也可以 npm --prefix web run build 或 node web/scripts/build.mjs --watch）
node web/scripts/build.mjs

# 启动本地开发宿主（自动构建 Rust sidecar；加载现有 ui/）
dbx-plugin dev --path . --port 5190

# 构建未签名安装包（当前平台，同样先确保 ui/ 已构建）
dbx-plugin package .
```

> **Windows 注意**：`dbx-plugin dev` 会把工作目录规范成 `\\?\D:\...` 形式，CMD / npm 在该目录下会报
> `UNC paths are not supported` / `lstat 'D:'`。因此本项目**没有**在 `dbx-plugin.toml` 里启用 `[dev].ui_build`
> 自动构建，请先手动构建前端（上面的 `node web/scripts/build.mjs`），再启动 dev 宿主或打包。
> 开发时可用另一个终端跑 `node web/scripts/build.mjs --watch` 实时构建。

`dbx-plugin dev` 只模拟 Host API 1.0：能验证项目树、图表文件、ECharts 渲染、配置实时更新、测试图表与自动保存；
它**不提供** `connectionsApi` / `dataApi` / `schemaMetadataApi`，因此数据源查询、表转图表预填、结果视图和 AI 工具
需要在真实 DBX（Host API 1.4+）中验证。界面会在能力缺失时给出降级提示。

`manifest.json` 声明 `engines.host_api: "1"` 以兼容 dev 宿主和较旧 DBX；数据源查询按运行期能力探测
（`capabilities.dataApi`，Host API 1.4+；`connectionsApi`、`schemaMetadataApi` 同理）。

**界面**：工作台 / 新建图表 / 结果视图的样式与结构以 `docs/prototype/index.html` 为准（该目录仅本地保留，不提交）。
图标使用 Font Awesome Free 6.5.1 子集（`web/src/styles/fa.css`，只保留 woff2 并由 Vite 以 `assetsInlineLimit`
内联为 data: URL）——DBX 沙箱的 CSP 为 `font-src data: blob:`，外部字体文件会被拦截。新增图标时把对应 class 与码点补进 `fa.css`。

## 数据与权限

- 数据查询走 DBX Host API：`host.connections:read` 列连接、`host.schema:read` 读表结构、`host.data:read` 执行单条只读查询；首次使用某连接由 DBX 弹窗授权
- 插件后端不接触数据库凭据；所有项目/图表文件保存在 sidecar 数据目录 `DBX_PLUGIN_DATA_DIR/projects/`
- 不申请网络权限；ECharts 本地打包
- **单次查询行数**：DBX 宿主对 `host.data:read` 单次最多返回 5000 行（默认 500，另受 8 MiB 响应体积与最长 60 秒超时限制）。本插件默认请求 5000 行，可在添加数据源弹窗或数据源卡片底部调整为 500 / 1000 / 2000 / 5000；达到上限时宿主返回 `truncated: true`，界面会显示「已截断」。需要超过 5000 行才能画图时，请用 SQL 聚合 / 分桶 / 抽样（例如 `GROUP BY`）把结果行数降下来，或按区间拆成多个 SQL 数据集并列展示。
- **数据库 / Schema / 表 / 字段下拉联动**：添加数据源弹窗与数据源卡片的「数据库 → Schema → 表名 → X/Y 字段」全部是自动下拉（切换连接 / 数据库 / Schema / 表时自动刷新）。清单来自只读元数据查询（经 `host.data:read`）：MySQL 类用 `information_schema.SCHEMATA / TABLES`、PostgreSQL 类用 `pg_database` + `information_schema.schemata / tables`、SQL Server 用 `sys.databases / sys.schemas` + `INFORMATION_SCHEMA.TABLES`、SQLite 用 `sqlite_master`、Oracle 用 `all_users / user_tables`、达梦用 `all_tables` 的 OWNER、ClickHouse 用 `system.databases / system.tables`、TDengine 用 `information_schema.ins_databases / ins_tables / ins_columns`，其余回退 `information_schema`；字段清单优先用 `host.schema:read` 的 `getTableMetadata`，失败回退零行 `SELECT ... WHERE 1=0`（TDengine 回退 `ins_columns`）。MySQL / ClickHouse 的 Schema 与数据库同义、SQLite 无此层，对应下拉只显示「（默认）」；每次对某连接首次读取元数据都走 DBX 的只读授权弹窗。
- **TDengine（涛思数据）**：DBX 自带 `tdengine` 连接类型（`agents/drivers/tdengine`），其只读闸门 `supports_sql_query` 未排除 TDengine。插件对 `dbType` 含 `tdengine` / `taos` 的连接做了适配：库/表下拉与字段探测走 `information_schema.ins_databases / ins_tables / ins_columns`，标识符用反引号 `` `db`.`table` ``，Schema 不适用，X/Y 默认映射按 `col_type` 判断（TIMESTAMP 作为 X、数值列作为 Y）。**尚未在真实 TDengine 实例上实机验证**；时序数据建议在 SQL 中用 `INTERVAL(...)` 聚合（附带规避单次 5000 行上限）。

## 大数据量取数（已实现）

当一次查询结果超过「每页行数」（默认 2000）时，数据源会自动切换为**分页取全量**流程（全部经 `host.data:read` 只读查询，不绕过 DBX 只读闸门）：

1. **计数**：先执行 `SELECT COUNT(*) AS total FROM (<SQL>)`（表模式为 `COUNT(*) FROM 表`）；计数失败时提示“暂时无法统计总行数”，仍可分页尝试。用户 SQL 里已经写了 `LIMIT` 时不走分页，直接按单次查询（≤5000 行）取回。
2. **分页取数弹窗**：显示总行数；总行数超过「大表聚合提示阈值」（默认 50000）时先提示「建议优先用 SQL 聚合 / 分桶」；可设置每页行数（默认取设置里的 2000）与分页方式：
   - **OFFSET 分页**（默认，无需排序键）：按方言生成 `LIMIT n OFFSET m`（SQL Server `OFFSET…FETCH`，TDengine `LIMIT m, n`，Oracle `OFFSET…FETCH`）；已知总数时按设置里的「同连接并发」成批并行拉取（默认 2）。
   - **Keyset 游标**（大表推荐）：需要用户填写**唯一且可排序的排序键**（主键 / 时间+主键），生成 `WHERE 键 > 上一页末值 ORDER BY 键 LIMIT n`；顺序拉取，深页成本恒定。
3. **渐进式绘制**：第 1 页（默认 ≤2000 点）立刻出预览，之后按页取数并在约每 500ms 合并更新一次图表；底部进度条显示「已取 X / 约 Y 行 · 第 N 页」，可随时「取消取数」（已取部分保留）。`取消` 或达到「单次任务最大行数」（默认 100 万）时停止并提示。
4. **sidecar 数据集缓存**：分页取回的 X/Y 数据（按列映射后的两列）写入 `DBX_PLUGIN_DATA_DIR/datasets/<id>/`，每页一个 JSON 分块（`pages/000000.json`）+ `meta.json`（总行数、已取行数、页数、策略、字段映射、游标、done 等）；图表文件只保存数据源配置 + 当前展示层的快照（很小），刷新时复用已保存的分页策略与页大小；旧缓存自动删除；总缓存超过「缓存上限」（默认 200 MB）时按 LRU 淘汰最久未访问的数据集。
5. **降采样与原始切换**：默认降采样展示，Rust sidecar 计算——折线/面积用**min-max 包络**（每桶保留最小、最大与首点，尖峰不丢），散点用均匀步长抽样；每系列点数默认 3000、总点数预算 20000（两者取较小值，均可调）。数据源卡片出现「显示：降采样 / 原始」开关：
   - 原始模式把全部已取原始点交给 ECharts（数据量超过「原始模式上限」，默认 50000 点时先弹窗确认“可能卡顿”，可确认仍渲染全部原始点）；
   - 大数据渲染优化：点数 >2000 关闭动画、折线隐藏 symbol 并加宽/变细线宽、禁用逐点 hover；点数 >20000 关闭 tooltip；散点 >2000 点启用 ECharts `large` 大批量路径与渐进渲染。
6. **设置面板**（顶栏「设置」，持久化到 sidecar `settings.json`，保存后立即生效）：每页行数（500–5000）、同连接并发（1–4）、每系列点数（500–10000）、总点数预算（2000–100000）、原始模式上限（0=不限）、大表聚合提示阈值、单次任务最大行数、缓存上限 MB、默认渲染模式（降采样/原始）、渐进式绘制开关。超出范围的数值由 sidecar 自动夹紧。

当前版本尚未实现（后续）：缩放区间下钻（dataZoom 区间 → sidecar `slice` 原始切片，sidecar 接口已就绪）、散点超大数据的 2D 密度热力自动切换、WebGL 性能模式、CSV 导出。Keyset 的排序键当前由用户手填（不会自动猜主键）；OFFSET 深页在超大表上仍可能较慢，建议大表用 Keyset 或先 SQL 聚合。

## 表转图表与 AI 助手

**表转图表（context-menu 入口）**
- 在 DBX 连接树的表节点上右键「用图表打开」，工作台以 `TableContext`（connectionId / database / schema / table）打开：自动选择（或创建）项目「我的图表」，新建图表「<表名> · 图表」，并预填一个**表模式**数据源（连接、表、由 `getTableMetadata` 得到并猜好的 X/Y 字段），点数据源卡片里的「刷新」即按只读 SELECT 取数绘图。
- 已在 mock Host Bridge 下验证：上下文进入 → 预填数据源 → 表/字段下拉就绪 → 刷新 → 渲染；真实 DBX 中的右键菜单动作与真实上下文仍需在桌面端最终确认。

**内置 AI 聊天（使用 DBX 全局 AI 面板，插件不内嵌聊天 UI）**
- 插件通过 Host API 接入宿主自带的 AI 面板：`ai.setRecommendations` 注册推荐问题、标题栏「AI 助手」按钮调用 `ai.openConversation({ mode: "agent", context: { connectionId: 图表工作区, projectId, chartId } })`。
- 启用步骤：① 在插件中心为本插件添加一个「图表工作区」连接并打开（纯本地锚点，无凭据、不联网）；② 在「插件中心 → 已安装 → 内置 AI 工具」开启 DBX Charts；③ 在 AI 会话中附加「图表工作区」连接（或直接点工作台的「AI 助手」按钮，会自动带上该连接）；④ Agent 先调只读的 `chart_get_guide / chart_list_projects / chart_read`，再用 `chart_upsert` 写入图表文件（写操作由宿主弹确认）。
- 工具只读写图表项目文件，不执行 SQL：取数由 DBX 自带的数据库工具完成，AI 把 `{columns, rows}` 传给 `chart_upsert`。
- 外部 MCP（Claude Code / Cursor 等）：manifest 声明 `external_tools: true` 与各工具 `access`，在「设置 → MCP → 能力」授权后以 `dbx_charts__chart_upsert` 等名称调用。
- 已在 mock Host Bridge 下验证：`setRecommendations` 调用、有/无「图表工作区」连接时 `openConversation` 的 `agent`/`ask` 模式与上下文、manifest 的 mcp/tools/context-menu 声明；sidecar 的 `mcp/tools` / `mcp/call` 已通过 JSON-RPC 冒烟测试。真实 DBX 中仍需确认插件连接类型名是否为「图表工作区」以及 AI 工具授权流程。

## 只读保证（不会修改数据库）

本插件**只申请只读能力**，不存在任何写入数据库的路径：

1. **权限面**：Manifest 只声明 `host.data:read`（只读数据查询）、`host.schema:read`（表结构）、`host.connections:read`（脱敏连接列表）、`host.events`、`host.ai`、`host.workbench`；没有写 SQL、DDL、DDL 执行或 `connections:edit` 之类的权限（Host API 本身也不提供写接口）。
2. **查询闸门在 DBX 宿主**：所有取数都走 `window.dbxPlugin.queryData`（`host.data:read`）。宿主只接受**单条**被 DBX SQL 风险分类器判定为只读的语句；`INSERT / UPDATE / DELETE / DDL / SELECT … FOR UPDATE / 多语句 / USE` 都会被宿主拒绝，且只允许已打开连接、首次按连接由用户弹窗授权、可随时撤销。插件无法绕过这道闸门——它没有数据库驱动，也拿不到连接串或密码。
3. **表模式**：`buildTableSql` 只生成 `SELECT * FROM <带引号的安全标识符>`；标识符内的引号会转义，不能借此拼接第二条语句。
4. **SQL 模式**：文本框允许用户输入 SQL，但只原样交给 `queryData`；发送前还会做一次本地首关键字检查（仅 `SELECT / WITH / SHOW / DESCRIBE / EXPLAIN / PRAGMA / VALUES` 放行），最终仍以宿主分类器为准。
5. **Sidecar 不碰数据库**：Rust 后端依赖只有 `dbx-plugin-sdk / serde / serde_json`，没有任何数据库客户端；它只读写 `DBX_PLUGIN_DATA_DIR` 下的项目 JSON 文件，不接收数据库凭据。
6. **MCP 工具不执行 SQL**：`chart_upsert` 等只读写图表项目文件，数据由 AI 自行取数后以 `{columns, rows}` 传入；工具不下发任何 SQL。
7. **「图表工作区」连接**是纯本地锚点：`connection/test|connect|disconnect` 直接返回成功，不拨号。

进一步的运维级保险：给数据库连接配置**只读数据库账号**，或在 DBX 中连接只读副本。即使宿主分类器将来放开某类语句，数据库账号本身也没有写权限。

## 存储格式

```text
$DBX_PLUGIN_DATA_DIR/projects/
├── index.json                       # 项目列表
└── <projectId>/
    ├── project.json                 # 项目元数据 + 目录 + 图表索引
    └── charts/<chartId>.json        # 单个图表文件（配置 + 数据集快照）
```

目录层数按项目根下的层数计（项目根不算），最多 3 层；后端在创建/移动/复制时强制校验。
