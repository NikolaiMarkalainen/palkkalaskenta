<script lang="ts">
  // Vuorot kalenteriin: .ics (Google, Apple, Outlook) tai Google Calendarin CSV. Tiedosto ladataan laitteelle;
  // Google Calendarissa: Asetukset → Tuo ja vie → Tuo → valitse kalenteri (esim. perhekalenteri).
  import { exportable, toGoogleCsv, toIcs, type CalendarShift } from '../core/calendarExport'
  import { joinMidnight } from '../core/midnight'
  import { todayIso } from '../core/periods'
  import { date } from '../lib/format'
  import { downloadBlob } from '../storage'

  let { shifts }: { shifts: CalendarShift[] } = $props()

  const KEY = 'palkkatarkistin.calendarTitle'
  let open = $state(false)
  let range = $state<'tulevat' | 'kaikki'>('tulevat')
  let title = $state((typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) || 'Työvuoro')
  let absences = $state(false)

  const joined = $derived(joinMidnight(shifts))
  const chosen = $derived(range === 'tulevat' ? joined.filter((s) => s.date >= todayIso()) : joined)
  const list = $derived(exportable(chosen, { includeAbsences: absences }))
  const span = $derived(list.length ? `${date(list[0].date)} – ${date(list.at(-1)!.date)}` : '')

  function save(kind: 'ics' | 'csv' | 'cancel') {
    localStorage.setItem(KEY, title)
    const opts = { title, includeAbsences: absences, cancel: kind === 'cancel' }
    const name = kind === 'cancel' ? `poista-vuorot-${range}-${todayIso()}.ics` : `vuorot-${range}-${todayIso()}.${kind}`
    if (kind !== 'csv') downloadBlob(new Blob([toIcs(chosen, opts)], { type: 'text/calendar;charset=utf-8' }), name)
    else downloadBlob(new Blob(['\ufeff' + toGoogleCsv(chosen, opts)], { type: 'text/csv;charset=utf-8' }), name)
  }
</script>

<div class="cal">
  <button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5 12 18l2.5-2.5" /></svg>
    <span><strong>Vie vuorot kalenteriin</strong><span class="subtle">Google-kalenteri (myös perhekalenteri), Apple tai Outlook</span></span>
    <span aria-hidden="true" class={['chev', { up: open }]}>›</span>
  </button>
  {#if open}
    <div class="body">
      <div class="seg" role="tablist" aria-label="Vietävät vuorot">
        <button role="tab" aria-selected={range === 'tulevat'} class={{ on: range === 'tulevat' }} onclick={() => (range = 'tulevat')}>Tulevat vuorot</button>
        <button role="tab" aria-selected={range === 'kaikki'} class={{ on: range === 'kaikki' }} onclick={() => (range = 'kaikki')}>Kaikki vuorot</button>
      </div>
      <label class="field">
        <span class="subtle">Tapahtuman nimi kalenterissa</span>
        <input type="text" bind:value={title} maxlength="60" placeholder="Työvuoro" />
      </label>
      <label class="check"><input type="checkbox" bind:checked={absences} /> Myös poissaolot (esim. sairaus)</label>
      <p class="count">
        {#if list.length}<strong>{list.length} vuoroa</strong> · {span}{:else}Ei vietäviä vuoroja{range === 'tulevat' ? ' tästä päivästä eteenpäin' : ''}.{/if}
      </p>
      <div class="actions">
        <button class="btn primary" disabled={!list.length} onclick={() => save('ics')}>Lataa .ics</button>
        <button class="btn" disabled={!list.length} onclick={() => save('csv')}>Lataa CSV (Google)</button>
      </div>
      <ol class="steps subtle">
        <li>Suositus: tee Google-kalenteriin oma kalenteri <strong>Työvuorot</strong> (Muut kalenterit → ＋ → Luo uusi kalenteri) ja jaa se perheelle. Silloin vuorot saa myös poistettua kerralla.</li>
        <li>Avaa Google-kalenteri tietokoneella: <strong>Asetukset → Tuo ja vie → Tuo</strong>, valitse ladattu tiedosto ja kohdekalenteri (Työvuorot tai perhekalenteri).</li>
        <li>Kun vuorot muuttuvat, vie .ics uudelleen samaan kalenteriin: samat vuorot eivät tuplaannu. Tarkista muuttuneen vuoron aika kalenterista (Google ei aina päivitä jo tuotua tapahtumaa). CSV-tuonti lisää aina uudet tapahtumat.</li>
      </ol>
      <details class="remove">
        <summary>Vuorojen poistaminen kalenterista</summary>
        <ul class="subtle">
          <li><strong>Google:</strong> tiedoston tuonti ei poista tapahtumia. Poista oma Työvuorot-kalenteri (Asetukset → kalenteri → Poista) ja tuo tarvittaessa uudelleen, tai poista yksittäinen vuoro kalenterista käsin. Perhekalenteriin tuodut vuorot on poistettava yksitellen.</li>
          <li><strong>Apple-kalenteri ja Outlook:</strong> avaa poistotiedosto, niin valitut vuorot ({list.length} kpl) perutaan.</li>
        </ul>
        <button class="btn" disabled={!list.length} onclick={() => save('cancel')}>Lataa poistotiedosto (.ics)</button>
      </details>
      <p class="subtle small">Tiedosto tehdään laitteellasi; mitään ei lähetetä minnekään. Puhelimessa .ics-tiedoston voi avata suoraan kalenterisovelluksessa.</p>
    </div>
  {/if}
</div>

<style>
  .cal { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow); }
  .toggle {
    display: grid; grid-template-columns: 24px 1fr auto; gap: 12px; align-items: center; width: 100%; text-align: left;
    padding: 14px 16px; border: 0; background: transparent; color: var(--ink); font: inherit; cursor: pointer; border-radius: var(--radius);
  }
  .toggle svg { width: 22px; height: 22px; fill: none; stroke: var(--brand-2); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .toggle > span:nth-child(2) { display: flex; flex-direction: column; gap: 2px; }
  .toggle .subtle { font-size: 0.8rem; }
  .chev { transition: transform 0.15s; }
  .chev.up { transform: rotate(90deg); }
  .body { display: flex; flex-direction: column; gap: 10px; padding: 0 16px 16px; }
  .seg { display: inline-flex; align-self: flex-start; padding: 3px; gap: 2px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 999px; }
  .seg button { border: 0; background: transparent; padding: 6px 12px; border-radius: 999px; font: inherit; font-size: 0.86rem; color: var(--ink-2); cursor: pointer; }
  .seg button.on { background: var(--surface); color: var(--ink); font-weight: 600; box-shadow: var(--shadow); }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field .subtle { font-size: 0.8rem; }
  .field input { font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); }
  .check { display: flex; align-items: center; gap: 8px; font-size: 0.88rem; }
  .count { margin: 0; font-size: 0.88rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .steps { margin: 0; padding-left: 1.2rem; font-size: 0.82rem; line-height: 1.5; }
  .small { margin: 0; font-size: 0.76rem; }
  .remove { font-size: 0.84rem; border-top: 1px solid var(--line); padding-top: 8px; }
  .remove summary { cursor: pointer; font-weight: 600; }
  .remove ul { margin: 6px 0 8px; padding-left: 1.1rem; line-height: 1.5; }
</style>
