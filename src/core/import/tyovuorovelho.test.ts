import { describe, expect, it } from 'vitest'
import { NotVelhoError, parseVelho, SharedRosterError, type TextItem } from './tyovuorovelho'

// Keksitty tuloste samalla asettelulla kuin TyövuoroVelhon "Toteutuneet työvuorot" -PDF.
const H = { pvm: 30, Suunnitellut: 91, Toteutuneet: 177, Yht: 263, Ilta: 336, 'Yö': 371, La: 400, Su: 427, 'Su Ilta': 449, 'Su Yö': 486, ErLa: 522 }

function page(rows: [number, [number, string][]][], p = 1): TextItem[] {
  return rows.flatMap(([y, cells]) => cells.map(([x, str]) => ({ page: p, x, y, str })))
}

const sample = page([
  [830, [[30, 'Toteutuneet työvuorot: 28.12.2026 - 10.1.2027 (1/2027)']]],
  [749, Object.entries(H).map(([s, x]) => [x, s] as [number, string])],
  [718, [[30, 'vk 53 alku'], [91, '8:00'], [177, '8:00']]],
  [704, [[30, 'ma 28.12.'], [91, '06:00-14:00*A1'], [177, '06:00-14:30*A1'], [263, '8:30 (0:30)']]],
  [689, [[30, 'ti 29.12.'], [177, '00:00-00:00*TH']]],
  [675, [[30, 'to 31.12.'], [91, '18:00-24:00*B2'], [177, '18:00-24:00*B2']]],
  [661, [[30, 'pe 1.1.'], [91, '00:00-02:00*B2'], [177, '00:00-02:00*B2']]],
  [650, [[91, '14:00-22:00*C3']]],
  [636, [[30, 'la 2.1.'], [91, '10:00-18:00*D4']]],
  [345, [[30, 'Maksuun'], [177, '26.50'], [326, '6.00'], [360, '4.00'], [421, '10.00'], [524, '6.00']]],
])

describe('TyövuoroVelho-tuonti', () => {
  const r = parseVelho(sample)

  it('jakso ja vuodenvaihde', () => expect(r.period).toEqual({ start: '2026-12-28', end: '2027-01-10' }))

  it('vain toteutuneet; suunniteltu ilman toteutunutta ei ole tehtyä työtä; keskiyö yhdistetään', () => {
    expect(r.shifts).toEqual([
      // suunniteltu vuoro liitetään (pidennys 30 min, § 31)
      { date: '2026-12-28', start: '06:00', end: '14:30', code: 'A1', source: 'toteutunut', planned: { date: '2026-12-28', start: '06:00', end: '14:00' } },
      { date: '2026-12-31', start: '18:00', end: '02:00', code: 'B2', source: 'toteutunut', planned: { date: '2026-12-31', start: '18:00', end: '02:00' } },
    ])
  })

  it('nollan mittaiset merkinnät ohitetaan', () => expect(r.skipped).toEqual([{ date: '2026-12-29', text: '00:00-00:00*TH' }]))

  it('Maksuun-summat sarakkeittain', () => expect(r.totals).toEqual({ total: 26.5, ilta: 6, yo: 4, su: 10, erla: 6 }))

  it('muu PDF hylätään', () => {
    expect(() => parseVelho(page([[800, [[30, 'PALKKALASKELMA']]]]))).toThrow(NotVelhoError)
  })
})

describe('Suunnitellut työvuorot -tuloste', () => {
  // Keksitty työvuorolista: vain Suunnitellut-sarake, keskiyöllä pilkotut osat, summat Yhteensä-rivillä (h:mm)
  const r = parseVelho(
    page([
      [830, [[30, 'Suunnitellut työvuorot: 1.2.2027 - 21.2.2027 (3/2027)']]],
      [749, Object.entries(H).map(([s, x]) => [x, s] as [number, string])],
      [720, [[30, 'ma 1.2.'], [91, '08:00-16:00*D1'], [263, '8:00']]],
      [706, [[30, 'pe 5.2.'], [91, '18:00-24:00*N1'], [263, '6:00'], [336, '4:00'], [371, '2:00']]],
      [692, [[30, 'la 6.2.'], [91, '00:00-02:00*N1'], [263, '2:00'], [371, '2:00'], [400, '2:00']]],
      [678, [[30, 'vk 5'], [91, '16:00 (-24:00)'], [263, '16:00']]],
      [600, [[30, 'Yhteensä'], [91, '16:00'], [263, '16:00'], [336, '4:00'], [371, '4:00'], [400, '2:00']]],
      [586, [[30, 'Tavoite'], [91, '120:00 (-104:00)']]],
    ]),
  )
  it('laji, jakso ja suunnitellut vuorot (keskiyö yhdistetty)', () => {
    expect(r.kind).toBe('suunniteltu')
    expect(r.period).toEqual({ start: '2027-02-01', end: '2027-02-21' })
    expect(r.shifts).toEqual([
      { date: '2027-02-01', start: '08:00', end: '16:00', code: 'D1', source: 'suunniteltu' },
      { date: '2027-02-05', start: '18:00', end: '02:00', code: 'N1', source: 'suunniteltu' },
    ])
  })
  it('summat Yhteensä-riviltä', () => expect(r.totals).toEqual({ total: 16, ilta: 4, yo: 4, la: 2 }))
  it('toteutuneiden tuloste on laji toteutunut', () => expect(parseVelho(sample).kind).toBe('toteutunut'))
})

describe('erikoismerkinnät, ylityö- ja hälytyssarakkeet', () => {
  // Keksitty tuloste: @-lisätilaus, S-poissaolo, peruttu päivä, 50 %- ja Hälytys aika -sarakkeet (sivu 2)
  const p1 = page([
    [830, [[30, 'Toteutuneet työvuorot: 1.3.2027 - 15.3.2027 (5/2027)']]],
    [749, Object.entries(H).map(([s, x]) => [x, s] as [number, string])],
    [720, [[30, 'ma 1.3.'], [91, '16:00-24:00*X1'], [177, '@16:00-24:00*LISÄ'], [263, '8:00 (0:00)']]],
    [706, [[30, 'ti 2.3.'], [91, '00:00-00:20*X1'], [177, '@00:00-00:15*LISÄ'], [263, '0:15 (-0:05)']]],
    [692, [[30, 'ke 3.3.'], [177, '04:55-14:30S*2KPA'], [263, '9:35 (9:35)']]],
    [678, [[30, 'to 4.3.'], [91, '14:30-24:00*Y2'], [263, '0:00 (-9:30)']]],
    [664, [[30, 'pe 5.3.'], [91, '14:30-24:00*Y2'], [177, '00:00-00:00*TH']]],
    [650, [[30, 'vk 9'], [177, '17:50']]],
    [636, [[30, 'su 7.3.'], [177, '16:00-24:00*Z3']]],
    [622, [[30, 'vk 10'], [177, '8:00']]],
    [345, [[30, 'Maksuun'], [177, '25.83']]],
    [330, [[30, 'Palkkalajitapahtumat:']]],
    [318, [[30, 'Iltatyölisä, ylityö 50% (vartiointi) 4:00 (1.3.2027 4:00)']]],
    [300, [[30, '0:00 Ei lasketa vahvuuksiin']]],
  ])
  const p2 = page(
    [
      [830, [[30, 'Toteutuneet työvuorot: 1.3.2027 - 15.3.2027 (5/2027)']]],
      [749, [[30, 'pvm'], [100, 'Hälytys aika'], [180, '50%']]],
      [735, [[30, 'Edellinen'], [110, '6.00'], [190, '3.00']]],
      [720, [[30, 'ma 1.3.'], [110, '2:00']]],
      [706, [[30, 'ti 2.3.']]],
      [692, [[30, 'ke 3.3.']]],
      [678, [[30, 'to 4.3.']]],
      [664, [[30, 'pe 5.3.']]],
      [650, [[30, 'vk 9'], [110, '2:00'], [190, '1:30']]],
      [636, [[30, 'su 7.3.']]],
      [622, [[30, 'vk 10']]],
      [400, [[30, 'Yhteensä'], [110, '2:00'], [190, '1:30']]],
      [345, [[30, 'Maksuun'], [110, '2.00'], [190, '1.50']]],
    ],
    2,
  )
  const r = parseVelho([...p1, ...p2])

  it('@ ja S tunnistetaan; vain toteutuneet; TH ja suunniteltu-ilman-toteutunutta pois', () => {
    expect(r.shifts.map((s) => [s.date, s.start, s.end, s.code, s.absence ?? '', s.marked ?? false])).toEqual([
      ['2027-03-01', '16:00', '00:15', 'LISÄ', '', true], // keskiyön osat yhdistetty
      ['2027-03-03', '04:55', '14:30', '2KPA', 'S', false],
      ['2027-03-07', '16:00', '00:00', 'Z3', '', false],
    ])
  })
  it('ylityö vk-riviltä viikon viimeiselle päiväriville; Edellinen ja Yhteensä ohitetaan', () => {
    expect(r.overtime).toEqual([{ date: '2027-03-05', hours: 1.5 }])
    expect(r.overtimeTotal).toBe(1.5)
  })
  it('hälytystunnit päiväriveiltä (ei vk-summista)', () => {
    expect(r.callIn).toEqual([{ date: '2027-03-01', hours: 2 }])
    expect(r.callInTotal).toBe(2)
  })
  it('palkkalajitapahtumat talteen', () => expect(r.events).toEqual(['Iltatyölisä, ylityö 50% (vartiointi) 4:00 (1.3.2027 4:00)']))
})

describe('merkintä ilman koodia (koulutus K)', () => {
  // Keksitty tuloste: koulutuspäivät "@08:15-16:15K" ilman *-koodia
  const r = parseVelho(page([
    [830, [[30, 'Toteutuneet työvuorot: 1.4.2027 - 15.4.2027 (7/2027)']]],
    [749, Object.entries(H).map(([s, x]) => [x, s] as [number, string])],
    [720, [[30, 'to 1.4.'], [177, '@08:15-16:15K'], [263, '8:00 (8:00)']]],
    [706, [[30, 'pe 2.4.'], [177, '@08:15-16:15K'], [263, '8:00 (8:00)']]],
    [692, [[30, 'la 3.4.'], [177, '08:00-16:00*RA1'], [263, '8:00 (8:00)']]],
    [678, [[30, 'su 4.4.'], [177, '00:00-00:00S']]],
    [345, [[30, 'Maksuun'], [177, '24.00']]],
  ]))
  it('koodittomat merkinnät luetaan; K = poissaolokirjain', () => {
    expect(r.shifts.map((s) => [s.date, s.start, s.end, s.code, s.absence ?? ''])).toEqual([
      ['2027-04-01', '08:15', '16:15', '', 'K'],
      ['2027-04-02', '08:15', '16:15', '', 'K'],
      ['2027-04-03', '08:00', '16:00', 'RA1', ''],
    ])
    expect(r.skipped).toEqual([{ date: '2027-04-04', text: '00:00-00:00S' }])
  })
})

describe('Työvuorolistat-tuloste', () => {
  const roster = (extra: [number, [number, string][]][] = []) =>
    page([
      [830, [[30, 'Työvuorolistat (3/2027): 1.2.2027 - 21.2.2027 (vko 5 - 7)']]],
      [755, [[30, 'pvm'], [30, 'pvm'], [70, 'Esimerkki'], [70, 'Esimerkki']]],
      [728, [[30, 'ma 1.2.'], [70, '08:00-16:00*D1']]],
      [703, [[30, 'ti 2.2.']]],
      [679, [[30, 'pe 5.2.'], [70, '16:00-02:20*N1']]],
      [311, [[30, 'Yhteensä'], [70, '18:20']]],
      [9, [[30, '0:00'], [43, 'Ei lasketa vahvuuksiin']]],
      ...extra,
    ])
  it('vuorot kokonaisina, suunniteltuina, tunnit Yhteensä-riviltä', () => {
    const r = parseVelho(roster())
    expect(r.kind).toBe('suunniteltu')
    expect(r.period).toEqual({ start: '2027-02-01', end: '2027-02-21' })
    expect(r.shifts).toEqual([
      { date: '2027-02-01', start: '08:00', end: '16:00', code: 'D1', source: 'suunniteltu' },
      { date: '2027-02-05', start: '16:00', end: '02:20', code: 'N1', source: 'suunniteltu' },
    ])
    expect(r.totals.total).toBeCloseTo(18 + 20 / 60, 6)
  })
  it('usean henkilön lista hylätään', () => {
    expect(() => parseVelho(roster([[755, [[140, 'Toinen']]]]))).toThrow(SharedRosterError)
  })
})
