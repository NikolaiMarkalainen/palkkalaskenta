<script lang="ts">
  import { absenceLabel } from '../lib/absence'
  import Calendar from '../components/Calendar.svelte'
  import Card from '../components/Card.svelte'
  import HoursBar from '../components/HoursBar.svelte'
  import ImportSheet from '../components/ImportSheet.svelte'
  import ShiftSheet from '../components/ShiftSheet.svelte'
  import StoredFiles from '../components/StoredFiles.svelte'
  import { dayInfo, holidaysOfYear } from '../core/holidays'
  import { periodOf, todayIso } from '../core/periods'
  import { joinMidnight } from '../core/midnight'
  import { splitShift } from '../core/shiftHours'
  import { summarizeWorkPeriod, workPeriodOf } from '../core/workPeriod'
  import { date, day, hm } from '../lib/format'
  import { app, ui } from '../lib/state.svelte'
  import type { HourCategory } from '../lib/types'
  import {
    addShift,
    deleteShift,
    requestPersistence,
    shiftsBetween,
    updateJoinedShift,
    updateShift,
    type ShiftInput,
    type StoredShift,
  } from '../storage'

  const today = todayIso()
  let selectedDate = $state(today)
  let month = $state(today.slice(0, 7))
  let view = $state<'kalenteri' | 'lista' | 'tyojakso'>('kalenteri')

  const period = $derived(periodOf(selectedDate, app.profile.payRhythm))
  $effect(() => {
    ui.periodId = period.id
  })

  // Kalenterin näkyvä alue (6 viikkoa) ja valitun palkanmaksujakson vuorot
  const shift = (d: string, n: number) => {
    const [y, m, dd] = d.split('-').map(Number)
    const t = new Date(y, m - 1, dd + n)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  }
  const monthQuery = $derived(shiftsBetween(shift(`${month}-01`, -7), shift(`${month}-01`, 42)))
  const periodQuery = $derived(shiftsBetween(period.start, period.end))
  const split = <T extends StoredShift>(list: T[] | undefined) => (list ?? []).map((s) => ({ ...s, ...splitShift(s) }))
  // Jakson vaihteessa kahteen osaan jaettu yön yli -vuoro näkyy kalenterissa yhtenä; jaksoissa osat ovat erikseen
  const joined = $derived(joinMidnight($monthQuery ?? []))
  const monthRows = $derived(split(joined))
  const continuesTo = (id: string) => joined.find((s) => s.id === id)?.tail?.end
  const rows = $derived(split($periodQuery))
  const dayRows = $derived(monthRows.filter((s) => s.date === selectedDate))
  const selectedInfo = $derived(dayInfo(selectedDate))

  // Työjakso (3 vk, § 29): valitun päivän jakso
  const wp = $derived(workPeriodOf(selectedDate, app.profile))
  const wpQuery = $derived(shiftsBetween(shift(wp.start, -1), wp.end))
  const work = $derived(summarizeWorkPeriod(wp, $wpQuery ?? [], app.profile, today))
  const wpPct = $derived(Math.min(100, (work.hours / work.limit) * 100))
  const contractPct = $derived(work.contractHours !== undefined ? Math.min(100, (work.contractHours / work.limit) * 100) : undefined)
  function moveWork(n: number) {
    selectDay(shift(n < 0 ? wp.start : wp.end, n < 0 ? -21 : 1))
  }
  const wsum = (k: HourCategory) => work.totals[k] ?? 0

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

  // TES 1.4.2025–31.3.2028: pyhät koko sopimuskaudelta
  const TES_YEARS = [2025, 2026, 2027, 2028]
  let pickedYear = $state<number | undefined>()
  const year = $derived(pickedYear ?? Math.min(2028, Math.max(2025, Number(month.slice(0, 4)))))
  const holidayList = $derived(holidaysOfYear(year).filter((h) => h.date >= '2025-04-01' && h.date <= '2028-03-31'))
  let showHolidays = $state(false)

  const monthName = $derived.by(() => {
    const [y, m] = month.split('-').map(Number)
    const name = new Date(y, m - 1, 1).toLocaleDateString('fi-FI', { month: 'long' })
    return `${name[0].toUpperCase()}${name.slice(1)} ${y}`
  })
  function moveMonth(n: number) {
    const [y, m] = month.split('-').map(Number)
    const t = new Date(y, m - 1 + n, 1)
    month = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`
  }
  function selectDay(d: string) {
    selectedDate = d
    if (d.slice(0, 7) !== month) month = d.slice(0, 7)
  }
  /** Edellinen/seuraava palkanmaksujakso: valitaan jakson ensimmäinen vuoropäivä tai alkupäivä */
  function movePeriod(n: number) {
    const target = periodOf(n < 0 ? shift(period.start, -1) : shift(period.end, 1), app.profile.payRhythm)
    selectDay(target.start)
  }
  function goToday() {
    selectDay(today)
  }

  // ---- Lomakkeet ----
  // undefined = suljettu, null = uusi vuoro, olio = muokattava vuoro
  let editing = $state<(StoredShift & { tail?: StoredShift }) | null | undefined>(undefined)
  const defaults = $derived.by((): ShiftInput => {
    const last = rows.at(-1) ?? monthRows.at(-1)
    return { date: selectedDate, start: last?.start ?? '14:00', end: last?.end ?? '22:00' }
  })

  async function save(input: ShiftInput) {
    if (editing?.tail) await updateJoinedShift(editing.id, editing.tail.id, input)
    else if (editing) await updateShift(editing.id, input)
    else {
      await addShift(input)
      requestPersistence()
    }
    editing = undefined
    selectDay(input.date)
  }
  async function remove() {
    if (editing) await deleteShift(editing.id)
    if (editing?.tail) await deleteShift(editing.tail.id)
    editing = undefined
  }

  let importFiles = $state<File[]>([])
  let importInput: HTMLInputElement
  function pickImport() {
    const f = Array.from(importInput.files ?? [])
    importInput.value = ''
    if (f.length) importFiles = f
  }
  function imported(first?: string) {
    importFiles = []
    if (first) selectDay(first)
  }
</script>

<div class="stack">
  <div class="toolbar">
    <button class="btn primary" onclick={() => importInput.click()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
      Tuo vuorotulosteita
    </button>
    <button class="btn" onclick={() => (editing = null)}>＋ Lisää vuoro</button>
    <input bind:this={importInput} type="file" accept="application/pdf,.pdf" multiple hidden onchange={pickImport} />
  </div>
  <p class="formats subtle">
    <strong>Tuetut tiedostot:</strong> TyövuoroVelhon henkilökohtainen tuloste (PDF): <em>Toteutuneet työvuorot</em> (tehdyt, palkan peruste)
    sekä <em>Suunnitellut työvuorot</em> ja <em>Työvuorolistat</em> (tulevat vuorot, esim. 3 vk jakso). Toteutunut korvaa aina suunnitellun, ja uusi lista päivittää vanhan: muuttuneet vuorot korvataan ja listalta poistuneet poistetaan. Useita tulosteita voi
    tuoda kerralla. Muita vuorolistoja ei vielä tunnisteta: lisää vuorot silloin käsin.
  </p>

  <div class="seg" role="tablist" aria-label="Näkymä">
    <button role="tab" aria-selected={view === 'kalenteri'} class={{ on: view === 'kalenteri' }} onclick={() => (view = 'kalenteri')}>Kalenteri</button>
    <button role="tab" aria-selected={view === 'lista'} class={{ on: view === 'lista' }} onclick={() => (view = 'lista')}>Jakson vuorot</button>
    <button role="tab" aria-selected={view === 'tyojakso'} class={{ on: view === 'tyojakso' }} onclick={() => (view = 'tyojakso')}>Työjakso</button>
  </div>

  {#if view === 'kalenteri'}
    <Card>
      <div class="monthbar">
        <button class="nav" aria-label="Edellinen kuukausi" onclick={() => moveMonth(-1)}>‹</button>
        <h2>{monthName}</h2>
        <button class="nav" aria-label="Seuraava kuukausi" onclick={() => moveMonth(1)}>›</button>
        {#if selectedDate !== today}<button class="todaybtn" onclick={goToday}>Tänään</button>{/if}
      </div>
      <Calendar {month} shifts={monthRows} selected={selectedDate} range={period} {today} onselect={selectDay} />
      <div class="legend subtle">
        <span><i style:background="var(--c-normal)"></i>Päivä</span>
        <span><i style:background="var(--c-ilta)"></i>Ilta</span>
        <span><i style:background="var(--c-yo)"></i>Yö</span>
        <span><i style:background="var(--c-su)"></i>Su/pyhä</span>
        <span><b class="abs">S</b>Sairaus</span>
        <span><i class="range"></i>Valittu jakso</span>
      </div>
    </Card>

    <Card>
      <div class="dayhead spread">
        <div>
          <h2>{day(selectedDate)}{selectedDate.slice(0, 4) !== today.slice(0, 4) ? selectedDate.slice(0, 4) : ''}</h2>
          {#if selectedInfo.name}
            <span class={['holname', selectedInfo.type]}>{selectedInfo.name} · {selectedInfo.type === 'erla' ? '+50 %' : '+100 %'}</span>
          {/if}
        </div>
        <button class="btn" onclick={() => (editing = null)}>＋ Lisää</button>
      </div>
      {#if dayRows.length}
        <ul class="shifts">
          {#each dayRows as s (s.id)}
            <li>
              <button onclick={() => (editing = s)}>
                <div class="when">
                  <strong class="num">{s.start}–{s.end}</strong>
                  <span class="subtle">{hm(s.total)} h{#if s.overnight} · yön yli{/if}{#if s.code} · {s.code}{/if}</span>
                </div>
                <div class="what">
                  <HoursBar hours={s.hours} total={s.total} />
                  <span class="tags">
                    {#if s.scheduled}<span class="tag plan" title="Työvuorolistalta (Suunnitellut työvuorot): korvautuu, kun tuot Toteutuneet työvuorot -tulosteen">Suunniteltu</span>{/if}
                    {#if s.absence}<span class="tag abs">{absenceLabel(s.absence)}</span>{/if}
                    {#if s.extension}<span class="tag ext" title="Työvuoron pidennys: ylimääräistä palkkaa (TES § 31)">Pidennys +{hm(s.extension)} h</span>{/if}
                    {#if s.hours.ilta}<span class="tag ilta">Ilta {hm(s.hours.ilta)}</span>{/if}
                    {#if s.hours.yo}<span class="tag yo">Yö {hm(s.hours.yo)}</span>{/if}
                    {#if s.hours.la}<span class="tag la">La {hm(s.hours.la)}</span>{/if}
                    {#if s.hours.su}<span class="tag su">Su {hm(s.hours.su)}</span>{/if}
                    {#if s.hours.erla}<span class="tag erla">ErLa {hm(s.hours.erla)}</span>{/if}
                  </span>
                  {#if s.note}<span class="subtle">{s.note}</span>{/if}
                </div>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted none">Ei vuoroja tänä päivänä.</p>
      {/if}
    </Card>
  {/if}

  {#if view === 'tyojakso'}
    <Card>
      <div class="periodbar">
        <button class="nav" aria-label="Edellinen työjakso" onclick={() => moveWork(-1)}>‹</button>
        <div class="ptitle">
          <strong class="num">{date(work.start)} – {date(work.end)}</strong>
          <span class="subtle">Työjakso 3 vk (TES § 29){#if work.ongoing} · kesken{/if}</span>
        </div>
        <button class="nav" aria-label="Seuraava työjakso" onclick={() => moveWork(1)}>›</button>
      </div>
      <div class="spread">
        <p class="big num">{hm(work.hours)} h <span class="subtle limit">/ {work.limit} h</span></p>
        <span class="subtle count">{work.shifts.length} {work.shifts.length === 1 ? 'vuoro' : 'vuoroa'}</span>
      </div>
      <div class="meter" role="img" aria-label="Tunnit suhteessa ylityörajaan">
        <span class={['fill', { over: work.overtime.overtime > 0 }]} style:width="{wpPct}%"></span>
        {#if contractPct !== undefined}<span class="mark" style:left="{contractPct}%" title="Sopimuksen tunnit"></span>{/if}
      </div>
      <div class="facts">
        {#if work.overtime.overtime}
          <div class="fact ot"><span>Ylityö</span><strong class="num">{hm(work.overtime.overtime)} h</strong>
            <span class="subtle">{hm(work.overtime.ot50)} h +50 %{#if work.overtime.ot100} · {hm(work.overtime.ot100)} h +100 %{/if}</span></div>
        {:else}
          <div class="fact"><span>Ylityörajaan</span><strong class="num">{hm(work.toLimit)} h</strong><span class="subtle">{work.ongoing ? 'jäljellä' : 'jäi alle'}</span></div>
        {/if}
        {#if work.overtime.lisatyo !== undefined}
          <div class="fact"><span>Lisätyö</span><strong class="num">{hm(work.overtime.lisatyo)} h</strong><span class="subtle">yli sopimuksen {work.contractHours} h</span></div>
        {/if}
        <div class="fact"><span>Tehty työ</span><strong class="num">{hm(work.worked)} h</strong><span class="subtle">ilman poissaoloja</span></div>
        {#if work.absence}<div class="fact"><span>Poissaolot</span><strong class="num">{hm(work.absence)} h</strong><span class="subtle">luetaan työaikaan</span></div>{/if}
        {#if work.callIn}<div class="fact"><span>Hälytystyö</span><strong class="num">{hm(work.callIn)} h</strong><span class="subtle">§ 31 korvaus</span></div>{/if}
      </div>
      <p class={['payline', { late: work.late }]}>
        {#if work.payDate}
          Jakson ylityö maksetaan <strong>{date(work.payDate)}</strong>{#if work.tesDue}{' · '}TES § 36: viimeistään {date(work.tesDue)}{/if}
          {#if work.late}<br />Maksu on myöhemmin kuin TES edellyttää (ellei paikallisesti ole sovittu toisin).{/if}
        {:else}
          Ylityön maksupäivää ei voitu päätellä.
        {/if}
      </p>
    </Card>

    <h2 class="section-title">Viikot</h2>
    <Card>
      <div class="weeks">
        {#each work.weeks as w (w.week)}
          <div class="week">
            <span class="subtle">Vko {w.week} · {date(w.start).slice(0, -4)}–{date(w.end).slice(0, -4)}</span>
            <strong class="num">{hm(w.hours)} h</strong>
            <span class="subtle">{w.shifts} {w.shifts === 1 ? 'vuoro' : 'vuoroa'}</span>
          </div>
        {/each}
      </div>
      <div class="grid">
        {#each totals as t (t.key)}
          <div class={['cell', { zero: !wsum(t.key) }]}>
            <span class="swatch" style:background={t.color}></span>
            <span class="subtle">{t.label}</span>
            <strong class="num">{hm(wsum(t.key))}</strong>
          </div>
        {/each}
      </div>
    </Card>

    <h2 class="section-title">Vuorot</h2>
    {#if work.shifts.length}
      <Card pad={false}>
        <ul class="shifts list">
          {#each work.shifts as s, i (s.shift.id)}
            {#if i === 0 || work.shifts[i - 1].week !== s.week}<li class="wkhead subtle">Viikko {s.week}</li>{/if}
            <li>
              <button onclick={() => (editing = s.shift)}>
                <div class="when">
                  <strong>{day(s.shift.date)}</strong>
                  <span class="num">{s.shift.start}–{s.shift.end}</span>
                  {#if continuesTo(s.shift.id)}<span class="subtle">jatkuu klo {continuesTo(s.shift.id)} asti</span>{/if}
                </div>
                <div class="what">
                  <div class="spread">
                    <span class="num">{hm(s.total)} h <span class="subtle">· yht. {hm(s.cumulative)} h</span></span>
                    <span class="tags">
                      {#if s.shift.absence}<span class="tag abs">{absenceLabel(s.shift.absence)}</span>{/if}
                      {#if s.shift.callIn}<span class="tag call">Hälytys {hm(s.shift.callIn)}</span>{/if}
                      {#if s.shift.extension}<span class="tag ext" title="Työvuoron pidennys: ylimääräistä palkkaa (TES § 31)">Pidennys +{hm(s.shift.extension)} h</span>{/if}
                      {#if s.overLimit}<span class="tag over">Ylityö {hm(s.overLimit)}</span>{/if}
                    </span>
                  </div>
                  {#if s.shift.absence}
                    <span class="subtle">Poissaolo: ei vuorolisiä, tunnit luetaan työaikaan</span>
                  {:else}
                    <HoursBar hours={s.hours} total={s.total} />
                    <span class="tags">
                      {#if s.hours.ilta}<span class="tag ilta">Ilta {hm(s.hours.ilta)}</span>{/if}
                      {#if s.hours.yo}<span class="tag yo">Yö {hm(s.hours.yo)}</span>{/if}
                      {#if s.hours.la}<span class="tag la">La {hm(s.hours.la)}</span>{/if}
                      {#if s.hours.su}<span class="tag su">Su {hm(s.hours.su)}</span>{/if}
                      {#if s.hours.erla}<span class="tag erla">ErLa {hm(s.hours.erla)}</span>{/if}
                    </span>
                  {/if}
                  {#each s.days.filter((d) => d.name) as d (d.date)}<span class="subtle">📅 {d.name}</span>{/each}
                </div>
              </button>
            </li>
          {/each}
        </ul>
      </Card>
      <p class="subtle small">Ylityö lasketaan koko jakson tunneista; merkintä näyttää vuoron, jonka aikana {work.limit} h raja ylittyi. Poissaolot (sairaus ym.) luetaan työaikaan (§ 29).</p>
    {:else}
      <Card><p class="muted none">Ei vuoroja tällä työjaksolla. Tuo jakson vuorotulosteet, jotta ylityö voidaan laskea.</p></Card>
    {/if}
  {:else}
  <Card>
    <div class="periodbar">
      <button class="nav" aria-label="Edellinen jakso" onclick={() => movePeriod(-1)}>‹</button>
      <div class="ptitle">
        <strong class="num">{date(period.start)} – {date(period.end)}</strong>
        <span class="subtle">Palkanmaksujakso · maksu {date(period.payDate)}</span>
      </div>
      <button class="nav" aria-label="Seuraava jakso" onclick={() => movePeriod(1)}>›</button>
    </div>
    <div class="spread">
      <p class="big num">{hm(total)} h</p>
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
    <div class="files">
      <StoredFiles periodId={period.id} kind="shiftlist" buttonLabel="Liitä tuloste jaksoon (PDF)" />
    </div>
  </Card>
  {/if}

  {#if view === 'kalenteri'}
    <Card>
      <button class="holtoggle" aria-expanded={showHolidays} onclick={() => (showHolidays = !showHolidays)}>
        <span><strong>Pyhät ja erityislauantait {year}</strong><span class="subtle"> · {holidayList.length} päivää</span></span>
        <span aria-hidden="true">{showHolidays ? '▴' : '▾'}</span>
      </button>
      {#if showHolidays}
        <div class="years" role="tablist" aria-label="Vuosi">
          {#each TES_YEARS as y (y)}
            <button role="tab" aria-selected={y === year} class={{ on: y === year }} onclick={() => (pickedYear = y)}>{y}</button>
          {/each}
        </div>
        <ul class="hols">
          {#each holidayList as h (h.date)}
            <li class={{ past: h.date < today }}>
              <button onclick={() => selectDay(h.date)}>
                <span class="num">{day(h.date)}{h.date.slice(0, 4) !== today.slice(0, 4) ? h.date.slice(0, 4) : ''}</span>
                <span>{h.name}{h.erlaOnSunday ? ' (sunnuntaina)' : ''}</span>
                <span class={['pct', h.type]} title={h.erlaOnSunday ? 'Erityislauantai sattuu sunnuntaiksi: 100 % + 50 % (TES § 30 pöytäkirjamerkintä)' : undefined}>{h.erlaOnSunday ? '+150 %' : h.type === 'erla' ? '+50 %' : '+100 %'}</span>
              </button>
            </li>
          {/each}
        </ul>
        <p class="subtle holnote">{year === 2025 ? 'TES alkoi 1.4.2025. ' : year === 2028 ? 'TES päättyy 31.3.2028. ' : ''}TES § 30: sunnuntai- ja pyhäpäivinä +100 % (myös juhannus- ja jouluaatto, itsenäisyyspäivä), erityislauantaina +50 % (pääsiäislauantai, itsenäisyyspäivän aatto, vapunaatto, uudenvuodenaatto). Jos erityislauantai sattuu sunnuntaiksi, yhteensä +150 %. Laskettu sovelluksessa, ei haeta verkosta.</p>
      {/if}
    </Card>
  {/if}

  {#if view === 'lista'}
    <h2 class="section-title">Jakson vuorot</h2>
    {#if rows.length}
      <Card pad={false}>
        <ul class="shifts list">
          {#each rows as s (s.id)}
            <li>
              <button onclick={() => (editing = s)}>
                <div class="when">
                  <strong>{day(s.date)}</strong>
                  <span class="num">{s.start}–{s.end}</span>
                  {#if continuesTo(s.id)}<span class="subtle">jatkuu klo {continuesTo(s.id)} asti</span>{/if}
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
                </div>
              </button>
            </li>
          {/each}
        </ul>
      </Card>
    {:else}
      <Card><p class="muted none">Ei vuoroja tällä jaksolla.</p></Card>
    {/if}
  {/if}
</div>

{#if editing !== undefined}
  <ShiftSheet shift={editing ?? undefined} {defaults} onsave={save} ondelete={editing ? remove : undefined} onclose={() => (editing = undefined)} />
{/if}

{#if importFiles.length}
  <ImportSheet files={importFiles} ondone={imported} onclose={() => (importFiles = [])} />
{/if}

<style>
  .toolbar { display: grid; grid-template-columns: 1.3fr 1fr; gap: 8px; }
  .formats { margin: -4px 2px 0; font-size: 0.8rem; line-height: 1.45; }
  .toolbar svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .seg {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    padding: 3px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .seg button { min-height: 36px; border: 0; border-radius: 9px; background: none; font-weight: 650; font-size: 0.9rem; color: var(--ink-2); cursor: pointer; }
  .seg button.on { background: var(--surface); color: var(--ink); box-shadow: var(--shadow); }

  .monthbar { display: grid; grid-template-columns: 40px 1fr 40px auto; align-items: center; gap: 4px; margin-bottom: 8px; }
  .monthbar h2 { text-align: center; }
  .nav { width: 40px; height: 40px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); font-size: 1.3rem; line-height: 1; cursor: pointer; }
  .todaybtn { border: 0; background: var(--brand-soft); color: var(--brand); font-weight: 700; font-size: 0.8rem; border-radius: 999px; padding: 6px 10px; cursor: pointer; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 12px; justify-content: center; margin-top: 10px; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .legend i.range { background: var(--brand-soft); border: 1px solid var(--brand); }
  .legend b.abs { font-size: 0.62rem; line-height: 1; padding: 1px 3px; border-radius: 3px; background: var(--err-soft); color: var(--err); box-shadow: inset 0 0 0 1px var(--err); }

  .dayhead { margin-bottom: 8px; }
  .holtoggle { display: flex; justify-content: space-between; align-items: center; width: 100%; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; font: inherit; }
  .years { display: flex; gap: 6px; margin-top: 10px; }
  .years button { flex: 1; min-height: 34px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); font-weight: 650; cursor: pointer; }
  .years button.on { background: var(--brand); color: #fff; border-color: var(--brand); }
  .hols { list-style: none; margin: 10px 0 0; padding: 0; }
  .hols li + li { border-top: 1px solid var(--line); }
  .hols button { display: grid; grid-template-columns: 104px 1fr auto; gap: 10px; align-items: center; width: 100%; padding: 8px 0; border: 0; background: none; text-align: left; cursor: pointer; font-size: 0.9rem; }
  .hols li.past { opacity: 0.55; }
  .pct { font-size: 0.75rem; font-weight: 700; color: var(--c-su); }
  .pct.erla { color: var(--c-erla); }
  .holnote { margin-top: 8px; }
  .holname { font-size: 0.82rem; font-weight: 650; color: var(--c-su); }
  .holname.erla { color: var(--c-erla); }
  .none { padding: 4px 0; }

  .periodbar { display: grid; grid-template-columns: 40px 1fr 40px; align-items: center; gap: 6px; margin-bottom: 8px; }
  .ptitle { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .big { font-size: 1.8rem; font-weight: 750; }
  .count { white-space: nowrap; align-self: flex-start; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 12px; }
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
  .files { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }

  .shifts { list-style: none; margin: 0; padding: 0; }
  .shifts li + li { border-top: 1px solid var(--line); }
  .shifts button {
    display: grid;
    grid-template-columns: 100px 1fr;
    gap: 12px;
    width: 100%;
    padding: 10px 0;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .shifts.list button { padding: 12px 16px; grid-template-columns: 92px 1fr; }
  .when { display: flex; flex-direction: column; font-size: 0.9rem; }
  .what { display: flex; flex-direction: column; gap: 6px; justify-content: center; }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .tag { font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 6px; color: #fff; }
  .tag.plan { background: transparent; color: var(--ink-2); box-shadow: inset 0 0 0 1px var(--ink-3); border-style: dashed; }
  .tag.ilta { background: var(--c-ilta); }
  .tag.yo { background: var(--c-yo); }
  .tag.la { background: var(--c-la); }
  .tag.su { background: var(--c-su); }
  .tag.erla { background: var(--c-erla); }
  .tag.abs { background: var(--ink-2); }
  .tag.call { background: var(--brand); }
  .tag.ext { background: var(--ok); }
  .tag.over { background: var(--warn, #b45309); }
  .limit { font-size: 1rem; font-weight: 600; }
  .meter { position: relative; height: 10px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--line); margin-top: 8px; }
  .meter .fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: var(--brand); }
  .meter .fill.over { background: var(--warn, #b45309); }
  .meter .mark { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--ink); }
  .facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 12px; }
  .fact { display: flex; flex-direction: column; padding: 8px 10px; border-radius: var(--radius-sm); background: var(--surface-2); font-size: 0.85rem; }
  .fact strong { font-size: 1.15rem; }
  .fact.ot { background: color-mix(in srgb, var(--warn, #b45309) 14%, var(--surface)); }
  .payline { margin: 12px 0 0; font-size: 0.88rem; }
  .payline.late { color: var(--warn, #b45309); }
  .weeks { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .week { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 8px; border-radius: var(--radius-sm); background: var(--surface-2); }
  .week strong { font-size: 1.1rem; }
  .wkhead { padding: 8px 16px 4px; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; background: var(--surface-2); }
  .small { font-size: 0.82rem; }
</style>
