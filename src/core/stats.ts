// Tilastot tuoduista laskelmista: maksuittain tai kuukausittain, sekä poikkeamat ja tarkistettavat koottuna.
// Rahamäärät ovat laskelman lukuja (maksettu); odotettu ja erot tulevat tarkistuksesta (checkPay).

import type { Check, CheckStatus, Comparison } from './compare'
import type { LineKind, ParsedPayslip } from './import/payslip'
import { periodOf } from './periods'

export interface StatInput {
  slip: ParsedPayslip
  comparison?: Comparison
}

export interface StatRow {
  /** Maksupäivä (maksuittain) tai kuukausi YYYY-MM (kuukausittain) */
  key: string
  payDates: string[]
  gross: number
  net: number
  /** Ennakonpidätys */
  withheld: number
  /** TyEL + TVM */
  insurance: number
  /** Työeläkemaksu (TyEL) */
  tyel: number
  /** Työttömyysvakuutusmaksu */
  tvm: number
  /** Tehdyt tunnit laskelmalta (tuntipalkka, koulutus ja ylityön perusosa) */
  hours: number
  overtimeHours: number
  overtimePay: number
  /** Ilta-, yö-, la-, su- ja erityislauantailisät sekä korotukset */
  supplements: number
  sickHours: number
  sickPay: number
  /** Hälytys- ja pidennyskorvaukset */
  extraPay: number
  /** Brutto / tunnit */
  perHour?: number
  /** Laskelma − odotettu (vain laskelmat, joilla on vertailu) */
  diff: number
  err: number
  warn: number
  /** Mahdolliset saatavat €: punaiset ja keltaiset kohdat, joissa odotettu > maksettu */
  receivable: number
}

export interface IssueSummary {
  key: string
  label: string
  ref: string
  status: CheckStatus
  count: number
  /** Puuttuva tai mahdollinen summa € */
  amount: number
  payDates: string[]
}

const r2 = (v: number) => Math.round(v * 100) / 100
const r4 = (v: number) => Math.round(v * 10000) / 10000

const SUPPLEMENT_KINDS = new Set<LineKind>(['su', 'erla', 'ilta', 'yo', 'suIlta', 'suYo', 'erlaIlta', 'erlaYo', 'la', 'ylityoIlta', 'ylityoYo'])
const OT_KINDS = new Set<LineKind>(['ylityoPerus', 'ylityo50', 'ylityo100'])

/** Rahamäärä, joka kohdasta mahdollisesti puuttuu (≥ 0). Maksuajankohdan varoitus ei ole puuttuvaa rahaa. */
export function missingAmount(c: Check): number {
  if (c.status === 'ok' || c.info || c.group === 'ajoitus') return 0
  if (c.diff !== undefined) return Math.max(0, -c.diff)
  if (c.expected !== undefined) return Math.max(0, c.expected - (c.paid ?? 0))
  return 0
}

/** Yksi laskelma tilastoriviksi */
export function statRow({ slip, comparison }: StatInput): StatRow {
  const sum = (pred: (k: LineKind) => boolean, f: 'total' | 'qty') =>
    slip.lines.filter((l) => pred(l.kind)).reduce((a, l) => a + (f === 'total' ? l.total : (l.qty ?? 0)), 0)
  const hours = sum((k) => k === 'tuntipalkka' || k === 'koulutus' || k === 'ylityoPerus', 'qty')
  const overtimeHours = sum((k) => k === 'ylityo50' || k === 'ylityo100', 'qty')
  const checks = (comparison?.checks ?? []).filter((c) => !c.info)
  return {
    key: slip.payDate,
    payDates: [slip.payDate],
    gross: r2(slip.gross),
    net: r2(slip.net),
    withheld: r2(Math.abs(sum((k) => k === 'ennakko', 'total'))),
    insurance: r2(Math.abs(sum((k) => k === 'tyel' || k === 'tvm', 'total'))),
    tyel: r2(Math.abs(sum((k) => k === 'tyel', 'total'))),
    tvm: r2(Math.abs(sum((k) => k === 'tvm', 'total'))),
    hours: r4(hours),
    overtimeHours: r4(overtimeHours),
    overtimePay: r2(sum((k) => OT_KINDS.has(k), 'total')),
    supplements: r2(sum((k) => SUPPLEMENT_KINDS.has(k), 'total')),
    // Sairausajan rivillä ei aina ole tunteja: lasketaan summa / A-hinta
    sickHours: r4(slip.lines.filter((l) => l.kind === 'sairaus').reduce((a, l) => a + (l.qty ?? (l.rate ? l.total / l.rate : 0)), 0)),
    sickPay: r2(sum((k) => k === 'sairaus', 'total')),
    extraPay: r2(sum((k) => k === 'halytys' || k === 'pidennys', 'total')),
    perHour: hours > 0 ? r2(slip.gross / hours) : undefined,
    diff: r2(comparison?.diff ?? 0),
    err: checks.filter((c) => c.status === 'err').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    receivable: r2(checks.reduce((a, c) => a + missingAmount(c), 0)),
  }
}

/** Rivit yhdistettynä (esim. kuukauden maksut) */
export function mergeRows(key: string, rows: StatRow[]): StatRow {
  const s = (f: keyof StatRow) => rows.reduce((a, r) => a + ((r[f] as number | undefined) ?? 0), 0)
  const hours = r4(s('hours'))
  const gross = r2(s('gross'))
  return {
    key,
    payDates: rows.flatMap((r) => r.payDates).sort(),
    gross,
    net: r2(s('net')),
    withheld: r2(s('withheld')),
    insurance: r2(s('insurance')),
    tyel: r2(s('tyel')),
    tvm: r2(s('tvm')),
    hours,
    overtimeHours: r4(s('overtimeHours')),
    overtimePay: r2(s('overtimePay')),
    supplements: r2(s('supplements')),
    sickHours: r4(s('sickHours')),
    sickPay: r2(s('sickPay')),
    extraPay: r2(s('extraPay')),
    perHour: hours > 0 ? r2(gross / hours) : undefined,
    diff: r2(s('diff')),
    err: s('err'),
    warn: s('warn'),
    receivable: r2(s('receivable')),
  }
}

/** Maksuittain (uusin ensin) tai kuukausittain maksupäivän kuukauden mukaan */
export function statRows(items: StatInput[], by: 'maksu' | 'kuukausi'): StatRow[] {
  const rows = items.map(statRow).sort((a, b) => b.key.localeCompare(a.key))
  if (by === 'maksu') return rows
  const months = new Map<string, StatRow[]>()
  for (const r of rows) months.set(r.key.slice(0, 7), [...(months.get(r.key.slice(0, 7)) ?? []), r])
  return [...months.entries()].map(([k, list]) => mergeRows(k, list)).sort((a, b) => b.key.localeCompare(a.key))
}

/** Saman tarkistuksen toistuvat kohdat koottuna (tunniste ilman päivämäärää), vakavimmat ja suurimmat ensin */
export function issueSummary(items: StatInput[]): IssueSummary[] {
  const map = new Map<string, IssueSummary>()
  for (const { slip, comparison } of items) {
    for (const c of comparison?.checks ?? []) {
      if (c.info || c.status === 'ok') continue
      // Myöhässä maksettu ylityö näkyy kahdella laskelmalla (määräpäivän ja maksun): yksi kohta jaksoa kohden
      const late = c.id.match(/^ajoitus-(?:tes-)?(\d{4}-\d{2}-\d{2})$/)
      const key = late ? `ajoitus-${late[1]}` : c.id.replace(/-\d{4}-\d{2}-\d{2}$/, '')
      const cur = map.get(key)
      const amount = missingAmount(c)
      if (cur) {
        if (!late) cur.count++
        cur.amount = r2(cur.amount + amount)
        if (!cur.payDates.includes(slip.payDate)) cur.payDates.push(slip.payDate)
        if (c.status === 'err') cur.status = 'err'
      } else {
        map.set(key, { key, label: late ? `Ylityö maksettu myöhässä (jakso alkaen ${Number(late[1].slice(8, 10))}.${Number(late[1].slice(5, 7))}.)` : genericLabel(c), ref: c.ref, status: c.status, count: 1, amount: r2(amount), payDates: [slip.payDate] })
      }
    }
  }
  const rank = (s: CheckStatus) => (s === 'err' ? 0 : 1)
  return [...map.values()]
    .map((x) => ({ ...x, payDates: x.payDates.sort() }))
    .sort((a, b) => rank(a.status) - rank(b.status) || b.amount - a.amount || b.count - a.count)
}

/** Otsikko ilman tapauskohtaisia päivämääriä */
function genericLabel(c: Check): string {
  if (c.id.startsWith('saatava-pitkavkl')) return 'Pitkä viikonloppu ei toteutunut'
  return c.label
}

/** Koko joukon tunnusluvut */
export function totals(rows: StatRow[]): StatRow {
  return mergeRows('yht', rows)
}

export interface WorkDayStats {
  from: string
  to: string
  /** Kalenteripäiviä ensimmäisestä viimeiseen vuoroon */
  days: number
  /** Päiviä, joina alkoi työvuoro (poissaolot ja koulutus erikseen) */
  worked: number
  absent: number
  /** Pisin putki peräkkäisiä työpäiviä ja pisin vapaa (päivät) */
  longestStreak: number
  longestBreak: number
  /** Pisimmän työputken ensimmäinen ja viimeinen päivä */
  streakFrom?: string
  streakTo?: string
  /** Pisimmän vapaan ensimmäinen ja viimeinen päivä */
  breakFrom?: string
  breakTo?: string
  /** Sairauspäivät (S) */
  sickDays: number
  /** Sairauspäivien päivämäärät (vuoron alkupäivä) */
  sickDates: string[]
  /** Pisin työvuoro (h) ja sen päivä */
  longestShift?: { hours: number; date: string }
}

/** Työpäivät vs kaikki päivät vuorojen kattamalla ajalla. Koulutus (K) on työtä, muu poissaolo ei. */
type DayShift = { date: string; start?: string; end?: string; absence?: string }

export function workDayStats(shifts: DayShift[], year?: string): WorkDayStats | undefined {
  const inYear = shifts.filter((s) => !year || s.date.startsWith(year))
  if (!inYear.length) return undefined
  const sorted = inYear.map((s) => s.date).sort()
  return workDaysIn(inYear, sorted[0], sorted.at(-1)!)
}

/**
 * Työpäivät kuukausittain tai palkanmaksujaksoittain (uusin ensin). Ikkunat rajataan vuorojen kattamalle ajalle,
 * ettei tuomattomia päiviä lasketa vapaiksi; rajattu ikkuna merkitään (clipped).
 */
export function workDaysBy(shifts: DayShift[], by: 'kuukausi' | 'jakso', rhythm: '2xkk' | '1xkk', year?: string): (WorkDayStats & { key: string; clipped: boolean })[] {
  const inYear = shifts.filter((s) => !year || s.date.startsWith(year))
  if (!inYear.length) return []
  const sorted = inYear.map((s) => s.date).sort()
  const first = sorted[0]
  const last = sorted.at(-1)!
  const windows = new Map<string, { start: string; end: string }>()
  for (let d = first; d <= last; d = addDay(d)) {
    const w = by === 'kuukausi' ? monthWindow(d) : periodOf(d, rhythm)
    if (!windows.has(w.start)) windows.set(w.start, { start: w.start, end: w.end })
  }
  return [...windows.values()]
    .map((w) => {
      const from = w.start < first ? first : w.start
      const to = w.end > last ? last : w.end
      return { key: w.start, clipped: from !== w.start || to !== w.end, ...workDaysIn(inYear.filter((s) => s.date >= from && s.date <= to), from, to) }
    })
    .reverse()
}

const addDay = (d: string) => new Date(Date.parse(d + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
function monthWindow(d: string) {
  const y = Number(d.slice(0, 4))
  const m = Number(d.slice(5, 7))
  return { start: `${d.slice(0, 7)}-01`, end: `${d.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` }
}

/** Työpäivätilastot ikkunalle from–to (kaikki ikkunan päivät lasketaan) */
function workDaysIn(inYear: DayShift[], from: string, to: string): WorkDayStats {
  const isWork = (s: { absence?: string }) => !s.absence || /^K$/i.test(s.absence)
  const work = new Set(inYear.filter(isWork).map((s) => s.date))
  const absent = new Set(inYear.filter((s) => !isWork(s) && !work.has(s.date)).map((s) => s.date))
  const day = (d: string) => Date.parse(d + 'T12:00:00Z') / 86400000
  const days = Math.round(day(to) - day(from)) + 1
  let streak = 0, longestStreak = 0, gap = 0, longestBreak = 0
  let breakTo: string | undefined
  let streakTo: string | undefined
  for (let i = 0; i < days; i++) {
    const d = new Date((day(from) + i) * 86400000).toISOString().slice(0, 10)
    if (work.has(d)) {
      streak++
      gap = 0
    } else {
      gap++
      streak = 0
    }
    if (streak > longestStreak) {
      longestStreak = streak
      streakTo = d
    }
    if (gap > longestBreak) {
      longestBreak = gap
      breakTo = d
    }
  }
  const streakFrom = streakTo ? new Date((day(streakTo) - longestStreak + 1) * 86400000).toISOString().slice(0, 10) : undefined
  const breakFrom = breakTo ? new Date((day(breakTo) - longestBreak + 1) * 86400000).toISOString().slice(0, 10) : undefined
  const sickDates = [...new Set(inYear.filter((s) => s.absence === 'S').map((s) => s.date))].sort()
  const sickDays = sickDates.length
  // Vuoron pituus kellonajoista (yön yli: loppu seuraavana päivänä)
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  let longestShift: WorkDayStats['longestShift']
  for (const s of inYear) {
    if (!isWork(s) || !s.start || !s.end) continue
    let m = mins(s.end) - mins(s.start)
    if (m <= 0) m += 24 * 60
    if (!longestShift || m / 60 > longestShift.hours) longestShift = { hours: Math.round((m / 60) * 10000) / 10000, date: s.date }
  }
  return {
    from, to, days, worked: work.size, absent: absent.size, longestStreak, longestBreak,
    ...(streakFrom ? { streakFrom, streakTo } : {}),
    ...(breakFrom ? { breakFrom, breakTo } : {}), sickDays, sickDates, ...(longestShift ? { longestShift } : {}),
  }
}
