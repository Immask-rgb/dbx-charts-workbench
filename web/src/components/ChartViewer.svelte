<script lang="ts">
  import { onDestroy } from "svelte";
  import EChart from "./EChart.svelte";
  import { buildOption, kindLabel, safeFileName } from "../lib/chart";
  import { chartDocCsv, copyPngBytes, dataUrlToBytes, saveBytes } from "../lib/export";
  import type { ChartDoc } from "../lib/types";

  let { chart, onClose }: { chart: ChartDoc; onClose: () => void } = $props();

  let echart: any = null;
  let tab = $state<"chart" | "table">("chart");
  let menu = $state<{ x: number; y: number } | null>(null);
  let flash = $state("");
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let busy = $state(false);

  let option = $derived(buildOption(chart));
  let empty = $derived(!chart.datasets?.length || !chart.datasets.some((d) => (d.values || []).some((v) => v !== null && v !== undefined)));
  let totalRows = $derived((chart.datasets || []).reduce((s, d) => s + (d.xValues?.length || 0), 0));
  let previewRows = $derived.by(() => {
    const out: { series: string; x: unknown; y: unknown }[] = [];
    for (const ds of chart.datasets || []) {
      const xs = ds.xValues || [];
      const ys = ds.values || [];
      for (let i = 0; i < xs.length && out.length < 500; i += 1) out.push({ series: ds.name, x: xs[i], y: ys[i] });
    }
    return out;
  });

  function setFlash(msg: string) {
    flash = msg;
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (flash = ""), 2400);
  }
  function openMenuAt(x: number, y: number) {
    const maxX = typeof window !== "undefined" ? window.innerWidth - 210 : x;
    const maxY = typeof window !== "undefined" ? window.innerHeight - 150 : y;
    menu = { x: Math.max(8, Math.min(x, maxX)), y: Math.max(8, Math.min(y, maxY)) };
  }
  function onChartContextMenu(e: MouseEvent) {
    if (empty || tab !== "chart") return;
    e.preventDefault();
    openMenuAt(e.clientX + 2, e.clientY + 2);
  }
  function pngUrl(): string | null {
    return echart?.getDataURL?.({ pixelRatio: 2, backgroundColor: "#ffffff" }) ?? null;
  }
  function baseName(): string {
    return safeFileName(chart.title || chart.name, "chart");
  }
  async function exportPng() {
    menu = null;
    const url = pngUrl();
    if (!url) {
      setFlash("图表尚未渲染，无法导出");
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const res = await saveBytes(dataUrlToBytes(url), `${baseName()}.png`, "image/png");
      setFlash(res === "saved" ? "图片已保存" : "已取消保存");
    } catch {
      setFlash("保存图片失败");
    }
    busy = false;
  }
  async function copyImage() {
    menu = null;
    if (busy) return;
    const url = pngUrl();
    if (!url) {
      setFlash("图表尚未渲染，无法复制");
      return;
    }
    busy = true;
    try {
      const ok = await copyPngBytes(dataUrlToBytes(url));
      setFlash(ok ? "已复制完整图片到剪贴板" : "复制图片失败，请改用「保存图片为 PNG」");
    } catch {
      setFlash("复制图片失败，请改用「保存图片为 PNG」");
    }
    busy = false;
  }
  async function exportCsv() {
    menu = null;
    if (busy) return;
    busy = true;
    try {
      const res = await saveBytes(new TextEncoder().encode(chartDocCsv(chart)), `${baseName()}.csv`, "text/csv;charset=utf-8");
      setFlash(res === "saved" ? "数据已导出为 CSV" : "已取消导出");
    } catch {
      setFlash("导出 CSV 失败");
    }
    busy = false;
  }

  onDestroy(() => {
    if (flashTimer) clearTimeout(flashTimer);
  });
</script>

<svelte:window
  onclick={() => (menu = null)}
  onkeydown={(e) => {
    if (e.key === "Escape") {
      if (menu) menu = null;
      else onClose();
    }
  }}
/>

<div class="chart-viewer" role="dialog" aria-modal="true" aria-label={`查看图表 ${chart.title || chart.name}`}>
  <div class="cv-head">
    <button class="cv-back" type="button" onclick={onClose} title="返回工作台（Esc）"><i class="fa-solid fa-arrow-left"></i> 返回工作台</button>
    <div class="cv-title">
      <span class="chart-type-badge">{kindLabel(chart.kind)}</span>
      <b title={chart.title || chart.name}>{chart.title || chart.name}</b>
      <span class="badge-soft">{totalRows} 点 · {chart.datasets?.length ?? 0} 个数据源</span>
    </div>
    <div class="cv-actions">
      <button class="tool-btn" type="button" onclick={() => (tab = tab === "chart" ? "table" : "chart")}><i class="fa-solid fa-table"></i> {tab === "chart" ? "数据表格" : "图表"}</button>
      <button class="tool-btn" type="button" disabled={empty || tab !== "chart"} onclick={() => void copyImage()}><i class="fa-regular fa-copy"></i> 复制图片</button>
      <button class="tool-btn" type="button" disabled={empty || tab !== "chart"} onclick={() => void exportPng()}><i class="fa-solid fa-download"></i> 导出图片</button>
      <button class="tool-btn" type="button" disabled={totalRows === 0} onclick={() => void exportCsv()}><i class="fa-solid fa-table"></i> 导出 CSV</button>
    </div>
  </div>

  {#if tab === "chart"}
    <div class="cv-chart" oncontextmenu={onChartContextMenu}>
      {#if empty}
        <div class="empty-state" style="flex:1"><b>暂无数据</b><span>返回工作台，在右侧「数据源」添加数据源并取数后再查看大图</span></div>
      {:else}
        <EChart bind:this={echart} {option} height={560} />
      {/if}
    </div>
  {:else}
    <div class="cv-table-wrap">
      <table class="res-table">
        <thead><tr><th>系列</th><th>{chart.xName || "X"}</th><th>{chart.yName || "Y"}</th></tr></thead>
        <tbody>
          {#each previewRows as r}
            <tr><td>{r.series}</td><td>{r.x === null || r.x === undefined ? "∅" : String(r.x)}</td><td>{r.y === null || r.y === undefined ? "∅" : String(r.y)}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if totalRows > 500}<p class="hint">仅预览前 500 行（共 {totalRows} 点）；完整数据请使用「导出 CSV」。</p>{/if}
    </div>
  {/if}

  {#if flash}<div class="cv-flash" role="status">{flash}</div>{/if}

  {#if menu}
    <div class="chart-menu" style={`left:${menu.x}px;top:${menu.y}px`} role="menu" onclick={(e) => e.stopPropagation()}>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void copyImage()}><i class="fa-regular fa-copy"></i> 复制图片（完整图表）</button>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void exportPng()}><i class="fa-solid fa-download"></i> 保存图片为 PNG…</button>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void exportCsv()}><i class="fa-solid fa-table"></i> 导出数据为 CSV…</button>
    </div>
  {/if}
</div>
