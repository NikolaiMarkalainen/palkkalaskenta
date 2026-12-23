// Työjakso (kolmiviikkoisjakso, TES § 29): tunnit vuoroittain ja viikoittain, lisätunnit, ylityö,
// lisätyö sopimustunneista ja se palkanmaksupäivä, jolla jakson ylityö maksetaan (sekä TES § 36 -takaraja).
import type { HourCategory, Hours, Profile } from '../lib/types'
import { addDays, hoursWithin, periodOvertime, type OvertimePeriod } from './expected'
import { payDatesBetween, payScheduleFor, tesDueDate, threeWeekPeriodOf, type Range } from './schedule'
import { shiftMinutes, splitShift, type ShiftSplit, type ShiftTimes } from './shiftHours'

export interface WorkPeriodShift<S extends ShiftTimes = ShiftTimes> extends ShiftSplit {
  shift: S
  /** Viikko jaksossa 1–3 */
  week: number
  /** Jakson kumulatiiviset tunnit tämän vuoron jälkeen */
  cumulative: number
  /** Tämän vuoron tunneista ylityörajan yli menevä osa (havainnollistus; § 29 lasketaan koko jaksosta) */
  overLimit: number
}

export interface WorkPeriodWeek {
  week: number
  start: string
  end: string
  hours: number
  shifts: number
}

export interface WorkPeriodSummary<S extends ShiftTimes = ShiftTimes> extends Range {
  shifts: WorkPeriodShift<S>[]
  weeks: WorkPeriodWeek[]
  /** Lisätuntien summat (poissaolot eivät kerrytä lisiä) */
  totals: Hours
  /** Kaikki työaikaan luettavat tunnit (sis. poissaolot) */
  hours: number
  worked: number
  absence: number
  callIn: number
  limit: number
  contractHours?: number
  /** Tunteja ylityörajaan; 0 jos ylitetty */
  toLimit: number
  overtime: OvertimePeriod
  /** Maksupäivä, jonka laskelmalla jakson ylityö maksetaan työnantajan rytmin mukaan */
  payDate?: string
  /** TES § 36: viimeinen maksupäivä (10 pv laskenta-aika + seuraava maksupäivä) */
  tesDue?: string
  late: boolean
  /** Jakso on vielä kesken (päättyy tämän päivän jälkeen) */
  ongoing: boolean
}

type ProfileLike = Pick<Profile, 'payType' | 'payRhythm' | 'periodAnchor'> & Partial<Pick<Profile, 'contractHours' | 'overtimeLimit'>>

const r4 = (v: number) => Math.round(v * 10000) / 10000

export function workPeriodOf(date: string, profile: ProfileLike): Range {
  return threeWeekPeriodOf(date, profile.periodAnchor)
}

export function movePeriod(p: Range, n: number): Range {
  return { start: addDays(p.start, 21 * n), end: addDays(p.end, 21 * n) }
}

/** Maksupäivä, jonka erittelyyn tämän jakson ylityö kuuluu (payScheduleFor-säännön mukaan) */
export function overtimePayDate(p: Range, profile: ProfileLike): string | undefined {
  return payDatesBetween(p.end, addDays(p.end, 70), profile.payRhythm).find((d) => {
    const o = payScheduleFor(d, profile).overtime
    return o.rule === '3vk' && o.periods.some((x) => x.start === p.start)
  })
}

export function summarizeWorkPeriod<S extends ShiftTimes>(p: Range, all: S[], profile: ProfileLike, today?: string): WorkPeriodSummary<S> {
  const limit = profile.overtimeLimit || 120
  const contractHours = profile.contractHours ?? undefined
  const list = all.filter((s) => s.date >= p.start && s.date <= p.end).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))

  let cum = 0
  const totals: Hours = {}
  const shifts: WorkPeriodShift<S>[] = list.map((s) => {
    const sp = splitShift(s)
    const before = cum
    cum += hoursWithin(s, p.start, p.end)
    if (!s.absence) for (const [k, v] of Object.entries(sp.hours) as [HourCategory, number][]) totals[k] = r4((totals[k] ?? 0) + v)
    const week = Math.floor((Date.parse(s.date) - Date.parse(p.start)) / (7 * 86400000)) + 1
    return { ...sp, shift: s, week, cumulative: r4(cum), overLimit: r4(Math.max(0, cum - Math.max(before, limit))) }
  })

  const weeks: WorkPeriodWeek[] = [1, 2, 3].map((w) => {
    const ws = shifts.filter((s) => s.week === w)
    return { week: w, start: addDays(p.start, (w - 1) * 7), end: addDays(p.start, w * 7 - 1), hours: r4(ws.reduce((a, s) => a + s.total, 0)), shifts: ws.length }
  })

  // Jakson tunnit kalenteripäivittäin: myös edellisenä päivänä alkaneen vuoron keskiyön jälkeinen osa
  const overtime = periodOvertime(all.filter((s) => s.date >= addDays(p.start, -1) && s.date <= p.end), [p], limit, contractHours ?? undefined)[0]
  const payDate = overtimePayDate(p, profile)
  const tesDue = tesDueDate(p.end, profile.payRhythm)
  return {
    ...p,
    shifts,
    weeks,
    totals,
    hours: overtime.hours,
    worked: r4(overtime.hours - overtime.absence),
    absence: overtime.absence,
    callIn: r4(list.reduce((a, s) => a + (s.callIn ?? 0), 0)),
    limit,
    ...(contractHours !== undefined ? { contractHours } : {}),
    toLimit: r4(Math.max(0, limit - overtime.hours)),
    overtime,
    payDate,
    tesDue,
    late: !!payDate && !!tesDue && payDate > tesDue,
    ongoing: today !== undefined && p.end >= today,
  }
}
