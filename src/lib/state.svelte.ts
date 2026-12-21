import { periods } from './mock'

/** Näkymien yhteinen tila: valittu palkanmaksujakso. */
export const ui = $state({
  periodId: '2026-12a',
})

export function selectedPeriod() {
  return periods.find((p) => p.id === ui.periodId) ?? periods[0]
}
