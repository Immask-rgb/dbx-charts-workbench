<script lang="ts">
  import { onMount } from "svelte";
  import * as echarts from "echarts/core";
  import { LineChart, BarChart, ScatterChart, PieChart, BoxplotChart, RadarChart, HeatmapChart, CandlestickChart, CustomChart } from "echarts/charts";
  import { GridComponent, TooltipComponent, LegendComponent, RadarComponent, DataZoomComponent, MarkLineComponent, VisualMapComponent } from "echarts/components";
  import { CanvasRenderer } from "echarts/renderers";

  echarts.use([LineChart, BarChart, ScatterChart, PieChart, BoxplotChart, RadarChart, HeatmapChart, CandlestickChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, RadarComponent, DataZoomComponent, MarkLineComponent, VisualMapComponent, CanvasRenderer]);

  let { option, height = 260 }: { option: any; height?: number } = $props();

  let el: HTMLDivElement;
  let instance: any = null;

  onMount(() => {
    instance = echarts.init(el, null, { renderer: "canvas" });
    const ro = new ResizeObserver(() => {
      try {
        instance?.resize();
      } catch {
        /* disposed */
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      try {
        instance?.dispose();
      } catch {
        /* ignore */
      }
      instance = null;
    };
  });

  $effect(() => {
    const opt = option;
    if (instance && opt) {
      try {
        instance.setOption(opt, true);
      } catch {
        /* keep last good option */
      }
    }
  });

  /** PNG data URL of the current chart (white background, 2x pixel ratio by default). */
  export function getDataURL(opts?: { pixelRatio?: number; backgroundColor?: string; type?: string }): string | null {
    if (!instance) return null;
    try {
      return instance.getDataURL({
        type: opts?.type ?? "png",
        pixelRatio: opts?.pixelRatio ?? 2,
        backgroundColor: opts?.backgroundColor ?? "#ffffff",
      });
    } catch {
      return null;
    }
  }
</script>

<div class="echart" bind:this={el} style={`height:${height}px`}></div>

<style>
  .echart {
    width: 100%;
    min-width: 0;
  }
</style>
