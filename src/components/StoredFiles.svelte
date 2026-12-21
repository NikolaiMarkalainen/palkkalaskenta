<script lang="ts">
  import { addFile, deleteFile, downloadFile, filesFor, openFile, type FileKind } from '../storage'
  import { date } from '../lib/format'

  let { periodId, kind, buttonLabel, primary = false }: { periodId: string; kind: FileKind; buttonLabel: string; primary?: boolean } = $props()

  const files = $derived(filesFor(periodId, kind))
  let input: HTMLInputElement
  let error = $state('')

  async function pick() {
    error = ''
    const list = Array.from(input.files ?? [])
    input.value = ''
    for (const f of list) {
      if (f.type && f.type !== 'application/pdf') {
        error = `${f.name}: vain PDF-tiedostot.`
        continue
      }
      await addFile(f, kind, periodId)
    }
  }

  async function remove(id: string, name: string) {
    if (confirm(`Poistetaanko ${name}? Tiedosto poistuu tältä laitteelta.`)) await deleteFile(id)
  }

  const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kt` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mt`)
</script>

<input bind:this={input} type="file" accept="application/pdf,.pdf" multiple hidden onchange={pick} />
<button class={['btn', { primary }]} onclick={() => input.click()}>{buttonLabel}</button>

{#if error}<p class="err">{error}</p>{/if}

{#if $files?.length}
  <ul>
    {#each $files as f (f.id)}
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5" /></svg>
        <button class="name" onclick={() => openFile(f.id)} title="Avaa">
          <strong>{f.name}</strong>
          <span class="subtle">{size(f.size)} · lisätty {date(f.addedAt.slice(0, 10))}</span>
        </button>
        <button class="dl" aria-label="Lataa {f.name}" title="Lataa" onclick={() => downloadFile(f.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
        </button>
        <button class="del" aria-label="Poista {f.name}" onclick={() => remove(f.id, f.name)}>✕</button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; grid-column: 1 / -1; }
  li {
    display: grid;
    grid-template-columns: 22px 1fr 40px 40px;
    align-items: center;
    gap: 8px;
    padding: 8px 6px 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }
  svg { width: 20px; height: 20px; fill: none; stroke: var(--err); stroke-width: 1.7; stroke-linejoin: round; }
  .name { display: flex; flex-direction: column; text-align: left; border: 0; background: none; padding: 0; cursor: pointer; min-width: 0; }
  .name strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.9rem; }
  .dl { width: 40px; height: 40px; border: 0; background: none; color: var(--ink-2); cursor: pointer; }
  .dl svg { stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .del { width: 40px; height: 40px; border: 0; background: none; color: var(--ink-3); cursor: pointer; }
  .err { grid-column: 1 / -1; color: var(--err); font-size: 0.85rem; }
</style>
