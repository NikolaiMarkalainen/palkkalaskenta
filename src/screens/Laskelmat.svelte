<script lang="ts">
  import Card from '../components/Card.svelte'
  import { dedupeByPayDate } from '../core/import/batch'
  import { NotPayslipError, parsePayslip, type ParsedPayslip } from '../core/import/payslip'
  import { pdfTextItems } from '../core/import/pdfText'
  import { periodOf } from '../core/periods'
  import { date, money } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { deletePayslip, openFile, payslipsQuery, requestPersistence, savePayslip } from '../storage'

  const slips = payslipsQuery()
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
    if (!files.length) return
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
  <Card>
    <div class="stack">
      <div>
        <h2>Tuo palkkalaskelmia</h2>
        <p class="muted">
          Valitse yksi tai useampi laskelma-PDF kerralla. Sovellus lukee palkkaerät (tunnit, lisät, ylityön ja vähennykset) ja vertaa niitä
          vuoroista laskettuun palkkaan. Nimeä, henkilötunnusta tai osoitetta ei tallenneta erikseen.
        </p>
      </div>
      <button class="btn primary block" disabled={busy} onclick={() => input.click()}>
        {busy ? progress || 'Luetaan…' : 'Valitse laskelmat (PDF)'}
      </button>
      <input bind:this={input} type="file" accept="application/pdf,.pdf" multiple hidden onchange={pick} />
      {#if results.length}
        <ul class="results" role="status">
          {#each results as r, i (i)}
            <li class={r.ok ? 'ok' : 'err'}>
              <span aria-hidden="true">{r.ok ? '✓' : '✕'}</span>
              <span><strong>{r.name}</strong><span class="subtle">{r.text}</span></span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </Card>

  <h2 class="section-title">Tallennetut laskelmat</h2>
  {#if $slips?.length}
    <Card pad={false}>
      <ul class="list">
        {#each $slips as s (s.id)}
          <li>
            <button class="main" onclick={() => open(s.id)}>
              <div>
                <strong>Maksu {date(s.payDate)}</strong>
                {#if s.parsed.workPeriod}
                  <span class="subtle">Työaika {date(s.parsed.workPeriod.start)} – {date(s.parsed.workPeriod.end)}</span>
                {/if}
              </div>
              <div class="right">
                <strong class="num">{money(s.parsed.gross)}</strong>
                <span class="subtle num">netto {money(s.parsed.net)}</span>
              </div>
            </button>
            <div class="actions">
              {#if s.fileId}<button class="link" onclick={() => openFile(s.fileId!)}>Avaa PDF</button>{/if}
              <button class="link danger" onclick={() => remove(s.id, s.payDate)}>Poista</button>
            </div>
          </li>
        {/each}
      </ul>
    </Card>
  {:else}
    <Card><p class="muted">Ei vielä laskelmia. Tuo ensimmäinen yllä.</p></Card>
  {/if}
</div>

<style>
  .results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .results li { display: grid; grid-template-columns: 18px 1fr; gap: 8px; padding: 8px 10px; border-radius: var(--radius-sm); font-size: 0.88rem; }
  .results li > span:last-child { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .results li.ok { background: var(--ok-soft); }
  .results li.ok > span:first-child { color: var(--ok); font-weight: 800; }
  .results li.err { background: var(--err-soft); }
  .results li.err > span:first-child { color: var(--err); font-weight: 800; }
  .list { list-style: none; margin: 0; padding: 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .main {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 14px 16px 6px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .main > div { display: flex; flex-direction: column; gap: 2px; }
  .right { align-items: flex-end; }
  .actions { display: flex; gap: 16px; padding: 0 16px 12px; }
  .link { border: 0; background: none; padding: 0; font-size: 0.85rem; font-weight: 650; color: var(--brand); cursor: pointer; }
  .link.danger { color: var(--err); }
</style>
