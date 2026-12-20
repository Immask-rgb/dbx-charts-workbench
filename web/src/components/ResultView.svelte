<script lang="ts">
  import { onMount } from "svelte";
  import EChart from "./EChart.svelte";
  import { buildOption, defaultChartDoc, emptyDataset, guessFields, kindLabel, safeFileName, toNumber, DEFAULT_WORKBENCH_ID } from "../lib/chart";
  import { copyPngBytes, dataUrlToBytes, saveBytes } from "../lib/export";
  import { errorText, type DbxEnv } from "../lib/dbx";
  import type { ChartDoc, ChartKind, FolderNode, Project, ProjectMeta } from "../lib/types";

  let { env }: { env: DbxEnv } = $props();

  interface Snapshot {
    columns: string[];
    rows: unknown[][];
    truncated: boolean;
    sql: string;
    connectionId: string | null;
    database: string | null;
    schema: string | null;
  }

  function normalizeSnapshot(ctx: any): Snapshot {
    const r = ctx?.result ?? {};
    const colsRaw = Array.isArray(r.columns) ? r.columns : [];
    const columns = colsRaw.map((c: any) => (typeof c === "string" ? c : String(c?.name ?? ""))).filter(Boolean);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return {
      columns,
      rows,
      truncated: Boolean(r.truncated),
      sql: String(r.sql ?? ctx?.sql ?? ""),
      connectionId: r.connectionId ?? ctx?.connectionId ?? null,
      database: r.database ?? ctx?.database ?? null,
      schema: r.schema ?? ctx?.schema ?? null,
    };
  }

  let snapshot = $state<Snapshot>({ columns: [], rows: [], truncated: false, sql: "", connectionId: null, database: null, schema: null });
  let chart = $state<ChartDoc | null>(null);
  let echart: any = null;
  let chartMenu = $state<{ x: number; y: number } | null>(null);
  let tab = $state<"chart" | "grid">("chart");
  let projects = $state<ProjectMeta[]>([]);
  let projectId = $state("");
  let folders = $state<FolderNode[]>([]);
  let folderId = $state("");
  let chartName = $state("查询结果图表");
  let saving = $state(false);
  let savedInfo = $state<{ projectId: string; chartId: string } | null>(null);
  let loading = $state(true);
  let loadError = $state("");
  let toastText = $state("");
  let toastErr = $state(false);
  let toastVisible = $state(false);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function toast(msg: string, err = false) {
    toastText = msg;
    toastErr = err;
    toastVisible = true;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastVisible = false), 3200);
  }

  function call<T = any>(method: string, params: any = {}, timeoutMs = 20000): Promise<T> {
    return env.api.invoke(method, params, { timeoutMs }) as Promise<T>;
  }

  /** Build a temporary chart document from the query-result snapshot (nothing is written yet). */
  function buildFromSnapshot() {
    const s = snapshot;
    const numeric = s.columns.map((_, i) => s.rows.some((r) => toNumber(Array.isArray(r) ? r[i] : null) !== null));
    const numericCount = numeric.filter(Boolean).length;
    const looksTime = s.columns.some((n) => /date|time|month|year|day|日期|时间|月份|月|年/i.test(n));
    let kind: ChartKind = "bar";
    if (numericCount >= 2) kind = looksTime ? "line" : "scatter";
    else if (numericCount >= 1) kind = looksTime ? "line" : "bar";
    const guessed = guessFields(s.columns, s.rows, numeric);
    const xi = s.columns.indexOf(guessed.xField);
    const yi = s.columns.indexOf(guessed.yField);
    const xValues = s.rows.map((r) => {
      const v = Array.isArray(r) ? r[xi] : null;
      if (v === null || v === undefined) return null;
      return typeof v === "object" ? JSON.stringify(v) : (v as string | number);
    });
    const values = s.rows.map((r) => toNumber(Array.isArray(r) ? r[yi] : null));
    const doc = defaultChartDoc(kind, chartName);
    doc.title = chartName;
    doc.xName = guessed.xField || "X";
    doc.yName = guessed.yField || "Y";
    doc.datasets = [
      emptyDataset({
        name: "查询结果",
        connectionId: s.connectionId,
        conn: "查询结果",
        connKey: "other",
        database: s.database,
        schema: s.schema,
        mode: "sql",
        sql: s.sql,
        columns: s.columns,
        xField: guessed.xField,
        yField: guessed.yField,
        rows: s.rows.length,
        fetchedAt: "",
        truncated: s.truncated,
        xValues,
        values,
      }),
    ];
    chart = doc;
  }

  async function loadFolders(pid: string) {
    folders = [];
    folderId = "";
    if (!pid) return;
    try {
      const p = await call<Project>("charts/get_project", { projectId: pid });
      folders = p.folders || [];
    } catch {
      folders = [];
    }
  }

  async function chooseProject(pid: string) {
    projectId = pid;
    await loadFolders(pid);
  }

  function folderLabel(id: string): string {
    const parts: string[] = [];
    let cur: FolderNode | undefined = folders.find((f) => f.id === id);
    let guard = 0;
    while (cur && guard++ < 64) {
      parts.unshift(cur.name);
      const parent = cur.parentId;
      cur = parent ? folders.find((f) => f.id === parent) : undefined;
    }
    return parts.join(" / ");
  }

  async function ensureProject(): Promise<string> {
    if (projectId && projects.some((p) => p.id === projectId)) return projectId;
    if (projects.length) {
      projectId = projects[0].id;
      await loadFolders(projectId);
      return projectId;
    }
    const name = "我的图表";
    const created = await call<Project>("charts/create_project", { name });
    projects = [...projects, { id: created.id, name: created.name, createdAt: created.createdAt, updatedAt: created.updatedAt }];
    projectId = created.id;
    folders = [];
    folderId = "";
    return projectId;
  }

  async function saveToProject(openAfter = false) {
    if (!chart || saving) return;
    saving = true;
    try {
      const pid = await ensureProject();
      const nm = chartName.trim() || "查询结果图表";
      const doc = $state.snapshot(chart) as ChartDoc;
      doc.name = nm;
      doc.title = nm;
      doc.id = "";
      const res = await call<any>("charts/create_chart", { projectId: pid, parentId: folderId || null, name: nm, kind: doc.kind, chart: doc });
      savedInfo = { projectId: pid, chartId: res.id };
      toast(`已保存到项目「${projects.find((p) => p.id === pid)?.name ?? ""}」（${nm}）`);
      if (openAfter) {
        if (typeof env.api.openWorkbench === "function") {
          await env.api.openWorkbench(DEFAULT_WORKBENCH_ID, { projectId: pid, chartId: res.id });
        } else {
          toast("当前宿主不支持打开工作台（workbench 能力缺失）", true);
        }
      }
    } catch (e) {
      toast("保存失败：" + errorText(e), true);
    }
    saving = false;
  }

  function pngUrl(): string | null {
    return echart?.getDataURL?.({ pixelRatio: 2, backgroundColor: "#ffffff" }) ?? null;
  }
  async function exportChartPng() {
    chartMenu = null;
    const url = pngUrl();
    if (!url) {
      toast("图表尚未渲染完成，暂时无法导出图片", true);
      return;
    }
    try {
      const res = await saveBytes(dataUrlToBytes(url), `${safeFileName(chartName, "查询结果图表")}.png`, "image/png");
      toast(res === "saved" ? "已保存图片（PNG）" : "已取消保存");
    } catch {
      toast("保存图片失败", true);
    }
  }
  async function copyChartPng() {
    chartMenu = null;
    const url = pngUrl();
    if (!url) {
      toast("图表尚未渲染完成，暂时无法复制图片", true);
      return;
    }
    const ok = await copyPngBytes(dataUrlToBytes(url));
    toast(ok ? "已复制完整图片到剪贴板" : "复制图片失败，可改用「导出图片」", !ok);
  }
  function onChartContextMenu(e: MouseEvent) {
    if (snapshot.columns.length === 0 || snapshot.rows.length === 0) return;
    e.preventDefault();
    chartMenu = { x: Math.max(8, Math.min(e.clientX + 2, window.innerWidth - 210)), y: Math.max(8, Math.min(e.clientY + 2, window.innerHeight - 110)) };
  }

  async function copySql() {
    try {
      const text = snapshot.sql || "";
      if (typeof env.api.copy === "function") await env.api.copy(text);
      else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      toast(text ? "已复制 SQL" : "没有可复制的 SQL");
    } catch (e) {
      toast("复制失败：" + errorText(e), true);
    }
  }

  function exportCsv() {
    if (!snapshot.columns.length) {
      toast("没有可导出的列", true);
      return;
    }
    const csvCell = (v: unknown) => {
      const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      snapshot.columns.map(csvCell).join(","),
      ...snapshot.rows.map((r) => snapshot.columns.map((_, i) => csvCell(Array.isArray(r) ? r[i] : null)).join(",")),
    ];
    try {
      const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(chartName.trim() || "查询结果").replace(/[\\/:*?"<>|]/g, "_")}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`已导出 ${snapshot.rows.length} 行 CSV`);
    } catch (e) {
      toast("导出失败：" + errorText(e), true);
    }
  }

  onMount(() => {
    try {
      snapshot = normalizeSnapshot(env.context || {});
      buildFromSnapshot();
      void (async () => {
        try {
          const res = await call<{ projects: ProjectMeta[] }>("charts/list_projects");
          projects = res.projects || [];
          if (projects.length) {
            projectId = projects[0].id;
            await loadFolders(projectId);
          }
        } catch (e) {
          loadError = errorText(e);
        }
        loading = false;
      })();
    } catch (e) {
      loadError = errorText(e);
      loading = false;
    }
    return () => {
      if (toastTimer) clearTimeout(toastTimer);
    };
  });

  let option = $derived(chart ? buildOption(chart) : null);
  let rowCountText = $derived(`${snapshot.rows.length} 行${snapshot.truncated ? " · 已截断" : ""}`);
  let previewRows = $derived(snapshot.rows.slice(0, 500));
</script>

<svelte:window onclick={() => (chartMenu = null)} onkeydown={(e) => { if (e.key === "Escape") chartMenu = null; }} />

<div class="wb-app">
  <div class="wb-titlebar">
    <div class="wb-title-left">
      <span class="wb-logo"><i class="fa-solid fa-table-list"></i></span> 查询结果 <span class="page-badge">子页面 · 结果视图</span>
    </div>
    <div class="wb-crumb">{snapshot.database ? `${snapshot.database} @ 数据库` : ""}{#if snapshot.database}<span class="sep">/</span>{/if}<b>查询结果快照</b></div>
    <div class="wb-title-right"><span class="save-state" style="color:#86909C">{rowCountText}</span></div>
  </div>

  {#if loading}
    <div class="empty-state" style="flex:1"><span class="spinner"></span><span>正在生成图表推荐…</span></div>
  {:else if loadError}
    <div class="empty-state" style="flex:1"><b style="color:#B91C1C">结果视图无法加载</b><span>{loadError}</span></div>
  {:else if chart}
    <div class="res-wrap">
      <div class="res-tabs">
        <span class="res-tab active">结果</span>
        <span class="res-sql" title={snapshot.sql}>{snapshot.sql || "（无 SQL）"}</span>
      </div>
      <div class="res-toolbar">
        <div class="res-stats">共 <b>{snapshot.rows.length}</b> 行{snapshot.truncated ? " · 已截断" : ""} · 结果快照已就绪</div>
        <div class="res-actions">
          <button class="tool-btn" type="button" onclick={() => void copySql()}><i class="fa-regular fa-copy"></i> 复制 SQL</button>
          <button class="tool-btn" type="button" disabled={!snapshot.rows.length} onclick={exportCsv}><i class="fa-solid fa-download"></i> 导出 CSV</button>
          <button class="tool-btn primary" type="button" onclick={() => (tab = "chart")}><i class="fa-solid fa-chart-line"></i> 图表 <span class="new-badge">新</span></button>
        </div>
      </div>
      <div class="res-body">
        {#if tab === "chart"}
          <div class="res-chart-wrap">
            <div class="res-chart-main" oncontextmenu={onChartContextMenu}>
              <div class="res-chart-head">
                <b>{chartName}</b>
                <span class="badge-soft">{kindLabel(chart.kind)} · 按列类型自动推荐</span>
                <button class="tool-btn" type="button" onclick={() => (tab = "grid")}><i class="fa-solid fa-table"></i> 数据表格</button>
                <button class="tool-btn" type="button" disabled={snapshot.columns.length === 0 || snapshot.rows.length === 0} onclick={() => void copyChartPng()}><i class="fa-regular fa-copy"></i> 复制图片</button>
                <button class="tool-btn" type="button" disabled={snapshot.columns.length === 0 || snapshot.rows.length === 0} onclick={() => void exportChartPng()}><i class="fa-solid fa-download"></i> 导出图片</button>
              </div>
              {#if snapshot.columns.length === 0 || snapshot.rows.length === 0}
                <div class="empty-state">结果快照没有可用的列或行，无法生成图表。</div>
              {:else}
                <EChart bind:this={echart} option={option} height={340} />
              {/if}
            </div>
            <aside class="res-save-panel">
              <div class="save-title">保存到项目</div>
              <div class="field">
                <label for="rv-project">项目</label>
                <select id="rv-project" class="select" value={projectId} onchange={(e) => void chooseProject(e.currentTarget.value)}>
                  {#if !projects.length}<option value="">保存时自动创建「我的图表」</option>{/if}
                  {#each projects as p}<option value={p.id}>{p.name}</option>{/each}
                </select>
              </div>
              <div class="field">
                <label for="rv-folder">目录</label>
                <select id="rv-folder" class="select" value={folderId} onchange={(e) => (folderId = e.currentTarget.value)}>
                  <option value="">项目根（无目录）</option>
                  {#each folders as f}<option value={f.id}>{folderLabel(f.id)}</option>{/each}
                </select>
              </div>
              <div class="field">
                <label for="rv-name">图表名称</label>
                <input id="rv-name" class="input" bind:value={chartName} maxlength="80" />
              </div>
              <button class="btn-primary" type="button" disabled={saving || !snapshot.rows.length} onclick={() => void saveToProject(false)}>{saving ? "保存中…" : "保存到项目"}</button>
              <button class="btn-link" type="button" disabled={saving || !snapshot.rows.length} onclick={() => void saveToProject(true)}>在工作台打开</button>
              {#if savedInfo}<p class="saved-note">已保存，可在工作台继续配置与绘制。</p>{/if}
              <p class="hint">结果快照最多 500 行，超出会截断；更完整的数据可在已授权的只读连接上重新查询。</p>
            </aside>
          </div>
        {:else}
          <div class="res-grid-wrap">
            {#if !snapshot.columns.length}
              <div class="empty-state">结果快照没有列信息。</div>
            {:else}
              <table class="res-table">
                <thead><tr>{#each snapshot.columns as col}<th>{col}</th>{/each}</tr></thead>
                <tbody>
                  {#each previewRows as row}
                    <tr>{#each snapshot.columns as _, i}<td>{row?.[i] === null || row?.[i] === undefined ? "∅" : typeof row[i] === "object" ? JSON.stringify(row[i]) : String(row[i])}</td>{/each}</tr>
                  {/each}
                </tbody>
              </table>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if chartMenu}
    <div class="chart-menu" style={`left:${chartMenu.x}px;top:${chartMenu.y}px`} role="menu" onclick={(e) => e.stopPropagation()}>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void copyChartPng()}><i class="fa-regular fa-copy"></i> 复制图片（完整图表）</button>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void exportChartPng()}><i class="fa-solid fa-download"></i> 保存图片为 PNG…</button>
    </div>
  {/if}

  <div class="toast" class:show={toastVisible} class:err={toastErr} role="status" aria-live="polite">{toastText}</div>
</div>
