// Odotettu palkka vuoroista TES:n mukaan (deterministinen, ei arvailua).
//
// Säännöt ja niiden varmuus:
//  - Perustuntipalkka = tasopalkka (€/h) + henkilökohtainen osa (§ 25).                      varma
//  - Ilta 18–22, yö 22–06, lauantai 00–24 euromääräisinä lisinä (§ 27, § 28).               varma
//  - Sunnuntai/pyhä +100 %, erityislauantai +50 % perustuntipalkasta (§ 30).                varma
//  - Sunnuntain ilta-/yölisä maksetaan kaksinkertaisena (työnantajan käytäntö, laskelmasta). vahvistettu
//  - Erityislauantain ilta-/yölisä ×1,5 (oletus samasta käytännöstä).                        oletus
//  - Ylityö: viikkotunnit ma–su yli 40 h → perusosa + 50 % (laskelman "Ylityö 50 % vko").     oletus
//  - § 10: vuoro alkaa/päättyy klo 24–06 → ½ KTA lähimpään sallittuun aikaan,
//    ellei paikallisesti ole sovittu toisin.                                                 mahdollinen saatava

import { isTraining } from '../lib/absence'
import { missedLongWeekends, type MissedLongWeekend } from './longWeekend'
import type { Profile } from '../lib/types'
import type { LineKind } from './import/payslip'
import { levelPay, supplements, TRAINING_BONUS_EUR_H } from './rates'
import { shiftMinutes, splitShift, type ShiftTimes } from './shiftHours'

export type Certainty = 'varma' | 'vahvistettu' | 'oletus'

export interface ExpectedLine {
  kind: LineKind
  label: string
  /** Tunnit */
  qty: number
  /** €/h laskelman A-HINTA-sarakkeen tapaan (lisä tai perustuntipalkka) */
  rate: number
  /** Kerroin hinnan päälle (esim. 0,5 = 50 % korotus, 2 = tupla sunnuntailisä) */
  factor: number
  total: number
  ref: string
  certainty: Certainty
  /** Käyttäjän oma lisäerä */
  extra?: { id: string; code?: string }
}

export interface Section10Item {
  date: string
  /** Kumpi pää vuorosta osui klo 24–06 */
  edge: 'alku' | 'loppu'
  time: string
  /** Tunnit lähimpään sallittuun aikaan (06:00 tai 24:00) */
  hours: number
}

export interface OvertimeWeek {
  /** Viikon maanantai */
  week: string
  hours: number
  overtime: number
}

export interface ExpectedPay {
  lines: ExpectedLine[]
  /** Tehdyt tunnit yhteensä */
  hours: number
  /** Brutto (vain varmat, vahvistetut ja oletussäännöt; ei § 10 -korvausta) */
  gross: number
  hourlyRate: number
  overtimeWeeks: OvertimeWeek[]
  /** Kolmiviikkoisjaksot (3 vk -sääntö) */
  overtimePeriods: OvertimePeriod[]
  section10: Section10Item[]
  /** § 10 -korvaus (½ KTA × tunnit), jos KTA tiedossa */
  section10Amount?: number
  /** Tunnit, kun jokainen vuoro pyöristetään ensin 2 desimaaliin (palkanlaskennan tapa) */
  hoursRounded: number
  /** Poissaolotunnit (esim. sairaus) perusjaksolla */
  absenceHours: number
  /** TES § 36:n mukaan tähän maksuun kuuluvat, mutta myöhemmin maksettavat jaksot (ks. schedule.tesDue) */
  overtimeDueHere: OvertimePeriod[]
  /** Ylityön tuntipalkka */
  overtimeRate: number
  /** § 31 -pidennykset suunniteltuun vuoroon verrattuna */
  extensions: ExtensionCheck[]
  /** Karenssipäivien palkattomat sairaustunnit (§ 41) */
  karenssi: { date: string; hours: number }[]
  /** Karenssipäivät, jotka on asetettu maksettaviksi (poikkeus), tämän maksun sairaustunnein */
  karenssiWaived: { date: string; hours: number }[]
  /** § 16: toteutumatta jäänyt pitkä viikonloppu tämän maksun lisäjaksolla (korvaus +50 %, mahdollinen saatava) */
  longWeekends: (MissedLongWeekend & { rate: number; amount: number })[]
  /** Jaksot, joilla laskettiin */
  schedule: Schedule
}

export interface OvertimePeriod {
  start: string
  end: string
  hours: number
  overtime: number
  ot50: number
  ot100: number
  /** Lisätyö: sopimuksen vähimmäistyöajan ja ylityörajan väli (maksetaan normaalina tuntina, ei korotusta) */
  lisatyo?: number
  /** Jakson tunneista poissaoloja (esim. sairaus), jotka rinnastetaan työaikaan (§ 29) */
  absence: number
}

/** Palkkaerien jaksot (ks. schedule.ts payScheduleFor) */
export interface Schedule {
  base: { start: string; end: string }
  supplements: { start: string; end: string }
  overtime: { rule: 'vko'; limit: number } | { rule: '3vk'; limit: number; periods: { start: string; end: string }[]; contractHours?: number }
  payRhythm?: '2xkk' | '1xkk'
  /** TES § 36:n mukaan tähän maksuun kuuluvat, myöhemmin maksettavat 3 vk jaksot */
  tesDue?: { start: string; end: string }[]
}

export interface ExpectedOptions {
  /** Työaika, jolta palkka ja lisät lasketaan (yksinkertainen tapa; viikkoylityö) */
  period?: { start: string; end: string }
  /** Tarkat jaksot maksupäivän mukaan (ohittaa periodin) */
  schedule?: Schedule
  /** Vuorot: vähintään jakso; viikkoylityötä varten myös jaksoa edeltävän viikon alku */
  shifts: ShiftTimes[]
  profile: Profile
  /** Keskituntiansio (§ 10 -korvaukseen), esim. laskelmalta */
  kta?: number
  /** Viikkoylityön raja, h */
  weeklyLimit?: number
  /** Maksupäivä: ratkaisee, kuuluuko kerran kuussa maksettava lisäerä tähän palkkaan */
  payDate?: string
}

/** Kuuluuko lisäerä palkkaan, jonka maksupäivä on annettu (kk1: päivä ≤ 15, kk2: päivä > 15) */
export function extraApplies(frequency: 'joka' | 'kk1' | 'kk2', payDate: string | undefined): boolean {
  if (frequency === 'joka' || !payDate) return true
  const day = Number(payDate.slice(8, 10))
  return frequency === 'kk1' ? day <= 15 : day > 15
}

const r2 = (v: number) => Math.round(v * 100) / 100
/** Senteiksi, puolikkaat ylöspäin ilman liukulukuvirhettä (1,255 → 126, ei 125) */
const cents = (v: number) => Math.round(Number((v * 100).toPrecision(12)))
const r4 = (v: number) => Math.round(v * 10000) / 10000

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + n)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/** Viikon maanantai */
export function mondayOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const wd = (new Date(y, m - 1, d).getDay() + 6) % 7
  return addDays(date, -wd)
}

/** Perustuntipalkka profiilista annettuna päivänä (tuntipalkkainen: tasopalkka €/h; kk-palkkainen: kk/162) */
export function baseHourly(profile: Profile, date: string): number | undefined {
  const lp = levelPay(profile.region, profile.level, profile.step, date)
  if (!lp) return undefined
  return r2((profile.payType === 'tunti' ? lp.h : lp.kk / 162) + (profile.personalPart || 0))
}

/** Viikkoylityö: viikot, joiden sunnuntai osuu jaksoon. Tunnit vuoron alkupäivän mukaan. */
export function weeklyOvertime(shifts: ShiftTimes[], period: { start: string; end: string }, limit = 40): OvertimeWeek[] {
  const weeks = new Map<string, number>()
  for (const s of shifts) {
    const w = mondayOf(s.date)
    weeks.set(w, (weeks.get(w) ?? 0) + shiftMinutes(s.start, s.end) / 60)
  }
  return [...weeks]
    .filter(([w]) => {
      const sunday = addDays(w, 6)
      return sunday >= period.start && sunday <= period.end
    })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, hours]) => ({ week, hours: r4(hours), overtime: r4(Math.max(0, hours - limit)) }))
}

export interface ExtensionCheck {
  date: string
  start: string
  end: string
  planned: { start: string; end: string }
  /** Pidennys minuutteina (aikaisempi alku + myöhäisempi loppu) */
  minutes: number
  /** § 31: ≥ 20 min → 1 h, > 1 h → 2 h ylimääräistä palkkaa */
  due: number
  /** Tulosteen TP ylitys -tunnit */
  recorded: number
}

/** § 31: toteutunut vuoro verrattuna suunniteltuun. Pidennys = aikaisempi alku + myöhäisempi loppu, kun koko suunniteltu vuoro tehtiin. */
export function extensionChecks(shifts: ShiftTimes[]): ExtensionCheck[] {
  const out: ExtensionCheck[] = []
  for (const s of shifts) {
    if (s.absence) continue
    const recorded = s.extension ?? 0
    let minutes = 0
    if (s.planned) {
      const a = dayMinutes(s.date) + Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3, 5))
      const b = a + shiftMinutes(s.start, s.end)
      const pa = dayMinutes(s.planned.date) + Number(s.planned.start.slice(0, 2)) * 60 + Number(s.planned.start.slice(3, 5))
      const pb = pa + shiftMinutes(s.planned.start, s.planned.end)
      // Pidennys vain, jos koko suunniteltu vuoro tehtiin ja sen lisäksi aikaa alusta tai lopusta;
      // muuten vuoroa on siirretty tai vaihdettu (listamuutos), mikä ei ole § 31 -pidennys
      if (a <= pa && b >= pb) minutes = pa - a + (b - pb)
    }
    const due = minutes > 60 ? 2 : minutes >= 20 ? 1 : 0
    if (due || recorded) out.push({ date: s.date, start: s.start, end: s.end, planned: s.planned ?? { start: '', end: '' }, minutes, due, recorded })
  }
  return out
}

/** Vuoron tunnit, jotka osuvat päivien from..to (molemmat mukaan) väliin */
export function hoursWithin(s: ShiftTimes, from: string, to: string): number {
  const a = dayMinutes(s.date) + Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3, 5))
  const b = a + shiftMinutes(s.start, s.end)
  const lo = Math.max(a, dayMinutes(from))
  const hi = Math.min(b, dayMinutes(addDays(to, 1)))
  return hi > lo ? (hi - lo) / 60 : 0
}
const dayMinutes = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 60000

/**
 * Karenssipäivät (§ 41): alle 2 vuoden työsuhteessa sairauden ensimmäinen päivä on palkaton.
 * Sairausjakso = peräkkäiset kalenteripäivät, joilla on sairaustunteja; ensimmäinen päivä on karenssipäivä.
 * Työsuhteen alkupäivä ratkaisee; jos sitä ei ole annettu, karenssi oletetaan. Lain (TSL 2:11) mukaan
 * sairastumispäivä on palkallinen; karenssi perustuu TES:iin. Asetuksissa voi poistaa karenssin
 * kokonaan tai yksittäiseltä sairaudelta (työtapaturma, sairauspäiväraha jo alkanut).
 */
export function karenssiDays(shifts: ShiftTimes[], profile: Pick<Profile, 'employmentStart' | 'karenssi' | 'karenssiExempt'>): string[] {
  if (profile.karenssi === false) return []
  const { employmentStart } = profile
  const exempt = new Set(profile.karenssiExempt ?? [])
  const sick = new Set<string>()
  for (const s of shifts) {
    if (!s.absence || s.absence !== 'S') continue
    for (const d of [s.date, addDays(s.date, 1)]) if (hoursWithin(s, d, d) > 0) sick.add(d)
  }
  return [...sick]
    .filter((d) => !sick.has(addDays(d, -1)))
    .filter((d) => !exempt.has(d))
    .filter((d) => !employmentStart || d < `${Number(employmentStart.slice(0, 4)) + 2}${employmentStart.slice(4)}`)
    .sort()
}

/** § 10: vuoron alku tai loppu klo 00:01–05:59 (00:00 = 24:00 on sallittu raja). */
export function section10(shifts: ShiftTimes[]): Section10Item[] {
  const out: Section10Item[] = []
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  for (const s of shifts) {
    const a = min(s.start)
    const b = min(s.end)
    if (a > 0 && a < 360) out.push({ date: s.date, edge: 'alku', time: s.start, hours: r4((360 - a) / 60) })
    if (b > 0 && b < 360) out.push({ date: s.date, edge: 'loppu', time: s.end, hours: r4(b / 60) })
  }
  return out
}

interface Acc {
  kind: LineKind
  label: string
  rate: number
  factor: number
  qty: number
  /** Vuorokohtaisesti senttiin pyöristettyjen summien summa */
  cents: number
  ref: string
  certainty: Certainty
}

/**
 * Kolmiviikkoisjakson ylityö (§ 29): tunnit yli rajan (120 h tai tasoittumisjakson listan tunnit) →
 * 18 ensimmäistä +50 %, loput +100 %. Poissaolot (sairaus ym.) rinnastetaan työaikaan.
 * Jos sopimuksen vähimmäistyöaika on annettu, sen ja rajan väli on lisätyötä (normaali tuntipalkka).
 */
export function periodOvertime(shifts: ShiftTimes[], periods: { start: string; end: string }[], limit = 120, contractHours?: number): OvertimePeriod[] {
  return periods.map((p) => {
    // Tunnit kalenteripäivien mukaan: keskiyön yli jatkuvan vuoron osa kuuluu sille päivälle (ja jaksolle),
    // jolla se tehdään, kuten TyövuoroVelhossa (jakso vaihtuu maanantaina klo 00)
    const inP = shifts.map((s) => ({ s, h: hoursWithin(s, p.start, p.end) })).filter((x) => x.h > 0)
    const hours = inP.reduce((a, x) => a + x.h, 0)
    const absence = inP.filter((x) => x.s.absence && !isTraining(x.s.absence)).reduce((a, x) => a + x.h, 0)
    const ot = Math.max(0, hours - limit)
    const lisatyo = contractHours !== undefined ? r4(Math.max(0, Math.min(hours, limit) - contractHours)) : undefined
    return {
      ...p, hours: r4(hours), overtime: r4(ot), ot50: r4(Math.min(ot, 18)), ot100: r4(Math.max(0, ot - 18)),
      ...(lisatyo !== undefined ? { lisatyo } : {}), absence: r4(absence),
    }
  })
}

export function expectedPay(o: ExpectedOptions): ExpectedPay {
  const sch: Schedule = o.schedule ?? { base: o.period!, supplements: o.period!, overtime: { rule: 'vko', limit: o.weeklyLimit ?? 40 } }
  const within = (r: { start: string; end: string }) => o.shifts.filter((s) => s.date >= r.start && s.date <= r.end)
  const baseShifts = within(sch.base)
  const supShifts = within(sch.supplements)
  const isHourly = o.profile.payType === 'tunti'

  const acc = new Map<string, Acc>()
  const put = (a: Omit<Acc, 'qty' | 'cents'>, qty: number) => {
    if (!qty) return
    const key = `${a.kind}|${a.rate}|${a.factor}`
    const cur = acc.get(key)
    // Laskelma pyöristää jokaisen vuoron summan senttiin ja laskee ne yhteen (täsmää kaikkiin laskelmiin)
    const c = cents(qty * a.rate * a.factor)
    if (cur) {
      cur.qty += qty
      cur.cents += c
    } else acc.set(key, { ...a, qty, cents: c })
  }
  const dayAcc = new Map<string, { a: Omit<Acc, 'qty' | 'cents'> | (Omit<Acc, 'qty' | 'cents' | 'kind'> & { kind: 'tunnit' }); hours: number }>()
  const putDay = (a: Omit<Acc, 'qty' | 'cents'> | (Omit<Acc, 'qty' | 'cents' | 'kind'> & { kind: 'tunnit' }), date: string, h: number | undefined) => {
    if (!h) return
    const key = `${a.kind}|${date}|${a.rate}|${a.factor}`
    const cur = dayAcc.get(key)
    if (cur) cur.hours += h
    else dayAcc.set(key, { a, hours: h })
  }
  const rates = (date: string) => {
    const base = baseHourly(o.profile, date)
    const sup = supplements(date)
    if (base === undefined || !sup) throw new Error(`TES-taulukossa ei ole palkkaa päivälle ${date}`)
    return { base, sup }
  }

  // Perus: tuntipalkka tehdyiltä tunneilta tai kuukausipalkka. Poissaolot (S) erikseen, hälytystyö § 31.
  // Laskelma pyöristää jokaisen vuoron tunnit (lajeittain) kahteen desimaaliin ennen kertomista.
  const q = (h: number) => r2(h)
  const karenssi = karenssiDays(o.shifts, o.profile)
  const karenssiHours: { date: string; hours: number }[] = []
  const exemptSet = new Set(o.profile.karenssiExempt ?? [])
  const waived = exemptSet.size ? karenssiDays(o.shifts, { ...o.profile, karenssiExempt: [] }).filter((d) => exemptSet.has(d)) : []
  const waivedHours: { date: string; hours: number }[] = []
  let hours = 0
  let hoursRounded = 0
  let absenceHours = 0
  for (const s of baseShifts) {
    const total = shiftMinutes(s.start, s.end) / 60
    const { base } = rates(s.date)
    if (s.callIn) put({ kind: 'halytys', label: 'Hälytysraha', rate: base, factor: 1, ref: '§ 31', certainty: 'varma' }, s.callIn)
    if (s.extension) put({ kind: 'pidennys', label: 'Työvuoron pidennys', rate: base, factor: 1, ref: '§ 31', certainty: 'vahvistettu' }, s.extension)
    if (s.absence && !isTraining(s.absence)) {
      absenceHours += total
      // Sairausajan palkka KTA:lla (§ 34, § 41); jos KTA < taulukkopalkka, maksetaan taulukkopalkka.
      // Karenssipäivän tunnit ovat palkattomia.
      let unpaid = 0
      if (s.absence === 'S') {
        for (const d of karenssi) {
          const h = hoursWithin(s, d, d)
          if (h) karenssiHours.push({ date: d, hours: r4(h) })
          unpaid += h
        }
        for (const d of waived) {
          const h = hoursWithin(s, d, d)
          if (h) waivedHours.push({ date: d, hours: r4(h) })
        }
      }
      if (isHourly) {
        const rate = Math.max(o.kta ?? base, base)
        put({ kind: 'sairaus', label: 'Sairausajan palkka (KTA)', rate, factor: 1, ref: '§ 34, § 41', certainty: o.kta ? 'varma' : 'oletus' }, q(total - unpaid))
      }
      continue
    }
    // Koulutus (K) on työaikaa: aikapalkka ilman vuorolisiä (§ 48), laskelmalla tasopalkkarivillä.
    // Tunnit pyöristetään kalenteripäivittäin: 13:40–00:20 = 10,33 + 0,33 = 10,66 h (ei 10,67).
    hours += total
    for (const part of splitShift(s).byDay) {
      if (isHourly) putDay({ kind: 'tuntipalkka', label: 'Tuntipalkka', rate: base, factor: 1, ref: '§ 25', certainty: 'varma' }, part.date, part.total)
      if (o.profile.trainingBonus) putDay({ kind: 'koulutus', label: 'Koulutuslisä', rate: TRAINING_BONUS_EUR_H, factor: 1, ref: '§ 25', certainty: 'varma' }, part.date, part.total)
      putDay({ kind: 'tunnit', label: '', rate: 0, factor: 0, ref: '', certainty: 'varma' }, part.date, part.total)
    }
  }

  // Lisät ja korotukset
  let firstRate: number | undefined
  for (const s of supShifts) {
    if (s.absence) continue // poissaolosta ja koulutuksesta ei vuorolisiä
    const { base, sup } = rates(s.date)
    firstRate ??= base
    for (const { date: d, hours: h } of splitShift(s).byDay) {
      putDay({ kind: 'su', label: 'Sunnuntaikorotus 100 %', rate: base, factor: 1, ref: '§ 30', certainty: 'varma' }, d, h.su)
      putDay({ kind: 'erla', label: 'Erityislauantaikorotus 50 %', rate: base, factor: 0.5, ref: '§ 30', certainty: 'varma' }, d, h.erla)
      putDay({ kind: 'ilta', label: 'Iltatyölisä', rate: sup.ilta, factor: 1, ref: '§ 27', certainty: 'varma' }, d, h.ilta)
      putDay({ kind: 'yo', label: 'Yötyölisä', rate: sup.yo, factor: 1, ref: '§ 27', certainty: 'varma' }, d, h.yo)
      putDay({ kind: 'la', label: 'Lauantailisä', rate: sup.la, factor: 1, ref: '§ 28', certainty: 'varma' }, d, h.la)
      putDay({ kind: 'suIlta', label: 'Iltatyölisä sunnuntai', rate: sup.ilta, factor: 2, ref: '§ 27, § 30', certainty: 'vahvistettu' }, d, h.suIlta)
      putDay({ kind: 'suYo', label: 'Yötyölisä sunnuntai', rate: sup.yo, factor: 2, ref: '§ 27, § 30', certainty: 'vahvistettu' }, d, h.suYo)
      putDay({ kind: 'erlaIlta', label: 'Iltatyölisä erityislauantai', rate: sup.ilta, factor: 1.5, ref: '§ 27, § 30', certainty: 'oletus' }, d, h.erlaIlta)
      putDay({ kind: 'erlaYo', label: 'Yötyölisä erityislauantai', rate: sup.yo, factor: 1.5, ref: '§ 27, § 30', certainty: 'oletus' }, d, h.erlaYo)
    }
    // Ylityötunneille osuva ilta-/yölisä korotetaan ylityöprosentilla (tuloste: Palkkalajitapahtumat)
    for (const x of s.otSupplements ?? []) {
      const kind = x.kind === 'ilta' ? 'ylityoIlta' : 'ylityoYo'
      const label = `${x.kind === 'ilta' ? 'Iltatyölisä' : 'Yötyölisä'}, ylityö ${x.pct} %`
      put({ kind, label, rate: x.kind === 'ilta' ? sup.ilta : sup.yo, factor: x.pct / 100, ref: '§ 27, § 29', certainty: 'vahvistettu' }, q(x.hours))
    }
  }

  // Päiväkohtaiset tunnit: pyöristys kahteen desimaaliin ja summa senttiin kalenteripäivittäin (kuten laskelma)
  for (const { a, hours: h } of dayAcc.values()) {
    if (a.kind === 'tunnit') hoursRounded += q(h)
    else put(a, q(h))
  }
  const lines: ExpectedLine[] = [...acc.values()].map(({ cents: c, ...a }) => ({ ...a, qty: r4(a.qty), total: c / 100 }))

  if (!isHourly) {
    const lp = levelPay(o.profile.region, o.profile.level, o.profile.step, sch.base.start)
    if (lp) {
      const half = o.profile.payRhythm === '2xkk'
      const amount = r2(half ? lp.kk / 2 : lp.kk)
      lines.unshift({ kind: 'kuukausipalkka', label: half ? 'Kuukausipalkka (puolikas)' : 'Kuukausipalkka', qty: 1, rate: amount, factor: 1, total: amount, ref: '§ 25', certainty: 'varma' })
    }
  }

  // Ylityö
  const otRate = baseHourly(o.profile, sch.base.end) ?? firstRate ?? 0
  const tp = lines.find((l) => l.kind === 'tuntipalkka')
  const moveFromBase = (qty: number) => {
    // Tuntipalkkaisella ylityön perusosa näkyy omana rivinään, ei tuntipalkassa
    if (!tp || !qty) return
    tp.qty = r4(tp.qty - qty)
    const moved = cents(qty * otRate) / 100
    tp.total = r2(tp.total - moved)
    lines.push({ kind: 'ylityoPerus', label: 'Ylityö perusosa', qty: r4(qty), rate: otRate, factor: 1, total: moved, ref: '§ 29', certainty: sch.overtime.rule === '3vk' ? 'vahvistettu' : 'oletus' })
  }
  let overtimeWeeks: OvertimeWeek[] = []
  let overtimePeriods: OvertimePeriod[] = []
  if (sch.overtime.rule === 'vko') {
    overtimeWeeks = weeklyOvertime(o.shifts, sch.base, sch.overtime.limit)
    const ot = overtimeWeeks.reduce((a, w) => a + w.overtime, 0)
    if (ot > 0) {
      moveFromBase(ot)
      lines.push({ kind: 'ylityo50', label: 'Ylityö 50 % (viikko)', qty: r4(ot), rate: otRate, factor: 0.5, total: r2(ot * otRate * 0.5), ref: '§ 29', certainty: 'oletus' })
    }
  } else {
    overtimePeriods = periodOvertime(o.shifts, sch.overtime.periods, sch.overtime.limit, sch.overtime.contractHours)
    const ot50 = overtimePeriods.reduce((a, p) => a + p.ot50, 0)
    const ot100 = overtimePeriods.reduce((a, p) => a + p.ot100, 0)
    // Kuukausipalkka kattaa vain 120 h → ylityötunnista koko tuntipalkka + korotus.
    // Tuntipalkkaisella perusosa on jo tuntipalkassa (siirretään omalle rivilleen) + korotus.
    if (isHourly) moveFromBase(r2(ot50) + r2(ot100))
    const f50 = isHourly ? 0.5 : 1.5
    const f100 = isHourly ? 1 : 2
    if (ot50) lines.push({ kind: 'ylityo50', label: 'Ylityö 50 % (3 vk jakso)', qty: r2(ot50), rate: otRate, factor: f50, total: cents(r2(ot50) * otRate * f50) / 100, ref: '§ 29', certainty: 'varma' })
    if (ot100) lines.push({ kind: 'ylityo100', label: 'Ylityö 100 % (3 vk jakso)', qty: r2(ot100), rate: otRate, factor: f100, total: cents(r2(ot100) * otRate * f100) / 100, ref: '§ 29', certainty: 'varma' })
  }

  for (const x of o.profile.extras ?? []) {
    if (!x.amount || !extraApplies(x.frequency, o.payDate)) continue
    lines.push({ kind: 'muu', label: x.name, qty: 1, rate: x.amount, factor: 1, total: r2(x.amount), ref: 'oma', certainty: 'varma', extra: { id: x.id, code: x.code } })
  }

  const s10 = o.profile.section10 === false ? [] : section10(baseShifts.filter((s) => !s.absence))
  const s10h = s10.reduce((a, x) => a + Math.round(x.hours * 60), 0) / 60 // täsmälliset minuutit
  return {
    lines,
    hours: r4(hours),
    hoursRounded: r2(hoursRounded),
    gross: r2(lines.reduce((a, l) => a + l.total, 0)),
    hourlyRate: firstRate ?? baseHourly(o.profile, sch.base.start) ?? 0,
    overtimeWeeks,
    overtimePeriods,
    overtimeDueHere: sch.overtime.rule === '3vk' ? periodOvertime(o.shifts, sch.tesDue ?? [], sch.overtime.limit, sch.overtime.contractHours).filter((p) => p.overtime > 0) : [],
    overtimeRate: otRate,
    section10: s10,
    absenceHours: r4(absenceHours),
    karenssi: karenssiHours,
    karenssiWaived: waivedHours,
    longWeekends: o.profile.longWeekend === false ? [] : longWeekendsIn(o.shifts, sch.supplements, (d) => baseHourly(o.profile, d)),
    extensions: extensionChecks(baseShifts),
    section10Amount: o.kta && s10h ? r2(s10h * o.kta * 0.5) : undefined,
    schedule: sch,
  }
}

/** § 16: tämän maksun lisäjaksolle osuvat toteutumatta jääneet pitkät viikonloput (historia kaikista annetuista vuoroista) */
function longWeekendsIn(shifts: ShiftTimes[], range: { start: string; end: string }, rateOf: (d: string) => number | undefined) {
  if (!shifts.length) return []
  const dates = shifts.map((s) => s.date).sort()
  return missedLongWeekends(shifts, dates[0], addDays(dates.at(-1)!, 1))
    .filter((m) => m.hours > 0 && m.friday >= range.start && m.friday <= range.end)
    .map((m) => {
      const rate = rateOf(m.friday) ?? 0
      return { ...m, rate, amount: Math.round(Number((m.hours * rate * 0.5 * 100).toPrecision(12))) / 100 }
    })
}
