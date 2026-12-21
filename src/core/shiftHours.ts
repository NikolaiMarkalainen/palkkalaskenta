// Vuoron jako tuntiluokkiin (TES § 27, § 28, § 30). Laskee minuutti kerrallaan, joten
// keskiyön ylittävät vuorot jakautuvat oikein kummallekin päivälle (päivätyyppi klo 00.00 alkaen).
//
// Luokat (päällekkäisiä, kuten TyövuoroVelhon tulosteessa):
//  normaali  = päivätunnit klo 06–18 (kaikki päivätyypit)
//  ilta / yo = arki- ja lauantaipäivän ilta- (18–22) ja yötunnit (22–06)
//  la        = kaikki lauantain tunnit (ei § 30 -päivinä)
//  su        = sunnuntai-/pyhäpäivän kaikki tunnit; suIlta/suYo niiden ilta- ja yöosuus
//  erla      = erityislauantain kaikki tunnit; erlaIlta/erlaYo niiden ilta- ja yöosuus

import type { Hours, HourCategory } from '../lib/types'
import { dayInfo } from './holidays'

export interface ShiftTimes {
  date: string
  start: string
  end: string
  /** Poissaolo (esim. "S" = sairaus): lasketaan työaikaan (§ 29), ei vuorolisiä */
  absence?: string
  /** Hälytystyön korvaustunnit (§ 31) */
  callIn?: number
}

export interface ShiftSplit {
  hours: Hours
  total: number
  /** Päättyykö vuoro seuraavana päivänä */
  overnight: boolean
  /** Päivät, joihin vuoro osuu (esim. pyhäpäivän nimi näkymää varten) */
  days: { date: string; name?: string }[]
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const addDaysIso = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + n)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/** Vuoron kesto minuutteina. Loppu ≤ alku tarkoittaa, että vuoro päättyy seuraavana päivänä. */
export function shiftMinutes(start: string, end: string): number {
  const s = toMin(start)
  let e = toMin(end)
  if (e <= s) e += 24 * 60
  return e - s
}

export function splitShift({ date, start, end }: ShiftTimes): ShiftSplit {
  const s = toMin(start)
  const len = shiftMinutes(start, end)
  const minutes: Partial<Record<HourCategory, number>> = {}
  const add = (k: HourCategory) => (minutes[k] = (minutes[k] ?? 0) + 1)

  const infos = [dayInfo(date), dayInfo(addDaysIso(date, 1))]

  for (let i = 0; i < len; i++) {
    const abs = s + i
    const dayIdx = abs >= 1440 ? 1 : 0
    const tod = abs % 1440
    const info = infos[dayIdx]
    const evening = tod >= 18 * 60 && tod < 22 * 60
    const night = tod >= 22 * 60 || tod < 6 * 60

    if (!evening && !night) add('normaali')

    if (info.type === 'su' || (info.type === 'erla' && info.erlaOnSunday)) {
      add('su')
      if (evening) add('suIlta')
      if (night) add('suYo')
      if (info.type === 'erla') add('erla')
    } else if (info.type === 'erla') {
      add('erla')
      if (evening) add('erlaIlta')
      if (night) add('erlaYo')
    } else {
      if (info.type === 'la') add('la')
      if (evening) add('ilta')
      if (night) add('yo')
    }
  }

  const hours: Hours = {}
  for (const [k, v] of Object.entries(minutes)) hours[k as HourCategory] = v / 60

  const overnight = s + len > 1440
  const days = [{ date, name: infos[0].name }]
  if (overnight) days.push({ date: addDaysIso(date, 1), name: infos[1].name })

  return { hours, total: len / 60, overnight, days }
}
