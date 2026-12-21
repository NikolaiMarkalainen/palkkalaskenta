<script lang="ts">
  import Card from '../components/Card.svelte'
  import PeriodPicker from '../components/PeriodPicker.svelte'
  import StatusBadge from '../components/StatusBadge.svelte'
  import ExampleBanner from '../components/ExampleBanner.svelte'
  import { checks, payslip, periods } from '../lib/mock'
  import { date, money, signed } from '../lib/format'

  // ESIMERKKI: vertailu tulee laskentaytimestä. Nyt näkymä käyttää keksittyä dataa.
  let selected = $state(payslip.periodId)
  const period = $derived(periods.find((p) => p.id === selected) ?? periods[0])
  const hasData = $derived(period.id === payslip.periodId)
  const order = { err: 0, warn: 1, pending: 2, ok: 3 }
  const sorted = [...checks].sort((a, b) => order[a.status] - order[b.status])
  const counts = {
    err: checks.filter((c) => c.status === 'err').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    ok: checks.filter((c) => c.status === 'ok').length,
  }

  let open = $state<string | null>(sorted[0]?.id ?? null)
</script>

<div class="stack">
  <ExampleBanner />
  <PeriodPicker items={periods} {selected} onselect={(id) => (selected = id)} />

  {#if hasData}
    <Card>
      <div class="summary">
        <div>
          <span class="subtle">Odotettu</span>
          <strong class="num">{money(period.expected)}</strong>
        </div>
        <div>
          <span class="subtle">Maksettu</span>
          <strong class="num">{money(period.paid ?? 0)}</strong>
        </div>
        <div>
          <span class="subtle">Ero</span>
          <strong class={['num', { neg: (period.diff ?? 0) < 0 }]}>{signed(period.diff ?? 0)}</strong>
        </div>
      </div>
      <div class="counts">
        {#if counts.err}<StatusBadge status="err" label="{counts.err} poikkeama" />{/if}
        {#if counts.warn}<StatusBadge status="warn" label="{counts.warn} tarkistettavaa" />{/if}
        <StatusBadge status="ok" label="{counts.ok} kunnossa" />
      </div>
    </Card>

    <h2 class="section-title">Erät</h2>
    <Card pad={false}>
      <ul class="checks">
        {#each sorted as c (c.id)}
                    <li class={c.status}>
            <button
              class="head"
              aria-expanded={open === c.id}
              onclick={() => (open = open === c.id ? null : c.id)}
              disabled={!c.explanation}
            >
              <span class="icon {c.status}" aria-hidden="true"></span>
              <span class="label">
                <strong>{c.label}</strong>
                <span class="subtle">{c.detail} · <span class="ref">TES {c.ref}</span></span>
              </span>
              <span class="amount num">
                {#if c.status === 'ok'}
                  {money(c.paid)}
                {:else}
                  <span class={{ neg: c.paid - c.expected < 0 }}>{signed(c.paid - c.expected)}</span>
                {/if}
              </span>
            </button>
            {#if open === c.id && c.explanation}
              <div class="body">
                <div class="vs">
                  <span>Odotettu <strong class="num">{money(c.expected)}</strong></span>
                  <span>Maksettu <strong class="num">{money(c.paid)}</strong></span>
                </div>
                <p>{c.explanation}</p>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    </Card>

    <p class="subtle note">
      Tarkistus on laskennallinen apuväline, ei oikeudellinen neuvo. Epäselvissä tapauksissa ota yhteys
      luottamusmieheen.
    </p>
  {:else}
    <Card>
      <div class="empty">
        <StatusBadge status="pending" />
        <h2>Tarkistus odottaa laskelmaa</h2>
        <p class="muted">
          Vuorojen perusteella odotettu brutto on <strong class="num">{money(period.expected)}</strong>
          (maksu {date(period.payDate)}). Kun tuot laskelman, vertaan sitä erä kerrallaan.
        </p>
      </div>
    </Card>
  {/if}
</div>

<style>
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .summary div { display: flex; flex-direction: column; }
  .summary strong { font-size: 1.05rem; }
  .neg { color: var(--err); }
  .counts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }

  .checks { list-style: none; margin: 0; padding: 0; }
  .checks li + li { border-top: 1px solid var(--line); }
  .head {
    display: grid;
    grid-template-columns: 22px 1fr auto;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 13px 16px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .head:disabled { cursor: default; opacity: 1; }
  .label { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .ref { font-weight: 650; color: var(--brand-2); }
  .amount { font-weight: 700; white-space: nowrap; }
  .icon { width: 12px; height: 12px; border-radius: 50%; margin-left: 4px; }
  .icon.ok { background: var(--ok); }
  .icon.warn { background: var(--warn); }
  .icon.err { background: var(--err); }
  li.err { background: color-mix(in srgb, var(--err-soft) 55%, transparent); }
  li.warn { background: color-mix(in srgb, var(--warn-soft) 55%, transparent); }
  .body { padding: 0 16px 14px 48px; display: flex; flex-direction: column; gap: 8px; font-size: 0.92rem; }
  .vs { display: flex; gap: 16px; flex-wrap: wrap; color: var(--ink-2); }
  .note { text-align: center; padding: 4px 12px; }
  .empty { text-align: center; padding: 18px 6px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
</style>
