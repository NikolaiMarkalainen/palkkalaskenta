<script lang="ts">
  import Card from '../components/Card.svelte'
  import { hourlyRate, profile } from '../lib/mock'
  import { money } from '../lib/format'

  // Lomake näyttää rakenteen. Tallennus laitteelle (IndexedDB) tulee myöhemmin.
  let p = $state({ ...profile })

  const levels = ['I', 'II', 'III', 'IIIA', 'IV', 'IVA', 'V'] as const
</script>

<div class="stack">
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
          <select bind:value={p.step}>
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

      <label class="toggle">
        <input type="checkbox" bind:checked={p.trainingBonus} />
        <span>
          <strong>Koulutuslisä</strong>
          <span class="subtle">Turvallisuusalan perustutkinto, vartijan AT tai vastaava (0,25 €/h · TES § 25)</span>
        </span>
      </label>

      <div class="rate">
        <span class="subtle">TES:n mukainen tuntipalkka 1.9.2026 alkaen</span>
        <strong class="num">{money(hourlyRate)}</strong>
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
      </fieldset>
      <label class="field">
        <span>Kolmiviikkoisjakson alkupäivä (maanantai)</span>
        <input type="date" bind:value={p.periodAnchor} />
      </label>
    </div>
  </Card>

  <h2 class="section-title">Tiedot</h2>
  <Card>
    <div class="stack">
      <p class="muted">
        Tiedot tallentuvat vain tämän laitteen selaimeen. Ota varmuuskopio säännöllisesti: selaimen tietojen
        tyhjentäminen poistaa ne.
      </p>
      <div class="two">
        <button class="btn">Vie varmuuskopio</button>
        <button class="btn">Tuo varmuuskopio</button>
      </div>
      <button class="btn danger">Poista kaikki tiedot</button>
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
  .field { display: flex; flex-direction: column; }
  select, input[type='number'], input[type='date'] {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--surface);
  }
  .toggle { display: grid; grid-template-columns: 24px 1fr; gap: 10px; align-items: start; cursor: pointer; }
  .toggle input { width: 20px; height: 20px; margin-top: 2px; accent-color: var(--brand); }
  .toggle > span { display: flex; flex-direction: column; }
  .rate {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: var(--brand-soft);
  }
  .rate strong { font-size: 1.2rem; }
  .danger { color: var(--err); border-color: color-mix(in srgb, var(--err) 35%, var(--line)); }
  .about { text-align: center; padding: 4px 12px; }
</style>
