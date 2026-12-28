<script lang="ts">
  import { setTheme, theme } from '../lib/theme.svelte'
  import { untrack } from 'svelte'
  import Card from '../components/Card.svelte'
  import { levelPay, TRAINING_BONUS_EUR_H } from '../core/rates'
  import { todayIso } from '../core/periods'
  import { money } from '../lib/format'
  import { app } from '../lib/state.svelte'
  import type { Profile } from '../lib/types'
  import {
    clearAll,
    clearShifts,
    rereadShiftFiles,
    countsQuery,
    payslipsQuery,
    downloadBlob,
    exportBackup,
    importBackup,
    requestPersistence,
    saveProfile,
    storageStatus,
    type StorageStatus,
  } from '../storage'

  // Lomake on paikallinen kopio; jokainen muutos tallennetaan heti laitteelle.
  let p = $state<Profile>({ ...app.profile, extras: [...(app.profile.extras ?? [])] })
  let loaded = false

  $effect(() => {
    // Kun tallennettu profiili latautuu tietokannasta ensimmäisen kerran, päivitä lomake.
    if (app.ready && !loaded) {
      loaded = true
      p = { ...app.profile, extras: (app.profile.extras ?? []).map((x) => ({ ...x })) }
    }
  })

  $effect(() => {
    const snapshot = JSON.stringify(p)
    if (!untrack(() => loaded)) return
    saveProfile(JSON.parse(snapshot))
  })

  const levels = ['I', 'II', 'III', 'IIIA', 'IV', 'IVA', 'V'] as const
  const today = todayIso()
  const pay = $derived(levelPay(p.region, p.level, p.step, today))
  const hourly = $derived((pay?.h ?? 0) + (Number(p.personalPart) || 0))

  // ---- Verokortti ----
  const slips = payslipsQuery()
  const slipTax = $derived($slips?.find((s) => s.parsed.tax)?.parsed)
  function addCard() {
    const y = today.slice(0, 4)
    p.taxCard = {
      validFrom: `${y}-01-01`, validTo: `${y}-12-31`,
      p1: slipTax?.tax?.p1 ?? 0, limit: slipTax?.tax?.limit ?? 0, p2: slipTax?.tax?.p2 ?? 0, annualEstimate: undefined,
    }
  }

  // ---- Tiedot ----
  const counts = countsQuery()
  let status = $state<StorageStatus | undefined>()
  let message = $state('')
  let importInput: HTMLInputElement

  const refreshStatus = async () => (status = await storageStatus())
  refreshStatus()

  async function persist() {
    const ok = await requestPersistence()
    await refreshStatus()
    message = ok ? 'Pysyvä tallennus on käytössä.' : 'Selain ei myöntänyt pysyvää tallennusta. Asenna sovellus aloitusnäytölle ja ota varmuuskopioita.'
  }

  async function doExport() {
    const blob = await exportBackup()
    downloadBlob(blob, `palkkatarkistin-varmuuskopio-${todayIso()}.json`)
    message = 'Varmuuskopio ladattu. Säilytä se turvallisessa paikassa: se sisältää palkkatietosi.'
  }

  async function doImport() {
    const file = importInput.files?.[0]
    importInput.value = ''
    if (!file) return
    if (!confirm('Varmuuskopion tuonti korvaa kaikki tämän laitteen nykyiset tiedot. Jatketaanko?')) return
    try {
      const r = await importBackup(file)
      loaded = false
      message = `Tuotu ${r.shifts} vuoroa, ${r.payslips} laskelmaa ja ${r.files} tiedostoa.`
    } catch (e) {
      message = e instanceof Error ? e.message : 'Tuonti epäonnistui.'
    }
    refreshStatus()
  }

  let exemptDate = $state('')
  let rereading = $state(false)
  async function doReread() {
    rereading = true
    message = ''
    try {
      const r = await rereadShiftFiles()
      const parts = [`Luettu ${r.files} vuorotulostetta`]
      if (r.added) parts.push(`lisätty ${r.added} vuoroa`)
      if (r.replaced) parts.push(`korvattu ${r.replaced}`)
      if (r.removed) parts.push(`poistettu ${r.removed} vuoroa, joita uusimmassa listassa ei ole`)
      if (r.updated) parts.push(`päivitetty ${r.updated}`)
      if (r.duplicates) parts.push(`poistettu ${r.duplicates} kaksoiskappaletta`)
      if (r.failed) parts.push(`${r.failed} tiedostoa ei voitu lukea`)
      message = parts.join(', ') + (r.added || r.replaced || r.removed || r.updated ? '.' : '. Vuorot olivat jo ajan tasalla.')
    } catch (e) {
      message = e instanceof Error ? e.message : 'Uudelleenluku epäonnistui.'
    }
    rereading = false
    refreshStatus()
  }

  async function doClearShifts() {
    if (!confirm('Poistetaanko kaikki vuorot ja tuodut vuorotulosteet tältä laitteelta? Laskelmat ja asetukset säilyvät. Tätä ei voi perua.')) return
    const r = await clearShifts()
    message = `Poistettu ${r.shifts} vuoroa ja ${r.files} vuorotulostetta.`
    refreshStatus()
  }

  async function doClear() {
    if (!confirm('Poistetaanko KAIKKI vuorot, laskelmat, tiedostot ja asetukset tältä laitteelta? Tätä ei voi perua.')) return
    await clearAll()
    loaded = false
    message = 'Kaikki tiedot poistettu.'
    refreshStatus()
  }

  const mb = (n?: number) => (n === undefined ? '–' : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mt`)
</script>

<div class="stack">
  <h2 class="section-title">Ulkoasu</h2>
  <Card>
    <div class="field">
      <span>Teema</span>
      <div class="seg">
        <label class={{ on: theme.pref === 'light' }}><input type="radio" name="theme" checked={theme.pref === 'light'} onchange={() => setTheme('light')} />Vaalea</label>
        <label class={{ on: theme.pref === 'dark' }}><input type="radio" name="theme" checked={theme.pref === 'dark'} onchange={() => setTheme('dark')} />Tumma</label>
        <label class={{ on: theme.pref === 'auto' }}><input type="radio" name="theme" checked={theme.pref === 'auto'} onchange={() => setTheme('auto')} />Laitteen mukaan</label>
      </div>
      <span class="subtle">Valinta tallentuu tälle laitteelle.</span>
    </div>
  </Card>

  <h2 class="section-title">Palkkaperusteet</h2>
  <Card>
    <div class="form">
      <fieldset>
        <legend>Palkkatyyppi</legend>
        <div class="seg">
          <label class={{ on: p.payType === 'tunti' }}><input type="radio" bind:group={p.payType} value="tunti" />Tuntipalkka</label>
          <label class={{ on: p.payType === 'kk' }}><input type="radio" bind:group={p.payType} value="kk" />Kuukausipalkka</label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Alue</legend>
        <div class="seg">
          <label class={{ on: p.region === 'paakaupunkiseutu' }}><input type="radio" bind:group={p.region} value="paakaupunkiseutu" />Pääkaupunkiseutu</label>
          <label class={{ on: p.region === 'muu_suomi' }}><input type="radio" bind:group={p.region} value="muu_suomi" />Muu Suomi</label>
        </div>
      </fieldset>

      <div class="two">
        <label class="field">
          <span>Vaativuustaso</span>
          <select bind:value={p.level}>
            {#each levels as l (l)}<option value={l}>Taso {l}</option>{/each}
          </select>
        </label>
        <label class="field">
          <span>Palvelusaika</span>
          <select bind:value={p.step} disabled={p.level === 'I'}>
            <option value="perus">Alle 2 v</option>
            <option value="2v">2 v</option>
            <option value="7v">7 v</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span>Henkilökohtainen palkanosa (€/h)</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" bind:value={p.personalPart} />
      </label>

      <label class="field">
        <span>Keskituntiansio KTA (€/h, valinnainen)</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" placeholder="luetaan laskelmalta" bind:value={p.kta} />
        <span class="subtle">TES § 34: sairausaika, arkipyhät ja koulutus maksetaan KTA:lla. Sovellus käyttää ensisijaisesti uusimman laskelman KTA:ta.</span>
      </label>

      <label class="field">
        <span>Työsuhde alkanut</span>
        <input type="date" bind:value={p.employmentStart} />
        <span class="subtle">Alle 2 vuoden työsuhteessa sairauden ensimmäinen päivä on palkaton karenssipäivä (TES § 41).</span>
      </label>

      <label class="toggle">
        <input type="checkbox" checked={p.karenssi !== false} onchange={(e) => (p.karenssi = e.currentTarget.checked ? undefined : false)} />
        <span>
          <strong>Karenssipäivä sairauden alussa</strong>
          <span class="subtle">
            TES § 41: ei palkkaa sairauden ensimmäiseltä päivältä (alle 2 v työsuhde). Laki (TSL 2:11) ei tunne karenssia:
            sen mukaan sairastumispäivä on palkallinen. Poista valinta, jos teillä on paikallisesti sovittu toisin.
          </span>
        </span>
      </label>

      {#if p.karenssi !== false}
        <div class="field">
          <span>Karenssipoikkeukset</span>
          <span class="subtle">Sairaudet, joiden ensimmäinen päivä maksetaan silti: työtapaturma tai Kelan sairauspäiväraha jo alkanut (TES § 41). Anna sairauden ensimmäinen päivä.</span>
          {#each p.karenssiExempt ?? [] as d, i (d)}
            <div class="exempt">
              <span class="num">{d.split('-').reverse().map(Number).join('.')}</span>
              <button class="btn remove" onclick={() => p.karenssiExempt?.splice(i, 1)}>Poista</button>
            </div>
          {/each}
          <div class="exempt">
            <input type="date" bind:value={exemptDate} />
            <button class="btn" disabled={!exemptDate} onclick={() => { p.karenssiExempt = [...new Set([...(p.karenssiExempt ?? []), exemptDate])].sort(); exemptDate = '' }}>Lisää poikkeus</button>
          </div>
        </div>
      {/if}

      <label class="toggle">
        <input type="checkbox" checked={p.section10 !== false} onchange={(e) => (p.section10 = e.currentTarget.checked ? undefined : false)} />
        <span>
          <strong>Vuoro alkaa tai päättyy klo 24–06 (TES § 10)</strong>
          <span class="subtle">
            Tarkistus näyttää mahdollisena saatavana korvauksen (½ KTA) vuoroista, jotka alkavat tai päättyvät klo 24–06.
            Poista valinta, jos teillä on paikallinen sopimus, jonka mukaan tätä ei makseta.
          </span>
        </span>
      </label>

      <label class="toggle">
        <input type="checkbox" checked={p.longWeekend !== false} onchange={(e) => (p.longWeekend = e.currentTarget.checked ? undefined : false)} />
        <span>
          <strong>Pitkä viikonloppu (TES § 16)</strong>
          <span class="subtle">
            Vähintään neljän viikon välein vapaa pe klo 18 – ma klo 06. Jos se jää toteutumatta, Tarkistus näyttää mahdollisena saatavana
            korvauksen (+50 % tuntipalkasta) niiltä tunneilta, jotka osuvat neljännen viikonlopun ajalle. Poista valinta, jos teillä on sovittu toisin.
          </span>
        </span>
      </label>

      <label class="toggle">
        <input type="checkbox" bind:checked={p.trainingBonus} />
        <span>
          <strong>Koulutuslisä</strong>
          <span class="subtle">Turvallisuusalan perustutkinto, vartijan AT tai vastaava (0,25 €/h · TES § 25)</span>
        </span>
      </label>

      <div class="rate">
        <div>
          <span class="subtle">Tuntipalkka tänään (TES § 25, § 35)</span>
          {#if pay}<span class="subtle">Tasopalkka {money(pay.kk)}/kk</span>{/if}
        </div>
        <div class="right">
          <strong class="num">{money(hourly)}</strong>
          {#if p.trainingBonus}<span class="subtle num">+ {money(TRAINING_BONUS_EUR_H)} koulutuslisä</span>{/if}
        </div>
      </div>
    </div>
  </Card>

  <h2 class="section-title">Palkanmaksu</h2>
  <Card>
    <div class="form">
      <fieldset>
        <legend>Maksurytmi</legend>
        <div class="seg">
          <label class={{ on: p.payRhythm === '2xkk' }}><input type="radio" bind:group={p.payRhythm} value="2xkk" />2 × kuussa</label>
          <label class={{ on: p.payRhythm === '1xkk' }}><input type="radio" bind:group={p.payRhythm} value="1xkk" />1 × kuussa</label>
        </div>
        <span class="subtle">
          {p.payRhythm === '2xkk'
            ? '1.–15. maksetaan kuun lopussa, 16.–loppu seuraavan kuun 15. päivä.'
            : 'Kuukausipalkka kuluvalta kuulta, lisät jaksolta 16.–15., maksu kuun lopussa.'}
        </span>
      </fieldset>
      <label class="field">
        <span>Kolmiviikkoisjakson alkupäivä (maanantai)</span>
        <input type="date" bind:value={p.periodAnchor} />
      </label>
      <div class="two">
        <label class="field">
          <span>Sopimuksen tunnit / 3 vk</span>
          <input type="number" inputmode="decimal" min="0" max="200" step="0.5" placeholder="esim. 80" bind:value={p.contractHours} />
        </label>
        <label class="field">
          <span>Ylityöraja / 3 vk</span>
          <input type="number" inputmode="decimal" min="1" max="200" step="0.5" bind:value={p.overtimeLimit} />
        </label>
      </div>
      <span class="subtle">
        TES § 29: ylityötä on 120 h ylittävä työ kolmiviikkoisjaksossa (tasoittumisjaksossa listan tunnit, esim. 128 / 112 h).
        Sopimuksen vähimmäistuntien ja ylityörajan väli on lisätyötä, joka maksetaan normaalina tuntipalkkana.
        Sairaus, vuosiloma ja arkipyhä lasketaan työaikaan. Jätä sopimustunnit tyhjäksi, jos et halua lisätyön erittelyä.
      </span>
    </div>
  </Card>

  <h2 class="section-title">Verokortti</h2>
  <Card>
    <div class="form">
      <p class="subtle">
        Verokortilla lasketaan tulevien maksujen ennakonpidätys ja varoitetaan, jos vuoden tulot ylittävät verokortin
        vuositulojen arvion. Tallennetaan vain luvut tälle laitteelle, ei nimeä, henkilötunnusta eikä veronumeroa.
        Tuotujen laskelmien pidätystä ei tarkisteta: se tulee suoraan Verohallinnon verokortista.
      </p>
      {#if p.taxCard}
        <div class="two">
          <label class="field">
            <span>Voimassa alkaen</span>
            <input type="date" bind:value={p.taxCard.validFrom} />
          </label>
          <label class="field">
            <span>Voimassa asti</span>
            <input type="date" bind:value={p.taxCard.validTo} />
          </label>
        </div>
        <div class="three">
          <label class="field">
            <span>Ennakonpidätys-%</span>
            <input type="number" inputmode="decimal" step="0.1" min="0" max="100" bind:value={p.taxCard.p1} />
          </label>
          <label class="field">
            <span>Tuloraja €</span>
            <input type="number" inputmode="decimal" step="0.01" min="0" bind:value={p.taxCard.limit} />
          </label>
          <label class="field">
            <span>Lisäprosentti</span>
            <input type="number" inputmode="decimal" step="0.1" min="0" max="100" bind:value={p.taxCard.p2} />
          </label>
        </div>
        <label class="field">
          <span>Arvio koko vuoden tuloista €</span>
          <input type="number" inputmode="decimal" step="100" min="0" placeholder="esim. 20000" bind:value={p.taxCard.annualEstimate} />
          <span class="subtle">Verokortin alaosassa. Jos tulosi ylittävät arvion, pidätys voi jäädä liian pieneksi.</span>
        </label>
        <label class="toggle">
          <input type="checkbox" bind:checked={p.taxCard.baseRateOnly} />
          <span>
            Ennusteessa vain perusprosentti ({String(p.taxCard.p1 ?? 0).replace('.', ',')} %)
            <span class="subtle">Pidätys lasketaan koko maksusta perusprosentilla, myös tulorajan ylityttyä. Verokortin mukaan rajan ylittävästä tulosta pidätetään lisäprosentti.</span>
          </span>
        </label>
        <span class="subtle">
          Muutosverokortissa tulorajaan lasketaan vain voimaantulon jälkeen maksettu palkka. Vuoden alussa tarvitaan uusi verokortti.
        </span>
        <button class="btn remove" onclick={() => (p.taxCard = undefined)}>Poista verokortti</button>
      {:else}
        <button class="btn" onclick={addCard}>＋ Lisää verokortti{slipTax?.tax ? ' (prosentit laskelmalta)' : ''}</button>
      {/if}
    </div>
  </Card>

  <h2 class="section-title">Omat lisäerät</h2>
  <Card>
    <div class="form">
      <p class="subtle">
        Toistuvat erät, joita TES ei määrää mutta jotka sinulle maksetaan, esim. vaatehuoltokorvaus tai kiinteä
        lisä. Ne lisätään odotettuun palkkaan ja etsitään laskelmalta nimellä tai palkkalajikoodilla.
      </p>
      {#each p.extras as x, i (x.id)}
        <div class="extra">
          <label class="field name">
            <span>Nimi laskelmalla</span>
            <input type="text" placeholder="esim. Vaatehuoltokorvaus" bind:value={x.name} />
          </label>
          <label class="field">
            <span>€ / maksu</span>
            <input type="number" inputmode="decimal" step="0.01" min="0" bind:value={x.amount} />
          </label>
          <label class="field">
            <span>Maksetaan</span>
            <select bind:value={x.frequency}>
              <option value="joka">Joka palkassa</option>
              <option value="kk1">Kerran kk (1. maksu)</option>
              <option value="kk2">Kerran kk (2. maksu)</option>
            </select>
          </label>
          <label class="field">
            <span>Koodi (valinn.)</span>
            <input type="text" inputmode="numeric" placeholder="40100" bind:value={x.code} />
          </label>
          <button class="btn remove" aria-label="Poista {x.name || 'erä'}" onclick={() => p.extras.splice(i, 1)}>Poista</button>
        </div>
      {/each}
      <button class="btn" onclick={() => p.extras.push({ id: crypto.randomUUID(), name: '', amount: 0, frequency: 'joka' })}>＋ Lisää erä</button>
    </div>
  </Card>

  <h2 class="section-title">Tuetut tiedostot</h2>
  <Card>
    <ul class="formats">
      <li><strong>Vuorot:</strong> TyövuoroVelhon henkilökohtainen tuloste <em>Toteutuneet työvuorot</em>, <em>Suunnitellut työvuorot</em> tai <em>Työvuorolistat</em> (PDF). Tuodaan Vuorot-sivulla.</li>
      <li><strong>Palkkalaskelmat:</strong> Maventan palkkalaskelma (PDF). Tuodaan Laskelmat-sivulla.</li>
      <li><strong>Verokortti:</strong> luvut syötetään käsin Verokortti-osiossa (tuloraja ja prosentit).</li>
    </ul>
    <p class="subtle small-note">Muita järjestelmiä ei vielä tunnisteta. Tiedostot luetaan vain tällä laitteella, eikä niitä lähetetä minnekään.</p>
  </Card>

  <h2 class="section-title">Tiedot tällä laitteella</h2>
  <Card>
    <div class="stack">
      <div class="facts">
        <div><span class="subtle">Vuoroja</span><strong class="num">{$counts?.shifts ?? 0}</strong></div>
        <div><span class="subtle">Laskelmia</span><strong class="num">{$counts?.payslips ?? 0}</strong></div>
        <div><span class="subtle">Käytössä</span><strong class="num">{mb(status?.usage)}</strong></div>
      </div>

      <div class={['persist', status?.persisted ? 'ok' : 'warn']}>
        {#if !status?.supported}
          Selain ei tue pysyvää tallennusta. Ota varmuuskopioita.
        {:else if status.persisted}
          ✓ Pysyvä tallennus käytössä: selain ei poista tietoja automaattisesti.
        {:else}
          <span>Selain voi poistaa tiedot, jos tila loppuu tai sovellusta ei käytetä pitkään aikaan.</span>
          <button class="btn" onclick={persist}>Pyydä pysyvä tallennus</button>
        {/if}
      </div>

      <div class="two">
        <button class="btn" onclick={doExport}>Vie varmuuskopio</button>
        <button class="btn" onclick={() => importInput.click()}>Tuo varmuuskopio</button>
        <input bind:this={importInput} type="file" accept="application/json,.json" hidden onchange={doImport} />
      </div>
      <button class="btn" onclick={doReread} disabled={rereading}>{rereading ? 'Luetaan…' : 'Lue vuorotulosteet uudelleen'}</button>
      <span class="subtle">Lukee tallennetut vuorotulosteet uudelleen ja lisää tai korjaa vuorot, jos sovelluksen lukija on parantunut. Käsin muokatut vuorot samoille ajoille korvataan tulosteen mukaisiksi.</span>
      <div class="two">
        <button class="btn danger" onclick={doClearShifts}>Poista kaikki vuorot</button>
        <button class="btn danger" onclick={doClear}>Poista kaikki tiedot</button>
      </div>
      <span class="subtle">
        Yhteisellä tai vieraalla koneella: vie ensin varmuuskopio omaan talteen, poista sitten kaikki tiedot ja poista varmuuskopio
        myös koneen Lataukset-kansiosta. Omalla laitteellasi tuot sen takaisin kohdasta Tuo varmuuskopio.
      </span>

      {#if message}<p class="msg" role="status">{message}</p>{/if}
    </div>
  </Card>

  <p class="subtle about">
    Vartiointialan työehtosopimus 1.4.2025–31.3.2028 (PALTA–PAM) · Laskelma on apuväline, ei oikeudellinen neuvo.
  </p>
</div>

<style>
  .form { display: flex; flex-direction: column; gap: 16px; }
  fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  legend, .field > span { font-size: 0.85rem; font-weight: 650; color: var(--ink-2); margin-bottom: 6px; padding: 0; }
  .seg {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 3px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .seg label {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    border-radius: 9px;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--ink-2);
    cursor: pointer;
  }
  .seg label.on { background: var(--surface); color: var(--ink); box-shadow: var(--shadow); }
  .seg input { position: absolute; opacity: 0; pointer-events: none; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .field { display: flex; flex-direction: column; }
  select, input[type='number'], input[type='date'] {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--surface);
  }
  select:disabled { opacity: 0.55; }
  .exempt { display: flex; gap: 8px; align-items: center; }
  .exempt input { flex: 1; }
  .toggle { display: grid; grid-template-columns: 24px 1fr; gap: 10px; align-items: start; cursor: pointer; }
  .toggle input { width: 20px; height: 20px; margin-top: 2px; accent-color: var(--brand); }
  .toggle > span { display: flex; flex-direction: column; }
  .rate {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: var(--brand-soft);
  }
  .rate > div { display: flex; flex-direction: column; }
  .rate .right { align-items: flex-end; }
  .rate strong { font-size: 1.25rem; }
  .facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .facts div { display: flex; flex-direction: column; padding: 10px; border-radius: var(--radius-sm); background: var(--surface-2); }
  .persist { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: var(--radius-sm); font-size: 0.88rem; }
  .persist.ok { background: var(--ok-soft); color: var(--ok); }
  .persist.warn { background: var(--warn-soft); color: var(--warn); }
  .danger { color: var(--err); border-color: color-mix(in srgb, var(--err) 35%, var(--line)); }
  .msg { font-size: 0.88rem; padding: 8px 12px; border-radius: 8px; background: var(--info-soft); color: var(--info); }
  .about { text-align: center; padding: 4px 12px; }
  .extra {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .extra .name { grid-column: 1 / -1; }
  .extra .remove { align-self: end; color: var(--err); }
  .formats { margin: 0; padding-left: 1.1rem; display: flex; flex-direction: column; gap: 6px; line-height: 1.45; }
  .small-note { margin: 10px 0 0; font-size: 0.8rem; }
</style>
