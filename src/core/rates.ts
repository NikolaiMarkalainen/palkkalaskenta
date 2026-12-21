// TES:n tasopalkat ja työaikalisät päivämäärän mukaan (data/tes_vartiointiala_2025.json).

import tes from '../../data/tes_vartiointiala_2025.json'
import type { Level, Region, Step } from '../lib/types'

interface Range {
  valid_from: string
  valid_to: string | null
}

const inRange = (r: Range, date: string) => r.valid_from <= date && (r.valid_to === null || date <= r.valid_to)

export interface LevelPay {
  kk: number
  h: number
}

/** Tasopalkka (kk ja tunti). Taso I:llä on vain perusporras. */
export function levelPay(region: Region, level: Level, step: Step, date: string): LevelPay | undefined {
  const table = tes.tasopalkat.find((t) => t.region === region && inRange(t, date))
  const steps = table?.levels[level as keyof typeof table.levels] as Record<string, LevelPay> | undefined
  return steps?.[step] ?? steps?.perus
}

export interface Supplements {
  ilta: number
  yo: number
  la: number
}

export function supplements(date: string): Supplements | undefined {
  const r = tes.tyoaikalisat_eur_h.find((x) => inRange(x, date))
  return r && { ilta: r.ilta_18_22, yo: r.yo_22_06, la: r.lauantai }
}

export const TRAINING_BONUS_EUR_H = tes.koulutuslisa.eur_h
