// TES § 16 (§ 51): pitkä viikonloppu pe 18.00 – ma 06.00 vähintään neljän viikon välein. Keksitty data.
import { describe, expect, it } from 'vitest'
import { missedLongWeekends, weekends } from './longWeekend'
import { expectedPay } from './expected'
import { compare } from './compare'
import { profile } from './testProfile'
import type { ParsedPayslip } from './import/payslip'

type S = { date: string; start: string; end: string; absence?: string }
const sh = (date: string, start: string, end: string, absence?: string): S => ({ date, start, end, ...(absence ? { absence } : {}) })
// Perjantait 2027: 1.1., 8.1., 15.1., 22.1., 29.1., 5.2., 12.2., 19.2., 26.2.
const satShift = (fri: string) => sh(new Date(Date.parse(fri) + 86400000).toISOString().slice(0, 10), '08:00', '16:00')

describe('viikonlopun ikkuna pe 18.00 – ma 06.00', () => {
  it('vuoroton viikonloppu on vapaa', () => {
    expect(weekends([], '2027-01-01', '2027-01-04')).toEqual([{ friday: '2027-01-01', worked: 0, free: true }])
  })
  it('perjantain vuoro, joka päättyy klo 18, ei riko pitkää viikonloppua; ma klo 06 alkava ei myöskään', () => {
    const w = weekends([sh('2027-01-01', '08:00', '18:00'), sh('2027-01-04', '06:00', '14:00')], '2027-01-01', '2027-01-04')
    expect(w[0].free).toBe(true)
  })
  it('pe 16–24 → 6 h ikkunassa; ma 04:55 alkava → 1:05 h', () => {
    expect(weekends([sh('2027-01-01', '16:00', '00:00')], '2027-01-01', '2027-01-04')[0].worked).toBe(6)
    expect(weekends([sh('2027-01-04', '04:55', '14:30')], '2027-01-01', '2027-01-04')[0].worked).toBeCloseTo(65 / 60, 6)
  })
  it('sunnuntain yön yli -vuoro lasketaan maanantain klo 06 asti', () => {
    expect(weekends([sh('2027-01-03', '22:00', '08:00')], '2027-01-01', '2027-01-04')[0].worked).toBe(8)
  })
  it('poissaolo (sairaus) ei ole työtä, koulutus (K) on', () => {
    expect(weekends([sh('2027-01-02', '08:00', '16:00', 'S')], '2027-01-01', '2027-01-04')[0].free).toBe(true)
    expect(weekends([sh('2027-01-02', '08:00', '16:00', 'K')], '2027-01-01', '2027-01-04')[0].worked).toBe(8)
  })
  it('väli alkaa ensimmäisestä perjantaista; viikonloppu, jonka maanantai on välin jälkeen, jätetään pois', () => {
    expect(weekends([], '2026-12-30', '2027-01-10').map((w) => w.friday)).toEqual(['2027-01-01'])
  })
})

describe('toteutumatta jäänyt pitkä viikonloppu (4 viikon sääntö)', () => {
  it('vapaa enintään neljän viikon välein → ei saatavaa', () => {
    // vapaa 1.1., työtä 8.–22.1., vapaa 29.1.
    const shifts = ['2027-01-08', '2027-01-15', '2027-01-22'].map(satShift)
    expect(missedLongWeekends(shifts, '2027-01-01', '2027-02-01')).toEqual([])
  })
  it('neljä työviikonloppua vapaan jälkeen → neljäs (jakson viimeinen) on toteutumatta jäänyt', () => {
    const shifts = ['2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29'].map(satShift)
    expect(missedLongWeekends(shifts, '2027-01-01', '2027-02-01')).toEqual([{ friday: '2027-01-29', previousFree: '2027-01-01', hours: 8 }])
  })
  it('laskenta jatkuu toteutumatta jääneestä: seuraava puuttuu taas neljän viikon päästä', () => {
    const fridays = ['2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29', '2027-02-05', '2027-02-12', '2027-02-19', '2027-02-26']
    const missed = missedLongWeekends(fridays.map(satShift), '2027-01-01', '2027-03-01')
    expect(missed.map((m) => [m.friday, m.previousFree])).toEqual([['2027-01-29', '2027-01-01'], ['2027-02-26', '2027-01-29']])
  })
  it('ilman yhtään vapaata viikonloppua aiempaa historiaa ei tunneta → ei arvata', () => {
    const shifts = ['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29'].map(satShift)
    expect(missedLongWeekends(shifts, '2027-01-01', '2027-02-01')).toEqual([])
  })
  it('jakson neljäs viikonloppu tuotujen vuorojen ulkopuolella → ei vielä tiedossa', () => {
    const shifts = ['2027-01-08', '2027-01-15', '2027-01-22'].map(satShift)
    expect(missedLongWeekends(shifts, '2027-01-01', '2027-01-26')).toEqual([])
  })
})

describe('pitkä viikonloppu tarkistuksessa', () => {
  // to 31.12. työtä (aineisto alkaa), vapaa 1.1.; 8.–29.1. työtä; 29.1. viikonloppuna pe 16–24 ja la 8–16 → 14 h × 50 %; ma 1.2. klo 8 (aineisto kattaa maanantaiaamun)
  const shifts = [sh('2026-12-31', '08:00', '16:00'), ...['2027-01-08', '2027-01-15', '2027-01-22'].map(satShift), sh('2027-01-29', '16:00', '00:00'), satShift('2027-01-29'), sh('2027-02-01', '08:00', '16:00')]
  const period = { start: '2027-01-16', end: '2027-01-31' }
  it('korvaus lasketaan maksulle, jonka jaksolle perjantai osuu', () => {
    const e = expectedPay({ period, shifts, profile: profile() })
    expect(e.longWeekends).toHaveLength(1)
    const m = e.longWeekends[0]
    expect(m).toMatchObject({ friday: '2027-01-29', hours: 14 })
    expect(m.amount).toBe(Math.round(14 * m.rate * 0.5 * 100) / 100)
    expect(expectedPay({ period: { start: '2027-01-01', end: '2027-01-15' }, shifts, profile: profile() }).longWeekends).toEqual([])
  })
  it('vapaa viikonloppu ennen ensimmäistä tuotua vuoroa ei ole tiedossa → ei arvata', () => {
    expect(expectedPay({ period, shifts: shifts.slice(1), profile: profile() }).longWeekends).toEqual([])
  })
  it('viikonlopun maanantai tuotujen vuorojen jälkeen → ei vielä tiedossa', () => {
    expect(expectedPay({ period, shifts: shifts.slice(0, -1), profile: profile() }).longWeekends).toEqual([])
  })
  it('asetuksista pois → ei tarkistusta', () => {
    expect(expectedPay({ period, shifts, profile: profile({ longWeekend: false }) }).longWeekends).toEqual([])
  })
  it('mahdollinen saatava; kunnossa, jos laskelmalla on pitkän viikonlopun korvaus; puuttuva korvaus lisätään odotettuun (ero negatiivinen)', () => {
    const e = expectedPay({ period, shifts, profile: profile() })
    const amount = e.longWeekends[0].amount
    const slip = (extra: { label: string; total: number }[]): ParsedPayslip =>
      ({ payDate: '2027-02-15', lines: [...e.lines.map((l) => ({ code: '', label: l.label, kind: l.kind, qty: l.qty, rate: l.rate, total: l.total })), ...extra.map((x) => ({ code: '99999', kind: 'muu', qty: 1, rate: x.total, ...x }))] }) as unknown as ParsedPayslip
    const without = compare(e, slip([])).checks.find((c) => c.id === 'saatava-pitkavkl-2027-01-29')!
    expect(without).toMatchObject({ status: 'err', group: 'saatavat', expected: amount, paid: 0 })
    const withPay = compare(e, slip([{ label: 'Pitkä viikonloppu korvaus', total: amount }])).checks.find((c) => c.id === 'saatava-pitkavkl-2027-01-29')!
    expect(withPay.status).toBe('ok')
    const c = compare(e, { ...slip([]), gross: e.gross } as ParsedPayslip)
    expect(c.claims).toBeCloseTo(amount, 2)
    expect(c.expectedGross).toBeCloseTo(e.gross + amount, 2)
    expect(c.diff).toBeCloseTo(-amount, 2)
    expect(compare(e, slip([{ label: 'Pitkä viikonloppu korvaus', total: amount }])).claims).toBe(0)
  })
})
