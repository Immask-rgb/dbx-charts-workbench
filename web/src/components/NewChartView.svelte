<script lang="ts">
  import { CHART_TYPES } from "../lib/chart";

  let {
    parentPath,
    parentDepth,
    busy,
    onCancel,
    onCreate,
  }: {
    parentPath: string;
    parentDepth: number;
    busy: boolean;
    onCancel: () => void;
    onCreate: (types: string[], name: string) => void | Promise<void>;
  } = $props();

  let name = $state("科研数据可视化");
  let selected = $state<string[]>([]);

  function toggle(kind: string, coming?: boolean) {
    if (coming) return;
    selected = selected.includes(kind) ? selected.filter((k) => k !== kind) : [...selected, kind];
  }
  function submit() {
    if (!selected.length || busy) return;
    const chartName = name.trim() || "未命名图表";
    void onCreate([...selected], chartName);
  }
  let canCreate = $derived(selected.length > 0 && !busy);
</script>

<div class="newchart-pane">
  <div class="newchart-inner">
    <div class="nc-head">
      <h2>新建图表文件</h2>
      <p>选择要生成的一个或多个图表类型；创建后进入画布，点选哪个图表就配置哪个，右侧实时渲染。</p>
    </div>

    <div class="nc-card">
      <div class="field">
        <label for="new-chart-name">图表文件名称</label>
        <input id="new-chart-name" class="input" bind:value={name} maxlength="80" placeholder="例如：科研数据可视化" />
      </div>
      <div class="nc-path">
        存放位置：<b>{parentPath || "（未选择项目）"}</b>
        <span class="badge-soft">目录层级：第 {parentDepth} 层</span>
      </div>
    </div>

    <div class="nc-types">
      <div class="nc-types-head">
        <span>图表类型</span>
        <span class="muted">可多选 · 已选 <b>{selected.length}</b> 个</span>
      </div>
      <div class="type-grid">
        {#each CHART_TYPES as t}
          <button
            class="type-card"
            class:selected={selected.includes(t.kind)}
            class:coming={t.coming}
            disabled={t.coming}
            title={t.coming ? "后续版本提供" : t.desc}
            onclick={() => toggle(t.kind, t.coming)}
          >
            <span class="type-thumb" aria-hidden="true">
              {#if t.kind === "line" || t.kind === "area"}
                <svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 34h56" opacity=".35" />
                  {#if t.kind === "area"}<path d="M8 30l12-8 10 5 12-12 14-5v26H8z" fill="currentColor" opacity=".18" stroke="none" />{/if}
                  <polyline points="8,30 20,22 30,27 42,15 56,10" />
                </svg>
              {:else if t.kind === "scatter"}
                <svg viewBox="0 0 64 40" fill="currentColor">
                  <path d="M4 34h56v1H4z" opacity=".35" />
                  <circle cx="12" cy="26" r="2.4" /><circle cx="22" cy="18" r="2.4" /><circle cx="30" cy="23" r="2.4" /><circle cx="38" cy="12" r="2.4" /><circle cx="47" cy="17" r="2.4" /><circle cx="54" cy="8" r="2.4" />
                </svg>
              {:else if t.kind === "bar"}
                <svg viewBox="0 0 64 40" fill="currentColor">
                  <path d="M4 34h56v1H4z" opacity=".35" />
                  <rect x="10" y="20" width="7" height="12" rx="1.5" /><rect x="21" y="13" width="7" height="19" rx="1.5" /><rect x="32" y="17" width="7" height="15" rx="1.5" /><rect x="43" y="7" width="7" height="25" rx="1.5" />
                </svg>
              {:else if t.kind === "hbar"}
                <svg viewBox="0 0 64 40" fill="currentColor">
                  <path d="M4 5v30h56v1H4z" opacity=".35" />
                  <rect x="8" y="9" width="34" height="5" rx="1.5" /><rect x="8" y="18" width="24" height="5" rx="1.5" /><rect x="8" y="27" width="44" height="5" rx="1.5" />
                </svg>
              {:else if t.kind === "pie"}
                <svg viewBox="0 0 64 40" fill="currentColor">
                  <circle cx="32" cy="20" r="13" opacity=".22" /><path d="M32 20V7a13 13 0 0 1 11 6.5z" opacity=".85" /><path d="M32 20l11 6.5A13 13 0 0 1 22.5 31z" opacity=".5" />
                </svg>
              {:else}
                <svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="1.6">
                  <polygon points="32,5 52,14 48,32 16,32 12,14" opacity=".35" />
                </svg>
              {/if}
            </span>
            <span class="type-name">{t.label}</span>
            <span class="type-desc">{t.desc}</span>
            {#if selected.includes(t.kind)}<span class="type-check">✓</span>{/if}
            {#if t.coming}<span class="type-soon">后续</span>{/if}
          </button>
        {/each}
      </div>
    </div>

    <div class="nc-foot">
      <span class="muted">已选 <b>{selected.length}</b> 个类型 · 每个类型生成一个图表块</span>
      <div class="right">
        <button class="btn-ghost" onclick={onCancel} disabled={busy}>取消</button>
        <button class="btn-primary" disabled={!canCreate} onclick={submit}>{busy ? "创建中…" : "创建并开始配置 →"}</button>
      </div>
    </div>
  </div>
</div>
