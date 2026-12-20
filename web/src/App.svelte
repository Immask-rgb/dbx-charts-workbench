<script lang="ts">
  import { onMount } from "svelte";
  import Workbench from "./components/Workbench.svelte";
  import ResultView from "./components/ResultView.svelte";
  import { initDbx, errorText, type DbxEnv } from "./lib/dbx";
  import { RESULT_VIEW_ID } from "./lib/chart";

  let env = $state<DbxEnv | null>(null);
  let error = $state("");
  let loading = $state(true);

  onMount(async () => {
    try {
      env = await initDbx();
    } catch (e) {
      error = errorText(e);
    }
    loading = false;
  });

  let isResult = $derived(env?.contributionId === RESULT_VIEW_ID || Boolean(env?.contributionId?.endsWith(".result")));
</script>

{#if loading}
  <div class="boot"><span class="spinner"></span><span>正在连接 DBX…</span></div>
{:else if error}
  <div class="boot error"><b>DBX Charts 无法启动</b><span>{error}</span></div>
{:else if env}
  {#if isResult}
    <ResultView {env} />
  {:else}
    <Workbench {env} />
  {/if}
{/if}

<style>
  .boot {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--muted);
    font-size: 13px;
    padding: 24px;
    text-align: center;
  }
  .boot.error {
    color: #b91c1c;
  }
</style>
