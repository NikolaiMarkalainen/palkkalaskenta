<script lang="ts">
  import Card from '../components/Card.svelte'
  import HoursBar from '../components/HoursBar.svelte'
  import PeriodPicker from '../components/PeriodPicker.svelte'
  import ShiftSheet from '../components/ShiftSheet.svelte'
  import StoredFiles from '../components/StoredFiles.svelte'
  import { splitShift } from '../core/shiftHours'
  import { todayIso } from '../core/periods'
  import { date, day, hm } from '../lib/format'
  import { periods, selectPeriodOf, selectedPeriod, ui } from '../lib/state.svelte'
  import type { HourCategory } from '../lib/types'
  import {
    addShift,
    deleteShift,
    requestPersistence,
    shiftsBetween,
    updateShift,
    type ShiftInput,
    type StoredShift,
  } from '../storage'

  const period = $derived(selectedPeriod())
  const query = $derived(shiftsBetween(period.start, period.end))
  const rows = $derived(($query ?? []).map((s) => ({ ...s, ...splitShift(s) })))
  const sum = (k: HourCategory) => rows.reduce((a, s) => a + (s.hours[k] ?? 0), 0)
  const total = $derived(rows.reduce((a, s) => a + s.total, 0))

  const totals: { key: HourCategory; label: string; color: string }[] = [
    { key: 'ilta', label: 'Ilta 18–22', color: 'var(--c-ilta)' },
    { key: 'yo', label: 'Yö 22–06', color: 'var(--c-yo)' },
    { key: 'la', label: 'Lauantai', color: 'var(--c-la)' },
    { key: 'su', label: 'Su/pyhä', color: 'var(--c-su)' },
    { key: 'suIlta', label: 'Su ilta', color: 'var(--c-su)' },
    { key: 'suYo', label: 'Su yö', color: 'var(--c-su)' },
    { key: 'erla', label: 'Erityis-la', color: 'var(--c-erla)' },
    { key: 'erlaIlta', label: 'ErLa ilta', color: 'var(--c-erla)' },
    { key: 'erlaYo', label: 'ErLa yö', color: 'var(--c-erla)' },
  ]

  // Lomake: undefined = suljettu, null = uusi vuoro, olio = muokattava vuoro
  let editing = $state<StoredShift | null | undefined>(undefined)

  const defaults = $derived.by((): ShiftInput => {
    const last = rows.at(-1)
    const today = todayIso()
    const d = today >= period.start && today <= period.end ? today : period.start
    return { date: d, start: last?.start ?? '14:00', end: last?.end ?? '22:00' }
  })

  async function save(input: ShiftInput) {
    if (editing) await updateShift(editing.id, input)
    else {
      await addShift(input)
      requestPersistence() // pyydä selainta säilyttämään tiedot pysyvästi
    }
    editing = undefined
    if (input.date < period.start || input.date > period.end) selectPeriodOf(input.date)
  }

  async function remove() {
    if (editing) await deleteShift(editing.id)
    editing = undefined
  }
</script>

<div class="stack">
  <PeriodPicker items={periods()} selected={period.id} onselect={(id) => (ui.periodId = id)} />

  <Card>
    <div class="spread">
      <div>
        <span class="subtle">{date(period.start)} – {date(period.end)} · maksu {date(period.payDate)}</span>
        <p class="big num">{hm(total)} h</p>
      </div>
      <span class="subtle count">{rows.length} {rows.length === 1 ? 'vuoro' : 'vuoroa'}</span>
    </div>
    <div class="grid">
      {#each totals as t (t.key)}
        <div class={['cell', { zero: !sum(t.key) }]}>
          <span class="swatch" style:background={t.color}></span>
          <span class="subtle">{t.label}</span>
          <strong class="num">{hm(sum(t.key))}</strong>
        </div>
      {/each}
    </div>
  </Card>

  <div class="actions">
    <button class="btn primary" onclick={() => (editing = null)}>＋ Lisää vuoro</button>
    <StoredFiles periodId={period.id} kind="shiftlist" buttonLabel="Tallenna vuorotuloste" />
  </div>

  <h2 class="section-title">Vuorot</h2>
  {#if rows.length}
    <Card pad={false}>
      <ul class="shifts">
        {#each rows as s (s.id)}
          <li>
            <button onclick={() => (editing = s)}>
              <div class="when">
                <strong>{day(s.date)}</strong>
                <span class="num">{s.start}–{s.end}</span>
              </div>
              <div class="what">
                <div class="spread">
                  <span class="num">{hm(s.total)} h</span>
                  <span class="tags">
                    {#if s.hours.la}<span class="tag la">La {hm(s.hours.la)}</span>{/if}
                    {#if s.hours.su}<span class="tag su">Su {hm(s.hours.su)}</span>{/if}
                    {#if s.hours.erla}<span class="tag erla">ErLa {hm(s.hours.erla)}</span>{/if}
                  </span>
                </div>
                <HoursBar hours={s.hours} total={s.total} />
                {#each s.days.filter((d) => d.name) as d (d.date)}<span class="subtle">📅 {d.name}</span>{/each}
                {#if s.note}<span class="subtle">{s.note}</span>{/if}
              </div>
            </button>
          </li>
        {/each}
      </ul>
    </Card>
    <div class="legend subtle">
      <span><i style:background="var(--c-normal)"></i>Päivä</span>
      <span><i style:background="var(--c-ilta)"></i>Ilta</span>
      <span><i style:background="var(--c-yo)"></i>Yö</span>
    </div>
  {:else}
    <Card>
      <div class="empty">
        <h2>Ei vuoroja tällä jaksolla</h2>
        <p class="muted">Lisää vuorot, niin lasken ilta-, yö-, lauantai- ja sunnuntaitunnit automaattisesti.</p>
      </div>
    </Card>
  {/if}
</div>

{#if editing !== undefined}
  <ShiftSheet
    shift={editing ?? undefined}
    {defaults}
    onsave={save}
    ondelete={editing ? remove : undefined}
    onclose={() => (editing = undefined)}
  />
{/if}

<style>
  .big { font-size: 1.8rem; font-weight: 750; }
  .count { white-space: nowrap; align-self: flex-start; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 8px;
    margin-top: 12px;
  }
  .cell {
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .cell.zero { opacity: 0.5; }
  .cell .subtle { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

  .shifts { list-style: none; margin: 0; padding: 0; }
  .shifts li + li { border-top: 1px solid var(--line); }
  .shifts button {
    display: grid;
    grid-template-columns: 92px 1fr;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .when { display: flex; flex-direction: column; font-size: 0.9rem; }
  .what { display: flex; flex-direction: column; gap: 6px; }
  .tags { display: flex; gap: 4px; }
  .tag { font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 6px; color: #fff; }
  .tag.la { background: var(--c-la); }
  .tag.su { background: var(--c-su); }
  .tag.erla { background: var(--c-erla); }
  .legend { display: flex; gap: 14px; justify-content: center; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .empty { text-align: center; padding: 14px 6px; display: flex; flex-direction: column; gap: 6px; }
</style>
