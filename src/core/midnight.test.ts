import { expect, it } from 'vitest'
import { joinMidnight } from './midnight'

const a = { id: 'a', date: '2027-03-31', start: '16:00', end: '00:00', code: 'A' }
const b = { id: 'b', date: '2027-04-01', start: '00:00', end: '02:20', code: 'A' }

it('yhdistää keskiyöllä jatkuvat osat yhdeksi vuoroksi', () => {
  expect(joinMidnight([a, b]).map((s) => [s.id, s.start, s.end, s.tail?.id])).toEqual([['a', '16:00', '02:20', 'b']])
})
it('eri koodi tai väliin jäävä päivä: ei yhdistetä', () => {
  expect(joinMidnight([a, { ...b, code: 'B' }])).toHaveLength(2)
  expect(joinMidnight([a, { ...b, date: '2027-04-02' }])).toHaveLength(2)
})
