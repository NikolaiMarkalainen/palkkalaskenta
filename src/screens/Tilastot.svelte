<script lang="ts">
  // Tilastot tuoduista laskelmista: maksuittain tai kuukausittain. Rahat laskelmalta, poikkeamat tarkistuksesta.
  import Chart from '../components/Chart.svelte'
  import { overtimeByPeriod } from '../core/overtimeStats'
  import Card from '../components/Card.svelte'
  import { checkPay } from '../core/check'
  import { issueSummary, statRows, totals, workDayStats, workDaysBy, type StatRow } from '../core/stats'
  import { baseHourly } from '../core/expected'
  import { ktaByQuarter } from '../core/kta'
  import { predictPayslip } from '../core/forecast'
  import { payScheduleFor, tesDueDate } from '../core/schedule'
  import { hm, money, signed } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { payslipsQuery, shiftsBetween } from '../storage'

  const slips = payslipsQuery()
  const allShifts = shiftsBetween('0000-01-01', '9999-12-31')

  let by = $state<'maksu' | 'kuukausi'>('maksu')
  let year = $state<string>('kaikki')
  let metric = $state<'brutto' | 'netto'>('netto')
  let chartKind = $state<'bar' | 'line'>('bar')

  const years = $derived([...new Set(($slips ?? []).map((s) => s.payDate.slice(0, 4)))].sort().reverse())
  const inYear = $derived(($slips ?? []).filter((s) => year === 'kaikki' || s.payDate.startsWith(year)))
  const parsedAll = $derived(($slips ?? []).map((s) => s.parsed))
  const items = $derived(
    inYear.map((s) => ({
      id: s.id,
      slip: s.parsed,
      // Tarkistukset vasta, kun vuorot on ladattu (muuten hetkellisesti kymmeniä vääriä varoituksia)
      comparison: $allShifts ? checkPay(s.payDate, app.profile, $allShifts, s.parsed, undefined, parsedAll).comparison : undefined,
    })),
  )
  let otKind = $state<'bar' | 'line'>('bar')
  // Ylityö 3 vk jaksoittain: tehty vuoroista vs maksettu laskelmilta (vuosisuodatus jakson päättymisen mukaan)
  const otAll = $derived($allShifts ? overtimeByPeriod(parsedAll, $allShifts, app.profile) : [])
  const otRows = $derived.by(() => {
    const ps = otAll.filter((p) => year === 'kaikki' || p.end.startsWith(year))
    // Keskeneräisen jakson tähänastista ylityötä ei piirretä
    const w = (p: (typeof ps)[number]) => (p.partial ? undefined : p.worked)
    if (by === 'maksu') return ps.map((p) => ({ key: p.start, periods: [p], worked: w(p), paid: p.paid }))
    const m = new Map<string, { key: string; periods: typeof ps; worked?: number; paid?: number }>()
    for (const p of ps) {
      const k = p.end.slice(0, 7)
      const r = m.get(k) ?? { key: k, periods: [] }
      r.periods.push(p)
      if (w(p) !== undefined) r.worked = (r.worked ?? 0) + w(p)!
      if (p.paid !== undefined) r.paid = (r.paid ?? 0) + p.paid
      m.set(k, r)
    }
    return [...m.values()]
  })
  const otWorkedSum = $derived(otRows.reduce((a, r) => a + (r.worked ?? 0), 0))
  const hasOt = (p: { worked?: number; paid?: number }) => (p.worked ?? 0) > 0 || (p.paid ?? 0) > 0
  let wdBy = $state<'kuukausi' | 'jakso'>('kuukausi')
  const wdRows = $derived($allShifts ? workDaysBy($allShifts, wdBy, app.profile.payRhythm, year === 'kaikki' ? undefined : year) : [])
  const wd = $derived($allShifts ? workDayStats($allShifts, year === 'kaikki' ? undefined : year) : undefined)
  const rows = $derived(statRows(items, by))
  const sum = $derived(totals(rows))
  const issues = $derived(issueSummary(items))
  // Puuttuvat maksut täydennetään tallennettujen vuorojen ennusteella (ei oleteta lisävuoroja)
  const ktas = $derived(
    ktaByQuarter(parsedAll, app.profile.payRhythm, (d) => baseHourly(app.profile, d), (d) =>
      $allShifts?.length ? predictPayslip(d, app.profile, $allShifts, parsedAll) : undefined,
    ),
  )
  const qName = (q: string) => `${['tammi–maalis', 'huhti–kesä', 'heinä–syys', 'loka–joulu'][Number(q.slice(-1)) - 1]}kuu ${q.slice(0, 4)}`
  // Kaaviot vanhimmasta uusimpaan
  const chrono = $derived([...rows].reverse())

  const MONTHS = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu']
  const short = (r: StatRow) => (by === 'maksu' ? `${Number(r.key.slice(8, 10))}.${Number(r.key.slice(5, 7))}.` : `${MONTHS[Number(r.key.slice(5, 7)) - 1].slice(0, 3)}`)
  const long = (r: StatRow) =>
    by === 'maksu' ? `Maksu ${Number(r.key.slice(8, 10))}.${Number(r.key.slice(5, 7))}.${r.key.slice(0, 4)}` : `${MONTHS[Number(r.key.slice(5, 7)) - 1]}kuu ${r.key.slice(0, 4)} (${r.payDates.length} maksua)`
  const status = (r: StatRow): 'err' | 'warn' | undefined => (r.err ? 'err' : r.warn ? 'warn' : undefined)
  const pct = (v: number) => `${Math.round(v * 1000) / 10} %`.replace('.', ',')
  const eur0 = (v: number) => `${Math.round(v).toLocaleString('fi-FI')} €`
  const h0 = (v: number) => `${Math.round(v * 10) / 10} h`.replace('.', ',')

  function open(r: StatRow) {
    const s = ($slips ?? []).find((x) => x.payDate === r.payDates.at(-1))
    if (!s) return
    ui.payslipId = s.id
    go('tarkistus')
  }
  const dmy = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`
</script>

<div class="stack">
  {#if !($slips?.length)}
    <Card>
      <p>Tilastot lasketaan tuoduista palkkalaskelmista. Tuo ensin laskelmia <button class="link" onclick={() => go('laskelmat')}>Laskelmat</button>-sivulla.</p>
    </Card>
  {:else}
    <div class="filters">
      <div class="seg" role="tablist" aria-label="Ryhmittely">
        <button role="tab" aria-selected={by === 'maksu'} class={{ on: by === 'maksu' }} onclick={() => (by = 'maksu')}>Maksuittain</button>
        <button role="tab" aria-selected={by === 'kuukausi'} class={{ on: by === 'kuukausi' }} onclick={() => (by = 'kuukausi')}>Kuukausittain</button>
      </div>
      <div class="seg years" role="tablist" aria-label="Vuosi">
        <button role="tab" aria-selected={year === 'kaikki'} class={{ on: year === 'kaikki' }} onclick={() => (year = 'kaikki')}>Kaikki</button>
        {#each years as y (y)}
          <button role="tab" aria-selected={year === y} class={{ on: year === y }} onclick={() => (year = y)}>{y}</button>
        {/each}
      </div>
    </div>

    <div class="tiles">
      <Card><span class="subtle">Brutto</span><strong class="num big">{money(sum.gross)}</strong><span class="subtle">{sum.payDates.length} maksua</span></Card>
      <Card><span class="subtle">Netto</span><strong class="num big">{money(sum.net)}</strong><span class="subtle">{sum.gross ? pct(sum.net / sum.gross) : ''} bruttosta</span></Card>
      <Card><span class="subtle">Ennakonpidätys</span><strong class="num big">{money(sum.withheld)}</strong><span class="subtle">{sum.gross ? pct(sum.withheld / sum.gross) : ''} bruttosta</span></Card>
      <Card>
        <span class="subtle">Eläke- ja työttömyysmaksut</span><strong class="num big">{money(sum.insurance)}</strong>
        <span class="subtle">TyEL {money(sum.tyel)} · TVM {money(sum.tvm)}</span>
      </Card>
      <Card><span class="subtle">Tunnit</span><strong class="num big">{hm(sum.hours)} h</strong><span class="subtle">{sum.perHour ? `brutto keskim. ${money(sum.perHour)}/h` : ''}</span></Card>
      <Card><span class="subtle">Ylityö</span><strong class="num big">{hm(sum.overtimeHours)} h</strong><span class="subtle">{money(sum.overtimePay)}</span></Card>
      <Card tone={sum.err ? 'err' : undefined}>
        <span class="subtle">Poikkeamat</span>
        <strong class="num big">{#if sum.err}<span class="ico err" aria-hidden="true">✕</span>{/if}{sum.err}</strong>
        <span class="subtle">{sum.warn} tarkistettavaa</span>
      </Card>
      <Card tone={sum.receivable > 0.01 ? 'warn' : undefined}>
        <span class="subtle">Mahdolliset saatavat</span>
        <strong class="num big">{money(sum.receivable)}</strong>
        <span class="subtle">punaiset ja keltaiset</span>
      </Card>
    </div>

    <Card>
      <div class="charthead">
        <h3>{metric === 'netto' ? 'Netto' : 'Brutto'} {by === 'maksu' ? 'maksuittain' : 'kuukausittain'}</h3>
        <div class="chartctl">
          <div class="seg small-seg" role="tablist" aria-label="Palkka">
            <button role="tab" aria-selected={metric === 'netto'} class={{ on: metric === 'netto' }} onclick={() => (metric = 'netto')}>Netto</button>
            <button role="tab" aria-selected={metric === 'brutto'} class={{ on: metric === 'brutto' }} onclick={() => (metric = 'brutto')}>Brutto</button>
          </div>
          <div class="seg small-seg" role="tablist" aria-label="Kaavion ryhmittely">
            <button role="tab" aria-selected={by === 'maksu'} class={{ on: by === 'maksu' }} onclick={() => (by = 'maksu')}>Maksu</button>
            <button role="tab" aria-selected={by === 'kuukausi'} class={{ on: by === 'kuukausi' }} onclick={() => (by = 'kuukausi')}>Kuukausi</button>
          </div>
          <div class="seg small-seg" role="tablist" aria-label="Kaaviotyyppi">
            <button role="tab" aria-selected={chartKind === 'bar'} class={{ on: chartKind === 'bar' }} onclick={() => (chartKind = 'bar')}>Pylväs</button>
            <button role="tab" aria-selected={chartKind === 'line'} class={{ on: chartKind === 'line' }} onclick={() => (chartKind = 'line')}>Viiva</button>
          </div>
        </div>
      </div>
      <Chart
        ariaLabel={metric === 'netto' ? 'Nettopalkka' : 'Bruttopalkka'}
        kind={chartKind}
        format={eur0}
        items={chrono.map((r) => ({
          key: r.key,
          label: short(r),
          values: [metric === 'netto' ? r.net : r.gross],
          status: status(r),
          tip: `${long(r)} · netto ${money(r.net)} · brutto ${money(r.gross)}${r.err ? ` · ${r.err} poikkeamaa` : ''}`,
        }))}
      />
      <p class="legend subtle">
        Keskimäärin {money(chrono.length ? (metric === 'netto' ? sum.net : sum.gross) / chrono.length : 0)} / {by === 'maksu' ? 'maksu' : 'kk'}
        {#if by === 'kuukausi'} · {sum.payDates.length} maksua {chrono.length} kuukaudessa{/if}
      </p>
      <p class="legend subtle"><span class="ico err">✕</span> poikkeama · <span class="ico warn">!</span> tarkistettavaa · napauta pylvästä</p>
    </Card>

    <Card>
      <div class="charthead">
        <h3>Ylityö {by === 'maksu' ? '3 vk jaksoittain' : 'kuukausittain (jakson päättymiskuu)'}</h3>
        <div class="chartctl">
          <div class="seg small-seg" role="tablist" aria-label="Ylityökaavion ryhmittely">
            <button role="tab" aria-selected={by === 'maksu'} class={{ on: by === 'maksu' }} onclick={() => (by = 'maksu')}>Jakso</button>
            <button role="tab" aria-selected={by === 'kuukausi'} class={{ on: by === 'kuukausi' }} onclick={() => (by = 'kuukausi')}>Kuukausi</button>
          </div>
          <div class="seg small-seg" role="tablist" aria-label="Ylityökaavion tyyppi">
            <button role="tab" aria-selected={otKind === 'bar'} class={{ on: otKind === 'bar' }} onclick={() => (otKind = 'bar')}>Pylväs</button>
            <button role="tab" aria-selected={otKind === 'line'} class={{ on: otKind === 'line' }} onclick={() => (otKind = 'line')}>Viiva</button>
          </div>
        </div>
      </div>
      {#if otRows.length}
        <Chart
          ariaLabel="Tehdyt ylityötunnit"
          kind={otKind}
          format={h0}
          height={150}
          items={otRows.map((r) => ({
            key: r.key,
            label: by === 'maksu' ? dmy(r.key) : MONTHS[Number(r.key.slice(5, 7)) - 1].slice(0, 3),
            values: [r.worked],
            status: r.periods.some((p) => p.paid !== undefined && p.payDate > p.due && (p.paid ?? 0) > 0) ? 'warn' : undefined,
            tip: r.periods
              .map((p) => `Jakso ${dmy(p.start)}–${dmy(p.end)} · ${p.paid !== undefined ? 'maksettu' : 'maksetaan'} ${dmy(p.payDate)}${p.payDate > p.due ? ` (TES: viimeistään ${dmy(p.due)})` : ''}`)
              .join(' · '),
          }))}
        />
        <p class="subtle legend">
          Vuoroista laskettu ylityö (yli {app.profile.overtimeLimit || 120} h / 3 vk) sillä jaksolla, jolla työ tehtiin. Yhteensä {hm(otWorkedSum)} h.
          Keskeneräistä jaksoa ei piirretä.
        </p>
        <ul class="otmap">
          {#each [...otAll].filter((p) => year === 'kaikki' || p.end.startsWith(year)).reverse() as p (p.start)}
            <li>
              <span>Jakso {dmy(p.start)}–{dmy(p.end)}</span>
              <span class="subtle">→ {p.paid !== undefined ? 'maksettu' : 'maksetaan'} {dmy(p.payDate)}</span>
              <strong class="num">
                {#if p.partial}kesken · tähän asti {hm(p.worked ?? 0)} h{:else}{p.worked !== undefined ? `${hm(p.worked)} h` : '–'}{/if}
              </strong>
              {#if p.worked !== undefined && p.paid !== undefined && Math.abs(p.worked - p.paid) > 0.02}
                <span class="pill err"><span aria-hidden="true">✕</span> laskelmalla {hm(p.paid)} h</span>
              {/if}
              {#if p.payDate > p.due && hasOt(p)}<span class="pill warn"><span aria-hidden="true">!</span> TES § 36: viimeistään {dmy(p.due)}</span>{/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="subtle">Ei 3 viikon ylityöjaksoja (tuo vuorotulosteita ja laskelmia).</p>
      {/if}
    </Card>

    {#if wd}
      <div class="sechead">
        <h2 class="section-title">Työpäivät</h2>
        <div class="seg small-seg" role="tablist" aria-label="Työpäivien ryhmittely">
          <button role="tab" aria-selected={wdBy === 'kuukausi'} class={{ on: wdBy === 'kuukausi' }} onclick={() => (wdBy = 'kuukausi')}>Kuukausi</button>
          <button role="tab" aria-selected={wdBy === 'jakso'} class={{ on: wdBy === 'jakso' }} onclick={() => (wdBy = 'jakso')}>Palkkajakso</button>
        </div>
      </div>
      <div class="tiles">
        <Card>
          <span class="subtle">Työpäiviä</span>
          <strong class="num big">{wd.worked} / {wd.days} pv</strong>
          <span class="subtle">{pct(wd.worked / wd.days)} päivistä · {dmy(wd.from)}{wd.from.slice(0, 4)}–{dmy(wd.to)}{wd.to.slice(0, 4)}</span>
        </Card>
        <Card>
          <span class="subtle">Pisin työputki</span>
          <strong class="num big">{wd.longestStreak} pv</strong>
          <span class="subtle">{wd.streakFrom && wd.streakTo ? `${dmy(wd.streakFrom)}–${dmy(wd.streakTo)}${wd.streakTo.slice(0, 4)} peräkkäin töissä` : ''}</span>
        </Card>
        <Card>
          <span class="subtle">Pisin vapaa</span>
          <strong class="num big">{wd.longestBreak} pv</strong>
          <span class="subtle">{wd.breakFrom && wd.breakTo ? `${dmy(wd.breakFrom)}–${dmy(wd.breakTo)}${wd.breakTo.slice(0, 4)}` : ''}</span>
        </Card>
        <Card>
          <span class="subtle">Sairauspäivät</span>
          <strong class="num big">{wd.sickDays} pv</strong>
          <span class="subtle">{wd.sickDates.map(dmy).join(', ')}</span>
        </Card>
      </div>
      <Card pad={false}>
        <div class="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{wdBy === 'kuukausi' ? 'Kuukausi' : 'Palkkajakso'}</th>
                <th class="r">Työpäiviä</th>
                <th class="r">%</th>
                <th class="r">Pisin putki</th>
                <th class="r">Pisin vapaa</th>
                <th class="r">Sairaus</th>
              </tr>
            </thead>
            <tbody>
              {#each wdRows as r (r.key)}
                <tr>
                  <td>
                    {wdBy === 'kuukausi' ? `${MONTHS[Number(r.key.slice(5, 7)) - 1]}kuu ${r.key.slice(0, 4)}` : `${dmy(r.from)}–${dmy(r.to)}${r.to.slice(0, 4)}`}
                    {#if r.clipped}<span class="subtle small"> ({dmy(r.from)}–{dmy(r.to)} asti tuotu)</span>{/if}
                  </td>
                  <td class="r num">{r.worked} / {r.days}</td>
                  <td class="r num">{pct(r.worked / r.days)}</td>
                  <td class="r num">{r.longestStreak} pv</td>
                  <td class="r num">{r.longestBreak} pv</td>
                  <td class="r num">{r.sickDays ? `${r.sickDays} pv` : '–'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </Card>
    {/if}

    <Card pad={false}>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>{by === 'maksu' ? 'Maksu' : 'Kuukausi'}</th>
              <th class="r">Tunnit</th>
              <th class="r">Ylityö</th>
              <th class="r">Lisät</th>
              <th class="r">Sairaus</th>
              <th class="r">Brutto</th>
              <th class="r">Netto</th>
              <th class="r">€/h</th>
              <th class="r">Ero</th>
              <th>Huomiot</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as r (r.key)}
              <tr class={{ click: by === 'maksu' }} onclick={() => by === 'maksu' && open(r)}>
                <td>{by === 'maksu' ? dmy(r.key) + r.key.slice(0, 4) : `${MONTHS[Number(r.key.slice(5, 7)) - 1]} ${r.key.slice(0, 4)}`}</td>
                <td class="r num">{hm(r.hours)}</td>
                <td class="r num">{r.overtimeHours ? hm(r.overtimeHours) : '–'}</td>
                <td class="r num">{money(r.supplements)}</td>
                <td class="r num">{r.sickHours ? hm(r.sickHours) : '–'}</td>
                <td class="r num">{money(r.gross)}</td>
                <td class="r num">{money(r.net)}</td>
                <td class="r num">{r.perHour ? money(r.perHour) : '–'}</td>
                <td class={['r num', { neg: r.diff < -0.1 }]}>{signed(r.diff)}</td>
                <td class="notes">
                  {#if r.err}<span class="pill err"><span aria-hidden="true">✕</span> {r.err}</span>{/if}
                  {#if r.warn}<span class="pill warn"><span aria-hidden="true">!</span> {r.warn}</span>{/if}
                  {#if !r.err && !r.warn}<span class="pill ok"><span aria-hidden="true">✓</span></span>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
          <tfoot>
            <tr>
              <td>Yhteensä</td>
              <td class="r num">{hm(sum.hours)}</td>
              <td class="r num">{hm(sum.overtimeHours)}</td>
              <td class="r num">{money(sum.supplements)}</td>
              <td class="r num">{sum.sickHours ? hm(sum.sickHours) : '–'}</td>
              <td class="r num">{money(sum.gross)}</td>
              <td class="r num">{money(sum.net)}</td>
              <td class="r num">{sum.perHour ? money(sum.perHour) : '–'}</td>
              <td class="r num">{signed(sum.diff)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      {#if by === 'maksu'}<p class="subtle tablenote">Napauta riviä nähdäksesi laskelman tarkistuksen. Ero = laskelma − odotettu.</p>{/if}
    </Card>

    <h2 class="section-title">Keskituntiansio (KTA)</h2>
    <Card>
      <p class="small ktainfo">
        TES § 34: KTA = vuosineljänneksen aikana työajalta maksettu palkka ilman ylityön korotusosia / työtunnit, vähintään taulukkopalkka.
        Sitä käytetään seuraavalla neljänneksellä sairausajan, arkipyhävapaan, koulutusajan ja varallaolon palkkaan.
        Brutto keskimäärin €/h ei ole KTA: siinä ovat mukana myös ylityökorotukset, sairausaika ja muut erät.
      </p>
      <ul class="kta">
        {#each ktas as q (q.quarter)}
          <li>
            <div class="spread">
              <strong>{qName(q.quarter)}</strong>
              <strong class="num">{q.kta !== undefined ? money(q.kta) : '–'}</strong>
            </div>
            <span class="subtle">
              {money(q.pay)} / {hm(q.hours)} h{#if q.rawWithExtras !== undefined && q.rawWithExtras !== q.raw} · hälytys ja pidennys mukana {money(q.rawWithExtras)}{/if}
              {#if q.floor && (q.raw ?? 0) < q.floor} · alle taulukkopalkan → {money(q.floor)}{/if}
            </span>
            <span class="subtle">
              Pois: ylityökorotukset {money(q.excluded.overtimeIncrements)} · sairausaika {money(q.excluded.sick)}
            </span>
            {#if !q.complete}
              <span class="pill warn"><span aria-hidden="true">!</span> Kesken: puuttuu {q.missing.map(dmy).join(', ')}</span>
            {/if}
            {#if q.estimate}
              <div class="estimate">
                <div class="spread">
                  <span>Ennuste, kun {q.estimate.predicted.map(dmy).join(', ')} lasketaan tallennetuista vuoroista</span>
                  <strong class="num">{q.estimate.kta !== undefined ? money(q.estimate.kta) : '–'}</strong>
                </div>
                <span class="subtle">
                  {money(q.estimate.pay)} / {hm(q.estimate.hours)} h{#if q.estimate.rawWithExtras !== undefined && q.estimate.rawWithExtras !== q.estimate.raw} · hälytys ja pidennys mukana {money(q.estimate.rawWithExtras)}{/if}
                  · ei oletettuja lisävuoroja{#if q.estimate.unpredicted.length} · ei vuoroja maksuille {q.estimate.unpredicted.map(dmy).join(', ')}{/if}
                </span>
              </div>
            {/if}
            <span class="subtle">
              Käytetään {qName(q.appliesTo.quarter)}{#if q.slipKta.length} · laskelmilla {q.slipKta.map((k) => money(k)).join(', ')}{/if}
            </span>
          </li>
        {/each}
      </ul>
      <p class="subtle small">
        Tulkinta: neljännekseen lasketaan laskelmat, joiden maksupäivä on neljänneksellä; hälytysraha ja pidennyskorvaus eivät ole työtunneilta maksettua palkkaa.
        Paikallisesti voidaan sopia myös kolmen kuukauden jaksosta (§ 51).
      </p>
    </Card>

    <h2 class="section-title">Poikkeamat ja tarkistettavat</h2>
    {#if issues.length}
      <Card pad={false}>
        <ul class="issues">
          {#each issues as x (x.key)}
            <li class={x.status}>
              <span class={['ico', x.status]} aria-hidden="true">{x.status === 'err' ? '✕' : '!'}</span>
              <span class="what">
                <strong>{x.label}</strong>
                <span class="subtle">
                  {x.status === 'err' ? 'Poikkeama' : 'Tarkistettavaa'} · {x.count} {x.count === 1 ? 'kerta' : 'kertaa'} · maksut {x.payDates.map(dmy).join(', ')}{#if x.ref} · {x.ref.startsWith('§') ? `TES ${x.ref}` : x.ref}{/if}
                </span>
              </span>
              <span class="num amt">{x.amount > 0 ? money(x.amount) : ''}</span>
            </li>
          {/each}
        </ul>
      </Card>
      <p class="subtle small">Summat ovat laskelmalta mahdollisesti puuttuvia määriä. Keltaiset ovat tulkinnanvaraisia: tarkista paikallinen sopimus tai kysy luottamusmieheltä.</p>
    {:else}
      <Card tone="ok"><p>Ei poikkeamia eikä tarkistettavaa valituilla laskelmilla.</p></Card>
    {/if}
  {/if}
</div>

<style>
  .filters { display: flex; flex-wrap: wrap; gap: 8px; }
  .seg { display: inline-flex; padding: 3px; gap: 2px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 999px; }
  .seg button { border: 0; background: transparent; padding: 6px 12px; border-radius: 999px; font: inherit; font-size: 0.86rem; color: var(--ink-2); cursor: pointer; }
  .seg button.on { background: var(--surface); color: var(--ink); font-weight: 600; box-shadow: var(--shadow); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .tiles :global(.card) { display: flex; flex-direction: column; gap: 2px; }
  .big { font-size: 1.25rem; display: flex; align-items: center; gap: 6px; }
  h3 { margin: 0 0 8px; font-size: 0.95rem; }
  .sechead { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .sechead .section-title { margin: 0; }
  .charthead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; margin-bottom: 6px; }
  .charthead h3 { margin: 0; }
  .chartctl { display: flex; flex-wrap: wrap; gap: 6px; }
  .small-seg button { padding: 4px 10px; font-size: 0.8rem; }
  .legend { margin: 6px 0 0; font-size: 0.76rem; }
  .ico { font-weight: 700; }
  .ico.err { color: var(--err); }
  .ico.warn { color: var(--warn); }
  .tablewrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
  th, td { padding: 7px 7px; border-bottom: 1px solid var(--line); white-space: nowrap; text-align: left; }
  th { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ink-3); font-weight: 600; }
  .r { text-align: right; }
  tfoot td { font-weight: 700; border-bottom: 0; }
  tr.click { cursor: pointer; }
  tr.click:hover td { background: var(--surface-2); }
  .neg { color: var(--err); }
  .notes { display: flex; gap: 4px; }
  .pill { display: inline-flex; gap: 3px; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: 0.74rem; font-weight: 600; }
  .pill.err { background: var(--err-soft); color: var(--err); }
  .pill.warn { background: var(--warn-soft); color: var(--warn); }
  .pill.ok { background: var(--ok-soft); color: var(--ok); }
  .tablenote { margin: 0; padding: 8px 12px 12px; font-size: 0.76rem; }
  .issues { list-style: none; margin: 0; padding: 0; }
  .issues li { display: grid; grid-template-columns: 1.2rem 1fr auto; gap: 8px; align-items: start; padding: 10px 14px; border-bottom: 1px solid var(--line); }
  .issues li:last-child { border-bottom: 0; }
  .issues li.err { border-left: 4px solid var(--err); }
  .issues li.warn { border-left: 4px solid var(--warn); }
  .what { display: flex; flex-direction: column; gap: 2px; }
  .what .subtle { font-size: 0.78rem; }
  .amt { font-weight: 600; }
  .small { font-size: 0.78rem; margin: 0; }
  .otmap { list-style: none; margin: 8px 0 0; padding: 0; font-size: 0.82rem; }
  .otmap li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; padding: 6px 0; border-top: 1px solid var(--line); }
  .otmap strong { margin-left: auto; }
  .ktainfo { margin-bottom: 10px; line-height: 1.45; }
  .kta { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; }
  .kta li { display: flex; flex-direction: column; gap: 3px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .kta li:first-child { padding-top: 0; }
  .kta .subtle { font-size: 0.8rem; }
  .kta .pill { align-self: flex-start; }
  .estimate { display: flex; flex-direction: column; gap: 2px; margin-top: 4px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2, rgba(127, 127, 127, 0.08)); border: 1px dashed var(--line); }
  .spread { display: flex; justify-content: space-between; gap: 8px; }
  .link { border: 0; background: none; padding: 0; color: var(--brand-2); text-decoration: underline; font: inherit; cursor: pointer; }
</style>
