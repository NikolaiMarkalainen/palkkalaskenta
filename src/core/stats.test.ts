// Tilastot laskelmista. Keksitty data.
import { describe, expect, it } from 'vitest'
import type { Check, Comparison } from './compare'
import type { LineKind, ParsedPayslip } from './import/payslip'
import { issueSummary, missingAmount, statRow, statRows, totals, workDayStats, workDaysBy } from './stats'

const line = (kind: LineKind, qty: number | undefined, total: number) => ({ code: '', label: kind, kind, qty, total })
const slip = (payDate: string, extra: ReturnType<typeof line>[] = []): ParsedPayslip =>
  ({
    payDate,
    gross: 1000,
    net: 800,
    lines: [line('tuntipalkka', 60, 900), line('ylityoPerus', 2, 30), line('ylityo50', 2, 15), line('ilta', 10, 11.4), line('yo', 4, 10), line('ennakko', undefined, -90), line('tyel', undefined, -73), line('tvm', undefined, -9), ...extra],
  }) as unknown as ParsedPayslip
const check = (id: string, status: Check['status'], o: Partial<Check> = {}): Check => ({ id, group: 'saatavat', label: id, detail: '', status, ref: '§ 1', ...o })
const cmp = (checks: Check[], diff = 0): Comparison => ({ checks, diff, expectedGross: 0, paidGross: 0, counts: { ok: 0, warn: 0, err: 0 } }) as unknown as Comparison

describe('tilastorivi laskelmasta', () => {
  it('tunnit, ylityö, lisät ja vähennykset', () => {
    const r = statRow({ slip: slip('2027-01-15', [line('sairaus', 8, 140), line('halytys', 2, 30)]) })
    expect(r).toMatchObject({ hours: 62, overtimeHours: 2, overtimePay: 45, supplements: 21.4, withheld: 90, insurance: 82, sickHours: 8, sickPay: 140, extraPay: 30, perHour: 16.13 })
  })
  it('poikkeamat, tarkistettavat ja mahdolliset saatavat', () => {
    const r = statRow({
      slip: slip('2027-01-15'),
      comparison: cmp([check('a', 'err', { diff: -12.5 }), check('b', 'warn', { expected: 8, paid: 0 }), check('c', 'ok', { diff: -1 }), check('d', 'warn', { info: true, expected: 50 })], -12.5),
    })
    expect(r).toMatchObject({ err: 1, warn: 1, receivable: 20.5, diff: -12.5 })
  })
})

describe('maksuittain ja kuukausittain', () => {
  const items = [{ slip: slip('2027-01-15') }, { slip: slip('2027-01-29') }, { slip: slip('2027-02-15') }]
  it('maksuittain uusin ensin', () => {
    expect(statRows(items, 'maksu').map((r) => r.key)).toEqual(['2027-02-15', '2027-01-29', '2027-01-15'])
  })
  it('kuukausittain summat yhteen, €/h uudelleen', () => {
    const m = statRows(items, 'kuukausi')
    expect(m.map((r) => [r.key, r.gross, r.hours, r.overtimeHours, r.payDates.length])).toEqual([
      ['2027-02', 1000, 62, 2, 1],
      ['2027-01', 2000, 124, 4, 2],
    ])
    expect(m[1].perHour).toBe(16.13)
    expect(totals(m).gross).toBe(3000)
  })
})

describe('poikkeamat koottuna', () => {
  it('sama tarkistus eri päivinä yhdistetään; punaiset ja suurimmat ensin', () => {
    const items = [
      { slip: slip('2027-01-15'), comparison: cmp([check('saatava-s10', 'warn', { expected: 10, paid: 0 }), check('saatava-pitkavkl-2027-01-08', 'err', { expected: 8, paid: 0 })]) },
      { slip: slip('2027-01-29'), comparison: cmp([check('saatava-s10', 'warn', { expected: 20, paid: 0 })]) },
    ]
    const s = issueSummary(items)
    expect(s.map((x) => [x.key, x.status, x.count, x.amount])).toEqual([
      ['saatava-pitkavkl', 'err', 1, 8],
      ['saatava-s10', 'warn', 2, 30],
    ])
    expect(s[0].label).toBe('Pitkä viikonloppu ei toteutunut')
    expect(s[1].payDates).toEqual(['2027-01-15', '2027-01-29'])
  })
  it('myöhässä maksettu ylityö kahdella laskelmalla = yksi kohta', () => {
    const items = [
      { slip: slip('2027-01-15'), comparison: cmp([check('ajoitus-tes-2026-12-14', 'warn', { group: 'ajoitus' })]) },
      { slip: slip('2027-01-29'), comparison: cmp([check('ajoitus-2026-12-14', 'warn', { group: 'ajoitus' })]) },
    ]
    const s = issueSummary(items)
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ count: 1, payDates: ['2027-01-15', '2027-01-29'], label: 'Ylityö maksettu myöhässä (jakso alkaen 14.12.)' })
  })
  it('sairaustunnit summasta, jos rivillä ei ole tunteja', () => {
    const r = statRow({ slip: slip('2027-01-15', [{ code: '', label: 'sairaus', kind: 'sairaus', qty: undefined, total: 141.2, rate: 17.65 } as never]) })
    expect(r.sickHours).toBe(8)
  })
  it('maksuajankohdan varoitus (§ 36) ei ole puuttuvaa rahaa', () => {
    expect(missingAmount(check('ajoitus-tes-2027-01-04', 'warn', { group: 'ajoitus', expected: 244.86 }))).toBe(0)
  })
  it('missingAmount: ok ja tieto = 0', () => {
    expect(missingAmount(check('x', 'ok', { diff: -5 }))).toBe(0)
    expect(missingAmount(check('x', 'warn', { diff: 3 }))).toBe(0)
  })
})

describe('työpäivät', () => {
  it('työpäivät / kaikki päivät, putket; sairaus ei ole työpäivä, koulutus on', () => {
    const s = [
      { date: '2027-03-01' }, { date: '2027-03-02' }, { date: '2027-03-03', absence: 'K' },
      { date: '2027-03-06' }, { date: '2027-03-07', absence: 'S' }, { date: '2027-03-10' },
    ]
    expect(workDayStats(s)).toEqual({
      from: '2027-03-01', to: '2027-03-10', days: 10, worked: 5, absent: 1, longestStreak: 3, longestBreak: 3,
      streakFrom: '2027-03-01', streakTo: '2027-03-03', breakFrom: '2027-03-07', breakTo: '2027-03-09', sickDays: 1, sickDates: ['2027-03-07'],
    })
    expect(workDayStats(s, '2026')).toBeUndefined()
  })
  it('kuukausittain ja jaksoittain, ikkunat rajattu vuorojen kattamaan aikaan', () => {
    const s = [{ date: '2027-03-10' }, { date: '2027-03-20' }, { date: '2027-03-21', absence: 'S' }, { date: '2027-04-02' }]
    const m = workDaysBy(s, 'kuukausi', '2xkk')
    expect(m.map((r) => [r.key, r.from, r.to, r.days, r.worked, r.sickDays, r.clipped])).toEqual([
      ['2027-04-01', '2027-04-01', '2027-04-02', 2, 1, 0, true],
      ['2027-03-01', '2027-03-10', '2027-03-31', 22, 2, 1, true],
    ])
    const j = workDaysBy(s, 'jakso', '2xkk')
    expect(j.map((r) => [r.from, r.to, r.worked])).toEqual([
      ['2027-04-01', '2027-04-02', 1],
      ['2027-03-16', '2027-03-31', 1],
      ['2027-03-10', '2027-03-15', 1],
    ])
  })
  it('pisin vuoro (myös yön yli), sairausvuoro ei ole vuoro', () => {
    const s = [
      { date: '2027-03-01', start: '08:00', end: '16:00' },
      { date: '2027-03-02', start: '18:00', end: '06:15' },
      { date: '2027-03-03', start: '00:00', end: '23:59', absence: 'S' },
    ]
    expect(workDayStats(s)!.longestShift).toEqual({ hours: 12.25, date: '2027-03-02' })
    expect(workDayStats(s)!.sickDays).toBe(1)
  })
})
