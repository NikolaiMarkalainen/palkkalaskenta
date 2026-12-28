// Usean tiedoston tuonti: tulosteiden yhdistäminen, päällekkäisyydet ja Maksuun-tarkistus.
import { describe, expect, it } from 'vitest'
import { dedupeByPayDate, importChanges, interval, planShiftImport, verifyTotals, type ParsedFile } from './batch'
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

describe('jakson reunan katkaisema yön yli -vuoro', () => {
  const plan = (date: string, start: string, end: string): ImportedShift => ({ date, start, end, code: 'A', source: 'suunniteltu' })
  const list = file('lista.pdf', '2027-03-22', '2027-04-11', [plan('2027-03-31', '16:00', '02:20')], {}, 'suunniteltu')
  const march = file('tehty.pdf', '2027-03-16', '2027-03-31', [s('2027-03-31', '16:00', '00:00')])

  it('lista tuo jatko-osan, kun toteutunut loppuu jakson reunaan (tallennettu)', () => {
    const r = planShiftImport([list], [{ id: 'x', date: '2027-03-31', start: '16:00', end: '00:00', code: 'A' }])
    expect(view(r)).toEqual(['2027-03-31 16:00-00:00 f0 same (ei)', '2027-04-01 00:00-02:20 f0 new'])
  })
  it('sama samassa tuonnissa; uusintatuonti ei muuta mitään', () => {
    expect(view(planShiftImport([march, list], []))).toEqual(['2027-03-31 16:00-00:00 f0 new', '2027-04-01 00:00-02:20 f1 new'])
    const stored = [
      { id: 'x', date: '2027-03-31', start: '16:00', end: '00:00', code: 'A' },
      { id: 'y', date: '2027-04-01', start: '00:00', end: '02:20', code: 'A', scheduled: true },
    ]
    expect(planShiftImport([march, list], stored).every((x) => x.status === 'same')).toBe(true)
  })
  it('keskiyöhön päättynyt toteutunut muualla kuin jakson reunassa pysyy', () => {
    const l = file('lista.pdf', '2027-03-22', '2027-04-11', [plan('2027-03-24', '16:00', '02:20')], {}, 'suunniteltu')
    expect(view(planShiftImport([l], [{ id: 'x', date: '2027-03-24', start: '16:00', end: '00:00' }]))).toEqual(['2027-03-24 16:00-02:20 f0 superseded (ei)'])
  })
  it('toteutunut korvaa listan vuorosta vain oman jaksonsa osan', () => {
    const whole = [{ id: 'z', date: '2027-03-31', start: '16:00', end: '02:20', code: 'A', scheduled: true }]
    const a = planShiftImport([march], whole)
    expect(a.map((x) => `${x.date} ${x.start}-${x.end} ${x.source} ${x.conflicts[0].id}`)).toEqual(['2027-03-31 16:00-00:00 toteutunut z', '2027-04-01 00:00-02:20 suunniteltu z'])
    const april = file('huhti.pdf', '2027-04-01', '2027-04-15', [s('2027-04-01', '00:00', '02:00')])
    const b = planShiftImport([april], whole)
    expect(b.map((x) => `${x.date} ${x.start}-${x.end} ${x.source}`)).toEqual(['2027-03-31 16:00-00:00 suunniteltu', '2027-04-01 00:00-02:00 toteutunut'])
    expect(planShiftImport([march, april], whole).map((x) => `${x.date} ${x.start}-${x.end} ${x.source}`)).toEqual(['2027-03-31 16:00-00:00 toteutunut', '2027-04-01 00:00-02:00 toteutunut'])
  })
})

describe('muuttuneet ajat korvaavat tallennetun', () => {
  const printed = (f: ParsedFile, d: string): ParsedFile => ({ ...f, parsed: { ...f.parsed, printed: d } })
  const plan = (date: string, start: string, end: string): ImportedShift => ({ date, start, end, code: 'P', source: 'suunniteltu' })
  const old = { source: 'velho' as const, updatedAt: '2027-03-10T10:00:00.000Z' }
  const list = (...shifts: ImportedShift[]) => printed(file('lista.pdf', '2027-03-08', '2027-03-28', shifts, {}, 'suunniteltu'), '2027-03-17')

  it('Toteutuneet-tulosteen esitäytetty tuleva vuoro on suunniteltu, mennyt tehty, poissaolo vahvistettu', () => {
    const f = printed(file('t.pdf', '2027-03-01', '2027-03-15', [s('2027-03-09', '08:00', '16:00'), s('2027-03-10', '08:00', '16:00'), { ...s('2027-03-12', '08:00', '16:00'), absence: 'S' }]), '2027-03-10')
    expect(planShiftImport([f], []).map((r) => r.source)).toEqual(['toteutunut', 'suunniteltu', 'toteutunut'])
  })
  it('ennen vuoroa tallennettu (ilman merkintää) korvataan listalla; tehtyä ei, mutta sen voi valita', () => {
    const r = planShiftImport([list(plan('2027-03-09', '09:00', '17:00'), plan('2027-03-20', '09:00', '17:00'))], [
      { id: 'tehty', date: '2027-03-09', start: '08:00', end: '16:00', ...old },
      { id: 'tuleva', date: '2027-03-20', start: '08:00', end: '16:00', ...old },
    ])
    expect(view(r)).toEqual(['2027-03-09 09:00-17:00 f0 superseded (ei)', '2027-03-20 09:00-17:00 f0 overlap'])
    expect(r.map((x) => x.conflicts[0].id)).toEqual(['tehty', 'tuleva'])
  })
  it('siirtynyt aika ilman päällekkäisyyttä korvaa saman päivän vanhan; käsin lisätty säilyy', () => {
    const r = planShiftImport([list(plan('2027-03-20', '16:00', '22:00'))], [
      { id: 'vanha', date: '2027-03-20', start: '06:00', end: '12:00', ...old },
      { id: 'oma', date: '2027-03-20', start: '13:00', end: '15:00', ...old, source: 'manual' },
    ])
    expect(view(r)).toEqual(['2027-03-20 16:00-22:00 f0 overlap'])
    expect(r[0].conflicts.map((c) => c.id)).toEqual(['vanha'])
  })
  it('samassa tuonnissa myöhemmin tulostettu voittaa esitäytetyn', () => {
    const t = printed(file('t.pdf', '2027-03-16', '2027-03-31', [s('2027-03-20', '08:00', '16:00')]), '2027-03-16')
    expect(view(planShiftImport([t, list(plan('2027-03-20', '09:00', '17:00'))], []))).toEqual(['2027-03-20 08:00-16:00 f0 superseded (ei)', '2027-03-20 09:00-17:00 f1 new'])
  })
  it('jatko-osaa ei lisätä, jos tehty vuoro loppui ennen keskiyötä', () => {
    const l = printed(file('lista.pdf', '2027-03-22', '2027-04-11', [plan('2027-03-31', '16:00', '02:20')], {}, 'suunniteltu'), '2027-04-02')
    const r = planShiftImport([l], [{ id: 'x', date: '2027-03-31', start: '16:00', end: '23:00' }])
    expect(r.every((x) => x.status === 'superseded')).toBe(true)
  })
})

describe('uusi lista päivittää vanhan', () => {
  const plan = (date: string, start: string, end: string): ImportedShift => ({ date, start, end, code: 'P', source: 'suunniteltu' })
  const list = (printed: string, shifts: ImportedShift[], totals: VelhoImport['totals'] = {}): ParsedFile => {
    const f = file('lista.pdf', '2027-03-08', '2027-03-28', shifts, totals, 'suunniteltu')
    return { ...f, parsed: { ...f.parsed, printed } }
  }
  const st = (id: string, date: string, start: string, end: string, more = {}) => ({ id, date, start, end, code: 'P', source: 'velho' as const, scheduled: true, printed: '2027-03-10', updatedAt: '2027-03-10T10:00:00.000Z', ...more })
  const a = plan('2027-03-20', '08:00', '16:00')

  it('listalta poistunut poistetaan; käsin lisätty, tehty, sairaus ja jakson ulkopuolinen säilyvät', () => {
    const existing = [
      st('a', '2027-03-20', '08:00', '16:00'), st('pois', '2027-03-22', '08:00', '16:00'),
      st('oma', '2027-03-23', '08:00', '16:00', { source: 'manual', scheduled: undefined }),
      st('tehty', '2027-03-09', '08:00', '16:00', { scheduled: undefined }),
      st('sairas', '2027-03-24', '08:00', '16:00', { absence: 'S' }),
      st('ulkona', '2027-03-29', '08:00', '16:00'), st('jatko', '2027-03-08', '00:00', '02:00'),
    ]
    const f = [list('2027-03-17', [a])]
    const r = planShiftImport(f, existing)
    expect(view(r)).toEqual(['2027-03-20 08:00-16:00 f0 same (ei)', '2027-03-22 08:00-16:00 f0 removed'])
    expect(importChanges(r, f, existing)).toEqual({ add: [], remove: ['pois'], confirm: [{ id: 'a', printed: '2027-03-17' }] })
  })
  it('vanhempi lista ei kumoa uudempaa', () => {
    const r = planShiftImport([list('2027-03-09', [plan('2027-03-20', '09:00', '17:00')])], [st('a', '2027-03-20', '08:00', '16:00'), st('b', '2027-03-22', '08:00', '16:00')])
    expect(view(r)).toEqual(['2027-03-20 09:00-17:00 f0 superseded (ei)'])
    expect(r[0].conflicts[0].id).toBe('a')
  })
  it('tulostuspäivä ei tiedossa ja lista tallennusta vanhempi: poisto ehdotetaan, ei valita', () => {
    const r = planShiftImport([list('2027-03-09', [a])], [st('b', '2027-03-22', '08:00', '16:00', { printed: undefined })])
    expect(view(r)).toContain('2027-03-22 08:00-16:00 f0 removed (ei)')
  })
  it('tuntisumma ei täsmää tai lista tyhjä: mitään ei poisteta', () => {
    const e = [st('b', '2027-03-22', '08:00', '16:00')]
    expect(view(planShiftImport([list('2027-03-17', [a], { total: 16 })], e))).toEqual(['2027-03-20 08:00-16:00 f0 new'])
    expect(planShiftImport([list('2027-03-17', [])], e)).toEqual([])
  })
  it('vanha ja uusi lista samassa tuonnissa: uudesta poistunutta ei tuoda', () => {
    const r = planShiftImport([list('2027-03-10', [a, plan('2027-03-22', '08:00', '16:00')]), list('2027-03-17', [a])], [])
    expect(view(r)).toEqual(['2027-03-20 08:00-16:00 f1 new', '2027-03-22 08:00-16:00 f0 superseded (ei)'])
  })
  it('jakson reunassa jaetun vuoron jatko-osa poistuu mukana', () => {
    const f = file('t.pdf', '2027-03-16', '2027-03-31', [s('2027-03-18', '08:00', '16:00')])
    f.parsed.printed = '2027-03-20'
    const r = planShiftImport([f], [st('ilta', '2027-03-31', '16:00', '00:00'), st('yo', '2027-04-01', '00:00', '02:20')])
    expect(r.find((x) => x.status === 'removed')?.conflicts.map((c) => c.id)).toEqual(['ilta', 'yo'])
  })
})
