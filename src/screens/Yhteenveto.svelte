<script lang="ts">
  import Card from '../components/Card.svelte'
  import StatusBadge from '../components/StatusBadge.svelte'
  import { checks, periods } from '../lib/mock'
  import { date, money, signed } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import ExampleBanner from '../components/ExampleBanner.svelte'
  import { countsQuery } from '../storage'

  const counts = countsQuery()

  const latest = periods.find((p) => p.status !== 'pending')!
  const upcoming = periods.find((p) => p.status === 'pending')
  const issues = checks.filter((c) => c.status === 'err' || c.status === 'warn')

  function open(_id: string) {
    go('tarkistus')
  }
</script>

<div class="stack">
  <Card>
    <div class="spread">
      <div>
        <span class="subtle">Tallennettu tälle laitteelle</span>
        <p class="mine num">{$counts?.shifts ?? 0} vuoroa · {$counts?.files ?? 0} tiedostoa</p>
      </div>
      <button class="btn" onclick={() => go('vuorot')}>Vuorot →</button>
    </div>
  </Card>

  <ExampleBanner />

  <Card tone={latest.status === 'ok' ? 'ok' : latest.status === 'err' ? 'err' : 'warn'}>
    <div class="spread">
      <span class="subtle">Viimeisin tarkistus · maksu {date(latest.payDate)}</span>
      <StatusBadge status={latest.status} />
    </div>
    <p class={['hero num', { neg: (latest.diff ?? 0) < 0 }]}>{signed(latest.diff ?? 0)}</p>
    <p class="muted">
      {#if (latest.diff ?? 0) < 0}
        Laskelmasta näyttää puuttuvan rahaa. Löytyi {issues.length} kohtaa tarkistettavaksi.
      {:else}
        Laskelma vastaa TES:n mukaista palkkaa.
      {/if}
    </p>
    <div class="compare">
      <div>
        <span class="subtle">Odotettu</span>
        <strong class="num">{money(latest.expected)}</strong>
      </div>
      <div>
        <span class="subtle">Maksettu</span>
        <strong class="num">{money(latest.paid ?? 0)}</strong>
      </div>
    </div>
    <button class="btn primary block" onclick={() => open(latest.id)}>Näytä erittely</button>
  </Card>

  {#if upcoming}
    <Card tone="brand">
      <div class="spread">
        <span class="small">Seuraava maksu · {date(upcoming.payDate)}</span>
        <span class="small">ennuste</span>
      </div>
      <p class="forecast num">{money(upcoming.expected)} <span class="small">brutto</span></p>
      <p class="small">Laskettu syötetyistä vuoroista. Tarkistetaan, kun laskelma tulee.</p>
    </Card>
  {/if}

  <h2 class="section-title">Palkanmaksut</h2>
  <Card pad={false}>
    <ul class="list">
      {#each periods as p (p.id)}
        <li>
          <button onclick={() => open(p.id)}>
            <div>
              <strong>{date(p.start)} – {date(p.end)}</strong>
              <span class="subtle">Maksu {date(p.payDate)}</span>
            </div>
            <div class="right">
              <StatusBadge status={p.status} label={p.status === 'pending' ? 'Ennuste' : undefined} />
              <span class="subtle num">
                {#if p.diff !== undefined}{signed(p.diff)}{:else}{money(p.expected)}{/if}
              </span>
            </div>
          </button>
        </li>
      {/each}
    </ul>
  </Card>

  <p class="privacy subtle">
    🔒 Kaikki tiedot tallentuvat vain tälle laitteelle. Mitään ei lähetetä palvelimelle.
  </p>
</div>

<style>
  .mine { font-weight: 700; font-size: 1.05rem; margin-top: 2px; }
  .hero { font-size: 2.3rem; font-weight: 750; margin: 10px 0 4px; letter-spacing: -0.02em; color: var(--ok); }
  .hero.neg { color: var(--err); }
  .compare {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin: 14px 0;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .compare div { display: flex; flex-direction: column; }
  .forecast { font-size: 1.7rem; font-weight: 750; margin: 6px 0 2px; }
  .small { font-size: 0.82rem; opacity: 0.85; }

  .list { list-style: none; margin: 0; padding: 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .list button {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .list button > div { display: flex; flex-direction: column; gap: 2px; }
  .list .right { align-items: flex-end; }
  .privacy { text-align: center; padding: 8px 12px; }
</style>
