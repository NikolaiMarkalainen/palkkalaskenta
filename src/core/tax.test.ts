import { describe, expect, it } from 'vitest'
import type { ParsedPayslip } from './import/payslip'
import { cardValid, taxStatus, withholding, type TaxCard } from './tax'

// Keksitty muutosverokortti
const card: TaxCard = { validFrom: '2027-06-01', validTo: '2027-12-31', p1: 12, limit: 6000, p2: 40, annualEstimate: 18000 }
const slip = (payDate: string, gross: number, extra: Partial<ParsedPayslip> = {}): ParsedPayslip => ({ payDate, lines: [], gross, net: 0, ...extra })

describe('verokortti', () => {
  it('voimassaolo', () => {
    expect(cardValid(card, '2027-06-01')).toBe(true)
    expect(cardValid(card, '2027-05-31')).toBe(false)
    expect(cardValid(card, '2028-01-14')).toBe(false)
    expect(cardValid(undefined, '2027-07-01')).toBe(false)
  })

  it('pidätys: raja ylittyy kesken maksun', () => {
    expect(withholding(1000, 5500, card)).toEqual({ amount: 500 * 0.12 + 500 * 0.4, under: 500, over: 500 })
    expect(withholding(1000, 7000, card)).toEqual({ amount: 400, under: 0, over: 1000 })
    expect(withholding(1000, 0, card)).toEqual({ amount: 120, under: 1000, over: 0 })
  })

  describe('tila ja varoitukset', () => {
    it('tulorajan kertymä laskelman ennakkoriviltä, vuoden kertymä erikseen', () => {
      const s = taxStatus(card, [slip('2027-11-30', 1500, { tax: { p1: 12, p2: 40, limit: 6000, counted: 5200 }, ytd: { taxable: 17000, withheld: 1500 } })])!
      expect([s.counted, s.limitLeft, s.ytd, s.overLimit, s.overEstimate, s.withheld]).toEqual([5200, 800, 17000, false, false, 1500])
      expect(s.warnings).toEqual([])
    })
    it('vuositulojen arvio ylittyy → varoitus jäännösverosta', () => {
      const s = taxStatus(card, [slip('2027-12-15', 2000, { tax: { p1: 12, p2: 40, limit: 6000, counted: 6900 }, ytd: { taxable: 18500, withheld: 1800 } })])!
      expect(s.overEstimate).toBe(true)
      expect(s.overLimit).toBe(true)
      expect(s.warnings[0]).toMatch(/ylittävät verokortin vuositulojen arvion \(18 000,00 €\) 500,00 €:lla/)
      expect(s.warnings[0]).toMatch(/jäännösveroa/)
      expect(s.warnings[1]).toMatch(/40 %/)
    })
    it('ilman ennakkorivin kertymää: voimaantulon jälkeisten laskelmien brutot; tuleva maksu mukaan', () => {
      const s = taxStatus(card, [slip('2027-05-31', 3000), slip('2027-06-15', 1000), slip('2027-06-30', 1200)], 800)!
      expect(s.counted).toBe(1000 + 1200 + 800)
      expect(s.ytd).toBe(3000 + 1000 + 1200 + 800)
    })
    it('ei verokorttia → ei tilaa', () => expect(taxStatus(undefined, [])).toBeUndefined())
  })
})

it('vanha jäsennys ilman tax.counted: tulorajan kertymä ennakkorivin yksiköistä', () => {
  const s = taxStatus(card, [slip('2027-11-30', 1500, { tax: { p1: 12, p2: 40, limit: 6000 }, lines: [{ code: '90000', label: 'Ennakonpidätys', kind: 'ennakko', units: 5300, total: -180 }] })])!
  expect(s.counted).toBe(5300)
})

it('vain perusprosentti: koko maksu perusprosentilla, varoitus kertoo erosta', () => {
  const only = { ...card, baseRateOnly: true }
  expect(withholding(1000, 7000, only)).toEqual({ amount: 120, under: 1000, over: 0 })
  const s = taxStatus(only, [slip('2027-11-30', 1500, { tax: { p1: 12, p2: 40, limit: 6000, counted: 6500 } })])!
  expect(s.warnings.at(-1)).toMatch(/vain 12 %.*40 %/)
})
