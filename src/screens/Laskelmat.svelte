<script lang="ts">
  import Card from '../components/Card.svelte'
  import { NotPayslipError, parsePayslip } from '../core/import/payslip'
  import { pdfTextItems } from '../core/import/pdfText'
  import { periodOf } from '../core/periods'
  import { date, money } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { deletePayslip, openFile, payslipsQuery, requestPersistence, savePayslip } from '../storage'

  const slips = payslipsQuery()
  let input: HTMLInputElement
  let busy = $state(false)
  let message = $state<{ tone: 'ok' | 'err'; text: string } | undefined>()

  async function pick() {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    busy = true
    message = undefined
    try {
      const parsed = parsePayslip(await pdfTextItems(await file.arrayBuffer()))
      const work = parsed.workPeriod?.start ?? parsed.payDate
      const id = await savePayslip(parsed, file, periodOf(work, app.profile.payRhythm).id)
      requestPersistence()
      message = { tone: 'ok', text: `Laskelma ${date(parsed.payDate)} luettu: ${parsed.lines.length} erää, brutto ${money(parsed.gross)}.` }
      ui.payslipId = id
      go('tarkistus')
    } catch (e) {
      message = {
        tone: 'err',
        text: e instanceof NotPayslipError ? e.message : `PDF:n lukeminen epäonnistui: ${e instanceof Error ? e.message : e}`,
      }
    } finally {
      busy = false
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
        <h2>Tuo palkkalaskelma</h2>
        <p class="muted">
          Valitse laskelman PDF. Sovellus lukee palkkaerät (tunnit, lisät, ylityön ja vähennykset) ja vertaa niitä
          vuoroista laskettuun palkkaan. Nimeä, henkilötunnusta tai osoitetta ei tallenneta erikseen.
        </p>
      </div>
      <button class="btn primary block" disabled={busy} onclick={() => input.click()}>
        {busy ? 'Luetaan…' : 'Valitse laskelma (PDF)'}
      </button>
      <input bind:this={input} type="file" accept="application/pdf,.pdf" hidden onchange={pick} />
      {#if message}<p class={['msg', message.tone]} role="status">{message.text}</p>{/if}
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
  .msg { font-size: 0.9rem; padding: 10px 12px; border-radius: var(--radius-sm); }
  .msg.ok { background: var(--ok-soft); color: var(--ok); }
  .msg.err { background: var(--err-soft); color: var(--err); }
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
