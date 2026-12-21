<script lang="ts">
  import type { Status } from '../lib/types'

  interface Item {
    id: string
    start: string
    end: string
    status?: Status
  }

  let { items, selected, onselect }: { items: Item[]; selected: string; onselect: (id: string) => void } = $props()

  const label = (s: string, e: string) => {
    const a = new Date(s + 'T12:00'), b = new Date(e + 'T12:00')
    const sameMonth = a.getMonth() === b.getMonth()
    return sameMonth
      ? `${a.getDate()}.–${b.getDate()}.${b.getMonth() + 1}.`
      : `${a.getDate()}.${a.getMonth() + 1}.–${b.getDate()}.${b.getMonth() + 1}.`
  }
</script>

<div class="picker" role="tablist" aria-label="Palkanmaksujakso">
  {#each items as p (p.id)}
    <button role="tab" aria-selected={selected === p.id} class={{ active: selected === p.id }} onclick={() => onselect(p.id)}>
      {#if p.status}<span class="dot {p.status}"></span>{/if}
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
