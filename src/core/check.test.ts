// TES § 36 -varoitus: ylityö kuuluisi aiempaan maksuun → seurataan myöhempään laskelmaan. Keksitty data.
import { describe, expect, it } from 'vitest'
import { checkPay } from './check'
import { addDays } from './expected'
import type { ParsedPayslip } from './import/payslip'
import { profile } from './testProfile'

// 3 vk jakso 12.10.–1.11.2026 (ankkuri 1.12.2025) päättyy su 1.11. → TES § 36: maksu 13.11.; käytännössä 30.11.
const shifts = Array.from({ length: 16 }, (_, i) => ({ date: addDays('2026-10-12', i + Math.floor(i / 5) * 2 - (i >= 15 ? 1 : 0)), start: '08:00', end: '16:00' }))
const slip = (payDate: string, ot: number): ParsedPayslip =>
  ({
    payDate,
    lines: ot ? [
      { code: '20000', label: 'Ylityö perusosa', kind: 'ylityoPerus', qty: ot, rate: 14.84, total: Math.round(ot * 1484) / 100 },
      { code: '20050', label: 'Ylityö 50 %', kind: 'ylityo50', qty: ot, rate: 14.84, total: Math.round(ot * 742) / 100 },
    ] : [],
  }) as unknown as ParsedPayslip
const lateCheck = (others: ParsedPayslip[]) =>
  checkPay('2026-11-13', profile(), shifts, slip('2026-11-13', 0), 17, others).comparison!.checks.find((c) => c.id === 'ajoitus-tes-2026-10-12')

describe('TES § 36: myöhässä maksettu ylityö seuraavalla laskelmalla', () => {
  it('jakson tunnit ylittävät 120 h → varoitus maksulle 13.11.', () => {
    const c = lateCheck([])
    expect(c?.status).toBe('warn')
    expect(c?.explanation).toContain('ei ole vielä tuotu')
  })
  it('ylityö löytyy 30.11. laskelmalta → maksettu myöhässä (summa näkyy)', () => {
    const c = lateCheck([slip('2026-11-30', 8)])!
    expect(c.status).toBe('warn')
    expect(c.detail).toContain('maksettu myöhässä 30.11.')
    expect(c.explanation).toContain('8:00 h')
  })
  it('30.11. laskelmalla ylityö puuttuu tai on vajaa → poikkeama', () => {
    const c = lateCheck([slip('2026-11-30', 3)])!
    expect(c.status).toBe('err')
    expect(c.detail).toContain('vain 3:00 h')
  })
  it('aiempia laskelmia ei käytetä', () => {
    expect(lateCheck([slip('2026-10-30', 8)])?.explanation).toContain('ei ole vielä tuotu')
  })
})
