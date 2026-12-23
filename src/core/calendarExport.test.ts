// Kalenterivienti. Keksitty data.
import { describe, expect, it } from 'vitest'
import { exportable, toGoogleCsv, toIcs } from './calendarExport'

const now = new Date('2027-01-02T10:00:00Z')
const shifts = [
  { id: 'b', date: '2027-01-05', start: '16:00', end: '00:15', code: '9HNI' },
  { id: 'a', date: '2027-01-04', start: '08:00', end: '16:00' },
  { id: 'c', date: '2027-01-06', start: '08:00', end: '16:00', absence: 'S' },
  { id: 'd', date: '2027-01-07', start: '08:15', end: '16:15', absence: 'K' },
]

describe('kalenterivienti', () => {
  it('sairaus pois oletuksena, koulutus mukana, aikajärjestys', () => {
    expect(exportable(shifts).map((s) => s.id)).toEqual(['a', 'b', 'd'])
    expect(exportable(shifts, { includeAbsences: true }).map((s) => s.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('ics: Helsingin aika, yön yli -vuoro päättyy seuraavana päivänä, pysyvä UID, CRLF', () => {
    const ics = toIcs(shifts, { now })
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('UID:vuoro-2027-01-05-1@palkkatarkistin\r\n')
    expect(ics).toContain('DTSTART;TZID=Europe/Helsinki:20270105T160000\r\nDTEND;TZID=Europe/Helsinki:20270106T001500')
    expect(ics).toContain('SUMMARY:Työvuoro: Koulutus')
    expect(ics).toContain('DESCRIPTION:16:00–00:15\\nVuorokoodi 9HNI\\nPalkkatarkistin')
    expect(ics).toContain('DTSTAMP:20270102T100000Z')
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
  })
  it('peruutustiedosto: samat UID:t, CANCEL', () => {
    const ics = toIcs(shifts, { now, cancel: true })
    expect(ics).toContain('METHOD:CANCEL')
    expect(ics).toContain('UID:vuoro-2027-01-04-1@palkkatarkistin\r\n')
    expect(ics.match(/STATUS:CANCELLED/g)).toHaveLength(3)
    expect(toIcs(shifts, { now })).not.toContain('CANCELLED')
  })
  it('UID ei riipu sovelluksen id:stä; saman päivän toinen vuoro saa oman', () => {
    const a = toIcs([{ id: 'x1', date: '2027-01-04', start: '08:00', end: '12:00' }], { now })
    const b = toIcs([{ id: 'x2', date: '2027-01-04', start: '08:00', end: '13:00' }, { id: 'x3', date: '2027-01-04', start: '18:00', end: '22:00' }], { now })
    expect(a).toContain('UID:vuoro-2027-01-04-1@')
    expect(b).toContain('UID:vuoro-2027-01-04-1@')
    expect(b).toContain('UID:vuoro-2027-01-04-2@')
  })
  it('oma otsikko, erikoismerkit escapetaan', () => {
    expect(toIcs([shifts[1]], { now, title: 'Vartija; yö, ilta' })).toContain('SUMMARY:Vartija\\; yö\\, ilta')
  })
  it('Google CSV: US-päivämäärät ja AM/PM, yön yli', () => {
    const csv = toGoogleCsv(shifts).split('\r\n')
    expect(csv[0]).toBe('Subject,Start Date,Start Time,End Date,End Time,All Day Event,Description,Private')
    expect(csv[2]).toMatch(/^Työvuoro,01\/05\/2027,4:00 PM,01\/06\/2027,12:15 AM,False,"16:00–00:15\nVuorokoodi 9HNI/)
  })
})
