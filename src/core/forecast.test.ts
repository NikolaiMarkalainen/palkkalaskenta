import { describe, expect, it } from 'vitest'
import { predictPayslip } from './forecast'
import type { ParsedPayslip } from './import/payslip'
import { profile } from './testProfile'

const me = profile()
// 16.–31.3.2027 → maksu 15.4.2027; 10 arkivuoroa 08–16 (80 h, ei lisiä; 26.3. ja 29.3. pääsiäispyhiä)
const shifts = ['16', '17', '18', '19', '22', '23', '24', '25', '30', '31'].map((d) => ({ date: `2027-03-${d}`, start: '08:00', end: '16:00' }))
const base: ParsedPayslip = {
  payDate: '2027-03-31',
  lines: [
    { code: '11005', label: 'Tasopalkka /tp', kind: 'tuntipalkka', qty: 10, rate: 14.84, total: 148.4 },
    { code: '90000', label: 'Ennakonpidätys', kind: 'ennakko', units: 5000, total: -29.68 },
    { code: '90100', label: 'TyEL', kind: 'tyel', rate: 148.4, units: 7.3, total: -10.83 },
    { code: '90200', label: 'TVM', kind: 'tvm', rate: 148.4, units: 0.89, total: -1.32 },
  ],
  gross: 148.4,
  net: 106.57,
  tax: { p1: 20, p2: 40, limit: 5500 },
  kta: 17,
}

describe('ennustelaskelma', () => {
  const p = predictPayslip('2027-04-15', me, shifts, [base])

  it('palkkaerät vuoroista, koodit laskelmalta', () => {
    expect(p.lines.map((l) => [l.code, l.kind, l.qty, l.total])).toEqual([['11005', 'tuntipalkka', 80, 1187.2]])
    expect(p.gross).toBe(1187.2)
    expect(p.basis).toBe('2027-03-31')
  })

  it('TyEL ja TVM pohjalaskelman prosenteilla', () => {
    const d = Object.fromEntries(p.deductions.map((x) => [x.kind, x.amount]))
    expect(d.tyel).toBe(86.67)
    expect(d.tvm).toBe(10.57)
  })

  it('ennakko: kertymä 5000 → 500 € 20 %, loput 40 % (tuloraja 5500)', () => {
    expect(p.cardIncomeBefore).toBe(5000)
    const tax = p.deductions.find((x) => x.kind === 'ennakko')!
    expect(tax.amount).toBe(100 + 274.88)
    expect(tax.detail).toMatch(/500,00 € × 20 % \+ 687,20 € × 40 %/)
    expect(p.net).toBe(Math.round((1187.2 - 86.67 - 10.57 - 374.88) * 100) / 100)
  })

  it('välissä olevan maksun ennuste lisätään kertymään', () => {
    // 15.4. laskelmaa ei ole → 30.4. maksun kertymään lisätään 15.4. ennuste
    const more = [...shifts, ...['01', '02'].map((d) => ({ date: `2027-04-${d}`, start: '08:00', end: '16:00' }))]
    const q = predictPayslip('2027-04-30', me, more, [base])
    expect(q.cardIncomeBefore).toBe(5000 + 1187.2)
    expect(q.deductions.find((x) => x.kind === 'ennakko')!.detail).toMatch(/× 40 %$/)
    expect(q.notes.join(' ')).toMatch(/välissä olevan maksun/)
  })

  it('uusi vuosi: kertymä alkaa nollasta, huomautus', () => {
    const dec: ParsedPayslip = { ...base, payDate: '2027-12-31' }
    const q = predictPayslip('2028-01-14', me, [{ date: '2027-12-20', start: '08:00', end: '16:00' }], [dec])
    expect(q.cardIncomeBefore).toBe(0)
    expect(q.deductions.find((x) => x.kind === 'ennakko')!.detail).toMatch(/× 20 %$/)
    expect(q.notes.join(' ')).toMatch(/Uusi vuosi 2028/)
  })

  it('ilman laskelmaa: oletusprosentit, ei nettoa', () => {
    const q = predictPayslip('2027-04-15', me, shifts, [])
    expect(q.deductions.map((x) => x.kind)).toEqual(['tyel', 'tvm'])
    expect(q.net).toBeUndefined()
    expect(q.notes.join(' ')).toMatch(/Ennakonpidätystä ei voi laskea/)
  })

  it('pohjaksi uusin laskelma ennen maksupäivää (ei myöhempää)', () => {
    const later = { ...base, payDate: '2027-05-15', tax: { p1: 1, p2: 2, limit: 1 } }
    expect(predictPayslip('2027-04-15', me, shifts, [later, base]).basis).toBe('2027-03-31')
  })
})

describe('tuloraja lasketaan verokortin kertymästä, ei vuoden alusta', () => {
  // Muutosverokortti: vuoden alusta 20 000 €, mutta tulorajaan laskettu vain 5 000 €
  const card: ParsedPayslip = { ...base, tax: { p1: 20, p2: 40, limit: 5500, counted: 5000 }, ytd: { taxable: 20000, withheld: 2000 } }
  const p = predictPayslip('2027-04-15', me, shifts, [card])
  it('raja-arvo verokortin kertymästä', () => {
    expect(p.cardIncomeBefore).toBe(5000)
    expect(p.deductions.find((x) => x.kind === 'ennakko')!.detail).toMatch(/500,00 € × 20 %/)
  })
  it('vuoden alun kertymä näytetään erikseen', () => expect(p.ytdAfter).toBe(20000 + 1187.2))
  it('huomautus kertoo rajan ylittymisestä tässä maksussa', () => expect(p.notes.join(' ')).toMatch(/ylittyy tässä maksussa/))
  it('rajaan jäljellä, kun ei ylity', () => {
    const q = predictPayslip('2027-04-15', me, shifts, [{ ...card, tax: { p1: 20, p2: 40, limit: 9000, counted: 5000 } }])
    expect(q.notes.join(' ')).toMatch(/Tulorajaan jäljellä 2 812,80 €/)
  })
})

describe('tallennettu verokortti', () => {
  const own = { validFrom: '2027-01-01', validTo: '2027-12-31', p1: 15, limit: 30000, p2: 45, annualEstimate: 6000 }
  it('ohittaa laskelman verotiedot, varoittaa vuositulojen arviosta', () => {
    const q = predictPayslip('2027-04-15', profile({ taxCard: own }), shifts, [{ ...base, ytd: { taxable: 5500, withheld: 600 } }])
    const tax = q.deductions.find((x) => x.kind === 'ennakko')!
    expect(tax.detail).toMatch(/× 15 %$/)
    expect(q.notes.join(' ')).toMatch(/tallennetun verokortin/)
    expect(q.taxWarnings[0]).toMatch(/vuositulojen arvion \(6 000,00 €\)/)
  })
  it('verokortti ei voimassa → huomautus, laskelman tiedot', () => {
    const q = predictPayslip('2027-04-15', profile({ taxCard: { ...own, validFrom: '2026-01-01', validTo: '2026-12-31' } }), shifts, [base])
    expect(q.notes.join(' ')).toMatch(/ei ole voimassa/)
    expect(q.deductions.find((x) => x.kind === 'ennakko')!.detail).toMatch(/20 %/)
  })
  it('kertymä verokortin voimaantulosta, kun laskelma on eri verokortin ajalta', () => {
    const mid = { ...own, validFrom: '2027-04-01', limit: 1000 }
    const q = predictPayslip('2027-04-15', profile({ taxCard: mid }), shifts, [base])
    expect(q.cardIncomeBefore).toBe(0) // 31.3. laskelma on ennen voimaantuloa
    expect(q.deductions.find((x) => x.kind === 'ennakko')!.detail).toMatch(/1 000,00 € × 15 % \+ 187,20 € × 45 %/)
  })
})

it('verokortti: vain perusprosentti → koko maksu perusprosentilla, huomautus', () => {
  const own = { validFrom: '2027-01-01', validTo: '2027-12-31', p1: 9, limit: 1000, p2: 35, baseRateOnly: true }
  const q = predictPayslip('2027-04-15', profile({ taxCard: own }), shifts, [base])
  const tax = q.deductions.find((x) => x.kind === 'ennakko')!
  expect(tax.amount).toBe(Math.round(1187.2 * 9) / 100)
  expect(tax.detail).toMatch(/1 187,20 € × 9 %$/)
  expect(q.notes.join(' ')).toMatch(/vain perusprosentilla 9 %/)
})
