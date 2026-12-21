<script lang="ts">
  import { PALETTES, PALETTE_LABELS, kindLabel, parseFitFormula, scatterFitInfo } from "../lib/chart";
  import type { ChartDoc, Dataset, ScatterFit } from "../lib/types";

  let {
    chart,
    dataApiOk,
    refreshingId,
    onChanged,
    onTest,
    onAddDataset,
    onRefresh,
    tablesEntry,
    databasesEntry,
    schemasEntry,
    onTableChange,
    onReloadTables,
    onSetDisplayMode,
    onEditDataset,
  }: {
    chart: ChartDoc;
    dataApiOk: boolean;
    refreshingId: string | null;
    onChanged: () => void;
    onTest: () => void;
    onAddDataset: () => void;
    onRefresh: (ds: Dataset) => void;
    tablesEntry: (connId: string | null | undefined, database?: string | null, schema?: string | null) => { loading: boolean; loaded: boolean; error?: string; items: string[] };
    databasesEntry: (connId: string | null | undefined) => { loading: boolean; loaded: boolean; error?: string; items: string[] };
    schemasEntry: (connId: string | null | undefined, database?: string | null) => { loading: boolean; loaded: boolean; error?: string; items: string[] };
    onTableChange: (ds: Dataset) => void;
    onReloadTables: (ds: Dataset) => void;
    onSetDisplayMode: (ds: Dataset, mode: "downsample" | "raw") => void;
    onEditDataset: (ds: Dataset) => void;
  } = $props();

  let baseOpen = $state(true);
  let axisOpen = $state(true);
  let dataOpen = $state(true);

  let isPie = $derived(chart.kind === "pie");
  let isHbar = $derived(chart.kind === "hbar");
  let selectedKindLabel = $derived(kindLabel(chart.kind));
  let fitInfo = $derived(chart.kind === "scatter" ? scatterFitInfo(chart) : { points: 0, fit: null, error: undefined as string | undefined });
  let isCartesianKind = $derived(["line", "area", "bar", "hbar", "scatter", "bubble", "combo", "boxplot", "histogram"].includes(chart.kind));
  let fitModeValue = $derived((chart.fit?.mode ?? (chart.fit?.degree === 2 ? "quadratic" : "linear")) as "linear" | "quadratic" | "custom");
  let fitFormula = $derived(fitModeValue === "custom" ? parseFitFormula(chart.fit?.formula || "") : { params: [] as string[], error: undefined as string | undefined });
  let fitParamNames = $derived(fitFormula.params || []);
  function scatterFit(force = false): ScatterFit {
    if (!chart.fit || force) chart.fit = { enabled: false, degree: 1, mode: "linear", outliers: true, threshold: 3, ...(chart.fit || {}) };
    return chart.fit!;
  }
  function setFitMode(mode: "linear" | "quadratic" | "custom") {
    const f = scatterFit();
    f.mode = mode;
    if (mode === "quadratic") f.degree = 2;
    else if (mode === "linear") f.degree = 1;
    if (mode === "custom") {
      if (!f.formula) f.formula = "a*exp(-b*x)+c";
      const parsed = parseFitFormula(f.formula);
      if (!parsed.error) f.params = parsed.params.map((n) => ({ name: n, initial: f.params?.find((p) => p.name === n)?.initial ?? (n === "b" ? 0.5 : 1) }));
    }
    onChanged();
  }
  function setCustomFormula(raw: string) {
    const f = scatterFit();
    f.formula = raw;
    const parsed = parseFitFormula(raw);
    if (!parsed.error) f.params = parsed.params.map((n) => ({ name: n, initial: f.params?.find((p) => p.name === n)?.initial ?? 1 }));
    onChanged();
  }
  function setFitParamInitial(name: string, value: number) {
    const f = scatterFit();
    const list = f.params ? [...f.params] : [];
    const idx = list.findIndex((p) => p.name === name);
    const v = Number.isFinite(value) ? value : 1;
    if (idx >= 0) list[idx] = { name, initial: v };
    else list.push({ name, initial: v });
    f.params = list;
    onChanged();
  }

  function removeDataset(id: string) {
    const idx = chart.datasets.findIndex((d) => d.id === id);
    if (idx >= 0) {
      chart.datasets.splice(idx, 1);
      onChanged();
    }
  }
  function toggleMode(ds: Dataset, mode: "sql" | "table") {
    if (ds.mode === mode) return;
    ds.mode = mode;
    onChanged();
  }
</script>

<aside class="wb-config">
  <div class="config-head">
    <div class="config-head-text">
      <div class="config-kicker">当前图表</div>
      <div class="config-chart-name" title={chart.name}>{chart.name}</div>
    </div>
    <span class="type-badge">{selectedKindLabel}</span>
  </div>
  <div class="config-body">
    <!-- ① 基础配置 -->
    <section class="cfg-sec" class:collapsed={!baseOpen}>
      <button class="sec-head" type="button" onclick={() => (baseOpen = !baseOpen)} aria-expanded={baseOpen}>
        <span class="sec-idx">1</span><span class="sec-title">基础配置</span>
        <span class="live-pill"><i class="live-dot"></i>实时渲染</span>
        <span class="chev" class:collapsed={!baseOpen}>▾</span>
      </button>
      <div class="sec-body">
        <div class="field">
          <label for="cfg-title">图表标题</label>
          <input id="cfg-title" class="input" value={chart.title} placeholder="图表标题" oninput={(e) => { chart.title = e.currentTarget.value; onChanged(); }} />
        </div>
        <div class="check-row">
          <label class="check"><input type="checkbox" checked={chart.legend} onchange={(e) => { chart.legend = e.currentTarget.checked; onChanged(); }} /> 显示图例</label>
          <label class="check"><input type="checkbox" checked={chart.anim} onchange={(e) => { chart.anim = e.currentTarget.checked; onChanged(); }} /> 动画</label>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="cfg-legend-pos">图例位置</label>
            <select id="cfg-legend-pos" class="select" value={chart.legendPos === "bottom" ? "bottom" : "top"} onchange={(e) => { chart.legendPos = e.currentTarget.value === "bottom" ? "bottom" : "top"; onChanged(); }}>
              <option value="top">顶部</option>
              <option value="bottom">底部</option>
            </select>
          </div>
          <div class="field">
            <label>数据标签</label>
            <label class="check" style="margin-top:6px">
              <input type="checkbox" checked={chart.kind === "pie" ? chart.dataLabels !== false : chart.dataLabels === true} onchange={(e) => { chart.dataLabels = e.currentTarget.checked; onChanged(); }} />
              显示数值标签
            </label>
          </div>
        </div>
        <div class="field">
          <label>配色主题</label>
          <div class="palette-row" role="group" aria-label="配色主题">
            {#each PALETTES as palette, i}
              <button
                class="palette-swatch"
                class:active={chart.palette === i}
                type="button"
                title={PALETTE_LABELS[i]}
                aria-label={PALETTE_LABELS[i]}
                aria-pressed={chart.palette === i}
                onclick={() => { chart.palette = i; onChanged(); }}
              >
                {#each palette.slice(0, 3) as c}<span style={`background:${c}`}></span>{/each}
              </button>
            {/each}
          </div>
        </div>
      </div>
    </section>

    <!-- ② 坐标轴配置 -->
    <section class="cfg-sec" class:collapsed={!axisOpen}>
      <button class="sec-head" type="button" onclick={() => (axisOpen = !axisOpen)} aria-expanded={axisOpen}>
        <span class="sec-idx">2</span><span class="sec-title">坐标轴配置</span>
        <span class="chev" class:collapsed={!axisOpen}>▾</span>
      </button>
      <div class="sec-body">
        {#if isPie}
          <p class="hint" style="margin-top:0">饼图 / 环图不使用坐标轴，X 列作为扇区名称、Y 列作为数值。</p>
        {:else}
          <div class="field-row">
            <div class="field">
              <label for="cfg-xname">{isHbar ? "类别轴名称" : "X 轴名称"}</label>
              <input id="cfg-xname" class="input" value={chart.xName} oninput={(e) => { chart.xName = e.currentTarget.value; onChanged(); }} />
            </div>
            <div class="field">
              <label for="cfg-yname">{isHbar ? "数值轴名称" : "Y 轴名称"}</label>
              <input id="cfg-yname" class="input" value={chart.yName} oninput={(e) => { chart.yName = e.currentTarget.value; onChanged(); }} />
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="cfg-yscale">Y 轴刻度</label>
              <select id="cfg-yscale" class="select" value={chart.yLog ? "log" : "linear"} onchange={(e) => { chart.yLog = e.currentTarget.value === "log"; onChanged(); }}>
                <option value="linear">线性</option>
                <option value="log">对数</option>
              </select>
            </div>
            <div class="field">
              <label>网格线</label>
              <label class="check" style="margin-top:6px"><input type="checkbox" checked={chart.grid} onchange={(e) => { chart.grid = e.currentTarget.checked; onChanged(); }} /> 显示</label>
            </div>
          </div>
          <label class="check">
            <input type="checkbox" checked={chart.dual} onchange={(e) => { chart.dual = e.currentTarget.checked; onChanged(); }} />
            启用右侧 Y 轴（第 2 个系列映射到右轴）
          </label>
          {#if isHbar}<p class="hint">条形图暂不使用右侧 Y 轴。</p>{/if}
          {#if isCartesianKind}
            <label class="check">
              <input type="checkbox" checked={chart.zoom === true} onchange={(e) => { chart.zoom = e.currentTarget.checked; onChanged(); }} />
              显示缩放工具条（滚轮 / 拖动缩放）
            </label>
          {/if}
          {#if ["line", "area", "bar", "scatter", "combo"].includes(chart.kind)}
            <label class="check">
              <input type="checkbox" checked={chart.errorBars === true} onchange={(e) => { chart.errorBars = e.currentTarget.checked; onChanged(); }} />
              显示误差棒（± 误差列，需在数据源卡片选择「误差列」）
            </label>
          {/if}
          {#if chart.kind === "bar" || chart.kind === "hbar"}
            <div class="type-box">
              <div class="type-title">柱形样式</div>
              <div class="field-row">
                <div class="field">
                  <label for="cfg-stack">堆叠</label>
                  <select id="cfg-stack" class="select" value={chart.stack === "stack" || chart.stack === "percent" ? chart.stack : "none"} onchange={(e) => { chart.stack = e.currentTarget.value as "none" | "stack" | "percent"; onChanged(); }}>
                    <option value="none">不堆叠</option>
                    <option value="stack">堆叠</option>
                    <option value="percent">百分比堆叠（100%）</option>
                  </select>
                </div>
                <div class="field">
                  <label for="cfg-bar-width">柱宽 px（留空自动）</label>
                  <input id="cfg-bar-width" class="input" type="number" min="4" max="200" step="2" value={chart.barWidth ?? ""} placeholder="自动" onchange={(e) => { const v = Number(e.currentTarget.value); chart.barWidth = Number.isFinite(v) && v >= 4 ? Math.min(200, v) : null; onChanged(); }} />
                </div>
                <div class="field" style="max-width:72px">
                  <label for="cfg-bar-radius">圆角</label>
                  <input id="cfg-bar-radius" class="input" type="number" min="0" max="20" step="1" value={chart.barRadius ?? 4} onchange={(e) => { const v = Number(e.currentTarget.value); chart.barRadius = Number.isFinite(v) ? Math.min(20, Math.max(0, v)) : 4; onChanged(); }} />
                </div>
              </div>
            </div>
          {/if}
          {#if chart.kind === "line" || chart.kind === "area"}
            <div class="type-box">
              <div class="type-title">线条与数据点</div>
              <div class="field-row">
                <div class="field">
                  <label for="cfg-line-mode">线型</label>
                  <select id="cfg-line-mode" class="select" value={chart.lineMode === "smooth" || chart.lineMode === "step" ? chart.lineMode : "straight"} onchange={(e) => { chart.lineMode = e.currentTarget.value as "straight" | "smooth" | "step"; onChanged(); }}>
                    <option value="straight">直线</option>
                    <option value="smooth">平滑曲线</option>
                    <option value="step">阶梯线</option>
                  </select>
                </div>
                {#if chart.lineMode === "step"}
                  <div class="field">
                    <label for="cfg-step-pos">阶梯位置</label>
                    <select id="cfg-step-pos" class="select" value={chart.stepPos ?? "middle"} onchange={(e) => { chart.stepPos = e.currentTarget.value as "start" | "middle" | "end"; onChanged(); }}>
                      <option value="start">起点</option>
                      <option value="middle">中点</option>
                      <option value="end">终点</option>
                    </select>
                  </div>
                {/if}
                {#if chart.kind === "area"}
                  <div class="field">
                    <label for="cfg-area-stack">堆叠</label>
                    <select id="cfg-area-stack" class="select" value={chart.stack === "stack" || chart.stack === "percent" ? chart.stack : "none"} onchange={(e) => { chart.stack = e.currentTarget.value as "none" | "stack" | "percent"; onChanged(); }}>
                      <option value="none">不堆叠</option>
                      <option value="stack">堆叠</option>
                      <option value="percent">百分比堆叠</option>
                    </select>
                  </div>
                {/if}
              </div>
              <div class="field-row">
                <div class="field">
                  <label for="cfg-line-width">线宽（px）</label>
                  <input id="cfg-line-width" class="input" type="number" min="1" max="10" step="0.2" value={chart.lineWidth ?? 2.2} onchange={(e) => { const v = Number(e.currentTarget.value); chart.lineWidth = Number.isFinite(v) ? Math.min(10, Math.max(1, v)) : 2.2; onChanged(); }} />
                </div>
                <div class="field">
                  <label for="cfg-symbol-size">点大小（px）</label>
                  <input id="cfg-symbol-size" class="input" type="number" min="2" max="20" step="1" value={chart.symbolSize ?? 6} onchange={(e) => { const v = Number(e.currentTarget.value); chart.symbolSize = Number.isFinite(v) ? Math.min(20, Math.max(2, v)) : 6; onChanged(); }} />
                </div>
                <div class="field">
                  <label>数据点</label>
                  <label class="check" style="margin-top:6px"><input type="checkbox" checked={chart.showSymbol === true} onchange={(e) => { chart.showSymbol = e.currentTarget.checked; onChanged(); }} /> 显示</label>
                </div>
              </div>
            </div>
          {/if}
          {#if chart.kind === "combo"}
            <div class="type-box">
              <div class="type-title">组合图</div>
              <p class="hint" style="margin:0">在下方「数据源」卡片中为每个数据源选择「系列类型」（柱状 / 折线 / 面积 / 散点）与「Y 轴」（左轴 / 右轴）。</p>
            </div>
          {/if}
          {#if chart.kind === "bubble"}
            <div class="type-box">
              <div class="type-title">气泡样式</div>
              <div class="field-row">
                <div class="field"><label for="cfg-bubble-min">最小点大小</label><input id="cfg-bubble-min" class="input" type="number" min="2" max="60" value={chart.bubbleSizeMin ?? 6} onchange={(e) => { const v = Number(e.currentTarget.value); chart.bubbleSizeMin = Number.isFinite(v) ? Math.min(60, Math.max(2, v)) : 6; onChanged(); }} /></div>
                <div class="field"><label for="cfg-bubble-max">最大点大小</label><input id="cfg-bubble-max" class="input" type="number" min="4" max="80" value={chart.bubbleSizeMax ?? 26} onchange={(e) => { const v = Number(e.currentTarget.value); chart.bubbleSizeMax = Number.isFinite(v) ? Math.min(80, Math.max(4, v)) : 26; onChanged(); }} /></div>
                <div class="field"><label for="cfg-bubble-opacity">不透明度</label><input id="cfg-bubble-opacity" class="input" type="number" min="0.1" max="1" step="0.05" value={chart.bubbleOpacity ?? 0.65} onchange={(e) => { const v = Number(e.currentTarget.value); chart.bubbleOpacity = Number.isFinite(v) ? Math.min(1, Math.max(0.1, v)) : 0.65; onChanged(); }} /></div>
              </div>
              <p class="hint" style="margin:2px 0 0">在下方数据源卡片选择「大小字段」（第三列数值）映射气泡大小；大小按平方根映射到最小 / 最大点。</p>
            </div>
          {/if}
          {#if chart.kind === "boxplot"}
            <div class="type-box">
              <div class="type-title">箱线图</div>
              <div class="field-row">
                <div class="field">
                  <label for="cfg-box-whisker">须线口径</label>
                  <select id="cfg-box-whisker" class="select" value={chart.boxWhisker === "minmax" ? "minmax" : "iqr"} onchange={(e) => { chart.boxWhisker = e.currentTarget.value as "iqr" | "minmax"; onChanged(); }}>
                    <option value="iqr">1.5 × IQR（标注离群）</option>
                    <option value="minmax">最小 ~ 最大</option>
                  </select>
                </div>
                <div class="field">
                  <label>显示</label>
                  <div style="display:flex;gap:10px;margin-top:6px">
                    <label class="check"><input type="checkbox" checked={chart.boxOutliers !== false} onchange={(e) => { chart.boxOutliers = e.currentTarget.checked; onChanged(); }} /> 离群点</label>
                    <label class="check"><input type="checkbox" checked={chart.boxMean === true} onchange={(e) => { chart.boxMean = e.currentTarget.checked; onChanged(); }} /> 均值点</label>
                  </div>
                </div>
              </div>
              <p class="hint" style="margin:2px 0 0">按 X 类别分组统计 Y 的最小值 / Q1 / 中位数 / Q3 / 最大值；多个数据源并列显示。</p>
            </div>
          {/if}
          {#if chart.kind === "histogram"}
            <div class="type-box">
              <div class="type-title">直方图</div>
              <div class="field-row">
                <div class="field"><label for="cfg-hist-bins">分箱数（留空自动）</label><input id="cfg-hist-bins" class="input" type="number" min="2" max="100" step="1" value={chart.histBins ?? ""} placeholder="自动（Sturges）" onchange={(e) => { const v = Number(e.currentTarget.value); chart.histBins = Number.isFinite(v) && v >= 2 ? Math.min(100, Math.round(v)) : null; onChanged(); }} /></div>
                <div class="field"><label for="cfg-hist-mode">显示</label><select id="cfg-hist-mode" class="select" value={chart.histMode === "percent" ? "percent" : "count"} onchange={(e) => { chart.histMode = e.currentTarget.value as "count" | "percent"; onChanged(); }}><option value="count">频数</option><option value="percent">频率 %</option></select></div>
              </div>
              <label class="check"><input type="checkbox" checked={chart.histRefLines === true} onchange={(e) => { chart.histRefLines = e.currentTarget.checked; onChanged(); }} /> 显示均值 / 中位数参考线</label>
              <p class="hint" style="margin:2px 0 0">对第一个数据集的 Y 列做等宽分箱（自动分箱用 Sturges 规则）。</p>
            </div>
          {/if}
          {#if chart.kind === "radar"}
            <div class="type-box">
              <div class="type-title">雷达图</div>
              <div class="field-row">
                <div class="field"><label for="cfg-radar-shape">形状</label><select id="cfg-radar-shape" class="select" value={chart.radarShape === "circle" ? "circle" : "polygon"} onchange={(e) => { chart.radarShape = e.currentTarget.value as "polygon" | "circle"; onChanged(); }}><option value="polygon">多边形</option><option value="circle">圆形</option></select></div>
                <div class="field"><label for="cfg-radar-max">最大值（留空自动）</label><input id="cfg-radar-max" class="input" type="number" min="0" step="any" value={chart.radarMax ?? ""} placeholder="自动" onchange={(e) => { const v = Number(e.currentTarget.value); chart.radarMax = Number.isFinite(v) && v > 0 ? v : null; onChanged(); }} /></div>
                <div class="field"><label for="cfg-radar-area">填充透明度</label><input id="cfg-radar-area" class="input" type="number" min="0" max="0.8" step="0.05" value={chart.radarArea ?? 0.18} onchange={(e) => { const v = Number(e.currentTarget.value); chart.radarArea = Number.isFinite(v) ? Math.min(0.8, Math.max(0, v)) : 0.18; onChanged(); }} /></div>
              </div>
              <p class="hint" style="margin:2px 0 0">以 X 列作为指标名称、Y 列作为数值，每个数据源为一个系列。</p>
            </div>
          {/if}
          {#if chart.kind === "heatmap"}
            <div class="type-box">
              <div class="type-title">热力图</div>
              <div class="field-row">
                <div class="field"><label for="cfg-heat-palette">色带</label>
                  <select id="cfg-heat-palette" class="select" value={String(chart.heatPalette ?? 0)} onchange={(e) => { chart.heatPalette = Number(e.currentTarget.value) || 0; onChanged(); }}>
                    <option value="0">蓝</option><option value="1">绿</option><option value="2">橙红</option>
                  </select>
                </div>
                <div class="field"><label for="cfg-heat-min">最小值（留空自动）</label><input id="cfg-heat-min" class="input" type="number" step="any" value={chart.heatMin ?? ""} placeholder="自动" onchange={(e) => { const v = Number(e.currentTarget.value); chart.heatMin = e.currentTarget.value !== "" && Number.isFinite(v) ? v : null; onChanged(); }} /></div>
                <div class="field"><label for="cfg-heat-max">最大值（留空自动）</label><input id="cfg-heat-max" class="input" type="number" step="any" value={chart.heatMax ?? ""} placeholder="自动" onchange={(e) => { const v = Number(e.currentTarget.value); chart.heatMax = e.currentTarget.value !== "" && Number.isFinite(v) ? v : null; onChanged(); }} /></div>
              </div>
              <label class="check"><input type="checkbox" checked={chart.heatLabels === true} onchange={(e) => { chart.heatLabels = e.currentTarget.checked; onChanged(); }} /> 显示单元格数值</label>
              <p class="hint" style="margin:2px 0 0">使用第一个数据集：X 列 = X 类别，Y 列 = 数值，数据源卡片选择「Y 类别字段（热力）」；相同 (X, Y) 的数值会累加。</p>
            </div>
          {/if}
          {#if chart.kind === "kline"}
            <div class="type-box">
              <div class="type-title">K 线图</div>
              <div class="field-row">
                <div class="field"><label for="cfg-kline-colors">涨跌配色</label>
                  <select id="cfg-kline-colors" class="select" value={chart.klineColors === "us" ? "us" : "cn"} onchange={(e) => { chart.klineColors = e.currentTarget.value as "cn" | "us"; onChanged(); }}>
                    <option value="cn">红涨绿跌</option><option value="us">绿涨红跌</option>
                  </select>
                </div>
                <div class="field"><label>均线</label>
                  <label class="check" style="margin-top:6px"><input type="checkbox" checked={chart.klineMA === true} onchange={(e) => { chart.klineMA = e.currentTarget.checked; onChanged(); }} /> 显示 MA5 / MA10 / MA20</label>
                </div>
              </div>
              <p class="hint" style="margin:2px 0 0">使用第一个数据集：X 列为时间 / 类别，数据源卡片选择开盘 / 最高 / 最低 / 收盘四列；K 线单次最多取 5000 行（不分页）。</p>
            </div>
          {/if}
          {#if chart.kind === "pareto"}
            <div class="type-box">
              <div class="type-title">帕累托图</div>
              <p class="hint" style="margin:0">使用第一个数据集：按 Y 值从高到低排列柱状图，并叠加 0–100% 累计占比折线（右轴）；可在基础配置开启数据标签显示数值与累计百分比。</p>
            </div>
          {/if}
          {#if chart.kind === "waterfall"}
            <div class="type-box">
              <div class="type-title">瀑布图</div>
              <label class="check"><input type="checkbox" checked={chart.waterfallTotal !== false} onchange={(e) => { chart.waterfallTotal = e.currentTarget.checked; onChanged(); }} /> 末尾显示「总计」柱</label>
              <p class="hint" style="margin:2px 0 0">使用第一个数据集：每个 Y 值作为增减量（正数绿色、负数红色），按 X 顺序累计；可在基础配置开启数据标签显示增减量。</p>
            </div>
          {/if}
          {#if chart.kind === "scatter"}
            <div class="fit-box">
              <div class="fit-head">
                <span class="fit-title">散点拟合与离群点</span>
                <span class="fit-stat">{#if fitInfo.fit}R² = {fitInfo.fit.r2.toFixed(3)} · 离群 {fitInfo.fit.outliers.length} / {fitInfo.fit.n}{:else if chart.fit?.enabled && fitInfo.error}拟合失败{:else if chart.fit?.enabled}…{:else}未启用{/if}</span>
              </div>
              <label class="check">
                <input type="checkbox" checked={chart.fit?.enabled ?? false} onchange={(e) => { scatterFit().enabled = e.currentTarget.checked; onChanged(); }} />
                拟合并绘制拟合曲线
              </label>
              {#if chart.fit?.enabled}
                <div class="field-row">
                  <div class="field">
                    <label for="cfg-fit-degree">拟合方式</label>
                    <select id="cfg-fit-degree" class="select" value={fitModeValue} onchange={(e) => setFitMode(e.currentTarget.value as "linear" | "quadratic" | "custom")}>
                      <option value="linear">线性（一次）</option>
                      <option value="quadratic">二次多项式</option>
                      <option value="custom">自定义公式</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="cfg-fit-threshold">离群阈值（σ 倍数，步长 0.1）</label>
                    <input id="cfg-fit-threshold" class="input" type="number" min="0.1" max="10" step="0.1" value={chart.fit?.threshold ?? 3} onchange={(e) => { const v = Number(e.currentTarget.value); scatterFit().threshold = Number.isFinite(v) ? Math.min(10, Math.max(0.1, Math.round(v * 10) / 10)) : 3; onChanged(); }} />
                  </div>
                </div>
                {#if fitModeValue === "custom"}
                  <div class="field">
                    <label for="cfg-fit-formula">自定义公式（y = f(x)，变量 x，其余字母为参数）</label>
                    <input id="cfg-fit-formula" class="input" value={chart.fit?.formula ?? ""} placeholder="a*exp(-b*x)+c" spellcheck="false" onchange={(e) => setCustomFormula(e.currentTarget.value)} />
                  </div>
                  {#if fitFormula.error}<p class="hint" style="color:#B91C1C;margin:2px 0 0">公式错误：{fitFormula.error}</p>{/if}
                  {#if fitParamNames.length}
                    <div class="fit-params">
                      <span class="fit-params-label">参数初值</span>
                      {#each fitParamNames as name (name)}
                        <label class="fit-param">{name} =
                          <input class="input" type="number" step="any" value={chart.fit?.params?.find((p) => p.name === name)?.initial ?? 1} onchange={(e) => setFitParamInitial(name, Number(e.currentTarget.value))} />
                        </label>
                      {/each}
                    </div>
                  {/if}
                  <p class="hint" style="margin:2px 0 0">支持 + - * / ^、括号，以及 sin / cos / tan / exp / ln / log / log10 / sqrt / abs / pow / min / max 等函数；乘法需写 *（如 a*x）。参数最多 6 个；点数超过 2000 时自动抽样 2000 点求参数、全量点算残差与离群。</p>
                {:else}
                  <p class="hint" style="margin:2px 0 0">对当前全部可见散点做最小二乘拟合（线性 / 二次多项式）。</p>
                {/if}
                <label class="check">
                  <input type="checkbox" checked={chart.fit?.outliers ?? true} onchange={(e) => { scatterFit().outliers = e.currentTarget.checked; onChanged(); }} />
                  标记离群点（残差 &gt; 阈值 × 稳健标准差）
                </label>
                <p class="hint" style="margin:2px 0 0">离群点按残差中位数绝对偏差（MAD × 1.4826）判定，阈值越小标记越多。{fitInfo.fit ? `共 ${fitInfo.fit.n} 点，离群 ${fitInfo.fit.outliers.length} 个。` : ""}</p>
                {#if fitInfo.fit?.params?.length}
                  <p class="hint fit-result" style="margin:2px 0 0">拟合参数：{fitInfo.fit.params.map((p) => `${p.name} = ${p.value.toPrecision(4)}`).join(" · ")}</p>
                {/if}
              {/if}
              {#if fitInfo.error && chart.fit?.enabled}<p class="hint" style="color:#B91C1C;margin:2px 0 0">{fitInfo.error}</p>{/if}
            </div>
          {/if}
        {/if}
      </div>
    </section>

    <!-- ③ 数据源 -->
    <section class="cfg-sec" class:collapsed={!dataOpen}>
      <button class="sec-head" type="button" onclick={() => (dataOpen = !dataOpen)} aria-expanded={dataOpen}>
        <span class="sec-idx">3</span><span class="sec-title">数据源</span>
        <span class="ds-summary">{chart.datasets.length} 个数据集</span>
        <span class="chev" class:collapsed={!dataOpen}>▾</span>
      </button>
      <div class="sec-body">
        {#if !dataApiOk}
          <div class="notice warn">当前宿主不支持只读数据查询（需要 Host API 1.4 与 host.data:read 权限），无法在数据源面板取数。</div>
        {/if}
        {#each chart.datasets as ds, dsi (ds.id)}
          <div class="ds-card">
            <div class="ds-head">
              <div class="ds-name" title={ds.name}><i class="fa-solid fa-database ico"></i><span class="ellipsis">{ds.name}</span></div>
              <span class="ds-conn-badge" class:mysql={ds.connKey === "mysql"} class:pg={ds.connKey === "pg"} class:sqlite={ds.connKey === "sqlite"} class:other={!["mysql", "pg", "sqlite"].includes(ds.connKey)} title={ds.conn}>{ds.conn}</span>
              <button class="ds-edit" type="button" title="编辑数据源配置（连接、数据库 / Schema、表或 SQL、X / Y 字段、行数上限、名称）" aria-label={`编辑数据源 ${ds.name}`} onclick={() => onEditDataset(ds)}>编辑</button>
              <button class="ds-remove" type="button" title="移除数据源" aria-label={`移除数据源 ${ds.name}`} onclick={() => removeDataset(ds.id)}>×</button>
            </div>
            <div class="ds-modes" role="group" aria-label="取数方式">
              <button class="ds-mode" class:active={ds.mode === "table"} type="button" onclick={() => toggleMode(ds, "table")}>表</button>
              <button class="ds-mode" class:active={ds.mode === "sql"} type="button" onclick={() => toggleMode(ds, "sql")}>SQL</button>
            </div>
            {#if ds.mode === "sql"}
              <textarea
                class="textarea ds-sql"
                rows="2"
                spellcheck="false"
                placeholder="SELECT ...（只读 SQL，单条语句）"
                value={ds.sql ?? ""}
                oninput={(e) => { ds.sql = e.currentTarget.value; onChanged(); }}
              ></textarea>
            {:else}
              {@const entry = tablesEntry(ds.connectionId, ds.database, ds.schema)}
              {@const dbEntry = databasesEntry(ds.connectionId)}
              {@const schEntry = schemasEntry(ds.connectionId, ds.database)}
              <div class="field-row" style="gap:5px">
                <div class="field" style="flex:1.4"><label>表名 <button type="button" class="link-btn" onclick={() => onReloadTables(ds)}>刷新</button></label>
                  <select class="select" value={ds.table ?? ""} disabled={entry.loading || !entry.items.length} onchange={(e) => { ds.table = e.currentTarget.value; onTableChange(ds); }}>
                    {#if entry.loading}<option value="">加载表列表…</option>
                    {:else if !entry.items.length}<option value="">{entry.error ? "表列表加载失败" : "没有可选表"}</option>{/if}
                    {#if ds.table && !entry.items.includes(ds.table) && !entry.loading}<option value={ds.table}>{ds.table}</option>{/if}
                    {#each entry.items as t}<option value={t}>{t}</option>{/each}
                  </select>
                </div>
                <div class="field" style="max-width:74px"><label>数据库</label>
                  <select class="select" value={ds.database ?? ""} disabled={dbEntry.loading || !dbEntry.items.length} onchange={(e) => { ds.database = e.currentTarget.value || null; ds.schema = null; onChanged(); }}>
                    <option value="">{dbEntry.loading ? "加载中…" : "（默认）"}</option>
                    {#if ds.database && !dbEntry.items.includes(ds.database)}<option value={ds.database}>{ds.database}</option>{/if}
                    {#each dbEntry.items as d}<option value={d}>{d}</option>{/each}
                  </select>
                </div>
                <div class="field" style="max-width:68px"><label>Schema</label>
                  <select class="select" value={ds.schema ?? ""} disabled={schEntry.loading || !schEntry.items.length} onchange={(e) => { ds.schema = e.currentTarget.value || null; onChanged(); }}>
                    <option value="">{schEntry.loading ? "加载中…" : "（默认）"}</option>
                    {#if ds.schema && !schEntry.items.includes(ds.schema)}<option value={ds.schema}>{ds.schema}</option>{/if}
                    {#each schEntry.items as s}<option value={s}>{s}</option>{/each}
                  </select>
                </div>
              </div>
              {#if entry.error}<p class="hint" style="color:#B91C1C;margin:4px 0 0">表列表：{entry.error}</p>{/if}
              {#if dbEntry.error}<p class="hint" style="color:#B91C1C;margin:4px 0 0">数据库列表：{dbEntry.error}</p>{/if}
              {#if schEntry.error}<p class="hint" style="color:#B91C1C;margin:4px 0 0">Schema 列表：{schEntry.error}</p>{/if}
            {/if}
            <div class="ds-map">
              <label>X 字段
                <select value={ds.xField} disabled={!ds.columns.length} onchange={(e) => { ds.xField = e.currentTarget.value; onChanged(); }}>
                  {#if !ds.columns.length}<option value="">先取数</option>{/if}
                  {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                </select>
              </label>
              <label>Y 字段
                <select value={ds.yField} disabled={!ds.columns.length} onchange={(e) => { ds.yField = e.currentTarget.value; onChanged(); }}>
                  {#if !ds.columns.length}<option value="">先取数</option>{/if}
                  {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                </select>
              </label>
            </div>
            {#if chart.kind === "combo" || chart.kind === "bubble" || chart.kind === "heatmap" || chart.kind === "kline" || (chart.errorBars === true && ["line", "area", "bar", "scatter", "combo"].includes(chart.kind))}
              <div class="ds-map ds-kind-map">
                {#if chart.kind === "kline"}
                  {#each [["open", "开盘"], ["high", "最高"], ["low", "最低"], ["close", "收盘"]] as [kfKey, kfLabel]}
                    <label>{kfLabel}
                      <select
                        value={(ds.klineFields as any)?.[kfKey] ?? ""}
                        onchange={(e) => {
                          const v = e.currentTarget.value;
                          const next = { ...(ds.klineFields || {}) };
                          (next as any)[kfKey] = v || undefined;
                          ds.klineFields = next;
                          onChanged();
                          if (v) onRefresh(ds);
                        }}
                      >
                        <option value="">请选择…</option>
                        {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                      </select>
                    </label>
                  {/each}
                {/if}
                {#if chart.kind === "heatmap"}
                  <label>Y 类别字段（热力）
                    <select value={ds.heatYField ?? ""} onchange={(e) => { const v = e.currentTarget.value; ds.heatYField = v || undefined; onChanged(); if (v) onRefresh(ds); }}>
                      <option value="">请选择…</option>
                      {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                    </select>
                  </label>
                {/if}
                {#if chart.errorBars === true && ["line", "area", "bar", "scatter", "combo"].includes(chart.kind)}
                  <label>误差列（±）
                    <select value={ds.errField ?? ""} onchange={(e) => { const v = e.currentTarget.value; ds.errField = v || undefined; onChanged(); if (v) onRefresh(ds); }}>
                      <option value="">（无）</option>
                      {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                    </select>
                  </label>
                {/if}
                {#if chart.kind === "combo"}
                  <label>系列类型
                    <select value={ds.seriesKind ?? (dsi === 0 ? "bar" : "line")} onchange={(e) => { ds.seriesKind = e.currentTarget.value as "line" | "bar" | "area" | "scatter"; onChanged(); }}>
                      <option value="bar">柱状</option>
                      <option value="line">折线</option>
                      <option value="area">面积</option>
                      <option value="scatter">散点</option>
                    </select>
                  </label>
                  <label>Y 轴
                    <select value={ds.yAxis === "right" ? "right" : "left"} onchange={(e) => { ds.yAxis = e.currentTarget.value === "right" ? "right" : "left"; onChanged(); }}>
                      <option value="left">左轴</option>
                      <option value="right">右轴</option>
                    </select>
                  </label>
                {/if}
                {#if chart.kind === "bubble"}
                  <label>大小字段（气泡）
                    <select value={ds.sizeField ?? ""} onchange={(e) => { const v = e.currentTarget.value; ds.sizeField = v || undefined; onChanged(); if (v) onRefresh(ds); }}>
                      <option value="">（默认大小）</option>
                      {#each ds.columns as col}<option value={col}>{col}</option>{/each}
                    </select>
                  </label>
                {/if}
              </div>
            {/if}
            <div class="ds-foot">
              <span class="ds-status" class:err={!!ds.error} title={ds.error || ""}>
                <i class="dot" class:err={!!ds.error}></i>
                {#if ds.error}{ds.error}{:else}{ds.rows} 行{ds.cacheId && ds.totalRows !== null && ds.totalRows !== undefined && ds.totalRows !== ds.rows ? ` / 共 ${ds.totalRows} 行` : ""} · {ds.fetchedAt || "未取数"}{ds.fetchedAt ? " 取数" : ""}{ds.cacheId ? ` · 显示 ${ds.xValues?.length ?? 0} 点（${ds.displayMode === "raw" ? "原始" : "降采样"}）` : ""}{ds.truncated ? " · 已截断" : ""}{/if}
              </span>
              {#if !ds.cacheId}
                <select
                  class="limit-select"
                  title="单次查询行数上限（DBX 宿主单次最多 5000 行）"
                  value={ds.maxRows ?? 5000}
                  onchange={(e) => { ds.maxRows = Math.min(5000, Math.max(1, Number(e.currentTarget.value) || 5000)); onChanged(); }}
                >
                  {#each [500, 1000, 2000, 5000] as n}<option value={n}>{n} 行</option>{/each}
                </select>
              {/if}
              <button class="btn-ghost" type="button" disabled={refreshingId === ds.id} onclick={() => onRefresh(ds)}>{refreshingId === ds.id ? "取数中…" : "刷新"}</button>
            </div>
            {#if ds.cacheId}
              <div class="ds-display">
                <span class="ds-display-label" title="展示模式：降采样为每系列预算点数；原始为全部已取原始点（可能卡顿）">显示</span>
                <div class="seg ds-view-seg">
                  <button type="button" class:active={ds.displayMode !== "raw"} onclick={() => onSetDisplayMode(ds, "downsample")}>降采样</button>
                  <button type="button" class:active={ds.displayMode === "raw"} onclick={() => onSetDisplayMode(ds, "raw")}>原始</button>
                </div>
                <span class="ds-display-note">共取 {ds.fetchedRows ?? ds.rows} 行{ds.fetchStrategy === "keyset" ? ` · Keyset(${ds.sortKey || "?"})` : ds.fetchStrategy === "offset" ? " · OFFSET" : ""}{ds.pageSize ? ` · 每页 ${ds.pageSize}` : ""}</span>
              </div>
            {/if}
          </div>
        {/each}
        <button class="btn-add-ds" type="button" onclick={onAddDataset}>＋ 添加数据源（从已保存连接读取）</button>
        <p class="hint">每个数据源独立选择连接与只读 SQL，多个数据集并列成多系列；首次使用连接时由 DBX 弹窗授权只读访问。查询先统计总行数：≤ 每页行数时单次取回；更大时弹窗确认分页取全量（OFFSET / Keyset，数据缓存在插件 sidecar，图表默认绘制降采样后的点，可切换原始）。超过大表阈值会提示优先使用 SQL 聚合 / 分桶。单页最多 5000 行、8 MiB、60 秒（DBX 宿主限制）；每页行数、并发、展示预算、原始上限、缓存上限都可在顶栏「设置」里调整。</p>
      </div>
    </section>

    <!-- ④ 测试图表 -->
    <div class="test-sec">
      <div class="test-head">
        <span class="sec-idx">4</span><span class="sec-title">测试图表</span>
        <span class="test-flag">不修改画布</span>
      </div>
      <button class="btn-test-chart" type="button" onclick={onTest}><i class="fa-solid fa-flask"></i> 测试图表</button>
      <p class="hint">数据源配置完成后，基于当前基础配置、坐标轴与数据集尝试绘制一次，并列出配置检查结果；用于观察配置与绘制是否符合预期。</p>
    </div>
  </div>
</aside>
