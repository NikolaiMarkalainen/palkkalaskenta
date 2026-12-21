<script lang="ts">
  import { periodOf } from '../core/periods'
  import { shiftMinutes, splitShift } from '../core/shiftHours'
  import { pdfTextItems } from '../core/import/pdfText'
  import { parseVelho, type ImportedShift, type TotalKey, type VelhoImport } from '../core/import/tyovuorovelho'
  import { date, day, hm } from '../lib/format'
  import { app } from '../lib/state.svelte'
  import { getShiftsBetween, importShifts, requestPersistence, type StoredShift } from '../storage'

  let { file, ondone, onclose }: { file: File; ondone: (firstDate?: string) => void; onclose: () => void } = $props()

  type Status = 'new' | 'same' | 'overlap'
  interface Row extends ImportedShift {
    status: Status
    conflicts: StoredShift[]
    include: boolean
  }

  let dialog: HTMLDialogElement
  let error = $state('')
  let parsed = $state<VelhoImport | undefined>()
  let rows = $state<Row[]>([])
  let saving = $state(false)

  const addDays = (d: string, n: number) => {
    const [y, m, dd] = d.split('-').map(Number)
    const t = new Date(y, m - 1, dd + n)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  }
  /** Vuoron aikaväli minuutteina (vertailukelpoinen eri päivien välillä) */
  const interval = (s: { date: string; start: string; end: string }) => {
    const [y, m, d] = s.date.split('-').map(Number)
    const base = Date.UTC(y, m - 1, d) / 60000
    const [h, mi] = s.start.split(':').map(Number)
    const a = base + h * 60 + mi
    return [a, a + shiftMinutes(s.start, s.end)]
  }

  async function load() {
    try {
      const r = parseVelho(await pdfTextItems(await file.arrayBuffer()))
      const existing = await getShiftsBetween(addDays(r.period.start, -1), addDays(r.period.end, 1))
      rows = r.shifts.map((s) => {
        const [a, b] = interval(s)
        const conflicts = existing.filter((e) => {
          const [c, d] = interval(e)
          return a < d && c < b
        })
        const same = conflicts.some((e) => e.date === s.date && e.start === s.start && e.end === s.end)
        const status: Status = same ? 'same' : conflicts.length ? 'overlap' : 'new'
        return { ...s, status, conflicts: same ? [] : conflicts, include: status !== 'same' }
      })
      parsed = r
    } catch (e) {
      error = e instanceof Error ? e.message : 'PDF:n lukeminen epäonnistui.'
    }
  }

  $effect(() => {
    dialog.showModal()
    load()
    return () => dialog.close()
  })

  // Tarkistus: tuotujen vuorojen tuntijako vs. tulosteen Maksuun-rivi
  const labels: Record<TotalKey, string> = {
    total: 'Tunnit', normaali: 'Päivä', ilta: 'Ilta', yo: 'Yö', la: 'La', su: 'Su', suIlta: 'Su ilta', suYo: 'Su yö',
    erla: 'ErLa', erlaIlta: 'ErLa ilta', erlaYo: 'ErLa yö',
  }
  const check = $derived.by(() => {
    if (!parsed) return []
    const all = parsed.shifts.map((s) => splitShift(s))
    return (Object.entries(parsed.totals) as [TotalKey, number][]).map(([k, expected]) => {
      const got = all.reduce((a, r) => a + (k === 'total' ? r.total : (r.hours[k] ?? 0)), 0)
      return { k, label: labels[k], expected, got, ok: Math.abs(got - expected) < 0.01 }
    })
  })
  const allOk = $derived(check.length > 0 && check.every((c) => c.ok))
  const chosen = $derived(rows.filter((r) => r.include))

  async function save() {
    if (!parsed || saving) return
    saving = true
    try {
      await importShifts({
        add: chosen.map(({ date, start, end, code }) => ({ date, start, end, code })),
        remove: [...new Set(chosen.flatMap((r) => r.conflicts.map((c) => c.id)))],
        file: { file, periodId: periodOf(parsed.period.start, app.profile.payRhythm).id },
      })
      requestPersistence()
      ondone(chosen[0]?.date ?? parsed.shifts[0]?.date)
    } catch (e) {
      error = e instanceof Error ? e.message : 'Tallennus epäonnistui.'
      saving = false
    }
  }

  const statusText: Record<Status, string> = { new: 'Uusi', same: 'Jo tallennettu', overlap: 'Korvaa' }
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="import-title">
  <div class="body">
    <header class="spread">
      <h2 id="import-title">Tuo vuorotuloste</h2>
      <button type="button" class="x" aria-label="Sulje" onclick={() => dialog.close()}>✕</button>
    </header>

    {#if error}
      <p class="msg err">{error}</p>
    {:else if !parsed}
      <p class="muted">Luetaan {file.name}…</p>
    {:else}
      <div class="meta">
        <strong>{date(parsed.period.start)} – {date(parsed.period.end)}</strong>
        <span class="subtle">{parsed.shifts.length} vuoroa tulosteessa{#if parsed.skipped.length} · {parsed.skipped.length} merkintää ohitettu (esim. {parsed.skipped[0].text}){/if}</span>
      </div>

      {#if check.length}
        <div class={['verify', allOk ? 'ok' : 'warn']}>
          <strong>{allOk ? '✓ Tuntijako täsmää tulosteen Maksuun-riviin' : '⚠ Tuntijako poikkeaa tulosteesta'}</strong>
          <div class="totals">
            {#each check as c (c.k)}
              <span class={{ bad: !c.ok }}>{c.label} <b class="num">{hm(c.got)}</b>{#if !c.ok} (tuloste {hm(c.expected)}){/if}</span>
            {/each}
          </div>
        </div>
      {/if}

      <ul>
        {#each rows as r, i (r.date + r.start)}
          <li class={r.status}>
            <label>
              <input type="checkbox" bind:checked={rows[i].include} disabled={r.status === 'same'} />
              <span class="when">
                <strong>{day(r.date)}</strong>
                <span class="num">{r.start}–{r.end}</span>
              </span>
              <span class="code subtle">{r.code}{#if r.source === 'suunniteltu'} · suunniteltu{/if}</span>
              <span class="st">{statusText[r.status]}</span>
            </label>
            {#if r.status === 'overlap'}
              <span class="subtle conflict">Korvaa: {r.conflicts.map((c) => `${day(c.date)} ${c.start}–${c.end}`).join(', ')}</span>
            {/if}
          </li>
        {/each}
      </ul>

      <p class="subtle">Tuloste tallennetaan myös jakson tiedostoksi tälle laitteelle.</p>

      <button class="btn primary" onclick={save} disabled={saving || (!chosen.length && rows.length > 0)}>
        {saving ? 'Tallennetaan…' : chosen.length ? `Tallenna ${chosen.length} vuoroa` : 'Tallenna tuloste'}
      </button>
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
  .meta { display: flex; flex-direction: column; }
  .verify { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: var(--radius-sm); font-size: 0.88rem; }
  .verify.ok { background: var(--ok-soft); color: var(--ok); }
  .verify.warn { background: var(--warn-soft); color: var(--warn); }
  .totals { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--ink-2); }
  .totals .bad { color: var(--err); }
  ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--radius-sm); }
  li { padding: 8px 12px; }
  li + li { border-top: 1px solid var(--line); }
  li.same { opacity: 0.55; }
  label { display: grid; grid-template-columns: 24px 1fr auto auto; gap: 10px; align-items: center; cursor: pointer; }
  input { width: 18px; height: 18px; accent-color: var(--brand); }
  .when { display: flex; flex-direction: column; font-size: 0.9rem; }
  .code { font-size: 0.78rem; }
  .st { font-size: 0.75rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--ok-soft); color: var(--ok); }
  .same .st { background: var(--surface-2); color: var(--ink-3); }
  .overlap .st { background: var(--warn-soft); color: var(--warn); }
  .conflict { display: block; margin: 4px 0 0 34px; font-size: 0.78rem; }
  .msg.err { background: var(--err-soft); color: var(--err); padding: 10px 12px; border-radius: 8px; }
  .btn:disabled { opacity: 0.5; }
</style>
