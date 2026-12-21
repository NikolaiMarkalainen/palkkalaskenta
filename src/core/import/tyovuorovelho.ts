// TyövuoroVelho-tulosteen ("Toteutuneet työvuorot", PDF) jäsennys.
// Toimii PDF:n tekstielementeistä (sijainti + teksti), joten sama logiikka toimii selaimessa ja testeissä.
//
// Tulosteen rakenne:
//  - otsikko "Toteutuneet työvuorot: 16.12.2026 - 31.12.2026 (24/2026)"
//  - sarakeotsikot: pvm | Suunnitellut | Toteutuneet | Yht | Ilta | Yö | La | Su | Su Ilta | Su Yö | ErLa (| ErLa Ilta | ErLa Yö sivulla 2)
//  - päivärivit "la 19.12." ja aikavälit "00:00-00:20*9HNI"; saman päivän lisäosat seuraavilla riveillä ilman päivää
//  - keskiyön ylittävä vuoro on pilkottu: "14:30-24:00" päivälle D ja "00:00-00:20" päivälle D+1
//  - "00:00-00:00*TH" = nollan mittainen merkintä (ei työvuoro)
//  - rivi "Maksuun": tuntisummat desimaaleina, joihin tuontia verrataan

import type { HourCategory } from '../../lib/types'

export interface TextItem {
  page: number
  x: number
  y: number
  str: string
}

export interface ImportedShift {
  date: string
  start: string
  end: string
  /** Työvuorokoodi, esim. 9HNI */
  code: string
  source: 'toteutunut' | 'suunniteltu'
}

export type TotalKey = 'total' | HourCategory

export interface VelhoImport {
  period: { start: string; end: string }
  shifts: ImportedShift[]
  /** Tulosteen "Maksuun"-rivin summat (tunteina) */
  totals: Partial<Record<TotalKey, number>>
  /** Ohitetut merkinnät, esim. nollan mittaiset koodit */
  skipped: { date: string; text: string }[]
}

export class NotVelhoError extends Error {
  constructor() {
    super('Tiedosto ei näytä TyövuoroVelhon "Toteutuneet työvuorot" -tulosteelta.')
  }
}

const TITLE = /Toteutuneet työvuorot:\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/
const DAY = /^(ma|ti|ke|to|pe|la|su)\s+(\d{1,2})\.(\d{1,2})\.$/
const RANGE = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})\*(\S+)$/

const TOTAL_HEADERS: Record<string, TotalKey> = {
  Toteutuneet: 'total',
  Ilta: 'ilta',
  'Yö': 'yo',
  La: 'la',
  Su: 'su',
  'Su Ilta': 'suIlta',
  'Su Yö': 'suYo',
  ErLa: 'erla',
  'ErLa Ilta': 'erlaIlta',
  'ErLa Yö': 'erlaYo',
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const addDay = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + 1)
  return iso(t.getFullYear(), t.getMonth() + 1, t.getDate())
}

/** Ryhmittää elementit riveiksi (sama sivu, y-koordinaatti ±2). Ylhäältä alas, vasemmalta oikealle. */
function rows(items: TextItem[]): TextItem[][] {
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)
  const out: TextItem[][] = []
  for (const it of sorted) {
    const row = out.at(-1)
    if (row && row[0].page === it.page && Math.abs(row[0].y - it.y) <= 2) row.push(it)
    else out.push([it])
  }
  return out.map((r) => r.sort((a, b) => a.x - b.x))
}

const nearest = <T extends { x: number }>(list: T[], x: number): T | undefined =>
  list.reduce<T | undefined>((best, h) => (!best || Math.abs(h.x - x) < Math.abs(best.x - x) ? h : best), undefined)

export function parseVelho(items: TextItem[]): VelhoImport {
  const all = rows(items)
  const titleRow = all.find((r) => r.some((i) => TITLE.test(i.str)))
  const title = titleRow?.map((i) => i.str).join(' ').match(TITLE)
  if (!title) throw new NotVelhoError()
  const [, d1, m1, y1, d2, m2, y2] = title.map(Number)
  const period = { start: iso(y1, m1, d1), end: iso(y2, m2, d2) }

  /** "19.12." → ISO-päivä jakson vuoden mukaan (vuodenvaihde huomioiden) */
  const dateOf = (d: number, m: number) => {
    for (const y of [y1, y2]) {
      const v = iso(y, m, d)
      if (v >= period.start && v <= period.end) return v
    }
    return iso(m >= m1 ? y1 : y2, m, d)
  }

  type Segment = { date: string; start: string; end: string; code: string; col: 'toteutunut' | 'suunniteltu' }
  const segments: Segment[] = []
  const skipped: VelhoImport['skipped'] = []
  const totals: VelhoImport['totals'] = {}

  // Sarakeotsikot sivuittain
  let headers: { x: number; str: string }[] = []
  let page = 0
  let currentDate: string | undefined

  for (const row of all) {
    if (row[0].page !== page) {
      page = row[0].page
      headers = []
      currentDate = undefined
    }
    if (row[0].str === 'pvm') {
      headers = row.slice(1).map((i) => ({ x: i.x, str: i.str.trim() }))
      continue
    }
    if (!headers.length) continue

    const first = row[0].str.trim()
    const day = first.match(DAY)
    if (day) currentDate = dateOf(Number(day[2]), Number(day[3]))
    else if (/^(vk|Edellinen|Yhteensä|Tavoite|Aikahyvitys|Maksuun|Työpv)/.test(first)) currentDate = undefined

    if (first === 'Maksuun') {
      for (const it of row.slice(1)) {
        const h = nearest(headers, it.x)
        const key = h && TOTAL_HEADERS[h.str]
        const v = Number(it.str.replace(',', '.'))
        if (key && Number.isFinite(v)) totals[key] = v
      }
      continue
    }

    if (!currentDate) continue
    for (const it of row) {
      const m = it.str.trim().match(RANGE)
      if (!m) continue
      const h = nearest(headers, it.x)
      const col = h?.str === 'Toteutuneet' ? 'toteutunut' : h?.str === 'Suunnitellut' ? 'suunniteltu' : undefined
      if (!col) continue
      const start = `${m[1]}:${m[2]}`
      const end = `${m[3]}:${m[4]}`
      if (start === end) {
        if (col === 'toteutunut') skipped.push({ date: currentDate, text: it.str.trim() })
        continue
      }
      segments.push({ date: currentDate, start, end, code: m[5], col })
    }
  }

  // Toteutuneet ensisijaisesti; suunnitellut vain päiville, joilla ei ole toteutunutta merkintää.
  const actualDates = new Set(segments.filter((s) => s.col === 'toteutunut').map((s) => s.date))
  const chosen = segments
    .filter((s) => s.col === 'toteutunut' || !actualDates.has(s.date))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))

  // Yhdistä keskiyön kohdalta pilkotut osat: "...-24:00" päivänä D + "00:00-..." päivänä D+1
  const shifts: ImportedShift[] = []
  for (const s of chosen) {
    const prev = shifts.at(-1)
    const prevEndsMidnight = prev && (prev.end === '24:00' || prev.end === '00:00')
    if (prev && prevEndsMidnight && s.start === '00:00' && addDay(prev.date) === s.date && prev.code === s.code) {
      prev.end = s.end
      continue
    }
    shifts.push({ date: s.date, start: s.start, end: s.end, code: s.code, source: s.col })
  }
  for (const s of shifts) if (s.end === '24:00') s.end = '00:00'

  return { period, shifts, totals, skipped }
}
