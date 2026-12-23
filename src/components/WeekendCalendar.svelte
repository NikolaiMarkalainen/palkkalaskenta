<script lang="ts">
  // TES § 16: pitkän viikonlopun tarkistuksen vuorot nähtäväksi. Yksi rivi per viikonloppu (pe · la · su · ma),
  // edellisestä vapaasta toteutumatta jääneeseen. Ikkunaan pe 18.00 – ma 06.00 osuva osa korostetaan.
  import { absenceLabel } from '../lib/absence'
  import { dayInfo } from '../core/holidays'
  import { weekends } from '../core/longWeekend'
  import type { ShiftTimes } from '../core/shiftHours'
  import { date, hm } from '../lib/format'

  let { shifts, from, to }: { shifts: ShiftTimes[]; from: string; to: string } = $props()

  const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const DAYS = ['pe', 'la', 'su', 'ma']

  const rows = $derived(
    weekends(shifts, from, addDays(to, 3)).map((w) => ({
      ...w,
      days: DAYS.map((name, i) => {
        const d = addDays(w.friday, i)
        const list = shifts
          .filter((s) => s.date === d)
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((s) => {
            const a = toMin(s.start)
            const b = toMin(s.end) <= a ? toMin(s.end) + 1440 : toMin(s.end)
            // Osuuko vuoro ikkunaan: pe vain klo 18 jälkeen, la–su kokonaan, ma vain ennen klo 06 (ja su yön yli ma:lle)
            const inWindow = !s.absence || s.absence === 'K' ? (i === 0 ? b > 18 * 60 : i === 3 ? a < 6 * 60 : true) : false
            return { s, inWindow }
          })
        return { date: d, name, n: `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`, holiday: dayInfo(d).name, list }
      }),
    })),
  )
</script>

<div class="wk">
  <div class="row head" aria-hidden="true">
    <span></span>
    {#each DAYS as d (d)}<span>{d}</span>{/each}
    <span>pe 18 – ma 06</span>
  </div>
  {#each rows as r (r.friday)}
    <div class={['row', { free: r.free, missed: r.friday === to, first: r.friday === from }]}>
      <span class="lbl">
        {#if r.friday === from}Edellinen vapaa{:else}{rows.indexOf(r)}. vkl{/if}
      </span>
      {#each r.days as d (d.date)}
        <span class="cell" title={d.holiday}>
          <span class="n">{d.n}</span>
          {#each d.list as x (x.s.date + x.s.start)}
            <span class={['sh', { hit: x.inWindow, abs: !!x.s.absence && x.s.absence !== 'K' }]}>
              <span class="t">{x.s.start}–</span><span class="t">{x.s.end}</span>{#if x.s.absence}<span class="what">{absenceLabel(x.s.absence).toLowerCase()}</span>{/if}
            </span>
          {/each}
        </span>
      {/each}
      <span class="res">
        {#if r.free}<strong class="ok">vapaa</strong>{:else}<strong>{hm(r.worked)} h työtä</strong>{/if}
      </span>
    </div>
  {/each}
  <p class="subtle note">
    Korostettu vuoro osuu pitkän viikonlopun aikaan (pe klo 18 – ma klo 06). Neljän viikonlopun aikana ei ollut vapaata, joten
    korvaus lasketaan neljännestä ({date(to)}). Poissaolo (esim. sairaus) ei ole työtä.
    Jos työvuorolistaan oli merkitty jokin muu viikonloppu pitkäksi, korvaus määräytyy sen mukaan.
  </p>
</div>

<style>
  .wk { display: flex; flex-direction: column; gap: 4px; margin: 10px 0 4px; font-size: 0.82rem; }
  .row { display: grid; grid-template-columns: 5.2rem repeat(4, minmax(0, 1fr)) 5.6rem; gap: 4px; align-items: stretch; }
  .head { color: var(--ink-3); font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .head span { text-align: center; }
  .head span:first-child, .head span:last-child { text-align: left; }
  .lbl { color: var(--ink-3); font-size: 0.74rem; align-self: center; }
  .cell {
    display: flex; flex-direction: column; gap: 2px; min-height: 2.4rem; padding: 4px 5px;
    border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface);
  }
  .n { color: var(--ink-3); font-size: 0.72rem; }
  .sh { font-variant-numeric: tabular-nums; color: var(--ink-2); display: flex; flex-wrap: wrap; column-gap: 0; }
  .t { white-space: nowrap; }
  .what { flex-basis: 100%; overflow-wrap: anywhere; min-width: 0; font-size: 0.7rem; font-weight: 400; color: var(--ink-3); }
  .sh.hit { color: var(--ink); font-weight: 600; background: var(--warn-soft); border-radius: 4px; padding: 0 3px; }
  .row.missed .sh.hit { background: var(--surface); color: var(--err); }
  .sh.abs { color: var(--ink-3); font-style: italic; }
  .res { align-self: center; font-size: 0.78rem; }
  .ok { color: var(--ok); }
  .row.free .cell { background: var(--ok-soft); border-color: transparent; }
  .row.missed .cell { border-color: var(--err); background: var(--err-soft); }
  .row.missed .lbl, .row.missed .res { color: var(--err); font-weight: 600; }
  .note { margin: 6px 0 0; font-size: 0.76rem; }
  @media (max-width: 420px) {
    .wk { font-size: 0.76rem; }
    .row { grid-template-columns: 2.9rem repeat(4, minmax(0, 1fr)) 3.3rem; gap: 3px; }
    .cell { padding: 3px; }
    .lbl, .res { font-size: 0.7rem; }
  }
</style>
