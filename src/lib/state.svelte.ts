import { listPeriods, periodOf, todayIso, type Period } from '../core/periods'
import { allShiftDates, defaultProfile, profileQuery, refreshPayslips } from '../storage'
import type { Profile } from './types'

/** Tallennetuista tiedoista johdettu sovelluksen tila (päivittyy automaattisesti, kun tietokanta muuttuu). */
export const app = $state({
  profile: defaultProfile as Profile,
  shiftDates: [] as string[],
  ready: false,
})

profileQuery().subscribe((p) => {
  app.profile = p
  app.ready = true
})
allShiftDates().subscribe((d) => (app.shiftDates = d))

// Vanhalla jäsentimellä luetut laskelmat päivitetään taustalla tallennetuista PDF:istä
refreshPayslips().catch(() => {})

/** Näkymien yhteinen valinta: palkanmaksujakso (tyhjä = kuluva jakso). */
export const ui = $state({ periodId: '', payslipId: '', forecastDate: '' })

export function periods(): Period[] {
  return listPeriods(app.shiftDates, app.profile.payRhythm, todayIso())
}

export function selectedPeriod(): Period {
  const list = periods()
  return list.find((p) => p.id === ui.periodId) ?? periodOf(todayIso(), app.profile.payRhythm)
}

export function selectPeriodOf(date: string) {
  ui.periodId = periodOf(date, app.profile.payRhythm).id
}
