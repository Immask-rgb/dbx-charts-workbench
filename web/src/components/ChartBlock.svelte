<script lang="ts">
  import { onDestroy } from "svelte";
  import EChart from "./EChart.svelte";
  import { buildOption, kindLabel, safeFileName } from "../lib/chart";
  import { chartDocCsv, copyPngBytes, dataUrlToBytes, saveBytes } from "../lib/export";
  import type { ChartDoc } from "../lib/types";

  let { doc, selected, onSelect, onOpen }: { doc: ChartDoc; selected: boolean; onSelect: () => void; onOpen?: () => void } = $props();

  let echart: any = null;
  let option = $derived(buildOption(doc));
  let empty = $derived(!doc.datasets?.length || !doc.datasets.some((d) => (d.values || []).some((v) => v !== null && v !== undefined)));
  let updatedLabel = $derived(
    doc.updatedAt ? new Date(doc.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : "--",
  );

  // export menu (top-right ⋮ button and right-click on the chart area)
  let menu = $state<{ x: number; y: number } | null>(null);
  let flash = $state("");
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let busy = $state(false);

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
  function openMoreMenu(e: MouseEvent) {
    e.stopPropagation();
    if (menu) {
      menu = null;
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenuAt(r.right - 150, r.bottom + 6);
  }
  function onChartContextMenu(e: MouseEvent) {
    if (empty) return;
    e.preventDefault();
    e.stopPropagation();
    openMenuAt(e.clientX + 2, e.clientY + 2);
  }
  function pngUrl(): string | null {
    return echart?.getDataURL?.({ pixelRatio: 2, backgroundColor: "#ffffff" }) ?? null;
  }
  function baseName(): string {
    return safeFileName(doc.title || doc.name, "chart");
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
    } catch (e) {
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
    } catch (e) {
      setFlash("复制图片失败，请改用「保存图片为 PNG」");
    }
    busy = false;
  }

  async function exportCsv() {
    menu = null;
    if (busy) return;
    busy = true;
    try {
      const res = await saveBytes(new TextEncoder().encode(chartDocCsv(doc)), `${baseName()}.csv`, "text/csv;charset=utf-8");
      setFlash(res === "saved" ? "数据已导出为 CSV" : "已取消导出");
    } catch (e) {
      setFlash("导出 CSV 失败");
    }
    busy = false;
  }

  onDestroy(() => {
    if (flashTimer) clearTimeout(flashTimer);
  });
</script>

<svelte:window onclick={() => (menu = null)} onkeydown={(e) => { if (e.key === "Escape") menu = null; }} />

<div
  class="chart-card"
  class:selected
  role="button"
  tabindex="0"
  aria-pressed={selected}
  onclick={onSelect}
  ondblclick={(e) => { e.stopPropagation(); onOpen?.(); }}
  onkeydown={(e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect();
    }
  }}
>
  <div class="chart-head">
    <div class="chart-head-left">
      <span class="chart-type-badge">{kindLabel(doc.kind)}</span>
      <span class="chart-card-title" title={doc.name}>{doc.title || doc.name}</span>
    </div>
    <div class="chart-card-actions">
      <span class="selected-chip">已选中</span>
      {#if onOpen && !empty}
        <button class="icon-btn" type="button" title="打开图表（大图查看，也可双击卡片）" aria-label="打开图表" onclick={(e) => { e.stopPropagation(); onOpen?.(); }}><i class="fa-solid fa-arrow-up-right-from-square"></i></button>
      {/if}
      {#if !empty}
        <button class="icon-btn" type="button" title="保存图片为 PNG（使用 DBX 保存对话框）" aria-label="导出为图片" disabled={busy} onclick={(e) => { e.stopPropagation(); void exportPng(); }}><i class="fa-solid fa-download"></i></button>
      {/if}
      <button class="icon-btn" type="button" title="更多：复制图片 / 保存图片 / 导出 CSV" aria-label="更多" aria-haspopup="menu" aria-expanded={!!menu} onclick={openMoreMenu}>⋮</button>
    </div>
  </div>
  <div class="chart-svg-wrap" oncontextmenu={onChartContextMenu}>
    {#if empty}
      <div class="chart-empty" style="position:static;min-height:230px">
        <span>暂无数据</span>
        <small>在右侧「数据源」添加连接并取数，或点击上方的「测试图表」查看配置检查</small>
      </div>
    {:else}
      <EChart bind:this={echart} {option} height={230} />
    {/if}
  </div>
  <div class="chart-foot">
    <span>{doc.datasets?.length ?? 0} 个数据源</span>
    <span>最近取数 {updatedLabel}</span>
  </div>

  {#if flash}
    <div class="chart-flash" role="status">{flash}</div>
  {/if}

  {#if menu}
    <div class="chart-menu" style={`left:${menu.x}px;top:${menu.y}px`} role="menu" onclick={(e) => e.stopPropagation()}>
      {#if onOpen}
        <button class="chart-menu-item" type="button" role="menuitem" onclick={() => { menu = null; onOpen?.(); }}><i class="fa-solid fa-arrow-up-right-from-square"></i> 打开大图查看</button>
      {/if}
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void copyImage()}><i class="fa-regular fa-copy"></i> 复制图片（完整图表）</button>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void exportPng()}><i class="fa-solid fa-download"></i> 保存图片为 PNG…</button>
      <button class="chart-menu-item" type="button" role="menuitem" onclick={() => void exportCsv()}><i class="fa-solid fa-table"></i> 导出数据为 CSV…</button>
    </div>
  {/if}
</div>
