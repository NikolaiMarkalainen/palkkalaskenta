<script lang="ts">
  import { absenceLabel } from '../lib/absence'
  import { periodOf } from '../core/periods'
  import { pdfTextItems } from '../core/import/pdfText'
  import { importChanges, planShiftImport, printoutKey, verifyTotals, type ParsedFile, type ExistingShift, type PlannedRow, type RowStatus, type TotalCheck } from '../core/import/batch'
  import { parseVelho, type TotalKey } from '../core/import/tyovuorovelho'
  import { date, day, hm } from '../lib/format'
  import { app } from '../lib/state.svelte'
  import { getShiftsBetween, importShifts, requestPersistence } from '../storage'

  let { files, ondone, onclose }: { files: File[]; ondone: (firstDate?: string) => void; onclose: () => void } = $props()

  interface Loaded extends ParsedFile {
    file: File
    check: TotalCheck[]
  }

  let dialog: HTMLDialogElement
  let progress = $state('')
  let loaded = $state<Loaded[]>([])
  let failed = $state<{ name: string; error: string }[]>([])
  let rows = $state<PlannedRow[]>([])
  let existing: ExistingShift[] = []
  let done = $state(false)
  let saving = $state(false)
  let error = $state('')

  const addDays = (d: string, n: number) => {
    const [y, m, dd] = d.split('-').map(Number)
    const t = new Date(y, m - 1, dd + n)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  }

  async function load() {
    const ok: Loaded[] = []
    const bad: { name: string; error: string }[] = []
    for (const [i, file] of files.entries()) {
      progress = `Luetaan ${i + 1}/${files.length}: ${file.name}`
      try {
        const parsed = parseVelho(await pdfTextItems(await file.arrayBuffer()))
        ok.push({ name: file.name, file, parsed, check: verifyTotals(parsed) })
      } catch (e) {
        bad.push({ name: file.name, error: e instanceof Error ? e.message : 'PDF:n lukeminen epäonnistui.' })
      }
    }
    ok.sort((a, b) => a.parsed.period.start.localeCompare(b.parsed.period.start))
    if (ok.length) {
      const from = addDays(ok[0].parsed.period.start, -1)
      const to = addDays(ok.map((f) => f.parsed.period.end).sort().at(-1)!, 1)
      existing = await getShiftsBetween(from, to)
      rows = planShiftImport(ok, existing)
    }
    loaded = ok
    failed = bad
    done = true
  }

  $effect(() => {
    dialog.showModal()
    load()
    return () => dialog.close()
  })

  const labels: Record<TotalKey, string> = {
    total: 'Tunnit', normaali: 'Päivä', ilta: 'Ilta', yo: 'Yö', la: 'La', su: 'Su', suIlta: 'Su ilta', suYo: 'Su yö',
    erla: 'ErLa', erlaIlta: 'ErLa ilta', erlaYo: 'ErLa yö',
  }
  const allOk = (c: TotalCheck[]) => c.length > 0 && c.every((x) => x.ok)
  const chosen = $derived(rows.filter((r) => r.include))
  const removals = $derived(chosen.filter((r) => r.status === 'removed').length)
  const saveLabel = $derived(
    [chosen.length > removals ? `Tallenna ${chosen.length - removals} vuoroa` : '', removals ? `Poista ${removals} vuoroa` : '']
      .filter(Boolean).join(' · '),
  )
  const multi = $derived(loaded.length > 1)

  async function save() {
    if (!loaded.length || saving) return
    saving = true
    try {
      await importShifts({
        ...importChanges(rows, loaded, existing),
        files: loaded.map((f) => ({ file: f.file, periodId: periodOf(f.parsed.period.start, app.profile.payRhythm).id, contentKey: printoutKey(f.parsed), printed: f.parsed.printed })),
      })
      requestPersistence()
      ondone(chosen[0]?.date ?? loaded[0].parsed.shifts[0]?.date)
    } catch (e) {
      error = e instanceof Error ? e.message : 'Tallennus epäonnistui.'
      saving = false
    }
  }

  /** Tallessa oleva vuoro on uudemmasta tulosteesta (ei tehty) */
  const newerStored = (r: PlannedRow) => r.conflicts.some((c) => !!c.scheduled && !c.absence)

  const statusText: Record<RowStatus, string> = { new: 'Uusi', same: 'Jo tallennettu', overlap: 'Korvaa', superseded: 'Uudempi tuloste', removed: 'Poistuu' }
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="import-title">
  <div class="body">
    <header class="spread">
      <h2 id="import-title">{files.length > 1 ? `Tuo ${files.length} vuorotulostetta` : 'Tuo vuorotuloste'}</h2>
      <button type="button" class="x" aria-label="Sulje" onclick={() => dialog.close()}>✕</button>
    </header>

    {#if !done}
      <p class="muted">{progress || 'Luetaan…'}</p>
    {:else}
      {#each failed as f (f.name)}
        <p class="msg err"><strong>{f.name}</strong>: {f.error}</p>
      {/each}

      {#each loaded as f, fi (f.name + fi)}
        <div class="file">
          <div class="meta">
            <strong>{f.parsed.kind === 'suunniteltu' ? 'Suunnitellut' : 'Toteutuneet'} työvuorot {date(f.parsed.period.start)} – {date(f.parsed.period.end)}</strong>
            <span class="subtle">
              {#if multi}{f.name} · {/if}{f.parsed.shifts.length} vuoroa{#if f.parsed.skipped.length} · {f.parsed.skipped.length} merkintää ohitettu (esim. {f.parsed.skipped[0].text}){/if}
            </span>
          </div>
          {#if f.parsed.overtime.length || f.parsed.events.length}
            <div class="info">
              {#each f.parsed.overtime as o (o.date)}
                <span>Ylityö 50 % tulosteessa: {hm(o.hours)} h (jakso päättyy {date(o.date)})</span>
              {/each}
              {#each f.parsed.events as e, ei (ei)}<span class="subtle">{e}</span>{/each}
            </div>
          {/if}
          {#if f.check.length}
            <div class={['verify', allOk(f.check) ? 'ok' : 'warn']}>
              <strong>{allOk(f.check) ? `✓ Tuntijako täsmää tulosteen ${f.parsed.kind === 'suunniteltu' ? 'Yhteensä' : 'Maksuun'}-riviin` : '⚠ Tuntijako poikkeaa tulosteesta'}</strong>
              <div class="totals">
                {#each f.check as c (c.k)}
                  <span class={{ bad: !c.ok }}>{labels[c.k]} <b class="num">{hm(c.got)}</b>{#if !c.ok} (tuloste {hm(c.expected)}){/if}</span>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/each}

      {#if rows.length}
        <ul>
          {#each rows as r, i (r.date + r.start + r.file + r.status)}
            <li class={r.status}>
              <label>
                <input type="checkbox" bind:checked={rows[i].include} disabled={r.status === 'same' || (r.status === 'superseded' && !r.conflicts.length)} />
                <span class="when">
                  <strong>{day(r.date)}</strong>
                  <span class="num">{r.start}–{r.end}</span>
                </span>
                <span class="code subtle">{r.start === '00:00' && r.source === 'suunniteltu' ? 'jatkoa edelliselle päivälle · ' : ''}{r.code}{#if r.absence} · {absenceLabel(r.absence).toLowerCase()}{/if}{#if r.callIn} · hälytys {hm(r.callIn)} h{/if}</span>
                <span class="st">{r.status === 'superseded' && r.conflicts.length ? (newerStored(r) ? 'Uudempi tallessa' : 'Toteutunut tallessa') : statusText[r.status]}</span>
              </label>
              {#if r.status === 'overlap'}
                <span class="subtle conflict">Korvaa: {r.conflicts.map((c) => `${day(c.date)} ${c.start}–${c.end}`).join(', ')}</span>
              {:else if r.status === 'removed'}
                <span class="subtle conflict">Ei ole enää {r.include ? '' : 'tässä '}työvuorolistassa: {r.include ? 'poistetaan kalenterista. Poista valinta, jos haluat säilyttää vuoron.' : 'säilyy, ellet valitse riviä.'}</span>
              {:else if r.status === 'superseded'}
                <span class="subtle conflict">
                  {r.conflicts.length ? `${newerStored(r) ? 'Uudemman tulosteen' : 'Tehty'} vuoro on tallessa eri ajalla (${r.conflicts.map((c) => `${day(c.date)} ${c.start}–${c.end}`).join(', ')}). Valitse rivi, jos haluat korvata sen.` : `Toisessa tulosteessa on uudempi tai toteutunut aika, ei tuoda (${loaded[r.file].name})`}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}

      {#if error}<p class="msg err">{error}</p>{/if}

      {#if loaded.length}
        <p class="subtle">{multi ? 'Tulosteet tallennetaan' : 'Tuloste tallennetaan'} myös jaksojen tiedostoiksi tälle laitteelle.</p>
        <button class="btn primary" onclick={save} disabled={saving}>
          {saving ? 'Tallennetaan…' : saveLabel ? saveLabel : multi ? 'Tallenna vain tulosteet' : 'Tallenna vain tuloste'}
        </button>
      {/if}
    {/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(560px, 100vw);
    max-width: 100vw;
    max-height: 92vh;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: 20px 20px 0 0;
    background: var(--surface);
    color: var(--ink);
  }
  @media (min-width: 600px) { dialog { margin: auto; border-radius: 20px; } }
  dialog::backdrop { background: rgb(15 20 28 / 45%); }
  .body { display: flex; flex-direction: column; gap: 12px; padding: 18px 18px calc(18px + env(safe-area-inset-bottom)); }
  .x { border: 0; background: none; font-size: 1.1rem; width: 40px; height: 40px; cursor: pointer; color: var(--ink-2); }
  .file { display: flex; flex-direction: column; gap: 8px; }
  .meta { display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .info { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border-radius: var(--radius-sm); background: var(--surface-2); font-size: 0.85rem; }
  .verify { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: var(--radius-sm); font-size: 0.88rem; }
  .verify.ok { background: var(--ok-soft); color: var(--ok); }
  .verify.warn { background: var(--warn-soft); color: var(--warn); }
  .totals { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--ink-2); }
  .totals .bad { color: var(--err); }
  ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--radius-sm); }
  li { padding: 8px 12px; }
  li + li { border-top: 1px solid var(--line); }
  li.same, li.superseded:not(:has(input:enabled)) { opacity: 0.55; }
  label { display: grid; grid-template-columns: 24px 1fr auto auto; gap: 10px; align-items: center; cursor: pointer; }
  input { width: 18px; height: 18px; accent-color: var(--brand); }
  .when { display: flex; flex-direction: column; font-size: 0.9rem; }
  .code { font-size: 0.78rem; }
  .st { font-size: 0.75rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--ok-soft); color: var(--ok); }
  .same .st, .superseded .st { background: var(--surface-2); color: var(--ink-3); }
  .removed .when { text-decoration: line-through; }
  .removed .st { background: var(--err-soft); color: var(--err); }
  .overlap .st { background: var(--warn-soft); color: var(--warn); }
  .conflict { display: block; margin: 4px 0 0 34px; font-size: 0.78rem; }
  .msg.err { background: var(--err-soft); color: var(--err); padding: 10px 12px; border-radius: 8px; overflow-wrap: anywhere; }
  .btn:disabled { opacity: 0.5; }
</style>
