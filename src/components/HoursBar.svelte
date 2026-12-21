<script lang="ts">
  import type { Hours } from '../lib/types'

  // Palkki näyttää vuoron jakautumisen vuorokaudenajan mukaan (päivä / ilta / yö).
  // La-, su- ja erityislauantaitunnit ovat päällekkäisiä lisiä, ne näytetään merkkeinä palkin alla.
  let { hours, total }: { hours: Hours; total: number } = $props()

  const day = $derived(hours.normaali ?? 0)
  const evening = $derived((hours.ilta ?? 0) + (hours.suIlta ?? 0) + (hours.erlaIlta ?? 0))
  const night = $derived((hours.yo ?? 0) + (hours.suYo ?? 0) + (hours.erlaYo ?? 0))
  const pct = (v: number) => `${total ? (v / total) * 100 : 0}%`
</script>

<div class="bar" role="img" aria-label="Päivä {day} h, ilta {evening} h, yö {night} h">
  {#if day}<span class="seg day" style:width={pct(day)}></span>{/if}
  {#if evening}<span class="seg ilta" style:width={pct(evening)}></span>{/if}
  {#if night}<span class="seg yo" style:width={pct(night)}></span>{/if}
</div>

<style>
  .bar {
    display: flex;
    gap: 2px;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--surface-2);
  }
  .seg { height: 100%; }
  .day { background: var(--c-normal); }
  .ilta { background: var(--c-ilta); }
  .yo { background: var(--c-yo); }
</style>
