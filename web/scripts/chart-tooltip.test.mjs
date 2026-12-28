// Regression tests for HTML injection in custom ECharts tooltips.
// Run: node --experimental-strip-types --test scripts/chart-tooltip.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { buildOption, escapeHtml } from "../src/lib/chart.ts";

const XSS_IMG = "<img src=x onerror=alert(1)>";
const XSS_SCRIPT = "<script>alert(2)</script>";
const XSS_ATTR = `"'><svg/onload=alert(3)>`;

function makeDoc(kind, datasets, extra = {}) {
  return {
    schemaVersion: 1,
    id: "c",
    name: "t",
    kind,
    title: "t",
    legend: true,
    anim: true,
    palette: 0,
    dual: false,
    yLog: false,
    grid: true,
    xName: "x",
    yName: "y",
    datasets,
    ...extra,
  };
}

function makeDataset(name, xs, ys, extra = {}) {
  return {
    id: "id-" + name,
    name,
    conn: "m",
    connKey: "other",
    columns: ["x", "y"],
    xField: "x",
    yField: "y",
    rows: xs.length,
    fetchedAt: "",
    xValues: xs,
    values: ys,
    ...extra,
  };
}

test("escapeHtml escapes HTML metacharacters", () => {
  assert.equal(escapeHtml(`<img src="x" onerror='alert(1)'> & more`), "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; more");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(12.5), "12.5");
});

test("heatmap tooltip HTML-escapes category labels", () => {
  const doc = makeDoc(
    "heatmap",
    [
      makeDataset("h", [XSS_IMG, "B"], [7, 9], {
        heatYField: "period",
        heatYValues: [XSS_SCRIPT, "下午"],
      }),
    ],
    { heatLabels: true },
  );
  const option = buildOption(doc);
  const html = option.tooltip.formatter({ value: [0, 0, 7] });
  assert.ok(!html.includes("<img"), "raw <img> must not appear in tooltip HTML");
  assert.ok(!html.includes("<script"), "raw <script> must not appear in tooltip HTML");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"), "category is escaped");
  assert.ok(html.includes("&lt;script&gt;alert(2)&lt;/script&gt;"), "heat Y category is escaped");
  assert.ok(html.includes("<b>7</b>"), "intentional markup for the numeric value is kept");
});

test("heatmap tooltip escapes attribute-breaking quotes and SVG/onload payloads", () => {
  const doc = makeDoc(
    "heatmap",
    [makeDataset("h", [XSS_ATTR], [7], { heatYField: "period", heatYValues: [XSS_ATTR] })],
    { heatLabels: true },
  );
  const option = buildOption(doc);
  const html = option.tooltip.formatter({ value: [0, 0, 7] });
  assert.ok(!html.includes("<svg"), "no raw <svg tag");
  assert.ok(html.includes("&quot;&#39;&gt;&lt;svg/onload=alert(3)&gt;"), "quotes, apostrophe and angle brackets are all escaped");
});

test("heatmap tooltip keeps normal labels readable", () => {
  const doc = makeDoc("heatmap", [
    makeDataset("h", ["周一", "周二"], [10, 20], { heatYField: "period", heatYValues: ["上午", "下午"] }),
  ]);
  const option = buildOption(doc);
  assert.equal(option.tooltip.formatter({ value: [1, 0, 20] }), "周二 / 上午: <b>20</b>");
});

test("waterfall tooltip HTML-escapes step names", () => {
  const doc = makeDoc("waterfall", [makeDataset("w", [XSS_IMG, "成本"], [10, -4])]);
  const option = buildOption(doc);
  const html = option.tooltip.formatter([{ seriesType: "bar", seriesName: "增减", dataIndex: 0 }]);
  assert.ok(!html.includes("<img"), "raw <img> must not appear in tooltip HTML");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"), "step name is escaped");
  assert.ok(html.includes("变化: <b>10</b>"), "numeric delta keeps intentional markup");
  assert.ok(html.includes("累计: <b>10</b>"));
});

test("waterfall tooltip keeps normal step names readable", () => {
  const doc = makeDoc("waterfall", [makeDataset("w", ["收入", "成本"], [100, -40])]);
  const option = buildOption(doc);
  const html = option.tooltip.formatter([{ seriesType: "bar", seriesName: "增减", dataIndex: 1 }]);
  assert.equal(html, "成本<br/>变化: <b>-40</b><br/>累计: <b>60</b>");
});

test("waterfall tooltip escapes quotes and SVG payloads in step names", () => {
  const doc = makeDoc("waterfall", [makeDataset("w", [XSS_ATTR, "成本"], [10, -4])]);
  const option = buildOption(doc);
  const html = option.tooltip.formatter([{ seriesType: "bar", seriesName: "增减", dataIndex: 0 }]);
  const stripped = html.replace(/<\/?b>/g, "").replace(/<br\/>/g, "");
  assert.ok(!stripped.includes("<") && !stripped.includes(">"), "no raw markup remains after removing intentional <b>/<br/>");
  assert.ok(html.includes("&quot;&#39;&gt;&lt;svg/onload=alert(3)&gt;"), "quotes, apostrophe and angle brackets are all escaped");
});

// Coverage guard: out of all 15 chart kinds only heatmap and waterfall install a custom HTML tooltip
// formatter. Every other kind uses ECharts' default markup builder, which HTML-encodes names/values
// (echarts/lib/component/tooltip/tooltipMarkup.js: encodeHTML on header, name and value).
test("only heatmap and waterfall use custom tooltip formatters among all 15 chart kinds", () => {
  const kinds = ["line", "area", "bar", "hbar", "combo", "scatter", "bubble", "pie", "boxplot", "histogram", "radar", "heatmap", "kline", "pareto", "waterfall"];
  const custom = [];
  for (const kind of kinds) {
    const ds = makeDataset(`系列 ${XSS_ATTR}`, [XSS_IMG, "正常"], [10, -4], {
      heatYField: XSS_ATTR,
      heatYValues: [XSS_ATTR, "下午"],
      klineValues: { open: [10, 8], high: [12, 9], low: [9, 7], close: [11, 8.5], volume: [100, 120] },
    });
    const doc = makeDoc(kind, [ds], {
      xName: XSS_ATTR,
      yName: XSS_ATTR,
      dataLabels: true,
      klineMA: true,
      heatLabels: true,
      boxMean: true,
      boxOutliers: true,
      histRefLines: true,
    });
    const option = buildOption(doc);
    assert.ok(option.tooltip, `${kind}: tooltip is configured`);
    if (typeof option.tooltip.formatter === "function") {
      custom.push(kind);
      const html = kind === "waterfall"
        ? option.tooltip.formatter([{ seriesType: "bar", seriesName: ds.name, dataIndex: 0 }])
        : option.tooltip.formatter({ value: [0, 0, 10] });
      const stripped = html.replace(/<\/?b>/g, "").replace(/<br\/>/g, "");
      assert.ok(!stripped.includes("<") && !stripped.includes(">"), `${kind}: custom tooltip output contains no raw markup`);
    } else {
      // Default ECharts formatter: the tooltip option itself must not carry the raw payload as HTML.
      assert.ok(!JSON.stringify(option.tooltip).includes("<img"), `${kind}: no raw payload in tooltip option`);
    }
  }
  assert.deepEqual(custom.sort(), ["heatmap", "waterfall"]);
});
