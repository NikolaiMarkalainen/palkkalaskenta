// Keskituntiansio (KTA), TES § 34:
//   KTA = vuosineljänneksen aikana työajalta maksettu palkka (ilman ylityön ja hätätyön korotusosia)
//         / vastaavat työtunnit. Jos KTA jää alle taulukkopalkan, käytetään taulukkopalkkaa.
// Tulkinnat (docs/tes-analyysi.md, Avoimet kysymykset):
//   - "aikana maksettu" = laskelmat, joiden maksupäivä on neljänneksellä.
//   - Uusi KTA on käytössä seuraavan neljänneksen ensimmäisestä maksusta alkaen (laskelmat: 15.10. vaihtui).
//   - Mukaan: tuntipalkka (myös koulutus), ylityön perusosa, ilta-/yö-/la-lisät ja su-/erityislauantaikorotukset.
//     Pois: ylityön 50/100 % korotukset ja niiden lisäkorotukset, sairausajan palkka (ei työaikaa),
//     hälytysraha ja pidennyskorvaus (ylimääräinen palkka ilman työtunteja; näytetään vaihtoehtona).

import type { LineKind, ParsedPayslip } from './import/payslip'
import { payDatesBetween } from './schedule'
import type { Profile } from '../lib/types'

const PAY_KINDS = new Set<LineKind>(['tuntipalkka', 'koulutus', 'ylityoPerus', 'su', 'erla', 'ilta', 'yo', 'suIlta', 'suYo', 'erlaIlta', 'erlaYo', 'la'])
const HOUR_KINDS = new Set<LineKind>(['tuntipalkka', 'koulutus', 'ylityoPerus'])
const EXTRA_KINDS = new Set<LineKind>(['halytys', 'pidennys'])
const OT_INCREMENT_KINDS = new Set<LineKind>(['ylityo50', 'ylityo100', 'ylityoIlta', 'ylityoYo'])

export interface QuarterKta {
  /** esim. 2026-Q4 */
  quarter: string
  start: string
  end: string
  payDates: string[]
  /** Kaikki neljänneksen maksupäivät tuotu */
  complete: boolean
  missing: string[]
  /** KTA:han laskettu palkka ja tunnit */
  pay: number
  hours: number
  /** Pois jätetyt: ylityökorotukset, hälytys/pidennys, sairausaika */
  excluded: { overtimeIncrements: number; extras: number; sick: number }
  /** Laskettu KTA (ennen taulukkopalkkavertailua) */
  raw?: number
  /** Vaihtoehto: hälytysraha ja pidennyskorvaus mukana */
  rawWithExtras?: number
  /** Taulukkopalkka (alaraja) */
  floor?: number
  /** Käytettävä KTA = max(raw, taulukkopalkka) */
  kta?: number
  /** Seuraava neljännes, jolla tätä KTA:ta käytetään */
  appliesTo: { quarter: string; start: string; end: string }
  /** Laskelmilla näkyvä KTA seuraavalla neljänneksellä */
  slipKta: number[]
}

const r2 = (v: number) => Math.round(v * 100) / 100
const r4 = (v: number) => Math.round(v * 10000) / 10000
const pad = (n: number) => String(n).padStart(2, '0')

export function quarterOf(date: string): { quarter: string; start: string; end: string } {
  const y = Number(date.slice(0, 4))
  const q = Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1
  const endMonth = q * 3
  const lastDay = new Date(y, endMonth, 0).getDate()
  return { quarter: `${y}-Q${q}`, start: `${y}-${pad(endMonth - 2)}-01`, end: `${y}-${pad(endMonth)}-${pad(lastDay)}` }
}

function nextQuarter(q: { end: string }) {
  const d = new Date(Date.parse(q.end + 'T12:00:00Z') + 2 * 86400000).toISOString().slice(0, 10)
  return quarterOf(d)
}

/** KTA neljänneksittäin tuoduista laskelmista (uusin ensin) */
export function ktaByQuarter(slips: ParsedPayslip[], rhythm: Profile['payRhythm'], tableRate: (date: string) => number | undefined): QuarterKta[] {
  const groups = new Map<string, ParsedPayslip[]>()
  for (const s of slips) {
    const q = quarterOf(s.payDate).quarter
    groups.set(q, [...(groups.get(q) ?? []), s])
  }
  const out: QuarterKta[] = []
  for (const list of groups.values()) {
    const q = quarterOf(list[0].payDate)
    const lines = list.flatMap((s) => s.lines)
    const sum = (set: Set<LineKind>) => lines.filter((l) => set.has(l.kind)).reduce((a, l) => a + l.total, 0)
    const pay = r2(sum(PAY_KINDS))
    const hours = r4(lines.filter((l) => HOUR_KINDS.has(l.kind)).reduce((a, l) => a + (l.qty ?? 0), 0))
    const extras = r2(sum(EXTRA_KINDS))
    const payDates = list.map((s) => s.payDate).sort()
    const expectedDates = payDatesBetween(q.start, q.end, rhythm)
    const missing = expectedDates.filter((d) => !payDates.includes(d))
    const raw = hours > 0 ? r2(pay / hours) : undefined
    const floor = tableRate(q.end)
    const appliesTo = nextQuarter(q)
    out.push({
      ...q,
      payDates,
      complete: missing.length === 0,
      missing,
      pay,
      hours,
      excluded: { overtimeIncrements: r2(sum(OT_INCREMENT_KINDS)), extras, sick: r2(sum(new Set<LineKind>(['sairaus']))) },
      raw,
      rawWithExtras: hours > 0 ? r2((pay + extras) / hours) : undefined,
      floor,
      kta: raw !== undefined ? Math.max(raw, floor ?? 0) : undefined,
      appliesTo,
      slipKta: [...new Set(slips.filter((s) => s.payDate >= appliesTo.start && s.payDate <= appliesTo.end && s.kta).map((s) => s.kta!))],
    })
  }
  return out.sort((a, b) => b.quarter.localeCompare(a.quarter))
}
