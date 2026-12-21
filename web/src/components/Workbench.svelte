<script lang="ts">
  import { onMount } from "svelte";
  import ChartBlock from "./ChartBlock.svelte";
  import ChartViewer from "./ChartViewer.svelte";
  import ConfigPanel from "./ConfigPanel.svelte";
  import TestChartModal from "./TestChartModal.svelte";
  import NewChartView from "./NewChartView.svelte";
  import {
    WORKSPACE_DB_TYPE,
    buildPagedSql,
    buildTableSql,
    connKeyOf,
    countSql,
    datasetFromQuery,
    defaultChartDoc,
    emptyDataset,
    guessFields,
    guessKlineFields,
    isLikelyReadOnlySql,
    isNumericType,
    kindIcon,
    listColumnsSql,
    listDatabasesSql,
    listSchemasSql,
    listTablesSql,
    parseCount,
    toNumber,
    zeroRowSql,
  } from "../lib/chart";
  import { errorText, getTableMetadata, hasDataApi, listConnections, queryData, type DbxEnv } from "../lib/dbx";
  import { DEFAULT_SETTINGS, type ChartDoc, type ChartKind, type ConnectionInfo, type Dataset, type Project, type ProjectMeta, type Settings } from "../lib/types";

  let { env }: { env: DbxEnv } = $props();

  interface TreeRow {
    kind: "project" | "folder" | "chart";
    id: string;
    name: string;
    depth: number;
    hasChildren: boolean;
    currentProject: boolean;
  }
  interface PromptDlg {
    title: string;
    label: string;
    value: string;
    onOk: (value: string) => Promise<void> | void;
  }
  interface ConfirmDlg {
    title: string;
    text: string;
    danger?: boolean;
    okLabel?: string;
    onOk: () => Promise<void> | void;
  }
  interface FetchDialogState {
    dsId: string;
    total: number | null;
    pageSize: number;
    strategy: "offset" | "keyset";
    sortKey: string;
    countError?: string;
  }
  interface ActiveJob {
    dsId: string;
    dsName: string;
    total: number | null;
    fetched: number;
    pages: number;
    pageSize: number;
    startedAt: number;
  }
  interface MenuState {
    x: number;
    y: number;
    kind: "project" | "folder" | "chart";
    id: string;
    name: string;
  }

  function call<T = any>(method: string, params: any = {}, timeoutMs = 20000): Promise<T> {
    return env.api.invoke(method, params, { timeoutMs }) as Promise<T>;
  }

  // ---------------------------------------------------------------- state
  let loading = $state(true);
  let loadError = $state("");
  let projects = $state<ProjectMeta[]>([]);
  let projectId = $state<string | null>(null);
  let project = $state<Project | null>(null);
  let docs = $state<Record<string, ChartDoc>>({});
  let selectedChartId = $state<string | null>(null);
  let view = $state<"workbench" | "newchart">("workbench");
  let pendingParentId = $state<string | null>(null);
  let collapsed = $state<Record<string, boolean>>({});
  let treeSel = $state<{ kind: "project" | "folder" | "chart"; id: string } | null>(null);
  let menu = $state<MenuState | null>(null);
  let clipboard = $state<{ projectId: string; kind: "folder" | "chart"; id: string; name: string; mode: "copy" | "cut" } | null>(null);
  let connections = $state<ConnectionInfo[] | null>(null);
  let connectionsLoaded = $state(false);
  let refreshingId = $state<string | null>(null);
  let busyChartId = $state<string | null>(null);
  let creatingCharts = $state(false);

  let saveState = $state<"saved" | "saving" | "error">("saved");
  let lastSaved = $state("");
  let saveError = $state("");
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingSaves = new Map<string, { chartId: string; projectId: string }>();

  let promptDlg = $state<PromptDlg | null>(null);
  let confirmDlg = $state<ConfirmDlg | null>(null);
  let testOpen = $state(false);
  // large chart viewer (opened from a chart card's open button / double click)
  let openedChartId = $state<string | null>(null);
  let openedChart = $derived(openedChartId ? docs[openedChartId] ?? null : null);

  // plugin settings + large-dataset fetch state
  let settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  let settingsOpen = $state(false);
  let settingsDraft = $state<Settings>({ ...DEFAULT_SETTINGS });
  let settingsSaving = $state(false);
  let fetchDialog = $state<FetchDialogState | null>(null);
  let activeJob = $state<ActiveJob | null>(null);
  let cancelToken: { cancelled: boolean } | null = null;

  // add-data-source dialog
  let dsModal = $state(false);
  // "dataset": append to the selected chart; "chart": 表转图表 — create a new chart with a prefilled table dataset
  let dsIntent = $state<"dataset" | "chart" | "edit">("dataset");
  let editingDsId = $state<string | null>(null);
  let dsConnId = $state("");
  let dsName = $state("");
  let dsMode = $state<"table" | "sql">("table");
  let dsTable = $state("");
  let dsDb = $state("");
  let dsSchema = $state("");
  let dsSql = $state("");
  let dsMaxRows = $state(5000);
  let dsAdding = $state(false);
  // table / column dropdown state for the add-data-source dialog
  let dsTables = $state<{ loading: boolean; items: string[]; error?: string }>({ loading: false, items: [] });
  let dsColumns = $state<string[]>([]);
  let dsHints = $state<(boolean | undefined)[]>([]);
  let dsX = $state("");
  let dsY = $state("");
  let dsColsLoading = $state(false);
  let dsColsError = $state("");
  let modalTablesSeq = 0;
  let modalColsSeq = 0;

  // cached table lists for dataset cards, keyed by connection + database + schema
  interface TableEntry {
    loading: boolean;
    loaded: boolean;
    error?: string;
    items: string[];
  }
  let tablesCache = $state<Record<string, TableEntry>>({});
  const tablesInflight = new Map<string, Promise<TableEntry>>();

  // toast
  let toastText = $state("");
  let toastKind = $state<"" | "err">("");
  let toastVisible = $state(false);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function toast(message: string, kind: "" | "err" = "") {
    toastText = message;
    toastKind = kind;
    toastVisible = true;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastVisible = false), 3200);
  }

  let selectedChart = $derived(selectedChartId ? docs[selectedChartId] ?? null : null);
  let dataApiOk = $derived(hasDataApi(env));
  let treeRows = $derived.by(buildTreeRows);
  let newChartPath = $derived.by(() => {
    if (!project) return "";
    if (!pendingParentId) return project.name;
    const parts: string[] = [];
    let cur: string | null = pendingParentId;
    let guard = 0;
    while (cur && guard++ < 64) {
      const f = project.folders.find((x) => x.id === cur);
      if (!f) break;
      parts.unshift(f.name);
      cur = f.parentId ?? null;
    }
    return [project.name, ...parts].join(" / ");
  });
  let newChartDepth = $derived(pendingParentId ? folderDepth(pendingParentId) : 0);

  // While the add-data-source dialog is open, poll DBX connection state (open/close) so the
  // "已打开 / 未打开" options update by themselves without restarting the plugin.
  $effect(() => {
    if (!dsModal) return;
    void refreshConnections();
    const timer = setInterval(() => void refreshConnections(), 3000);
    return () => clearInterval(timer);
  });

  // Load table lists for table-mode datasets of the selected chart (so the table dropdown
  // in the data-source card can follow the selected connection / database / schema).
  $effect(() => {
    const c = selectedChart;
    if (!c) return;
    for (const ds of c.datasets) {
      if (ds.mode !== "table" || !ds.connectionId) continue;
      const conn = connById(ds.connectionId);
      if (!conn || !conn.connected) continue;
      void ensureDatabases(conn.id);
      void ensureSchemas(conn.id, ds.database || conn.database || null);
      void ensureTables(conn.id, ds.database || conn.database || null, ds.schema || conn.schema || null);
    }
  });

  // ---------------------------------------------------------------- project loading
  async function loadProjects() {
    const res = await call<{ projects: ProjectMeta[] }>("charts/list_projects");
    projects = res.projects || [];
  }

  async function reloadProject(loadAllDocs = true) {
    const pid = projectId;
    if (!pid) return;
    const p = await call<Project>("charts/get_project", { projectId: pid });
    if (pid !== projectId) return;
    project = p;
    const ids = new Set(p.charts.map((c) => c.id));
    for (const k of Object.keys(docs)) if (!ids.has(k)) delete docs[k];
    if (loadAllDocs) {
      await Promise.all(
        p.charts
          .filter((c) => !docs[c.id])
          .map(async (c) => {
            try {
              const doc = await call<ChartDoc>("charts/read_chart", { projectId: pid, chartId: c.id });
              if (pid === projectId) docs[c.id] = doc;
            } catch (e) {
              /* a broken chart file should not break the whole tree */
            }
          }),
      );
    }
    const meta = projects.find((x) => x.id === pid);
    if (meta) {
      meta.name = p.name;
      meta.updatedAt = p.updatedAt;
    }
    if (selectedChartId && !ids.has(selectedChartId)) selectedChartId = p.charts[0]?.id ?? null;
    if (!selectedChartId && p.charts.length) selectedChartId = p.charts[0].id;
  }

  async function selectProject(id: string) {
    if (projectId && projectId !== id) await flushPending();
    projectId = id;
    selectedChartId = null;
    docs = {};
    project = null;
    treeSel = { kind: "project", id };
    saveState = "saved";
    lastSaved = "";
    saveError = "";
    collapsed["p:" + id] = false;
    await reloadProject();
  }

  async function ensureDoc(id: string) {
    if (docs[id] || !projectId) return;
    try {
      docs[id] = await call<ChartDoc>("charts/read_chart", { projectId, chartId: id });
    } catch (e) {
      toast("读取图表失败：" + errorText(e), "err");
    }
  }

  async function selectChart(id: string) {
    selectedChartId = id;
    treeSel = { kind: "chart", id };
    view = "workbench";
    await ensureDoc(id);
  }

  // ---------------------------------------------------------------- autosave
  function onChartChanged() {
    if (selectedChart) scheduleSave(selectedChart.id);
  }
  function scheduleSave(chartId: string) {
    if (!projectId) return;
    pendingSaves.set(chartId, { chartId, projectId });
    saveState = "saving";
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flushPending(), 650);
  }
  async function flushPending() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const entries = [...pendingSaves.values()];
    pendingSaves.clear();
    for (const entry of entries) {
      const doc = docs[entry.chartId];
      if (!doc || !doc.id) continue;
      try {
        const saved = await call<ChartDoc>("charts/save_chart", { projectId: entry.projectId, chart: $state.snapshot(doc) });
        const cur = docs[entry.chartId];
        if (cur) {
          cur.revision = saved.revision;
          cur.updatedAt = saved.updatedAt;
        }
        saveState = "saved";
        lastSaved = nowHM();
        saveError = "";
        const pm = projects.find((p) => p.id === entry.projectId);
        if (pm && saved.updatedAt) pm.updatedAt = saved.updatedAt;
      } catch (e) {
        saveState = "error";
        saveError = errorText(e);
        toast("保存失败：" + saveError, "err");
      }
    }
    if (pendingSaves.size) {
      const first = [...pendingSaves.values()][0];
      scheduleSave(first.chartId);
    }
  }

  // ---------------------------------------------------------------- tree helpers
  function nowHM(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  function folderById(id: string) {
    return project?.folders.find((f) => f.id === id) ?? null;
  }
  function folderDepth(id: string): number {
    let depth = 0;
    let cur = folderById(id);
    let guard = 0;
    while (cur && guard++ < 64) {
      depth += 1;
      cur = cur.parentId ? folderById(cur.parentId) : null;
    }
    return depth;
  }
  function folderHeight(id: string): number {
    const kids = project?.folders.filter((f) => f.parentId === id) ?? [];
    if (!kids.length) return 1;
    return 1 + Math.max(...kids.map((k) => folderHeight(k.id)));
  }
  function childExists(id: string): boolean {
    return Boolean(project?.folders.some((f) => f.parentId === id) || project?.charts.some((c) => c.parentId === id));
  }
  function pathOf(kind: "folder" | "chart", id: string): string {
    if (!project) return "";
    const parts: string[] = [];
    if (kind === "chart") {
      const c = project.charts.find((x) => x.id === id);
      if (!c) return "";
      let cur: string | null = c.parentId ?? null;
      let guard = 0;
      while (cur && guard++ < 64) {
        const f = folderById(cur);
        if (!f) break;
        parts.unshift(f.name);
        cur = f.parentId ?? null;
      }
      return [project.name, ...parts].join(" / ");
    }
    let cur: string | null = id;
    let guard = 0;
    while (cur && guard++ < 64) {
      const f = folderById(cur);
      if (!f) break;
      parts.unshift(f.name);
      cur = f.parentId ?? null;
    }
    return [project.name, ...parts].join(" / ");
  }
  function chartParentId(id: string): string | null {
    return project?.charts.find((c) => c.id === id)?.parentId ?? null;
  }
  function parentOfFolder(id: string): string | null {
    return folderById(id)?.parentId ?? null;
  }
  function parentForMenu(m: MenuState): string | null {
    if (m.kind === "project") return null;
    if (m.kind === "folder") return m.id;
    return chartParentId(m.id);
  }
  function canPasteInto(targetParentId: string | null): boolean {
    const cb = clipboard;
    if (!cb || cb.projectId !== projectId || !project) return false;
    if (cb.kind === "chart") return true;
    if (cb.kind !== "folder") return false;
    if (targetParentId === cb.id) return false;
    let cur: string | null = targetParentId;
    let guard = 0;
    while (cur && guard++ < 64) {
      if (cur === cb.id) return false;
      cur = parentOfFolder(cur);
    }
    return (targetParentId ? folderDepth(targetParentId) : 0) + folderHeight(cb.id) <= 3;
  }

  function buildTreeRows(): TreeRow[] {
    const rows: TreeRow[] = [];
    for (const meta of projects) {
      const current = meta.id === projectId;
      rows.push({ kind: "project", id: meta.id, name: meta.name, depth: 0, hasChildren: true, currentProject: current });
      if (collapsed["p:" + meta.id]) continue;
      if (!current || !project) continue;
      const walk = (parentId: string | null, depth: number) => {
        const folders = project.folders.filter((f) => (f.parentId ?? null) === parentId);
        const charts = project.charts.filter((c) => (c.parentId ?? null) === parentId);
        for (const f of folders) {
          rows.push({ kind: "folder", id: f.id, name: f.name, depth, hasChildren: childExists(f.id), currentProject: true });
          if (!collapsed["f:" + f.id]) walk(f.id, depth + 1);
        }
        for (const c of charts) rows.push({ kind: "chart", id: c.id, name: c.name, depth, hasChildren: false, currentProject: true });
      };
      walk(null, 1);
    }
    return rows;
  }

  async function onTreeRowClick(row: TreeRow) {
    treeSel = { kind: row.kind, id: row.id };
    if (row.kind === "chart") {
      await selectChart(row.id);
    } else if (row.kind === "project" && row.id !== projectId) {
      await selectProject(row.id);
    }
  }
  function toggleCollapsed(e: MouseEvent, row: TreeRow) {
    e.stopPropagation();
    if (!row.hasChildren) return;
    const key = row.kind === "project" ? "p:" + row.id : row.kind === "folder" ? "f:" + row.id : "";
    if (!key) return;
    collapsed[key] = !collapsed[key];
    if (row.kind === "project" && row.id !== projectId) void selectProject(row.id);
  }
  function isCollapsed(row: TreeRow): boolean {
    if (row.kind === "chart") return false;
    return Boolean(collapsed[(row.kind === "project" ? "p:" : "f:") + row.id]);
  }

  // ---------------------------------------------------------------- context menu actions
  async function onRowContextMenu(e: MouseEvent, row: TreeRow) {
    e.preventDefault();
    e.stopPropagation();
    if (row.kind === "project" && row.id !== projectId) {
      try {
        await selectProject(row.id);
      } catch (err) {
        toast(errorText(err), "err");
        return;
      }
    }
    openMenuAt(e.clientX, e.clientY, row.kind, row.id, row.name);
  }
  function onTreeBlankContext(e: MouseEvent) {
    if (!project || !projectId) return;
    e.preventDefault();
    openMenuAt(e.clientX, e.clientY, "project", projectId, project.name);
  }
  function openMenuAt(x: number, y: number, kind: MenuState["kind"], id: string, name: string) {
    menu = { x: Math.max(8, Math.min(x, window.innerWidth - 236)), y: Math.max(8, Math.min(y, window.innerHeight - 340)), kind, id, name };
  }

  function promptFor(title: string, label: string, value: string, onOk: (value: string) => Promise<void> | void) {
    promptDlg = { title, label, value, onOk };
  }
  async function confirmPrompt() {
    const dlg = promptDlg;
    if (!dlg) return;
    const value = dlg.value.trim();
    if (!value) {
      toast("名称不能为空", "err");
      return;
    }
    promptDlg = null;
    try {
      await dlg.onOk(value);
    } catch (e) {
      toast(errorText(e), "err");
    }
  }
  function confirmFor(title: string, text: string, onOk: () => Promise<void> | void, danger = true, okLabel = "删除") {
    confirmDlg = { title, text, onOk, danger, okLabel };
  }
  async function confirmConfirm() {
    const dlg = confirmDlg;
    if (!dlg) return;
    confirmDlg = null;
    try {
      await dlg.onOk();
    } catch (e) {
      toast(errorText(e), "err");
    }
  }

  async function menuAction(action: string) {
    const m = menu;
    if (!m || !projectId) return;
    menu = null;
    try {
      if (action === "new-project") {
        promptFor("新建项目", "项目名称", "新项目", async (name) => {
          const p = await call<Project>("charts/create_project", { name });
          await loadProjects();
          await selectProject(p.id);
          toast(`已新建项目「${name}」`);
        });
      } else if (action === "new-folder") {
        if (m.kind === "chart") return;
        const parentId = m.kind === "project" ? null : m.id;
        if (parentId && folderDepth(parentId) >= 3) {
          toast("当前目录位于第 3 层，已达到嵌套上限（最高 3 层）", "err");
          return;
        }
        promptFor("新建目录", "目录名称", "新建目录", async (name) => {
          await call("charts/create_folder", { projectId, parentId, name });
          collapsed["p:" + projectId] = false;
          if (parentId) collapsed["f:" + parentId] = false;
          await reloadProject();
          toast(`已新建目录「${name}」`);
        });
      } else if (action === "new-chart") {
        if (m.kind === "chart") return;
        pendingParentId = m.kind === "folder" ? m.id : null;
        if (pendingParentId) collapsed["f:" + pendingParentId] = false;
        collapsed["p:" + projectId] = false;
        view = "newchart";
      } else if (action === "rename") {
        promptFor("重命名", "名称", m.name, async (name) => {
          if (m.kind === "project") {
            await call("charts/rename_project", { projectId: m.id, name });
            await loadProjects();
            if (project) project.name = name;
          } else if (m.kind === "folder") {
            await call("charts/rename_folder", { projectId, folderId: m.id, name });
            await reloadProject(false);
          } else {
            await call("charts/rename_chart", { projectId, chartId: m.id, name });
            const doc = docs[m.id];
            if (doc) doc.name = name;
            await reloadProject(false);
          }
          toast(`已重命名为「${name}」`);
        });
      } else if (action === "copy" || action === "cut") {
        // Make sure a just-fetched / just-edited chart is flushed before the copy later reads it from disk.
        await flushPending();
        clipboard = { projectId, kind: m.kind as "folder" | "chart", id: m.id, name: m.name, mode: action === "cut" ? "cut" : "copy" };
        toast(`${action === "cut" ? "已剪切" : "已复制"}「${m.name}」— 右键目标目录选择「粘贴」`);
      } else if (action === "paste") {
        const cb = clipboard;
        if (!cb) return;
        const targetParentId = parentForMenu(m);
        if (!canPasteInto(targetParentId)) {
          toast("无法粘贴：目标位于自身内部，或粘贴后会超过 3 层目录上限", "err");
          return;
        }
        if (cb.mode !== "cut") await flushPending();
        await call(cb.mode === "cut" ? "charts/move_node" : "charts/copy_node", { projectId, kind: cb.kind, id: cb.id, targetParentId });
        if (cb.mode === "cut") clipboard = null;
        await reloadProject();
        if (targetParentId) collapsed["f:" + targetParentId] = false;
        toast(`已粘贴「${cb.name}」到「${m.kind === "project" ? project?.name ?? "项目" : m.name}」`);
      } else if (action === "open") {
        if (m.kind === "chart") await selectChart(m.id);
      } else if (action === "delete") {
        const kindLabel = m.kind === "project" ? "项目" : m.kind === "folder" ? "目录" : "图表文件";
        const extra = m.kind === "folder" ? "其中的子目录和图表文件将一并删除。" : m.kind === "project" ? "项目下的全部目录和图表文件将一并删除。" : "";
        confirmFor(`删除${kindLabel}`, `确定删除${kindLabel}「${m.name}」？${extra}此操作不可撤销。`, async () => {
          if (m.kind === "project") {
            await call("charts/delete_project", { projectId: m.id });
            await loadProjects();
            if (projectId === m.id) {
              projectId = null;
              project = null;
              docs = {};
              selectedChartId = null;
              if (projects.length) await selectProject(projects[0].id);
            }
          } else if (m.kind === "folder") {
            await call("charts/delete_folder", { projectId, folderId: m.id });
            await reloadProject();
          } else {
            await call("charts/delete_chart", { projectId, chartId: m.id });
            delete docs[m.id];
            await reloadProject(false);
            if (selectedChartId === m.id) selectedChartId = project?.charts[0]?.id ?? null;
          }
          toast(`已删除「${m.name}」`);
        });
      }
    } catch (e) {
      toast(errorText(e), "err");
    }
  }

  // ---------------------------------------------------------------- new chart creation
  async function createCharts(types: string[], name: string) {
    if (!projectId || creatingCharts) return;
    creatingCharts = true;
    try {
      if (selectedChart) await flushPending();
      const created: string[] = [];
      for (const kind of types) {
        const chartName = types.length > 1 ? `${name} · ${kindsLabel(kind)}` : name;
        const doc = defaultChartDoc(kind as ChartKind, chartName);
        const res = await call<any>("charts/create_chart", {
          projectId,
          parentId: pendingParentId,
          name: chartName,
          kind,
          chart: $state.snapshot(doc),
        });
        if (res?.id) {
          if (res.chart) docs[res.id] = res.chart;
          created.push(res.id);
        }
      }
      await reloadProject(false);
      if (created.length) {
        selectedChartId = created[0];
        treeSel = { kind: "chart", id: created[0] };
      }
      if (pendingParentId) collapsed["f:" + pendingParentId] = false;
      collapsed["p:" + projectId] = false;
      pendingParentId = null;
      view = "workbench";
      toast(`已创建 ${created.length} 个图表文件，并加入项目树`);
    } catch (e) {
      toast("创建失败：" + errorText(e), "err");
    }
    creatingCharts = false;
  }
  function kindsLabel(kind: string): string {
    const map: Record<string, string> = { line: "折线图", scatter: "散点图", bar: "柱状图", hbar: "条形图", area: "面积图", pie: "饼图" };
    return map[kind] || kind;
  }
  function openNewChartView(parentId: string | null) {
    pendingParentId = parentId;
    view = "newchart";
  }

  // ---------------------------------------------------------------- DBX connection status
  // `connections` is a snapshot from host.connections:read. DBX does not push connection
  // open/close state to plugins, so we re-read it on dialog open, tab focus and while the
  // add-data-source dialog is open instead of requiring a plugin restart.
  async function refreshConnections(): Promise<ConnectionInfo[] | null> {
    try {
      const res = await listConnections(env);
      const prevConnId = dsConnId;
      const prevError = dsTables.error;
      if (res !== null) {
        connections = res;
        connectionsLoaded = true;
        if (dsModal) {
          ensureDsConnSelection();
          const nowConnected = Boolean(connById(dsConnId)?.connected);
          if (dsConnId !== prevConnId || (prevError && prevError.includes("连接未打开") && nowConnected)) {
            void refreshModalCatalog("connection");
          }
        }
      } else {
        connections = null;
      }
    } catch {
      /* keep the previous snapshot on transient errors */
    }
    return connections;
  }
  function ensureDsConnSelection() {
    const list = connections || [];
    if (!list.length) {
      dsConnId = "";
      return;
    }
    const cur = list.find((c) => c.id === dsConnId);
    if (cur && cur.connected) return;
    const firstOpen = list.find((c) => c.connected);
    if (firstOpen) dsConnId = firstOpen.id;
    else if (!cur) dsConnId = list[0]?.id ?? "";
  }

  // ---------------------------------------------------------------- table / column dropdowns
  function connById(id: string | null | undefined): ConnectionInfo | null {
    if (!id) return null;
    return connections?.find((c) => c.id === id) ?? null;
  }
  function tableKey(connId: string, database?: string | null, schema?: string | null): string {
    return `${connId}|${database ?? ""}|${schema ?? ""}`;
  }
  function tablesEntry(connId: string | null | undefined, database?: string | null, schema?: string | null): TableEntry {
    if (!connId) return { loading: false, loaded: false, items: [] };
    return tablesCache[tableKey(connId, database, schema)] ?? { loading: false, loaded: false, items: [] };
  }
  /** Load (and cache) the table list of a connection via a read-only metadata query. */
  async function ensureTables(connId: string, database?: string | null, schema?: string | null, force = false): Promise<TableEntry> {
    const key = tableKey(connId, database, schema);
    const cached = tablesCache[key];
    if (cached && (cached.loaded || cached.loading) && !force) return cached;
    if (tablesInflight.has(key)) return tablesInflight.get(key)!;
    const conn = connById(connId);
    const fail = (error: string): TableEntry => ({ loading: false, loaded: false, error, items: [] });
    if (!conn) return fail("连接不存在或已被删除");
    if (!conn.connected) return fail("连接未打开：请先在 DBX 中打开该连接");
    if (!hasDataApi(env)) return fail("当前宿主不支持只读数据查询（需要 Host API 1.4 与 host.data:read 权限）");
    tablesCache[key] = { loading: true, loaded: false, items: [] };
    const request = (async (): Promise<TableEntry> => {
      try {
        const sql = listTablesSql(conn, database ?? conn.database ?? null, schema ?? conn.schema ?? null);
        const result = await queryData(env, {
          connectionId: connId,
          database: database || undefined,
          schema: schema || undefined,
          sql,
          maxRows: 1000,
          timeoutMs: 20000,
        });
        const entry: TableEntry = { loading: false, loaded: true, items: namesFromRows(result.rows) };
        tablesCache[key] = entry;
        return entry;
      } catch (e) {
        const entry: TableEntry = { loading: false, loaded: false, error: errorText(e), items: [] };
        tablesCache[key] = entry;
        return entry;
      } finally {
        tablesInflight.delete(key);
      }
    })();
    tablesInflight.set(key, request);
    return request;
  }

  function namesFromRows(rows: unknown[] | null | undefined): string[] {
    const names: string[] = [];
    for (const row of rows || []) {
      const v = Array.isArray(row) ? row[0] : null;
      if (v !== null && v !== undefined && String(v).trim()) names.push(String(v).trim());
    }
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  }

  // database / schema name lists (also read-only metadata queries, cached per connection)
  let databasesCache = $state<Record<string, TableEntry>>({});
  let schemasCache = $state<Record<string, TableEntry>>({});
  const catalogInflight = new Map<string, Promise<TableEntry>>();

  function databasesEntry(connId: string | null | undefined): TableEntry {
    if (!connId) return { loading: false, loaded: false, items: [] };
    return databasesCache[connId] ?? { loading: false, loaded: false, items: [] };
  }
  function schemasEntry(connId: string | null | undefined, database?: string | null): TableEntry {
    if (!connId) return { loading: false, loaded: false, items: [] };
    return schemasCache[`${connId}|${database ?? ""}`] ?? { loading: false, loaded: false, items: [] };
  }
  async function ensureNameList(kind: "databases" | "schemas", connId: string, database?: string | null, force = false): Promise<TableEntry> {
    const key = kind === "databases" ? connId : `${connId}|${database ?? ""}`;
    const cache = kind === "databases" ? databasesCache : schemasCache;
    const write = (entry: TableEntry) => {
      if (kind === "databases") databasesCache[key] = entry;
      else schemasCache[key] = entry;
    };
    const cached = cache[key];
    if (cached && (cached.loaded || cached.loading) && !force) return cached;
    const inflightKey = `${kind}:${key}`;
    if (catalogInflight.has(inflightKey)) return catalogInflight.get(inflightKey)!;
    const conn = connById(connId);
    const fail = (error: string): TableEntry => ({ loading: false, loaded: false, error, items: [] });
    if (!conn) return fail("连接不存在或已被删除");
    if (!conn.connected) return fail("连接未打开：请先在 DBX 中打开该连接");
    const sql = kind === "databases" ? listDatabasesSql(conn) : listSchemasSql(conn);
    // The engine has no separate layer (e.g. schema == database on MySQL, or SQLite): no list needed.
    if (!sql) {
      const entry: TableEntry = { loading: false, loaded: true, items: [] };
      write(entry);
      return entry;
    }
    if (!hasDataApi(env)) return fail("当前宿主不支持只读数据查询（需要 Host API 1.4 与 host.data:read 权限）");
    write({ loading: true, loaded: false, items: [] });
    const request = (async (): Promise<TableEntry> => {
      try {
        const params: any = { connectionId: connId, sql, maxRows: 1000, timeoutMs: 20000 };
        if (kind === "schemas" && database) params.database = database;
        const result = await queryData(env, params);
        const entry: TableEntry = { loading: false, loaded: true, items: namesFromRows(result.rows) };
        write(entry);
        return entry;
      } catch (e) {
        const entry: TableEntry = { loading: false, loaded: false, error: errorText(e), items: [] };
        write(entry);
        return entry;
      } finally {
        catalogInflight.delete(inflightKey);
      }
    })();
    catalogInflight.set(inflightKey, request);
    return request;
  }
  function ensureDatabases(connId: string, force = false): Promise<TableEntry> {
    return ensureNameList("databases", connId, null, force);
  }
  function ensureSchemas(connId: string, database?: string | null, force = false): Promise<TableEntry> {
    return ensureNameList("schemas", connId, database, force);
  }
  /** Column names: host.schema:read metadata first, zero-row read-only SELECT as fallback. */
  async function loadTableColumns(conn: ConnectionInfo, table: string, database?: string | null, schema?: string | null): Promise<{ columns: string[]; hints: (boolean | undefined)[] }> {
    const db = database ?? conn.database ?? null;
    const sch = schema ?? conn.schema ?? null;
    if (env.capabilities.schemaMetadataApi) {
      const meta = await getTableMetadata(env, { connectionId: conn.id, database: db, schema: sch, table });
      if (meta?.columns?.length) {
        return { columns: meta.columns.map((c) => c.name).filter(Boolean), hints: meta.columns.map((c) => isNumericType(c.dataType)) };
      }
    }
    if (!hasDataApi(env)) throw new Error("无法读取字段：当前宿主不支持只读数据查询");
    // Engines without a zero-row SELECT / host metadata path (TDengine): read information_schema.ins_columns.
    const colSql = listColumnsSql(conn, table, db);
    if (colSql) {
      const res = await queryData(env, { connectionId: conn.id, database: db || undefined, sql: colSql, maxRows: 2000, timeoutMs: 20000 });
      const names: string[] = [];
      const hints: (boolean | undefined)[] = [];
      for (const row of res.rows || []) {
        const arr = Array.isArray(row) ? row : [];
        const nm = arr[0] === null || arr[0] === undefined ? "" : String(arr[0]).trim();
        if (!nm) continue;
        names.push(nm);
        hints.push(isNumericType(arr[1] === null || arr[1] === undefined ? "" : String(arr[1])));
      }
      if (names.length) return { columns: names, hints };
    }
    const sql = zeroRowSql(conn, { table, database: db, schema: sch });
    if (!sql) throw new Error("请先选择表");
    const result = await queryData(env, { connectionId: conn.id, database: db || undefined, schema: sch || undefined, sql, maxRows: 1, timeoutMs: 20000 });
    const raw: any[] = Array.isArray(result.columns) ? result.columns : [];
    const columns = raw.map((c) => (typeof c === "string" ? c : String(c?.name ?? ""))).filter(Boolean);
    const hints = raw.map((c) => (typeof c === "string" ? undefined : isNumericType(c?.dataType)));
    return { columns, hints };
  }

  // ------------------------------------------------ add-dialog table / column dropdowns
  async function refreshModalCatalog(mode: "connection" | "database" | "schema" | "refresh" | "edit" = "connection") {
    const keep = mode === "edit" ? { db: dsDb, schema: dsSchema, table: dsTable, x: dsX, y: dsY, columns: [...dsColumns] } : null;
    const seq = ++modalTablesSeq;
    modalColsSeq++;
    if (mode !== "edit") {
      dsTable = "";
      dsColumns = [];
      dsHints = [];
      dsX = "";
      dsY = "";
      dsColsError = "";
    }
    dsColsLoading = false;
    dsTables = { loading: true, items: [] };
    const conn = connById(dsConnId);
    if (!conn || !conn.connected) {
      if (keep) {
        dsTables = { loading: false, items: keep.table ? [keep.table] : [], error: !conn ? "原连接在当前 DBX 中不可用（仅可查看配置；无法重新取数）" : "连接未打开：请先在 DBX 中打开连接" };
        dsTable = keep.table;
        dsX = keep.x;
        dsY = keep.y;
      } else {
        dsTables = { loading: false, items: [], error: !conn ? "请选择数据库连接" : "连接未打开：请先在 DBX 中打开连接" };
      }
      return;
    }
    if (mode === "connection") {
      dsDb = conn.database ?? "";
      dsSchema = conn.schema ?? "";
    }
    const forceLists = mode === "refresh";
    // 1) databases (on MySQL the database layer doubles as the schema)
    const dbEntry = await ensureDatabases(conn.id, forceLists);
    if (seq !== modalTablesSeq) return;
    if (mode === "connection" && dsDb && dbEntry.items.length && !dbEntry.items.includes(dsDb)) {
      dsDb = dbEntry.items.includes(conn.database ?? "") ? conn.database ?? "" : dbEntry.items[0];
    }
    // 2) schemas of the chosen database
    const schEntry = await ensureSchemas(conn.id, dsDb || conn.database || null, forceLists);
    if (seq !== modalTablesSeq) return;
    if ((mode === "connection" || mode === "database") && dsSchema && schEntry.items.length && !schEntry.items.includes(dsSchema)) {
      dsSchema = schEntry.items.includes(conn.schema ?? "") ? conn.schema ?? "" : "";
    }
    // 3) tables of that database / schema
    const entry = await ensureTables(conn.id, dsDb || conn.database || null, dsSchema || conn.schema || null, true);
    if (seq !== modalTablesSeq) return;
    if (mode === "edit") {
      // Editing keeps the saved selection (table may no longer be listed; keep it as an option).
      const tableOptions = keep?.table && !entry.items.includes(keep.table) ? [keep.table, ...entry.items] : entry.items;
      dsTables = { loading: false, items: tableOptions, error: entry.error };
      dsColumns = keep?.columns ?? dsColumns;
      dsX = keep?.x ?? dsX;
      dsY = keep?.y ?? dsY;
      if (!dsTable) dsTable = tableOptions[0] ?? "";
      if (dsTable) {
        const colSeq = ++modalColsSeq;
        dsColsLoading = true;
        try {
          const { columns, hints } = await loadTableColumns(conn, dsTable, dsDb.trim() || conn.database || null, dsSchema.trim() || conn.schema || null);
          if (colSeq !== modalColsSeq) return;
          dsColumns = columns;
          dsHints = hints;
          if (!columns.includes(dsX)) dsX = columns[0] ?? "";
          if (!columns.includes(dsY)) {
            const yIdx = hints.findIndex((v, i) => v && columns[i] !== dsX);
            dsY = yIdx >= 0 ? columns[yIdx] : (columns.find((c) => c !== dsX) ?? "");
          }
        } catch (e) {
          if (colSeq === modalColsSeq) dsColsError = errorText(e);
        } finally {
          if (colSeq === modalColsSeq) dsColsLoading = false;
        }
      }
      return;
    }
    dsTables = { loading: false, items: entry.items, error: entry.error };
    if (entry.items.length) {
      dsTable = entry.items[0];
      void refreshModalColumns();
    }
  }

  async function refreshModalColumns() {
    const seq = ++modalColsSeq;
    dsColsError = "";
    dsColumns = [];
    dsHints = [];
    dsX = "";
    dsY = "";
    if (!dsTable) return;
    const conn = connById(dsConnId);
    if (!conn) return;
    dsColsLoading = true;
    try {
      const { columns, hints } = await loadTableColumns(conn, dsTable, dsDb.trim() || conn.database || null, dsSchema.trim() || conn.schema || null);
      if (seq !== modalColsSeq) return;
      dsColumns = columns;
      dsHints = hints;
      const g = guessFields(columns, [], hints);
      dsX = g.xField;
      dsY = g.yField;
    } catch (e) {
      if (seq === modalColsSeq) dsColsError = errorText(e);
    } finally {
      if (seq === modalColsSeq) dsColsLoading = false;
    }
  }

  /** Dataset card: table changed -> reload column list and re-guess fields. */
  async function onDatasetTableChange(ds: Dataset) {
    const conn = connById(ds.connectionId);
    if (!conn || !ds.table) {
      ds.columns = [];
      ds.xField = "";
      ds.yField = "";
      onChartChanged();
      return;
    }
    if (!conn.connected) {
      toast("连接未打开：请先在 DBX 中打开该连接", "err");
      return;
    }
    try {
      const { columns, hints } = await loadTableColumns(conn, ds.table, ds.database ?? conn.database ?? null, ds.schema ?? conn.schema ?? null);
      ds.columns = columns;
      const g = guessFields(columns, [], hints);
      if (!columns.includes(ds.xField)) ds.xField = g.xField;
      if (!columns.includes(ds.yField)) ds.yField = g.yField;
      ds.error = undefined;
      onChartChanged();
    } catch (e) {
      toast("读取字段失败：" + errorText(e), "err");
    }
  }
  async function reloadDatasetTables(ds: Dataset) {
    const conn = connById(ds.connectionId);
    if (!conn) return;
    const entry = await ensureTables(conn.id, ds.database ?? conn.database ?? null, ds.schema ?? conn.schema ?? null, true);
    if (entry.error) toast("读取表列表失败：" + entry.error, "err");
    else if (ds.table) await onDatasetTableChange(ds);
  }

  // ---------------------------------------------------------------- data sources
  // ---------------------------------------------------------------- large dataset helpers
  function datasetBudget(): number {
    return Math.max(100, Math.min(Number(settings.perSeriesPoints) || 3000, Number(settings.totalPoints) || 20000));
  }
  function preferredDownsampleStrategy(): string {
    return selectedChart?.kind === "scatter" ? "stride" : "minmax";
  }
  function baseSqlFor(ds: Dataset, conn: ConnectionInfo): string {
    return ds.mode === "table" ? buildTableSql(conn, ds) : String(ds.sql || "").trim().replace(/;+\s*$/, "");
  }
  /** Extra mapped column (bubble size / heatmap Y category / error value) stored in the cache's third slot. */
  function extraFieldOf(ds: Dataset): { field: string; key: "sizeValues" | "heatYValues" | "errValues"; text: boolean } | null {
    if (ds.sizeField) return { field: ds.sizeField, key: "sizeValues", text: false };
    if (ds.heatYField) return { field: ds.heatYField, key: "heatYValues", text: true };
    if (ds.errField) return { field: ds.errField, key: "errValues", text: false };
    return null;
  }

  async function updateDatasetDisplay(
    ds: Dataset,
    info: { datasetId: string; columns: string[]; xField: string; yField: string; fetched: number; total: number | null; strategy: "offset" | "keyset"; sortKey: string; pageSize: number },
  ) {
    const level = await call<any>("datasets/read", {
      datasetId: info.datasetId,
      mode: "downsample",
      strategy: preferredDownsampleStrategy(),
      maxPoints: datasetBudget(),
    });
    const extra = extraFieldOf(ds);
    const savedExtra = Array.isArray(level.sizeValues) ? level.sizeValues : [];
    Object.assign(ds, {
      xValues: level.xValues,
      values: level.values,
      ...(extra ? { [extra.key]: savedExtra } : { sizeValues: [] }),
      rows: info.fetched,
      totalRows: info.total,
      fetchedRows: info.fetched,
      cacheId: info.datasetId,
      columns: info.columns,
      xField: info.xField,
      yField: info.yField,
      displayMode: "downsample",
      fetchedAt: nowHM(),
      truncated: info.total !== null && info.fetched < info.total,
      fetchStrategy: info.strategy,
      sortKey: info.sortKey,
      pageSize: info.pageSize,
      error: undefined,
    });
    onChartChanged();
  }

  interface PagedFetchOptions {
    strategy: "offset" | "keyset";
    sortKey: string;
    pageSize: number;
    total: number | null;
  }

  async function runPagedFetch(ds: Dataset, opts: PagedFetchOptions) {
    if (refreshingId) return;
    const conn = connById(ds.connectionId);
    if (!conn || !conn.connected) {
      toast("连接未打开：请先在 DBX 中打开该连接", "err");
      return;
    }
    const pageSize = Math.min(5000, Math.max(100, Math.round(Number(opts.pageSize) || settings.pageSize)));
    if (opts.strategy === "keyset" && !opts.sortKey.trim()) {
      toast("Keyset 分页需要填写排序键字段", "err");
      return;
    }
    refreshingId = ds.id;
    const previousCacheId = ds.cacheId;
    const token = { cancelled: false };
    cancelToken = token;
    activeJob = { dsId: ds.id, dsName: ds.name, total: opts.total, fetched: 0, pages: 0, pageSize, startedAt: Date.now() };
    let datasetId = "";
    try {
      const created = await call<any>("datasets/create", {
        name: ds.name,
        totalRows: opts.total,
        pageSize,
        columns: ds.columns,
        xField: ds.xField,
        yField: ds.yField,
        strategy: opts.strategy,
      });
      datasetId = created.id;
      let columns: string[] = [...(ds.columns || [])];
      let xField = ds.xField || "";
      let yField = ds.yField || "";
      let fetched = 0;
      let pages = 0;
      let offset = 0;
      let lastKey: unknown = null;
      let done = false;
      let lastDisplay = 0;
      let stoppedByLimit = false;
      const concurrency = Math.max(1, Math.min(4, Math.floor(Number(settings.concurrency) || 1)));
      while (!done) {
        if (token.cancelled) break;
        if (fetched >= settings.maxFetchRows) {
          stoppedByLimit = true;
          break;
        }
        // OFFSET paging with a known total can fetch a small batch of pages in parallel (settings.concurrency).
        // Keyset paging must stay sequential: the next page depends on the previous page's last key.
        let offsets: number[] = [];
        if (opts.strategy === "offset") {
          const remaining = opts.total !== null ? Math.max(0, opts.total - fetched) : pageSize * concurrency;
          const batch = Math.max(1, Math.min(concurrency, Math.max(1, Math.ceil(remaining / pageSize))));
          for (let b = 0; b < batch; b += 1) offsets.push(offset + b * pageSize);
        } else {
          offsets = [0];
        }
        const results = await Promise.all(
          offsets.map((off) => {
            const pageSql =
              opts.strategy === "keyset"
                ? buildPagedSql(conn, ds, { strategy: "keyset", pageSize, offset: 0, sortKey: opts.sortKey, lastKey })
                : buildPagedSql(conn, ds, { strategy: "offset", pageSize, offset: off });
            if (!isLikelyReadOnlySql(pageSql)) throw new Error("分页 SQL 不是只读查询，已中止");
            return queryData(env, {
              connectionId: conn.id,
              database: ds.database || undefined,
              schema: ds.schema || undefined,
              sql: pageSql,
              maxRows: pageSize,
              timeoutMs: 20000,
            });
          }),
        );
        for (const result of results) {
          if (token.cancelled) break;
          if (fetched >= settings.maxFetchRows) {
            stoppedByLimit = true;
            break;
          }
          const rawCols: any[] = Array.isArray(result.columns) ? result.columns : [];
          const pageCols = rawCols.map((c) => (typeof c === "string" ? c : String(c?.name ?? ""))).filter(Boolean);
          const rows = result.rows || [];
          if (pages === 0 && (!columns.length || !columns.includes(xField) || !columns.includes(yField))) {
            columns = pageCols;
            const hints = rawCols.map((c) => (typeof c === "string" ? undefined : isNumericType(c?.dataType)));
            const guessed = guessFields(columns, rows, hints);
            xField = guessed.xField;
            yField = guessed.yField;
          }
          const xi = columns.indexOf(xField);
          const yi = columns.indexOf(yField);
          if (xi < 0 || yi < 0) throw new Error("字段映射不在结果列中，请检查 X / Y 字段后重试");
          const xValues = rows.map((r) => {
            const v = Array.isArray(r) ? r[xi] : null;
            if (v === null || v === undefined) return null;
            return typeof v === "object" ? JSON.stringify(v) : v;
          });
          const values = rows.map((r) => toNumber(Array.isArray(r) ? r[yi] : null));
          // Third mapped column (bubble size / heatmap Y category / error value) per row.
          const extra = extraFieldOf(ds);
          const extraIdx = extra ? columns.indexOf(extra.field) : -1;
          let sizeValues: any[] | undefined;
          if (extra && extraIdx >= 0) {
            sizeValues = rows.map((r) => {
              const v = Array.isArray(r) ? r[extraIdx] : null;
              if (extra.text) {
                if (v === null || v === undefined) return null;
                return typeof v === "object" ? JSON.stringify(v) : v;
              }
              return toNumber(v);
            });
          }
          fetched += rows.length;
          pages += 1;
          let cursor: unknown = null;
          if (opts.strategy === "keyset") {
            const ki = pageCols.indexOf(opts.sortKey);
            if (rows.length) {
              if (ki < 0) throw new Error(`排序键「${opts.sortKey}」不在结果列中`);
              cursor = rows[rows.length - 1][ki];
              lastKey = cursor;
            }
          } else {
            offset += rows.length;
          }
          const reachedTotal = opts.total !== null && fetched >= opts.total;
          const shortPage = rows.length < pageSize;
          const reachedMax = fetched >= settings.maxFetchRows;
          const pageDone = rows.length === 0 || shortPage || reachedTotal || reachedMax;
          if (reachedMax && !shortPage && !reachedTotal) stoppedByLimit = true;
          if (pageDone) done = true;
          await call("datasets/append", { datasetId, xValues, values, sizeValues, cursor, done: pageDone, xField, yField });
          activeJob = { ...activeJob!, fetched, pages };
          const now = Date.now();
          if (pageDone || (settings.progressive !== false && now - lastDisplay >= 500) || now - lastDisplay >= 2000) {
            lastDisplay = now;
            await updateDatasetDisplay(ds, { datasetId, columns, xField, yField, fetched, total: opts.total, strategy: opts.strategy, sortKey: opts.sortKey, pageSize });
          }
          if (done) break;
        }
      }
      await updateDatasetDisplay(ds, { datasetId, columns, xField, yField, fetched, total: opts.total, strategy: opts.strategy, sortKey: opts.sortKey, pageSize });
      // The refresh created a fresh cache; drop the superseded one so a dataset keeps a single cache.
      if (previousCacheId && previousCacheId !== datasetId) {
        void call("datasets/delete", { datasetId: previousCacheId }, 10000).catch(() => {});
      }
      // Honour the configured default render mode (raw only when within the raw limit).
      if (settings.defaultMode === "raw" && fetched > 0 && (settings.rawLimit === 0 || fetched <= settings.rawLimit)) {
        await applyRawDisplay(ds, true);
      }
      if (token.cancelled) toast(`已取消取数，已取 ${fetched} 行（已保留）`);
      else if (stoppedByLimit) toast(`已取 ${fetched} 行，达到单次任务上限 ${settings.maxFetchRows} 行（可在设置里调整上限）`);
      else if (opts.total !== null && fetched < opts.total) toast(`已取 ${fetched} 行 / 共 ${opts.total} 行（结果与计数不一致，可能数据在变化）`);
      else toast(`已取 ${fetched} 行（${pages} 页）· 显示 ${ds.xValues.length} 点（${ds.displayMode === "raw" ? "原始" : "降采样"}）`);
    } catch (e) {
      ds.error = errorText(e);
      toast("取数失败：" + ds.error, "err");
      onChartChanged();
    } finally {
      refreshingId = null;
      activeJob = null;
      cancelToken = null;
    }
  }

  function confirmFetchDialog() {
    const dlg = fetchDialog;
    if (!dlg) return;
    const ds = selectedChart?.datasets.find((d) => d.id === dlg.dsId);
    if (!ds) {
      fetchDialog = null;
      return;
    }
    const pageSize = Math.min(5000, Math.max(100, Math.round(Number(dlg.pageSize) || settings.pageSize)));
    const sortKey = dlg.sortKey.trim();
    if (dlg.strategy === "keyset" && !sortKey) {
      toast("Keyset 分页需要填写排序键字段，或改用 OFFSET 分页", "err");
      return;
    }
    const strategy: "offset" | "keyset" = dlg.strategy === "keyset" ? "keyset" : "offset";
    fetchDialog = null;
    void runPagedFetch(ds, { strategy, sortKey, pageSize, total: dlg.total });
  }
  function dismissFetchDialog() {
    fetchDialog = null;
    toast("已取消取数，可先修改 SQL 使用聚合/分桶降低行数");
  }
  function cancelActiveJob() {
    if (cancelToken) {
      cancelToken.cancelled = true;
      toast("正在取消取数…");
    }
  }

  async function setDatasetDisplayMode(ds: Dataset, mode: "downsample" | "raw") {
    if (!ds.cacheId) return;
    if (mode === "downsample") {
      try {
        const level = await call<any>("datasets/read", { datasetId: ds.cacheId, mode: "downsample", strategy: preferredDownsampleStrategy(), maxPoints: datasetBudget() });
        ds.xValues = level.xValues;
        ds.values = level.values;
        ds.displayMode = "downsample";
        onChartChanged();
        toast(`已切换为降采样显示（${level.returnedPoints} 点）`);
      } catch (e) {
        toast("读取降采样数据失败：" + errorText(e), "err");
      }
      return;
    }
    const total = Number(ds.fetchedRows ?? ds.rows ?? 0);
    if (settings.rawLimit > 0 && total > settings.rawLimit) {
      confirmFor(
        "原始模式渲染确认",
        `该数据集有 ${total} 行原始数据，超过原始模式上限（${settings.rawLimit} 点），直接渲染全部原始点可能卡顿。建议保持降采样；仍要渲染全部原始点吗？`,
        async () => { await applyRawDisplay(ds); },
        false,
        "仍然渲染原始点",
      );
      return;
    }
    await applyRawDisplay(ds);
  }
  async function applyRawDisplay(ds: Dataset, silent = false) {
    if (!ds.cacheId) return;
    try {
      const level = await call<any>("datasets/read", { datasetId: ds.cacheId, mode: "raw" });
      ds.xValues = level.xValues;
      ds.values = level.values;
      ds.displayMode = "raw";
      onChartChanged();
      if (!silent) toast(`已切换为原始渲染（${level.returnedPoints} 点${level.returnedPoints > 20000 ? "，数据量较大可能卡顿" : ""}）`);
    } catch (e) {
      if (!silent) toast("读取原始数据失败：" + errorText(e), "err");
    }
  }

  function openSettings() {
    settingsDraft = { ...settings };
    settingsOpen = true;
  }
  async function saveSettings() {
    if (settingsSaving) return;
    settingsSaving = true;
    try {
      const saved = await call<Settings>("charts/save_settings", { settings: $state.snapshot(settingsDraft) }, 15000);
      settings = { ...DEFAULT_SETTINGS, ...saved };
      settingsOpen = false;
      toast("设置已保存");
    } catch (e) {
      toast("保存设置失败：" + errorText(e), "err");
    }
    settingsSaving = false;
  }

  async function refreshDataset(ds: Dataset) {
    if (refreshingId) return;
    if (!hasDataApi(env)) {
      const msg = "当前宿主不支持只读数据查询（需要 Host API 1.4 与 host.data:read 权限）";
      ds.error = msg;
      toast(msg, "err");
      return;
    }
    let conn = connById(ds.connectionId);
    if (ds.connectionId && (!conn || !conn.connected)) {
      await refreshConnections();
      conn = connById(ds.connectionId);
    }
    if (!ds.connectionId || !conn) {
      ds.error = "请先为数据集选择数据库连接并重新添加";
      toast(ds.error, "err");
      onChartChanged();
      return;
    }
    if (!conn.connected) {
      ds.error = "连接未打开：请先在 DBX 中打开该连接";
      toast(ds.error, "err");
      onChartChanged();
      return;
    }
    ds.error = undefined;
    refreshingId = ds.id;
    const oldCacheId = ds.cacheId;
    const dropOldCache = () => {
      // Inline refresh replaces a previous paged cache with inline rows; release the stale cache dir.
      if (oldCacheId) void call("datasets/delete", { datasetId: oldCacheId }, 10000).catch(() => {});
    };
    try {
      const baseSql = baseSqlFor(ds, conn);
      if (!baseSql) throw new Error(ds.mode === "table" ? "请填写表名" : "请填写只读 SQL");
      if (!isLikelyReadOnlySql(baseSql)) throw new Error("只允许只读查询（SELECT / WITH / SHOW / DESCRIBE / EXPLAIN 等）；写操作、DDL 与多语句不会发送到数据库");

      // K-line charts: OHLC mapping needs inline rows (single query, up to 5000 candles); paging is not used.
      if (selectedChart?.kind === "kline") {
        const inlineLimit = Math.max(1, Math.min(5000, Math.round(Number(ds.maxRows) || 5000)));
        const result = await queryData(env, { connectionId: conn.id, database: ds.database || undefined, schema: ds.schema || undefined, sql: baseSql, maxRows: inlineLimit, timeoutMs: 20000 });
        const updated = datasetFromQuery(conn, ds.name, ds.mode, ds.table || "", ds.mode === "sql" ? ds.sql || "" : "", result, ds);
        Object.assign(ds, updated, { cacheId: null, totalRows: updated.rows, fetchedRows: updated.rows, displayMode: undefined, fetchStrategy: "", sortKey: "", pageSize: undefined });
        ds.error = undefined;
        onChartChanged();
        dropOldCache();
        if (result.truncated) toast(`已取数 ${ds.rows} 行（K 线图单次最多 ${inlineLimit} 行，已截断；可缩小数据范围）`);
        else toast(`已刷新数据集「${ds.name}」· ${ds.rows} 行`);
        refreshingId = null;
        return;
      }
      // User SQL already carries a LIMIT: run it as a single query (host still caps at 5000 rows).
      if (/\blimit\s+\d+/i.test(baseSql)) {
        const result = await queryData(env, { connectionId: conn.id, database: ds.database || undefined, schema: ds.schema || undefined, sql: baseSql, maxRows: 5000, timeoutMs: 20000 });
        const updated = datasetFromQuery(conn, ds.name, ds.mode, ds.table || "", ds.mode === "sql" ? ds.sql || "" : "", result, ds);
        Object.assign(ds, updated, { cacheId: null, totalRows: updated.rows, fetchedRows: updated.rows, displayMode: undefined, fetchStrategy: "", sortKey: "", pageSize: undefined });
        ds.error = undefined;
        onChartChanged();
        dropOldCache();
        toast(result.truncated ? `已取数 ${ds.rows} 行（达到 5000 行宿主上限，已截断；可去掉 SQL 里的 LIMIT 改用自动分页）` : `已刷新数据集「${ds.name}」· ${ds.rows} 行`);
        refreshingId = null;
        return;
      }

      // 1) count
      let total: number | null = null;
      let countError = "";
      try {
        const countResult = await queryData(env, { connectionId: conn.id, database: ds.database || undefined, schema: ds.schema || undefined, sql: countSql(conn, ds), maxRows: 1, timeoutMs: 20000 });
        total = parseCount(countResult);
      } catch (e) {
        countError = errorText(e);
      }

      // Small dataset: single query, inline storage.
      if (total !== null && total <= settings.pageSize) {
        const inlineLimit = Math.max(1, Math.min(5000, Math.round(Number(ds.maxRows) || 5000)));
        const result = await queryData(env, { connectionId: conn.id, database: ds.database || undefined, schema: ds.schema || undefined, sql: baseSql, maxRows: inlineLimit, timeoutMs: 20000 });
        const updated = datasetFromQuery(conn, ds.name, ds.mode, ds.table || "", ds.mode === "sql" ? ds.sql || "" : "", result, ds);
        Object.assign(ds, updated, { cacheId: null, totalRows: total, fetchedRows: updated.rows, displayMode: undefined, fetchStrategy: "", sortKey: "", pageSize: undefined });
        ds.error = undefined;
        onChartChanged();
        dropOldCache();
        if (result.truncated) toast(`已取数 ${ds.rows} 行（达到单次上限 ${inlineLimit} 行，已截断；宿主单次最多 5000 行，可在卡片调整行数上限或重新取数走分页）`);
        else toast(`已刷新数据集「${ds.name}」· ${ds.rows} 行`);
        refreshingId = null;
        return;
      }

      // Large (or unknown count): paged fetch through the sidecar cache.
      refreshingId = null;
      if (ds.fetchStrategy && ds.pageSize) {
        await runPagedFetch(ds, { strategy: ds.fetchStrategy === "keyset" ? "keyset" : "offset", sortKey: ds.sortKey || "", pageSize: ds.pageSize, total });
        return;
      }
      fetchDialog = { dsId: ds.id, total, pageSize: settings.pageSize, strategy: "offset", sortKey: "", countError };
    } catch (e) {
      ds.error = errorText(e);
      toast("取数失败：" + ds.error, "err");
      onChartChanged();
      if (refreshingId === ds.id) refreshingId = null;
    }
  }

  function openAddDialog() {
    if (!selectedChart) {
      toast("请先选择图表", "err");
      return;
    }
    dsIntent = "dataset";
    const first = connections?.find((c) => c.connected) ?? connections?.[0] ?? null;
    dsConnId = first?.id ?? "";
    dsName = "";
    dsMode = "table";
    dsTable = "";
    dsDb = "";
    dsSchema = "";
    dsSql = "SELECT * FROM users";
    dsMaxRows = 5000;
    dsColumns = [];
    dsHints = [];
    dsX = "";
    dsY = "";
    dsColsError = "";
    dsTables = { loading: false, items: [] };
    dsModal = true;
    void refreshModalCatalog("connection");
    void refreshConnections();
  }

  /** 表转图表：选择一个已保存连接里的表，新建图表并预填（表模式）数据源，随后自动取数。 */
  async function openTableToChartDialog() {
    if (refreshingId) {
      toast("正在取数中，请稍候", "err");
      return;
    }
    try {
      if (!projects.length) {
        await call("charts/create_project", { name: "我的图表" });
        await loadProjects();
      }
      if (!projectId && projects.length) await selectProject(projects[0].id);
    } catch (e) {
      toast("创建项目失败：" + errorText(e), "err");
      return;
    }
    dsIntent = "chart";
    const first = connections?.find((c) => c.connected) ?? connections?.[0] ?? null;
    dsConnId = first?.id ?? "";
    dsName = "";
    dsMode = "table";
    dsTable = "";
    dsDb = "";
    dsSchema = "";
    dsSql = "SELECT * FROM users";
    dsMaxRows = 5000;
    dsColumns = [];
    dsHints = [];
    dsX = "";
    dsY = "";
    dsColsError = "";
    dsTables = { loading: false, items: [] };
    dsModal = true;
    void refreshModalCatalog("connection");
    void refreshConnections();
  }

  /** 编辑已有数据源：打开与“添加数据源”相同的弹窗，但预填当前配置并保留勾选。 */
  function openEditDataset(ds: Dataset) {
    if (refreshingId) {
      toast("正在取数中，请稍候", "err");
      return;
    }
    dsIntent = "edit";
    editingDsId = ds.id;
    dsConnId = ds.connectionId || "";
    dsName = ds.name || "";
    dsMode = ds.mode === "sql" ? "sql" : "table";
    dsDb = ds.database || "";
    dsSchema = ds.schema || "";
    dsTable = ds.table || "";
    dsSql = ds.sql || "";
    dsMaxRows = ds.maxRows ?? 5000;
    dsColumns = [...(ds.columns || [])];
    dsHints = [];
    dsX = ds.xField || "";
    dsY = ds.yField || "";
    dsColsError = "";
    dsTables = { loading: false, items: ds.table ? [ds.table] : [] };
    dsModal = true;
    void refreshModalCatalog("edit");
    void refreshConnections();
  }

  async function confirmAddDataset() {
    if (dsAdding) return;
    const creatingChart = dsIntent === "chart";
    const editing = dsIntent === "edit";
    const chart = selectedChart;
    if (!creatingChart && !chart) return;
    const target = editing ? chart?.datasets.find((d) => d.id === editingDsId) ?? null : null;
    if (editing && !target) {
      toast("数据源不存在或已被删除", "err");
      dsModal = false;
      return;
    }
    if (creatingChart && !projectId) {
      toast("请先选择或新建一个项目", "err");
      return;
    }
    const conn = connections?.find((c) => c.id === dsConnId) ?? null;
    const connOpen = !!conn && conn.connected;
    const mode: "table" | "sql" = creatingChart ? "table" : dsMode;
    if (!creatingChart && !editing) {
      if (!conn) {
        toast("请选择数据库连接", "err");
        return;
      }
      if (!conn.connected) {
        toast("连接未打开：请先在 DBX 中打开该连接", "err");
        return;
      }
    }
    const table = dsTable.trim();
    const sqlText = dsSql || "";
    const dbVal = dsDb.trim() || conn?.database || (target?.database ?? null) || null;
    const schVal = dsSchema.trim() || conn?.schema || (target?.schema ?? null) || null;
    const xVal = dsX || "";
    const yVal = dsY || "";
    const maxRowsVal = Math.min(5000, Math.max(1, Number(dsMaxRows) || 5000));
    if (mode === "table" && !table) {
      toast("请先选择表", "err");
      return;
    }
    if (mode === "sql" && !sqlText.trim()) {
      toast("请填写只读 SQL", "err");
      return;
    }

    // ---------------- edit existing dataset ----------------
    if (editing && target) {
      const sameConn = (target.connectionId ?? null) === (dsConnId || null);
      const sourceChanged =
        target.mode !== mode ||
        (target.table || "") !== table ||
        (target.sql || "") !== (mode === "sql" ? sqlText : target.sql || "") ||
        (target.database ?? null) !== dbVal ||
        (target.schema ?? null) !== schVal ||
        !sameConn;
      const mappingChanged = (target.xField || "") !== xVal || (target.yField || "") !== yVal;
      const nameVal = dsName.trim() || target.name;
      if (!connOpen) {
        if (!sameConn) {
          toast("请选择一个已打开的数据库连接", "err");
          return;
        }
        if (sourceChanged || mappingChanged || (target.maxRows ?? 5000) !== maxRowsVal) {
          toast("原连接在当前 DBX 中不可用或未打开，无法重新取数；此时只能修改名称", "err");
          return;
        }
        target.name = nameVal;
        dsModal = false;
        dsIntent = "dataset";
        editingDsId = null;
        onChartChanged();
        toast("已保存名称（原连接不可用，未重新取数）");
        return;
      }
      const oldCacheId = target.cacheId;
      Object.assign(target, {
        name: nameVal,
        connectionId: conn!.id,
        conn: `${conn!.dbType || "DB"} · ${conn!.name}`,
        connKey: connKeyOf(conn!.dbType),
        database: dbVal,
        schema: schVal,
        mode,
        table,
        sql: mode === "sql" ? sqlText : "",
        columns: mode === "table" ? [...dsColumns] : target.columns || [],
        xField: xVal,
        yField: yVal,
        maxRows: maxRowsVal,
        error: undefined,
      });
      if (sourceChanged || mappingChanged) {
        // Source or mapping changed: old data/cache is stale — clear it and fetch again.
        target.xValues = [];
        target.values = [];
        target.rows = 0;
        target.fetchedAt = "";
        target.truncated = false;
        target.cacheId = null;
        target.totalRows = null;
        target.fetchedRows = 0;
        target.displayMode = undefined;
        target.fetchStrategy = "";
        target.sortKey = "";
        target.pageSize = undefined;
        if (oldCacheId) void call("datasets/delete", { datasetId: oldCacheId }, 10000).catch(() => {});
      }
      dsModal = false;
      dsIntent = "dataset";
      editingDsId = null;
      onChartChanged();
      toast(sourceChanged || mappingChanged ? "已保存修改，重新取数…" : "已保存修改");
      if (sourceChanged || mappingChanged) await refreshDataset(target);
      return;
    }

    // ---------------- add dataset / 表转图表 ----------------
    if (!conn || !connOpen) {
      toast("请选择一个已打开的数据库连接", "err");
      return;
    }
    dsAdding = true;
    try {
      const name = creatingChart ? table : dsName.trim() || (mode === "table" ? table : "数据集");
      const draft = emptyDataset({
        name,
        connectionId: conn.id,
        conn: `${conn.dbType || "DB"} · ${conn.name}`,
        connKey: connKeyOf(conn.dbType),
        database: dbVal,
        schema: schVal,
        mode,
        table,
        sql: mode === "sql" ? sqlText : "",
        columns: mode === "table" ? [...dsColumns] : [],
        xField: mode === "table" ? xVal : "",
        yField: mode === "table" ? yVal : "",
        maxRows: maxRowsVal,
      });
      if (chart?.kind === "kline" && draft.columns.length) {
        draft.klineFields = guessKlineFields(draft.columns);
      }
      if (creatingChart) {
        const kind: ChartKind = /date|time|month|year|day|日期|时间|月份|年/i.test(xVal) ? "line" : "bar";
        const title = `${table} · 图表`;
        const doc = defaultChartDoc(kind, title);
        doc.title = title;
        doc.xName = xVal || "X";
        doc.yName = yVal || "Y";
        doc.datasets = [draft];
        const pid = projectId || projects[0]?.id;
        if (!pid) throw new Error("没有可用的项目");
        const created = await call<any>("charts/create_chart", { projectId: pid, parentId: null, name: title, kind, chart: doc });
        docs[created.id] = created.chart;
        selectedChartId = created.id;
        treeSel = { kind: "chart", id: created.id };
        view = "workbench";
        collapsed["p:" + pid] = false;
        await reloadProject(false);
        selectedChartId = created.id;
        dsModal = false;
        dsAdding = false;
        dsIntent = "dataset";
        toast(`已创建图表「${title}」并预填数据源，开始取数…`);
        const added = selectedChart?.datasets?.[0];
        if (added) await refreshDataset(added);
        return;
      }
      chart!.datasets.push(draft);
      onChartChanged();
      const added = chart!.datasets[chart!.datasets.length - 1];
      dsAdding = false;
      dsModal = false;
      await refreshDataset(added);
    } catch (e) {
      dsAdding = false;
      toast("创建失败：" + errorText(e), "err");
    }
  }

  // ---------------------------------------------------------------- AI helpers
  function setupRecommendations() {
    const ai = env.api.ai;
    if (!env.capabilities?.aiRecommendations || !ai?.setRecommendations) return;
    try {
      ai.setRecommendations({
        context: {},
        items: [
          {
            id: "ai-line",
            label: "让 AI 用当前项目生成一张折线图",
            prompt: `请用 DBX 数据库工具读取数据，并调用图表插件工具（先 chart_get_guide 了解规范，再 chart_upsert 写入）在项目「${project?.name ?? "AI 图表"}」中生成一张折线图。`,
            order: 10,
          },
        ],
      }).catch(() => {});
    } catch {
      /* older host */
    }
  }

  async function openAiAssistant() {
    const ai = env.api.ai;
    if (!env.capabilities?.ai || !ai?.openConversation) {
      toast("当前宿主不支持内置 AI 面板（需要 host.ai 能力）", "err");
      return;
    }
    const ws = connections?.find((c) => c.dbType === WORKSPACE_DB_TYPE && c.connected) ?? connections?.find((c) => c.dbType === WORKSPACE_DB_TYPE) ?? null;
    try {
      await ai.openConversation({
        title: "DBX Charts · AI 生成图表",
        prompt: "请根据当前项目的数据生成图表。",
        context: {
          ...(ws ? { connectionId: ws.id } : {}),
          ...(projectId ? { projectId } : {}),
          ...(selectedChartId ? { chartId: selectedChartId } : {}),
        },
        mode: ws ? "agent" : "ask",
        send: false,
      });
      if (!ws) toast("未找到「图表工作区」连接：添加并打开它后 AI 才能调用图表插件工具");
    } catch (e) {
      toast("打开 AI 面板失败：" + errorText(e), "err");
    }
  }

  // ---------------------------------------------------------------- context / events
  async function openFromTableContext(raw: any) {
    const t = raw && typeof raw.table === "object" && raw.table ? raw.table : raw;
    const tableName = typeof t?.table === "string" ? t.table.trim() : "";
    if (!tableName) return;
    const connId = t.connectionId ? String(t.connectionId) : null;
    const database = t.database ?? null;
    const schema = t.schema ?? null;
    try {
      // The context menu may be opened right after the user opened a DBX connection: refresh first.
      await refreshConnections();
      if (!projects.length) {
        await call("charts/create_project", { name: "我的图表" });
        await loadProjects();
      }
      if (!projectId) await selectProject(projects[0].id);
      else await reloadProject(false);
      if (!projectId) return;
      const conn = connections?.find((c) => c.id === connId) ?? null;
      const dbType = conn?.dbType || "";
      const connLabel = conn ? `${dbType || "DB"} · ${conn.name}` : "数据库连接";
      const chartName = `${tableName} · 图表`;
      let columns: string[] = [];
      let hints: (boolean | undefined)[] = [];
      if (connId && env.capabilities.schemaMetadataApi) {
        const meta = await getTableMetadata(env, { connectionId: connId, database, schema, table: tableName });
        if (meta?.columns?.length) {
          columns = meta.columns.map((c) => c.name);
          hints = meta.columns.map((c) => isNumericType(c.dataType));
        }
      }
      const guessed = columns.length ? guessFields(columns, [], hints) : { xField: "", yField: "" };
      const doc = defaultChartDoc("line", chartName);
      doc.title = chartName;
      doc.xName = guessed.xField || "X";
      doc.yName = guessed.yField || "Y";
      doc.datasets = [
        emptyDataset({
          name: tableName,
          connectionId: connId,
          conn: connLabel,
          connKey: connKeyOf(dbType),
          database,
          schema,
          mode: "table",
          table: tableName,
          columns,
          xField: guessed.xField,
          yField: guessed.yField,
        }),
      ];
      const res = await call<any>("charts/create_chart", { projectId, parentId: null, name: chartName, kind: "line", chart: $state.snapshot(doc) });
      if (res?.id) {
        if (res.chart) docs[res.id] = res.chart;
        await reloadProject(false);
        selectedChartId = res.id;
        treeSel = { kind: "chart", id: res.id };
        collapsed["p:" + projectId] = false;
        view = "workbench";
        toast(`已按表 ${tableName} 打开图表工作台，并预填数据源（点「刷新」取数）`);
      }
    } catch (e) {
      toast("打开失败：" + errorText(e), "err");
    }
  }

  async function handleContext(ctx: any) {
    if (!ctx || typeof ctx !== "object") return;
    try {
      if (typeof ctx.projectId === "string" && ctx.projectId && ctx.projectId !== projectId) {
        if (projects.some((p) => p.id === ctx.projectId)) await selectProject(ctx.projectId);
      }
      if (typeof ctx.chartId === "string" && ctx.chartId) await selectChart(ctx.chartId);
      if (typeof ctx.table === "string" && ctx.table.trim()) await openFromTableContext(ctx);
    } catch (e) {
      toast(errorText(e), "err");
    }
  }

  async function refreshFromExternal() {
    if (!projectId) return;
    try {
      const currentId = selectedChartId;
      const dirty = pendingSaves.size > 0;
      await reloadProject(false);
      if (currentId && !dirty && docs[currentId]) {
        const fresh = await call<ChartDoc>("charts/read_chart", { projectId, chartId: currentId });
        if (selectedChartId === currentId) docs[currentId] = fresh;
      }
      toast("图表已更新（来自 AI 工具）");
      setupRecommendations();
    } catch {
      /* ignore transient refresh errors */
    }
  }
  function handleEvent(evt: any) {
    const method = evt?.method ?? evt?.event?.method ?? evt?.data?.method;
    if (method === "charts/changed") void refreshFromExternal();
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    try {
      try {
        const saved = await call<Settings>("charts/get_settings", {}, 15000);
        if (saved) settings = { ...DEFAULT_SETTINGS, ...saved };
      } catch {
        /* keep defaults on older sidecar */
      }
      connections = await listConnections(env);
      connectionsLoaded = true;
      await loadProjects();
      const ctx = env.context || {};
      if (typeof ctx.projectId === "string" && projects.some((p) => p.id === ctx.projectId)) {
        await selectProject(ctx.projectId);
      } else if (typeof ctx.table === "string" && ctx.table.trim()) {
        if (!projects.length) {
          await call("charts/create_project", { name: "我的图表" });
          await loadProjects();
        }
        await openFromTableContext(ctx);
      } else if (projects.length) {
        await selectProject(projects[0].id);
      }
      if (typeof ctx.chartId === "string" && ctx.chartId && project) await selectChart(ctx.chartId);
      setupRecommendations();
    } catch (e) {
      loadError = errorText(e);
    }
    loading = false;
  }

  onMount(() => {
    void boot();
    let offCtx: (() => void) | undefined;
    let offEvt: (() => void) | undefined;
    try {
      offCtx = env.api.onContext?.((ctx) => void handleContext(ctx));
      offEvt = env.api.onEvent?.((evt) => handleEvent(evt));
    } catch {
      /* older host */
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        menu = null;
        if (promptDlg) promptDlg = null;
        else if (confirmDlg) confirmDlg = null;
        else if (dsModal) dsModal = false;
        else if (testOpen) testOpen = false;
      }
    };
    window.addEventListener("keydown", onKey);
    const onFocus = () => void refreshConnections();
    const onVisibility = () => {
      if (!document.hidden) void refreshConnections();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      offCtx?.();
      offEvt?.();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      if (toastTimer) clearTimeout(toastTimer);
      if (saveTimer) clearTimeout(saveTimer);
      void flushPending();
    };
  });
</script>

<svelte:window onclick={() => (menu = null)} />

<div class="wb-app">
  <div class="wb-titlebar">
    <div class="wb-title-left">
      <span class="wb-logo"><i class="fa-solid fa-chart-line"></i></span> 图表工作台
      {#if view === "newchart"}<span class="page-badge">子页面 · 新建图表</span>{/if}
    </div>
    <div class="wb-crumb">
      {#if view === "newchart"}
        {newChartPath} <span class="sep">/</span> <b>新建图表文件</b>
      {:else if project}
        {project.name}{#if selectedChart?.datasets?.[0]?.connectionId} <span class="sep">/</span> {selectedChart.datasets[0].conn}{/if}
        {#if selectedChartId}<span class="sep">/</span> <b>{selectedChart?.name ?? ""}</b>{/if}
      {:else}
        尚未选择项目
      {/if}
    </div>
    <div class="wb-title-right">
      {#if saveState === "saving"}
        <span class="save-state saving"><span class="mini-spin"></span>保存中…</span>
      {:else if saveState === "error"}
        <span class="save-state error" title={saveError}><i class="fa-solid fa-triangle-exclamation"></i> 保存失败</span>
      {:else}
        <span class="save-state"><i class="fa-solid fa-circle-check"></i> 已自动保存{lastSaved ? ` ${lastSaved}` : ""}</span>
      {/if}
      <button class="btn-ghost ai-btn" onclick={() => void openTableToChartDialog()} title="表转图表：选择已保存连接里的表，新建图表并预填数据源"><i class="fa-solid fa-table-columns"></i> 表转图表</button>
      <button class="btn-ghost ai-btn" onclick={openAiAssistant} title="打开内置 AI 面板（需添加并打开「图表工作区」连接）"><i class="fa-solid fa-wand-magic-sparkles"></i> AI 助手</button>
      <button class="btn-ghost ai-btn" onclick={openSettings} title="插件设置：分页行数、并发、展示预算、原始模式上限、缓存上限"><i class="fa-solid fa-gear"></i> 设置</button>
    </div>
  </div>

  {#if loading}
    <div class="empty-state" style="flex:1"><span class="spinner"></span><span>正在加载项目…</span></div>
  {:else if loadError}
    <div class="empty-state" style="flex:1"><b style="color:#B91C1C">加载失败</b><span>{loadError}</span><button class="btn-primary" onclick={() => { loadError = ""; loading = true; void boot(); }}>重试</button></div>
  {:else if view === "newchart"}
    <NewChartView
      parentPath={newChartPath}
      parentDepth={newChartDepth}
      busy={creatingCharts}
      onCancel={() => { view = "workbench"; pendingParentId = null; }}
      onCreate={createCharts}
    />
  {:else}
    <div class="wb-body">
      <aside class="wb-tree" aria-label="项目树">
        <div class="pane-head">
          <span class="pane-title">项目</span>
          <span class="pane-hint"><i class="fa-regular fa-hand-pointer"></i> 右键管理</span>
        </div>
        {#if !projects.length}
          <div class="empty-state">
            <span>还没有图表项目</span>
            <button class="btn-primary" onclick={() => promptFor("新建项目", "项目名称", "我的图表", async (name) => { const p = await call<Project>("charts/create_project", { name }); await loadProjects(); await selectProject(p.id); toast(`已新建项目「${name}」`); })}>＋ 新建项目</button>
          </div>
        {:else}
          <div class="tree" role="tree" onclick={() => (menu = null)} oncontextmenu={onTreeBlankContext}>
            {#each treeRows as row (row.kind + ":" + row.id)}
              {@const chartKind = row.kind === "chart" ? docs[row.id]?.kind ?? "line" : ""}
              <div
                class="tree-row"
                class:project={row.kind === "project"}
                class:folder={row.kind === "folder"}
                class:chart={row.kind === "chart"}
                class:selected={(treeSel?.kind === row.kind && treeSel?.id === row.id) || (row.kind === "chart" && selectedChartId === row.id) || (row.kind === "project" && row.id === projectId)}
                class:other-project={row.kind === "project" && row.id !== projectId}
                class:cut={clipboard?.mode === "cut" && clipboard.id === row.id}
                style={`padding-left:${6 + row.depth * 14}px`}
                role="treeitem"
                tabindex="0"
                onclick={() => void onTreeRowClick(row)}
                onkeydown={(e) => { if (e.key === "Enter") void onTreeRowClick(row); }}
                oncontextmenu={(e) => void onRowContextMenu(e, row)}
              >
                {#if row.kind === "chart"}
                  <span class="tw"></span>
                {:else}
                  <button class="tw" class:collapsed={isCollapsed(row)} onclick={(e) => toggleCollapsed(e, row)} aria-label={isCollapsed(row) ? "展开" : "折叠"}>{row.hasChildren ? "▾" : ""}</button>
                {/if}
                {#if row.kind === "project"}
                  <i class="fa-solid fa-table-columns ico"></i>
                {:else if row.kind === "folder"}
                  <i class="fa-regular ico" class:fa-folder={isCollapsed(row)} class:fa-folder-open={!isCollapsed(row)}></i>
                {:else}
                  <i class={`${kindIcon(chartKind)} ico`}></i>
                {/if}
                <span class="tree-label" title={row.name}>{row.name}</span>
              </div>
            {/each}
          </div>
        {/if}
        <div class="tree-foot">目录最多 <b>3</b> 层 · 右键：新建 / 复制 / 剪切 / 粘贴 / 重命名 / 删除</div>
      </aside>

      <main class="wb-canvas">
        {#if !project}
          <div class="canvas-empty">
            <div class="canvas-empty-title">欢迎使用 DBX Charts</div>
            <p>创建一个项目开始：项目内可用目录组织图表（最多 3 层），每个图表是独立文件。<br />在左侧树空白处右键，可新建项目。</p>
            <button class="btn-primary" onclick={() => promptFor("新建项目", "项目名称", "我的图表", async (name) => { const p = await call<Project>("charts/create_project", { name }); await loadProjects(); await selectProject(p.id); toast(`已新建项目「${name}」`); })}>＋ 新建项目</button>
          </div>
        {:else}
          <div class="canvas-toolbar">
            <div class="canvas-title">图表文件 <span class="badge-soft">{project.charts.length} 个图表</span></div>
            <span class="live-mini"><i></i>配置改动实时渲染</span>
          </div>
          <div class="chart-grid">
            {#each project.charts as c (c.id)}
              {#if docs[c.id]}
                <ChartBlock doc={docs[c.id]} selected={selectedChartId === c.id} onSelect={() => void selectChart(c.id)} onOpen={() => (openedChartId = c.id)} />
              {:else}
                <div class="chart-skeleton"><span class="spinner"></span></div>
              {/if}
            {/each}
            <button class="chart-add-card" onclick={() => openNewChartView(treeSel?.kind === "folder" ? treeSel.id : null)}>＋ 添加图表类型</button>
            {#if !project.charts.length}
              <div class="grid-hint">项目里还没有图表文件。右键目录选择「新建图表文件」，或点上方按钮创建。</div>
            {/if}
          </div>
        {/if}
      </main>

      {#if selectedChart}
        <ConfigPanel
          chart={selectedChart}
          dataApiOk={dataApiOk}
          refreshingId={refreshingId}
          onChanged={onChartChanged}
          onTest={() => (testOpen = true)}
          onAddDataset={openAddDialog}
          onRefresh={(ds) => void refreshDataset(ds)}
          tablesEntry={tablesEntry}
          databasesEntry={databasesEntry}
          schemasEntry={schemasEntry}
          onTableChange={(ds) => void onDatasetTableChange(ds)}
          onReloadTables={(ds) => void reloadDatasetTables(ds)}
          onSetDisplayMode={(ds, mode) => void setDatasetDisplayMode(ds, mode)}
          onEditDataset={(ds) => openEditDataset(ds)}
        />
      {:else if project}
        <aside class="wb-config">
          <div class="empty-state">
            <span>还没有选中图表</span>
            <span>在画布或项目树里选择一个图表，或右键目录「新建图表文件」。</span>
          </div>
        </aside>
      {/if}
    </div>
  {/if}

  <!-- 项目树右键菜单 -->
  {#if menu}
    <div class="ctx-menu" style={`left:${menu.x}px;top:${menu.y}px`} role="menu" onclick={(e) => e.stopPropagation()}>
      <div class="tree-menu-label">{menu.kind === "project" ? "项目" : menu.kind === "folder" ? "目录" : "图表文件"} · {menu.name}</div>
      {#if menu.kind === "project"}
        <button class="ctx-item" onclick={() => void menuAction("new-project")}><i class="fa-solid fa-diagram-project ctx-ico"></i>新建项目</button>
        <button class="ctx-item" onclick={() => void menuAction("new-folder")}><i class="fa-solid fa-folder-plus ctx-ico"></i>新建目录</button>
        <button class="ctx-item" onclick={() => void menuAction("new-chart")}><i class="fa-solid fa-chart-line ctx-ico"></i>新建图表文件</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick={() => void menuAction("rename")}><i class="fa-solid fa-pen ctx-ico"></i>重命名</button>
        <button class="ctx-item" class:disabled={!canPasteInto(null)} disabled={!canPasteInto(null)} onclick={() => void menuAction("paste")}><i class="fa-regular fa-paste ctx-ico"></i>粘贴{clipboard ? `「${clipboard.name}」` : ""}</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" onclick={() => void menuAction("delete")}><i class="fa-regular fa-trash-can ctx-ico"></i>删除项目</button>
      {:else if menu.kind === "folder"}
        {@const depth = folderDepth(menu.id)}
        <button class="ctx-item" class:disabled={depth >= 3} disabled={depth >= 3} onclick={() => void menuAction("new-folder")}><i class="fa-solid fa-folder-plus ctx-ico"></i>{depth >= 3 ? "新建子目录（已达 3 层上限）" : "新建子目录"}</button>
        <button class="ctx-item" onclick={() => void menuAction("new-chart")}><i class="fa-solid fa-chart-line ctx-ico"></i>新建图表文件</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick={() => void menuAction("rename")}><i class="fa-solid fa-pen ctx-ico"></i>重命名</button>
        <button class="ctx-item" onclick={() => void menuAction("copy")}><i class="fa-regular fa-copy ctx-ico"></i>复制</button>
        <button class="ctx-item" onclick={() => void menuAction("cut")}><i class="fa-solid fa-scissors ctx-ico"></i>剪切</button>
        <button class="ctx-item" class:disabled={!canPasteInto(menu.id)} disabled={!canPasteInto(menu.id)} onclick={() => void menuAction("paste")}><i class="fa-regular fa-paste ctx-ico"></i>粘贴{clipboard ? `「${clipboard.name}」` : ""}</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" onclick={() => void menuAction("delete")}><i class="fa-regular fa-trash-can ctx-ico"></i>删除目录</button>
      {:else}
        {@const cpid = chartParentId(menu.id)}
        <button class="ctx-item" onclick={() => void menuAction("open")}><i class="fa-solid fa-arrow-up-right-from-square ctx-ico"></i>打开</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick={() => void menuAction("rename")}><i class="fa-solid fa-pen ctx-ico"></i>重命名</button>
        <button class="ctx-item" onclick={() => void menuAction("copy")}><i class="fa-regular fa-copy ctx-ico"></i>复制</button>
        <button class="ctx-item" onclick={() => void menuAction("cut")}><i class="fa-solid fa-scissors ctx-ico"></i>剪切</button>
        <button class="ctx-item" class:disabled={!canPasteInto(cpid)} disabled={!canPasteInto(cpid)} onclick={() => void menuAction("paste")}><i class="fa-regular fa-paste ctx-ico"></i>粘贴{clipboard ? `「${clipboard.name}」` : ""}</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" onclick={() => void menuAction("delete")}><i class="fa-regular fa-trash-can ctx-ico"></i>删除图表文件</button>
      {/if}
    </div>
  {/if}

  <!-- 测试图表弹窗 -->
  {#if testOpen && selectedChart}
    <TestChartModal chart={selectedChart} onClose={() => (testOpen = false)} />
  {/if}

  <!-- 添加数据源弹窗 -->
  {#if dsModal}
    <div class="modal-overlay" role="dialog" aria-modal="true" aria-label={dsIntent === "chart" ? "表转图表" : dsIntent === "edit" ? "编辑数据源" : "添加数据源"} onclick={(e) => { if (e.target === e.currentTarget) dsModal = false; }}>
      <div class="modal-box">
        <div class="modal-head">
          <h3>{dsIntent === "chart" ? "表转图表" : dsIntent === "edit" ? "编辑数据源" : "添加数据源"}</h3>
          <button class="modal-close" onclick={() => (dsModal = false)} aria-label="关闭">×</button>
        </div>
        <div class="modal-body">
          {#if dsIntent === "chart"}
            <p class="hint" style="margin-top:0">选择连接、数据库、Schema 和表 → 新建图表「<b>{dsTable || "表名"} · 图表</b>」并预填表模式数据源，随后自动按只读 SELECT 取数。图表类型按 X 字段自动推荐（时间类字段用折线图，其余用柱状图），X / Y 字段可先确认再生成。</p>
          {:else if dsIntent === "edit"}
            <p class="hint" style="margin-top:0">查看并修改该数据源的完整配置：连接、数据库 / Schema、表或只读 SQL、X / Y 字段、行数上限与名称。修改取数方式、连接或字段映射后保存会清空旧数据并重新取数；仅修改名称不会重新取数。</p>
          {/if}
          {#if !connections}
            <div class="notice warn">当前宿主未提供连接列表（需要 host.connections:read 与 connectionsApi），无法添加数据源。</div>
          {:else if !connections.length}
            <div class="notice warn">还没有已保存的数据库连接。请先在 DBX 中添加 SQL 数据库连接并打开它。</div>
          {:else}
            {#if !connections.some((c) => c.connected)}
              <div class="notice warn">当前没有已打开的数据库连接：请先在 DBX 中打开连接，本弹窗会自动刷新状态（回到本窗口时 / 弹窗打开期间每 3 秒刷新一次）。</div>
            {:else if !connections.some((c) => c.id === dsConnId && c.connected)}
              <div class="notice warn">请选择一个已打开的数据库连接。</div>
            {/if}
            <div class="field">
              <label for="ds-conn">数据库连接（DBX 已保存 · 仅可使用已打开的 SQL 连接）<button type="button" class="link-btn" onclick={(e) => { e.preventDefault(); void refreshConnections(); }}>刷新状态</button></label>
              <select id="ds-conn" class="select" value={dsConnId} onchange={(e) => { dsConnId = e.currentTarget.value; void refreshModalCatalog("connection"); }}>
                {#if dsConnId && !connections.some((c) => c.id === dsConnId)}
                  <option value={dsConnId}>原连接（当前不可用）</option>
                {/if}
                {#each connections as c}
                  <option value={c.id} disabled={!c.connected}>{c.dbType || "DB"} · {c.name}{c.connected ? "（已打开）" : "（未打开）"}</option>
                {/each}
              </select>
            </div>
            {#if dsIntent !== "chart"}
              <div class="field">
                <label for="ds-name">数据集名称</label>
                <input id="ds-name" class="input" bind:value={dsName} placeholder="例如：月活跃分析" maxlength="80" />
              </div>
              <div class="field-row">
                <div class="field">
                  <label>取数方式</label>
                  <div class="seg">
                    <button class:active={dsMode === "table"} onclick={() => (dsMode = "table")}>表</button>
                    <button class:active={dsMode === "sql"} onclick={() => (dsMode = "sql")}>自定义 SQL</button>
                  </div>
                </div>
                <div class="field">
                  <label for="ds-max-rows">最多行数（单次查询）</label>
                  <select id="ds-max-rows" class="select" bind:value={dsMaxRows}>
                    <option value={5000}>5000 行（默认 · 宿主上限）</option>
                    <option value={2000}>2000 行</option>
                    <option value={1000}>1000 行</option>
                    <option value={500}>500 行</option>
                  </select>
                </div>
              </div>
            {/if}
            {#if dsMode === "table"}
              {@const dbEntry = databasesEntry(dsConnId)}
              {@const schEntry = schemasEntry(dsConnId, dsDb || null)}
              <div class="field-row">
                <div class="field" style="max-width:112px"><label for="ds-db">数据库 <button type="button" class="link-btn" onclick={() => void refreshModalCatalog("refresh")}>刷新</button></label>
                  <select id="ds-db" class="select" value={dsDb} disabled={dbEntry.loading || !dbEntry.items.length} onchange={(e) => { dsDb = e.currentTarget.value; dsSchema = ""; void refreshModalCatalog("database"); }}>
                    <option value="">{dbEntry.loading ? "加载中…" : dbEntry.items.length ? "（默认）" : "（不可用）"}</option>
                    {#if dsDb && !dbEntry.items.includes(dsDb)}<option value={dsDb}>{dsDb}</option>{/if}
                    {#each dbEntry.items as d}<option value={d}>{d}</option>{/each}
                  </select>
                </div>
                <div class="field" style="max-width:104px"><label for="ds-schema">Schema</label>
                  <select id="ds-schema" class="select" value={dsSchema} disabled={schEntry.loading || !schEntry.items.length} onchange={(e) => { dsSchema = e.currentTarget.value; void refreshModalCatalog("schema"); }}>
                    <option value="">{schEntry.loading ? "加载中…" : schEntry.items.length ? "（默认）" : "（不适用）"}</option>
                    {#if dsSchema && !schEntry.items.includes(dsSchema)}<option value={dsSchema}>{dsSchema}</option>{/if}
                    {#each schEntry.items as s}<option value={s}>{s}</option>{/each}
                  </select>
                </div>
                <div class="field"><label for="ds-table">表名 <button type="button" class="link-btn" onclick={() => void refreshModalCatalog("refresh")}>刷新表列表</button></label>
                  <select id="ds-table" class="select" value={dsTable} disabled={dsTables.loading || !dsTables.items.length} onchange={(e) => { dsTable = e.currentTarget.value; void refreshModalColumns(); }}>
                    {#if dsTables.loading}<option value="">加载表列表…</option>
                    {:else if !dsTables.items.length}<option value="">没有可选表</option>{/if}
                    {#each dsTables.items as t}<option value={t}>{t}</option>{/each}
                  </select>
                </div>
              </div>
              {#if dbEntry.error}<p class="hint" style="color:#B91C1C;margin-top:-3px">读取数据库列表失败：{dbEntry.error}</p>{/if}
              {#if schEntry.error}<p class="hint" style="color:#B91C1C;margin-top:-3px">读取 Schema 列表失败：{schEntry.error}</p>{/if}
              {#if dsTables.error}
                <p class="hint" style="color:#B91C1C;margin-top:-3px">读取表列表失败：{dsTables.error}。请确认连接已打开并已授权只读访问，然后点「刷新表列表」。</p>
              {/if}
              <div class="field-row">
                <div class="field"><label for="ds-x">X 字段</label>
                  <select id="ds-x" class="select" bind:value={dsX} disabled={!dsColumns.length || dsColsLoading}>
                    {#if !dsColumns.length}<option value="">{dsColsLoading ? "读取字段…" : "先选择表"}</option>{/if}
                    {#each dsColumns as col}<option value={col}>{col}</option>{/each}
                  </select>
                </div>
                <div class="field"><label for="ds-y">Y 字段</label>
                  <select id="ds-y" class="select" bind:value={dsY} disabled={!dsColumns.length || dsColsLoading}>
                    {#if !dsColumns.length}<option value="">{dsColsLoading ? "读取字段…" : "先选择表"}</option>{/if}
                    {#each dsColumns as col}<option value={col}>{col}</option>{/each}
                  </select>
                </div>
              </div>
              {#if dsColsLoading}<p class="hint" style="margin-top:-3px"><span class="spinner" style="width:12px;height:12px;vertical-align:-2px"></span> 正在读取字段列表…</p>{/if}
              {#if dsColsError}<p class="hint" style="color:#B91C1C;margin-top:-3px">读取字段失败：{dsColsError}</p>{/if}
            {:else}
              <div class="field">
                <label for="ds-sql">只读 SQL（单条语句）</label>
                <textarea id="ds-sql" class="textarea" rows="4" bind:value={dsSql} spellcheck="false" placeholder="SELECT ..."></textarea>
              </div>
            {/if}
            <p class="hint">
              {#if dsIntent === "chart"}
                确认后新建图表并预填数据源，随即执行 COUNT(*) 与只读查询取数（超过每页行数会弹出分页取数设置）；写操作、DDL 与多语句会被 DBX 宿主拒绝；首次使用该连接时由 DBX 弹窗授权只读访问。
              {:else if dsIntent === "edit"}
                修改连接、取数方式、表 / SQL 或 X / Y 字段并保存后会清空该数据源的旧数据与缓存并重新取数（超过每页行数会弹出分页取数设置）；只改名称 / 行数上限不会重新取数。所有查询仍经 DBX 只读闸门。
              {:else}
                确认后通过 host.data:read 执行单条只读查询（默认最多 5000 行，受 DBX 宿主单次上限与 8 MiB 响应限制）；写操作、DDL 与多语句会被 DBX 宿主拒绝；首次使用该连接时由 DBX 弹窗授权只读访问。
              {/if}
            </p>
          {/if}
        </div>
        <div class="modal-foot">
          <button class="btn-ghost" onclick={() => (dsModal = false)}>取消</button>
          <button class="btn-primary" disabled={!connections || !connections.length || dsAdding || (dsIntent !== "edit" && !connections.some((c) => c.id === dsConnId && c.connected))} onclick={() => void confirmAddDataset()}>
            {#if dsAdding}{dsIntent === "chart" ? "生成中…" : dsIntent === "edit" ? "保存中…" : "添加中…"}{:else}{dsIntent === "chart" ? "生成图表并取数" : dsIntent === "edit" ? "保存修改" : "添加并取数"}{/if}
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- 通用输入弹窗 -->
  {#if promptDlg}
    <div class="modal-overlay" role="dialog" aria-modal="true" onclick={(e) => { if (e.target === e.currentTarget) promptDlg = null; }}>
      <div class="modal-box" style="max-width:380px">
        <div class="modal-head"><h3>{promptDlg.title}</h3><button class="modal-close" onclick={() => (promptDlg = null)} aria-label="关闭">×</button></div>
        <div class="modal-body">
          <div class="field" style="margin:0">
            <label for="prompt-input">{promptDlg.label}</label>
            <input id="prompt-input" class="input" value={promptDlg.value} maxlength="80" oninput={(e) => { if (promptDlg) promptDlg.value = e.currentTarget.value; }} onkeydown={(e) => { if (e.key === "Enter") { e.preventDefault(); void confirmPrompt(); } }} />
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn-ghost" onclick={() => (promptDlg = null)}>取消</button>
          <button class="btn-primary" onclick={() => void confirmPrompt()}>确定</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- 通用确认弹窗 -->
  {#if confirmDlg}
    <div class="modal-overlay" role="dialog" aria-modal="true" onclick={(e) => { if (e.target === e.currentTarget) confirmDlg = null; }}>
      <div class="modal-box" style="max-width:400px">
        <div class="modal-head"><h3>{confirmDlg.title}</h3><button class="modal-close" onclick={() => (confirmDlg = null)} aria-label="关闭">×</button></div>
        <div class="modal-body"><p class="confirm-text">{confirmDlg.text}</p></div>
        <div class="modal-foot">
          <button class="btn-ghost" onclick={() => (confirmDlg = null)}>取消</button>
          <button class={confirmDlg.danger ? "btn-danger" : "btn-primary"} onclick={() => void confirmConfirm()}>{confirmDlg.okLabel || "删除"}</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- 图表大图查看（类似结果视图的大图页） -->
  {#if openedChart}
    <ChartViewer chart={openedChart} onClose={() => (openedChartId = null)} />
  {/if}

  <!-- 分页取数设置 -->
  {#if fetchDialog}
    <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="分页取数设置" onclick={(e) => { if (e.target === e.currentTarget) fetchDialog = null; }}>
      <div class="modal-box" style="max-width:520px">
        <div class="modal-head"><h3>分页取数设置</h3><button class="modal-close" onclick={() => (fetchDialog = null)} aria-label="关闭">×</button></div>
        <div class="modal-body">
          {#if fetchDialog.total !== null && fetchDialog.total > settings.largePromptThreshold}
            <div class="notice warn">查询结果约 <b>{fetchDialog.total}</b> 行，超过 {settings.largePromptThreshold} 行。建议优先在 SQL 中使用聚合 / 分桶（GROUP BY、INTERVAL / date_trunc 等）减少行数再取数；仍要取全量时可以继续分页拉取全部数据，图表默认展示降采样后的点。</div>
          {:else if fetchDialog.total !== null}
            <p class="hint" style="margin-top:0">查询条件共约 <b>{fetchDialog.total}</b> 行。将按每页行数自动分页取回，全部数据缓存在插件 sidecar，图表默认绘制降采样后的点（可切换原始）。</p>
          {:else}
            <div class="notice warn">暂时无法统计总行数{fetchDialog.countError ? `（${fetchDialog.countError}）` : ""}，将按分页继续尝试，取到不足一页为止。</div>
          {/if}
          <div class="field-row">
            <div class="field"><label for="fd-page-size">每页行数（100–5000）</label>
              <input id="fd-page-size" class="input" type="number" min="100" max="5000" step="100" bind:value={fetchDialog.pageSize} />
            </div>
            <div class="field"><label for="fd-strategy">分页方式</label>
              <select id="fd-strategy" class="select" bind:value={fetchDialog.strategy}>
                <option value="offset">OFFSET 分页（无需排序键）</option>
                <option value="keyset">Keyset 游标（需唯一排序键，推荐大表）</option>
              </select>
            </div>
          </div>
          {#if fetchDialog.strategy === "keyset"}
            <div class="field"><label for="fd-sort-key">排序键字段（主键 / 时间+主键，唯一且可排序）</label>
              <input id="fd-sort-key" class="input" bind:value={fetchDialog.sortKey} placeholder="例如 id 或 ts" maxlength="80" />
            </div>
            <p class="hint" style="margin-top:-4px">Keyset 分页按该字段上一页最后一个值继续下一页（WHERE 键 &gt; 上一页末值 ORDER BY 键）。字段不唯一时会漏行，请确认唯一定序。</p>
          {/if}
          <p class="hint">当前设置：每页默认 {settings.pageSize} 行 · 同连接并发 {settings.concurrency}（OFFSET 分页按批并行，Keyset 顺序拉取）· 单次任务最多 {settings.maxFetchRows} 行 · 原始模式上限 {settings.rawLimit || "不限"} 点 · 展示预算 {settings.perSeriesPoints} 点/系列。可在顶栏「设置」里修改。</p>
        </div>
        <div class="modal-foot">
          <button class="btn-ghost" onclick={dismissFetchDialog}>取消，先改 SQL 聚合</button>
          <button class="btn-primary" onclick={confirmFetchDialog}>开始分页取数</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- 插件设置 -->
  {#if settingsOpen}
    <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="插件设置" onclick={(e) => { if (e.target === e.currentTarget) settingsOpen = false; }}>
      <div class="modal-box" style="max-width:600px">
        <div class="modal-head"><h3>设置 · 大数据取数与渲染</h3><button class="modal-close" onclick={() => (settingsOpen = false)} aria-label="关闭">×</button></div>
        <div class="modal-body">
          <div class="field-row">
            <div class="field"><label for="st-page-size">每页行数（500–5000）</label><input id="st-page-size" class="input" type="number" min="500" max="5000" step="100" bind:value={settingsDraft.pageSize} /></div>
            <div class="field"><label for="st-concurrency">同连接并发（1–4）</label><input id="st-concurrency" class="input" type="number" min="1" max="4" bind:value={settingsDraft.concurrency} /></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="st-per-series">每系列点数（500–10000）</label><input id="st-per-series" class="input" type="number" min="500" max="10000" step="100" bind:value={settingsDraft.perSeriesPoints} /></div>
            <div class="field"><label for="st-total-points">总点数预算（2000–100000）</label><input id="st-total-points" class="input" type="number" min="2000" max="100000" step="500" bind:value={settingsDraft.totalPoints} /></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="st-raw-limit">原始模式上限（0=不限，可能卡顿）</label><input id="st-raw-limit" class="input" type="number" min="0" max="1000000" step="5000" bind:value={settingsDraft.rawLimit} /></div>
            <div class="field"><label for="st-large-prompt">大表聚合提示阈值（行）</label><input id="st-large-prompt" class="input" type="number" min="5000" max="10000000" step="5000" bind:value={settingsDraft.largePromptThreshold} /></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="st-max-fetch">单次任务最大行数</label><input id="st-max-fetch" class="input" type="number" min="1000" max="10000000" step="10000" bind:value={settingsDraft.maxFetchRows} /></div>
            <div class="field"><label for="st-cache-mb">数据集缓存上限（MB，LRU）</label><input id="st-cache-mb" class="input" type="number" min="10" max="102400" step="10" bind:value={settingsDraft.cacheLimitMb} /></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="st-default-mode">新建缓存的默认渲染模式</label>
              <select id="st-default-mode" class="select" bind:value={settingsDraft.defaultMode}>
                <option value="downsample">降采样（推荐）</option>
                <option value="raw">原始点</option>
              </select>
            </div>
            <div class="field"><label>渐进式绘制</label>
              <label class="check" style="margin-top:6px"><input type="checkbox" bind:checked={settingsDraft.progressive} /> 边取边画（先出预览再增量更新）</label>
            </div>
          </div>
          <p class="hint">保存后立即生效：新取数使用新值；已有缓存数据切换显示模式时按新预算重算降采样层级。并发数用于 OFFSET 分页的并行批次；Keyset 分页需要按上一页游标顺序拉取。超过宿主的数值会被自动夹紧。</p>
        </div>
        <div class="modal-foot">
          <button class="btn-ghost" onclick={() => (settingsOpen = false)}>取消</button>
          <button class="btn-primary" disabled={settingsSaving} onclick={() => void saveSettings()}>{settingsSaving ? "保存中…" : "保存设置"}</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- 取数任务进度 -->
  {#if activeJob}
    <div class="job-banner" role="status">
      <span class="spinner" style="width:14px;height:14px"></span>
      <span>正在分页取数「{activeJob.dsName}」：已取 <b>{activeJob.fetched}</b>{activeJob.total !== null ? ` / 约 ${activeJob.total}` : ""} 行 · 第 {activeJob.pages} 页（每页 {activeJob.pageSize}）</span>
      <button class="btn-ghost" onclick={cancelActiveJob}>取消取数</button>
    </div>
  {/if}

  <div class="toast" class:show={toastVisible} class:err={toastKind === "err"} role="status" aria-live="polite">{toastText}</div>
</div>
