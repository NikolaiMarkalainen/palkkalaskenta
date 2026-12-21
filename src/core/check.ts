// Koko tarkistus yhdellä kutsulla: maksupäivän jaksot → odotettu palkka → vertailu.

import type { Profile } from '../lib/types'
import { compare, type Comparison } from './compare'
import { expectedPay, type ExpectedPay } from './expected'
import type { ParsedPayslip } from './import/payslip'
import { payScheduleFor, type PaySchedule } from './schedule'
import type { ShiftTimes } from './shiftHours'

export interface CheckResult {
  schedule: PaySchedule
  expected: ExpectedPay
  comparison?: Comparison
  /** Virhe, jos TES-taulukosta ei löydy palkkaa (esim. vanha jakso) */
  error?: string
}

/** Odotettu palkka maksupäivälle ja (jos laskelma annettu) vertailu siihen */
export function checkPay(payDate: string, profile: Profile, shifts: ShiftTimes[], slip?: ParsedPayslip): CheckResult {
  const schedule = payScheduleFor(payDate, profile)
  try {
    const expected = expectedPay({ schedule, shifts, profile, payDate, kta: slip?.kta })
    return { schedule, expected, comparison: slip ? compare(expected, slip) : undefined }
  } catch (e) {
    const expected = expectedPay({ schedule: { ...schedule, base: { start: payDate, end: payDate }, supplements: { start: payDate, end: payDate }, overtime: { rule: 'vko', limit: 40 } }, shifts: [], profile: { ...profile, extras: [] } })
    return { schedule, expected, error: e instanceof Error ? e.message : String(e) }
  }
}
