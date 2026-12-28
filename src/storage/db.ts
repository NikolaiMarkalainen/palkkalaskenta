// Paikallinen tietokanta (IndexedDB, Dexie). Kaikki tiedot pysyvät tällä laitteella.
// Skeeman muutos: lisää uusi db.version(n) ja tarvittaessa .upgrade(): älä muuta vanhoja versioita.

import { Dexie, type EntityTable } from 'dexie'
import type { ShiftExtras } from '../lib/types'
import type { ParsedPayslip } from '../core/import/payslip'
import type { Profile } from '../lib/types'

export interface StoredShift extends ShiftExtras {
  id: string
  /** Vuoron alkupäivä YYYY-MM-DD */
  date: string
  /** HH:MM */
  start: string
  /** HH:MM; jos ≤ start, vuoro päättyy seuraavana päivänä */
  end: string
  note?: string
  /** Työvuorokoodi tuodusta tulosteesta (esim. 9HNI) */
  code?: string
  /** Poissaolo, esim. "S" = sairaus (ei vuorolisiä, lasketaan työaikaan) */
  absence?: string
  /** Tuotu "Suunnitellut työvuorot" -tulosteesta: työvuorolistan vuoro, korvautuu toteutuneella */
  scheduled?: boolean
  /** Uusimman tulosteen tulostuspäivä, jossa vuoro oli näillä ajoilla (vanhempi tuloste ei korvaa) */
  printed?: string
  /** Mistä vuoro tuli: käsin syötetty vai tuotu tulosteesta */
  source?: 'manual' | 'velho'
  createdAt: string
  updatedAt: string
}

export type FileKind = 'payslip' | 'shiftlist' | 'other'

export interface StoredFile {
  id: string
  kind: FileKind
  /** Vuorotulosteen tulostuspäivä */
  printed?: string
  name: string
  type: string
  size: number
  /** Palkanmaksujakso, johon tiedosto liittyy (esim. 2026-12-a) */
  periodId?: string
  addedAt: string
  blob: Blob
  /** Vuorotulosteen sisällön tunniste (jakso, vuorot, summat): sama tuloste eri tiedostona tunnistetaan */
  contentKey?: string
}

export interface StoredPayslip {
  id: string
  /** YYYY-MM-DD */
  payDate: string
  /** Laskelmasta luetut tiedot (ei henkilötietoja) */
  parsed: ParsedPayslip
  /** Alkuperäinen PDF files-taulussa */
  fileId?: string
  addedAt: string
  /** Jäsentimen versio, jolla parsed on luettu (puuttuu = 1) */
  parserVersion?: number
}

export interface SettingRow {
  key: 'profile'
  value: Profile
}

export const db = new Dexie('palkkatarkistin') as Dexie & {
  shifts: EntityTable<StoredShift, 'id'>
  files: EntityTable<StoredFile, 'id'>
  settings: EntityTable<SettingRow, 'key'>
  payslips: EntityTable<StoredPayslip, 'id'>
}

db.version(1).stores({
  shifts: 'id, date',
  files: 'id, kind, periodId, addedAt',
  settings: 'key',
})

// v2: luetut palkkalaskelmat
db.version(2).stores({
  payslips: 'id, payDate',
})
