// Vuorot kalenteritiedostoksi: iCalendar (.ics, RFC 5545) Google-, Apple- ja Outlook-kalentereihin
// sekä Google Calendarin CSV-tuontimuoto. Ajat Suomen aikaa (Europe/Helsinki); yön yli -vuoro päättyy seuraavana päivänä.
// UID = vuoron alkupäivä + järjestysnumero päivän sisällä (ei sovelluksen sisäinen id, joka vaihtuu, kun toteutunut
// korvaa suunnitellun), joten uudelleenvienti ei tee kaksoiskappaleita.

export interface CalendarShift {
  id: string
  date: string
  start: string
  end: string
  absence?: string
  code?: string
  note?: string
}

export interface ExportOptions {
  /** Peruutustiedosto: samat UID:t, METHOD:CANCEL ja STATUS:CANCELLED (Apple, Outlook; Google-tuonti ei poista) */
  cancel?: boolean
  /** Tapahtuman otsikko, esim. "Työvuoro" */
  title?: string
  /** Poissaolot (esim. sairaus) mukaan omalla otsikollaan; oletus pois */
  includeAbsences?: boolean
  /** Luontiaika (testit) */
  now?: Date
}

const ABSENCE: Record<string, string> = { S: 'Sairaus', K: 'Koulutus' }
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const endDate = (s: CalendarShift) => (s.end <= s.start ? addDays(s.date, 1) : s.date)

/** Vuorot, jotka viedään: koulutus on työtä, muut poissaolot vain pyydettäessä */
export function exportable(shifts: CalendarShift[], o: ExportOptions = {}): CalendarShift[] {
  return shifts
    .filter((s) => !s.absence || s.absence === 'K' || o.includeAbsences)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
}

function summary(s: CalendarShift, o: ExportOptions) {
  const base = o.title?.trim() || 'Työvuoro'
  if (s.absence) return `${base}: ${ABSENCE[s.absence] ?? s.absence}`
  return base
}

function description(s: CalendarShift) {
  return [`${s.start}–${s.end}`, s.code ? `Vuorokoodi ${s.code}` : '', s.note ?? '', 'Palkkatarkistin'].filter(Boolean).join('\n')
}

// --- iCalendar ---

const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const icsDate = (date: string, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`

/** Rivit taitetaan 75 tavuun (RFC 5545 3.1) */
function fold(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur)
      cur = ''
    }
    cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Helsinki',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:EEST',
  'DTSTART:19700329T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:EET',
  'DTSTART:19701025T040000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

export function toIcs(shifts: CalendarShift[], o: ExportOptions = {}): string {
  const stamp = (o.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Palkkatarkistin//Vuorot//FI', 'CALSCALE:GREGORIAN', `METHOD:${o.cancel ? 'CANCEL' : 'PUBLISH'}`, 'X-WR-TIMEZONE:Europe/Helsinki', ...VTIMEZONE]
  const nth = new Map<string, number>()
  for (const s of exportable(shifts, o)) {
    const n = (nth.get(s.date) ?? 0) + 1
    nth.set(s.date, n)
    lines.push(
      'BEGIN:VEVENT',
      `UID:vuoro-${s.date}-${n}@palkkatarkistin`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Helsinki:${icsDate(s.date, s.start)}`,
      `DTEND;TZID=Europe/Helsinki:${icsDate(endDate(s), s.end)}`,
      `SUMMARY:${esc(summary(s, o))}`,
      `DESCRIPTION:${esc(description(s))}`,
      'TRANSP:OPAQUE',
      ...(o.cancel ? ['STATUS:CANCELLED', 'SEQUENCE:1'] : []),
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

// --- Google Calendar CSV ---

const csvCell = (t: string) => (/[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t)
const usDate = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`
function usTime(t: string) {
  const h = Number(t.slice(0, 2))
  return `${h % 12 === 0 ? 12 : h % 12}:${t.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`
}

/** Google Calendarin CSV (Subject, Start Date, Start Time, End Date, End Time, …); ajat kalenterin aikavyöhykkeellä */
export function toGoogleCsv(shifts: CalendarShift[], o: ExportOptions = {}): string {
  const rows = [['Subject', 'Start Date', 'Start Time', 'End Date', 'End Time', 'All Day Event', 'Description', 'Private']]
  for (const s of exportable(shifts, o)) {
    rows.push([summary(s, o), usDate(s.date), usTime(s.start), usDate(endDate(s)), usTime(s.end), 'False', description(s), 'True'])
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
