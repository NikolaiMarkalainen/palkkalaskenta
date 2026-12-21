// Tallennuskerroksen julkinen rajapinta. Näkymät ja laskentaydin käyttävät vain näitä funktioita.

import { liveQuery } from 'dexie'
import { db, type FileKind, type StoredFile, type StoredPayslip, type StoredShift } from './db'
import { PAYSLIP_PARSER_VERSION, type ParsedPayslip } from '../core/import/payslip'
import type { Profile } from '../lib/types'

export type { StoredShift, StoredFile, StoredPayslip, FileKind }

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

// ---------- Palkkaperusteet ----------

export const defaultProfile: Profile = {
  payType: 'tunti',
  region: 'paakaupunkiseutu',
  level: 'II',
  step: 'perus',
  personalPart: 0,
  trainingBonus: false,
  payRhythm: '2xkk',
  periodAnchor: '2025-12-01',
  extras: [],
  contractHours: undefined,
  overtimeLimit: 120,
}

export async function getProfile(): Promise<Profile> {
  const row = await db.settings.get('profile')
  return { ...defaultProfile, ...row?.value, extras: row?.value?.extras ?? [] }
}

export async function saveProfile(profile: Profile): Promise<void> {
  await db.settings.put({ key: 'profile', value: $plain(profile) })
}

export const profileQuery = () => liveQuery(getProfile)

// ---------- Vuorot ----------

export type ShiftInput = Pick<StoredShift, 'date' | 'start' | 'end' | 'note'>

export async function addShift(input: ShiftInput): Promise<string> {
  const id = newId()
  await db.shifts.add({ ...clean(input), source: 'manual', id, createdAt: now(), updatedAt: now() })
  return id
}

export async function updateShift(id: string, input: ShiftInput): Promise<void> {
  await db.shifts.update(id, { ...clean(input), updatedAt: now() })
}

export async function deleteShift(id: string): Promise<void> {
  await db.shifts.delete(id)
}

/** Vuorot alkupäivän mukaan välillä [from, to] (molemmat mukaan lukien), aikajärjestyksessä. */
export function shiftsBetween(from: string, to: string) {
  return liveQuery(async () => {
    const rows = await db.shifts.where('date').between(from, to, true, true).toArray()
    return rows.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  })
}

/** Kertahaku (ei reaktiivinen), esim. tuonnin päällekkäisyystarkistukseen. */
export async function getShiftsBetween(from: string, to: string): Promise<StoredShift[]> {
  return db.shifts.where('date').between(from, to, true, true).toArray()
}

export interface ShiftImport {
  add: (ShiftInput & { code?: string; absence?: string; callIn?: number })[]
  /** Korvattavien (päällekkäisten) vuorojen id:t */
  remove: string[]
  /** Tallennetaan tuodut PDF:t jakson tiedostoiksi */
  files?: { file: File; periodId: string }[]
}

/** Tallentaa tuonnin yhtenä transaktiona: joko kaikki tai ei mitään. */
export async function importShifts({ add, remove, files = [] }: ShiftImport): Promise<void> {
  const t = now()
  await db.transaction('rw', db.shifts, db.files, async () => {
    await db.shifts.bulkDelete(remove)
    await db.shifts.bulkAdd(
      add.map((s) => ({
        ...clean(s),
        ...(s.code ? { code: s.code } : {}),
        ...(s.absence ? { absence: s.absence } : {}),
        ...(s.callIn ? { callIn: s.callIn } : {}),
        source: 'velho' as const, id: newId(), createdAt: t, updatedAt: t,
      })),
    )
    // Tuloste jakson tiedostoksi (myös kun kaikki vuorot olivat jo tallessa); samaa tiedostoa ei tallenneta kahdesti
    for (const f of files) {
      const existing = await db.files.where('periodId').equals(f.periodId).toArray()
      if (existing.some((e) => e.kind === 'shiftlist' && e.name === f.file.name && e.size === f.file.size)) continue
      await addFile(f.file, 'shiftlist', f.periodId)
    }
  })
}

export const allShiftDates = () =>
  liveQuery(async () => (await db.shifts.orderBy('date').keys()) as string[])

function clean(i: ShiftInput): ShiftInput {
  const note = i.note?.trim()
  return { date: i.date, start: i.start, end: i.end, ...(note ? { note } : {}) }
}

// ---------- Tiedostot (PDF:t) ----------

export async function addFile(file: File, kind: FileKind, periodId?: string): Promise<string> {
  const id = newId()
  await db.files.add({
    id,
    kind,
    name: file.name,
    type: file.type || 'application/pdf',
    size: file.size,
    periodId,
    addedAt: now(),
    blob: file,
  })
  return id
}

export async function deleteFile(id: string): Promise<void> {
  await db.files.delete(id)
}

export function filesFor(periodId: string, kind?: FileKind) {
  return liveQuery(async () => {
    const rows = await db.files.where('periodId').equals(periodId).toArray()
    return rows.filter((f) => !kind || f.kind === kind).sort((a, b) => b.addedAt.localeCompare(a.addedAt))
  })
}

export async function openFile(id: string): Promise<void> {
  const f = await db.files.get(id)
  if (!f) return
  const url = URL.createObjectURL(f.blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Lataa tallennetun tiedoston laitteelle alkuperäisellä nimellä */
export async function downloadFile(id: string): Promise<void> {
  const f = await db.files.get(id)
  if (!f) return
  const url = URL.createObjectURL(f.blob)
  const a = document.createElement('a')
  a.href = url
  a.download = f.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Tiedostojen tiedot (ilman sisältöä) tunnisteiden tai jaksojen mukaan */
export function fileInfoQuery(ids: string[], periodIds: string[], kind?: FileKind) {
  return liveQuery(async () => {
    const byId = ids.length ? (await db.files.bulkGet(ids)).filter((f): f is NonNullable<typeof f> => !!f) : []
    const byPeriod = periodIds.length ? await db.files.where('periodId').anyOf(periodIds).toArray() : []
    const seen = new Set<string>()
    return [...byId, ...byPeriod.filter((f) => !kind || f.kind === kind)]
      .filter((f) => !seen.has(f.id) && seen.add(f.id))
      .map(({ blob: _b, ...meta }) => meta)
  })
}

// ---------- Palkkalaskelmat ----------

/** Tallentaa luetun laskelman ja sen PDF:n. Sama maksupäivä korvaa aiemman laskelman. */
export async function savePayslip(parsed: ParsedPayslip, file?: File, periodId?: string): Promise<string> {
  const id = newId()
  await db.transaction('rw', db.payslips, db.files, async () => {
    const old = await db.payslips.where('payDate').equals(parsed.payDate).toArray()
    for (const o of old) if (o.fileId) await db.files.delete(o.fileId)
    await db.payslips.bulkDelete(old.map((o) => o.id))
    const fileId = file ? await addFile(file, 'payslip', periodId) : undefined
    await db.payslips.add({ id, payDate: parsed.payDate, parsed: $plain(parsed), ...(fileId ? { fileId } : {}), addedAt: now(), parserVersion: PAYSLIP_PARSER_VERSION })
  })
  return id
}

export async function deletePayslip(id: string): Promise<void> {
  await db.transaction('rw', db.payslips, db.files, async () => {
    const p = await db.payslips.get(id)
    if (p?.fileId) await db.files.delete(p.fileId)
    await db.payslips.delete(id)
  })
}

export async function getPayslip(id: string): Promise<StoredPayslip | undefined> {
  return db.payslips.get(id)
}

/**
 * Lukee vanhemmalla jäsentimellä tallennetut laskelmat uudelleen alkuperäisestä PDF:stä
 * (esim. kun jäsennys oppi verokortin kertymän ja vuoden alun kertymän). Virheellinen PDF jätetään ennalleen.
 */
export async function refreshPayslips(): Promise<number> {
  const stale = (await db.payslips.toArray()).filter((p) => (p.parserVersion ?? 1) < PAYSLIP_PARSER_VERSION && p.fileId)
  if (!stale.length) return 0
  const [{ pdfTextItems }, { parsePayslip }] = await Promise.all([import('../core/import/pdfText'), import('../core/import/payslip')])
  let n = 0
  for (const p of stale) {
    const f = await db.files.get(p.fileId!)
    if (!f) continue
    try {
      const parsed = parsePayslip(await pdfTextItems(await f.blob.arrayBuffer()))
      if (parsed.payDate !== p.payDate) continue
      await db.payslips.update(p.id, { parsed: $plain(parsed), parserVersion: PAYSLIP_PARSER_VERSION })
      n++
    } catch {
      // jätetään vanha jäsennys
    }
  }
  return n
}

/** Laskelmat uusin ensin */
export const payslipsQuery = () => liveQuery(async () => (await db.payslips.orderBy('payDate').reverse().toArray()) as StoredPayslip[])

// ---------- Selaimen tallennustila ----------

export interface StorageStatus {
  persisted: boolean
  supported: boolean
  usage?: number
  quota?: number
}

export async function storageStatus(): Promise<StorageStatus> {
  const s = navigator.storage
  if (!s?.persisted) return { persisted: false, supported: false }
  const [persisted, est] = await Promise.all([s.persisted(), s.estimate?.() ?? Promise.resolve(undefined)])
  return { persisted, supported: true, usage: est?.usage, quota: est?.quota }
}

/** Pyytää selainta olemaan poistamatta tietoja automaattisesti. */
export async function requestPersistence(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false
}

// ---------- Varmuuskopio ----------

const BACKUP_FORMAT = 'palkkatarkistin-backup'
const BACKUP_VERSION = 2

interface BackupFile extends Omit<StoredFile, 'blob'> {
  data: string // base64
}

interface Backup {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  profile: Profile
  shifts: StoredShift[]
  files: BackupFile[]
  /** v2 alkaen */
  payslips?: StoredPayslip[]
}

export async function exportBackup(): Promise<Blob> {
  const [profile, shifts, files, payslips] = await Promise.all([getProfile(), db.shifts.toArray(), db.files.toArray(), db.payslips.toArray()])
  const backup: Backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now(),
    profile,
    shifts,
    payslips,
    files: await Promise.all(
      files.map(async ({ blob, ...meta }) => ({ ...meta, data: await blobToBase64(blob) })),
    ),
  }
  return new Blob([JSON.stringify(backup)], { type: 'application/json' })
}

export interface ImportResult {
  shifts: number
  files: number
  payslips: number
}

/** Korvaa kaikki nykyiset tiedot varmuuskopion sisällöllä. */
export async function importBackup(file: File): Promise<ImportResult> {
  let backup: Backup
  try {
    backup = JSON.parse(await file.text())
  } catch {
    throw new Error('Tiedosto ei ole kelvollinen varmuuskopio.')
  }
  if (backup?.format !== BACKUP_FORMAT || !Array.isArray(backup.shifts) || !Array.isArray(backup.files)) {
    throw new Error('Tiedosto ei ole Palkkatarkistimen varmuuskopio.')
  }
  if (backup.version > BACKUP_VERSION) {
    throw new Error('Varmuuskopio on tehty uudemmalla sovellusversiolla. Päivitä sovellus.')
  }
  const files: StoredFile[] = backup.files.map(({ data, ...meta }) => ({
    ...meta,
    blob: base64ToBlob(data, meta.type),
  }))
  const payslips = Array.isArray(backup.payslips) ? backup.payslips : []
  await db.transaction('rw', [db.shifts, db.files, db.settings, db.payslips], async () => {
    await Promise.all([db.shifts.clear(), db.files.clear(), db.settings.clear(), db.payslips.clear()])
    await db.shifts.bulkAdd(backup.shifts)
    await db.payslips.bulkAdd(payslips)
    await db.files.bulkAdd(files)
    await db.settings.put({ key: 'profile', value: { ...defaultProfile, ...backup.profile } })
  })
  return { shifts: backup.shifts.length, files: files.length, payslips: payslips.length }
}

export async function clearAll(): Promise<void> {
  await db.transaction('rw', [db.shifts, db.files, db.settings, db.payslips], async () => {
    await Promise.all([db.shifts.clear(), db.files.clear(), db.settings.clear(), db.payslips.clear()])
  })
}

/** Poistaa kaikki vuorot ja vuorotulosteet. Laskelmat, muut tiedostot ja asetukset säilyvät. */
export async function clearShifts(): Promise<{ shifts: number; files: number }> {
  return db.transaction('rw', [db.shifts, db.files], async () => {
    const shifts = await db.shifts.count()
    const files = await db.files.where('kind').equals('shiftlist').delete()
    await db.shifts.clear()
    return { shifts, files }
  })
}

export const countsQuery = () =>
  liveQuery(async () => ({ shifts: await db.shifts.count(), files: await db.files.count(), payslips: await db.payslips.count() }))

// ---------- Apurit ----------

/** Svelten $state-proxy → tavallinen olio (IndexedDB ei osaa tallentaa proxyja). */
function $plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v))
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
