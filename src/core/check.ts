// Koko tarkistus yhdellä kutsulla: maksupäivän jaksot → odotettu palkka → vertailu.

import type { Profile } from '../lib/types'
import { compare, type Comparison } from './compare'
import { baseHourly, expectedPay, type ExpectedPay } from './expected'
import { ktaByQuarter } from './kta'
import type { ParsedPayslip } from './import/payslip'
import { payScheduleFor, type PaySchedule } from './schedule'
import type { ShiftTimes } from './shiftHours'

export interface CheckResult {
  schedule: PaySchedule
  expected: ExpectedPay
  comparison?: Comparison
  /** Virhe, jos TES-taulukosta ei löydy palkkaa (esim. vanha jakso) */
  error?: string
}

/** Odotettu palkka maksupäivälle ja (jos laskelma annettu) vertailu siihen */
/**
 * @param knownKta KTA muualta (esim. viimeisin laskelma), jos tällä laskelmalla ei ole; viimeisenä profiilin KTA
 */
export function checkPay(payDate: string, profile: Profile, shifts: ShiftTimes[], slip?: ParsedPayslip, knownKta?: number, otherSlips: ParsedPayslip[] = []): CheckResult {
  const schedule = payScheduleFor(payDate, profile)
  const kta = slip?.kta ?? knownKta ?? (profile.kta || undefined)
  try {
    const expected = expectedPay({ schedule, shifts, profile, payDate, kta })
    const comparison = slip ? compare(expected, slip) : undefined
    if (comparison) followLateOvertime(comparison, expected, payDate, profile, otherSlips)
    if (comparison && slip) checkKta(comparison, slip, profile, otherSlips)
    return { schedule, expected, comparison }
  } catch (e) {
    const expected = expectedPay({ schedule: { ...schedule, base: { start: payDate, end: payDate }, supplements: { start: payDate, end: payDate }, overtime: { rule: 'vko', limit: 40 } }, shifts: [], profile: { ...profile, extras: [] } })
    return { schedule, expected, error: e instanceof Error ? e.message : String(e) }
  }
}

const OT_KINDS = new Set(['ylityoPerus', 'ylityo50', 'ylityo100'])
const hmm = (h: number) => `${Math.floor(h + 1e-9)}:${String(Math.round((h - Math.floor(h + 1e-9)) * 60)).padStart(2, '0')}`
const euro = (v: number) => `${v.toFixed(2).replace('.', ',')} €`
const dmy = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`

/**
 * TES § 36 -varoitus (ylityö kuuluisi tähän maksuun): etsi myöhempi laskelma, jolla jakson ylityö maksettiin,
 * ja kerro, maksettiinko se ja milloin.
 */
function followLateOvertime(c: Comparison, expected: ExpectedPay, payDate: string, profile: Profile, otherSlips: ParsedPayslip[]) {
  for (const check of c.checks) {
    if (!check.id.startsWith('ajoitus-tes-')) continue
    const start = check.id.slice('ajoitus-tes-'.length)
    const period = expected.overtimeDueHere.find((p) => p.start === start)
    if (!period) continue
    const later = otherSlips
      .filter((s) => s.payDate > payDate)
      .sort((a, b) => a.payDate.localeCompare(b.payDate))
      .find((s) => {
        const o = payScheduleFor(s.payDate, profile).overtime
        return o.rule === '3vk' && o.periods.some((p) => p.start === start)
      })
    if (!later) {
      check.explanation += ' Laskelmaa, jolla tämä jakso maksetaan, ei ole vielä tuotu: tuo se, niin tarkistus kertoo, maksettiinko ylityö.'
      continue
    }
    const lines = later.lines.filter((l) => OT_KINDS.has(l.kind))
    const hours = lines.filter((l) => l.kind !== 'ylityoPerus').reduce((a, l) => a + (l.qty ?? 0), 0)
    const total = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100
    if (hours >= period.overtime - 0.01) {
      check.detail = `${hmm(period.overtime)} h ylityötä · maksettu myöhässä ${dmy(later.payDate)} (${euro(total)}) · TES:n mukaan ${dmy(payDate)}`
      check.explanation += ` Ylityö maksettiin ${dmy(later.payDate)} laskelmalla: ${hmm(hours)} h, yhteensä ${euro(total)}. Raha on siis saatu, mutta myöhässä.`
    } else {
      check.status = 'err'
      check.detail = `${hmm(period.overtime)} h ylityötä · ${dmy(later.payDate)} laskelmalla vain ${hmm(hours)} h`
      check.explanation += ` Jakson ylityö olisi pitänyt näkyä ${dmy(later.payDate)} laskelmalla, mutta siellä on ylityötä vain ${hmm(hours)} h (${euro(total)}). Tarkista luottamusmieheltä tai palkanlaskennasta.`
    }
  }
}

/** TES § 34: laskelman KTA vs edellisen neljänneksen laskelmista laskettu (vain, jos neljänneksen kaikki maksut on tuotu) */
function checkKta(c: Comparison, slip: ParsedPayslip, profile: Profile, otherSlips: ParsedPayslip[]) {
  if (!slip.kta) return
  const q = ktaByQuarter(otherSlips, profile.payRhythm, (d) => baseHourly(profile, d)).find(
    (x) => slip.payDate >= x.appliesTo.start && slip.payDate <= x.appliesTo.end,
  )
  if (!q || !q.complete || q.kta === undefined) return
  const low = Math.min(q.kta, q.rawWithExtras ?? q.kta)
  const high = Math.max(q.kta, q.rawWithExtras ?? q.kta)
  const ok = slip.kta >= low - 0.02 && slip.kta <= high + 0.02
  const d = (x: string) => `${Number(x.slice(8, 10))}.${Number(x.slice(5, 7))}.`
  c.checks.push({
    id: 'kta',
    group: 'laskenta',
    label: 'Keskituntiansio (KTA)',
    detail: `laskelmalla ${euro(slip.kta)} · laskettu ${euro(q.kta)} (${q.quarter.replace('-Q', ' / Q')})`,
    expected: q.kta,
    paid: slip.kta,
    status: ok ? 'ok' : slip.kta < low ? 'err' : 'warn',
    ref: '§ 34',
    explanation:
      `TES § 34: KTA = vuosineljänneksen aikana työajalta maksettu palkka ilman ylityön korotusosia / työtunnit. ` +
      `Neljännes ${d(q.start)}–${d(q.end)}: ${euro(q.pay)} / ${hmm(q.hours)} h = ${euro(q.raw ?? 0)}` +
      `${q.rawWithExtras !== undefined && q.rawWithExtras !== q.raw ? ` (hälytys- ja pidennyskorvaus mukana ${euro(q.rawWithExtras)})` : ''}` +
      `${q.floor && (q.raw ?? 0) < q.floor ? `; alle taulukkopalkan, joten ${euro(q.floor)}` : ''}. ` +
      (ok ? 'Laskelman KTA vastaa tätä.' : slip.kta < low ? 'Laskelman KTA on pienempi: sairausajan ja muiden KTA-erien palkka jää liian pieneksi.' : 'Laskelman KTA on suurempi kuin laskettu.'),
  })
  c.counts[c.checks.at(-1)!.status]++
}
