<script lang="ts">
  import Card from '../components/Card.svelte'
  import StatusBadge from '../components/StatusBadge.svelte'
  import CalendarExport from '../components/CalendarExport.svelte'
  import { checkPay } from '../core/check'
  import { todayIso } from '../core/periods'
  import { upcomingPayDates } from '../core/schedule'
  import { predictPayslip } from '../core/forecast'
  import { taxStatus } from '../core/tax'
  import { date, hm, money, signed } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { countsQuery, payslipsQuery, shiftsBetween } from '../storage'

  const counts = countsQuery()
  const slips = payslipsQuery()
  const allShifts = shiftsBetween('0000-01-01', '9999-12-31')

  const results = $derived(($slips ?? []).map((s) => ({ slip: s, r: checkPay(s.payDate, app.profile, $allShifts ?? [], s.parsed) })))
  const latest = $derived(results[0])
  const cLatest = $derived(latest?.r.comparison)
  const issues = $derived(latest?.r.comparison?.checks.filter((c) => c.status !== 'ok') ?? [])

  // Seuraava maksu, jolle ei vielä ole laskelmaa
  const nextPay = $derived({ payDate: upcomingPayDates(todayIso(), app.profile.payRhythm, ($slips ?? []).map((s) => s.payDate), 1)[0] })
  const forecast = $derived(checkPay(nextPay.payDate, app.profile, $allShifts ?? [], undefined, $slips?.find((s) => s.parsed.kta)?.parsed.kta))
  // Verokortin tilanne laskelmien mukaan ja seuraavan maksun jälkeen
  const tax = $derived(taxStatus(app.profile.taxCard, ($slips ?? []).map((s) => s.parsed)))
  const taxNext = $derived(
    app.profile.taxCard && nextPay.payDate <= app.profile.taxCard.validTo
      ? taxStatus(app.profile.taxCard, ($slips ?? []).map((s) => s.parsed), forecast.expected.gross)
      : undefined,
  )
  const pct = (a: number, b: number) => Math.min(100, Math.max(0, (a / b) * 100))
  const predicted = $derived.by(() => {
    try {
      return predictPayslip(nextPay.payDate, app.profile, $allShifts ?? [], ($slips ?? []).map((s) => s.parsed))
    } catch {
      return undefined
    }
  })

  function open(id: string) {
    ui.payslipId = id
    go('tarkistus')
  }
  const tone = (s: 'ok' | 'warn' | 'err') => s
</script>

<div class="stack">
  <section class="local" aria-label="Tietojen tallennus">
    <p>
      🔒 <strong>Tiedot tallentuvat vain tämän selaimen muistiin tällä laitteella.</strong> Mitään ei lähetetä palvelimelle,
      eikä tiedot siirry automaattisesti toiselle laitteelle.
    </p>
    <details>
      <summary>Yhteinen tai vieras kone, laitteen vaihto ja puhelin</summary>
      <p><strong>Yhteinen tai vieras tietokone</strong> (esim. työpaikan tai kirjaston kone): kun lopetat,</p>
      <ol>
        <li>vie varmuuskopio (<a href="#/asetukset">Asetukset</a> → Vie varmuuskopio) ja siirrä tiedosto omalle laitteellesi tai muistitikulle,</li>
        <li>poista tiedot (Asetukset → Poista kaikki tiedot),</li>
        <li>poista varmuuskopio myös koneen Lataukset-kansiosta: se sisältää palkka- ja vuorotietosi.</li>
      </ol>
      <p>Omalla laitteellasi: Asetukset → <strong>Tuo varmuuskopio</strong>, niin jatkat siitä, mihin jäit. Samalla tavalla tiedot siirtyvät koneelta puhelimeen tai uudelle laitteelle.</p>
      <p>Yksityinen selausikkuna (incognito) poistaa kaikki tiedot, kun ikkuna suljetaan: vie varmuuskopio ennen sulkemista.</p>
      <p>
        <strong>Puhelimessa</strong> tiedot ovat selaimen tai Koti-valikkoon asennetun sovelluksen muistissa. Selaimen tietojen
        tyhjentäminen tai sovelluksen poistaminen poistaa ne. iPhonessa Koti-valikkoon lisätyllä sovelluksella on omat tietonsa
        erillään Safarista, ja Safari voi poistaa sivuston tiedot, jos sivua ei käytetä noin viikkoon: asenna sovellus Koti-valikkoon ja
        ota välillä varmuuskopio. Puhelimessa varmuuskopio tallentuu Lataukset- tai Tiedostot-kansioon.
      </p>
    </details>
  </section>
  <section class="about" aria-label="Tietoa sovelluksesta">
    <p>
      Palkkatarkistin on tehty ensisijaisesti <strong>Palmian järjestyksenvalvojille</strong>: tiedostojen tuonti tukee
      Palmian käyttämiä järjestelmiä (TyövuoroVelhon vuorotulosteet ja Maventan palkkalaskelmat), ja palkka lasketaan
      vartiointialan TES:n mukaan.
    </p>
    <p class="subtle">
      Jos haluat oman työnantajasi palkkalaskelma- tai vuorojärjestelmän tuen, ota yhteyttä sivuston ylläpitäjään:
      <a href="https://github.com/NikolaiMarkalainen/palkkalaskenta/issues" target="_blank" rel="noopener noreferrer">GitHub-sivun Issues-osio</a>.
      Sovellus ei ole Palmian virallinen palvelu.
    </p>
  </section>

  <Card>
    <div class="spread">
      <div>
        <span class="subtle">Tallennettu tälle laitteelle</span>
        <p class="mine num">{$counts?.shifts ?? 0} {$counts?.shifts === 1 ? 'vuoro' : 'vuoroa'} · {$counts?.payslips ?? 0} {$counts?.payslips === 1 ? 'laskelma' : 'laskelmaa'}</p>
      </div>
      <button class="btn" onclick={() => go('vuorot')}>Vuorot →</button>
    </div>
  </Card>

  {#if ($slips?.length ?? 0) > 0}
    <button class="statlink" onclick={() => go('tilastot')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M10 20V5M15 20v-7M20 20V8" /></svg>
      <span><strong>Tilastot</strong><span class="subtle">Palkka maksuittain tai kuukausittain, ylityö, poikkeamat</span></span>
      <span aria-hidden="true">›</span>
    </button>
  {/if}

  {#if $allShifts?.length}
    <CalendarExport shifts={$allShifts} />
  {/if}

  {#if latest?.r.comparison && cLatest}
    <Card tone={tone(cLatest.counts.err ? 'err' : cLatest.counts.warn ? 'warn' : 'ok')}>
      <div class="spread">
        <span class="subtle">Viimeisin laskelma · maksu {date(latest.slip.payDate)}</span>
        <StatusBadge status={cLatest.counts.err ? 'err' : cLatest.counts.warn ? 'warn' : 'ok'} />
      </div>
      <p class={['hero num', { neg: cLatest.diff < -0.1 }]}>{signed(cLatest.diff)}</p>
      <p class="muted">
        {#if !latest.r.expected.hours && cLatest.paidGross > 0}
          Tämän laskelman työajalta ({date(latest.r.schedule.base.start)} – {date(latest.r.schedule.base.end)}) ei ole tallennettu vuoroja, joten vertailu ei ole vielä mahdollinen. Tuo sen jakson vuorotuloste.
        {:else if cLatest.counts.err}
          Laskelmasta näyttää puuttuvan rahaa tai tunteja. {issues.length} kohtaa tarkistettavaksi.
        {:else if cLatest.counts.warn}
          Palkkaerät täsmäävät tai erot ovat pieniä. {issues.length} kohtaa kannattaa tarkistaa.
        {:else}
          Laskelma vastaa TES:n mukaista palkkaa.
        {/if}
      </p>
      <div class="compare">
        <div><span class="subtle">Odotettu</span><strong class="num">{money(cLatest.expectedGross)}</strong></div>
        <div><span class="subtle">Maksettu</span><strong class="num">{money(cLatest.paidGross)}</strong></div>
      </div>
      <button class="btn primary block" onclick={() => open(latest.slip.id)}>Näytä erittely</button>
    </Card>
  {:else}
    <Card>
      <h2>Aloita</h2>
      <ol class="steps">
        <li>Tarkista palkkaperusteet <button class="link" onclick={() => go('asetukset')}>Asetuksista</button>.</li>
        <li>Tuo vuorotuloste tai lisää vuorot <button class="link" onclick={() => go('vuorot')}>Vuorot</button>-näkymässä.</li>
        <li>Tuo palkkalaskelma <button class="link" onclick={() => go('laskelmat')}>Laskelmat</button>-näkymässä.</li>
      </ol>
    </Card>
  {/if}

  <Card tone="brand">
    <div class="spread">
      <span class="small">Seuraava maksu · {date(nextPay.payDate)}</span>
      <span class="small">ennuste</span>
    </div>
    <p class="forecast num">{money(forecast.expected.gross)} <span class="small">brutto</span></p>
    {#if predicted?.net !== undefined}<p class="small num">noin {money(predicted.net)} netto</p>{/if}
    <p class="small">
      Työaika {date(forecast.schedule.base.start)} – {date(forecast.schedule.base.end)}, {hm(forecast.expected.hours)} h tallennetuista vuoroista.
    </p>
    <button class="slipbtn" onclick={() => { ui.forecastDate = nextPay.payDate; go('laskelmat') }}>Näytä ennustelaskelma ›</button>
  </Card>

  {#if tax}
    <Card tone={tax.overEstimate ? 'warn' : undefined}>
      <div class="spread">
        <h3>Verokortti</h3>
        <span class="subtle num">{String(tax.card.p1).replace('.', ',')} % / {String(tax.card.p2).replace('.', ',')} % · voimassa {date(tax.card.validTo)} asti</span>
      </div>
      <div class="bars">
        <div class="bar">
          <div class="spread"><span class="subtle">Tulorajaan laskettu</span><span class="num"><strong>{money(tax.counted)}</strong> / {money(tax.card.limit)}</span></div>
          <div class="meter"><span class={{ over: tax.overLimit }} style:width="{pct(tax.counted, tax.card.limit)}%"></span></div>
        </div>
        {#if tax.estimate && tax.ytd !== undefined}
          <div class="bar">
            <div class="spread"><span class="subtle">Tulot vuoden alusta</span><span class="num"><strong>{money(tax.ytd)}</strong> / arvio {money(tax.estimate)}</span></div>
            <div class="meter"><span class={{ over: tax.overEstimate }} style:width="{pct(tax.ytd, tax.estimate)}%"></span></div>
          </div>
        {/if}
      </div>
      {#if tax.withheld !== undefined && tax.ytd}
        <p class="small">Pidätetty vuoden alusta {money(tax.withheld)} ({String(Math.round((tax.withheld / tax.ytd) * 1000) / 10).replace('.', ',')} % tuloista).</p>
      {/if}
      {#each tax.warnings as w, i (i)}<p class="taxwarn">{w}</p>{/each}
      {#if taxNext && taxNext.ytd !== undefined && !tax.overEstimate && taxNext.overEstimate}
        <p class="taxwarn">Seuraavan maksun ({date(nextPay.payDate)}) jälkeen tulot ylittävät vuositulojen arvion.</p>
      {/if}
    </Card>
  {:else if ($slips?.length ?? 0) > 0}
    <Card>
      <div class="spread">
        <span class="small">Lisää verokortti, niin saat ennusteeseen oikean pidätyksen ja varoituksen vuositulojen arvion ylittymisestä.</span>
        <button class="btn" onclick={() => go('asetukset')}>Asetukset</button>
      </div>
    </Card>
  {/if}

  {#if results.length}
    <h2 class="section-title">Palkanmaksut</h2>
    <Card pad={false}>
      <ul class="list">
        {#each results as { slip, r } (slip.id)}
          <li>
            <button onclick={() => open(slip.id)}>
              <div>
                <strong>Maksu {date(slip.payDate)}</strong>
                <span class="subtle">Työaika {date(r.schedule.base.start)} – {date(r.schedule.base.end)}</span>
              </div>
              <div class="right">
                {#if r.comparison}
                  <StatusBadge status={r.comparison.counts.err ? 'err' : r.comparison.counts.warn ? 'warn' : 'ok'} />
                  <span class="subtle num">{signed(r.comparison.diff)}</span>
                {/if}
              </div>
            </button>
          </li>
        {/each}
      </ul>
    </Card>
  {/if}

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
  .bars { display: flex; flex-direction: column; gap: 10px; margin: 10px 0 6px; }
  .bar { display: flex; flex-direction: column; gap: 4px; font-size: 0.88rem; }
  .meter { height: 8px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--line); overflow: hidden; }
  .meter span { display: block; height: 100%; background: var(--brand); border-radius: 999px; }
  .meter span.over { background: var(--warn); }
  .taxwarn { margin-top: 8px; padding: 8px 10px; border-radius: var(--radius-sm); background: var(--warn-soft); color: var(--ink); font-size: 0.85rem; }
  .slipbtn { margin-top: 10px; padding: 7px 12px; border: 1px solid currentColor; border-radius: 999px; background: none; color: inherit; font-weight: 700; font-size: 0.82rem; cursor: pointer; opacity: 0.9; }
  .forecast { font-size: 1.7rem; font-weight: 750; margin: 6px 0 2px; }
  .small { font-size: 0.82rem; opacity: 0.85; }
  .steps { margin: 8px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; }
  .link { border: 0; background: none; padding: 0; font: inherit; font-weight: 650; color: var(--brand); cursor: pointer; }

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
  .local { padding: 12px 16px; border-radius: var(--radius); border: 1px solid var(--line); font-size: 0.85rem; line-height: 1.5; color: var(--ink-2); }
  .local p { margin: 0; }
  .local details { margin-top: 8px; }
  .local summary { cursor: pointer; font-weight: 650; color: var(--ink); }
  .local details p, .local ol { margin: 6px 0 0; }
  .local ol { padding-left: 1.3em; }
  .about { padding: 12px 16px; border-radius: var(--radius); background: var(--brand-soft); border: 1px solid var(--line); font-size: 0.88rem; line-height: 1.5; }
  .about p { margin: 0; }
  .about p + p { margin-top: 6px; font-size: 0.82rem; }
  .statlink {
    display: grid; grid-template-columns: 24px 1fr auto; gap: 12px; align-items: center; width: 100%; text-align: left;
    padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink);
    font: inherit; cursor: pointer; box-shadow: var(--shadow);
  }
  .statlink svg { width: 22px; height: 22px; fill: none; stroke: var(--brand-2); stroke-width: 2.4; stroke-linecap: round; }
  .statlink > span:nth-child(2) { display: flex; flex-direction: column; gap: 2px; }
  .statlink .subtle { font-size: 0.8rem; }
</style>
