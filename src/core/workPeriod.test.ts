import { describe, expect, it } from 'vitest'
import { addDays } from './expected'
import { profile } from './testProfile'
import { movePeriod, overtimePayDate, summarizeWorkPeriod, workPeriodOf } from './workPeriod'

const me = profile()

describe('työjakso', () => {
  it('jakso päivän mukaan ja siirto', () => {
    const p = workPeriodOf('2027-03-10', me)
    expect(p).toEqual({ start: '2027-03-08', end: '2027-03-28' })
    expect(movePeriod(p, 1)).toEqual({ start: '2027-03-29', end: '2027-04-18' })
    expect(movePeriod(p, -1)).toEqual({ start: '2027-02-15', end: '2027-03-07' })
  })

  it('ylityön maksupäivä: 2×/kk puolikuu, jolla jakso päättyy; TES § 36 -takaraja', () => {
    expect(overtimePayDate({ start: '2027-03-08', end: '2027-03-28' }, me)).toBe('2027-04-15')
    expect(overtimePayDate({ start: '2026-11-02', end: '2026-11-22' }, me)).toBe('2026-12-15')
    expect(overtimePayDate({ start: '2026-10-12', end: '2026-11-01' }, me)).toBe('2026-11-30')
    const s = summarizeWorkPeriod({ start: '2026-10-12', end: '2026-11-01' }, [], me)
    expect([s.payDate, s.tesDue, s.late]).toEqual(['2026-11-30', '2026-11-13', true])
  })

  it('1×/kk: maksupäivä, jonka 16.–15. väliin jakso päättyy', () => {
    const kk = profile({ payType: 'kk', payRhythm: '1xkk' })
    expect(overtimePayDate({ start: '2027-03-08', end: '2027-03-28' }, kk)).toBe('2027-04-30')
  })

  // 8.–28.3.2027: 15 vuoroa × 8,5 h = 127,5 h, joista sairaus 8,5 h; arkisin
  const days = Array.from({ length: 21 }, (_, i) => addDays('2027-03-08', i)).filter((_, i) => i % 7 < 5)
  const shifts = days.map((d) => ({ date: d, start: '14:00', end: '22:30', ...(d === '2027-03-09' ? { absence: 'S' } : {}), ...(d === '2027-03-10' ? { callIn: 2 } : {}) }))
  const s = summarizeWorkPeriod({ start: '2027-03-08', end: '2027-03-28' }, shifts, profile({ contractHours: 80 }), '2027-04-01')

  it('vuorot ja viikot', () => {
    expect(s.shifts).toHaveLength(15)
    expect(s.weeks.map((w) => [w.week, w.start, w.hours, w.shifts])).toEqual([
      [1, '2027-03-08', 42.5, 5],
      [2, '2027-03-15', 42.5, 5],
      [3, '2027-03-22', 42.5, 5],
    ])
    expect(s.shifts.at(-1)?.cumulative).toBe(127.5)
  })

  it('ylityö, lisätyö, poissaolo, hälytys', () => {
    expect([s.hours, s.worked, s.absence, s.callIn, s.toLimit]).toEqual([127.5, 119, 8.5, 2, 0])
    expect(s.overtime).toMatchObject({ overtime: 7.5, ot50: 7.5, ot100: 0, lisatyo: 40 })
    // raja ylittyy 15. vuoron aikana (119 → 127,5): kaikki 7,5 h tältä vuorolta; 14. vuoro 119 h ei ylitä
    expect(s.shifts.map((x) => x.overLimit).filter(Boolean)).toEqual([7.5])
    expect(s.ongoing).toBe(false)
  })

  it('lisät eivät kerry poissaolosta', () => {
    // 14 työvuoroa; 26.3.2027 on pitkäperjantai → su-tunnit
    expect(s.totals.ilta).toBe(13 * 4)
    expect(s.totals.yo).toBe(13 * 0.5)
    expect([s.totals.su, s.totals.suIlta, s.totals.suYo]).toEqual([8.5, 4, 0.5])
  })

  it('rajaan jäljellä, kun jakso kesken', () => {
    const k = summarizeWorkPeriod({ start: '2027-03-08', end: '2027-03-28' }, shifts.slice(0, 5), me, '2027-03-15')
    expect([k.hours, k.toLimit, k.ongoing, k.overtime.overtime]).toEqual([42.5, 77.5, true, 0])
    expect(k.contractHours).toBeUndefined()
  })
})
