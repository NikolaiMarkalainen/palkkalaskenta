// Usean tiedoston tuonti: tulosteiden yhdistäminen, päällekkäisyydet ja Maksuun-tarkistus.
import { describe, expect, it } from 'vitest'
import { dedupeByPayDate, interval, planShiftImport, verifyTotals, type ParsedFile } from './batch'
import type { ImportedShift, VelhoImport } from './tyovuorovelho'

const s = (date: string, start: string, end: string, code = 'A'): ImportedShift => ({ date, start, end, code, source: 'toteutunut' })
const file = (name: string, start: string, end: string, shifts: ImportedShift[], totals: VelhoImport['totals'] = {}, kind: VelhoImport['kind'] = 'toteutunut'): ParsedFile => ({
  name,
  parsed: { kind, period: { start, end }, shifts, totals, skipped: [], overtime: [], callIn: [], extension: [], overtimeSupplements: [], events: [] },
})
const view = (rows: ReturnType<typeof planShiftImport>) => rows.map((r) => `${r.date} ${r.start}-${r.end} f${r.file} ${r.status}${r.include ? '' : ' (ei)'}`)

describe('interval', () => {
  it('yön yli ja päivien välillä vertailukelpoinen', () => {
    const [a, b] = interval({ date: '2027-03-05', start: '22:00', end: '06:00' })
    expect(b - a).toBe(480)
    const [c] = interval({ date: '2027-03-06', start: '05:00', end: '13:00' })
    expect(c).toBeLessThan(b)
  })
})

describe('suunnitellut vs toteutuneet', () => {
  const plan = (date: string, start: string, end: string): ImportedShift => ({ date, start, end, code: 'P', source: 'suunniteltu' })
  it('toteutunut voittaa suunnitellun, vaikka suunniteltujen jakso alkaa myöhemmin', () => {
    const r = planShiftImport(
      [
        file('tehty.pdf', '2027-03-01', '2027-03-15', [s('2027-03-14', '08:00', '17:00')]),
        file('lista.pdf', '2027-03-08', '2027-03-28', [plan('2027-03-14', '08:00', '16:00'), plan('2027-03-20', '08:00', '16:00')], {}, 'suunniteltu'),
      ],
      [],
    )
    expect(view(r)).toEqual(['2027-03-14 08:00-17:00 f0 new', '2027-03-14 08:00-16:00 f1 superseded (ei)', '2027-03-20 08:00-16:00 f1 new'])
  })
  it('tallennettua toteutunutta ei korvata suunnitellulla; tallennettu suunniteltu korvataan', () => {
    const r = planShiftImport(
      [file('lista.pdf', '2027-03-08', '2027-03-28', [plan('2027-03-14', '08:00', '16:00'), plan('2027-03-20', '08:00', '16:00')], {}, 'suunniteltu')],
      [
        { id: 'x', date: '2027-03-14', start: '08:00', end: '17:00' },
        { id: 'y', date: '2027-03-20', start: '09:00', end: '16:00', scheduled: true },
      ],
    )
    expect(view(r)).toEqual(['2027-03-14 08:00-16:00 f0 superseded (ei)', '2027-03-20 08:00-16:00 f0 overlap'])
  })
  it('toteutunut samoilla ajoilla korvaa tallennetun suunnitellun', () => {
    const r = planShiftImport([file('tehty.pdf', '2027-03-16', '2027-03-31', [s('2027-03-20', '08:00', '16:00')])], [
      { id: 'y', date: '2027-03-20', start: '08:00', end: '16:00', scheduled: true },
    ])
    expect(view(r)).toEqual(['2027-03-20 08:00-16:00 f0 overlap'])
    expect(r[0].conflicts.map((c) => c.id)).toEqual(['y'])
  })
})

describe('planShiftImport', () => {
  it('kaksi peräkkäistä jaksoa: kaikki uusia, aikajärjestyksessä', () => {
    const r = planShiftImport(
      [
        file('loppu.pdf', '2027-03-16', '2027-03-31', [s('2027-03-20', '14:00', '22:00')]),
        file('alku.pdf', '2027-03-01', '2027-03-15', [s('2027-03-02', '08:00', '16:00'), s('2027-03-15', '22:00', '06:00')]),
      ],
      [],
    )
    expect(view(r)).toEqual([
      '2027-03-02 08:00-16:00 f1 new',
      '2027-03-15 22:00-06:00 f1 new',
      '2027-03-20 14:00-22:00 f0 new',
    ])
  })

  it('sama tuloste kahdesti → vuorot kerran', () => {
    const f = file('a.pdf', '2027-03-01', '2027-03-15', [s('2027-03-02', '08:00', '16:00')])
    expect(view(planShiftImport([f, { ...f, name: 'a (1).pdf' }], []))).toEqual(['2027-03-02 08:00-16:00 f1 new'])
  })

  it('päällekkäiset tulosteet, vuoro muuttunut → uudempi jakso voittaa', () => {
    const vanha = file('vanha.pdf', '2027-03-01', '2027-03-15', [s('2027-03-10', '14:00', '22:00'), s('2027-03-12', '08:00', '16:00')])
    const uusi = file('uusi.pdf', '2027-03-08', '2027-03-21', [s('2027-03-10', '15:00', '23:00'), s('2027-03-12', '08:00', '16:00')])
    expect(view(planShiftImport([vanha, uusi], []))).toEqual([
      '2027-03-10 14:00-22:00 f0 superseded (ei)',
      '2027-03-10 15:00-23:00 f1 new',
      '2027-03-12 08:00-16:00 f1 new',
    ])
  })

  it('tallennettujen kanssa: sama → ei tuoda, päällekkäinen → korvataan', () => {
    const existing = [
      { id: 'x', date: '2027-03-02', start: '08:00', end: '16:00' },
      { id: 'y', date: '2027-03-03', start: '07:00', end: '15:00' },
      { id: 'z', date: '2027-03-20', start: '08:00', end: '16:00' }, // ei tulosteessa → koskematon
    ]
    const r = planShiftImport([file('a.pdf', '2027-03-01', '2027-03-15', [s('2027-03-02', '08:00', '16:00'), s('2027-03-03', '08:00', '16:00')])], existing)
    expect(view(r)).toEqual(['2027-03-02 08:00-16:00 f0 same (ei)', '2027-03-03 08:00-16:00 f0 overlap'])
    expect(r[1].conflicts.map((c) => c.id)).toEqual(['y'])
  })

  it('yövuoro päällekkäin seuraavan aamun vuoron kanssa', () => {
    const existing = [{ id: 'e', date: '2027-03-06', start: '05:00', end: '09:00' }]
    const r = planShiftImport([file('a.pdf', '2027-03-01', '2027-03-15', [s('2027-03-05', '22:00', '06:00')])], existing)
    expect(r[0].status).toBe('overlap')
  })

  it('peräkkäiset vuorot (loppu = alku) eivät ole päällekkäin', () => {
    const existing = [{ id: 'e', date: '2027-03-05', start: '06:00', end: '14:00' }]
    const r = planShiftImport([file('a.pdf', '2027-03-01', '2027-03-15', [s('2027-03-05', '14:00', '22:00')])], existing)
    expect(r[0].status).toBe('new')
  })

  it('tyhjä syöte', () => expect(planShiftImport([], [])).toEqual([]))
})

describe('verifyTotals', () => {
  it('täsmää ja poikkeaa', () => {
    const f = file('a.pdf', '2027-03-01', '2027-03-15', [s('2027-03-07', '14:00', '00:00')], { total: 10, su: 10, suIlta: 4, suYo: 1 })
    const c = verifyTotals(f.parsed)
    expect(c.map((x) => [x.k, x.ok])).toEqual([['total', true], ['su', true], ['suIlta', true], ['suYo', false]])
    expect(c.find((x) => x.k === 'suYo')?.got).toBe(2)
  })
})

describe('dedupeByPayDate', () => {
  it('viimeinen samalla maksupäivällä voittaa, järjestys säilyy', () => {
    const r = dedupeByPayDate([
      { payDate: '2027-03-15', n: 1 },
      { payDate: '2027-03-31', n: 2 },
      { payDate: '2027-03-15', n: 3 },
    ])
    expect(r.keep.map((x) => x.n)).toEqual([2, 3])
    expect(r.dropped.map((x) => x.n)).toEqual([1])
  })
})
