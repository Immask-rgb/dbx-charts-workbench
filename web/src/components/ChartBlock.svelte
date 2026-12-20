<script lang="ts">
  import EChart from "./EChart.svelte";
  import { buildOption, downloadDataURL, kindLabel, safeFileName } from "../lib/chart";
  import type { ChartDoc } from "../lib/types";

  let { doc, selected, onSelect }: { doc: ChartDoc; selected: boolean; onSelect: () => void } = $props();

  let echart: any = null;
  let option = $derived(buildOption(doc));

  function exportPng() {
    const url = echart?.getDataURL?.({ pixelRatio: 2, backgroundColor: "#ffffff" });
    if (!url) return;
    downloadDataURL(url, `${safeFileName(doc.title || doc.name, "chart")}.png`);
  }
  let empty = $derived(!doc.datasets?.length || !doc.datasets.some((d) => (d.values || []).some((v) => v !== null && v !== undefined)));
  let updatedLabel = $derived(
    doc.updatedAt ? new Date(doc.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : "--",
  );
</script>

<div
  class="chart-card"
  class:selected
  role="button"
  tabindex="0"
  aria-pressed={selected}
  onclick={onSelect}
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
      {#if !empty}
        <button class="icon-btn" type="button" title="导出为图片（PNG）" aria-label="导出为图片" onclick={(e) => { e.stopPropagation(); exportPng(); }}><i class="fa-solid fa-download"></i></button>
      {/if}
      <button class="icon-btn" type="button" title="更多" aria-label="更多" onclick={(e) => e.stopPropagation()}>⋮</button>
    </div>
  </div>
  <div class="chart-svg-wrap">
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
</div>
