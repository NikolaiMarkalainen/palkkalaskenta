import { describe, expect, it } from 'vitest'
import { NotVelhoError, parseVelho, type TextItem } from './tyovuorovelho'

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

  it('toteutunut ensisijainen; päivän suunnitellut ohitetaan, jos päivällä on toteutunut merkintä; keskiyö yhdistetään', () => {
    expect(r.shifts).toEqual([
      { date: '2026-12-28', start: '06:00', end: '14:30', code: 'A1', source: 'toteutunut' },
      { date: '2026-12-31', start: '18:00', end: '02:00', code: 'B2', source: 'toteutunut' },
      { date: '2027-01-02', start: '10:00', end: '18:00', code: 'D4', source: 'suunniteltu' },
    ])
  })

  it('nollan mittaiset merkinnät ohitetaan', () => expect(r.skipped).toEqual([{ date: '2026-12-29', text: '00:00-00:00*TH' }]))

  it('Maksuun-summat sarakkeittain', () => expect(r.totals).toEqual({ total: 26.5, ilta: 6, yo: 4, su: 10, erla: 6 }))

  it('muu PDF hylätään', () => {
    expect(() => parseVelho(page([[800, [[30, 'PALKKALASKELMA']]]]))).toThrow(NotVelhoError)
  })
})
