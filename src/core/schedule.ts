// Mitkä työjaksot kuuluvat mihinkin palkanmaksuun (TES § 36, liite 5 ja työnantajan aikataulu).
//
// Tuntipalkkainen, 2×/kk (TES liite 5; vahvistettu laskelmasta 15.12.2026 ja TyövuoroVelhon 50 %-sarakkeesta):
//   peruspalkka ja lisät samalta puolikuulta (1.–15. → kuun lopussa, 16.–loppu → seuraavan kuun 15.)
//   ylityö kolmiviikkoisjaksoittain (§ 29, > 120 h): jakso maksetaan sen puolikuun mukana, jolla jakso päättyy
//   (esim. 2.–22.11. → 16.–30.11. → maksu 15.12.). Laskelman nimike "vko" on harhaanjohtava.
//
// Kuukausipalkkainen, 1×/kk (työnantajan aikataulu 2026, kuukausipalkkaiset):
//   kuukausipalkka kuluvalta kuulta; lisät ed. kuun 16. – kuluvan kuun 15.;
//   ylityö kolmiviikkoisjaksoittain (ankkuri ma, 21 pv, > 120 h: 18 h +50 %, loput +100 %).
//   Jakso maksetaan sinä kuuna, jonka 15. päivään mennessä se on päättynyt
//   (päättyy ed. kuun 16. – kuluvan kuun 15.).
//
// TES § 36: ylityö lasketaan 10 pv:n kuluessa jakson päättymisestä ja maksetaan seuraavana
// palkanmaksupäivänä. tesDueDate kertoo, milloin maksu viimeistään kuuluisi; myöhempi maksu raportoidaan.

import type { Profile } from '../lib/types'
import { addDays } from './expected'
import { periodOf } from './periods'

export interface Range {
  start: string
  end: string
}

export type OvertimeRule = { rule: 'vko'; limit: number } | { rule: '3vk'; limit: number; periods: Range[]; contractHours?: number }

export interface PaySchedule {
  payDate: string
  payRhythm: Profile['payRhythm']
  /** Työaika, jolta tunti- tai kuukausipalkka maksetaan */
  base: Range
  /** Työaika, jolta ilta-, yö-, la-, su- ym. lisät maksetaan */
  supplements: Range
  overtime: OvertimeRule
  /** Työaika, jolta vuorot tarvitaan (lisät + ylityön koko viikot/jaksot) */
  needed: Range
  /**
   * 3 vk jaksot, joiden ylityö TES § 36:n mukaan kuuluisi tähän maksuun (10 pv laskenta-aika + seuraava
   * maksupäivä), mutta jotka työnantajan käytännössä (jakson päättymispuolikuu) maksetaan myöhemmin
   */
  tesDue: Range[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const ym = (date: string) => date.slice(0, 7)
const lastDayOf = (y: number, m: number) => new Date(y, m, 0).getDate()
const monthRange = (y: number, m: number): Range => ({ start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(lastDayOf(y, m))}` })

const daysBetween = (a: string, b: string) => {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/** Kolmiviikkoisjakso, johon päivä kuuluu (ankkuri = jakson alku, maanantai) */
export function threeWeekPeriodOf(date: string, anchor: string): Range {
  const n = Math.floor(daysBetween(anchor, date) / 21)
  const start = addDays(anchor, n * 21)
  return { start, end: addDays(start, 20) }
}

/** Kolmiviikkoisjaksot, jotka päättyvät välillä [from, to] */
export function threeWeekPeriodsEnding(from: string, to: string, anchor: string): Range[] {
  const out: Range[] = []
  let p = threeWeekPeriodOf(addDays(from, -20), anchor)
  while (p.end <= to) {
    if (p.end >= from) out.push(p)
    p = { start: addDays(p.start, 21), end: addDays(p.end, 21) }
  }
  return out
}

/** Palkkaerien jaksot maksupäivälle */
export function payScheduleFor(
  payDate: string,
  profile: Pick<Profile, 'payType' | 'payRhythm' | 'periodAnchor'> & Partial<Pick<Profile, 'contractHours' | 'overtimeLimit'>>,
): PaySchedule {
  const [y, m, d] = payDate.split('-').map(Number)
  const limit = profile.overtimeLimit || 120
  const contract = profile.contractHours
  const ot = (periods: Range[]): OvertimeRule => ({ rule: '3vk', limit, periods, ...(contract !== undefined && contract !== null ? { contractHours: contract } : {}) })
  const payRhythm = profile.payRhythm

  if (profile.payRhythm === '2xkk') {
    // Maksu kuun puolivälissä → ed. kuun 16.–loppu; kuun lopussa → saman kuun 1.–15.
    const workDate = d <= 20 ? addDays(`${ym(payDate)}-01`, -1) : `${ym(payDate)}-01`
    const p = periodOf(workDate, '2xkk')
    const range = { start: p.start, end: p.end }
    // Ylityö 3 vk jaksoista, jotka päättyvät tällä puolikuulla
    const periods = threeWeekPeriodsEnding(range.start, range.end, profile.periodAnchor)
    const tesDue = dueHere(payDate, payRhythm, profile.periodAnchor, periods)
    return { payDate, payRhythm, base: range, supplements: range, overtime: ot(periods), needed: union(range, [...periods, ...tesDue]), tesDue }
  }

  // 1×/kk
  const prevEnd = addDays(`${ym(payDate)}-01`, -1)
  const supplements = { start: `${prevEnd.slice(0, 8)}16`, end: `${ym(payDate)}-15` }
  const base = profile.payType === 'kk' ? monthRange(y, m) : supplements
  const periods = threeWeekPeriodsEnding(supplements.start, supplements.end, profile.periodAnchor)
  const tesDue = dueHere(payDate, payRhythm, profile.periodAnchor, periods)
  return { payDate, payRhythm, base, supplements, overtime: ot(periods), needed: union(supplements, [...periods, ...tesDue]), tesDue }
}

/** Jaksot, joiden TES § 36 -eräpäivä on tämä maksupäivä, mutta joita ei makseta tässä */
function dueHere(payDate: string, rhythm: Profile['payRhythm'], anchor: string, paidHere: Range[]): Range[] {
  return threeWeekPeriodsEnding(addDays(payDate, -60), payDate, anchor).filter(
    (p) => tesDueDate(p.end, rhythm) === payDate && !paidHere.some((x) => x.start === p.start),
  )
}

function union(r: Range, extra: Range[]): Range {
  return extra.reduce((a, p) => ({ start: p.start < a.start ? p.start : a.start, end: p.end > a.end ? p.end : a.end }), r)
}

/** Maksupäivät (rytmin mukaan) annettujen päivien välillä */
export function payDatesBetween(from: string, to: string, rhythm: Profile['payRhythm']): string[] {
  const out = new Set<string>()
  let d = addDays(from, -45)
  while (d <= addDays(to, 45)) {
    const p = periodOf(d, rhythm).payDate
    if (p >= from && p <= to) out.add(p)
    d = addDays(d, 5)
  }
  return [...out].sort()
}

/** TES § 36: ylityöjakson viimeinen sallittu maksupäivä = ensimmäinen maksupäivä 10 pv:n laskenta-ajan jälkeen */
export function tesDueDate(periodEnd: string, rhythm: Profile['payRhythm']): string {
  const ready = addDays(periodEnd, 10)
  return payDatesBetween(ready, addDays(ready, 62), rhythm)[0]
}

/**
 * Seuraavat maksupäivät tästä päivästä alkaen (myös tämä päivä), joille ei vielä ole laskelmaa.
 * Huom: kuluvan työjakson maksu (esim. 16.–31.12. → 15.1.) ei ole seuraava maksu, jos aiemman jakson maksu on vielä tulossa.
 */
export function upcomingPayDates(today: string, rhythm: Profile['payRhythm'], paid: Iterable<string> = [], n = 3): string[] {
  const have = new Set(paid)
  return payDatesBetween(today, addDays(today, 31 * (n + 1)), rhythm).filter((d) => !have.has(d)).slice(0, n)
}
