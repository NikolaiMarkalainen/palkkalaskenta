<script lang="ts">
  import { absenceLabel } from '../lib/absence'
  // Yhden maksun vuorot kalenterina ja listana: palkka-/lisäjakso korostettuna, ylityöjakson muut päivät himmeämpinä.
  // Viikkosarake näyttää viikon tunnit, jotta ylityön voi tarkistaa silmämääräisesti.
  import { dayInfo } from '../core/holidays'
  import type { PaySchedule } from '../core/schedule'
  import { splitShift, type ShiftTimes } from '../core/shiftHours'
  import { date, day, hm } from '../lib/format'
  import HoursBar from './HoursBar.svelte'

  type S = ShiftTimes & { id?: string; code?: string }
  let { schedule, shifts }: { schedule: PaySchedule; shifts: S[] } = $props()

  const pad = (n: number) => String(n).padStart(2, '0')
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const parse = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  const inR = (d: string, r: { start: string; end: string }) => d >= r.start && d <= r.end

  const otPeriods = $derived(schedule.overtime.rule === '3vk' ? schedule.overtime.periods : [])
  const rows = $derived(
    shifts
      .filter((s) => inR(s.date, schedule.needed))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map((s) => ({ ...s, ...splitShift(s) })),
  )
  const baseRows = $derived(rows.filter((r) => inR(r.date, schedule.supplements) || inR(r.date, schedule.base)))
  const otOnly = $derived(rows.filter((r) => !inR(r.date, schedule.supplements) && !inR(r.date, schedule.base)))

  const weeks = $derived.by(() => {
    const first = parse(schedule.needed.start)
    first.setDate(first.getDate() - ((first.getDay() + 6) % 7))
    const last = parse(schedule.needed.end)
    const out: { days: { date: string; n: number; kind: 'base' | 'ot' | 'out' }[]; hours: number }[] = []
    for (const d = new Date(first); d <= last || out.at(-1)?.days.length !== 7; d.setDate(d.getDate() + 1)) {
      if (!out.length || out.at(-1)!.days.length === 7) out.push({ days: [], hours: 0 })
      const date = iso(d)
      const kind = inR(date, schedule.supplements) || inR(date, schedule.base) ? 'base' : otPeriods.some((p) => inR(date, p)) ? 'ot' : 'out'
      out.at(-1)!.days.push({ date, n: d.getDate(), kind })
      out.at(-1)!.hours += rows.filter((r) => r.date === date).reduce((a, r) => a + r.total, 0)
    }
    return out
  })
  const of = (d: string) => rows.filter((r) => r.date === d)
  const dayTotal = (d: string) => of(d).reduce((a, r) => a + r.total, 0)
  const marks = (d: string) => {
    const list = of(d)
    const sum = (k: 'ilta' | 'yo' | 'su' | 'la' | 'erla') => list.reduce((a, r) => a + (r.absence ? 0 : (r.hours[k] ?? 0)), 0)
    return { ilta: sum('ilta') > 0, yo: sum('yo') > 0, su: sum('su') > 0, la: sum('la') > 0, erla: sum('erla') > 0, abs: list.some((r) => r.absence), call: list.some((r) => r.callIn) }
  }

  let picked = $state<string | undefined>()
  let showList = $state(true)
  const listRows = $derived(picked ? rows.filter((r) => r.date === picked) : baseRows)
</script>

<section class="pay-shifts">
  <div class="head">
    <h3>Vuorot</h3>
    <span class="subtle num">{baseRows.length} vuoroa · {hm(baseRows.reduce((a, r) => a + r.total, 0))} h</span>
  </div>

  <div class="cal" role="grid" aria-label="Maksun vuorot">
    <div class="row hdr" role="row">
      {#each ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'] as w (w)}<span role="columnheader">{w}</span>{/each}
      <span role="columnheader" title="Viikon tunnit">Σ</span>
    </div>
    {#each weeks as w, wi (wi)}
      <div class="row" role="row">
        {#each w.days as d (d.date)}
          <button
            role="gridcell"
            class={['cell', d.kind, { has: of(d.date).length > 0, picked: picked === d.date, hol: !!dayInfo(d.date).name || dayInfo(d.date).type === 'su' }]}
            disabled={d.kind === 'out' && !of(d.date).length}
            aria-label="{date(d.date)}{of(d.date).length ? `, ${hm(dayTotal(d.date))} h` : ', ei vuoroa'}"
            onclick={() => (picked = picked === d.date ? undefined : d.date)}
          >
            <span class="n">{d.n}{d.n === 1 ? `.${Number(d.date.slice(5, 7))}.` : ''}</span>
            {#if of(d.date).length}
              <span class="h num">{hm(dayTotal(d.date))}</span>
              <span class="dots">
                {#if marks(d.date).abs}<i class="abs" title="Poissaolo"></i>{:else}
                  {#if marks(d.date).ilta}<i class="ilta"></i>{/if}
                  {#if marks(d.date).yo}<i class="yo"></i>{/if}
                  {#if marks(d.date).la}<i class="la"></i>{/if}
                  {#if marks(d.date).su}<i class="su"></i>{/if}
                  {#if marks(d.date).erla}<i class="erla"></i>{/if}
                {/if}
                {#if marks(d.date).call}<i class="call" title="Hälytys"></i>{/if}
              </span>
            {/if}
          </button>
        {/each}
        <span class="wsum num">{w.hours ? hm(w.hours) : ''}</span>
      </div>
    {/each}
  </div>

  <div class="legend subtle">
    <span><i class="sw base"></i>Tämän maksun työaika</span>
    {#if otPeriods.length}<span><i class="sw ot"></i>Vain ylityöjakso</span>{/if}
    <span><i class="dot ilta"></i>Ilta</span><span><i class="dot yo"></i>Yö</span><span><i class="dot la"></i>La</span><span><i class="dot su"></i>Su/pyhä</span><span><i class="dot abs"></i>Poissa</span>
  </div>

  <button class="toggle" aria-expanded={showList} onclick={() => (showList = !showList)}>
    {picked ? `Päivä ${day(picked)}` : 'Työajan vuorot listana'}
    <span aria-hidden="true">{showList ? '▴' : '▾'}</span>
  </button>
  {#if showList}
    {#if listRows.length}
      <ul class="list">
        {#each listRows as r, i (r.id ?? `${r.date}-${r.start}-${i}`)}
          <li>
            <span class="when"><strong>{day(r.date)}</strong><span class="num subtle">{r.start}–{r.end}</span></span>
            <span class="what">
              <span class="spread">
                <span class="num">{hm(r.total)} h</span>
                <span class="tags">
                  {#if r.absence}<span class="tag abs">{absenceLabel(r.absence)}</span>{/if}
                  {#if r.callIn}<span class="tag call">Hälytys {hm(r.callIn)}</span>{/if}
                  {#if r.extension}<span class="tag ext" title="Työvuoron pidennys: ylimääräistä palkkaa (TES § 31)">Pidennys +{hm(r.extension)} h</span>{/if}
                  {#if !r.absence && r.hours.ilta}<span class="tag ilta">Ilta {hm(r.hours.ilta)}</span>{/if}
                  {#if !r.absence && r.hours.yo}<span class="tag yo">Yö {hm(r.hours.yo)}</span>{/if}
                  {#if !r.absence && r.hours.la}<span class="tag la">La {hm(r.hours.la)}</span>{/if}
                  {#if !r.absence && r.hours.su}<span class="tag su">Su {hm(r.hours.su)}</span>{/if}
                  {#if !r.absence && r.hours.erla}<span class="tag erla">ErLa {hm(r.hours.erla)}</span>{/if}
                </span>
              </span>
              {#if !r.absence}<HoursBar hours={r.hours} total={r.total} />{/if}
            </span>
          </li>
        {/each}
      </ul>
      {#if !picked && otOnly.length}
        <p class="subtle note">Lisäksi ylityöjaksolla {otOnly.length} vuoroa ({hm(otOnly.reduce((a, r) => a + r.total, 0))} h) aiemmilla palkanmaksujaksoilla. Ne vaikuttavat vain ylityöhön.</p>
      {/if}
    {:else}
      <p class="subtle note">Ei vuoroja.</p>
    {/if}
  {/if}
</section>

<style>
  .pay-shifts { display: flex; flex-direction: column; gap: 10px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .cal { display: flex; flex-direction: column; gap: 3px; }
  .row { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)) 40px; gap: 3px; }
  .hdr span { text-align: center; font-size: 0.68rem; font-weight: 700; text-transform: uppercase; color: var(--ink-3); }
  .cell {
    display: flex; flex-direction: column; align-items: center; gap: 1px;
    min-height: 50px; padding: 4px 2px; border: 1px solid transparent; border-radius: 8px;
    background: none; font: inherit; color: var(--ink-3); cursor: pointer;
  }
  .cell:disabled { cursor: default; }
  .cell.base { background: var(--surface-2); color: var(--ink); border-color: var(--line); }
  .cell.ot { background: repeating-linear-gradient(135deg, var(--surface-2) 0 5px, transparent 5px 9px); color: var(--ink-2); }
  .cell.out { opacity: 0.45; }
  .cell.has.base { background: var(--brand-soft); border-color: color-mix(in srgb, var(--brand) 35%, var(--line)); }
  .cell.has.ot { border-color: var(--line); }
  .cell.picked { outline: 2px solid var(--brand); outline-offset: -1px; }
  .cell.hol .n { color: var(--c-su); }
  .n { font-size: 0.7rem; font-weight: 650; }
  .h { font-size: 0.78rem; font-weight: 750; }
  .dots { display: flex; gap: 2px; min-height: 6px; }
  .dots i, .dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; }
  .ilta { background: var(--c-ilta); }
  .yo { background: var(--c-yo); }
  .la { background: var(--c-la); }
  .su { background: var(--c-su); }
  .erla { background: var(--c-erla); }
  .abs { background: var(--ink-3); }
  .call { background: var(--brand); outline: 1px solid var(--surface); }
  .wsum { align-self: center; text-align: right; font-size: 0.74rem; font-weight: 700; color: var(--ink-2); }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 0.74rem; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid var(--line); }
  .sw.base { background: var(--brand-soft); }
  .sw.ot { background: repeating-linear-gradient(135deg, var(--surface-2) 0 3px, transparent 3px 5px); }
  .toggle { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 8px 0 0; border: 0; border-top: 1px solid var(--line); background: none; font: inherit; font-weight: 650; font-size: 0.88rem; cursor: pointer; }
  .list { list-style: none; margin: 0; padding: 0; }
  .list li { display: grid; grid-template-columns: 88px 1fr; gap: 10px; padding: 8px 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .when { display: flex; flex-direction: column; font-size: 0.86rem; }
  .what { display: flex; flex-direction: column; gap: 5px; justify-content: center; }
  .spread { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .tags { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
  .tag { font-size: 0.7rem; font-weight: 700; padding: 1px 6px; border-radius: 6px; color: #fff; }
  .tag.call { background: var(--brand); color: var(--surface); }
  .tag.ext { background: var(--ok); color: var(--surface); }
  .note { font-size: 0.78rem; }
</style>
