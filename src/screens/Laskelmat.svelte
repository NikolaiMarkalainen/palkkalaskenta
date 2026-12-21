<script lang="ts">
  import Card from '../components/Card.svelte'
  import PeriodPicker from '../components/PeriodPicker.svelte'
  import StoredFiles from '../components/StoredFiles.svelte'
  import { date } from '../lib/format'
  import { periods, selectedPeriod, ui } from '../lib/state.svelte'

  const period = $derived(selectedPeriod())
</script>

<div class="stack">
  <PeriodPicker items={periods()} selected={period.id} onselect={(id) => (ui.periodId = id)} />

  <Card>
    <div class="stack">
      <div>
        <span class="subtle">Työaika {date(period.start)} – {date(period.end)}</span>
        <h2>Maksupäivä {date(period.payDate)}</h2>
      </div>
      <p class="muted">
        Tallenna jakson palkkalaskelma (PDF). Tiedosto säilyy tällä laitteella, ja voit avata sen myöhemmin.
      </p>
      <div class="files">
        <StoredFiles periodId={period.id} kind="payslip" buttonLabel="Tallenna laskelma (PDF)" primary />
      </div>
    </div>
  </Card>

  <Card>
    <div class="next">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5" /></svg>
      <div>
        <strong>Tulossa: laskelman automaattinen luku</strong>
        <p class="muted">
          Sovellus lukee palkkaerät (tunnit, lisät, ylityö, vähennykset) tallennetusta PDF:stä ja vertaa niitä
          vuoroista laskettuun palkkaan.
        </p>
      </div>
    </div>
  </Card>
</div>

<style>
  .files { display: flex; flex-direction: column; gap: 8px; }
  .next { display: grid; grid-template-columns: 32px 1fr; gap: 12px; align-items: start; }
  .next svg { width: 30px; height: 30px; fill: none; stroke: var(--ink-3); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .next p { font-size: 0.9rem; margin-top: 2px; }
</style>
