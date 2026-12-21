<script lang="ts">
  import { periods } from '../lib/mock'
  import { ui } from '../lib/state.svelte'

  const label = (s: string, e: string) => {
    const a = new Date(s + 'T12:00'), b = new Date(e + 'T12:00')
    return `${a.getDate()}.–${b.getDate()}.${b.getMonth() + 1}.`
  }
</script>

<div class="picker" role="tablist" aria-label="Palkanmaksujakso">
  {#each periods as p (p.id)}
    <button
      role="tab"
      aria-selected={ui.periodId === p.id}
      class={{ active: ui.periodId === p.id }}
      onclick={() => (ui.periodId = p.id)}
    >
      <span class="dot {p.status}"></span>
      {label(p.start, p.end)}
    </button>
  {/each}
</div>

<style>
  .picker {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 -16px;
    padding: 2px 16px;
  }
  button {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 38px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface);
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;
  }
  .active { background: var(--ink); border-color: var(--ink); color: var(--paper); }
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  .dot.ok { background: var(--ok); }
  .dot.warn { background: var(--warn); }
  .dot.err { background: var(--err); }
  .dot.pending { background: var(--info); }
</style>
