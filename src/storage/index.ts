// Tallennuskerroksen julkinen rajapinta. Näkymät ja laskentaydin käyttävät vain näitä funktioita.

import { nextDay } from '../core/midnight'
import { liveQuery } from 'dexie'
import { db, type FileKind, type StoredFile, type StoredPayslip, type StoredShift } from './db'
import { PAYSLIP_PARSER_VERSION, type ParsedPayslip } from '../core/import/payslip'
import type { Profile, ShiftExtras } from '../lib/types'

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
  // Käsin muokattu ei ole enää tulosteen mukainen: tulostuspäivä pois
  await db.shifts.update(id, { ...clean(input), printed: undefined, updatedAt: now() })
}

export async function deleteShift(id: string): Promise<void> {
  await db.shifts.delete(id)
}

/** Muokkaa kahdessa osassa tallennettua yön yli -vuoroa (ks. core/midnight): jatko-osa pysyy seuraavan päivän osana. */
export async function updateJoinedShift(id: string, tailId: string, input: ShiftInput): Promise<void> {
  const { date, start, end, note } = input
  const continues = end < start && end !== '00:00'
  await db.transaction('rw', db.shifts, async () => {
    await updateShift(id, { date, start, end: continues ? '00:00' : end, note })
    if (continues) await db.shifts.update(tailId, { date: nextDay(date), start: '00:00', end, updatedAt: now() })
    else await db.shifts.delete(tailId)
  })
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
  add: (ShiftInput & ShiftExtras & { code?: string; absence?: string; source?: 'toteutunut' | 'suunniteltu'; printed?: string })[]
  /** Korvattavien (päällekkäisten) vuorojen id:t */
  remove: string[]
  /** Muuttumattomat vuorot, jotka uudempi tuloste vahvisti */
  confirm?: { id: string; printed: string }[]
  /** Tallennetaan tuodut PDF:t jakson tiedostoiksi */
  files?: { file: File; periodId: string; contentKey?: string; printed?: string }[]
}

/** Tallentaa tuonnin yhtenä transaktiona: joko kaikki tai ei mitään. */
export async function importShifts({ add, remove, confirm = [], files = [] }: ShiftImport): Promise<void> {
  const t = now()
  // Sama tuloste (sama sisältö) tallennetaan kerran, vaikka nimi olisi eri, esim. "tuloste (1).pdf".
  // Tiedostot luetaan ennen transaktiota: muu kuin Dexie-await transaktion sisällä päättäisi sen.
  const periodIds = [...new Set(files.map((f) => f.periodId))]
  const stored = await db.files.where('periodId').anyOf(periodIds).filter((f) => f.kind === 'shiftlist').toArray()
  const seen = new Set<string>()
  const byKey = new Map<string, StoredFile>()
  for (const f of stored) {
    seen.add(`${f.periodId}|${await fingerprint(f.blob)}`)
    const key = f.contentKey ?? (await printoutKeyOf(f.blob))
    if (key) {
      seen.add(`${f.periodId}|${key}`)
      byKey.set(`${f.periodId}|${key}`, f)
    }
  }
  const newFiles: typeof files = []
  // Sama sisältö tulostettuna uudelleen: talteen uudempi PDF, jotta tulosteiden järjestys säilyy
  const reprints: { id: string; blob: Blob; size: number; printed: string }[] = []
  for (const f of files) {
    const keys = [await fingerprint(f.file), ...(f.contentKey ? [f.contentKey] : [])].map((k) => `${f.periodId}|${k}`)
    const old = byKey.get(`${f.periodId}|${f.contentKey}`)
    if (old && f.printed && f.printed > (old.printed ?? '')) reprints.push({ id: old.id, blob: f.file, size: f.file.size, printed: f.printed })
    if (keys.some((k) => seen.has(k))) continue
    keys.forEach((k) => seen.add(k))
    newFiles.push(f)
  }
  await db.transaction('rw', db.shifts, db.files, async () => {
    await db.shifts.bulkDelete(remove)
    for (const c of confirm) await db.shifts.update(c.id, { printed: c.printed })
    for (const { id, ...changes } of reprints) await db.files.update(id, changes)
    await db.shifts.bulkAdd(
      add.map((s) => ({
        ...clean(s),
        ...(s.code ? { code: s.code } : {}),
        ...(s.absence ? { absence: s.absence } : {}),
        ...(s.callIn ? { callIn: s.callIn } : {}),
        ...(s.extension ? { extension: s.extension } : {}),
        ...(s.otSupplements?.length ? { otSupplements: $plain(s.otSupplements) } : {}),
        ...(s.planned ? { planned: $plain(s.planned) } : {}),
        ...(s.source === 'suunniteltu' ? { scheduled: true } : {}),
        ...(s.printed ? { printed: s.printed } : {}),
        source: 'velho' as const, id: newId(), createdAt: t, updatedAt: t,
      })),
    )
    // Tuloste jakson tiedostoksi (myös kun kaikki vuorot olivat jo tallessa)
    for (const f of newFiles) {
      const id = await addFile(f.file, 'shiftlist', f.periodId)
      if (f.contentKey) await db.files.update(id, { contentKey: f.contentKey, ...(f.printed ? { printed: f.printed } : {}) })
    }
  })
}

export interface RereadResult {
  /** Luetut tulosteet */
  files: number
  /** Tulosteet, joita ei saatu luettua */
  failed: number
  /** Poistetut saman sisällön kaksoiskappaleet */
  duplicates: number
  added: number
  replaced: number
  /** Poistetut suunnitellut vuorot, joita uusimmassa tulosteessa ei enää ole */
  removed: number
  updated: number
}

/**
 * Lukee tallennetut vuorotulosteet uudelleen nykyisellä jäsentimellä ja päivittää vuorot:
 * puuttuvat lisätään, poikkeavat päällekkäiset korvataan ja samojen aikojen vuoroihin päivitetään
 * koodi, poissaolo ja hälytystunnit. Saman sisällön kaksoiskappaleet poistetaan tiedostolistasta.
 */
export async function rereadShiftFiles(): Promise<RereadResult> {
  const result: RereadResult = { files: 0, failed: 0, duplicates: 0, added: 0, replaced: 0, removed: 0, updated: 0 }
  const stored = (await db.files.where('kind').equals('shiftlist').toArray()).sort((a, b) => a.addedAt.localeCompare(b.addedAt))
  if (!stored.length) return result
  const [{ pdfTextItems }, { parseVelho }, { importChanges, planShiftImport, printoutKey }] = await Promise.all([
    import('../core/import/pdfText'), import('../core/import/tyovuorovelho'), import('../core/import/batch'),
  ])
  const files: { id: string; name: string; parsed: ReturnType<typeof parseVelho>; key: string }[] = []
  const dupIds: string[] = []
  for (const f of stored) {
    try {
      const parsed = parseVelho(await pdfTextItems(await f.blob.arrayBuffer()))
      const key = printoutKey(parsed)
      const twin = files.findIndex((x) => x.key === key)
      if (twin >= 0 && (parsed.printed ?? '') > (files[twin].parsed.printed ?? '')) {
        dupIds.push(files[twin].id)
        files[twin] = { id: f.id, name: f.name, parsed, key }
      } else if (twin >= 0) dupIds.push(f.id)
      else files.push({ id: f.id, name: f.name, parsed, key })
    } catch {
      result.failed++
    }
  }
  result.files = files.length
  result.duplicates = dupIds.length
  if (!files.length) {
    await db.files.bulkDelete(dupIds)
    return result
  }
  const starts = files.map((f) => f.parsed.period.start).sort()
  const ends = files.map((f) => f.parsed.period.end).sort()
  const existing = await getShiftsBetween(shiftDay(starts[0], -1), shiftDay(ends.at(-1)!, 1))
  const rows = planShiftImport(files, existing)
  const chosen = rows.filter((r) => r.include)
  result.added = chosen.filter((r) => r.status === 'new').length
  result.replaced = chosen.filter((r) => r.status === 'overlap').length
  result.removed = chosen.filter((r) => r.status === 'removed').length

  // Samat ajat: päivitetään tiedot, jos jäsennin lukee ne nyt toisin
  const updates: { id: string; changes: Partial<StoredShift> }[] = []
  for (const r of rows.filter((x) => x.status === 'same')) {
    const e = existing.find((x) => x.date === r.date && x.start === r.start && x.end === r.end)
    if (!e) continue
    const want = { code: r.code || undefined, absence: r.absence, callIn: r.callIn, extension: r.extension, otSupplements: r.otSupplements?.length ? $plain(r.otSupplements) : undefined, planned: r.planned ? $plain(r.planned) : undefined, scheduled: e.scheduled || (r.source === 'suunniteltu' && !e.absence) || undefined }
    const differs = (Object.keys(want) as (keyof typeof want)[]).some((k) => JSON.stringify(e[k]) !== JSON.stringify(want[k]))
    if (differs) updates.push({ id: e.id, changes: { ...want, updatedAt: now() } })
  }
  result.updated = updates.length

  await importShifts(importChanges(rows, files, existing))
  await db.transaction('rw', db.shifts, db.files, async () => {
    for (const u of updates) await db.shifts.update(u.id, u.changes)
    for (const f of files) await db.files.update(f.id, { contentKey: f.key, ...(f.parsed.printed ? { printed: f.parsed.printed } : {}) })
    await db.files.bulkDelete(dupIds)
  })
  return result
}

function shiftDay(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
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
  // Laitekohtaiset valinnat (esim. kalenteritapahtuman nimi, voi sisältää nimen)
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('palkkatarkistin.')) localStorage.removeItem(k)
  } catch {
    /* ei localStoragea */
  }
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

/** Vanhan (ilman tunnistetta tallennetun) vuorotulosteen sisältötunniste luetaan PDF:stä */
async function printoutKeyOf(blob: Blob): Promise<string | undefined> {
  try {
    const [{ pdfTextItems }, { parseVelho }, { printoutKey }] = await Promise.all([
      import('../core/import/pdfText'), import('../core/import/tyovuorovelho'), import('../core/import/batch'),
    ])
    return printoutKey(parseVelho(await pdfTextItems(await blob.arrayBuffer())))
  } catch {
    return undefined
  }
}

/** Tiedoston sisällön tunniste (koko + FNV-1a), samojen tiedostojen tunnistamiseen nimestä riippumatta */
async function fingerprint(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193)
  return `${bytes.length}:${(h >>> 0).toString(16)}`
}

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
