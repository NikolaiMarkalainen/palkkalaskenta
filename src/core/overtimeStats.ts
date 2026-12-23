// Ylityö 3 vk jaksoittain: tehty (vuoroista, § 29) vs maksettu (laskelmalta). Ylityö maksetaan jakson jälkeen,
// joten maksupäivittäinen kaavio ei kerro, milloin ylityö tehtiin.
import { periodOvertime } from './expected'
import type { ParsedPayslip } from './import/payslip'
import { payDatesBetween, payScheduleFor, tesDueDate } from './schedule'
import type { ShiftTimes } from './shiftHours'
import type { Profile } from '../lib/types'

export interface OvertimeByPeriod {
  start: string
  end: string
  /** Tehty ylityö vuoroista; puuttuu, jos jakson vuoroja ei ole tuotu kattavasti */
  worked?: number
  /** Laskelmilla maksettu (50 % + 100 % tunnit); puuttuu, jos maksun laskelmaa ei ole tuotu */
  paid?: number
  /** Maksupäivä, jolla työnantaja maksaa (tuodun laskelman tai maksurytmin mukaan) */
  payDate: string
  /** TES § 36: viimeinen maksupäivä */
  due: string
  /** Jakso jatkuu tuotujen vuorojen jälkeen: tehty on tähänastinen */
  partial?: boolean
}

const r4 = (v: number) => Math.round(v * 10000) / 10000
const otHours = (s: ParsedPayslip) => s.lines.filter((l) => l.kind === 'ylityo50' || l.kind === 'ylityo100').reduce((a, l) => a + (l.qty ?? 0), 0)

type ProfileLike = Pick<Profile, 'payType' | 'payRhythm' | 'periodAnchor' | 'overtimeLimit'> & Partial<Pick<Profile, 'contractHours'>>

/** Jaksot vanhimmasta uusimpaan: tuotujen laskelmien jaksot ja niiden jälkeiset jaksot, joilta on vuoroja */
export function overtimeByPeriod(slips: ParsedPayslip[], shifts: ShiftTimes[], profile: ProfileLike): OvertimeByPeriod[] {
  const dates = [...new Set(slips.map((s) => s.payDate))].sort()
  const lastShift = shifts.reduce((m, s) => (s.date > m ? s.date : m), '')
  // Laskelmien jälkeiset maksupäivät, joille vuoroista kertyy jakso
  if (lastShift) {
    const from = dates.length ? dates.at(-1)! : shifts.reduce((m, s) => (s.date < m ? s.date : m), lastShift)
    for (const d of payDatesBetween(from, addDays(lastShift, 45), profile.payRhythm)) if (!dates.includes(d)) dates.push(d)
  }
  const out: OvertimeByPeriod[] = []
  for (const payDate of dates.sort()) {
    const o = payScheduleFor(payDate, profile).overtime
    if (o.rule !== '3vk') continue
    const slip = slips.find((s) => s.payDate === payDate)
    const worked = periodOvertime(shifts, o.periods, o.limit, o.contractHours)
    const total = worked.reduce((a, p) => a + p.overtime, 0)
    o.periods.forEach((p, i) => {
      if (out.some((x) => x.start === p.start)) return
      const covered = covers(shifts, p)
      // Ei tulevia jaksoja, joilta ei ole vuoroja
      if (!slip && !covered) return
      // Usea jakso samalla laskelmalla → maksetut tunnit jaetaan tehtyjen suhteessa
      const paid = slip ? (o.periods.length === 1 ? otHours(slip) : total > 0 ? (otHours(slip) * worked[i].overtime) / total : 0) : undefined
      out.push({
        ...p,
        ...(covered ? { worked: worked[i].overtime } : {}),
        ...(paid !== undefined ? { paid: r4(paid) } : {}),
        payDate,
        due: tesDueDate(p.end, profile.payRhythm),
        ...(!slip && p.end > lastShift ? { partial: true } : {}),
      })
    })
  }
  return out
}

/** Vuoroja jakson ensimmäisellä ja viimeisellä viikolla → tulosteet kattavat jakson */
function covers(shifts: ShiftTimes[], p: { start: string; end: string }) {
  const firstWeekEnd = addDays(p.start, 6)
  const lastWeekStart = addDays(p.end, -6)
  return shifts.some((s) => s.date >= p.start && s.date <= firstWeekEnd) && shifts.some((s) => s.date >= lastWeekStart && s.date <= p.end)
}

function addDays(date: string, n: number) {
  return new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
}
