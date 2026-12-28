// Tallennuskerros IndexedDB:n muistitoteutuksella (fake-indexeddb).
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ParsedPayslip } from '../core/import/payslip'
import { db } from './db'
import {
  addShift, clearAll, clearShifts, defaultProfile, deletePayslip, deleteShift, exportBackup, getPayslip, getProfile,
  addFile, getShiftsBetween, importBackup, importShifts, saveProfile, savePayslip, updateShift,
} from './index'

const slip = (payDate: string, gross = 100): ParsedPayslip => ({
  payDate, lines: [{ code: '11005', label: 'Tasopalkka', kind: 'tuntipalkka', qty: 10, rate: 10, total: gross }], gross, net: gross * 0.8,
})
const pdf = (name = 'a.pdf', text = '%PDF-1.4 test') => new File([text], name, { type: 'application/pdf' })

beforeEach(() => clearAll())

describe('profiili', () => {
  it('oletus ja tallennus', async () => {
    expect(await getProfile()).toEqual(defaultProfile)
    await saveProfile({ ...defaultProfile, level: 'IV', extras: [{ id: 'x', name: 'Vaatehuolto', amount: 25, frequency: 'joka' }] })
    const p = await getProfile()
    expect(p.level).toBe('IV')
    expect(p.extras[0].name).toBe('Vaatehuolto')
  })
  it('vanha profiili ilman extras-kenttää saa tyhjän listan', async () => {
    const { extras: _e, ...old } = defaultProfile
    await db.settings.put({ key: 'profile', value: old as typeof defaultProfile })
    expect((await getProfile()).extras).toEqual([])
  })
})

describe('vuorot', () => {
  it('lisäys, muokkaus, poisto ja aikavälihaku', async () => {
    const a = await addShift({ date: '2027-03-02', start: '08:00', end: '16:00', note: '  ' })
    await addShift({ date: '2027-03-01', start: '14:00', end: '22:00' })
    await addShift({ date: '2027-04-01', start: '14:00', end: '22:00' })
    let rows = await getShiftsBetween('2027-03-01', '2027-03-31')
    expect(rows.map((r) => r.date).sort()).toEqual(['2027-03-01', '2027-03-02'])
    expect(rows.find((r) => r.id === a)?.note).toBeUndefined() // tyhjä muistiinpano siivotaan
    expect(rows[0].source).toBe('manual')
    await updateShift(a, { date: '2027-03-03', start: '06:00', end: '14:00' })
    rows = await getShiftsBetween('2027-03-03', '2027-03-03')
    expect(rows.map((r) => r.start)).toEqual(['06:00'])
    await deleteShift(a)
    expect(await getShiftsBetween('2027-03-03', '2027-03-03')).toEqual([])
  })

  it('tuonti korvaa päällekkäiset ja tallentaa PDF:n samassa transaktiossa', async () => {
    const old = await addShift({ date: '2027-03-05', start: '14:00', end: '22:00' })
    await importShifts({
      add: [{ date: '2027-03-05', start: '14:30', end: '00:20', code: '9HNI' }, { date: '2027-03-06', start: '14:30', end: '00:20', code: '9HNI' }],
      remove: [old],
      files: [{ file: pdf('vuorot.pdf'), periodId: '2027-03-a' }],
    })
    const rows = await getShiftsBetween('2027-03-01', '2027-03-31')
    expect(rows.map((r) => [r.date, r.start, r.code, r.source])).toEqual([
      ['2027-03-05', '14:30', '9HNI', 'velho'],
      ['2027-03-06', '14:30', '9HNI', 'velho'],
    ])
    expect((await db.files.toArray()).map((f) => [f.name, f.kind, f.periodId])).toEqual([['vuorot.pdf', 'shiftlist', '2027-03-a']])
  })

  it('tuloste tallentuu jakson tiedostoksi, vaikka uusia vuoroja ei ole; sama tiedosto vain kerran', async () => {
    await importShifts({ add: [], remove: [], files: [{ file: pdf('vuorot.pdf'), periodId: '2027-03-a' }] })
    await importShifts({ add: [], remove: [], files: [{ file: pdf('vuorot.pdf'), periodId: '2027-03-a' }, { file: pdf('toinen.pdf'), periodId: '2027-03-b' }] })
    expect((await db.files.toArray()).map((f) => [f.name, f.periodId]).sort()).toEqual([['toinen.pdf', '2027-03-b'], ['vuorot.pdf', '2027-03-a']])
  })

  it('poissaolo ja hälytys tallentuvat vuorolle', async () => {
    await importShifts({ add: [{ date: '2027-03-05', start: '04:55', end: '14:30', code: '2KPA', absence: 'S', callIn: 2 }], remove: [] })
    expect((await getShiftsBetween('2027-03-05', '2027-03-05'))[0]).toMatchObject({ absence: 'S', callIn: 2 })
  })

  it('epäonnistunut tuonti ei muuta mitään', async () => {
    const keep = await addShift({ date: '2027-03-05', start: '14:00', end: '22:00' })
    const dupId = (await db.shifts.get(keep))!
    await expect(
      db.transaction('rw', db.shifts, async () => {
        await db.shifts.delete(keep)
        await db.shifts.add(dupId)
        await db.shifts.add(dupId) // sama avain → virhe
      }),
    ).rejects.toThrow()
    expect((await getShiftsBetween('2027-03-05', '2027-03-05')).length).toBe(1)
  })
})

describe('palkkalaskelmat', () => {
  it('tallennus PDF:n kanssa, sama maksupäivä korvaa, poisto poistaa PDF:n', async () => {
    const a = await savePayslip(slip('2027-03-31', 100), pdf('maalis.pdf'), '2027-03-a')
    expect((await getPayslip(a))?.parsed.gross).toBe(100)
    expect(await db.files.count()).toBe(1)

    const b = await savePayslip(slip('2027-03-31', 120), pdf('maalis-korjattu.pdf'), '2027-03-a')
    expect(await getPayslip(a)).toBeUndefined()
    expect(await db.payslips.count()).toBe(1)
    expect((await db.files.toArray()).map((f) => f.name)).toEqual(['maalis-korjattu.pdf'])

    await savePayslip(slip('2027-04-15', 80))
    expect(await db.payslips.count()).toBe(2)

    await deletePayslip(b)
    expect(await db.payslips.count()).toBe(1)
    expect(await db.files.count()).toBe(0)
  })
})

describe('varmuuskopio', () => {
  it('vienti ja tuonti säilyttävät kaiken, myös PDF:n tavut', async () => {
    await saveProfile({ ...defaultProfile, level: 'IV', extras: [{ id: 'x', name: 'Lisä', amount: 50, frequency: 'kk1' }] })
    await addShift({ date: '2027-03-02', start: '08:00', end: '16:00', note: 'testi' })
    await savePayslip(slip('2027-03-31'), pdf('l.pdf', '%PDF-1.4 ÄÖ bytes'), '2027-03-a')
    const blob = await exportBackup()
    const json = JSON.parse(await blob.text())
    expect(json.version).toBe(2)

    await clearAll()
    expect(await db.shifts.count()).toBe(0)

    const r = await importBackup(new File([blob], 'b.json'))
    expect(r).toEqual({ shifts: 1, files: 1, payslips: 1 })
    expect((await getProfile()).extras[0].amount).toBe(50)
    const f = (await db.files.toArray())[0]
    expect(await f.blob.text()).toBe('%PDF-1.4 ÄÖ bytes')
    const p = (await db.payslips.toArray())[0]
    expect(p.fileId).toBe(f.id)
  })

  it('v1-varmuuskopio (ei laskelmia) kelpaa', async () => {
    const v1 = { format: 'palkkatarkistin-backup', version: 1, exportedAt: '', profile: defaultProfile, shifts: [], files: [] }
    expect(await importBackup(new File([JSON.stringify(v1)], 'v1.json'))).toEqual({ shifts: 0, files: 0, payslips: 0 })
  })

  it.each([
    ['ei JSONia', 'hello', /kelvollinen/],
    ['väärä muoto', JSON.stringify({ format: 'muu' }), /Palkkatarkistimen/],
    ['uudempi versio', JSON.stringify({ format: 'palkkatarkistin-backup', version: 99, shifts: [], files: [] }), /uudemmalla/],
  ])('hylkää: %s', async (_n, text, err) => {
    await addShift({ date: '2027-03-02', start: '08:00', end: '16:00' })
    await expect(importBackup(new File([text], 'x.json'))).rejects.toThrow(err)
    expect(await db.shifts.count()).toBe(1) // ei muutoksia
  })
})

describe('laskelmien uudelleenluku', async () => {
  const { refreshPayslips } = await import('./index')
  it('ilman PDF:ää tai uudella versiolla ei tehdä mitään', async () => {
    await savePayslip(slip('2027-03-15'))
    expect(await refreshPayslips()).toBe(0)
    const id = (await db.payslips.toArray())[0].id
    await db.payslips.update(id, { parserVersion: undefined })
    expect(await refreshPayslips()).toBe(0) // ei fileId:tä
  })
  it('rikkinäinen PDF jättää vanhan jäsennyksen', async () => {
    await savePayslip(slip('2027-03-15', 123), pdf('l.pdf'))
    const p = (await db.payslips.toArray())[0]
    await db.payslips.update(p.id, { parserVersion: 1 })
    expect(await refreshPayslips()).toBe(0)
    expect((await db.payslips.get(p.id))?.parsed.gross).toBe(123)
  })
})

describe('kaikkien vuorojen poisto', () => {
  it('poistaa vuorot ja vuorotulosteet, laskelmat ja asetukset säilyvät', async () => {
    await addShift({ date: '2027-03-02', start: '08:00', end: '16:00' })
    await addShift({ date: '2027-03-03', start: '08:00', end: '16:00' })
    await addFile(pdf('velho.pdf'), 'shiftlist', '2027-03-a')
    await savePayslip(slip('2027-03-15'), pdf('l.pdf'))
    await saveProfile({ ...defaultProfile, kta: 20 })
    expect(await clearShifts()).toEqual({ shifts: 2, files: 1 })
    expect(await db.shifts.count()).toBe(0)
    expect(await db.payslips.count()).toBe(1)
    expect((await db.files.toArray()).map((f) => f.kind)).toEqual(['payslip'])
    expect((await getProfile()).kta).toBe(20)
  })
})

describe('vuorotulosteen kaksoiskappaleet', () => {
  it('uusi lista: poisto, vahvistus ja uudelleen tulostettu sama lista', async () => {
    const pdf2 = (x: string) => new File([x], 'lista.pdf', { type: 'application/pdf' })
    await importShifts({
      add: [{ date: '2031-03-05', start: '08:00', end: '16:00', source: 'suunniteltu', printed: '2031-03-01' }, { date: '2031-03-06', start: '08:00', end: '16:00', source: 'suunniteltu', printed: '2031-03-01' }],
      remove: [], files: [{ file: pdf2('%PDF 1'), periodId: '2031-03-a', contentKey: 'L', printed: '2031-03-01' }],
    })
    const [x, y] = (await getShiftsBetween('2031-03-05', '2031-03-06')).sort((p, q) => p.date.localeCompare(q.date))
    await importShifts({ add: [], remove: [y.id], confirm: [{ id: x.id, printed: '2031-03-04' }], files: [{ file: pdf2('%PDF 22'), periodId: '2031-03-a', contentKey: 'L', printed: '2031-03-04' }] })
    expect(await getShiftsBetween('2031-03-05', '2031-03-06')).toMatchObject([{ id: x.id, printed: '2031-03-04', scheduled: true }])
    const stored = await db.files.where('periodId').equals('2031-03-a').toArray()
    expect(stored).toMatchObject([{ printed: '2031-03-04', size: 7 }])
    await updateShift(x.id, { date: '2031-03-05', start: '09:00', end: '16:00' })
    expect((await getShiftsBetween('2031-03-05', '2031-03-05'))[0].printed).toBeUndefined()
  })
  it('sama sisältö eri nimellä ja eri tavuilla tallennetaan jaksoon kerran; toiseen jaksoon erikseen', async () => {
    const f = (name: string, text: string) => new File([text], name, { type: 'application/pdf' })
    await importShifts({ add: [], remove: [], files: [{ file: f('tuloste.pdf', '%PDF a'), periodId: '2027-03-a', contentKey: 'K1' }] })
    await importShifts({ add: [], remove: [], files: [{ file: f('tuloste (1).pdf', '%PDF a, eri aikaleima'), periodId: '2027-03-a', contentKey: 'K1' }] })
    await importShifts({ add: [], remove: [], files: [{ file: f('tuloste (2).pdf', '%PDF a'), periodId: '2027-03-a' }] }) // samat tavut, ei avainta
    await importShifts({ add: [], remove: [], files: [{ file: f('muu.pdf', '%PDF a'), periodId: '2027-03-b', contentKey: 'K1' }] })
    const files = (await db.files.toArray()).map((x) => [x.name, x.periodId, x.contentKey]).sort()
    expect(files).toEqual([['muu.pdf', '2027-03-b', 'K1'], ['tuloste.pdf', '2027-03-a', 'K1']])
  })
})
