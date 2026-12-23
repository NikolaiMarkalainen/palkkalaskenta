// TES § 16 (§ 51): vähintään 4 viikon välein vapaa pitkä viikonloppu pe 18.00 – ma 06.00.
// Toteutumatta jääneestä maksetaan 50 %:lla korotettu tuntipalkka niiltä tunneilta, joilla pitkä viikonloppu ei toteudu.
// Soveltamisohje: korvaus määräytyy työvuorolistaan pitkäksi suunnitellun viikonlopun mukaan; jos sellaista ei ole,
// neljän viikon jakson viimeisen viikonlopun mukaan. Suunniteltua pitkää viikonloppua ei näe tulosteesta, joten
// tässä käytetään jälkimmäistä sääntöä.

const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
import type { ShiftTimes } from './shiftHours'

export interface Weekend {
  /** Perjantai */
  friday: string
  /** Työtunnit pe 18.00 – ma 06.00 (poissaolot eivät ole työtä) */
  worked: number
  free: boolean
}

export interface MissedLongWeekend {
  friday: string
  /** Edellinen vapaa pitkä viikonloppu (perjantai) */
  previousFree: string
  /** Työtunnit viikonlopun ikkunassa → korvaus +50 % */
  hours: number
}

const minutesOf = (date: string, hhmm: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 60000 + +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)

/** Viikonloput (pe–ma) annetulta väliltä ja niiden työtunnit */
export function weekends(shifts: ShiftTimes[], from: string, to: string): Weekend[] {
  const out: Weekend[] = []
  let fri = from
  while (new Date(fri + 'T12:00Z').getUTCDay() !== 5) fri = addDays(fri, 1)
  const work = shifts
    .filter((s) => !s.absence || s.absence === 'K')
    .map((s) => {
      const a = minutesOf(s.date, s.start)
      let b = minutesOf(s.date, s.end)
      if (b <= a) b += 1440
      return [a, b] as const
    })
  for (; addDays(fri, 3) <= to; fri = addDays(fri, 7)) {
    const wa = minutesOf(fri, '18:00')
    const wb = minutesOf(addDays(fri, 3), '06:00')
    const min = work.reduce((m, [a, b]) => m + Math.max(0, Math.min(b, wb) - Math.max(a, wa)), 0)
    out.push({ friday: fri, worked: min / 60, free: min === 0 })
  }
  return out
}

/**
 * Toteutumatta jääneet pitkät viikonloput: alkaen ensimmäisestä vapaasta (aiempaa historiaa ei tunneta),
 * jos seuraavan neljän viikonlopun aikana ei ole vapaata, neljäs on toteutumatta jäänyt.
 */
export function missedLongWeekends(shifts: ShiftTimes[], from: string, to: string): MissedLongWeekend[] {
  const w = weekends(shifts, from, to)
  const out: MissedLongWeekend[] = []
  let i = w.findIndex((x) => x.free)
  if (i < 0) return out
  while (i + 4 < w.length) {
    const next = w.slice(i + 1, i + 5).findIndex((x) => x.free)
    if (next >= 0) {
      i = i + 1 + next
      continue
    }
    out.push({ friday: w[i + 4].friday, previousFree: w[i].friday, hours: Math.round(w[i + 4].worked * 10000) / 10000 })
    i = i + 4
  }
  return out
}
