// Odotetun palkan laskenta: TES-säännöt yksi kerrallaan, keksityillä vuoroilla.
import { describe, expect, it } from 'vitest'
import type { Profile } from '../lib/types'
import { profile } from './testProfile'
import { addDays, baseHourly, expectedPay, extensionChecks, extraApplies, hoursWithin, karenssiDays, mondayOf, periodOvertime, section10, weeklyOvertime, type ExpectedLine } from './expected'


const MARCH_A = { start: '2027-03-01', end: '2027-03-15' }
const sh = (date: string, start: string, end: string) => ({ date, start, end })
const byKind = (lines: ExpectedLine[]) => Object.fromEntries(lines.map((l) => [l.kind, [l.qty, l.rate, l.factor, l.total]]))

describe('apufunktiot', () => {
  it('addDays yli kuun ja vuoden', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })
  it('mondayOf', () => {
    expect(mondayOf('2027-03-07')).toBe('2027-03-01') // su
    expect(mondayOf('2027-03-01')).toBe('2027-03-01') // ma
    expect(mondayOf('2027-01-01')).toBe('2026-12-28') // pe, vuoden vaihde
  })
  it('baseHourly: tunti, kk/162, henkilökohtainen osa, korotuspäivä', () => {
    expect(baseHourly(profile(), '2026-09-01')).toBe(14.84)
    expect(baseHourly(profile(), '2026-08-31')).toBe(14.48)
    expect(baseHourly(profile({ payType: 'kk' }), '2026-09-01')).toBe(14.84) // 2404/162
    expect(baseHourly(profile({ personalPart: 0.5 }), '2026-09-01')).toBe(15.34)
    expect(baseHourly(profile({ region: 'muu_suomi', level: 'II', step: 'perus' }), '2027-01-10')).toBe(12.33)
  })
  it('extraApplies', () => {
    expect(extraApplies('joka', '2027-03-31')).toBe(true)
    expect(extraApplies('kk1', '2027-03-15')).toBe(true)
    expect(extraApplies('kk1', '2027-03-31')).toBe(false)
    expect(extraApplies('kk2', '2027-03-31')).toBe(true)
    expect(extraApplies('kk2', '2027-03-12')).toBe(false)
    expect(extraApplies('kk2', undefined)).toBe(true)
  })
})

describe('perustuntipalkka ja työaikalisät', () => {
  it('arkipäivä 08–16: vain tuntipalkka', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '08:00', '16:00')], profile: profile() })
    expect(byKind(e.lines)).toEqual({ tuntipalkka: [8, 14.84, 1, 118.72] })
    expect(e.hours).toBe(8)
    expect(e.gross).toBe(118.72)
  })

  it('iltavuoro 14–22: iltalisä 4 h × 1,14', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '14:00', '22:00')], profile: profile() })
    expect(byKind(e.lines).ilta).toEqual([4, 1.14, 1, 4.56])
  })

  it('pe–la yövuoro 22–06: yölisä 8 h, lauantailisä 6 h', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-05', '22:00', '06:00')], profile: profile() })
    const k = byKind(e.lines)
    expect(k.yo).toEqual([8, 2.51, 1, 20.08])
    expect(k.la).toEqual([6, 2.23, 1, 13.38])
    expect(k.ilta).toBeUndefined()
  })

  it('sunnuntai 14–24: +100 % ja kaksinkertaiset ilta-/yölisät', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-07', '14:00', '00:00')], profile: profile() })
    const k = byKind(e.lines)
    expect(k.su).toEqual([10, 14.84, 1, 148.4])
    expect(k.suIlta).toEqual([4, 1.14, 2, 9.12])
    expect(k.suYo).toEqual([2, 2.51, 2, 10.04])
    expect(k.ilta).toBeUndefined()
    expect(k.yo).toBeUndefined()
  })

  it('la–su vuoro jakautuu keskiyöllä: la-lisä lauantailta, su-korotus sunnuntailta', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-06', '18:00', '02:00')], profile: profile() })
    const k = byKind(e.lines)
    expect(k.la[0]).toBe(6)
    expect(k.ilta[0]).toBe(4)
    expect(k.yo[0]).toBe(2)
    expect(k.su[0]).toBe(2)
    expect(k.suYo[0]).toBe(2)
  })

  it('erityislauantai (uudenvuodenaatto) 14–22: +50 % ja ilta ×1,5 (oletus)', () => {
    const e = expectedPay({ period: { start: '2026-12-16', end: '2026-12-31' }, shifts: [sh('2026-12-31', '14:00', '22:00')], profile: profile() })
    const k = byKind(e.lines)
    expect(k.erla).toEqual([8, 14.84, 0.5, 59.36])
    expect(k.erlaIlta).toEqual([4, 1.14, 1.5, 6.84])
    expect(e.lines.find((l) => l.kind === 'erlaIlta')?.certainty).toBe('oletus')
  })

  it('jouluaatto on TES:ssä sunnuntaipäivä (+100 %), ei erityislauantai', () => {
    const e = expectedPay({ period: { start: '2026-12-16', end: '2026-12-31' }, shifts: [sh('2026-12-24', '14:00', '22:00')], profile: profile() })
    expect(byKind(e.lines).su[0]).toBe(8)
    expect(byKind(e.lines).erla).toBeUndefined()
  })

  it('arkipyhä (joulupäivä pe) on sunnuntaipäivä', () => {
    const e = expectedPay({ period: { start: '2026-12-16', end: '2026-12-31' }, shifts: [sh('2026-12-25', '08:00', '16:00')], profile: profile() })
    expect(byKind(e.lines).su).toEqual([8, 14.84, 1, 118.72])
  })

  it('korotuspäivän 1.9.2026 yli: kaksi hintaa', () => {
    const e = expectedPay({
      period: { start: '2026-08-16', end: '2026-09-15' },
      shifts: [sh('2026-08-31', '08:00', '16:00'), sh('2026-09-01', '18:00', '22:00')],
      profile: profile(),
    })
    const tp = e.lines.filter((l) => l.kind === 'tuntipalkka')
    expect(tp.map((l) => [l.rate, l.qty])).toEqual([[14.48, 8], [14.84, 4]])
    expect(e.lines.find((l) => l.kind === 'ilta')?.rate).toBe(1.14)
  })

  it('kuukausipalkkainen 2×/kk: puolikas kuukausipalkka, ei tuntipalkkaa, korotukset kk/162', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-07', '08:00', '16:00')], profile: profile({ payType: 'kk' }) })
    expect(byKind(e.lines)).toEqual({ kuukausipalkka: [1, 1202, 1, 1202], su: [8, 14.84, 1, 118.72] })
  })

  it('koulutuslisä 0,25 €/h kaikilta tunneilta', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '08:00', '16:00'), sh('2027-03-03', '08:00', '12:00')], profile: profile({ trainingBonus: true }) })
    expect(byKind(e.lines).koulutus).toEqual([12, 0.25, 1, 3])
  })

  it('jakson ulkopuoliset vuorot eivät kuulu palkkaan', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-02-28', '08:00', '16:00'), sh('2027-03-16', '08:00', '16:00')], profile: profile() })
    expect(e.lines).toEqual([])
    expect(e.gross).toBe(0)
  })

  it('minuuttitarkkuus: 13:40 h', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '06:00', '19:40')], profile: profile() })
    expect(e.hours).toBeCloseTo(13.6667, 4)
    // Laskelman tapaan vuoron tunnit pyöristetään kahteen desimaaliin: 13,67 h × 14,84 €
    expect(byKind(e.lines).tuntipalkka[3]).toBe(202.86)
  })

  it('TES-taulukon ulkopuolinen päivä → virhe', () =>
    expect(() => expectedPay({ period: { start: '2024-01-01', end: '2024-01-15' }, shifts: [sh('2024-01-02', '08:00', '16:00')], profile: profile() })).toThrow(/TES/))
})

describe('viikkoylityö (ma–su yli 40 h)', () => {
  const week = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'].map((d) => sh(d, '08:00', '17:00')) // 45 h

  it('45 h viikko → 5 h perusosa + 50 %', () => {
    const e = expectedPay({ period: MARCH_A, shifts: week, profile: profile() })
    const k = byKind(e.lines)
    expect(k.tuntipalkka).toEqual([40, 14.84, 1, 593.6])
    expect(k.ylityoPerus).toEqual([5, 14.84, 1, 74.2])
    expect(k.ylityo50).toEqual([5, 14.84, 0.5, 37.1])
    expect(e.hours).toBe(45)
    expect(e.overtimeWeeks).toEqual([{ week: '2027-03-01', hours: 45, overtime: 5 }])
  })

  it('tasan 40 h → ei ylityötä', () => {
    const e = expectedPay({ period: MARCH_A, shifts: week.map((s) => ({ ...s, end: '16:00' })), profile: profile() })
    expect(e.lines.map((l) => l.kind)).toEqual(['tuntipalkka'])
  })

  it('viikko kuuluu jaksoon, jolla sen sunnuntai on', () => {
    // viikko 15.–21.3.: sunnuntai seuraavalla jaksolla
    const w = ['2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18', '2027-03-19'].map((d) => sh(d, '08:00', '17:00'))
    expect(weeklyOvertime(w, MARCH_A)).toEqual([])
    expect(weeklyOvertime(w, { start: '2027-03-16', end: '2027-03-31' })).toEqual([{ week: '2027-03-15', hours: 45, overtime: 5 }])
  })

  it('jaksoa edeltävät päivät lasketaan viikkoon', () => {
    // jakso alkaa ke 1.12.2027? käytetään 16.3. (ti); viikko alkaa ma 15.3.
    const w = [sh('2027-03-15', '08:00', '20:00'), sh('2027-03-16', '08:00', '20:00'), sh('2027-03-17', '08:00', '20:00'), sh('2027-03-18', '08:00', '16:00')] // 44 h
    const e = expectedPay({ period: { start: '2027-03-16', end: '2027-03-31' }, shifts: w, profile: profile() })
    expect(e.hours).toBe(32) // vain jakson vuorot palkkaan
    expect(byKind(e.lines).ylityo50[0]).toBe(4)
  })
})

describe('§ 10: vuoro alkaa tai päättyy klo 24–06', () => {
  it('tunnistaa alun ja lopun', () => {
    expect(
      section10([
        sh('2026-12-16', '04:30', '14:30'),
        sh('2026-12-18', '14:30', '00:20'),
        sh('2026-12-31', '16:00', '00:00'),
        sh('2027-01-02', '06:00', '14:00'),
        sh('2027-01-03', '00:00', '08:00'),
        sh('2027-01-04', '22:00', '06:00'),
      ]).map((x) => [x.date, x.edge, x.hours]),
    ).toEqual([
      ['2026-12-16', 'alku', 1.5],
      ['2026-12-18', 'loppu', 0.3333],
    ])
  })
  it('korvaus ½ KTA, jos KTA tiedossa', () => {
    const shifts = [sh('2026-12-16', '04:30', '14:30'), sh('2026-12-18', '14:30', '00:20')]
    const period = { start: '2026-12-16', end: '2026-12-31' }
    expect(expectedPay({ period, shifts, profile: profile(), kta: 17.65 }).section10Amount).toBe(16.18)
    expect(expectedPay({ period, shifts, profile: profile() }).section10Amount).toBeUndefined()
  })
  it('§ 10 -tarkistuksen voi kytkeä pois asetuksista', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '04:30', '12:30')], profile: profile({ section10: false }), kta: 20 })
    expect(e.section10).toEqual([])
    expect(e.section10Amount).toBeUndefined()
  })
  it('§ 10 ei kuulu bruttoon', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '04:30', '12:30')], profile: profile(), kta: 20 })
    expect(e.section10Amount).toBe(15)
    expect(e.gross).toBe(122.49) // 8 h × 14,84 + 1,5 h × 2,51 = 3,765 → 3,77 (puolikas ylöspäin)
    expect(e.gross).toBe(Math.round(e.lines.reduce((a, l) => a + l.total, 0) * 100) / 100)
  })
})

describe('omat lisäerät', () => {
  const extras: Profile['extras'] = [
    { id: 'a', name: 'Vaatehuoltokorvaus', amount: 25, frequency: 'joka' },
    { id: 'b', name: 'Kiinteä lisä', amount: 50, frequency: 'kk1', code: '40200' },
    { id: 'c', name: 'Puhelinetu', amount: 20, frequency: 'kk2' },
    { id: 'd', name: 'Tyhjä', amount: 0, frequency: 'joka' },
  ]
  it('maksupäivän mukaan; nolla ohitetaan', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [], profile: profile({ extras }), payDate: '2027-03-31' })
    expect(e.lines.map((l) => [l.label, l.total, l.extra?.code])).toEqual([
      ['Vaatehuoltokorvaus', 25, undefined],
      ['Puhelinetu', 20, undefined],
    ])
    expect(e.gross).toBe(45)
    const f = expectedPay({ period: MARCH_A, shifts: [], profile: profile({ extras }), payDate: '2027-03-15' })
    expect(f.lines.map((l) => l.label)).toEqual(['Vaatehuoltokorvaus', 'Kiinteä lisä'])
  })
  it('vanha profiili ilman extras-kenttää toimii', () => {
    const p = profile()
    delete (p as Partial<Profile>).extras
    expect(() => expectedPay({ period: MARCH_A, shifts: [], profile: p })).not.toThrow()
  })
})

describe('jaksoylityö 3 vk (§ 29), poissaolot, hälytys, lisätyö', () => {
  const P1 = { start: '2027-03-01', end: '2027-03-21' }
  // 21 päivää × 6 h = 126 h; 3.3. on sairaus (S) 6 h
  const days = Array.from({ length: 21 }, (_, i) => addDays('2027-03-01', i))
  const shifts = days.map((d) => ({ date: d, start: '08:00', end: '14:00', ...(d === '2027-03-03' ? { absence: 'S' } : {}) }))
  const sch = (contractHours?: number, limit = 120) => ({
    base: { start: '2027-03-16', end: '2027-03-31' },
    supplements: { start: '2027-03-16', end: '2027-03-31' },
    overtime: { rule: '3vk' as const, limit, periods: [P1], ...(contractHours !== undefined ? { contractHours } : {}) },
    payRhythm: '2xkk' as const,
  })

  it('poissaolo rinnastetaan työaikaan ylityössä', () => {
    expect(periodOvertime(shifts, [P1])).toEqual([{ ...P1, hours: 126, overtime: 6, ot50: 6, ot100: 0, absence: 6 }])
  })
  it('18 h +50 %, loput +100 %', () => {
    const long = days.map((d) => ({ date: d, start: '08:00', end: '15:00' })) // 147 h
    expect(periodOvertime(long, [P1])[0]).toMatchObject({ overtime: 27, ot50: 18, ot100: 9 })
  })
  it('tasoittumisjakso: oma raja (128 h / 112 h)', () => {
    expect(periodOvertime(shifts, [P1], 128)[0].overtime).toBe(0)
    expect(periodOvertime(shifts, [P1], 112)[0].overtime).toBe(14)
  })
  it.each([
    [0, 120],
    [80, 40],
    [100, 20],
    [120, 0],
  ])('sopimus %i h → lisätyötä %i h (ylityö erikseen)', (contract, lisa) => {
    const r = periodOvertime(shifts, [P1], 120, contract)[0]
    expect(r.lisatyo).toBe(lisa)
    expect(r.overtime).toBe(6)
  })
  it('tuntipalkkainen: ylityön perusosa siirtyy tuntipalkasta, +50 % erikseen', () => {
    const e = expectedPay({ schedule: sch(), shifts, profile: profile() })
    const k = byKind(e.lines)
    expect(k.ylityoPerus).toEqual([6, 14.84, 1, 89.04])
    expect(k.ylityo50).toEqual([6, 14.84, 0.5, 44.52])
    expect(k.tuntipalkka[0]).toBe(6 * 6 - 6) // 16.–21.3. 36 h − 6 h ylityö
  })
  it('sairaus: ei tuntipalkkaa eikä lisiä; KTA, mutta vähintään taulukkopalkka (§ 34)', () => {
    const s = [{ date: '2027-03-07', start: '14:00', end: '22:00', absence: 'S' }] // sunnuntai-ilta
    const noK = profile({ karenssi: false })
    const withKta = expectedPay({ period: MARCH_A, shifts: s, profile: noK, kta: 17.65 })
    expect(byKind(withKta.lines)).toEqual({ sairaus: [8, 17.65, 1, 141.2] })
    expect(withKta.absenceHours).toBe(8)
    expect(withKta.hours).toBe(0)
    const lowKta = expectedPay({ period: MARCH_A, shifts: s, profile: noK, kta: 12 })
    expect(byKind(lowKta.lines).sairaus[1]).toBe(14.84)
    const noKta = expectedPay({ period: MARCH_A, shifts: s, profile: noK })
    expect(noKta.lines[0].certainty).toBe('oletus')
    expect(section10([{ date: '2027-03-08', start: '04:00', end: '08:00' }]).length).toBe(1)
    expect(expectedPay({ period: MARCH_A, shifts: [{ date: '2027-03-08', start: '04:00', end: '08:00', absence: 'S' }], profile: profile() }).section10).toEqual([])
  })
  it('hälytystyö: korvaustunnit perustuntipalkalla (§ 31)', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [{ date: '2027-03-02', start: '08:00', end: '16:00', callIn: 2 }], profile: profile() })
    expect(byKind(e.lines).halytys).toEqual([2, 14.84, 1, 29.68])
  })
  it('hoursRounded: vuorokohtainen 2 desimaalin pyöristys', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '16:00', '00:20'), sh('2027-03-03', '16:00', '00:20'), sh('2027-03-04', '16:00', '00:20')], profile: profile() })
    expect(e.hours).toBe(25)
    expect(e.hoursRounded).toBe(24.99)
  })
})

describe('karenssipäivä (§ 41) ja kalenteripäivät', () => {
  // Sairaus alkaa illalla 2.3. ja jatkuu yli keskiyön 3.3.:lle; 5.3. ja 8.3. uudet sairaudet
  const sick = [
    { date: '2027-03-02', start: '16:00', end: '00:15', absence: 'S' },
    { date: '2027-03-05', start: '08:00', end: '16:00', absence: 'S' },
    { date: '2027-03-08', start: '08:00', end: '16:00', absence: 'S' },
  ]
  it('sairauden ensimmäinen kalenteripäivä on palkaton; keskiyön jälkeinen osa maksetaan', () => {
    expect(karenssiDays(sick, {})).toEqual(['2027-03-02', '2027-03-05', '2027-03-08'])
    const e = expectedPay({ period: MARCH_A, shifts: sick, profile: profile({ employmentStart: '2026-05-04' }), kta: 17.65 })
    expect(e.karenssi).toEqual([{ date: '2027-03-02', hours: 8 }, { date: '2027-03-05', hours: 8 }, { date: '2027-03-08', hours: 8 }])
    expect(byKind(e.lines).sairaus).toEqual([0.25, 17.65, 1, 4.41])
  })
  it('maksettavaksi asetettu karenssipäivä näkyy poikkeuksena (voi perua)', () => {
    const e = expectedPay({ period: MARCH_A, shifts: sick, profile: profile({ employmentStart: '2026-05-04', karenssiExempt: ['2027-03-05'] }), kta: 17.65 })
    expect(e.karenssi.map((k) => k.date)).toEqual(['2027-03-02', '2027-03-08'])
    expect(e.karenssiWaived).toEqual([{ date: '2027-03-05', hours: 8 }])
  })
  it('yli 2 vuoden työsuhde, poikkeus tai karenssi pois → maksetaan', () => {
    expect(karenssiDays(sick, { employmentStart: '2025-01-01' })).toEqual([])
    expect(karenssiDays(sick, { employmentStart: '2025-03-05' })).toEqual(['2027-03-02']) // 5.3.2027 työsuhde on kestänyt 2 v
    expect(karenssiDays(sick, { karenssiExempt: ['2027-03-05'] })).toEqual(['2027-03-02', '2027-03-08'])
    expect(karenssiDays(sick, { karenssi: false })).toEqual([])
  })
  it('jakson tunnit kalenteripäivittäin: su–ma yön yli -vuoron ma-osa kuuluu uuteen jaksoon', () => {
    const shifts = [{ date: '2027-03-07', start: '16:00', end: '00:20' }]
    expect(hoursWithin(shifts[0], '2027-03-08', '2027-03-28')).toBeCloseTo(1 / 3, 6)
    const [a, b] = periodOvertime(shifts, [{ start: '2027-02-15', end: '2027-03-07' }, { start: '2027-03-08', end: '2027-03-28' }])
    expect([a.hours, b.hours]).toEqual([8, 0.3333])
  })
  it('pidennys ja ylityön ilta-/yölisä tulosteelta', () => {
    const e = expectedPay({
      period: MARCH_A, profile: profile(),
      shifts: [{ date: '2027-03-02', start: '14:00', end: '00:20', extension: 1, otSupplements: [{ kind: 'ilta', pct: 50, hours: 4 }, { kind: 'yo', pct: 50, hours: 2 + 1 / 3 }] }],
    })
    const k = byKind(e.lines)
    expect(k.pidennys).toEqual([1, 14.84, 1, 14.84])
    expect(k.ylityoIlta).toEqual([4, 1.14, 0.5, 2.28])
    expect(k.ylityoYo).toEqual([2.33, 2.51, 0.5, 2.92])
  })
})

describe('työvuoron pidennys (§ 31)', () => {
  const sh = (start: string, end: string, pStart: string, pEnd: string, extension?: number) => ({ date: '2027-03-02', start, end, planned: { date: '2027-03-02', start: pStart, end: pEnd }, ...(extension ? { extension } : {}) })
  it('≥ 20 min → 1 h, > 1 h → 2 h; alku ja loppu yhteen', () => {
    expect(extensionChecks([sh('13:40', '22:00', '14:00', '22:00')]).map((x) => [x.minutes, x.due])).toEqual([[20, 1]])
    expect(extensionChecks([sh('13:40', '22:45', '14:00', '22:00')]).map((x) => [x.minutes, x.due])).toEqual([[65, 2]])
    expect(extensionChecks([sh('14:00', '22:15', '14:00', '22:00')])).toEqual([])
  })
  it('siirretty vuoro ei ole pidennys; tulosteen TP ylitys näkyy vertailussa', () => {
    expect(extensionChecks([sh('08:00', '16:00', '04:55', '14:30')])).toEqual([])
    expect(extensionChecks([sh('13:40', '00:20', '14:50', '00:15', 1)]).map((x) => [x.minutes, x.due, x.recorded])).toEqual([[75, 2, 1]])
  })
})

describe('laskelman pyöristys: kalenteripäivittäin, summat senttiin', () => {
  const c = (v: number) => Math.round(Number((v * 100).toPrecision(12)))
  it('yön yli -vuoron tunnit pyöristetään päiväkohtaisesti: 13:40–00:20 = 10,33 + 0,33 = 10,66 h', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-02', '13:40', '00:20')], profile: profile() })
    const tp = e.lines.find((l) => l.kind === 'tuntipalkka')!
    expect(tp.qty).toBe(10.66)
    expect(tp.total).toBe((c(10.33 * tp.rate) + c(0.33 * tp.rate)) / 100)
    expect(e.hoursRounded).toBe(10.66)
  })
  it('saman päivän tunnit eri vuoroista lasketaan yhteen ennen pyöristystä (la 0,33 + 9,50 = 9,83 h)', () => {
    const e = expectedPay({ period: MARCH_A, shifts: [sh('2027-03-05', '14:30', '00:20'), sh('2027-03-06', '14:30', '00:20')], profile: profile() })
    const la = e.lines.find((l) => l.kind === 'la')!
    expect(la.qty).toBe(9.83)
    expect(la.total).toBe(c(9.83 * la.rate) / 100)
  })
})
