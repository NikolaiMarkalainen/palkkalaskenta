<script lang="ts">
  // Yhteinen kaavio: pylväs tai viiva, yksi tai useampi sarja (vanhin vasemmalla).
  // Pylväät ohuita, 4 px pyöristys yläpäässä, sarjojen väliin 2 px rako; viiva 2 px, pisteet ≥ 8 px.
  // Hover/napautus näyttää arvot; tila (poikkeama/tarkistettavaa) kuvakkeella sarakkeen alla, ei pelkällä värillä.
  // Usealla sarjalla selite; puuttuva arvo (undefined) jätetään piirtämättä.
  type Item = { key: string; label: string; values: (number | undefined)[]; tip?: string; status?: 'err' | 'warn' }
  let {
    items,
    series = [''],
    format,
    height = 150,
    ariaLabel,
    kind = 'bar',
  }: { items: Item[]; series?: string[]; format: (v: number) => string; height?: number; ariaLabel: string; kind?: 'bar' | 'line' } = $props()

  let width = $state(320)
  let active = $state<string | null>(null)
  let tipW = $state(160)

  const PAD_L = 44
  const TIP_PAD = 6
  const PAD_B = 34
  const PAD_T = 8
  const GAP = 2
  const multi = $derived(series.length > 1)
  const max = $derived(Math.max(0, ...items.flatMap((i) => i.values.filter((v): v is number => v !== undefined))))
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
  // Sarakkeen pylväsryhmän leveys; yksittäinen pylväs enintään 28 px
  const barW = $derived(Math.max(3, Math.min(28, (slot * 0.6 - GAP * (series.length - 1)) / series.length)))
  const groupW = $derived(barW * series.length + GAP * (series.length - 1))
  const y = (v: number) => PAD_T + plotH - (top ? (v / top) * plotH : 0)
  // Alaotsikoita enintään ~8, ettei teksti mene päällekkäin
  const labelEvery = $derived(Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(plotW / 46)))))
  const activeItem = $derived(items.find((i) => i.key === active))
  const cx = (i: number) => PAD_L + i * slot + slot / 2
  const activeX = $derived(activeItem ? cx(items.indexOf(activeItem)) : 0)
  const barX = (i: number, si: number) => cx(i) - groupW / 2 + si * (barW + GAP)
  // Tooltip arvon viereen (oikealla puoliskolla vasemmalle), ettei se peitä aktiivista arvoa
  const tipLeft = $derived.by(() => {
    const gap = groupW / 2 + 8
    const want = activeX > width / 2 ? activeX - gap - tipW : activeX + gap
    return Math.min(Math.max(want, TIP_PAD), Math.max(TIP_PAD, width - tipW - TIP_PAD))
  })
  // Viiva katkeaa puuttuvan arvon kohdalla
  const linePath = (si: number) => {
    let d = ''
    let pen = false
    items.forEach((it, i) => {
      const v = it.values[si]
      if (v === undefined) return void (pen = false)
      d += `${pen ? 'L' : 'M'}${cx(i)},${y(v)} `
      pen = true
    })
    return d
  }
  const fmt = (v: number | undefined) => (v === undefined ? '–' : format(v))

  function bar(x: number, w: number, v: number) {
    const yt = y(v)
    const yb = PAD_T + plotH
    const h = yb - yt
    if (h <= 0) return ''
    const r = Math.min(4, w / 2, h)
    return `M${x},${yb} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + w - r} Q${x + w},${yt} ${x + w},${yt + r} V${yb} Z`
  }
</script>

{#if multi}
  <ul class="legend-row" aria-hidden="true">
    {#each series as name, si (si)}
      <li><span class={['sw', `s${si + 1}`, { ln: kind === 'line' }]}></span>{name}</li>
    {/each}
  </ul>
{/if}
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
      {#each series as _, si (si)}
        <path class={['line', `s${si + 1}`]} d={linePath(si)} />
      {/each}
    {/if}
    {#each items as it, i (it.key)}
      {#each series as _, si (si)}
        {#if it.values[si] !== undefined}
          {#if kind === 'line'}
            <circle class={['dot', `s${si + 1}`]} cx={cx(i)} cy={y(it.values[si] ?? 0)} r={active === it.key ? 5.5 : 4} />
          {:else}
            <path class={['bar', `s${si + 1}`, { dim: active && active !== it.key }]} d={bar(barX(i, si), barW, it.values[si] ?? 0)} />
          {/if}
        {/if}
      {/each}
      {#if it.status}
        <text class={['st', it.status]} x={cx(i)} y={PAD_T + plotH + 12} text-anchor="middle">{it.status === 'err' ? '✕' : '!'}</text>
      {/if}
      {#if i % labelEvery === 0 || i === items.length - 1}
        <text class="axis" x={cx(i)} y={height - 6} text-anchor="middle">{it.label}</text>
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
        aria-label="{it.label}: {series.map((n, si) => `${n ? n + ' ' : ''}${fmt(it.values[si])}`).join(', ')}"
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
      {#if multi}
        {#each series as name, si (si)}
          <span class="val"><span class={['sw', `s${si + 1}`]}></span>{name} <strong>{fmt(activeItem.values[si])}</strong></span>
        {/each}
      {:else}
        <strong>{fmt(activeItem.values[0])}</strong>
      {/if}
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
  .bar { transition: opacity 0.15s; }
  .bar.s1, .dot.s1 { fill: var(--series-1); }
  .bar.s2, .dot.s2 { fill: var(--series-2); }
  .bar.dim { opacity: 0.35; }
  .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .line.s1 { stroke: var(--series-1); }
  .line.s2 { stroke: var(--series-2); }
  .dot { stroke: var(--surface); stroke-width: 2; }
  .cross { stroke: var(--ink-3); stroke-width: 1; stroke-dasharray: 3 3; }
  .st { font-size: 10px; font-weight: 700; }
  .st.err { fill: var(--err); }
  .st.warn { fill: var(--warn); }
  .hit { fill: transparent; cursor: pointer; outline: none; }
  .legend-row { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 6px; padding: 0; font-size: 0.78rem; color: var(--ink-2); }
  .legend-row li { display: inline-flex; align-items: center; gap: 6px; }
  .sw { display: inline-block; width: 10px; height: 10px; border-radius: 3px; flex: none; }
  .sw.ln { height: 3px; width: 14px; border-radius: 2px; }
  .sw.s1 { background: var(--series-1); }
  .sw.s2 { background: var(--series-2); }
  .tip {
    position: absolute; top: 2px; width: max-content; min-width: 140px;
    display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; line-height: 1.35; overflow-wrap: anywhere;
    background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: var(--radius-sm);
    box-shadow: var(--shadow); font-size: 0.78rem; pointer-events: none; z-index: 2;
  }
  .tip span { color: var(--ink-2); }
  .tip .val { display: inline-flex; align-items: center; gap: 6px; color: var(--ink); }
  .tip .val strong { margin-left: auto; padding-left: 8px; }
</style>
