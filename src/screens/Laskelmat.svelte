<script lang="ts">
  import Card from '../components/Card.svelte'
  import PeriodPicker from '../components/PeriodPicker.svelte'
  import { payslip } from '../lib/mock'
  import { date, decimal, money } from '../lib/format'
  import { selectedPeriod } from '../lib/state.svelte'

  const period = $derived(selectedPeriod())
  const hasSlip = $derived(period.id === payslip.periodId)
</script>

<div class="stack">
  <PeriodPicker />

  {#if hasSlip}
    <Card>
      <div class="spread">
        <div>
          <span class="subtle">{payslip.employer} · maksupäivä {date(payslip.payDate)}</span>
          <p class="big num">{money(payslip.net)}</p>
          <span class="subtle">maksetaan tilille</span>
        </div>
        <div class="gross">
          <span class="subtle">Brutto</span>
          <strong class="num">{money(payslip.gross)}</strong>
        </div>
      </div>
    </Card>

    <h2 class="section-title">Palkkaerät</h2>
    <Card pad={false}>
      <table>
        <thead>
          <tr><th>Erä</th><th class="r">Määrä</th><th class="r">À-hinta</th><th class="r">Yhteensä</th></tr>
        </thead>
        <tbody>
          {#each payslip.rows as r (r.code)}
            <tr>
              <td><span class="code">{r.code}</span>{r.label}</td>
              <td class="r num">{r.qty !== undefined ? decimal(r.qty) : ''}</td>
              <td class="r num">{r.rate !== undefined ? decimal(r.rate) : ''}</td>
              <td class="r num">{decimal(r.total)}</td>
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr><td colspan="3">Bruttopalkka</td><td class="r num">{decimal(payslip.gross)}</td></tr>
        </tfoot>
      </table>
    </Card>

    <h2 class="section-title">Vähennykset</h2>
    <Card pad={false}>
      <table>
        <tbody>
          {#each payslip.deductions as r (r.code)}
            <tr>
              <td><span class="code">{r.code}</span>{r.label}</td>
              <td class="r num">{r.rate !== undefined ? `${decimal(r.rate)} %` : ''}</td>
              <td class="r num">{decimal(r.total)}</td>
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr><td colspan="2">Maksetaan</td><td class="r num">{decimal(payslip.net)}</td></tr>
        </tfoot>
      </table>
    </Card>
  {:else}
    <Card>
      <div class="empty">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5M12 11v6M9 14h6" /></svg>
        <h2>Ei laskelmaa jaksolle</h2>
        <p class="muted">
          Maksupäivä {date(period.payDate)}. Tuo palkkalaskelma PDF-tiedostona tai syötä erät käsin, niin vertaan
          sitä vuoroista laskettuun palkkaan.
        </p>
      </div>
    </Card>
  {/if}

  <div class="actions">
    <button class="btn primary">Tuo laskelma (PDF)</button>
    <button class="btn">Syötä käsin</button>
  </div>
</div>

<style>
  .big { font-size: 1.9rem; font-weight: 750; margin-top: 4px; }
  .gross { display: flex; flex-direction: column; align-items: flex-end; }
  table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  th, td { padding: 10px 12px; text-align: left; }
  th { font-size: 0.75rem; color: var(--ink-3); font-weight: 650; background: var(--surface-2); }
  tbody tr + tr td { border-top: 1px solid var(--line); }
  tfoot td { border-top: 2px solid var(--line); font-weight: 750; }
  .r { text-align: right; white-space: nowrap; }
  .code {
    display: block;
    font-size: 0.72rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .empty { text-align: center; padding: 18px 6px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .empty svg { width: 44px; height: 44px; fill: none; stroke: var(--ink-3); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
</style>
