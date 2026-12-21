// TyövuoroVelho-tulosteen ("Toteutuneet työvuorot", PDF) jäsennys.
// Toimii PDF:n tekstielementeistä (sijainti + teksti), joten sama logiikka toimii selaimessa ja testeissä.
//
// Tulosteen rakenne:
//  - otsikko "Toteutuneet työvuorot: 16.12.2026 - 31.12.2026 (24/2026)"
//  - sarakeotsikot: pvm | Suunnitellut | Toteutuneet | Yht | Ilta | Yö | La | Su | Su Ilta | Su Yö | ErLa (| ErLa Ilta | ErLa Yö sivulla 2)
//  - päivärivit "la 19.12." ja aikavälit "00:00-00:20*9HNI"; saman päivän lisäosat seuraavilla riveillä ilman päivää
//  - keskiyön ylittävä vuoro on pilkottu: "14:30-24:00" päivälle D ja "00:00-00:20" päivälle D+1
//  - "00:00-00:00*TH" = nollan mittainen merkintä (ei työvuoro, esim. peruttu päivä)
//  - "@16:00-24:00*LISÄ": @ = käsin muutettu/lisätty merkintä (esim. lisätilaus)
//  - "04:55-14:30S*2KPA": kirjain ajan perässä = poissaolo (S = sairaus; ei vuorolisiä, lasketaan työaikaan)
//  - VAIN Toteutuneet-sarake on maksun peruste: suunniteltu vuoro ilman toteutunutta ei ole tehty työtä
//    (tulevat päivät on esitäytetty Toteutuneet-sarakkeeseen)
//  - sarake "50%": jaksoylityö (3 vk > 120 h), merkitty jakson viimeisen viikon riville "vk NN"
//  - sarake "Hälytys aika": hälytystyön korvaustunnit päivälle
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
  /** Poissaolokirjain ajan perässä, esim. "S" (sairaus) */
  absence?: string
  /** Merkintä alkoi @-merkillä (käsin muutettu / lisätilaus) */
  marked?: boolean
}

export interface DatedHours {
  /** Päivä, jonka riville (tai jonka jälkeiselle vk-riville) arvo on merkitty */
  date: string
  hours: number
}

export type TotalKey = 'total' | HourCategory

export interface VelhoImport {
  period: { start: string; end: string }
  shifts: ImportedShift[]
  /** Tulosteen "Maksuun"-rivin summat (tunteina) */
  totals: Partial<Record<TotalKey, number>>
  /** Ohitetut merkinnät, esim. nollan mittaiset koodit */
  skipped: { date: string; text: string }[]
  /** "50%"-sarake: jaksoylityö (vk-riviltä; date = viikon viimeinen päivärivi) */
  overtime: DatedHours[]
  /** "Hälytys aika" -sarake päivittäin */
  callIn: DatedHours[]
  /** Maksuun-rivin ylityö- ja hälytystunnit */
  overtimeTotal?: number
  callInTotal?: number
  /** "Palkkalajitapahtumat"-tekstit (esim. ilta-/yölisä ylityöltä) */
  events: string[]
}

export class NotVelhoError extends Error {
  constructor() {
    super('Tiedosto ei näytä TyövuoroVelhon "Toteutuneet työvuorot" -tulosteelta.')
  }
}

const TITLE = /Toteutuneet työvuorot:\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/
const DAY = /^(ma|ti|ke|to|pe|la|su)\s+(\d{1,2})\.(\d{1,2})\.$/
const RANGE = /^(@)?(\d{2}):(\d{2})-(\d{2}):(\d{2})([A-ZÅÄÖ]*)\*(\S+)$/
const DURATION = /^(\d{1,3}):(\d{2})$/
const duration = (s: string) => {
  const m = s.trim().match(DURATION)
  return m ? Number(m[1]) + Number(m[2]) / 60 : undefined
}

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

  type Segment = { date: string; start: string; end: string; code: string; col: 'toteutunut' | 'suunniteltu'; absence?: string; marked?: boolean }
  const segments: Segment[] = []
  const skipped: VelhoImport['skipped'] = []
  const totals: VelhoImport['totals'] = {}
  const overtime: DatedHours[] = []
  const callIn: DatedHours[] = []
  const events: string[] = []
  let overtimeTotal: number | undefined
  let callInTotal: number | undefined
  let inEvents = false

  // Sarakeotsikot sivuittain
  let headers: { x: number; str: string }[] = []
  let page = 0
  let currentDate: string | undefined
  let lastDay: string | undefined

  for (const row of all) {
    if (row[0].page !== page) {
      page = row[0].page
      headers = []
      currentDate = undefined
      lastDay = undefined
      inEvents = false
    }
    const text = row.map((i) => i.str).join(' ').trim()
    if (/^Palkkalajitapahtumat/.test(text)) {
      inEvents = true
      continue
    }
    if (inEvents) {
      if (/Ei lasketa|^Toteutuneet työvuorot/.test(text)) inEvents = false
      else {
        events.push(text)
        continue
      }
    }
    if (row[0].str === 'pvm') {
      headers = row.slice(1).map((i) => ({ x: i.x, str: i.str.trim() }))
      continue
    }
    if (!headers.length) continue

    const first = row[0].str.trim()
    const day = first.match(DAY)
    if (day) currentDate = lastDay = dateOf(Number(day[2]), Number(day[3]))
    else if (/^(vk|Edellinen|Yhteensä|Tavoite|Aikahyvitys|Maksuun|Työpv)/.test(first)) currentDate = undefined

    if (first === 'Maksuun') {
      for (const it of row.slice(1)) {
        const h = nearest(headers, it.x)
        const v = Number(it.str.replace(',', '.'))
        if (!h || !Number.isFinite(v)) continue
        if (h.str === '50%') overtimeTotal = v
        else if (h.str === 'Hälytys aika') callInTotal = v
        else if (TOTAL_HEADERS[h.str]) totals[TOTAL_HEADERS[h.str]] = v
      }
      continue
    }

    // Ylityö- ja hälytyssarakkeet: päiväriveillä ja vk-riveillä (ei Edellinen/Yhteensä)
    const isWeek = /^vk\s/.test(first)
    const rowDate = day ? currentDate : isWeek ? lastDay : undefined
    if (rowDate) {
      for (const it of row.slice(1)) {
        const v = duration(it.str)
        const h = v !== undefined ? nearest(headers, it.x) : undefined
        if (!h || !v) continue
        if (h.str === '50%') overtime.push({ date: rowDate, hours: v })
        else if (h.str === 'Hälytys aika' && day) callIn.push({ date: rowDate, hours: v })
      }
    }

    if (!currentDate) continue
    for (const it of row) {
      const m = it.str.trim().match(RANGE)
      if (!m) continue
      const h = nearest(headers, it.x)
      const col = h?.str === 'Toteutuneet' ? 'toteutunut' : h?.str === 'Suunnitellut' ? 'suunniteltu' : undefined
      if (!col) continue
      const start = `${m[2]}:${m[3]}`
      const end = `${m[4]}:${m[5]}`
      if (start === end) {
        if (col === 'toteutunut') skipped.push({ date: currentDate, text: it.str.trim() })
        continue
      }
      segments.push({ date: currentDate, start, end, code: m[7], col, ...(m[6] ? { absence: m[6] } : {}), ...(m[1] ? { marked: true } : {}) })
    }
  }

  // Vain Toteutuneet: suunniteltu ilman toteutunutta = ei tehty (esim. peruttu, TH)
  const chosen = segments.filter((s) => s.col === 'toteutunut').sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))

  // Yhdistä keskiyön kohdalta pilkotut osat: "...-24:00" päivänä D + "00:00-..." päivänä D+1
  const shifts: ImportedShift[] = []
  for (const s of chosen) {
    const prev = shifts.at(-1)
    const prevEndsMidnight = prev && (prev.end === '24:00' || prev.end === '00:00')
    if (prev && prevEndsMidnight && s.start === '00:00' && addDay(prev.date) === s.date && prev.code === s.code && prev.absence === s.absence) {
      prev.end = s.end
      continue
    }
    shifts.push({
      date: s.date, start: s.start, end: s.end, code: s.code, source: s.col,
      ...(s.absence ? { absence: s.absence } : {}), ...(s.marked ? { marked: true } : {}),
    })
  }
  for (const s of shifts) if (s.end === '24:00') s.end = '00:00'

  return { period, shifts, totals, skipped, overtime, callIn, overtimeTotal, callInTotal, events }
}
