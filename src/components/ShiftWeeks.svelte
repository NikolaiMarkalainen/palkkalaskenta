<script lang="ts">
  // Vuorot viikoittain (ma–su) tarkistuksen avuksi: esim. § 31 pidennys tai § 29 3 vk ylityöjakso.
  // Korostettavat päivät (marks) saavat oman huomautuksen; limit-rajalla näytetään kertyvät tunnit ja raja ylittyvä kohta.
  import { absenceLabel, isTraining } from '../lib/absence'
  import { dayInfo } from '../core/holidays'
  import { hoursWithin, mondayOf } from '../core/expected'
  import type { ShiftTimes } from '../core/shiftHours'
  import { hm } from '../lib/format'

  let {
    shifts,
    from,
    to,
    marks = {},
    limit,
    note,
  }: {
    shifts: ShiftTimes[]
    from: string
    to: string
    /** päivä → huomautus (korostetaan) */
    marks?: Record<string, string>
    /** Jakson ylityöraja (h): näytetään kertyvät tunnit */
    limit?: number
    note?: string
  } = $props()

  const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  const DAYS = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su']

  const weeks = $derived.by(() => {
    const out = []
    let cum = 0
    for (let w = mondayOf(from); w <= to; w = addDays(w, 7)) {
      const end = addDays(w, 6)
      // Vain jakson sisällä olevat tunnit (keskiyön yli -vuoro jaetaan päivittäin)
      const a = w < from ? from : w
      const b = end > to ? to : end
      const hours = shifts.reduce((s, x) => s + hoursWithin(x, a, b), 0)
      const before = cum
      cum += hours
      out.push({
        monday: w,
        hours,
        cum,
        crossed: limit !== undefined && before <= limit && cum > limit,
        over: limit !== undefined && cum > limit,
        days: DAYS.map((name, i) => {
          const d = addDays(w, i)
          return {
            date: d,
            day: `${Number(d.slice(8, 10))}.`,
            month: `${Number(d.slice(5, 7))}.`,
            out: d < from || d > to,
            info: dayInfo(d),
            list: shifts.filter((s) => s.date === d).sort((x, y) => x.start.localeCompare(y.start)),
          }
        }),
      })
    }
    return out
  })
  const total = $derived(weeks.at(-1)?.cum ?? 0)
</script>

<div class="wk">
  <div class="row head" aria-hidden="true">
    {#each DAYS as d (d)}<span>{d}</span>{/each}
    <span>{limit !== undefined ? 'kertymä' : 'viikko'}</span>
  </div>
  {#each weeks as w (w.monday)}
    <div class={['row', { crossed: w.crossed }]}>
      {#each w.days as d (d.date)}
        <span class={['cell', { out: d.out, mark: !!marks[d.date], su: d.info.type === 'su' }]} title={d.info.name}>
          <span class="n">{d.day}<span class="m">{d.month}</span></span>
          {#each d.list as s (s.date + s.start)}
            <span class={['sh', { abs: !!s.absence && !isTraining(s.absence) }]}>
              <span class="t">{s.start}–</span><span class="t">{s.end}</span>{#if s.absence}<span class="what" title={absenceLabel(s.absence)}><span class="long">{absenceLabel(s.absence).toLowerCase()}</span><span class="short">{s.absence}</span></span>{/if}
            </span>
          {/each}
          {#if marks[d.date]}<span class="mk">{marks[d.date]}</span>{/if}
        </span>
      {/each}
      <span class="res">
        <strong>{hm(w.hours)} h</strong>
        {#if limit !== undefined}<span class={['cum', { over: w.over }]}>Σ {hm(w.cum)} h</span>{/if}
      </span>
    </div>
  {/each}
  {#if limit !== undefined}
    <p class="sum">
      Jakson tunnit {hm(total)} h, raja {limit} h
      {#if total > limit}→ <strong class="over">ylityötä {hm(total - limit)} h</strong>{:else}→ ei ylityötä{/if}
    </p>
  {/if}
  {#if note}<p class="subtle note">{note}</p>{/if}
</div>

<style>
  .wk { display: flex; flex-direction: column; gap: 4px; margin: 10px 0 4px; font-size: 0.8rem; }
  .row { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)) 4.6rem; gap: 3px; align-items: stretch; }
  .head { color: var(--ink-3); font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .head span { text-align: center; }
  .head span:last-child { text-align: left; }
  .cell { display: flex; flex-direction: column; gap: 2px; padding: 4px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); min-height: 2.6rem; }
  .cell.out { opacity: 0.4; background: transparent; }
  .cell.su .n { color: var(--c-su); }
  .cell.mark { border-color: var(--warn); background: var(--warn-soft); }
  .n { font-weight: 700; font-size: 0.72rem; }
  .sh { display: flex; flex-wrap: wrap; font-variant-numeric: tabular-nums; line-height: 1.25; }
  .t { white-space: nowrap; }
  .sh.abs { color: var(--ink-3); font-style: italic; }
  .what { width: 100%; font-size: 0.68rem; }
  .what .short { display: none; }
  .mk { font-size: 0.68rem; font-weight: 600; color: var(--warn); line-height: 1.25; }
  .res { display: flex; flex-direction: column; justify-content: center; font-size: 0.76rem; font-variant-numeric: tabular-nums; }
  .cum { color: var(--ink-3); }
  .cum.over, .over { color: var(--err); font-weight: 600; }
  .row.crossed .res { border-left: 2px solid var(--err); padding-left: 4px; }
  .sum { margin: 4px 0 0; font-size: 0.8rem; }
  .note { margin: 4px 0 0; font-size: 0.76rem; }
  @media (max-width: 420px) {
    .wk { font-size: 0.62rem; }
    .row { grid-template-columns: repeat(7, minmax(0, 1fr)) 3.2rem; gap: 2px; }
    .cell { padding: 2px 1px; min-width: 0; }
    .n .m { display: none; }
    .t { letter-spacing: -0.02em; }
    .what .long { display: none; }
    .what .short { display: inline; font-weight: 700; color: var(--err); font-style: normal; }
    .mk { font-size: 0.58rem; }
    .res { font-size: 0.62rem; }
  }
</style>
