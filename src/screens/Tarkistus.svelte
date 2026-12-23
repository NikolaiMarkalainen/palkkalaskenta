<script lang="ts">
  import Card from '../components/Card.svelte'
  import WeekendCalendar from '../components/WeekendCalendar.svelte'
  import ShiftWeeks from '../components/ShiftWeeks.svelte'
  import PayShifts from '../components/PayShifts.svelte'
  import SourceFiles from '../components/SourceFiles.svelte'
  import PayslipPicker, { type PickerItem } from '../components/PayslipPicker.svelte'
  import StatusBadge from '../components/StatusBadge.svelte'
  import { checkPay } from '../core/check'
  import { addDays, mondayOf } from '../core/expected'
  import type { Check, CheckGroup } from '../core/compare'
  import { periodOf, todayIso } from '../core/periods'
  import { date, hm, money, signed } from '../lib/format'
  import { go } from '../lib/router.svelte'
  import { app, ui } from '../lib/state.svelte'
  import { payslipsQuery, saveProfile, shiftsBetween } from '../storage'

  const slips = payslipsQuery()
  const slip = $derived($slips?.find((s) => s.id === ui.payslipId) ?? $slips?.[0])
  // Ilman laskelmaa: ennuste seuraavalle maksulle
  const payDate = $derived(slip?.payDate ?? periodOf(todayIso(), app.profile.payRhythm).payDate)

  // Vuorot koko tarvittavalta ajalta (lisät + ylityöviikot/-jaksot)
  const plan = $derived(checkPay(payDate, app.profile, []).schedule.needed)
  // Päivä ennen: edellisenä päivänä alkaneen vuoron keskiyön jälkeinen osa kuuluu jaksoon
  // Pitkä viikonloppu (§ 16) tarvitsee edeltävät viikot: haetaan 6 viikkoa ennen
  const shiftsQ = $derived(shiftsBetween(addDays(plan.start, -42), plan.end))
  // KTA ennusteeseen: uusin laskelma, jolla KTA on
  const latestKta = $derived($slips?.find((s) => s.parsed.kta)?.parsed.kta)
  const result = $derived(checkPay(payDate, app.profile, $shiftsQ ?? [], slip?.parsed, latestKta, ($slips ?? []).map((s) => s.parsed)))
  const cmp = $derived(result.comparison)
  const sch = $derived(result.schedule)

  const groups: { id: CheckGroup; title: string }[] = [
    { id: 'tunnit', title: 'Tunnit' },
    { id: 'erat', title: 'Palkka ja lisät' },
    { id: 'omat', title: 'Omat lisäerät' },
    { id: 'tuntemattomat', title: 'Tuntemattomat erät' },
    { id: 'ajoitus', title: 'Ylityön maksuajankohta' },
    { id: 'saatavat', title: 'Mahdolliset saatavat' },
    { id: 'laskenta', title: 'Laskelman laskutoimitukset' },
    { id: 'vahennykset', title: 'Vähennykset' },
  ]
  const groupTitle = (g: CheckGroup) => groups.find((x) => x.id === g)?.title ?? ''
  const byGroup = (list: Check[]) => [...list].sort((a, b) => groups.findIndex((g) => g.id === a.group) - groups.findIndex((g) => g.id === b.group))
  // Poikkeamat (punainen) ja tarkistettavat (keltainen) omina ryhminään ylimpänä; kunnossa olevat aiheittain
  const errs = $derived(byGroup((cmp?.checks ?? []).filter((c) => !c.info && c.status === 'err')))
  const warns = $derived(byGroup((cmp?.checks ?? []).filter((c) => !c.info && c.status === 'warn')))
  const okIn = (g: CheckGroup) => (cmp?.checks ?? []).filter((c) => c.group === g && (c.info || c.status === 'ok'))

  // Karenssipäivät (§ 41): poikkeuksen voi merkitä suoraan tästä
  const karenssi = $derived(result.expected.karenssi ?? [])
  const waived = $derived(result.expected.karenssiWaived ?? [])
  const exempt = (d: string) => saveProfile({ ...$state.snapshot(app.profile), karenssiExempt: [...new Set([...(app.profile.karenssiExempt ?? []), d])].sort() })
  const hideSection10 = () => saveProfile({ ...$state.snapshot(app.profile), section10: false })
  const unexempt = (d: string) => saveProfile({ ...$state.snapshot(app.profile), karenssiExempt: (app.profile.karenssiExempt ?? []).filter((x) => x !== d) })

  // Valitsimen tilat: kunkin laskelman vertailu kaikilla tallennetuilla vuoroilla
  const allShifts = shiftsBetween('0000-01-01', '9999-12-31')
  const pickerItems = $derived<PickerItem[]>(
    ($slips ?? []).map((s) => {
      const c = checkPay(s.payDate, app.profile, $allShifts ?? [], s.parsed).comparison
      const has = !!c && c.expectedGross > 0
      return {
        id: s.id, payDate: s.payDate, work: s.parsed.workPeriod, gross: s.parsed.gross,
        status: has ? c!.status : 'pending', issues: has ? c!.counts.warn + c!.counts.err : 0,
      }
    }),
  )

  let open = $state<string | null>(null)

  // Kalenterit tarkistuksiin
  const otLimit = $derived(app.profile.overtimeLimit || 120)
  const extRange = () => {
    const ds = (result.expected?.extensions ?? []).map((x) => x.date).sort()
    // Koko viikot (ma–su), jotta päivän vuoro näkyy viikon muiden vuorojen keskellä
    return ds.length ? { from: mondayOf(ds[0]), to: addDays(mondayOf(ds.at(-1)!), 6) } : undefined
  }
  const extMarks = () =>
    Object.fromEntries(
      (result.expected?.extensions ?? []).map((x) => [x.date, `suunn. ${x.planned.start}–${x.planned.end}, +${hm(x.minutes / 60)} h`]),
    )
  const OT_LINES = new Set(['era-ylityo50', 'era-ylityo100', 'era-ylityoPerus'])
  function otPeriodsFor(c: Check): { start: string; end: string }[] {
    const e = result.expected
    if (!e) return []
    const all = [...(e.overtimePeriods ?? []), ...(e.overtimeDueHere ?? [])]
    const m = c.id.match(/^ajoitus-(?:tes-)?(\d{4}-\d{2}-\d{2})$/)
    if (m) return [all.find((p) => p.start === m[1]) ?? { start: m[1], end: addDays(m[1], 20) }]
    if (OT_LINES.has(c.id)) return e.overtimePeriods ?? []
    return []
  }
  const range = (r: { start: string; end: string }) => `${date(r.start)} – ${date(r.end)}`
</script>

{#snippet weekendCal(friday: string)}
  {#each (result.expected.longWeekends ?? []).filter((m) => m.friday === friday) as m (m.friday)}
    <WeekendCalendar shifts={$shiftsQ ?? []} from={m.previousFree} to={m.friday} />
  {/each}
{/snippet}

<!-- Vuorot viikkokalenterissa: § 31 pidennykset ja § 29 3 vk ylityöjaksot -->
{#snippet shiftCal(c: Check)}
  {#if c.id === 'saatava-pidennys' && extRange()}
    <ShiftWeeks
      shifts={$shiftsQ ?? []}
      from={extRange()!.from}
      to={extRange()!.to}
      marks={extMarks()}
      note="Korostettu päivä: vuoroa pidennettiin suunnitellusta (Suunnitellut-sarake → toteutunut). Pidennys ≥ 20 min = +1 h palkka, yli 1 h = +2 h."
    />
  {/if}
  {#each otPeriodsFor(c) as p (p.start)}
    <p class="calhead">3 vk jakso {date(p.start)} – {date(p.end)}</p>
    <ShiftWeeks
      shifts={$shiftsQ ?? []}
      from={p.start}
      to={p.end}
      limit={otLimit}
      note="Viikon tunnit ja kertymä jakson alusta. Ylityötä ovat tunnit, joilla jakson raja ylittyy (§ 29); poissaolot kuten sairaus luetaan työaikaan."
    />
  {/each}
{/snippet}

{#snippet checkList(list: Check[], tagged: boolean)}
  <Card pad={false}>
    <ul class="checks">
      {#each list as c (c.id)}
        <li class={c.info ? 'info' : c.status}>
          <button class="head" aria-expanded={open === c.id} onclick={() => (open = open === c.id ? null : c.id)}>
            <span class="icon {c.info ? 'info' : c.status}" aria-hidden="true"></span>
            <span class="label">
              <strong>{c.label}</strong>{#if tagged}<span class="tag">{groupTitle(c.group)}</span>{/if}
              <span class="subtle">{c.detail}{#if c.ref} · <span class="ref">{c.ref.startsWith('§') ? `TES ${c.ref}` : c.ref}</span>{/if}{#if c.info} · tieto{/if}</span>
            </span>
            <span class="amount num">
              {#if c.status === 'ok' || c.diff === undefined}
                {c.paid !== undefined ? money(c.paid) : ''}
              {:else}
                <span class={{ neg: c.diff < 0 }}>{signed(c.diff)}</span>
              {/if}
            </span>
          </button>
          {#if open === c.id}
            <div class="body">
              {#if c.expected !== undefined || c.paid !== undefined}
                <div class="vs">
                  {#if c.expected !== undefined}<span>Odotettu <strong class="num">{money(c.expected)}</strong></span>{/if}
                  {#if c.paid !== undefined}<span>Laskelmalla <strong class="num">{money(c.paid)}</strong></span>{/if}
                </div>
              {/if}
              <p>{c.explanation ?? 'Täsmää.'}</p>
              {#if c.id === 'saatava-s10'}
                <div class="dismiss">
                  <button class="btn small-btn" onclick={hideSection10}>Älä näytä tätä enää</button>
                  <span class="subtle">Esim. jos teillä on paikallinen sopimus. Saat sen takaisin: Asetukset → Palkkaperusteet.</span>
                </div>
              {/if}
              {#if c.id.startsWith('saatava-pitkavkl-')}
                {@render weekendCal(c.id.slice('saatava-pitkavkl-'.length))}
              {/if}
              {@render shiftCal(c)}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </Card>
{/snippet}

<div class="stack">
  {#if $slips?.length}
    <PayslipPicker items={pickerItems} selected={slip?.id} onselect={(id) => (ui.payslipId = id)} />
  {/if}

  {#if result.error}
    <Card tone="warn"><p>{result.error}</p></Card>
  {/if}

  {#if cmp}
    <Card tone={cmp.counts.err ? 'err' : cmp.counts.warn ? 'warn' : 'ok'}>
      <div class="summary">
        <div><span class="subtle">Odotettu</span><strong class="num">{money(cmp.expectedGross)}</strong></div>
        <div><span class="subtle">Maksettu</span><strong class="num">{money(cmp.paidGross)}</strong></div>
        <div>
          <span class="subtle">Ero</span>
          <strong class={['num', { neg: cmp.diff < -0.1, pos: cmp.diff > 0.1 }]}>{signed(cmp.diff)}</strong>
        </div>
      </div>
      {#if cmp.claims > 0}
        <p class="hint">Odotettuun sisältyy {money(cmp.claims)} punaisia saatavia, joita laskelmalla ei ole. Laskelman omat rivit: ero {signed(Math.round((cmp.diff + cmp.claims) * 100) / 100)}.</p>
      {/if}
      <div class="counts">
        {#if cmp.counts.err}<StatusBadge status="err" label="{cmp.counts.err} poikkeama{cmp.counts.err > 1 ? 'a' : ''}" />{/if}
        {#if cmp.counts.warn}<StatusBadge status="warn" label="{cmp.counts.warn} tarkistettavaa" />{/if}
        <StatusBadge status="ok" label="{cmp.counts.ok} kunnossa" />
      </div>
      {#if !$shiftsQ?.length}
        <p class="hint">Tältä työajalta ei ole tallennettu vuoroja, joten odotettu palkka on 0 €. Tuo vuorotuloste Vuorot-näkymässä.</p>
      {/if}
    </Card>
  {:else}
    <Card tone="brand">
      <div class="spread">
        <span class="small">Ennuste · maksu {date(payDate)}</span>
        <StatusBadge status="pending" />
      </div>
      <p class="forecast num">{money(result.expected.gross)} <span class="small">brutto</span></p>
      <p class="small">Laskettu tallennetuista vuoroista ({hm(result.expected.hours)} h). Tuo laskelma, niin vertaan sitä erä kerrallaan.</p>
      <button class="btn block" onclick={() => go('laskelmat')}>Tuo laskelma</button>
    </Card>
  {/if}


  {#if cmp}
    {#if errs.length}
      <h2 class="section-title err-title">Poikkeamat · {errs.length}</h2>
      {@render checkList(errs, true)}
    {/if}
    {#if warns.length}
      <h2 class="section-title warn-title">Tarkistettavaa · {warns.length}</h2>
      {@render checkList(warns, true)}
    {/if}
  {/if}

  {#if karenssi.length || waived.length}
    <Card tone={karenssi.length ? 'warn' : undefined}>
      <h3>Karenssipäivä (TES § 41)</h3>
      <p class="small">
        Alle 2 vuoden työsuhteessa sairauden ensimmäinen päivä on palkaton. Laki (TSL 2:11) ei tunne karenssia, vaan se perustuu TES:iin.
        Karenssia ei sovelleta, jos sairaus johtuu työtapaturmasta tai Kelan sairauspäiväraha on jo alkanut.
      </p>
      <ul class="karenssi">
        {#each karenssi as k (k.date)}
          <li>
            <span><strong>{date(k.date)}</strong> · {hm(k.hours)} h palkatonta</span>
            <button class="btn small-btn" onclick={() => exempt(k.date)}>Maksetaan silti</button>
          </li>
        {/each}
        {#each waived as k (k.date)}
          <li>
            <span><strong>{date(k.date)}</strong> · {hm(k.hours)} h maksetaan (poikkeus)</span>
            <button class="btn small-btn" onclick={() => unexempt(k.date)}>Palauta palkattomaksi</button>
          </li>
        {/each}
      </ul>
      <p class="small">Poikkeukset ja työsuhteen alkupäivä: Asetukset → Palkkaperusteet.</p>
    </Card>
  {/if}

  {#if cmp}
    {#each groups as g (g.id)}
      {#if okIn(g.id).length}
        <h2 class="section-title">{g.title} · kunnossa</h2>
        {@render checkList(okIn(g.id), false)}
      {/if}
    {/each}
  {/if}

  <Card><PayShifts schedule={sch} shifts={$shiftsQ ?? []} /></Card>

  <Card>
    <h3>Mitä tähän maksuun kuuluu</h3>
    <dl class="sched">
      <dt>{app.profile.payType === 'kk' ? 'Kuukausipalkka' : 'Tuntipalkka'}</dt><dd>{range(sch.base)}</dd>
      <dt>Ilta-, yö-, la- ja su-lisät</dt><dd>{range(sch.supplements)}</dd>
      <dt>Ylityö</dt>
      <dd>
        {#if sch.overtime.rule === 'vko'}
          viikot (ma–su, yli {sch.overtime.limit} h), joiden sunnuntai on {range(sch.base)}
        {:else if sch.overtime.periods.length}
          {#each sch.overtime.periods as p (p.start)}<span class="block">3 vk jakso {range(p)} (yli {sch.overtime.limit} h)</span>{/each}
        {:else}
          ei tähän maksuun päättyvää 3 vk jaksoa (yli {sch.overtime.limit} h)
        {/if}
      </dd>
    </dl>
    {#if result.expected.overtimePeriods.length}
      <ul class="ot">
        {#each result.expected.overtimePeriods as p (p.start)}
          <li>
            3 vk jakso {range(p)}: <strong class="num">{hm(p.hours)} h</strong>{#if p.absence} (sis. poissaoloja {hm(p.absence)} h){/if}
            → {#if p.overtime}ylityötä {hm(p.ot50)} h (+50 %){#if p.ot100} ja {hm(p.ot100)} h (+100 %){/if}{:else}ei ylityötä{/if}{#if p.lisatyo}, lisätyötä {hm(p.lisatyo)} h (normaali tuntipalkka){/if}
          </li>
        {/each}
      </ul>
      <p class="subtle small">Ylityön laskenta vaatii jakson kaikki vuorot, myös edellisen palkanmaksujakson puolelta. Tuo tarvittaessa myös edellisen jakson vuorotuloste.</p>
    {/if}
    {#if result.expected.overtimeWeeks.some((w) => w.overtime)}
      <ul class="ot">
        {#each result.expected.overtimeWeeks.filter((w) => w.overtime) as w (w.week)}
          <li>Viikko alk. {date(w.week)}: {hm(w.hours)} h → ylityötä {hm(w.overtime)} h</li>
        {/each}
      </ul>
    {/if}
  </Card>


  <Card><SourceFiles payslipFileId={slip?.fileId} range={sch.needed} rhythm={app.profile.payRhythm} /></Card>

  <p class="subtle note">
    Tarkistus on laskennallinen apuväline, ei oikeudellinen neuvo. Epäselvissä tapauksissa ota yhteys luottamusmieheen.
  </p>
</div>

<style>
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .summary div { display: flex; flex-direction: column; }
  .summary strong { font-size: 1.05rem; }
  .neg { color: var(--err); }
  .pos { color: var(--ok); }
  .counts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .hint { margin-top: 10px; font-size: 0.88rem; }
  .forecast { font-size: 1.7rem; font-weight: 750; margin: 6px 0 2px; }
  .small { font-size: 0.82rem; opacity: 0.85; }
  .forecast + .small { margin-bottom: 10px; }

  h3 { font-size: 1rem; margin-bottom: 8px; }
  .sched { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 0.88rem; margin: 0; }
  .sched dt { color: var(--ink-2); }
  .sched dd { margin: 0; text-align: right; }
  .block { display: block; }
  .ot { margin: 10px 0 0; padding-left: 18px; font-size: 0.85rem; color: var(--ink-2); }

  .checks { list-style: none; margin: 0; padding: 0; }
  .checks li + li { border-top: 1px solid var(--line); }
  .head {
    display: grid;
    grid-template-columns: 22px 1fr auto;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 13px 16px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .label { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .ref { font-weight: 650; color: var(--brand-2); }
  .amount { font-weight: 700; white-space: nowrap; }
  .icon { width: 12px; height: 12px; border-radius: 50%; margin-left: 4px; }
  .icon.ok { background: var(--ok); }
  .icon.warn { background: var(--warn); }
  .icon.err { background: var(--err); }
  .icon.info { background: none; border: 2px solid var(--ink-3); }
  li.err { background: color-mix(in srgb, var(--err-soft) 55%, transparent); }
  li.warn { background: color-mix(in srgb, var(--warn-soft) 55%, transparent); }
  .body { padding: 0 16px 14px 48px; display: flex; flex-direction: column; gap: 8px; font-size: 0.92rem; }
  .vs { display: flex; gap: 16px; flex-wrap: wrap; color: var(--ink-2); }
  .note { text-align: center; padding: 4px 12px; }
  .tag { display: inline-block; margin-left: 8px; padding: 1px 7px; border-radius: 99px; font-size: 0.72rem; font-weight: 600; background: var(--line); color: var(--ink-2); vertical-align: 1px; }
  .err-title { color: var(--err); }
  .warn-title { color: var(--warn); }
  .dismiss { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-top: 8px; }
  .dismiss .subtle { font-size: 0.78rem; }
  .karenssi { list-style: none; margin: 8px 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .karenssi li { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .small-btn { padding: 6px 12px; font-size: 0.85rem; }
  .calhead { margin: 12px 0 0; font-size: 0.82rem; font-weight: 600; }
</style>
