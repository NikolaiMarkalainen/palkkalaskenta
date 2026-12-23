// Palkkalaskelman (PDF) jäsennys tekstielementeistä.
// Tunnettu asettelu: "PALKKALASKELMA" / "ERITTELY", sarakkeet ERITTELYT | YKSIKÖT/MÄÄRÄ | A-HINTA | YKSIKÖT |
// YKSIKKÖHINTA | YHTEENSÄ. Rivi alkaa 5-numeroisella palkkalajikoodilla; nimike jatkuu seuraaville riveille,
// ja sen alla on ansaintajakso "16.11.2026-" / "30.11.2026".
//
// Henkilötietoja (nimi, henkilötunnus, osoite) EI poimita.

import type { TextItem } from './tyovuorovelho'

/** Palkkaerän tyyppi: mitä TES-sääntöä vasten erä tarkistetaan */
export type LineKind =
  | 'tuntipalkka'
  | 'kuukausipalkka'
  | 'ylityoPerus'
  | 'ylityo50'
  | 'ylityo100'
  | 'su'
  | 'erla'
  | 'ilta'
  | 'yo'
  | 'suIlta'
  | 'suYo'
  | 'erlaIlta'
  | 'erlaYo'
  | 'la'
  | 'koulutus'
  | 'halytys'
  | 'sairaus'
  | 'pidennys'
  | 'ylityoIlta'
  | 'ylityoYo'
  | 'ennakko'
  | 'tyel'
  | 'tvm'
  | 'muu'

export interface PayslipLine {
  code: string
  label: string
  kind: LineKind
  /** YKSIKÖT/MÄÄRÄ (tunnit) */
  qty?: number
  /** A-HINTA (€/h, vähennyksillä peruste €) */
  rate?: number
  /** YKSIKÖT (vähennyksillä prosentti tai kertymä) */
  units?: number
  unitPrice?: number
  total: number
  /** Ansaintajakso */
  period?: { start: string; end: string }
}

export interface ParsedPayslip {
  payDate: string
  payPeriod?: { start: string; end: string }
  /** Työaika, jolta erät on ansaittu (rivien jaksoista) */
  workPeriod?: { start: string; end: string }
  lines: PayslipLine[]
  /** Bruttopalkka (Rahapalkka) */
  gross: number
  /** Maksetaan */
  net: number
  /** Verokortti: prosentit, tuloraja ja tulorajaan laskettu tulo tämän maksun jälkeen (ennakkorivin YKSIKÖT) */
  tax?: { p1: number; p2: number; limit: number; counted?: number }
  /** Kertymä vuoden alusta (tämä maksu mukaan lukien) */
  ytd?: { taxable: number; withheld: number }
  hourlyRate?: number
  kta?: number
}

export class NotPayslipError extends Error {
  constructor(msg = 'Tiedosto ei näytä tunnetulta palkkalaskelmalta. Tuettu: Maventan palkkalaskelma (PDF).') {
    super(msg)
  }
}

export const DEDUCTION_KINDS: LineKind[] = ['ennakko', 'tyel', 'tvm']

const CODE_LINE = /^(\d{5})(?:\s+(.*))?$/
const DATE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/
const DATE_START = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-$/
const DATE_RANGE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/
const NUM = /^-?\d{1,3}(?:[ \u00a0]\d{3})*(?:,\d+)?$|^-?\d+(?:,\d+)?$/

const pad = (n: string | number) => String(n).padStart(2, '0')
const iso = (d: string, m: string, y: string) => `${y}-${pad(m)}-${pad(d)}`

export function parseNumber(s: string): number | undefined {
  const t = s.trim().replace(/€$/, '').trim()
  if (!NUM.test(t)) return undefined
  return Number(t.replace(/[ \u00a0]/g, '').replace(',', '.'))
}

/** Luokittelee erän nimikkeen ja koodin perusteella. Järjestys on tärkeä (tarkimmat ensin). */
export function classify(code: string, label: string): LineKind {
  const k = label.toLowerCase().replace(/\s+/g, '')
  const rules: [RegExp, LineKind][] = [
    [/ennakonpid/, 'ennakko'],
    [/työeläke|tyel/, 'tyel'],
    [/työttömyysvak|tvm/, 'tvm'],
    [/iltatyölisä.*ylityö/, 'ylityoIlta'],
    [/yötyölisä.*ylityö/, 'ylityoYo'],
    [/pidennys/, 'pidennys'],
    [/ylityö.*perus/, 'ylityoPerus'],
    [/ylityö.*100/, 'ylityo100'],
    [/ylityö.*50/, 'ylityo50'],
    [/iltatyölisä.*(erla|erityis|aatto)/, 'erlaIlta'],
    [/yötyölisä.*(erla|erityis|aatto)/, 'erlaYo'],
    [/iltatyölisä.*(sunnuntai|pyhä)/, 'suIlta'],
    [/yötyölisä.*(sunnuntai|pyhä)/, 'suYo'],
    [/sunnuntaikorotu|pyhäkorotu/, 'su'],
    [/erityislauantai|aattokorotu|erla/, 'erla'],
    [/iltatyölisä|iltalisä/, 'ilta'],
    [/yötyölisä|yölisä/, 'yo'],
    [/lauantai(työ)?lisä/, 'la'],
    [/koulutuslisä/, 'koulutus'],
    [/hälytys/, 'halytys'],
    [/sairaus|sairasaja/, 'sairaus'],
    [/kuukausipalkka/, 'kuukausipalkka'],
    [/tasopalkka|tuntipalkka|peruspalkka/, 'tuntipalkka'],
  ]
  for (const [re, kind] of rules) if (re.test(k)) return kind
  const byCode: Record<string, LineKind> = {
    '11005': 'tuntipalkka', '20000': 'ylityoPerus', '20050': 'ylityo50', '20114': 'su',
    '20307': 'pidennys', '30111': 'ylityoIlta', '30112': 'ylityoYo',
    '30001': 'ilta', '30002': 'yo', '30005': 'suIlta', '30006': 'suYo', '30060': 'la',
    '90000': 'ennakko', '90100': 'tyel', '90200': 'tvm',
  }
  return byCode[code] ?? 'muu'
}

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

type Col = 'qty' | 'rate' | 'units' | 'unitPrice' | 'total'
const HEADER: Record<string, Col> = {
  'YKSIKÖT/MÄÄRÄ': 'qty',
  'A-HINTA': 'rate',
  'YKSIKÖT': 'units',
  'YKSIKKÖHINTA': 'unitPrice',
  'YHTEENSÄ': 'total',
}

/** Tekstiä, joka on otsikon alla olevassa kentässä (esim. MAKSUPÄIVÄ → 15.12.2026) */
function below(all: TextItem[][], label: string, maxRows = 3): string[] {
  for (let r = 0; r < all.length; r++) {
    const h = all[r].find((i) => i.str.trim() === label)
    if (!h) continue
    const out: string[] = []
    for (let k = r + 1; k < Math.min(all.length, r + 1 + maxRows); k++) {
      if (all[k][0].page !== h.page) break
      const it = all[k].find((i) => Math.abs(i.x - h.x) <= 12)
      if (it) out.push(it.str.trim())
    }
    return out
  }
  return []
}

/** Kasvata, kun jäsennys oppii uusia tietoja: tallennetut laskelmat luetaan silloin uudelleen PDF:stä */
export const PAYSLIP_PARSER_VERSION = 3

export function parsePayslip(items: TextItem[]): ParsedPayslip {
  const all = rows(items)
  const text = all.flat().map((i) => i.str)
  if (!text.some((s) => /PALKKALASKELMA/i.test(s)) || !text.some((s) => s.trim() === 'ERITTELYT')) {
    throw new NotPayslipError()
  }

  // Otsikkotiedot
  const payDateStr = below(all, 'MAKSUPÄIVÄ', 2).find((s) => DATE.test(s))
  if (!payDateStr) throw new NotPayslipError('Laskelmasta ei löytynyt maksupäivää.')
  const [, pd, pm, py] = payDateStr.match(DATE)!
  const payDate = iso(pd, pm, py)

  const periodText = below(all, 'PALKKAKAUSI', 3).join(' ').replace(/\s+/g, ' ').trim()
  const pr = periodText.match(DATE_RANGE)
  const payPeriod = pr ? { start: iso(pr[1], pr[2], pr[3]), end: iso(pr[4], pr[5], pr[6]) } : undefined

  const netStr = below(all, 'MAKSETAAN', 2)[0]
  let net = netStr !== undefined ? parseNumber(netStr) : undefined

  // Erittely
  const lines: PayslipLine[] = []
  let headers: { x: number; col: Col }[] = []
  let current: (PayslipLine & { labelParts: string[]; pendingStart?: string }) | undefined
  let inSection = false

  const flush = () => {
    if (!current) return
    const { labelParts, pendingStart: _p, ...line } = current
    line.label = labelParts.join(' ').replace(/\s+/g, ' ').trim()
    line.kind = classify(line.code, line.label)
    lines.push(line)
    current = undefined
  }

  for (const row of all) {
    const first = row[0].str.trim()
    if (first === 'ERITTELYT') {
      headers = row
        .filter((i) => HEADER[i.str.trim()])
        .map((i) => ({ x: i.x + i.str.trim().length * 2.5, col: HEADER[i.str.trim()] }))
      inSection = true
      continue
    }
    if (/^KERTYMÄ/.test(first) || /^\d+\/\d+$/.test(first)) {
      if (/^KERTYMÄ/.test(first)) {
        flush()
        inSection = false
      }
      continue
    }
    if (!inSection) continue

    const code = first.match(CODE_LINE)
    if (code) {
      flush()
      current = { code: code[1], label: '', kind: 'muu', total: 0, labelParts: code[2] ? [code[2]] : [] }
      for (const it of row.slice(1)) {
        const v = parseNumber(it.str)
        if (v === undefined) continue
        // Lähin sarake: oikealle tasatut luvut → verrataan otsikon keskikohtaan
        const h = headers.reduce((b, c) => (Math.abs(c.x - it.x) < Math.abs(b.x - it.x) ? c : b))
        current[h.col] = v
      }
      continue
    }
    if (!current) continue
    const ds = first.match(DATE_START)
    const de = first.match(DATE)
    if (ds) current.pendingStart = iso(ds[1], ds[2], ds[3])
    else if (de && current.pendingStart) {
      current.period = { start: current.pendingStart, end: iso(de[1], de[2], de[3]) }
      current.pendingStart = undefined
    } else current.labelParts.push(row.map((i) => i.str).join(' '))
  }
  flush()

  if (!lines.length) throw new NotPayslipError('Laskelmasta ei löytynyt palkkaeriä.')

  // Kertymät: "nimi … summa" -rivit otsikon alla seuraavaan KERTYMÄ-otsikkoon asti
  const section = (title: string) => {
    const out = new Map<string, number>()
    const idx = all.findIndex((r) => r[0].str.trim() === title)
    if (idx < 0) return out
    for (let r = idx + 1; r < all.length; r++) {
      const name = all[r][0].str.trim()
      if (/^KERTYMÄ|^VEROTUSTIEDOT/.test(name)) break
      const v = all[r].length > 1 ? parseNumber(all[r].at(-1)!.str) : undefined
      if (v !== undefined) out.set(name, v)
    }
    return out
  }
  const kv = section('KERTYMÄ PALKKAKAUDELTA')
  const yv = section('KERTYMÄ VUODEN ALUSTA')
  const ytd = yv.has('Ennakonpid. al. tul')
    ? { taxable: yv.get('Ennakonpid. al. tul')!, withheld: Math.abs(yv.get('Ennakonpidätys') ?? 0) }
    : undefined
  const earnings = lines.filter((l) => !DEDUCTION_KINDS.includes(l.kind))
  const gross = kv.get('Rahapalkka') ?? round2(earnings.reduce((a, l) => a + l.total, 0))
  net ??= kv.get('Maksetaan') ?? round2(gross + lines.filter((l) => DEDUCTION_KINDS.includes(l.kind)).reduce((a, l) => a + l.total, 0))

  // Verokortti ja palkkaperusteet
  const flat = all.flat().map((i) => i.str.trim())
  const pct = (re: RegExp) => {
    const m = flat.map((s) => s.match(re)).find(Boolean)
    return m ? parseNumber(m[1]) : undefined
  }
  const p1 = pct(/^PROSENTTI1\s+([\d,]+)\s*%$/)
  const p2 = pct(/^PROSENTTI2\s+([\d,]+)\s*%$/)
  const limit = pct(/^TULORAJA\s+([\d\s,]+)€?$/)
  // Ennakonpidätysrivin YKSIKÖT = tämän verokortin tulorajaan laskettu tulo tämä maksu mukaan lukien
  // (ei välttämättä vuoden alusta: muutosverokortin raja koskee sen voimaantulon jälkeen maksettua tuloa)
  const counted = lines.find((l) => l.kind === 'ennakko')?.units
  const tax = p1 !== undefined && p2 !== undefined && limit !== undefined ? { p1, p2, limit, ...(counted !== undefined ? { counted } : {}) } : undefined
  const num = (label: string) => {
    const v = below(all, label, 2).map(parseNumber).find((x) => x !== undefined)
    return v
  }

  // Työaika: yleisin rivien jakso
  const periods = earnings.map((l) => l.period).filter((p): p is NonNullable<typeof p> => !!p)
  const workPeriod = periods.length
    ? { start: periods.map((p) => p.start).sort()[0], end: periods.map((p) => p.end).sort().at(-1)! }
    : undefined

  return { payDate, payPeriod, workPeriod, lines, gross, net, tax, ...(ytd ? { ytd } : {}), hourlyRate: num('TUNTIPALKKA') ?? num('TASOPALKKA'), kta: num('KTA') }
}

export const round2 = (v: number) => Math.round(v * 100) / 100
