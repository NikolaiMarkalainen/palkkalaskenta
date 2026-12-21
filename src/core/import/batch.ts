// Usean tiedoston tuonti: vuorotulosteiden yhdistäminen ja vertailu tallennettuihin vuoroihin.
// Puhdasta logiikkaa (ei tietokantaa), jotta se voidaan testata.

import { shiftMinutes, splitShift } from '../shiftHours'
import type { ImportedShift, TotalKey, VelhoImport } from './tyovuorovelho'

export interface ExistingShift {
  id: string
  date: string
  start: string
  end: string
}

export type RowStatus = 'new' | 'same' | 'overlap' | 'superseded'

/** Hälytystunnit liitetään saman päivän (ensimmäiseen) vuoroon; ilman vuoroa ne jäävät pois */
export function withCallIns(parsed: VelhoImport): (ImportedShift & { callIn?: number })[] {
  const shifts: (ImportedShift & { callIn?: number })[] = parsed.shifts.map((s) => ({ ...s }))
  for (const c of parsed.callIn) {
    const target = shifts.find((s) => s.date === c.date)
    if (target) target.callIn = (target.callIn ?? 0) + c.hours
  }
  return shifts
}

export interface PlannedRow extends ImportedShift {
  callIn?: number
  /** Tiedoston indeksi syötteessä */
  file: number
  status: RowStatus
  /** Tallennetut vuorot, jotka tämä korvaa */
  conflicts: ExistingShift[]
  include: boolean
}

export interface ParsedFile {
  name: string
  parsed: VelhoImport
}

/** Vuoron aikaväli minuutteina (vertailukelpoinen eri päivien välillä) */
export function interval(s: { date: string; start: string; end: string }): [number, number] {
  const [y, m, d] = s.date.split('-').map(Number)
  const [h, mi] = s.start.split(':').map(Number)
  const a = Date.UTC(y, m - 1, d) / 60000 + h * 60 + mi
  return [a, a + shiftMinutes(s.start, s.end)]
}

const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1]
const sameTimes = (a: { date: string; start: string; end: string }, b: { date: string; start: string; end: string }) =>
  a.date === b.date && a.start === b.start && a.end === b.end

/**
 * Yhdistää tulosteet yhdeksi tuontisuunnitelmaksi.
 * - Sama vuoro useassa tulosteessa tuodaan kerran.
 * - Jos tulosteet ovat päällekkäin ja vuoro poikkeaa, uudempi jakso (myöhempi alku) voittaa;
 *   vanhemman tulosteen vuoro merkitään 'superseded'.
 * - Tallennettu vuoro samoilla ajoilla → 'same' (ei tuoda); päällekkäinen → 'overlap' (korvataan).
 */
export function planShiftImport(files: ParsedFile[], existing: ExistingShift[]): PlannedRow[] {
  // Uusin jakso ensin, jotta se voittaa päällekkäisyyksissä
  const order = files.map((_, i) => i).sort((a, b) => files[b].parsed.period.start.localeCompare(files[a].parsed.period.start) || b - a)
  const kept: PlannedRow[] = []
  const superseded: PlannedRow[] = []

  for (const fi of order) {
    for (const s of withCallIns(files[fi].parsed)) {
      const iv = interval(s)
      const prior = kept.filter((k) => overlaps(interval(k), iv))
      if (prior.some((k) => sameTimes(k, s))) continue // sama vuoro jo toisesta tulosteesta
      if (prior.length) {
        superseded.push({ ...s, file: fi, status: 'superseded', conflicts: [], include: false })
        continue
      }
      const conflicts = existing.filter((e) => overlaps(interval(e), iv))
      const same = conflicts.some((e) => sameTimes(e, s))
      const status: RowStatus = same ? 'same' : conflicts.length ? 'overlap' : 'new'
      kept.push({ ...s, file: fi, status, conflicts: same ? [] : conflicts, include: status !== 'same' })
    }
  }
  return [...kept, ...superseded].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.file - b.file)
}

export interface TotalCheck {
  k: TotalKey
  expected: number
  got: number
  ok: boolean
}

/** Tulosteen vuorojen tuntijako vs. tulosteen Maksuun-rivi */
export function verifyTotals(parsed: VelhoImport): TotalCheck[] {
  // Poissaolosta (S) ei vuorolisiä: mukana vain kokonaistunneissa
  const all = parsed.shifts.map((s) => ({ ...splitShift(s), absence: !!s.absence }))
  return (Object.entries(parsed.totals) as [TotalKey, number][]).map(([k, expected]) => {
    const got = all.reduce((a, r) => a + (k === 'total' ? r.total : r.absence ? 0 : (r.hours[k] ?? 0)), 0)
    return { k, expected, got, ok: Math.abs(got - expected) < 0.01 }
  })
}

/** Usean laskelman erä: sama maksupäivä useasti → viimeinen voittaa */
export function dedupeByPayDate<T extends { payDate: string }>(items: T[]): { keep: T[]; dropped: T[] } {
  const last = new Map<string, number>()
  items.forEach((x, i) => last.set(x.payDate, i))
  const keep: T[] = []
  const dropped: T[] = []
  items.forEach((x, i) => (last.get(x.payDate) === i ? keep : dropped).push(x))
  return { keep, dropped }
}
