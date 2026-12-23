<script lang="ts">
  import Card from '../components/Card.svelte'
  import PayShifts from '../components/PayShifts.svelte'
  import PredictedSlip from '../components/PredictedSlip.svelte'
  import StatusBadge from '../components/StatusBadge.svelte'
  import { predictPayslip } from '../core/forecast'
  import { upcomingPayDates } from '../core/schedule'
  import { checkPay } from '../core/check'
  import { dedupeByPayDate } from '../core/import/batch'
  import { NotPayslipError, parsePayslip, type ParsedPayslip } from '../core/import/payslip'
  import { pdfTextItems } from '../core/import/pdfText'
  import { periodOf, todayIso } from '../core/periods'
  import { date, money } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { deletePayslip, downloadFile, openFile, payslipsQuery, requestPersistence, savePayslip, shiftsBetween } from '../storage'

  const slips = payslipsQuery()
  const allShifts = shiftsBetween('0000-01-01', '9999-12-31')

  // Jokaiselle laskelmalle tarkistuksen tila (sama laskenta kuin Tarkistus-näkymässä)
  const rows = $derived(
    ($slips ?? []).map((s) => {
      const c = checkPay(s.payDate, app.profile, $allShifts ?? [], s.parsed).comparison
      const hasShifts = !!c && c.expectedGross > 0
      return { s, c, hasShifts }
    }),
  )
  const years = $derived([...new Set(rows.map((r) => r.s.payDate.slice(0, 4)))].sort().reverse())
  const yearTotals = (y: string) => {
    const list = rows.filter((r) => r.s.payDate.startsWith(y))
    return { gross: list.reduce((a, r) => a + r.s.parsed.gross, 0), net: list.reduce((a, r) => a + r.s.parsed.net, 0), n: list.length }
  }
  const MONTHS = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu']
  const dayOf = (iso: string) => Number(iso.slice(8, 10))
  const monOf = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]
  const short = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`

  // Tulevat maksut: kolme seuraavaa maksupäivää, joille ei ole laskelmaa
  const upcoming = $derived(upcomingPayDates(todayIso(), app.profile.payRhythm, ($slips ?? []).map((s) => s.payDate)))
  const fDate = $derived(upcoming.includes(ui.forecastDate) ? ui.forecastDate : upcoming[0])
  const prediction = $derived.by(() => {
    if (!fDate) return undefined
    try {
      return predictPayslip(fDate, app.profile, $allShifts ?? [], ($slips ?? []).map((s) => s.parsed))
    } catch {
      return undefined
    }
  })

  let dragging = $state(false)
  function drop(e: DragEvent) {
    e.preventDefault()
    dragging = false
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (files.length) handle(files)
  }
  let input: HTMLInputElement
  let busy = $state(false)
  let progress = $state('')
  interface Result {
    name: string
    ok: boolean
    text: string
  }
  let results = $state<Result[]>([])

  async function pick() {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length) await handle(files)
  }

  async function handle(files: File[]) {
    if (busy) return
    busy = true
    results = []

    // 1) Luetaan kaikki; virheellinen tiedosto ei estä muita
    const parsed: { file: File; payDate: string; slip: ParsedPayslip }[] = []
    const out: Result[] = []
    for (const [i, file] of files.entries()) {
      progress = `Luetaan ${i + 1}/${files.length}: ${file.name}`
      try {
        const slip = parsePayslip(await pdfTextItems(await file.arrayBuffer()))
        parsed.push({ file, payDate: slip.payDate, slip })
      } catch (e) {
        out.push({
          name: file.name,
          ok: false,
          text: e instanceof NotPayslipError ? e.message : `Lukeminen epäonnistui: ${e instanceof Error ? e.message : e}`,
        })
      }
    }

    // 2) Sama maksupäivä useaan kertaan → viimeinen valittu
    const { keep, dropped } = dedupeByPayDate(parsed)
    for (const d of dropped) out.push({ name: d.file.name, ok: false, text: `Ohitettu: sama maksupäivä ${date(d.payDate)} kuin toisessa valitussa tiedostossa.` })

    // 3) Tallennetaan
    let lastId = ''
    for (const [i, { file, slip }] of keep.entries()) {
      progress = `Tallennetaan ${i + 1}/${keep.length}`
      const work = slip.workPeriod?.start ?? slip.payDate
      const replaced = ($slips ?? []).some((x) => x.payDate === slip.payDate)
      lastId = await savePayslip(slip, file, periodOf(work, app.profile.payRhythm).id)
      out.push({
        name: file.name,
        ok: true,
        text: `Maksu ${date(slip.payDate)}: ${slip.lines.length} erää, brutto ${money(slip.gross)}${replaced ? ' (korvasi aiemman)' : ''}`,
      })
    }
    if (keep.length) requestPersistence()

    results = out.sort((a, b) => Number(a.ok) - Number(b.ok))
    busy = false
    progress = ''
    // Yksi onnistunut laskelma → suoraan tarkistukseen
    if (files.length === 1 && lastId) {
      ui.payslipId = lastId
      go('tarkistus')
    }
  }

  function open(id: string) {
    ui.payslipId = id
    go('tarkistus')
  }

  async function remove(id: string, payDate: string) {
    if (!confirm(`Poistetaanko laskelma ${date(payDate)} ja sen PDF tältä laitteelta?`)) return
    await deletePayslip(id)
  }
</script>

<div class="stack">
  <Card pad={false}>
    <button
      class={['drop', { dragging, busy }]}
      disabled={busy}
      onclick={() => input.click()}
      ondragover={(e) => { e.preventDefault(); dragging = true }}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
    >
      <span class="dropicon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7zM14 3v5h5M13 18v-6M10 15l3-3 3 3" /></svg>
      </span>
      <span class="droptext">
        <strong>{busy ? progress || 'Luetaan…' : 'Tuo palkkalaskelmia'}</strong>
        <span class="subtle">{busy ? 'Hetki…' : 'Maventa-palkkalaskelma (PDF) · yksi tai useampi'}</span>
      </span>
      {#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
    </button>
    <p class="privacy subtle">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>
      Luetaan vain tällä laitteella. Nimeä, henkilötunnusta tai osoitetta ei tallenneta erikseen.
    </p>
    <p class="formats subtle">
      <strong>Tuetut tiedostot:</strong> Maventan palkkalaskelma PDF-tiedostona (palkkalajikoodit, esim. 11005 tasopalkka).
      Muiden palkanlaskentajärjestelmien laskelmia ei vielä tunnisteta. Vuorot tuodaan erikseen Vuorot-sivulla (TyövuoroVelho).
    </p>
    <input bind:this={input} type="file" accept="application/pdf,.pdf" multiple hidden onchange={pick} />
    {#if results.length}
      <ul class="results" role="status">
        {#each results as r, i (i)}
          <li class={r.ok ? 'ok' : 'err'}>
            <span class="ico" aria-hidden="true">{r.ok ? '✓' : '✕'}</span>
            <span class="rt"><strong>{r.name}</strong><span class="subtle">{r.text}</span></span>
          </li>
        {/each}
      </ul>
    {/if}
  </Card>

  {#if upcoming.length}
    <div class="yearhead">
      <h2 class="section-title">Tulevat maksut · ennuste</h2>
    </div>
    <div class="chips" role="tablist" aria-label="Maksupäivä">
      {#each upcoming as d (d)}
        <button role="tab" aria-selected={d === fDate} class={{ on: d === fDate }} onclick={() => (ui.forecastDate = d)}>
          <span class="num">{short(d)}</span>
        </button>
      {/each}
    </div>
    {#if prediction}
      <div class="side">
        <Card pad={false}><PredictedSlip slip={prediction} /></Card>
        <Card><PayShifts schedule={prediction.schedule} shifts={$allShifts ?? []} /></Card>
      </div>
    {:else}
      <Card><p class="muted">Ennustetta ei voi laskea tälle päivälle (TES-taulukossa ei ole palkkaa).</p></Card>
    {/if}
  {/if}

  {#if rows.length}
    {#each years as y (y)}
      <div class="yearhead">
        <h2 class="section-title">{y}</h2>
        <span class="subtle num">{yearTotals(y).n} kpl · brutto {money(yearTotals(y).gross)}</span>
      </div>
      <Card pad={false}>
        <ul class="list">
          {#each rows.filter((r) => r.s.payDate.startsWith(y)) as { s, c, hasShifts } (s.id)}
            <li>
              <button class="main" onclick={() => open(s.id)}>
                <span class="datetile" aria-hidden="true">
                  <span class="d num">{dayOf(s.payDate)}</span>
                  <span class="m">{monOf(s.payDate)}</span>
                </span>
                <span class="info">
                  <strong>Maksu {date(s.payDate)}</strong>
                  {#if s.parsed.workPeriod}
                    <span class="subtle">Työaika {short(s.parsed.workPeriod.start)}–{short(s.parsed.workPeriod.end)}</span>
                  {/if}
                  <span class="badge">
                    {#if c && hasShifts}
                      <StatusBadge status={c.status} label={c.status === 'ok' ? 'Kunnossa' : `${c.counts.warn + c.counts.err} huomiota`} />
                    {:else}
                      <StatusBadge status="pending" label="Ei vuoroja vertailuun" />
                    {/if}
                  </span>
                </span>
                <span class="sums">
                  <strong class="num">{money(s.parsed.gross)}</strong>
                  <span class="subtle num">netto {money(s.parsed.net)}</span>
                </span>
                <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </button>
              <div class="actions">
                {#if s.fileId}
                  <button class="iconbtn" onclick={() => openFile(s.fileId!)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5" /></svg>Avaa PDF
                  </button>
                  <button class="iconbtn" onclick={() => downloadFile(s.fileId!)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>Lataa
                  </button>
                {/if}
                <button class="iconbtn danger" onclick={() => remove(s.id, s.payDate)} aria-label="Poista laskelma {date(s.payDate)}">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>Poista
                </button>
              </div>
            </li>
          {/each}
        </ul>
      </Card>
    {/each}
  {:else}
    <Card>
      <div class="empty">
        <strong>Ei vielä laskelmia</strong>
        <span class="subtle">Tuo ensimmäinen laskelma yllä. Sovellus lukee palkkaerät ja vertaa niitä vuoroista laskettuun palkkaan.</span>
      </div>
    </Card>
  {/if}
</div>

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

  .drop {
    display: flex;
    align-items: center;
    gap: 14px;
    width: calc(100% - 24px);
    margin: 12px 12px 0;
    padding: 18px 16px;
    border: 2px dashed color-mix(in srgb, var(--brand) 45%, var(--line));
    border-radius: var(--radius);
    background: var(--brand-soft);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s, transform 0.1s;
  }
  .drop:hover, .drop.dragging { border-color: var(--brand); background: color-mix(in srgb, var(--brand) 14%, var(--surface)); }
  .drop:active { transform: scale(0.99); }
  .drop.busy { cursor: progress; }
  .dropicon {
    display: grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: var(--brand);
    color: var(--surface);
  }
  .dropicon svg { width: 24px; height: 24px; }
  .droptext { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .droptext strong { font-size: 1.02rem; }
  .spinner { width: 20px; height: 20px; border-radius: 50%; border: 2.5px solid var(--line); border-top-color: var(--brand); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .privacy { display: flex; align-items: center; gap: 6px; padding: 10px 16px 14px; font-size: 0.78rem; }
  .privacy svg { width: 14px; height: 14px; flex: none; }

  .results { list-style: none; margin: 0; padding: 0 12px 12px; display: flex; flex-direction: column; gap: 6px; }
  .results li { display: grid; grid-template-columns: 22px 1fr; gap: 8px; align-items: start; padding: 9px 11px; border-radius: var(--radius-sm); font-size: 0.86rem; }
  .results .ico { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; font-size: 0.72rem; font-weight: 800; color: var(--surface); }
  .results .rt { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .results li.ok { background: var(--ok-soft); }
  .results li.ok .ico { background: var(--ok); }
  .results li.err { background: var(--err-soft); }
  .results li.err .ico { background: var(--err); }

  .yearhead { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 4px; }
  .yearhead .subtle { font-size: 0.78rem; }

  .list { list-style: none; margin: 0; padding: 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .main {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto 16px;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 14px 14px 8px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .main:hover { background: var(--surface-2); }
  .datetile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 52px;
    border-radius: 11px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    line-height: 1;
  }
  .datetile .d { font-size: 1.3rem; font-weight: 800; }
  .datetile .m { margin-top: 3px; font-size: 0.66rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ink-3); }
  .info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .info strong { font-size: 0.98rem; }
  .badge { margin-top: 4px; }
  .sums { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
  .sums strong { font-size: 1.05rem; }
  .chev { width: 16px; height: 16px; color: var(--ink-3); }

  .actions { display: flex; gap: 6px; padding: 0 14px 12px 74px; }
  .iconbtn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    font-size: 0.78rem;
    font-weight: 650;
    color: var(--ink-2);
    cursor: pointer;
  }
  .iconbtn svg { width: 14px; height: 14px; }
  .iconbtn:hover { border-color: var(--brand); color: var(--brand); }
  .iconbtn.danger:hover { border-color: var(--err); color: var(--err); }

  .side { display: grid; gap: 12px; }
  .chips { display: flex; gap: 6px; }
  .chips button {
    flex: 1; min-height: 36px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface);
    font-weight: 700; font-size: 0.88rem; color: var(--ink-2); cursor: pointer;
  }
  .chips button.on { background: var(--brand); border-color: var(--brand); color: var(--surface); }
  .empty { display: flex; flex-direction: column; gap: 4px; text-align: center; padding: 12px 4px; }

  @media (max-width: 420px) {
    .main { grid-template-columns: auto minmax(0, 1fr) auto; }
    .chev { display: none; }
    .actions { padding-left: 74px; }
  }
  .formats { margin: 0; font-size: 0.8rem; line-height: 1.45; }
</style>
