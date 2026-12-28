// Usean tiedoston tuonti: vuorotulosteiden yhdistäminen ja vertailu tallennettuihin vuoroihin.
// Puhdasta logiikkaa (ei tietokantaa), jotta se voidaan testata.

import { shiftMinutes, splitShift } from '../shiftHours'
import type { ImportedShift, TotalKey, VelhoImport } from './tyovuorovelho'
import { nextDay } from '../midnight'
import type { ShiftExtras } from '../../lib/types'

export interface ExistingShift extends ShiftExtras {
  id: string
  date: string
  start: string
  end: string
  /** Tallennettu suunniteltujen työvuorojen tulosteesta (ei vielä toteutunut) */
  scheduled?: boolean
  code?: string
  absence?: string
}

export type RowStatus = 'new' | 'same' | 'overlap' | 'superseded'

/**
 * Päiväkohtaiset lisätiedot liitetään saman päivän (ensimmäiseen) vuoroon, muuten edellisenä päivänä
 * alkaneeseen (keskiyön yli jatkuvaan) vuoroon: hälytystunnit, pidennys (TP ylitys) ja ylityön ilta-/yölisät.
 */
export function withCallIns(parsed: VelhoImport): (ImportedShift & ShiftExtras)[] {
  const shifts: (ImportedShift & ShiftExtras)[] = parsed.shifts.map((s) => ({ ...s }))
  const target = (date: string) => shifts.find((s) => s.date === date) ?? shifts.findLast((s) => s.date < date && interval(s)[1] > interval({ date, start: '00:00', end: '00:00' })[0])
  for (const c of parsed.callIn) {
    const t = shifts.find((s) => s.date === c.date)
    if (t) t.callIn = (t.callIn ?? 0) + c.hours
  }
  for (const e of parsed.extension ?? []) {
    const t = target(e.date)
    if (t) t.extension = (t.extension ?? 0) + e.hours
  }
  for (const o of parsed.overtimeSupplements ?? []) {
    const t = target(o.date)
    if (t) t.otSupplements = [...(t.otSupplements ?? []), { kind: o.kind, pct: o.pct, hours: o.hours }]
  }
  return shifts
}

export interface PlannedRow extends ImportedShift, ShiftExtras {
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
 * - Toteutunut voittaa aina suunnitellun: Toteutuneet-tulosteet käsitellään ensin, eikä suunniteltu vuoro
 *   korvaa tallennettua toteutunutta (merkitään 'superseded').
 * - Tuloste kertoo vain oman jaksonsa: jakson reuna katkaisee yön yli -vuoron keskiyöhön. Työvuorolistan
 *   vuorosta tuodaan silloin jatko-osa seuraavalle päivälle, ja korvattaessa jakson ulkopuolinen osa säilyy.
 */
export function planShiftImport(files: ParsedFile[], existing: ExistingShift[]): PlannedRow[] {
  // Uusin jakso ensin, jotta se voittaa päällekkäisyyksissä
  const planned = (i: number) => (files[i].parsed.kind === 'suunniteltu' ? 1 : 0)
  const order = files
    .map((_, i) => i)
    .sort((a, b) => planned(a) - planned(b) || files[b].parsed.period.start.localeCompare(files[a].parsed.period.start) || b - a)
  const kept: PlannedRow[] = []
  const superseded: PlannedRow[] = []

  /** Toteutunut vuoro loppuu keskiyöhön vain, koska sen tulosteen jakso loppuu: listan vuorosta jää jatko-osa */
  const afterCut = <T extends ImportedShift>(s: T): T => {
    if (s.end > s.start || s.end === '00:00') return s
    const head = (e: { date: string; start: string; end: string }) => e.date === s.date && e.start === s.start && e.end === '00:00'
    const cut =
      kept.some((k) => head(k) && !planned(k.file) && files[k.file].parsed.period.end === s.date) ||
      existing.some((e) => head(e) && !e.scheduled && isPayEdge(s.date))
    return cut ? { ...s, date: nextDay(s.date), start: '00:00' } : s
  }

  for (const fi of order) {
    for (const whole of withCallIns(files[fi].parsed)) {
      const s = planned(fi) ? afterCut(whole) : whole
      const iv = interval(s)
      const prior = kept.filter((k) => overlaps(interval(k), iv))
      if (prior.some((k) => sameTimes(k, s))) continue // sama vuoro jo toisesta tulosteesta
      if (prior.length) {
        superseded.push({ ...s, file: fi, status: 'superseded', conflicts: [], include: false })
        continue
      }
      const conflicts = existing.filter((e) => overlaps(interval(e), iv))
      if (planned(fi) && conflicts.some((e) => !e.scheduled && !sameTimes(e, s))) {
        superseded.push({ ...s, file: fi, status: 'superseded', conflicts: [], include: false })
        continue
      }
      // Tallennettu suunniteltu samoilla ajoilla korvataan toteutuneella (merkintä "suunniteltu" poistuu)
      const same = conflicts.some((e) => sameTimes(e, s) && !(e.scheduled && !planned(fi)))
      const status: RowStatus = same ? 'same' : conflicts.length ? 'overlap' : 'new'
      kept.push({ ...s, file: fi, status, conflicts: same ? [] : conflicts, include: status !== 'same' })
    }
  }

  // Korvattavan vuoron osa, joka jää tulosteen jakson ulkopuolelle, säilytetään
  for (const k of [...kept]) {
    const { period } = files[k.file].parsed
    for (const e of k.conflicts) {
      const parts: ExistingShift[] = []
      if (e.end < e.start && e.end !== '00:00') {
        if (k.date === period.end && k.end === '00:00' && e.date === k.date) parts.push({ ...e, date: nextDay(e.date), start: '00:00', callIn: undefined, extension: undefined, otSupplements: undefined, planned: undefined })
        if (k.date === period.start && k.start === '00:00' && nextDay(e.date) === k.date) parts.push({ ...e, end: '00:00', planned: undefined })
      }
      for (const { id: _id, scheduled, code, absence, date, start, end, callIn, extension, otSupplements } of parts) {
        const part = { date, start, end, code: code ?? '', absence, callIn, extension, otSupplements }
        if (kept.some((x) => overlaps(interval(x), interval(part)))) continue
        kept.push({ ...part, source: scheduled ? 'suunniteltu' : 'toteutunut', file: k.file, status: 'overlap', conflicts: [e], include: true })
      }
    }
  }
  return [...kept, ...superseded].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.file - b.file)
}

/** Palkanmaksujakson viimeinen päivä (15. tai kuun viimeinen), johon Toteutuneet-tuloste loppuu */
const isPayEdge = (d: string) => d.endsWith('-15') || nextDay(d).endsWith('-01')

/** Tulosteen sisällön tunniste: sama jakso, samat vuorot ja summat = sama tuloste (PDF:n tavut voivat erota) */
export function printoutKey(p: VelhoImport): string {
  return JSON.stringify([p.period.start, p.period.end, p.shifts.map((s) => [s.date, s.start, s.end, s.code, s.absence ?? '']), p.totals])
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
