# DBX Charts Workbench

[English](README.md) | 简体中文

基于 ECharts 的 DBX 可视化工作台插件（包 ID：`io.github.immask-rgb.dbx-charts-workbench`）：在 DBX 里管理图表项目、复用已保存的数据库连接做**只读**取数、实时配置并渲染图表，同时把图表工具开放给内置 AI 与外部 MCP 客户端。

## 示例

表转图表 → 自动取数 → 打开大图查看（演示数据为 mock 数据库，真实插件 UI）：

![表转图表 → 生成图表 → 大图查看](screenshots/demo.gif)

| 工作台总览 | 图表类型（一） |
| --- | --- |
| ![工作台](screenshots/workbench.png) | ![图表类型一](screenshots/chart-types-1.png) |
| **图表类型（三）：热力图 / K 线 / 帕累托 / 瀑布** | **误差棒（± 误差列）** |
| ![图表类型三](screenshots/chart-types-3.png) | ![误差棒](screenshots/error-bars.png) |
| **图表类型（二）** | **散点拟合与离群点（大图查看）** |
| ![图表类型二](screenshots/chart-types-2.png) | ![散点拟合](screenshots/scatter-fit.png) |
| **10 万点散点（原始模式）** | **表转图表** |
| ![10 万点散点](screenshots/scatter-100k.png) | ![表转图表](screenshots/table-to-chart.png) |
| **编辑数据源** | **分页取数（OFFSET / Keyset）** |
| ![编辑数据源](screenshots/dataset-edit.png) | ![分页取数](screenshots/pagination.png) |
| **结果视图** | **导出 / 复制图片** |
| ![结果视图](screenshots/result-view.png) | ![导出菜单](screenshots/export-menu.png) |

## 功能

- **图表工作台**：项目树（项目 → 目录最多 3 层 → 图表文件，右键新建 / 复制 / 剪切 / 粘贴 / 重命名 / 删除）、多图表画布、右侧配置面板（基础 / 坐标轴 / 图型专属配置 / 多数据源 / 测试图表）
- **图型与配置**：折线 / 面积（平滑曲线、阶梯线、线宽、点大小、数据点）、柱状 / 条形（堆叠、百分比堆叠、柱宽、圆角）、组合图（每个数据源独立选择柱 / 折线 / 面积 / 散点与左 / 右 Y 轴）、气泡图（第三列大小字段）、箱线图（1.5×IQR 或 min/max 须线、离群点、均值点）、直方图（自动 / 手动分箱、频数 / 频率、均值 / 中位数参考线）、雷达图（形状、最大值、填充）、热力图（色带 / 值域 / 单元格数值标签）、K 线图（开盘 / 最高 / 最低 / 收盘四列映射、红涨绿跌或绿涨红跌、MA5/10/20 均线；单次最多 5000 行）、帕累托图（降序柱 + 累计占比折线）、瀑布图（增减量 + 总计柱）；误差棒（± 误差列）可叠加在折线 / 面积 / 柱状 / 散点 / 组合图；通用配置：图例位置（顶 / 底）、数据标签、缩放工具条（dataZoom）
- **打开图表（大图查看）**：图表卡片右上角「打开」按钮、双击卡片或 ⋮ 菜单「打开大图查看」进入大图页（类似结果视图）：大画布、数据表格（前 500 行预览）、复制图片 / 导出图片 / 导出 CSV 与右键菜单；「返回工作台」或 Esc 关闭
- **散点拟合与离群点**：散点图配置里可开启拟合 —— 线性 / 二次多项式（最小二乘）或**自定义公式**（如 `a*exp(-b*x)+c`，设置参数初值；安全表达式解析 + Levenberg–Marquardt，显示拟合参数与 R²；点数超过 2000 时抽样 2000 点求参数、全量点算残差）；按残差的稳健标准差（MAD × 1.4826，阈值可调，步长 0.1，默认 3σ）标记离群点（红色菱形），可单独关闭标记
- **数据源**：复用 DBX 已保存的连接，表模式或只读 SQL；数据库 / Schema / 表 / 字段自动下拉；每个数据源可「编辑」查看和修改完整配置（改连接、表或字段映射后保存会清空缓存并重新取数）
- **新建图表 / 结果视图**：一次创建多个图表类型；查询结果工具栏「图表」自动推荐图表并可保存到项目
- **表转图表**：工作台顶栏「表转图表」按钮，或 DBX 连接树表节点右键「用图表打开」（原生菜单；安装或更新插件后需重启 DBX）
- **AI / MCP**：`chart_get_guide`、`chart_list_projects`、`chart_read`、`chart_create_project`、`chart_upsert`；「图表工作区」本地锚点连接用于把工具附加到 AI 会话
- **外部入口**：DBX 工具栏 / 命令面板的「打开图表工作台」命令
- **导出与复制**：工作台图表卡片、测试图表、结果视图支持导出 PNG（桌面端走 DBX 原生保存对话框），也可复制完整图表图片、导出当前展示数据为 CSV；树右键复制 / 粘贴图表会带上完整数据快照与独立数据集缓存
- **大数据量**：先 `COUNT(*)` 再分页取全量（OFFSET / Keyset）、sidecar 分块缓存（LRU）、渐进式绘制、降采样与原始点切换
- **设置**：每页行数、同连接并发、每系列 / 总点数预算、原始模式上限、大表提示阈值、最大行数、缓存上限、渐进式绘制

## 图表类型

折线、面积、柱状、条形、组合图、散点图（含拟合 / 离群点 / 自定义公式）、气泡图、饼 / 环图、箱线图、直方图、雷达图、热力图、K 线图、帕累托图、瀑布图；折线 / 面积 / 柱状 / 散点 / 组合图可叠加误差棒（± 误差列）。

## 支持的数据库

任何 DBX 支持且允许只读 SQL 的连接：MySQL 系（MySQL / MariaDB / TiDB / OceanBase / Doris / StarRocks / GoldenDB）、PostgreSQL 系（PostgreSQL / Kingbase / openGauss）、SQL Server、SQLite、Oracle、达梦、ClickHouse、TDengine。元数据下拉、标识符引号与分页语法按方言适配；字段优先取宿主 `getTableMetadata`，失败回退只读查询。

> TDengine 适配基于源码与文档实现，尚未在真实实例上实机验证；桌面 DBX 的原生右键菜单与 AI 工具授权流程也需实机确认。

## 安装与使用

要求 DBX **≥ 0.5.68**；取数需要 Host API **1.4+**（插件按运行期能力探测，缺失时给出降级提示）。

1. 在 DBX 插件中心导入 Release 中的 `.dbxp` 包（或 `dbx-plugin package .` 后导入）
2. 在 DBX 打开一个已保存的数据库连接，打开「图表工作台」
3. 右键项目树新建项目 / 目录 / 图表文件，或点顶栏「表转图表」；在右侧「数据源」添加数据源并刷新
4. 结果超过每页行数时会弹出分页取数设置；超过 5 万行建议先做 SQL 聚合 / 分桶

**各平台打包**：Windows 与 Linux / macOS 的 `.dbxp` 互不通用，需按平台下载（Windows 仅提供 x64，不提供 Windows ARM；Linux 与 macOS 提供 x64 / arm64）。仓库的 GitHub Actions「Build plugin packages」为**手动触发**（Actions → Build plugin packages → Run workflow），一次运行按 5 个平台分别打包，产物在该次运行的 Artifacts 中；发布 Release 时由「Release DBX plugin」工作流把各平台包附加到 Release 附件。

**AI / MCP 启用**：插件中心添加并打开「图表工作区」连接（纯本地锚点，无凭据）→ 开启插件的内置 AI 工具 → 会话附加该连接（或点工作台「AI 助手」）。外部 MCP 在「设置 → MCP → 能力」中授权。

## 只读保证

- 只申请 `host.workbench`、`host.connections:read`、`host.data:read`、`host.schema:read`、`host.events`、`host.ai`；没有写库权限，也不申请网络权限
- 所有查询走 `host.data:read`：宿主只接受单条被判定为只读的语句，写操作、DDL、锁读、多语句、`USE` 均被拒绝；首次使用连接时由 DBX 弹窗授权
- Rust sidecar 没有数据库驱动、不接触凭据，只读写 `DBX_PLUGIN_DATA_DIR` 下的 JSON；MCP 工具只读写图表项目文件，不执行 SQL

## 大数据量说明

计数 → 分页（OFFSET 默认；Keyset 需用户确认唯一排序键）→ sidecar 按页缓存（超过缓存上限默认 200 MB 按 LRU 淘汰）→ 降采样（折线 min-max 包络、散点步长抽样；默认每系列 3000 点、总 2 万点）或切换为原始点（超过原始上限默认 5 万点先弹窗确认）。相关参数可在顶栏「设置」调整。

尚未实现：缩放区间原始下钻、散点 2D 密度热力自动切换、WebGL 性能模式。

## 开发

需要 Node.js 22+、Rust 工具链和 `dbx-plugin` CLI（`npm install -g @dbx-app/plugin-cli`）。

```bash
npm --prefix web install
node web/scripts/build.mjs      # 构建前端到 ui/（--watch 可监听）
dbx-plugin dev --path . --port 5190
dbx-plugin package .            # 先确保 ui/ 已构建
```

Windows 下 `[dev].ui_build` 已关闭（verbatim 路径会导致 cmd/npm 失败），请先手动构建前端。`dbx-plugin dev` 只模拟 Host API 1.0，不提供数据查询能力；取数、表转图表、结果视图与 AI 工具需在真实 DBX（Host API 1.4+）验证。

## 目录结构

```text
manifest.json / dbx-plugin.toml / .dbx-store.json / assets/
web/      Svelte 5 + Vite + TypeScript + ECharts 前端
backend/  Rust sidecar：项目存储、数据集缓存、设置、MCP 工具
.github/  发布工作流
```

## 许可证

[Apache-2.0](LICENSE)
