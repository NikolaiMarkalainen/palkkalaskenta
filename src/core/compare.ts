// Palkkalaskelman vertailu vuoroista laskettuun odotettuun palkkaan.
// Jokainen tarkistus on erillinen rivi: tunnit, palkkaerät, omat lisät, vähennykset, laskelman
// sisäinen laskenta ja mahdolliset saatavat (§ 10).

import { hm, money } from '../lib/format'
import type { ExpectedLine, ExpectedPay } from './expected'
import { tesDueDate } from './schedule'
import { DEDUCTION_KINDS, type LineKind, type ParsedPayslip, type PayslipLine } from './import/payslip'

export type CheckStatus = 'ok' | 'warn' | 'err'
export type CheckGroup = 'tunnit' | 'erat' | 'omat' | 'ajoitus' | 'laskenta' | 'vahennykset' | 'saatavat' | 'tuntemattomat'

export interface Check {
  id: string
  group: CheckGroup
  label: string
  detail: string
  /** € (puuttuu, jos tarkistus ei ole rahamäärä) */
  expected?: number
  paid?: number
  /** Maksettu − odotettu, € */
  diff?: number
  status: CheckStatus
  ref: string
  explanation?: string
  /** Pelkkä tieto (esim. ennakonpidätys virallisesta verokortista): ei lasketa tarkistuksiin */
  info?: boolean
}

export interface Comparison {
  checks: Check[]
  /** Odotettu brutto: laskelman palkkaerät + punaiset saatavat (claims) */
  expectedGross: number
  paidGross: number
  /** Maksettu − odotettu, € (punaiset saatavat mukana: ne ovat puuttuvaa palkkaa) */
  diff: number
  /** Punaisten saatavien (esim. toteutumaton pitkä viikonloppu) puuttuva määrä, € */
  claims: number
  status: CheckStatus
  counts: Record<CheckStatus, number>
}

/** € -toleranssi: minuuttipyöristykset (laskelma pyöristää tunnit 2 desimaaliin) */
export const moneyTolerance = (expected: number) => Math.max(0.1, Math.abs(expected) * 0.002)
export const HOURS_TOLERANCE = 0.03

/** Kerroin, jolla laskelman rivi lasketaan: määrä × hinta × kerroin = yhteensä */
export const KIND_FACTOR: Partial<Record<LineKind, number>> = {
  tuntipalkka: 1,
  ylityoPerus: 1,
  ylityo50: 0.5,
  ylityo100: 1,
  su: 1,
  erla: 0.5,
  ilta: 1,
  yo: 1,
  la: 1,
  suIlta: 2,
  suYo: 2,
  erlaIlta: 1.5,
  erlaYo: 1.5,
  koulutus: 1,
  halytys: 1,
  sairaus: 1,
  pidennys: 1,
  ylityoIlta: 0.5,
  ylityoYo: 0.5,
}

const KIND_LABEL: Partial<Record<LineKind, string>> = {
  tuntipalkka: 'Tuntipalkka',
  ylityoPerus: 'Ylityö perusosa',
  ylityo50: 'Ylityö 50 %',
  ylityo100: 'Ylityö 100 %',
  su: 'Sunnuntaikorotus 100 %',
  erla: 'Erityislauantaikorotus 50 %',
  ilta: 'Iltatyölisä',
  yo: 'Yötyölisä',
  la: 'Lauantailisä',
  suIlta: 'Iltatyölisä sunnuntai',
  suYo: 'Yötyölisä sunnuntai',
  erlaIlta: 'Iltatyölisä erityislauantai',
  erlaYo: 'Yötyölisä erityislauantai',
  koulutus: 'Koulutuslisä',
  halytys: 'Hälytysraha',
  sairaus: 'Sairausajan palkka',
  pidennys: 'Työvuoron pidennys',
  ylityoIlta: 'Iltatyölisä, ylityö',
  ylityoYo: 'Yötyölisä, ylityö',
}

const KIND_ORDER: LineKind[] = ['tuntipalkka', 'ylityoPerus', 'ylityo50', 'ylityo100', 'su', 'erla', 'ilta', 'yo', 'la', 'suIlta', 'suYo', 'erlaIlta', 'erlaYo', 'koulutus', 'halytys', 'pidennys', 'ylityoIlta', 'ylityoYo', 'sairaus']

const r2 = (v: number) => Math.round(v * 100) / 100
const dm = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`
const eur = (v: number) => money(v).replace(/[\u00a0\u202f]/g, ' ')
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const worst = (a: CheckStatus, b: CheckStatus): CheckStatus => (a === 'err' || b === 'err' ? 'err' : a === 'warn' || b === 'warn' ? 'warn' : 'ok')

/** Erän tila: alle odotetun = virhe (oletussäännöillä huomio), yli = huomio */
function moneyStatus(expected: number, paid: number, uncertain: boolean): CheckStatus {
  const d = paid - expected
  if (Math.abs(d) <= moneyTolerance(expected)) return 'ok'
  if (d < 0) return uncertain ? 'warn' : 'err'
  return 'warn'
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-zåäö0-9]/g, '')

/** Etsii laskelmalta oman lisäerän rivin koodilla tai nimellä */
export function matchExtra(line: ExpectedLine, paid: PayslipLine[]): PayslipLine | undefined {
  const code = line.extra?.code?.trim()
  if (code) {
    const byCode = paid.find((p) => p.code === code)
    if (byCode) return byCode
  }
  const n = norm(line.label)
  if (!n) return undefined
  return paid.find((p) => {
    const l = norm(p.label)
    return l && (l.includes(n) || n.includes(l))
  })
}

export function compare(expected: ExpectedPay, slip: ParsedPayslip): Comparison {
  const checks: Check[] = []
  const earnings = slip.lines.filter((l) => !DEDUCTION_KINDS.includes(l.kind))
  const deductions = slip.lines.filter((l) => DEDUCTION_KINDS.includes(l.kind))

  // ---- Omat lisäerät: kohdistetaan ensin, jotta ne eivät näy tuntemattomina ----
  const used = new Set<PayslipLine>()
  for (const e of expected.lines.filter((l) => l.extra)) {
    const m = matchExtra(e, earnings.filter((p) => !used.has(p) && (p.kind === 'muu' || p.code === e.extra?.code)))
    if (m) used.add(m)
    const paid = m?.total ?? 0
    const status = moneyStatus(e.total, paid, false)
    checks.push({
      id: `oma-${e.extra!.id}`,
      group: 'omat',
      label: e.label,
      detail: m ? `Laskelmalla: ${m.code} ${m.label}` : 'Ei löytynyt laskelmalta',
      expected: e.total,
      paid,
      diff: r2(paid - e.total),
      status,
      ref: 'Oma erä',
      explanation:
        status === 'ok'
          ? undefined
          : m
            ? `Asetuksissa ${eur(e.total)}, laskelmalla ${eur(paid)}.`
            : `Asetuksissa on oma erä "${e.label}" (${eur(e.total)}), mutta laskelmalta ei löytynyt vastaavaa riviä${e.extra?.code ? ` (koodi ${e.extra.code})` : ''}. Tarkista nimi tai lisää palkkalajikoodi asetuksiin.`,
    })
  }

  // ---- Tunnit ----
  const paidHours = sum(earnings.filter((l) => l.kind === 'tuntipalkka' || l.kind === 'ylityoPerus').map((l) => l.qty ?? 0))
  const hasHourly = earnings.some((l) => l.kind === 'tuntipalkka')
  if (hasHourly || expected.lines.some((l) => l.kind === 'tuntipalkka')) {
    const d = paidHours - expected.hours
    const exact = Math.abs(d) <= HOURS_TOLERANCE
    // Palkanlaskenta pyöristää kunkin vuoron 2 desimaaliin ennen summaamista (8:20 → 8,33 h)
    const rounded = !exact && Math.abs(paidHours - expected.hoursRounded) <= 0.011
    const ok = exact || rounded
    const lostEur = rounded ? r2((expected.hours - paidHours) * expected.hourlyRate) : 0
    checks.push({
      id: 'tunnit',
      group: 'tunnit',
      label: 'Tehdyt tunnit',
      detail: `Vuoroista ${hm(expected.hours)} h, laskelmalla ${hm(paidHours)} h`,
      status: ok ? 'ok' : d < 0 ? 'err' : 'warn',
      ref: '§ 25',
      explanation: rounded
        ? `Laskelma pyöristää jokaisen vuoron tunnit kahteen desimaaliin ennen yhteenlaskua (esim. 8:20 → 8,33 h), jolloin summa on ${String(expected.hoursRounded).replace('.', ',')} h. Ero täsmällisiin minuutteihin on ${Math.round(Math.abs(d) * 60)} min (${eur(Math.abs(lostEur))}${lostEur > 0 ? ' vähemmän' : ' enemmän'}).`
        : ok
          ? undefined
          : d < 0
          ? `Laskelmalla on ${hm(-d)} h vähemmän kuin vuoroissa. Tarkista, puuttuuko vuoro tai onko vuoron aika muuttunut. Myös ylityön perusosa lasketaan mukaan tunteihin.`
          : `Laskelmalla on ${hm(d)} h enemmän kuin tallennetuissa vuoroissa. Puuttuuko sovelluksesta vuoro tältä jaksolta?`,
    })
  }

  // ---- Palkkaerät tyypeittäin ----
  const kinds = KIND_ORDER.filter((k) => expected.lines.some((l) => l.kind === k && !l.extra) || earnings.some((l) => l.kind === k))
  for (const kind of kinds) {
    const exp = expected.lines.filter((l) => l.kind === kind && !l.extra)
    const pay = earnings.filter((l) => l.kind === kind)
    const eTotal = r2(sum(exp.map((l) => l.total)))
    const pTotal = r2(sum(pay.map((l) => l.total)))
    const eQty = sum(exp.map((l) => l.qty))
    const pQty = sum(pay.map((l) => l.qty ?? 0))
    const uncertain = exp.some((l) => l.certainty === 'oletus')
    let status = moneyStatus(eTotal, pTotal, uncertain)
    const notes: string[] = []

    if (Math.abs(pQty - eQty) > HOURS_TOLERANCE) notes.push(`Vuoroista ${hm(eQty)} h, laskelmalla ${hm(pQty)} h (ero ${pQty < eQty ? '−' : '+'}${hm(Math.abs(pQty - eQty))} h).`)

    // Hinta TES:n mukaan
    const eRates = [...new Set(exp.map((l) => l.rate))]
    for (const p of pay) {
      if (p.rate === undefined || !eRates.length) continue
      if (!eRates.some((r) => Math.abs(r - p.rate!) < 0.005)) {
        notes.push(`Laskelman hinta ${eur(p.rate)}/h, TES:n mukaan ${eRates.map(eur).join(' / ')}/h.`)
        if (p.rate < Math.min(...eRates) - 0.005) status = worst(status, uncertain ? 'warn' : 'err')
      }
    }
    if (status !== 'ok') {
      if (!pay.length) notes.unshift('Erä puuttuu laskelmalta.')
      if (!exp.length) notes.unshift('Vuorojen perusteella tätä erää ei odotettu.')
      if (uncertain) notes.push('Tämä erä perustuu oletukseen (ks. selitys), joten ero on merkitty tarkistettavaksi.')
      if (kind === 'ylityo50' || kind === 'ylityoPerus') {
        if (expected.overtimePeriods.length || expected.schedule.overtime.rule === '3vk') {
          const ps = expected.overtimePeriods.map((p) => `${dm(p.start)}–${dm(p.end)}: ${hm(p.hours)} h`).join(', ')
          notes.push(`Ylityö lasketaan kolmiviikkoisjaksoittain (§ 29, yli ${expected.schedule.overtime.limit} h)${ps ? `: ${ps}` : ': tähän maksuun ei päättynyt jaksoa'}. Laskenta vaatii koko jakson vuorot, myös edellisen palkanmaksujakson puolelta.`)
        } else {
          const weeks = expected.overtimeWeeks.map((w) => `vko alk. ${dm(w.week)}: ${hm(w.hours)} h`).join(', ')
          notes.push(`Ylityö lasketaan viikoittain (ma–su) yli 40 h${weeks ? `: ${weeks}` : ''}. Laskenta vaatii koko viikon vuorot, myös jakson alkua edeltävät päivät.`)
        }
      }
      if (kind === 'erlaIlta' || kind === 'erlaYo') notes.push('Oletus: erityislauantain ilta-/yölisä maksetaan 1,5-kertaisena, kuten sunnuntain lisä kaksinkertaisena.')
    }

    const rate = exp[0]?.rate ?? pay[0]?.rate
    const factor = exp[0]?.factor ?? KIND_FACTOR[kind] ?? 1
    checks.push({
      id: `era-${kind}`,
      group: 'erat',
      label: pay[0]?.label || exp[0]?.label || KIND_LABEL[kind] || kind,
      detail: `${hm(eQty || pQty)} h × ${rate !== undefined ? eur(rate) : '–'}${factor !== 1 ? ` × ${String(factor).replace('.', ',')}` : ''}`,
      expected: eTotal,
      paid: pTotal,
      diff: r2(pTotal - eTotal),
      status,
      ref: exp[0]?.ref ?? '',
      explanation: notes.length ? notes.join(' ') : undefined,
    })
  }

  // ---- Tuntemattomat erät ----
  for (const p of earnings.filter((l) => l.kind === 'muu' && !used.has(l))) {
    checks.push({
      id: `tuntematon-${p.code}-${p.label}`,
      group: 'tuntemattomat',
      label: p.label || p.code,
      detail: `${p.code}${p.qty !== undefined ? ` · ${String(p.qty).replace('.', ',')} × ${p.rate !== undefined ? eur(p.rate) : '–'}` : ''}`,
      paid: p.total,
      status: 'warn',
      ref: '–',
      explanation:
        'Sovellus ei tunne tätä erää, joten sitä ei verrattu. Jos se on toistuva lisä (esim. vaatehuoltokorvaus), lisää se Asetuksiin omana eränä, niin se tarkistetaan jatkossa.',
    })
  }

  // ---- Laskelman sisäinen laskenta ----
  for (const p of earnings) {
    const base = KIND_FACTOR[p.kind]
    if (base === undefined || p.qty === undefined || p.rate === undefined) continue
    // Ylityökorotus voi näkyä pelkkänä korotuksena (0,5 / 1) tai koko tuntina (1,5 / 2)
    const alts = p.kind === 'ylityo50' ? [0.5, 1.5] : p.kind === 'ylityo100' ? [1, 2] : [base]
    const f = alts.reduce((b, x) => (Math.abs(p.qty! * p.rate! * x - p.total) < Math.abs(p.qty! * p.rate! * b - p.total) ? x : b))
    const calc = r2(p.qty * p.rate * f)
    if (Math.abs(calc - p.total) > 0.05) {
      checks.push({
        id: `laskenta-${p.code}`,
        group: 'laskenta',
        label: `Rivi ${p.code} ${p.label}`,
        detail: `${String(p.qty).replace('.', ',')} × ${eur(p.rate)}${f !== 1 ? ` × ${f}` : ''} = ${eur(calc)}`,
        expected: calc,
        paid: p.total,
        diff: r2(p.total - calc),
        status: p.total < calc ? 'err' : 'warn',
        ref: '',
        explanation: `Laskelman rivin oma laskutoimitus ei täsmää: määrä × hinta${f !== 1 ? ' × kerroin' : ''} on ${eur(calc)}, rivillä ${eur(p.total)}.`,
      })
    }
  }
  const earnSum = r2(sum(earnings.map((l) => l.total)))
  if (Math.abs(earnSum - slip.gross) > 0.02) {
    checks.push({
      id: 'laskenta-brutto',
      group: 'laskenta',
      label: 'Bruttopalkka',
      detail: 'Erien summa vs. laskelman brutto',
      expected: earnSum,
      paid: slip.gross,
      diff: r2(slip.gross - earnSum),
      status: 'err',
      ref: '',
      explanation: `Palkkaerien summa on ${eur(earnSum)}, mutta laskelman bruttopalkka on ${eur(slip.gross)}.`,
    })
  }

  // ---- Vähennykset ----
  const pctCheck = (kind: LineKind, name: string, ref: string) => {
    const d = deductions.find((l) => l.kind === kind)
    if (!d) return
    const base = d.rate ?? slip.gross
    const pct = d.units
    if (pct === undefined) return
    const calc = r2((base * pct) / 100)
    const ok = Math.abs(calc - Math.abs(d.total)) <= 0.02 && Math.abs(base - slip.gross) <= 0.02
    checks.push({
      id: `vah-${kind}`,
      group: 'vahennykset',
      label: name,
      detail: `${String(pct).replace('.', ',')} % × ${eur(base)}`,
      expected: calc,
      paid: Math.abs(d.total),
      diff: r2(Math.abs(d.total) - calc),
      status: ok ? 'ok' : 'warn',
      ref,
      explanation: ok
        ? undefined
        : Math.abs(base - slip.gross) > 0.02
          ? `Maksun peruste ${eur(base)} poikkeaa bruttopalkasta ${eur(slip.gross)}.`
          : `${String(pct).replace('.', ',')} % × ${eur(base)} = ${eur(calc)}, laskelmalla ${eur(Math.abs(d.total))}.`,
    })
  }
  pctCheck('tyel', 'Työeläkemaksu (TyEL)', 'TyEL-laki')
  pctCheck('tvm', 'Työttömyysvakuutusmaksu', 'TVM-laki')

  // Ennakonpidätys tulee Verohallinnon verokortista: näytetään tietona (miten pidätys muodostui), ei tarkisteta.
  const tax = deductions.find((l) => l.kind === 'ennakko')
  if (tax) {
    let detail = 'Verokortin mukaan'
    let explanation: string | undefined
    if (slip.tax && tax.units !== undefined) {
      // YKSIKÖT = tämän verokortin tulorajaan laskettu tulo tämä maksu mukaan lukien
      const before = tax.units - slip.gross
      const under = Math.max(0, Math.min(slip.gross, slip.tax.limit - before))
      const over = slip.gross - under
      detail = over > 0 && under > 0 ? `${eur(r2(under))} × ${slip.tax.p1} % + ${eur(r2(over))} × ${slip.tax.p2} %` : `${eur(slip.gross)} × ${over > 0 ? slip.tax.p2 : slip.tax.p1} %`
      explanation =
        (over > 0
          ? under > 0
            ? `Verokortin tuloraja ${eur(slip.tax.limit)} ylittyi tässä palkassa: tulorajaan laskettu tulo oli ennen maksua ${eur(r2(before))}, joten ${eur(r2(under))} pidätettiin ${slip.tax.p1} %:lla ja ${eur(r2(over))} ${slip.tax.p2} %:lla. Loppuvuoden palkoista pidätetään ${slip.tax.p2} %, ellei verokorttia muuteta.`
            : `Verokortin tuloraja ${eur(slip.tax.limit)} oli jo ylittynyt, joten pidätys on lisäprosentin ${slip.tax.p2} % mukainen.`
          : `Pidätys verokortin perusprosentilla ${slip.tax.p1} %. Tulorajaan (${eur(slip.tax.limit)}) on jäljellä ${eur(r2(slip.tax.limit - tax.units))}.`) +
        (slip.ytd ? ` Tulot vuoden alusta ${eur(slip.ytd.taxable)} ovat eri luku: tulorajaan lasketaan vain tämän verokortin voimaantulon jälkeinen tulo.` : '')
    }
    checks.push({
      id: 'vah-ennakko',
      group: 'vahennykset',
      label: 'Ennakonpidätys',
      detail,
      paid: Math.abs(tax.total),
      status: 'ok',
      info: true,
      ref: 'Verokortti',
      explanation,
    })
  }
  const netCalc = r2(slip.gross + sum(deductions.map((l) => l.total)))
  checks.push({
    id: 'vah-netto',
    group: 'vahennykset',
    label: 'Maksetaan (netto)',
    detail: 'Brutto − vähennykset',
    expected: netCalc,
    paid: slip.net,
    diff: r2(slip.net - netCalc),
    status: Math.abs(netCalc - slip.net) <= 0.02 ? 'ok' : 'err',
    ref: '',
    explanation: Math.abs(netCalc - slip.net) <= 0.02 ? undefined : `Brutto ${eur(slip.gross)} − vähennykset = ${eur(netCalc)}, mutta maksetaan ${eur(slip.net)}.`,
  })

  // ---- Ylityön maksuajankohta (TES § 36) ----
  const rhythm = expected.schedule.payRhythm
  if (rhythm && expected.schedule.overtime.rule === '3vk') {
    for (const p of expected.overtimePeriods) {
      if (!p.overtime) continue
      const due = tesDueDate(p.end, rhythm)
      const late = due !== undefined && slip.payDate > due
      checks.push({
        id: `ajoitus-${p.start}`,
        group: 'ajoitus',
        label: `Ylityöjakso ${dm(p.start)}–${dm(p.end)}`,
        detail: `${hm(p.overtime)} h ylityötä · maksu ${dm(slip.payDate)}${due ? ` · TES:n mukaan viim. ${dm(due)}` : ''}`,
        status: late ? 'warn' : 'ok',
        ref: '§ 36',
        explanation: late
          ? `TES § 36: ylityökorvaukset lasketaan 10 päivän kuluessa jakson päättymisestä ja maksetaan seuraavana palkanmaksupäivänä (${dm(due!)}). Tämä laskelma on myöhemmin. Jos paikallisesti on sovittu toisin, tämä voi olla kunnossa: tarkista luottamusmieheltä.`
          : undefined,
      })
    }
  }

  // ---- § 36: jakso, jonka ylityö kuuluisi tähän maksuun, mutta työnantaja maksaa sen myöhemmin ----
  for (const p of expected.overtimeDueHere ?? []) {
    const rate = expected.overtimeRate
    const amount = r2(p.ot50 * rate * 1.5 + p.ot100 * rate * 2)
    const paidLabel = expected.schedule.payRhythm === '2xkk' ? 'jakson päättymispuolikuun maksussa' : 'myöhemmin'
    checks.push({
      id: `ajoitus-tes-${p.start}`,
      group: 'ajoitus',
      label: `Ylityöjakso ${dm(p.start)}–${dm(p.end)} kuuluisi tähän maksuun`,
      detail: `${hm(p.overtime)} h ylityötä · noin ${eur(amount)} · TES:n mukaan ${dm(slip.payDate)}`,
      expected: amount,
      status: 'warn',
      ref: '§ 36',
      explanation:
        `TES § 36: ylityökorvaukset lasketaan 10 päivän kuluessa jakson päättymisestä (${dm(p.end)}) ja maksetaan seuraavana palkanmaksupäivänä, eli ${dm(slip.payDate)}. ` +
        `Jakson tunnit ${hm(p.hours)} h → ylityötä ${hm(p.overtime)} h. Työnantaja maksaa ylityön ${paidLabel}, joten se näkyy vasta seuraavalla laskelmalla. ` +
        `Summa on arvio (perusosa + korotus). Tätä ei lasketa tämän laskelman erotukseen. Jos paikallisesti on sovittu toisin, tämä voi olla kunnossa: tarkista luottamusmieheltä.`,
    })
  }

  // ---- Mahdolliset saatavat: § 10 ----
  if (expected.section10.length) {
    const paidS10 = r2(sum(earnings.filter((l) => /varallaolo|§\s*10|klo\s*24/i.test(l.label)).map((l) => l.total)))
    const list = expected.section10.map((x) => `${x.date.slice(8, 10)}.${x.date.slice(5, 7)}. ${x.edge} ${x.time} (${hm(x.hours)} h)`).join(', ')
    const amount = expected.section10Amount
    checks.push({
      id: 'saatava-s10',
      group: 'saatavat',
      label: 'Vuoro alkoi tai päättyi klo 24–06',
      detail: `${expected.section10.length} kertaa`,
      expected: amount,
      paid: paidS10,
      diff: amount !== undefined ? r2(paidS10 - amount) : undefined,
      status: amount !== undefined && paidS10 >= amount - 0.1 ? 'ok' : 'warn',
      ref: '§ 10',
      explanation: `TES § 10: vuoro ei saa alkaa eikä päättyä klo 24–06. Jos niin tehdään, maksetaan korvaus kuten varallaolosta (½ KTA) lähimpään sallittuun aikaan, ellei paikallisesti ole sovittu toisin. Kerrat: ${list}.${amount !== undefined ? ` Mahdollinen korvaus ${eur(amount)}.` : ' Korvauksen määrä vaatii KTA:n (laskelmalla).'} Kysy luottamusmieheltä, onko paikallinen sopimus. Tätä ei lasketa erotukseen.`,
    })
  }

  // § 16: toteutumatta jäänyt pitkä viikonloppu (pe 18 – ma 06 vähintään 4 viikon välein)
  for (const m of expected.longWeekends ?? []) {
    const paid = r2(sum(earnings.filter((l) => /pitkä\s*(viikonloppu|vkl)/i.test(l.label)).map((l) => l.total)))
    const mon = addDaysLocal(m.friday, 3)
    checks.push({
      id: `saatava-pitkavkl-${m.friday}`,
      group: 'saatavat',
      label: `Pitkä viikonloppu ${dm(m.friday)}–${dm(mon)} ei toteutunut`,
      detail: `${hm(m.hours)} h työtä pe 18 – ma 06 · korvaus +50 %`,
      expected: m.amount,
      paid,
      diff: r2(paid - m.amount),
      // Toteutumaton pitkä viikonloppu on maksettava korvaus → punainen, jos laskelmalla ei ole sitä
      status: paid >= m.amount - 0.01 ? 'ok' : 'err',
      ref: '§ 16, § 51',
      explanation:
        `TES § 16: vähintään neljän viikon välein annetaan vapaaksi pitkä viikonloppu perjantaista klo 18 maanantaihin klo 06. ` +
        `Edellinen vapaa pitkä viikonloppu tulosteiden mukaan alkoi ${dm(m.previousFree)}, eikä seuraavien neljän viikonlopun aikana ollut vapaata. ` +
        `Toteutumatta jääneestä maksetaan 50 %:lla korotettu tuntipalkka niiltä tunneilta, joilla pitkä viikonloppu ei toteutunut: ${hm(m.hours)} h × ${eur(m.rate)} × 50 % = ${eur(m.amount)}. ` +
        `Korvaus puuttuu laskelmalta: pyydä se palkanlaskennasta tai luottamusmieheltä. Jos työvuorolistaan oli suunniteltu jokin muu pitkä viikonloppu, korvaus määräytyy sen mukaan; paikallisesti tai kertaluonteisesti on myös voitu sopia toisin. Tätä ei lasketa erotukseen.`,
    })
  }

  // § 31: pidennys suunniteltuun vuoroon verrattuna; tulosteen TP ylitys on maksun peruste
  const ext = expected.extensions ?? []
  const short = ext.filter((x) => x.due > x.recorded)
  if (ext.length) {
    const fmt = (x: (typeof ext)[number]) =>
      `${dm(x.date)} suunniteltu ${x.planned.start}–${x.planned.end}, toteutunut ${x.start}–${x.end}: pidennys ${hm(x.minutes / 60)} h → ${x.due} h, tulosteella ${hm(x.recorded)} h`
    const missing = short.reduce((a, x) => a + (x.due - x.recorded), 0)
    checks.push({
      id: 'saatava-pidennys',
      group: 'saatavat',
      label: 'Työvuoron pidennys',
      detail: short.length ? `${short.length} vuoroa: mahdollisesti ${hm(missing)} h maksamatta` : `${ext.length} vuoroa tarkistettu`,
      status: short.length ? 'warn' : 'ok',
      ref: '§ 31',
      explanation:
        `TES § 31: kun vuoroa pidennetään vähintään 20 min, maksetaan ylimääräinen tunnin palkka; yli tunnin pidennyksestä kahden tunnin palkka. Alun ja lopun pidennykset lasketaan yhteen. ` +
        `Vertailu tehdään tulosteen Suunnitellut-sarakkeeseen. Jos vuoro muutettiin jo ennen edellisen vuoron päättymistä, kyse on listamuutoksesta eikä pidennyksestä, joten tarkista ero. ${ext.map(fmt).join('; ')}. Tätä ei lasketa erotukseen.`,
    })
  }

  // Punaiset saatavat (laskelmalta puuttuva korvaus) kuuluvat odotettuun palkkaan; keltaiset ovat tulkinnanvaraisia
  const claims = r2(checks.filter((c) => c.group === 'saatavat' && c.status === 'err' && !c.info).reduce((a, c) => a + Math.max(0, -(c.diff ?? 0)), 0))
  const expectedGross = r2(expected.gross + claims)
  const paidGross = slip.gross
  const counts = { ok: 0, warn: 0, err: 0 }
  for (const c of checks) if (!c.info) counts[c.status]++
  return {
    checks,
    expectedGross,
    paidGross,
    claims,
    diff: r2(paidGross - expectedGross),
    status: checks.reduce<CheckStatus>((a, c) => worst(a, c.status), 'ok'),
    counts,
  }
}

const addDaysLocal = (date: string, n: number) => new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
