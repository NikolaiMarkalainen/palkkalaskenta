<script lang="ts">
  // Tähän maksuun liittyvät tallennetut alkuperäiset tiedostot: laskelman PDF ja jaksojen vuorotulosteet.
  import { addDays } from '../core/expected'
  import { periodOf, type PayRhythm } from '../core/periods'
  import type { Range } from '../core/schedule'
  import { date } from '../lib/format'
  import { downloadFile, fileInfoQuery, openFile } from '../storage'

  let { payslipFileId, range, rhythm }: { payslipFileId?: string; range: Range; rhythm: PayRhythm } = $props()

  // Kaikki palkanmaksujaksot, joihin maksun työaika (ja ylityöjakso) osuu
  const periodIds = $derived.by(() => {
    const ids = new Set<string>()
    for (let d = range.start; d <= range.end; d = addDays(d, 1)) ids.add(periodOf(d, rhythm).id)
    return [...ids]
  })
  const files = $derived(fileInfoQuery(payslipFileId ? [payslipFileId] : [], periodIds, 'shiftlist'))
  const sorted = $derived(
    [...($files ?? [])].sort((a, b) => (a.id === payslipFileId ? -1 : b.id === payslipFileId ? 1 : (a.periodId ?? '').localeCompare(b.periodId ?? ''))),
  )
  const kindLabel = (f: { id: string; kind: string; periodId?: string }) => {
    if (f.id === payslipFileId || f.kind === 'payslip') return 'Palkkalaskelma'
    if (!f.periodId) return 'Vuorotuloste'
    const [y, m, h] = f.periodId.split('-')
    const p = periodOf(`${y}-${m}-${h === 'b' ? '16' : '01'}`, rhythm)
    return `Vuorotuloste ${date(p.start).slice(0, -4)}–${date(p.end)}`
  }
  const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kt` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mt`)
</script>

<section>
  <h3>Lähetetyt tiedostot</h3>
  {#if sorted.length}
    <ul>
      {#each sorted as f (f.id)}
        <li>
          <svg class="doc" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5" /></svg>
          <span class="meta">
            <span class="kind">{kindLabel(f)}</span>
            <strong title={f.name}>{f.name}</strong>
            <span class="subtle">{size(f.size)} · lisätty {date(f.addedAt.slice(0, 10))}</span>
          </span>
          <span class="btns">
            <button class="pill" onclick={() => openFile(f.id)}>Avaa</button>
            <button class="pill" onclick={() => downloadFile(f.id)} aria-label="Lataa {f.name}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>Lataa
            </button>
          </span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="subtle">Tähän maksuun ei ole tallennettu PDF-tiedostoja tällä laitteella.</p>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 10px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li {
    display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 10px;
    padding: 9px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface-2);
  }
  svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .doc { width: 20px; height: 20px; color: var(--err); stroke-width: 1.7; }
  .meta { display: flex; flex-direction: column; min-width: 0; }
  .kind { font-size: 0.68rem; font-weight: 750; letter-spacing: 0.05em; text-transform: uppercase; color: var(--brand); }
  .meta strong { font-size: 0.88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .btns { display: flex; gap: 6px; }
  .pill {
    display: inline-flex; align-items: center; gap: 4px; padding: 6px 11px; border: 1px solid var(--line); border-radius: 999px;
    background: var(--surface); font-size: 0.8rem; font-weight: 650; color: var(--ink-2); cursor: pointer;
  }
  .pill svg { width: 14px; height: 14px; }
  .pill:hover { border-color: var(--brand); color: var(--brand); }
  @media (max-width: 420px) {
    li { grid-template-columns: 22px minmax(0, 1fr); }
    .btns { grid-column: 2; }
  }
</style>
