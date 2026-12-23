// Tehty vs maksettu ylityö 3 vk jaksoittain. Keksitty data.
import { describe, expect, it } from 'vitest'
import type { LineKind, ParsedPayslip } from './import/payslip'
import { overtimeByPeriod } from './overtimeStats'

const profile = { payType: 'tunti' as const, payRhythm: '2xkk' as const, periodAnchor: '2027-01-04', overtimeLimit: 120 }
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const l = (kind: LineKind, qty: number) => ({ code: '', label: kind, kind, qty, total: qty * 20 })
const slip = (payDate: string, lines: ReturnType<typeof l>[]): ParsedPayslip => ({ payDate, lines, gross: 0, net: 0 }) as unknown as ParsedPayslip
// 14 × 10 h jaksolla 4.1.–24.1. = 140 h → 20 h ylityötä
const p1 = Array.from({ length: 14 }, (_, i) => ({ date: addDays('2027-01-04', i + Math.floor(i / 2)), start: '08:00', end: '18:00' }))
// Seuraava jakso 25.1.–14.2.: 10 × 10 h, ei ylityötä
const p2 = Array.from({ length: 10 }, (_, i) => ({ date: addDays('2027-01-25', i * 2), start: '08:00', end: '18:00' }))

describe('ylityö jaksoittain', () => {
  it('tehty vuoroista, maksettu jakson maksun laskelmalta; tuleva jakso ilman laskelmaa', () => {
    const r = overtimeByPeriod([slip('2027-02-15', [l('ylityo50', 18), l('ylityo100', 1)])], [...p1, ...p2], profile)
    const a = r.find((x) => x.start === '2027-01-04')!
    expect(a).toMatchObject({ end: '2027-01-24', worked: 20, paid: 19, payDate: '2027-02-15' })
    const b = r.find((x) => x.start === '2027-01-25')!
    expect(b.worked).toBe(0)
    expect(b.paid).toBeUndefined()
    expect(b.partial).toBe(true)
  })
  it('vuorojen jälkeen jatkuva jakso on kesken', () => {
    const r = overtimeByPeriod([], p1.slice(0, 13), profile)
    expect(r.find((x) => x.start === '2027-01-04')!.partial).toBe(true)
  })
  it('jakso ilman kattavia vuoroja: tehtyä ei arvata', () => {
    const r = overtimeByPeriod([slip('2027-02-15', [l('ylityo50', 2)])], p1.slice(0, 3), profile)
    expect(r.find((x) => x.start === '2027-01-04')).toMatchObject({ paid: 2 })
    expect(r.find((x) => x.start === '2027-01-04')!.worked).toBeUndefined()
  })
})
