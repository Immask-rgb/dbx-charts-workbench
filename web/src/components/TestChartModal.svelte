<script lang="ts">
  import EChart from "./EChart.svelte";
  import { buildOption, kindLabel, safeFileName, validateChart } from "../lib/chart";
  import { dataUrlToBytes, saveBytes } from "../lib/export";
  import type { ChartDoc } from "../lib/types";

  let { chart, onClose }: { chart: ChartDoc; onClose: () => void } = $props();

  let echart: any = null;
  let option = $derived(buildOption(chart));

  async function exportPng() {
    const url = echart?.getDataURL?.({ pixelRatio: 2, backgroundColor: "#ffffff" });
    if (!url) return;
    try {
      await saveBytes(dataUrlToBytes(url), `${safeFileName(chart.title || chart.name, "chart")}.png`, "image/png");
    } catch {
      /* host save failed */
    }
  }
  let checks = $derived(validateChart(chart));
  let empty = $derived(!chart.datasets?.length);
  let okCount = $derived(checks.filter((c) => c.level === "ok").length);
  let errCount = $derived(checks.filter((c) => c.level === "err").length);
  let warnCount = $derived(checks.filter((c) => c.level === "warn").length);
</script>

<div
  class="modal-overlay"
  role="dialog"
  aria-modal="true"
  aria-label="测试图表"
  onclick={(e) => {
    if (e.target === e.currentTarget) onClose();
  }}
>
  <div class="modal-box test-box">
    <div class="modal-head">
      <h3>测试图表 · {chart.name || kindLabel(chart.kind)}</h3>
      <button class="modal-close" type="button" onclick={onClose} aria-label="关闭">×</button>
    </div>
    <div class="modal-body test-body">
      <div class="test-stage">
        {#if empty}
          <div class="test-empty">
            <b>✗ 暂无数据源，无法绘制</b>
            <span>请先在「数据源」中添加连接、取数并完成字段映射</span>
          </div>
        {:else}
          <EChart bind:this={echart} {option} height={300} />
        {/if}
      </div>
      <div class="test-report">
        <div class="test-report-title">配置检查</div>
        <ul class="test-checks">
          {#each checks as c}
            <li class={c.level}><span class="ico">{c.icon}</span><span>{c.text}</span></li>
          {/each}
        </ul>
      </div>
    </div>
    <div class="modal-foot">
      <span class="test-foot-hint">
        测试只绘制预览，不修改画布与项目文件 · 通过 {okCount} 项{errCount ? `，${errCount} 项失败` : ""}{warnCount ? `，${warnCount} 项提醒` : ""}
      </span>
      {#if !empty}<button class="btn-ghost" type="button" onclick={exportPng}><i class="fa-solid fa-download"></i> 导出图片</button>{/if}
      <button class="btn-primary" type="button" onclick={onClose}>关闭</button>
    </div>
  </div>
</div>
