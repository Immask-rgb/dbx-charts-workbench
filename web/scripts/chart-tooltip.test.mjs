// Regression tests for HTML injection in custom ECharts tooltips.
// Run: node --experimental-strip-types --test scripts/chart-tooltip.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { buildOption, escapeHtml } from "../src/lib/chart.ts";

const XSS_IMG = "<img src=x onerror=alert(1)>";
const XSS_SCRIPT = "<script>alert(2)</script>";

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
