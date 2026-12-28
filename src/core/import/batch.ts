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
  source?: 'manual' | 'velho'
  /** Vuoron viimeksi vahvistaneen tulosteen tulostuspäivä */
  printed?: string
  /** Viimeisin tallennus (ISO-aikaleima) */
  updatedAt?: string
}

export type RowStatus = 'new' | 'same' | 'overlap' | 'superseded' | 'removed'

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
 * - Tehty vuoro voittaa aina suunnitellun. Toteutuneet-tuloste on esitäytetty: tulostuspäivänä tai sen jälkeen
 *   alkava vuoro on vielä suunniteltu (`isDone`), samoin tallennettu vuoro, jota ei ole päivitetty sen alkupäivän
 *   jälkeen (`storedDone`). Poissaolomerkintä (S, K) on aina vahvistettu: työvuorolista ei näytä sitä.
 * - Muuten uudempi tuloste voittaa (tulostuspäivä, sitten jakson alku); hävinnyt vuoro on 'superseded'.
 *   Sama vuoro useassa tulosteessa tuodaan kerran.
 * - Tallennettu vuoro samoilla ajoilla → 'same' (ei tuoda); muuttunut → 'overlap' (korvataan). Myös saman päivän
 *   vanha tuotu suunniteltu vuoro, jota tulosteessa ei enää ole, korvataan, vaikka ajat eivät osuisi päällekkäin.
 * - Tuloste on jaksonsa koko lista: tallennettu suunniteltu vuoro, jota uusimmassa tulosteessa ei ole, on 'removed'
 *   (vain tuodut vuorot, ei käsin lisättyjä eikä tehtyjä). Vanhempi tuloste ei kumoa uudempaa (`printed`).
 * - Tallennettua tehtyä vuoroa ei korvata suunnitellulla oletuksena: 'superseded', mutta `conflicts` kertoo mitä
 *   korvattaisiin, jos käyttäjä valitsee rivin.
 * - Palkanmaksujakson reunan (15. / kuun viimeinen) ylittävä suunniteltu vuoro jaetaan keskiyöllä kahteen osaan,
 *   koska osat maksetaan eri maksuissa. Korvattaessa tulosteen jakson ulkopuolinen osa säilyy.
 */
export function planShiftImport(files: ParsedFile[], existing: ExistingShift[]): PlannedRow[] {
  const kept: PlannedRow[] = []
  const superseded: PlannedRow[] = []

  type Row = { s: ImportedShift & ShiftExtras; file: number; done: boolean; tail: boolean }
  const rows = files.flatMap(({ parsed }, file) =>
    withCallIns(parsed).flatMap((s): Row[] => {
      const done = isDone(s, parsed)
      if (done) return [{ s, file, done, tail: false }]
      const plan = { ...s, source: 'suunniteltu' as const }
      if (s.end > s.start || s.end === '00:00' || !isPayEdge(s.date)) return [{ s: plan, file, done, tail: false }]
      return [
        { s: { ...plan, end: '00:00' }, file, done, tail: false },
        { s: { date: nextDay(s.date), start: '00:00', end: s.end, code: s.code, source: plan.source }, file, done, tail: true },
      ]
    }),
  )
  const printed = (i: number) => files[i].parsed.printed ?? ''
  const periodStart = (i: number) => files[i].parsed.period.start
  rows.sort((a, b) =>
    Number(b.done) - Number(a.done) || printed(b.file).localeCompare(printed(a.file)) ||
    periodStart(b.file).localeCompare(periodStart(a.file)) || b.file - a.file)

  for (const { s, file, done, tail } of rows) {
    const iv = interval(s)
    const lose = (conflicts: ExistingShift[] = []) => superseded.push({ ...s, file, status: 'superseded', conflicts, include: false })
    const prior = kept.filter((k) => overlaps(interval(k), iv))
    if (prior.some((k) => sameTimes(k, s))) continue // sama vuoro jo toisesta tulosteesta
    // Jatko-osa vain, jos edellisen illan vuoro ei tehtynä loppunut ennen keskiyötä
    const endedEarly = tail && [...kept.filter((k) => k.source === 'toteutunut'), ...existing.filter(storedDone)]
      .some((k) => nextDay(k.date) === s.date && k.end > '12:00' && k.end > k.start)
    // Uudempi tuloste kattaa päivän, mutta vuoroa ei siinä enää ole
    const dropped = !done && files.some((f) => (f.parsed.printed ?? '') > printed(file) && covers(f.parsed, s))
    if (prior.length || endedEarly || (dropped && !existing.some((e) => sameTimes(e, s) && storedDone(e)))) {
      lose()
      continue
    }
    const conflicts = existing.filter((e) => overlaps(interval(e), iv))
    if (!done && conflicts.some((e) => storedDone(e) && !sameTimes(e, s))) {
      lose(conflicts)
      continue
    }
    // Tallennettu on uudemmasta tulosteesta kuin tämä: vanhempi ei korvaa oletuksena
    if (!done && conflicts.some((e) => e.printed && e.printed > printed(file) && !sameTimes(e, s))) {
      lose(conflicts)
      continue
    }
    // Tallennettu suunniteltu samoilla ajoilla korvataan tehdyllä (merkintä "suunniteltu" poistuu)
    const same = conflicts.some((e) => sameTimes(e, s) && (!done || storedDone(e)))
    kept.push({ ...s, file, status: same ? 'same' : conflicts.length ? 'overlap' : 'new', conflicts: same ? [] : conflicts, include: !same })
  }

  // Uusin tuloste on jakson koko lista: tallennettu suunniteltu vuoro, jota siinä ei enää ole, poistuu.
  // Saman päivän uusi vuoro korvaa sen, muuten poisto näkyy omana rivinään.
  const removed: PlannedRow[] = []
  for (const e of existing) {
    if (e.source !== 'velho' || storedDone(e) || kept.some((k) => overlaps(interval(k), interval(e)))) continue
    const file = files.map((_, i) => i).filter((i) => covers(files[i].parsed, e)).sort((x, y) => printed(y).localeCompare(printed(x)))[0]
    if (file === undefined || (e.printed && printed(file) < e.printed)) continue
    // Ilman tallennettua tulostuspäivää (vanha tai käsin muokattu vuoro) vanhempi tuloste ei poista oletuksena
    const include = printed(file) >= (e.printed ?? savedDate(e))
    const k = include && kept.find((x) => x.include && x.date === e.date)
    if (k) {
      k.conflicts.push(e)
      k.status = 'overlap'
      continue
    }
    // Palkanmaksujakson reunassa jaetun vuoron jatko-osa lähtee mukana, vaikka se jää tulosteen jakson ulkopuolelle
    const tail = e.end === '00:00' && e.date === files[file].parsed.period.end
      ? existing.filter((x) => x.date === nextDay(e.date) && x.start === '00:00' && x.code === e.code && x.source === 'velho' && !storedDone(x) && !kept.some((k) => overlaps(interval(k), interval(x))))
      : []
    removed.push({ date: e.date, start: e.start, end: e.end, code: e.code ?? '', source: 'suunniteltu', file, status: 'removed', conflicts: [e, ...tail], include })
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
  return [...kept, ...superseded, ...removed].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.file - b.file)
}

/** Tulosteen vuoro on tehty (tai vahvistettu poissaolo), ei esitäytetty suunnitelma */
const isDone = (s: ImportedShift, p: VelhoImport) => p.kind === 'toteutunut' && (!!s.absence || !p.printed || s.date < p.printed)

/** Tallennettu vuoro on tehty: ei suunnitelmasta, ja tallennettu vasta alkupäivänsä jälkeen */
function storedDone(e: ExistingShift): boolean {
  if (e.absence) return true
  if (e.scheduled) return false
  return !e.updatedAt || e.date < savedDate(e)
}

/** Tallennuspäivä paikallista aikaa */
function savedDate(e: ExistingShift): string {
  if (!e.updatedAt) return ''
  const t = new Date(e.updatedAt)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/**
 * Tuloste kertoo tämän vuoron päivän kokonaan. Jakson ensimmäisen aamun jatko-osa kuuluu edelliseen jaksoon
 * eikä näy työvuorolistassa. Jos tuntisummat eivät täsmää, jokin vuoro on voinut jäädä lukematta: ei poisteta mitään.
 */
const covers = (p: VelhoImport, s: { date: string; start: string }) =>
  s.date >= p.period.start && s.date <= p.period.end && !(s.date === p.period.start && s.start === '00:00') &&
  p.shifts.length > 0 && verifyTotals(p).every((c) => c.ok)

/** Tallennettavat muutokset valituista riveistä (tuonti ja tulosteiden uudelleenluku) */
export function importChanges(rows: PlannedRow[], files: ParsedFile[], existing: ExistingShift[]) {
  const chosen = rows.filter((r) => r.include)
  return {
    add: chosen.filter((r) => r.status !== 'removed').map(({ date, start, end, code, absence, callIn, extension, otSupplements, planned, source, file }) =>
      ({ date, start, end, code, absence, callIn, extension, otSupplements, planned, source, printed: files[file].parsed.printed })),
    remove: [...new Set(chosen.flatMap((r) => r.conflicts.map((c) => c.id)))],
    // Muuttumaton vuoro: muistetaan uusin tuloste, jossa se oli
    confirm: rows.filter((r) => r.status === 'same').flatMap((r) => {
      const printed = files[r.file].parsed.printed
      const e = existing.find((x) => sameTimes(x, r))
      return printed && e && e.source === 'velho' && printed > (e.printed ?? '') ? [{ id: e.id, printed }] : []
    }),
  }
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
