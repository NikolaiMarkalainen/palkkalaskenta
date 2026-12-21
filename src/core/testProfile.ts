// Testien yhteinen esimerkkiprofiili (Taso IV, PKS, 2 v, tuntipalkkainen 2×/kk).
import type { Profile } from '../lib/types'

export const profile = (over: Partial<Profile> = {}): Profile => ({
  payType: 'tunti',
  region: 'paakaupunkiseutu',
  level: 'IV',
  step: '2v',
  personalPart: 0,
  trainingBonus: false,
  payRhythm: '2xkk',
  periodAnchor: '2025-12-01',
  extras: [],
  ...over,
})
