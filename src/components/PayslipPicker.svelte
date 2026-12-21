<script lang="ts">
  // Laskelman valinta: kortti, jossa maksupäivä, työaika, brutto ja tila; ‹ › selaa, avautuva lista näyttää kaikki.
  import type { Status } from '../lib/types'
  import { date, money } from '../lib/format'
  import StatusBadge from './StatusBadge.svelte'

  export interface PickerItem {
    id: string
    payDate: string
    work?: { start: string; end: string }
    gross: number
    status: Status
    issues: number
  }

  let { items, selected, onselect }: { items: PickerItem[]; selected?: string; onselect: (id: string) => void } = $props()

  let open = $state(false)
  let root = $state<HTMLDivElement>()
  const idx = $derived(Math.max(0, items.findIndex((i) => i.id === selected)))
  const cur = $derived(items[idx])

  const MONTHS = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu']
  const short = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`
  const label = (i: PickerItem) => (i.status === 'ok' ? 'Kunnossa' : i.status === 'pending' ? 'Ei vuoroja' : `${i.issues} huomiota`)

  // Lista on uusin ensin: "edellinen" = vanhempi = idx + 1
  function step(n: number) {
    const t = items[idx + n]
    if (t) onselect(t.id)
  }
  function choose(id: string) {
    onselect(id)
    open = false
  }
  function outside(e: MouseEvent) {
    if (open && root && !root.contains(e.target as Node)) open = false
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') open = false
  }
</script>

<svelte:window onclick={outside} onkeydown={key} />

{#if cur}
  <div class="picker" bind:this={root}>
    <div class="bar">
      <button class="nav" aria-label="Vanhempi laskelma" disabled={idx >= items.length - 1} onclick={() => step(1)}>‹</button>
      <button class="current" aria-haspopup="listbox" aria-expanded={open} onclick={() => (open = !open)}>
        <span class="tile" aria-hidden="true">
          <span class="d num">{Number(cur.payDate.slice(8, 10))}</span>
          <span class="m">{MONTHS[Number(cur.payDate.slice(5, 7)) - 1]}</span>
        </span>
        <span class="txt">
          <span class="over subtle">Laskelma {idx + 1}/{items.length}</span>
          <strong>Maksu {date(cur.payDate)}</strong>
          {#if cur.work}<span class="subtle">Työaika {short(cur.work.start)}–{short(cur.work.end)}</span>{/if}
        </span>
        <svg class={['chev', { up: open }]} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <button class="nav" aria-label="Uudempi laskelma" disabled={idx <= 0} onclick={() => step(-1)}>›</button>
    </div>

    {#if open}
      <ul class="menu" role="listbox" aria-label="Laskelmat">
        {#each items as i (i.id)}
          <li role="option" aria-selected={i.id === cur.id}>
            <button class={{ on: i.id === cur.id }} onclick={() => choose(i.id)}>
              <span class="mdate">
                <strong>{date(i.payDate)}</strong>
                {#if i.work}<span class="subtle">{short(i.work.start)}–{short(i.work.end)}</span>{/if}
              </span>
              <StatusBadge status={i.status} label={label(i)} />
              <span class="num gross">{money(i.gross)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .picker { position: relative; }
  .bar { display: grid; grid-template-columns: 40px minmax(0, 1fr) 40px; gap: 8px; align-items: center; }
  .nav {
    width: 40px; height: 40px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface);
    font-size: 1.3rem; line-height: 1; cursor: pointer;
  }
  .nav:disabled { opacity: 0.35; cursor: default; }
  .current {
    display: grid; grid-template-columns: auto minmax(0, 1fr) 18px; align-items: center; gap: 12px;
    width: 100%; padding: 10px 14px 10px 10px; border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface); box-shadow: var(--shadow); text-align: left; cursor: pointer;
    transition: border-color 0.15s;
  }
  .current:hover, .current[aria-expanded='true'] { border-color: var(--brand); }
  .tile {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    width: 44px; height: 48px; border-radius: 10px; background: var(--brand-soft); color: var(--brand); line-height: 1;
  }
  .tile .d { font-size: 1.2rem; font-weight: 800; }
  .tile .m { margin-top: 3px; font-size: 0.62rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
  .txt { display: flex; flex-direction: column; min-width: 0; }
  .txt .over { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 650; }
  .txt strong { font-size: 1rem; }
  .chev { width: 18px; height: 18px; color: var(--ink-3); transition: transform 0.15s; }
  .chev.up { transform: rotate(180deg); }

  .menu {
    position: absolute; z-index: 20; top: calc(100% + 6px); left: 48px; right: 48px;
    max-height: 320px; overflow: auto; list-style: none; margin: 0; padding: 6px;
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
    box-shadow: 0 10px 30px rgb(0 0 0 / 18%);
  }
  .menu button {
    display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 10px; align-items: center;
    width: 100%; padding: 9px 10px; border: 0; border-radius: var(--radius-sm); background: none; text-align: left; cursor: pointer;
  }
  .menu button:hover { background: var(--surface-2); }
  .menu button.on { background: var(--brand-soft); }
  .mdate { display: flex; flex-direction: column; min-width: 0; }
  .mdate strong { font-size: 0.92rem; }
  .gross { font-weight: 700; font-size: 0.9rem; }
  @media (max-width: 460px) {
    .menu { left: 0; right: 0; }
    .menu button { grid-template-columns: minmax(0, 1fr) auto; }
    .gross { display: none; }
  }
</style>
