<script lang="ts">
  import { dayInfo } from '../core/holidays'
  import { absenceLabel, isTraining } from '../lib/absence'
  import type { ShiftSplit } from '../core/shiftHours'
  import type { StoredShift } from '../storage'

  type Row = StoredShift & ShiftSplit

  let {
    month,
    shifts,
    selected,
    range,
    today,
    onselect,
  }: {
    /** YYYY-MM */
    month: string
    shifts: Row[]
    selected: string
    /** Korostettava palkanmaksujakso */
    range?: { start: string; end: string }
    today: string
    onselect: (date: string) => void
  } = $props()

  const pad = (n: number) => String(n).padStart(2, '0')
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

  /** 6 viikkoa, maanantaista alkaen */
  const days = $derived.by(() => {
    const [y, m] = month.split('-').map(Number)
    const first = new Date(y, m - 1, 1)
    const offset = (first.getDay() + 6) % 7
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(y, m - 1, 1 - offset + i)
      const date = iso(d)
      return { date, day: d.getDate(), inMonth: d.getMonth() === m - 1, info: dayInfo(date) }
    })
  })

  const byDate = $derived.by(() => {
    const map = new Map<string, Row[]>()
    for (const s of shifts) (map.get(s.date) ?? map.set(s.date, []).get(s.date)!).push(s)
    return map
  })

  const listFor = (date: string) => byDate.get(date) ?? []
  // Poissaolo (esim. S = sairaus) näytetään kirjaimella, ei kellonajalla; koulutus on työtä
  const isAbsence = (s: Row) => !!s.absence && !isTraining(s.absence)
  const absences = (date: string) => listFor(date).filter(isAbsence).map((s) => absenceLabel(s.absence!).toLowerCase())

  /** Vuoron väri: alkupäivän tyyppi (su/pyhä, ErLa), muuten hallitseva vuorokaudenaika */
  function tone(s: Row): string {
    const h = s.hours
    const type = dayInfo(s.date).type
    if (type === 'su') return 'su'
    if (type === 'erla') return 'erla'
    const night = (h.yo ?? 0) + (h.suYo ?? 0) + (h.erlaYo ?? 0)
    const eve = (h.ilta ?? 0) + (h.suIlta ?? 0) + (h.erlaIlta ?? 0)
    if (night >= eve && night >= (h.normaali ?? 0) && night > 0) return 'yo'
    if (eve > (h.normaali ?? 0)) return 'ilta'
    return 'day'
  }

  const weekdays = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su']
</script>

<div class="cal" role="grid" aria-label="Vuorokalenteri">
  <div class="head" role="row">
    {#each weekdays as w (w)}<span role="columnheader" class={{ weekend: w === 'su' }}>{w}</span>{/each}
  </div>
  <div class="grid">
    {#each days as d (d.date)}
      <button
        role="gridcell"
        class={[
          'cell',
          {
            out: !d.inMonth,
            sel: d.date === selected,
            today: d.date === today,
            inrange: range && d.date >= range.start && d.date <= range.end,
            red: d.info.type === 'su',
            purple: d.info.type === 'erla',
          },
        ]}
        aria-selected={d.date === selected}
        aria-label="{d.day}.{d.date.slice(5, 7).replace(/^0/, '')}. {listFor(d.date).length ? `${listFor(d.date).length} vuoroa` : 'ei vuoroja'}{absences(d.date).length ? `, ${absences(d.date).join(', ')}` : ''}{d.info.name ? `, ${d.info.name}` : ''}"
        onclick={() => onselect(d.date)}
      >
        <span class="num">{d.day}</span>
        {#if d.info.name}<span class="hol" title={d.info.name}></span>{/if}
        <span class="chips">
          {#each listFor(d.date).slice(0, 2) as s (s.id)}
            {#if isAbsence(s)}
              <span class="chip abs" title="{absenceLabel(s.absence!)} {s.start}–{s.end}">{s.absence}</span>
            {:else}
              <span class={['chip', tone(s), { plan: s.scheduled }]} title={s.scheduled ? 'Suunniteltu (työvuorolista)' : undefined}>{s.start}</span>
            {/if}
          {/each}
          {#if listFor(d.date).length > 2}<span class="more">+{listFor(d.date).length - 2}</span>{/if}
        </span>
      </button>
    {/each}
  </div>
</div>

<style>
  .cal { user-select: none; }
  .head, .grid { display: grid; grid-template-columns: repeat(7, 1fr); }
  .head span {
    text-align: center;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--ink-3);
    text-transform: uppercase;
    padding: 6px 0;
  }
  .head .weekend { color: var(--c-su); }
  .grid { gap: 3px; }
  .cell {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    min-height: 62px;
    padding: 4px 3px;
    border: 1px solid transparent;
    border-radius: 9px;
    background: var(--surface);
    text-align: left;
    cursor: pointer;
  }
  .cell.inrange { background: var(--brand-soft); }
  .cell.out { opacity: 0.4; }
  .cell.today .num { background: var(--ink); color: var(--paper); border-radius: 999px; padding: 0 6px; }
  .cell.sel { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand) inset; }
  .num { align-self: flex-start; font-size: 0.82rem; font-weight: 700; line-height: 1.4; padding-left: 3px; }
  .red .num { color: var(--c-su); }
  .purple .num { color: var(--c-erla); }
  .cell.today.red .num, .cell.today.purple .num { color: var(--paper); }
  .hol { position: absolute; top: 6px; right: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--c-su); }
  .purple .hol { background: var(--c-erla); }
  .chips { display: flex; flex-direction: column; gap: 2px; }
  .chip {
    display: block;
    font-size: 0.66rem;
    font-weight: 700;
    line-height: 1.5;
    text-align: center;
    border-radius: 5px;
    color: #fff;
    font-variant-numeric: tabular-nums;
    background: var(--c-normal);
  }
  .chip.ilta { background: var(--c-ilta); }
  .chip.yo { background: var(--c-yo); }
  .chip.su { background: var(--c-su); }
  .chip.erla { background: var(--c-erla); }
  /* Suunniteltu (ei vielä toteutunut): katkoviivareunus, haaleampi */
  .chip.plan { opacity: 0.75; outline: 1.5px dashed var(--ink-2); outline-offset: -1.5px; }
  .chip.abs { background: var(--err-soft); color: var(--err); box-shadow: inset 0 0 0 1.5px var(--err); }
  .more { font-size: 0.62rem; text-align: center; color: var(--ink-3); }
  @media (min-width: 600px) {
    .cell { min-height: 78px; padding: 6px; }
    .chip { font-size: 0.74rem; }
  }
</style>
