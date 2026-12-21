// Päivätyypit TES § 28 ja § 30 mukaan.
//  su    = sunnuntai, kirkollinen juhlapäivä, itsenäisyyspäivä, juhannus- ja jouluaatto (+100 %)
//  erla  = pääsiäislauantai, itsenäisyyspäivän aatto, vapunaatto, uudenvuodenaatto (+50 %)
//  la    = muu lauantai (lauantaityölisä)
//  arki  = muut päivät

export type DayType = 'arki' | 'la' | 'su' | 'erla'

export interface DayInfo {
  type: DayType
  /** Erityislauantai sattuu sunnuntaiksi → yhteensä 150 % (§ 30 pöytäkirjamerkintä) */
  erlaOnSunday: boolean
  name?: string
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Pääsiäispäivä (gregoriaaninen, Meeus/Jones/Butcher) */
export function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

/** Ensimmäinen annettu viikonpäivä (0 = su … 6 = la) välillä [from, from + 6]. */
function weekdayFrom(year: number, month: number, day: number, weekday: number): Date {
  const d = new Date(year, month - 1, day)
  return addDays(d, (weekday - d.getDay() + 7) % 7)
}

const cache = new Map<number, { su: Map<string, string>; erla: Map<string, string> }>()

function holidays(year: number) {
  let h = cache.get(year)
  if (h) return h
  const e = easter(year)
  const su = new Map<string, string>([
    [`${year}-01-01`, 'Uudenvuodenpäivä'],
    [`${year}-01-06`, 'Loppiainen'],
    [iso(addDays(e, -2)), 'Pitkäperjantai'],
    [iso(e), 'Pääsiäispäivä'],
    [iso(addDays(e, 1)), '2. pääsiäispäivä'],
    [iso(addDays(e, 39)), 'Helatorstai'],
    [iso(addDays(e, 49)), 'Helluntaipäivä'],
    [iso(weekdayFrom(year, 6, 19, 5)), 'Juhannusaatto'],
    [iso(weekdayFrom(year, 6, 20, 6)), 'Juhannuspäivä'],
    [iso(weekdayFrom(year, 10, 31, 6)), 'Pyhäinpäivä'],
    [`${year}-12-06`, 'Itsenäisyyspäivä'],
    [`${year}-12-24`, 'Jouluaatto'],
    [`${year}-12-25`, 'Joulupäivä'],
    [`${year}-12-26`, 'Tapaninpäivä'],
  ])
  const erla = new Map<string, string>([
    [iso(addDays(e, -1)), 'Pääsiäislauantai'],
    [`${year}-04-30`, 'Vapunaatto'],
    [`${year}-12-05`, 'Itsenäisyyspäivän aatto'],
    [`${year}-12-31`, 'Uudenvuodenaatto'],
  ])
  h = { su, erla }
  cache.set(year, h)
  return h
}

/** Päivätyyppi ISO-päivämäärälle (YYYY-MM-DD). */
export function dayInfo(date: string): DayInfo {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = new Date(y, m - 1, d).getDay()
  const h = holidays(y)
  const erlaName = h.erla.get(date)
  if (erlaName) return { type: 'erla', erlaOnSunday: weekday === 0, name: erlaName }
  const suName = h.su.get(date)
  if (suName) return { type: 'su', erlaOnSunday: false, name: suName }
  if (weekday === 0) return { type: 'su', erlaOnSunday: false }
  if (weekday === 6) return { type: 'la', erlaOnSunday: false }
  return { type: 'arki', erlaOnSunday: false }
}

export interface HolidayItem {
  date: string
  name: string
  type: 'su' | 'erla'
  /** Erityislauantai sunnuntaina → 150 % */
  erlaOnSunday: boolean
}

/** Vuoden pyhät ja erityislauantait TES:n luokittelulla, päivämääräjärjestyksessä */
export function holidaysOfYear(year: number): HolidayItem[] {
  const h = holidays(year)
  return [
    ...[...h.su].map(([date, name]) => ({ date, name, type: 'su' as const, erlaOnSunday: false })),
    ...[...h.erla].map(([date, name]) => ({ date, name, type: 'erla' as const, erlaOnSunday: dayInfo(date).erlaOnSunday })),
  ].sort((a, b) => a.date.localeCompare(b.date))
}
