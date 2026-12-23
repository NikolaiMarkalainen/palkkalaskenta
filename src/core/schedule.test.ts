// Palkkaerien jaksot maksupäivän mukaan.
import { describe, expect, it } from 'vitest'
import { payDatesBetween, payScheduleFor, tesDueDate, threeWeekPeriodOf, threeWeekPeriodsEnding } from './schedule'
import { profile } from './testProfile'

const ANCHOR = '2025-12-01' // maanantai
const hourly2x = { payType: 'tunti' as const, payRhythm: '2xkk' as const, periodAnchor: ANCHOR }
const monthly1x = { payType: 'kk' as const, payRhythm: '1xkk' as const, periodAnchor: ANCHOR }

describe('kolmiviikkoisjaksot', () => {
  it('jakso päivälle', () => {
    expect(threeWeekPeriodOf('2025-12-01', ANCHOR)).toEqual({ start: '2025-12-01', end: '2025-12-21' })
    expect(threeWeekPeriodOf('2025-12-21', ANCHOR)).toEqual({ start: '2025-12-01', end: '2025-12-21' })
    expect(threeWeekPeriodOf('2025-12-22', ANCHOR)).toEqual({ start: '2025-12-22', end: '2026-01-11' })
    expect(threeWeekPeriodOf('2025-11-30', ANCHOR)).toEqual({ start: '2025-11-10', end: '2025-11-30' })
  })
  it('jaksot alkavat aina maanantaina ja ovat 21 pv koko vuoden', () => {
    const ps = threeWeekPeriodsEnding('2026-01-01', '2026-12-31', ANCHOR)
    expect(ps.length).toBe(17)
    for (const p of ps) {
      const [y, m, d] = p.start.split('-').map(Number)
      expect(new Date(y, m - 1, d).getDay()).toBe(1)
    }
    for (let i = 1; i < ps.length; i++) expect(ps[i].start > ps[i - 1].end).toBe(true)
  })
  it('jaksot, jotka päättyvät välillä', () => {
    expect(threeWeekPeriodsEnding('2025-12-16', '2026-01-15', ANCHOR)).toEqual([
      { start: '2025-12-01', end: '2025-12-21' },
      { start: '2025-12-22', end: '2026-01-11' },
    ])
    expect(threeWeekPeriodsEnding('2026-01-16', '2026-02-15', ANCHOR)).toEqual([{ start: '2026-01-12', end: '2026-02-01' }])
  })
})

describe('tuntipalkkainen 2×/kk', () => {
  it('15. päivän maksu: ed. kuun 16.–loppu; 3 vk jakso, joka päättyy puolikuulla', () => {
    const s = payScheduleFor('2026-12-15', hourly2x)
    expect(s.base).toEqual({ start: '2026-11-16', end: '2026-11-30' })
    expect(s.supplements).toEqual(s.base)
    expect(s.overtime).toEqual({ rule: '3vk', limit: 120, periods: [{ start: '2026-11-02', end: '2026-11-22' }] })
    expect(s.needed).toEqual({ start: '2026-11-02', end: '2026-11-30' })
    expect(s.payRhythm).toBe('2xkk')
  })

  it('ylityöjaksot jakautuvat puolikuukausille: kukin jakso täsmälleen yhteen maksuun', () => {
    expect(payScheduleFor('2026-11-30', hourly2x).overtime).toMatchObject({ periods: [{ start: '2026-10-12', end: '2026-11-01' }] })
    expect(payScheduleFor('2026-12-31', hourly2x).overtime).toMatchObject({ periods: [{ start: '2026-11-23', end: '2026-12-13' }] })
    expect(payScheduleFor('2027-01-15', hourly2x).overtime).toMatchObject({ periods: [] })
    const seen: string[] = []
    for (let m = 1; m <= 12; m++) {
      for (const d of ['15', '28']) {
        const o = payScheduleFor(`2026-${String(m).padStart(2, '0')}-${d}`, hourly2x).overtime
        if (o.rule === '3vk') seen.push(...o.periods.map((p) => p.start))
      }
    }
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('sopimustunnit ja oma ylityöraja (tasoittumisjakso) välittyvät', () => {
    const s = payScheduleFor('2026-12-15', { ...hourly2x, contractHours: 80, overtimeLimit: 128 })
    expect(s.overtime).toMatchObject({ rule: '3vk', limit: 128, contractHours: 80 })
    expect(payScheduleFor('2026-12-15', { ...hourly2x, contractHours: 0 }).overtime).toMatchObject({ contractHours: 0 })
  })
  it('kuun lopun maksu: saman kuun 1.–15.', () => {
    const s = payScheduleFor('2026-12-31', hourly2x)
    expect(s.base).toEqual({ start: '2026-12-01', end: '2026-12-15' })
  })
  it('viikonlopun vuoksi aikaistettu maksu (pe 13.) tunnistetaan', () => {
    expect(payScheduleFor('2027-02-12', hourly2x).base).toEqual({ start: '2027-01-16', end: '2027-01-31' })
    expect(payScheduleFor('2027-01-29', hourly2x).base).toEqual({ start: '2027-01-01', end: '2027-01-15' })
  })
  it('vuodenvaihde', () => expect(payScheduleFor('2027-01-15', hourly2x).base).toEqual({ start: '2026-12-16', end: '2026-12-31' }))
})

describe('kuukausipalkkainen 1×/kk', () => {
  it('kuukausipalkka kuluvalta kuulta, lisät 16.–15., ylityöjaksot jotka päättyvät 16.–15.', () => {
    const s = payScheduleFor('2026-03-31', monthly1x)
    expect(s.base).toEqual({ start: '2026-03-01', end: '2026-03-31' })
    expect(s.supplements).toEqual({ start: '2026-02-16', end: '2026-03-15' })
    expect(s.overtime).toEqual({ rule: '3vk', limit: 120, periods: [{ start: '2026-02-02', end: '2026-02-22' }, { start: '2026-02-23', end: '2026-03-15' }] })
    expect(s.needed).toEqual({ start: '2026-02-02', end: '2026-03-15' })
  })
  it('kuukausi ilman päättyvää jaksoa tai yhdellä', () => {
    const s = payScheduleFor('2026-04-30', monthly1x)
    if (s.overtime.rule !== '3vk') throw new Error()
    expect(s.overtime.periods).toEqual([{ start: '2026-03-16', end: '2026-04-05' }])
  })
  it('jokainen jakso maksetaan täsmälleen kerran', () => {
    const seen = new Map<string, number>()
    for (let m = 1; m <= 12; m++) {
      const pd = `2026-${String(m).padStart(2, '0')}-28`
      const s = payScheduleFor(pd, monthly1x)
      if (s.overtime.rule === '3vk') for (const p of s.overtime.periods) seen.set(p.start, (seen.get(p.start) ?? 0) + 1)
    }
    expect([...seen.values()].every((n) => n === 1)).toBe(true)
    expect(seen.size).toBe(18) // 1.–21.12.2025 … 23.11.–13.12.2026
  })
})

describe('TES § 36: ylityön viimeinen maksupäivä', () => {
  it('maksupäivät', () => {
    expect(payDatesBetween('2026-12-01', '2027-01-31', '2xkk')).toEqual(['2026-12-15', '2026-12-31', '2027-01-15', '2027-01-29'])
    expect(payDatesBetween('2026-05-01', '2026-07-31', '1xkk')).toEqual(['2026-05-29', '2026-06-30', '2026-07-31'])
  })
  it('jakso + 10 pv laskenta-aika → seuraava maksupäivä', () => {
    expect(tesDueDate('2026-05-17', '1xkk')).toBe('2026-05-29') // valmis 27.5.
    expect(tesDueDate('2026-07-19', '1xkk')).toBe('2026-07-31')
    expect(tesDueDate('2026-09-20', '1xkk')).toBe('2026-09-30') // valmis 30.9. = maksupäivä
    expect(tesDueDate('2026-11-29', '2xkk')).toBe('2026-12-15')
  })
})

describe('seuraavat maksupäivät', async () => {
  const { upcomingPayDates } = await import('./schedule')
  it('21.12.: seuraava maksu 31.12. (työaika 1.–15.12.), ei kuluvan jakson 15.1.', () => {
    expect(upcomingPayDates('2026-12-21', '2xkk')).toEqual(['2026-12-31', '2027-01-15', '2027-01-29'])
  })
  it('maksupäivä itse mukana; maksetut ohitetaan', () => {
    expect(upcomingPayDates('2026-12-15', '2xkk')[0]).toBe('2026-12-15')
    expect(upcomingPayDates('2026-12-15', '2xkk', ['2026-12-15'])[0]).toBe('2026-12-31')
  })
  it('1×/kk', () => expect(upcomingPayDates('2027-03-05', '1xkk', [], 2)).toEqual(['2027-03-31', '2027-04-30']))
})

describe('TES § 36: tähän maksuun kuuluva, myöhemmin maksettava jakso (tesDue)', () => {
  const p = profile()
  it('jakso päättyy su 1.11. (toisella puolikuulla) → TES:n mukaan maksu 13.11., käytännössä 30.11.', () => {
    expect(payScheduleFor('2026-11-13', p).tesDue).toEqual([{ start: '2026-10-12', end: '2026-11-01' }])
    expect(payScheduleFor('2026-11-30', p).tesDue).toEqual([])
    expect(payScheduleFor('2026-11-30', p).overtime).toMatchObject({ periods: [{ start: '2026-10-12', end: '2026-11-01' }] })
  })
  it('jakso, joka maksetaan ajallaan, ei ole tesDue', () => {
    expect(payScheduleFor('2026-10-30', p).tesDue).toEqual([])
  })
  it('tarvittavat vuorot kattavat myös tesDue-jakson', () => {
    expect(payScheduleFor('2026-11-13', p).needed.start).toBe('2026-10-12')
  })
})
