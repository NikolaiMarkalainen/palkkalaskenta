<script lang="ts">
  // Yksisarjainen pylväskaavio (vanhin vasemmalla). Ohuet pylväät, 4px pyöristys yläpäässä, perusviivaan ankkuroitu.
  // Hover/napautus näyttää arvon; tila (poikkeama/tarkistettavaa) merkitään kuvakkeella pylvään alle, ei pelkällä värillä.
  type Item = { key: string; label: string; value: number; tip?: string; status?: 'err' | 'warn' }
  // kind 'line': 2 px viiva, ≥ 8 px pisteet, aktiivisella pystyapuviiva
  let {
    items,
    format,
    height = 150,
    ariaLabel,
    kind = 'bar',
  }: { items: Item[]; format: (v: number) => string; height?: number; ariaLabel: string; kind?: 'bar' | 'line' } = $props()

  let width = $state(320)
  let active = $state<string | null>(null)
  let tipW = $state(160)

  const PAD_L = 44
  const TIP_PAD = 6
  const PAD_B = 34
  const PAD_T = 8
  const max = $derived(Math.max(0, ...items.map((i) => i.value)))
  // Siisti asteikko: 1/2/5 × 10^n
  const step = $derived.by(() => {
    if (max <= 0) return 1
    const raw = max / 3
    const p = 10 ** Math.floor(Math.log10(raw))
    return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw
  })
  const top = $derived(Math.max(step, Math.ceil(max / step) * step))
  const ticks = $derived(Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step))
  const plotW = $derived(Math.max(40, width - PAD_L - 4))
  const plotH = $derived(height - PAD_B - PAD_T)
  const slot = $derived(items.length ? plotW / items.length : plotW)
  const barW = $derived(Math.max(4, Math.min(28, slot * 0.55)))
  const y = (v: number) => PAD_T + plotH - (top ? (v / top) * plotH : 0)
  // Alaotsikoita enintään ~8, ettei teksti mene päällekkäin
  const labelEvery = $derived(Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(plotW / 46)))))
  const activeItem = $derived(items.find((i) => i.key === active))
  const activeX = $derived(activeItem ? PAD_L + items.indexOf(activeItem) * slot + slot / 2 : 0)

  const xOf = (i: number) => PAD_L + i * slot + (slot - barW) / 2
  // Tooltip pisteen/pylvään viereen (oikealla puoliskolla vasemmalle), ettei se peitä aktiivista arvoa
  const tipLeft = $derived.by(() => {
    const gap = barW / 2 + 8
    const want = activeX > width / 2 ? activeX - gap - tipW : activeX + gap
    return Math.min(Math.max(want, TIP_PAD), Math.max(TIP_PAD, width - tipW - TIP_PAD))
  })
  const cx = (i: number) => PAD_L + i * slot + slot / 2
  const linePath = $derived(items.map((it, i) => `${i ? 'L' : 'M'}${cx(i)},${y(it.value)}`).join(' '))

  function bar(x: number, w: number, v: number) {
    const yt = y(v)
    const yb = PAD_T + plotH
    const h = yb - yt
    if (h <= 0) return ''
    const r = Math.min(4, w / 2, h)
    return `M${x},${yb} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + w - r} Q${x + w},${yt} ${x + w},${yt + r} V${yb} Z`
  }
</script>

<div class="chart" bind:clientWidth={width}>
  <svg viewBox="0 0 {width} {height}" width={width} {height} role="img" aria-label={ariaLabel}>
    {#each ticks as t (t)}
      <line class="grid" x1={PAD_L} x2={width - 4} y1={y(t)} y2={y(t)} />
      <text class="axis" x={PAD_L - 6} y={y(t) + 4} text-anchor="end">{format(t)}</text>
    {/each}
    {#if kind === 'line'}
      {#if activeItem}
        <line class="cross" x1={activeX} x2={activeX} y1={PAD_T} y2={PAD_T + plotH} />
      {/if}
      <path class="line" d={linePath} />
    {/if}
    {#each items as it, i (it.key)}
      {#if kind === 'line'}
        <circle class={['dot', { on: active === it.key }]} cx={cx(i)} cy={y(it.value)} r={active === it.key ? 5.5 : 4} />
      {:else}
        <path class={['bar', { dim: active && active !== it.key }]} d={bar(xOf(i), barW, it.value)} />
      {/if}
      {#if it.status}
        <text class={['st', it.status]} x={xOf(i) + barW / 2} y={PAD_T + plotH + 12} text-anchor="middle">{it.status === 'err' ? '✕' : '!'}</text>
      {/if}
      {#if i % labelEvery === 0 || i === items.length - 1}
        <text class="axis" x={xOf(i) + barW / 2} y={height - 6} text-anchor="middle">{it.label}</text>
      {/if}
      <!-- Osuma-alue koko sarakkeen levyinen -->
      <rect
        class="hit"
        x={PAD_L + i * slot}
        y={PAD_T}
        width={slot}
        height={plotH + 16}
        role="button"
        tabindex="0"
        aria-label="{it.label}: {format(it.value)}"
        onmouseenter={() => (active = it.key)}
        onmouseleave={() => (active = null)}
        onfocus={() => (active = it.key)}
        onblur={() => (active = null)}
        onclick={() => (active = active === it.key ? null : it.key)}
        onkeydown={() => {}}
      />
    {/each}
    <line class="base" x1={PAD_L} x2={width - 4} y1={PAD_T + plotH} y2={PAD_T + plotH} />
  </svg>
  {#if activeItem}
    <!-- Kaavion sisällä yläreunassa aktiivisen arvon vieressä, 6 px marginaalit; rivit " · " -erottimen kohdalta -->
    <div class="tip" bind:offsetWidth={tipW} style="left: {tipLeft}px; max-width: {Math.max(120, width - 2 * TIP_PAD)}px">
      <strong>{format(activeItem.value)}</strong>
      {#each (activeItem.tip ?? activeItem.label).split(' · ') as line, i (i)}
        <span>{line}</span>
      {/each}
    </div>
  {/if}
</div>

<style>
  .chart { position: relative; width: 100%; }
  svg { display: block; overflow: visible; }
  .grid { stroke: var(--line); stroke-width: 1; }
  .base { stroke: var(--ink-3); stroke-width: 1; }
  .axis { fill: var(--ink-3); font-size: 10.5px; font-variant-numeric: tabular-nums; }
  .bar { fill: var(--brand-2); transition: opacity 0.15s; }
  :global(:root[data-theme='dark']) .bar { fill: #7ea6d8; }
  .bar.dim { opacity: 0.35; }
  .line { fill: none; stroke: var(--brand-2); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  :global(:root[data-theme='dark']) .line { stroke: #7ea6d8; }
  .dot { fill: var(--brand-2); stroke: var(--surface); stroke-width: 2; }
  :global(:root[data-theme='dark']) .dot { fill: #7ea6d8; }
  .cross { stroke: var(--ink-3); stroke-width: 1; stroke-dasharray: 3 3; }
  .st { font-size: 10px; font-weight: 700; }
  .st.err { fill: var(--err); }
  .st.warn { fill: var(--warn); }
  .hit { fill: transparent; cursor: pointer; outline: none; }
  .tip {
    position: absolute; top: 2px; width: max-content; min-width: 140px;
    display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; line-height: 1.35; overflow-wrap: anywhere;
    background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: var(--radius-sm);
    box-shadow: var(--shadow); font-size: 0.78rem; pointer-events: none; z-index: 2;
  }
  .tip span { color: var(--ink-2); }
</style>
