import { describe, expect, it } from 'vitest'
import { dayInfo, easter } from './holidays'
import { listPeriods, periodOf } from './periods'
import { levelPay, supplements } from './rates'
import { shiftMinutes, splitShift } from './shiftHours'

describe('pyhäpäivät', () => {
  it('pääsiäinen', () => {
    expect(easter(2026).toDateString()).toBe(new Date(2026, 3, 5).toDateString())
    expect(easter(2027).toDateString()).toBe(new Date(2027, 2, 28).toDateString())
  })
  it('päivätyypit', () => {
    expect(dayInfo('2026-04-03')).toMatchObject({ type: 'su', name: 'Pitkäperjantai' })
    expect(dayInfo('2026-04-04')).toMatchObject({ type: 'erla', name: 'Pääsiäislauantai' })
    expect(dayInfo('2026-06-19')).toMatchObject({ type: 'su', name: 'Juhannusaatto' })
    expect(dayInfo('2026-06-20')).toMatchObject({ type: 'su', name: 'Juhannuspäivä' })
    expect(dayInfo('2026-10-31')).toMatchObject({ type: 'su', name: 'Pyhäinpäivä' })
    expect(dayInfo('2026-12-05')).toMatchObject({ type: 'erla', erlaOnSunday: false })
    expect(dayInfo('2027-12-05')).toMatchObject({ type: 'erla', erlaOnSunday: true })
    expect(dayInfo('2026-05-01').type).toBe('arki') // vapunpäivä ei ole § 30 -päivä
    expect(dayInfo('2026-12-12').type).toBe('la')
    expect(dayInfo('2026-12-13').type).toBe('su')
    expect(dayInfo('2026-12-14').type).toBe('arki')
  })
})

describe('vuoron tuntijako', () => {
  it('kesto, myös yön yli', () => {
    expect(shiftMinutes('06:00', '14:00')).toBe(480)
    expect(shiftMinutes('22:00', '06:00')).toBe(480)
    expect(shiftMinutes('18:00', '00:00')).toBe(360)
  })
  it('arki-iltavuoro', () => {
    expect(splitShift({ date: '2026-12-02', start: '14:00', end: '23:00' }).hours).toEqual({ normaali: 4, ilta: 4, yo: 1 })
  })
  it('perjantain yövuoro jatkuu lauantaille', () => {
    const r = splitShift({ date: '2026-12-11', start: '20:00', end: '04:00' })
    expect(r.hours).toEqual({ ilta: 2, yo: 6, la: 4 })
    expect(r.overnight).toBe(true)
  })
  it('lauantain ilta: la-lisä ja iltalisä päällekkäin', () => {
    expect(splitShift({ date: '2026-12-12', start: '14:00', end: '22:00' }).hours).toEqual({ normaali: 4, la: 8, ilta: 4 })
  })
  it('sunnuntaina ilta/yö omiin luokkiinsa', () => {
    expect(splitShift({ date: '2026-12-13', start: '16:00', end: '23:00' }).hours).toEqual({ normaali: 2, su: 7, suIlta: 4, suYo: 1 })
  })
  it('lauantai yöllä vaihtuu sunnuntaiksi', () => {
    expect(splitShift({ date: '2026-12-12', start: '22:00', end: '02:00' }).hours).toEqual({ la: 2, yo: 2, su: 2, suYo: 2 })
  })
  it('juhannuspäivä (lauantai) on su-päivä, ei la-lisää', () => {
    expect(splitShift({ date: '2026-06-20', start: '08:00', end: '16:00' }).hours).toEqual({ normaali: 8, su: 8 })
  })
  it('erityislauantai', () => {
    expect(splitShift({ date: '2026-04-30', start: '17:00', end: '23:00' }).hours).toEqual({
      normaali: 1, erla: 6, erlaIlta: 4, erlaYo: 1,
    })
  })
})

describe('palkanmaksujaksot', () => {
  it('2 × kuussa', () => {
    expect(periodOf('2026-12-03', '2xkk')).toEqual({ id: '2026-12-a', start: '2026-12-01', end: '2026-12-15', payDate: '2026-12-31' })
    expect(periodOf('2026-12-20', '2xkk')).toEqual({ id: '2026-12-b', start: '2026-12-16', end: '2026-12-31', payDate: '2027-01-15' })
    // 15.11.2026 on sunnuntai → maksu pe 13.11.
    expect(periodOf('2026-10-20', '2xkk').payDate).toBe('2026-11-13')
    // 31.1.2027 on sunnuntai → maksu pe 29.1.
    expect(periodOf('2027-01-05', '2xkk').payDate).toBe('2027-01-29')
  })
  it('1 × kuussa: lisät 16.–15.', () => {
    expect(periodOf('2026-11-20', '1xkk')).toEqual({ id: '2026-12-k', start: '2026-11-16', end: '2026-12-15', payDate: '2026-12-31' })
    expect(periodOf('2026-12-20', '1xkk')).toEqual({ id: '2027-01-k', start: '2026-12-16', end: '2027-01-15', payDate: '2027-01-29' })
  })
  it('lista: uusin ensin, sisältää kuluvan jakson', () => {
    expect(listPeriods(['2026-11-03', '2026-11-20'], '2xkk', '2026-12-21').map((p) => p.id)).toEqual([
      '2026-12-b', '2026-11-b', '2026-11-a',
    ])
  })
})

describe('TES-hinnat', () => {
  it('tasopalkka päivämäärän mukaan', () => {
    expect(levelPay('paakaupunkiseutu', 'IV', '2v', '2026-09-01')).toEqual({ kk: 2404, h: 14.84 })
    expect(levelPay('paakaupunkiseutu', 'IV', '2v', '2026-08-31')).toEqual({ kk: 2345, h: 14.48 })
    expect(levelPay('muu_suomi', 'I', '7v', '2026-12-01')).toEqual({ kk: 1907, h: 11.77 })
  })
  it('työaikalisät', () => {
    expect(supplements('2026-09-01')).toEqual({ ilta: 1.14, yo: 2.51, la: 2.23 })
    expect(supplements('2027-07-01')).toEqual({ ilta: 1.17, yo: 2.57, la: 2.28 })
  })
})

describe('holidaysOfYear', async () => {
  const { holidaysOfYear } = await import('./holidays')
  it('2026: 14 sunnuntaipäivää ja 4 erityislauantaita, järjestyksessä', () => {
    const l = holidaysOfYear(2026)
    expect(l.filter((x) => x.type === 'su').length).toBe(14)
    expect(l.filter((x) => x.type === 'erla').map((x) => `${x.date} ${x.name}`)).toEqual([
      '2026-04-04 Pääsiäislauantai', '2026-04-30 Vapunaatto', '2026-12-05 Itsenäisyyspäivän aatto', '2026-12-31 Uudenvuodenaatto',
    ])
    expect([...l].sort((a, b) => a.date.localeCompare(b.date))).toEqual(l)
    expect(l.find((x) => x.name === 'Juhannuspäivä')?.date).toBe('2026-06-20')
    expect(l.find((x) => x.name === 'Pitkäperjantai')?.date).toBe('2026-04-03')
  })
  it('erityislauantai sunnuntaina merkitään (150 %)', () => {
    // 5.12.2027 on sunnuntai
    expect(holidaysOfYear(2027).find((x) => x.name === 'Itsenäisyyspäivän aatto')?.erlaOnSunday).toBe(true)
  })
})
