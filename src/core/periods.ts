// Palkanmaksujaksot.
//  2xkk (TES liite 5): 1.–15. maksetaan kuun viimeisenä päivänä, 16.–loppu seuraavan kuun 15. päivänä.
//  1xkk: työaikalisät jaksolta ed. kuun 16. – kuluvan kuun 15., maksu kuun viimeisenä päivänä.
// Jos maksupäivä osuu viikonloppuun, maksu aikaistuu edeltävään perjantaihin.
// TODO: arkipyhät (esim. 6.12., 24.–26.12.) maksupäivän siirrossa; työnantajan aikataulu voi poiketa.

export type PayRhythm = '2xkk' | '1xkk'

export interface Period {
  id: string
  start: string
  end: string
  payDate: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => {
  const t = new Date(y, m - 1, d)
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`
}
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate()

function businessDayOnOrBefore(y: number, m: number, d: number): string {
  const t = new Date(y, m - 1, d)
  while (t.getDay() === 0 || t.getDay() === 6) t.setDate(t.getDate() - 1)
  return iso(t.getFullYear(), t.getMonth() + 1, t.getDate())
}

export function periodOf(date: string, rhythm: PayRhythm): Period {
  const [y, m, d] = date.split('-').map(Number)
  if (rhythm === '2xkk') {
    if (d <= 15) {
      return { id: `${y}-${pad(m)}-a`, start: iso(y, m, 1), end: iso(y, m, 15), payDate: businessDayOnOrBefore(y, m, lastDay(y, m)) }
    }
    const ny = m === 12 ? y + 1 : y
    const nm = m === 12 ? 1 : m + 1
    return { id: `${y}-${pad(m)}-b`, start: iso(y, m, 16), end: iso(y, m, lastDay(y, m)), payDate: businessDayOnOrBefore(ny, nm, 15) }
  }
  // 1xkk: jakso nimetään sen kuukauden mukaan, jona se maksetaan
  const [py, pm] = d >= 16 ? (m === 12 ? [y + 1, 1] : [y, m + 1]) : [y, m]
  return {
    id: `${py}-${pad(pm)}-k`,
    start: iso(py, pm - 1, 16),
    end: iso(py, pm, 15),
    payDate: businessDayOnOrBefore(py, pm, lastDay(py, pm)),
  }
}

/** Jaksot, joihin vuoroja osuu, sekä kuluva jakso. Uusin ensin. */
export function listPeriods(dates: string[], rhythm: PayRhythm, today: string): Period[] {
  const map = new Map<string, Period>()
  for (const d of [...dates, today]) {
    const p = periodOf(d, rhythm)
    map.set(p.id, p)
  }
  return [...map.values()].sort((a, b) => b.start.localeCompare(a.start))
}

export function todayIso(): string {
  const t = new Date()
  return iso(t.getFullYear(), t.getMonth() + 1, t.getDate())
}
