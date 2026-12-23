// TES § 34: KTA neljänneksittäin. Keksitty data.
import { describe, expect, it } from 'vitest'
import type { LineKind, ParsedPayslip } from './import/payslip'
import { ktaByQuarter, quarterOf } from './kta'

const l = (kind: LineKind, qty: number | undefined, total: number) => ({ code: '', label: kind, kind, qty, total })
const slip = (payDate: string, lines: ReturnType<typeof l>[], kta?: number): ParsedPayslip =>
  ({ payDate, gross: 0, net: 0, lines, ...(kta ? { kta } : {}) }) as unknown as ParsedPayslip
const base = (h: number) => [l('tuntipalkka', h, h * 15), l('ilta', 10, 12), l('su', 8, 120)]
const rate = () => 15

describe('vuosineljännes', () => {
  it('neljänneksen rajat', () => {
    expect(quarterOf('2027-02-15')).toEqual({ quarter: '2027-Q1', start: '2027-01-01', end: '2027-03-31' })
    expect(quarterOf('2026-12-31')).toEqual({ quarter: '2026-Q4', start: '2026-10-01', end: '2026-12-31' })
  })
})

describe('KTA (§ 34)', () => {
  // Q1 2027: kuusi maksua (2×/kk)
  const q1 = ['2027-01-15', '2027-01-29', '2027-02-15', '2027-02-26', '2027-03-15', '2027-03-31'].map((d) => slip(d, base(60)))
  it('palkka (tuntipalkka + lisät + su-korotus) / tunnit; seuraava neljännes', () => {
    const [q] = ktaByQuarter(q1, '2xkk', rate)
    expect(q).toMatchObject({ quarter: '2027-Q1', complete: true, hours: 360, pay: 6 * (900 + 12 + 120) })
    expect(q.raw).toBe(17.2)
    expect(q.kta).toBe(17.2)
    expect(q.appliesTo.quarter).toBe('2027-Q2')
  })
  it('ylityön perusosa mukaan, korotukset pois; sairausaika ja hälytysraha pois', () => {
    const s = slip('2027-01-15', [...base(60), l('ylityoPerus', 2, 30), l('ylityo50', 2, 15), l('ylityoIlta', 1, 0.6), l('sairaus', undefined, 160), l('halytys', 2, 30)])
    const [q] = ktaByQuarter([s], '2xkk', rate)
    expect(q.hours).toBe(62)
    expect(q.pay).toBe(900 + 12 + 120 + 30)
    expect(q.excluded).toEqual({ overtimeIncrements: 15.6, extras: 30, sick: 160 })
    expect(q.rawWithExtras).toBe(Math.round(((1062 + 30) / 62) * 100) / 100)
  })
  it('alle taulukkopalkan → taulukkopalkka', () => {
    const [q] = ktaByQuarter([slip('2027-01-15', [l('tuntipalkka', 10, 140)])], '2xkk', rate)
    expect(q.raw).toBe(14)
    expect(q.kta).toBe(15)
  })
  it('puuttuvat maksut näytetään; seuraavan neljänneksen laskelmien KTA vertailuun', () => {
    const all = [...q1.slice(0, 5), slip('2027-04-15', base(60), 17.2), slip('2027-04-30', base(60), 17.2)]
    const q = ktaByQuarter(all, '2xkk', rate).find((x) => x.quarter === '2027-Q1')!
    expect(q.complete).toBe(false)
    expect(q.missing).toEqual(['2027-03-31'])
    expect(q.slipKta).toEqual([17.2])
  })
})

describe('KTA-ennuste', () => {
  it('puuttuva maksu täydennetään ennusteella; ilman vuoroja jää ennustamatta', () => {
    const five = ['2027-01-15', '2027-01-29', '2027-02-15', '2027-02-26', '2027-03-15'].map((d) => slip(d, base(60)))
    const forecast = (d: string) => (d === '2027-03-31' ? { payDate: d, lines: [l('tuntipalkka', 40, 600), l('yo', 40, 100)] } : undefined)
    const [q] = ktaByQuarter(five, '2xkk', rate, forecast)
    expect(q.complete).toBe(false)
    expect(q.estimate).toMatchObject({ predicted: ['2027-03-31'], unpredicted: [], hours: 340, pay: 5 * 1032 + 700 })
    expect(q.estimate!.kta).toBe(Math.round(((5 * 1032 + 700) / 340) * 100) / 100)
    const [q2] = ktaByQuarter(five, '2xkk', rate, () => undefined)
    expect(q2.estimate).toBeUndefined()
  })
})
