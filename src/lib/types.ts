// Sovelluksen tietomalli. Laskentaydin (core) tuottaa myöhemmin nämä rakenteet. Nyt näkymät käyttävät esimerkkidataa.

export type HourCategory =
  | 'normaali'
  | 'ilta'
  | 'yo'
  | 'la'
  | 'su'
  | 'suIlta'
  | 'suYo'
  | 'erla'
  | 'erlaIlta'
  | 'erlaYo'

export type Hours = Partial<Record<HourCategory, number>>

export interface Shift {
  id: string
  /** Vuoron alkupäivä ISO-muodossa */
  date: string
  start: string // "HH:MM"
  end: string // "HH:MM", voi olla seuraavan päivän puolella
  /** Tuntierittely luokittain (laskentaydin laskee) */
  hours: Hours
  total: number
  note?: string
}

export type Status = 'ok' | 'warn' | 'err' | 'pending'

export interface PayPeriod {
  id: string
  start: string
  end: string
  payDate: string
  status: Status
  /** Maksettu − odotettu, € (puuttuu, jos laskelmaa ei vielä ole) */
  diff?: number
  expected: number
  paid?: number
}

export interface PayslipRow {
  code: string
  label: string
  qty?: number
  rate?: number
  total: number
}

export interface Payslip {
  periodId: string
  payDate: string
  employer: string
  rows: PayslipRow[]
  deductions: PayslipRow[]
  gross: number
  net: number
}

export interface CheckItem {
  id: string
  label: string
  detail: string
  expected: number
  paid: number
  status: Status
  /** TES-viittaus, esim. "§ 28" */
  ref: string
  explanation?: string
}

export type PayType = 'tunti' | 'kk'
export type Region = 'paakaupunkiseutu' | 'muu_suomi'
export type Level = 'I' | 'II' | 'III' | 'IIIA' | 'IV' | 'IVA' | 'V'
export type Step = 'perus' | '2v' | '7v'

/** Käyttäjän oma toistuva palkkaerä (esim. vaatehuoltokorvaus, kiinteä lisä) */
export interface TaxCard {
  /** Voimassa alkaen (muutosverokortti: tulorajaan lasketaan tästä päivästä maksettu tulo) */
  validFrom: string
  validTo: string
  /** Ennakonpidätysprosentti */
  p1: number
  /** Tuloraja, € */
  limit: number
  /** Lisäprosentti tulorajan ylittävästä tulosta */
  p2: number
  /** Verokortin "Arvio koko vuoden tuloista", € */
  annualEstimate?: number
  /** Ennusteessa vain perusprosentti koko maksusta (ei lisäprosenttia tulorajan ylittävästä osasta) */
  baseRateOnly?: boolean
}

export interface ExtraItem {
  id: string
  name: string
  /** € per maksukerta */
  amount: number
  /** joka = jokaisessa palkassa, kk1 = kuun ensimmäisessä maksussa, kk2 = kuun toisessa maksussa */
  frequency: 'joka' | 'kk1' | 'kk2'
  /** Valinnainen palkkalajikoodi laskelmalla (esim. 40100); muuten etsitään nimellä */
  code?: string
}

export interface Profile {
  payType: PayType
  region: Region
  level: Level
  step: Step
  personalPart: number
  trainingBonus: boolean
  payRhythm: '2xkk' | '1xkk'
  periodAnchor: string
  /** Omat lisäerät */
  extras: ExtraItem[]
  /** Työsopimuksen vähimmäistyöaika kolmiviikkoisjaksossa (h); 0 = nollatuntisopimus. Sen ja ylityörajan väli = lisätyö */
  contractHours?: number
  /** Verokortti (vain luvut; ei nimeä, henkilötunnusta tai veronumeroa) */
  taxCard?: TaxCard
  /** Keskituntiansio € (§ 34), jos laskelmalta ei saada; käytetään sairausaikaan ja § 10 -korvaukseen */
  kta?: number
  /** Ylityöraja kolmiviikkoisjaksossa (§ 29: 120 h; tasoittumisjaksossa listan tunnit, esim. 128 tai 112) */
  overtimeLimit?: number
}
