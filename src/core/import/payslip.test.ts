// Palkkalaskelman jäsennys keksityllä aineistolla (asettelu kuten tunnettu laskelmapohja).
import { describe, expect, it } from 'vitest'
import { classify, NotPayslipError, parseNumber, parsePayslip, type LineKind } from './payslip'
import type { TextItem } from './tyovuorovelho'

type Cell = [number, string]
const rowsToItems = (rows: [number, Cell[]][], page = 1): TextItem[] =>
  rows.flatMap(([y, cells]) => cells.map(([x, str]) => ({ page, x, y, str })))

function line(y: number, first: string, rest: string[], cols: { qty?: string; rate?: string; units?: string; total: string }, period?: [string, string]): [number, Cell[]][] {
  const head: Cell[] = [[56, first]]
  if (cols.qty) head.push([187, cols.qty])
  if (cols.rate) head.push([cols.units ? 256 : 269, cols.rate])
  if (cols.units) head.push([339, cols.units])
  head.push([505, cols.total])
  const out: [number, Cell[]][] = [[y, head]]
  let yy = y - 11
  for (const l of rest) {
    out.push([yy, [[56, l]]])
    yy -= 11
  }
  if (period) out.push([yy, [[56, `${period[0]}-`]]], [yy - 11, [[56, period[1]]]])
  return out
}

const P: [string, string] = ['1.3.2027', '15.3.2027']

function samplePage1(): TextItem[] {
  return rowsToItems([
    [817, [[566, '1/2']]],
    [778, [[318, 'PALKKAKAUSI'], [441, 'MAKSUPÄIVÄ']]],
    [774, [[51, 'PALKKALASKELMA']]],
    [762, [[318, '1.3.2027 -'], [441, '31.3.2027']]],
    [752, [[51, 'ESIMERKKI TURVA OY']]],
    [751, [[318, '31.3.2027']]],
    [694, [[318, 'MAKSETAAN']]],
    [691, [[51, 'Testi Henkilö']]],
    [672, [[318, '1 012,34']]],
    [615, [[51, 'ERITTELY']]],
    [594, [[56, 'ERITTELYT'], [149, 'YKSIKÖT/MÄÄRÄ'], [262, 'A-HINTA'], [344, 'YKSIKÖT'], [403, 'YKSIKKÖHINTA'], [500, 'YHTEENSÄ']]],
    ...line(576, '11005', ['Tasopalkka /tp'], { qty: '80,00', rate: '14,84', total: '1 187,20' }, P),
    ...line(520, '20114', ['Sunnuntaikorotu', 's 100%'], { qty: '8,00', rate: '14,84', total: '118,72' }, P),
    ...line(460, '30001 Iltatyölisä', [], { qty: '12,00', rate: '1,14', total: '13,68' }, P),
    ...line(420, '40100', ['Vaatehuoltokor', 'vaus'], { qty: '1,00', rate: '25,00', total: '25,00' }, P),
    ...line(360, '90000', ['Ennakonpidätys'], { units: '5 000,00', total: '-201,32' }),
    ...line(320, '90100', ['Työeläkemaksu', 'TyEL'], { rate: '1 344,60', units: '7,30', total: '-98,16' }),
    ...line(270, '90200', ['Työttömyysvaku', 'utusmaksu'], { rate: '1 344,60', units: '0,89', total: '-11,97' }),
  ])
}

function samplePage2(): TextItem[] {
  return rowsToItems(
    [
      [817, [[566, '2/2']]],
      [801, [[51, 'KERTYMÄ PALKKAKAUDELTA']]],
      [781, [[56, 'PALKKALAJI'], [511, 'SUMMA']]],
      [745, [[56, 'Rahapalkka'], [503, '1 344,60']]],
      [620, [[56, 'Maksetaan'], [506, '1033,15']]],
      [581, [[51, 'KERTYMÄ VUODEN ALUSTA']]],
      [524, [[56, 'Rahapalkka'], [333, '5 000,00']]],
      [313, [[307, 'TASOPALKKA'], [430, 'VARSINAINEN PALKKA']]],
      [298, [[307, '14,84'], [430, '14,84']]],
      [273, [[61, 'HENKILÖKOHTAINEN'], [307, 'KTA']]],
      [258, [[307, '16,90']]],
      [210, [[61, 'TUNTIPALKKA']]],
      [195, [[61, '14,84']]],
      [91, [[61, 'PROSENTTIKORTTI'], [184, 'PROSENTTI1 15,0%'], [307, 'PROSENTTI2 40,0%']]],
      [79, [[184, 'TULORAJA 20 000,00€']]],
    ],
    2,
  )
}

describe('parseNumber', () => {
  it.each([
    ['1 999,20', 1999.2],
    ['1\u00a0999,20', 1999.2],
    ['-265,41', -265.41],
    ['14,84', 14.84],
    ['0,83', 0.83],
    ['8 646,00', 8646],
    ['1570,06', 1570.06],
    ['12', 12],
    ['50 €', 50],
  ])('%s → %d', (s, v) => expect(parseNumber(s)).toBe(v))
  it.each(['abc', '16.11.2026-', '1,2,3', ''])('%s → undefined', (s) => expect(parseNumber(s)).toBeUndefined())
})

describe('classify', () => {
  it.each<[string, string, LineKind]>([
    ['11005', 'Tasopalkka /tp', 'tuntipalkka'],
    ['10000', 'Kuukausipalkka', 'kuukausipalkka'],
    ['20000', 'Ylityö perusosa', 'ylityoPerus'],
    ['20050', 'Ylityö 50 % vko', 'ylityo50'],
    ['20100', 'Ylityö 100 %', 'ylityo100'],
    ['20114', 'Sunnuntaikorotus 100%', 'su'],
    ['20120', 'Erityislauantaikorotus 50%', 'erla'],
    ['30001', 'Iltatyölisä', 'ilta'],
    ['30002', 'Yötyölisä', 'yo'],
    ['30005', 'Iltatyölisä sunnuntai', 'suIlta'],
    ['30006', 'Yötyölisä sunnuntai', 'suYo'],
    ['30007', 'Iltatyölisä erityislauantai', 'erlaIlta'],
    ['30008', 'Yötyölisä erityislauantai', 'erlaYo'],
    ['30060', 'Lauantailisä', 'la'],
    ['30100', 'Koulutuslisä', 'koulutus'],
    ['90000', 'Ennakonpidätys', 'ennakko'],
    ['90100', 'Työeläkemaksu TyEL', 'tyel'],
    ['90200', 'Työttömyysvakuutusmaksu', 'tvm'],
    ['40100', 'Vaatehuoltokorvaus', 'muu'],
    // tunnettu koodi, tuntematon nimike → koodista
    ['30002', 'YT-lisä', 'yo'],
  ])('%s %s → %s', (code, label, kind) => expect(classify(code, label)).toBe(kind))
})

describe('parsePayslip (keksitty laskelma)', () => {
  const p = parsePayslip([...samplePage2(), ...samplePage1()])

  it('otsikkotiedot', () => {
    expect(p.payDate).toBe('2027-03-31')
    expect(p.payPeriod).toEqual({ start: '2027-03-01', end: '2027-03-31' })
    expect(p.workPeriod).toEqual({ start: '2027-03-01', end: '2027-03-15' })
    expect(p.gross).toBe(1344.6)
    expect(p.net).toBe(1012.34) // MAKSETAAN-kenttä voittaa kertymän
    expect(p.tax).toEqual({ p1: 15, p2: 40, limit: 20000, counted: 5000 })
    expect(p.hourlyRate).toBe(14.84)
    expect(p.kta).toBe(16.9)
  })

  it('erät: monirivinen nimike, sarakkeet, jaksot', () => {
    expect(p.lines.map((l) => [l.code, l.label, l.kind, l.qty, l.rate, l.units, l.total])).toEqual([
      ['11005', 'Tasopalkka /tp', 'tuntipalkka', 80, 14.84, undefined, 1187.2],
      ['20114', 'Sunnuntaikorotu s 100%', 'su', 8, 14.84, undefined, 118.72],
      ['30001', 'Iltatyölisä', 'ilta', 12, 1.14, undefined, 13.68],
      ['40100', 'Vaatehuoltokor vaus', 'muu', 1, 25, undefined, 25],
      ['90000', 'Ennakonpidätys', 'ennakko', undefined, undefined, 5000, -201.32],
      ['90100', 'Työeläkemaksu TyEL', 'tyel', undefined, 1344.6, 7.3, -98.16],
      ['90200', 'Työttömyysvaku utusmaksu', 'tvm', undefined, 1344.6, 0.89, -11.97],
    ])
    expect(p.lines[0].period).toEqual({ start: '2027-03-01', end: '2027-03-15' })
    expect(p.lines[4].period).toBeUndefined()
  })

  it('ei poimi henkilö- tai yritystietoja', () => {
    const s = JSON.stringify(p)
    expect(s).not.toMatch(/Testi|Henkilö|ESIMERKKI/)
  })

  it('kohteiden järjestys ei vaikuta', () => {
    const shuffled = [...samplePage1(), ...samplePage2()].reverse()
    expect(parsePayslip(shuffled)).toEqual(p)
  })

  it('brutto ja netto lasketaan, jos kertymäsivu puuttuu', () => {
    const only1 = samplePage1().filter((i) => i.str !== 'MAKSETAAN' && i.str !== '1 012,34')
    const q = parsePayslip(only1)
    expect(q.gross).toBe(1344.6)
    expect(q.net).toBe(1033.15)
    expect(q.tax).toBeUndefined()
  })
})

describe('parsePayslip: virheet', () => {
  it('tyhjä', () => expect(() => parsePayslip([])).toThrow(NotPayslipError))
  it('vuorotuloste ei kelpaa', () =>
    expect(() => parsePayslip(rowsToItems([[800, [[30, 'Toteutuneet työvuorot: 16.12.2026 - 31.12.2026']]]]))).toThrow(NotPayslipError))
  it('ei maksupäivää', () => {
    const items = samplePage1().filter((i) => i.str !== '31.3.2027' || i.x !== 441)
    expect(() => parsePayslip(items)).toThrow(/maksupäivää/)
  })
  it('ei eriä', () =>
    expect(() =>
      parsePayslip(rowsToItems([[778, [[441, 'MAKSUPÄIVÄ']]], [774, [[51, 'PALKKALASKELMA']]], [762, [[441, '31.3.2027']]], [594, [[56, 'ERITTELYT'], [500, 'YHTEENSÄ']]]])),
    ).toThrow(/palkkaeriä/))
})
