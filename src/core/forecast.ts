// Ennustelaskelma: tulevan maksun palkkaerät vuoroista ja vähennykset viimeisimmän laskelman
// verokortin, kertymän ja maksuprosenttien mukaan. Ei arvausta: jokainen oletus kerrotaan huomautuksena.
import type { Profile } from '../lib/types'
import { expectedPay, type ExpectedLine, type ExpectedPay } from './expected'
import type { LineKind, ParsedPayslip } from './import/payslip'
import { payDatesBetween, payScheduleFor, type PaySchedule } from './schedule'
import type { ShiftTimes } from './shiftHours'

/** Työnantajan palkkalajikoodit (laskelmalta); käytetään, jos laskelmalla ei ole samaa erää */
export const DEFAULT_CODES: Partial<Record<LineKind, string>> = {
  tuntipalkka: '11005', ylityoPerus: '20000', ylityo50: '20050', su: '20114',
  ilta: '30001', yo: '30002', suIlta: '30005', suYo: '30006', la: '30060',
}

/** Oletusprosentit, jos laskelmaa ei ole (työntekijän TyEL 17–52 v ja TVM 2026) */
const DEFAULT_TYEL = 7.3
const DEFAULT_TVM = 0.89

export interface PredictedLine extends ExpectedLine {
  code?: string
}

export interface PredictedDeduction {
  kind: 'tyel' | 'tvm' | 'ennakko'
  code: string
  label: string
  detail: string
  amount: number
}

export interface PredictedSlip {
  payDate: string
  schedule: PaySchedule
  lines: PredictedLine[]
  gross: number
  deductions: PredictedDeduction[]
  /** Netto; puuttuu, jos ennakonpidätystä ei voitu laskea */
  net?: number
  /** Verokortin tulorajaan laskettu tulo ennen tätä maksua (arvio) */
  cardIncomeBefore?: number
  /** Tulot vuoden alusta tämän maksun jälkeen (arvio; laskelman "Kertymä vuoden alusta" + ennusteet) */
  ytdAfter?: number
  /** Laskelma, jonka verokorttia ja prosentteja käytettiin */
  basis?: string
  expected: ExpectedPay
  notes: string[]
}

const r2 = (v: number) => Math.round(v * 100) / 100
const eur = (v: number) => `${v.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' ')} €`

function grossFor(payDate: string, profile: Profile, shifts: ShiftTimes[], kta?: number): number {
  try {
    return expectedPay({ schedule: payScheduleFor(payDate, profile), shifts, profile, payDate, kta }).gross
  } catch {
    return 0
  }
}

/**
 * @param slips tallennetut laskelmat (mikä tahansa järjestys); pohjaksi otetaan uusin ennen maksupäivää
 */
export function predictPayslip(payDate: string, profile: Profile, shifts: ShiftTimes[], slips: ParsedPayslip[]): PredictedSlip {
  const notes: string[] = []
  const basis = slips.filter((s) => s.payDate < payDate).sort((a, b) => b.payDate.localeCompare(a.payDate))[0]
  const kta = basis?.kta ?? (profile.kta || undefined)
  const schedule = payScheduleFor(payDate, profile)
  const expected = expectedPay({ schedule, shifts, profile, payDate, kta })

  // Koodit: ensin pohjalaskelman samanlajinen erä, sitten oletus
  const codeOf = (kind: LineKind) => basis?.lines.find((l) => l.kind === kind)?.code ?? DEFAULT_CODES[kind]
  const lines: PredictedLine[] = expected.lines.map((l) => ({ ...l, code: l.extra?.code ?? codeOf(l.kind) }))
  const gross = expected.gross

  // TyEL ja TVM: pohjalaskelman prosentit
  const pct = (kind: 'tyel' | 'tvm', fallback: number) => {
    const l = basis?.lines.find((x) => x.kind === kind)
    return { pct: l?.units ?? fallback, code: l?.code ?? (kind === 'tyel' ? '90100' : '90200'), from: !!l?.units }
  }
  const deductions: PredictedDeduction[] = []
  const year = payDate.slice(0, 4)
  const newYear = !!basis && basis.payDate.slice(0, 4) !== year
  for (const [kind, label, fb] of [['tyel', 'Työeläkemaksu (TyEL)', DEFAULT_TYEL], ['tvm', 'Työttömyysvakuutusmaksu', DEFAULT_TVM]] as const) {
    const p = pct(kind, fb)
    deductions.push({ kind, code: p.code, label, detail: `${String(p.pct).replace('.', ',')} % × ${eur(gross)}`, amount: r2((gross * p.pct) / 100) })
    if (!p.from) notes.push(`${label}: oletus ${String(p.pct).replace('.', ',')} % (ei laskelmaa, josta prosentti luettaisiin).`)
  }
  if (newYear) notes.push(`Uusi vuosi ${year}: TyEL- ja TVM-prosentit sekä verokortti voivat muuttua. Ennuste käyttää ${basis.payDate.slice(0, 4)} arvoja.`)

  // Ennakonpidätys: verokortti + tuloraja; kertymä = pohjalaskelman kertymä + väliin jäävien maksujen ennuste
  let net: number | undefined
  let cardIncomeBefore: number | undefined
  let ytdAfter: number | undefined
  const taxLine = basis?.lines.find((l) => l.kind === 'ennakko')
  if (basis?.tax) {
    const between = payDatesBetween(basis.payDate, payDate, profile.payRhythm).filter((d) => d > basis.payDate && d < payDate)
    const mid = between.filter((d) => d.slice(0, 4) === year).reduce((a, d) => a + grossFor(d, profile, shifts, kta), 0)
    // Tulorajaan laskettu tulo = laskelman ennakkorivin YKSIKÖT (tämän verokortin kertymä), ei vuoden alun kertymä
    const counted = basis.tax.counted ?? taxLine?.units
    if (counted === undefined && !newYear) notes.push('Laskelmalta ei löytynyt verokortin tulorajaan laskettua tuloa; arvio käyttää vain laskelman bruttoa.')
    cardIncomeBefore = r2((newYear ? 0 : (counted ?? basis.gross)) + mid)
    if (basis.ytd) ytdAfter = r2((newYear ? 0 : basis.ytd.taxable) + mid + gross)
    if (between.length) notes.push(`Kertymiin lisätty ${between.length} välissä olevan maksun ennuste (${eur(r2(mid))}), koska niiden laskelmia ei ole tallennettu.`)
    const { p1, p2, limit } = basis.tax
    const under = Math.max(0, Math.min(gross, limit - cardIncomeBefore))
    const over = gross - under
    const amount = r2((under * p1 + over * p2) / 100)
    deductions.push({
      kind: 'ennakko',
      code: taxLine?.code ?? '90000',
      label: 'Ennakonpidätys',
      detail: over > 0 && under > 0 ? `${eur(r2(under))} × ${p1} % + ${eur(r2(over))} × ${p2} %` : `${eur(gross)} × ${over > 0 ? p2 : p1} %`,
      amount,
    })
    if (over > 0 && !newYear) {
      notes.push(
        under > 0
          ? `Verokortin tuloraja ${eur(limit)} ylittyy tässä maksussa: ${eur(r2(under))} pidätetään ${p1} % ja loput ${p2} %.`
          : `Verokortin tuloraja ${eur(limit)} on jo ylittynyt (tulorajaan laskettu ${eur(cardIncomeBefore)}), joten koko maksusta pidätetään ${p2} % vuoden loppuun, ellei verokorttia muuteta.`,
      )
    } else if (!newYear) notes.push(`Tulorajaan jäljellä ${eur(r2(limit - cardIncomeBefore - gross))} tämän maksun jälkeen.`)
    net = r2(gross - deductions.reduce((a, d) => a + d.amount, 0))
  } else {
    notes.push('Ennakonpidätystä ei voi laskea: tuo palkkalaskelma, josta verokortin prosentit ja tuloraja luetaan.')
  }

  const assumed = expected.lines.filter((l) => l.certainty === 'oletus').map((l) => l.label.toLowerCase())
  if (assumed.length) notes.push(`Oletukseen perustuvat erät (merkitty): ${assumed.join(', ')}.`)
  if (expected.section10Amount) notes.push(`Mahdollinen § 10 -korvaus ${eur(expected.section10Amount)} ei ole mukana bruttossa.`)

  return { payDate, schedule, lines, gross, deductions, net, cardIncomeBefore, ytdAfter, basis: basis?.payDate, expected, notes }
}
