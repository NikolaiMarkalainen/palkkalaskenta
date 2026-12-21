<script lang="ts">
  // Ennustelaskelma palkkalaskelman näköisenä: erät koodeineen, brutto, vähennykset, netto ja huomautukset.
  import type { PredictedSlip } from '../core/forecast'
  import { date, hm, money } from '../lib/format'

  let { slip }: { slip: PredictedSlip } = $props()

  const n2 = (v: number) => v.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const factorText = (f: number) => (f === 1 ? '' : ` × ${String(f).replace('.', ',')}`)
  const sch = $derived(slip.schedule)
  const ot = $derived(sch.overtime.rule === '3vk' ? sch.overtime.periods : [])
</script>

<article class="slip" aria-label="Ennustelaskelma {date(slip.payDate)}">
  <header class="head">
    <div>
      <span class="kicker">Ennustelaskelma</span>
      <h3>Maksu {date(slip.payDate)}</h3>
    </div>
    <dl class="meta">
      <dt>Työaika</dt><dd class="num">{date(sch.base.start)} – {date(sch.base.end)}</dd>
      {#if ot.length}<dt>Ylityöjakso</dt><dd class="num">{#each ot as p, i (p.start)}{i ? ', ' : ''}{date(p.start)} – {date(p.end)}{/each}</dd>{/if}
      <dt>Tunnit</dt><dd class="num">{hm(slip.expected.hours)} h</dd>
    </dl>
  </header>

  <table>
    <thead>
      <tr><th class="code">Koodi</th><th>Palkkalaji</th><th class="r">Määrä</th><th class="r">A-hinta</th><th class="r">Summa</th></tr>
    </thead>
    <tbody>
      {#each slip.lines as l (l.kind + l.label + l.rate + l.factor)}
        <tr>
          <td class="code num subtle">{l.code ?? ''}</td>
          <td>
            {l.label}
            {#if l.certainty === 'oletus'}<span class="flag" title="Perustuu oletukseen">oletus</span>{/if}
          </td>
          <td class="r num">{l.extra ? '' : hm(l.qty)}</td>
          <td class="r num">{l.extra ? '' : `${n2(l.rate)}${factorText(l.factor)}`}</td>
          <td class="r num">{n2(l.total)}</td>
        </tr>
      {:else}
        <tr><td colspan="5" class="empty subtle">Ei vuoroja tältä työajalta.</td></tr>
      {/each}
    </tbody>
    <tbody class="sum">
      <tr class="gross"><td></td><td>Bruttopalkka</td><td></td><td></td><td class="r num">{n2(slip.gross)}</td></tr>
      {#each slip.deductions as d (d.kind)}
        <tr>
          <td class="code num subtle">{d.code}</td>
          <td>{d.label}<span class="sub subtle">{d.detail}</span></td>
          <td></td><td></td>
          <td class="r num neg">−{n2(d.amount)}</td>
        </tr>
      {/each}
    </tbody>
  </table>

  <footer class="net">
    <span>Maksetaan (netto)</span>
    <strong class="num">{slip.net !== undefined ? money(slip.net) : '—'}</strong>
  </footer>

  {#each slip.taxWarnings as w, i (i)}<p class="taxwarn">{w}</p>{/each}

  {#if slip.notes.length || slip.basis}
    <ul class="notes subtle">
      {#if slip.basis}
        <li>
          Verokortti ja prosentit laskelmalta {date(slip.basis)}.{#if slip.cardIncomeBefore !== undefined} Verokortin tulorajaan laskettu tulo ennen tätä maksua {money(slip.cardIncomeBefore)} (laskelman ennakonpidätysrivin yksiköt).{/if}
          {#if slip.ytdAfter !== undefined} Tulot vuoden alusta tämän maksun jälkeen noin {money(slip.ytdAfter)}.{/if}
        </li>
      {/if}
      {#each slip.notes as n, i (i)}<li>{n}</li>{/each}
    </ul>
  {/if}
</article>

<style>
  .slip { display: flex; flex-direction: column; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px 16px; padding: 16px; border-bottom: 1px dashed var(--line); }
  .kicker { font-size: 0.7rem; font-weight: 750; letter-spacing: 0.08em; text-transform: uppercase; color: var(--brand); }
  .head h3 { font-size: 1.15rem; margin-top: 2px; }
  .meta { display: grid; grid-template-columns: auto auto; gap: 2px 10px; margin: 0; font-size: 0.8rem; }
  .meta dt { color: var(--ink-3); }
  .meta dd { margin: 0; text-align: right; }

  table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
  th { padding: 8px 6px; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--ink-3); text-align: left; background: var(--surface-2); }
  td { padding: 7px 6px; border-top: 1px solid var(--line); vertical-align: top; }
  th:first-child, td:first-child { padding-left: 16px; }
  th:last-child, td:last-child { padding-right: 16px; }
  .r { text-align: right; white-space: nowrap; }
  .code { width: 1%; white-space: nowrap; }
  .flag { margin-left: 6px; padding: 1px 6px; border-radius: 6px; font-size: 0.66rem; font-weight: 700; background: var(--warn-soft); color: var(--warn); }
  .sub { display: block; font-size: 0.74rem; }
  .sum tr:first-child td { border-top: 2px solid var(--ink-3); }
  .gross td { font-weight: 750; }
  .neg { color: var(--ink-2); }
  .empty { text-align: center; padding: 14px; }

  .net { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 16px; background: var(--brand-soft); border-top: 1px solid var(--line); }
  .net span { font-weight: 650; }
  .net strong { font-size: 1.4rem; color: var(--brand); }
  .taxwarn { margin: 12px 16px 0; padding: 9px 11px; border-radius: var(--radius-sm); background: var(--warn-soft); font-size: 0.84rem; }
  .notes { margin: 0; padding: 12px 16px 14px 32px; display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; }

  @media (max-width: 480px) {
    .code { display: none; }
    th:nth-child(2), td:nth-child(2) { padding-left: 16px; }
    table { font-size: 0.8rem; }
  }
</style>
