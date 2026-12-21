// Verokortti ja ennakonpidätys (ennakkoperintälaki; Verohallinnon verokortti).
//  - Pidätys = perusprosentti tulorajaan asti, lisäprosentti sen ylittävästä tulosta.
//  - Tulorajaan lasketaan verokortin voimassaolon alusta maksettu palkka (muutosverokortti: alkaen voimaantulosta).
//  - Verokortin "Arvio koko vuoden tuloista" on perusprosentin laskentaperuste. Jos vuoden tulot ylittävät arvion,
//    pidätys voi jäädä liian pieneksi → jäännösvero. Tästä annetaan ennakkovaroitus, ei lopullista veroa lasketa.
import type { TaxCard } from '../lib/types'
import type { ParsedPayslip } from './import/payslip'

export type { TaxCard }

const r2 = (v: number) => Math.round(v * 100) / 100

export function cardValid(card: TaxCard | undefined, payDate: string): card is TaxCard {
  return !!card && !!card.validFrom && !!card.validTo && payDate >= card.validFrom && payDate <= card.validTo && card.p1 >= 0 && card.limit >= 0
}

export interface Withholding {
  amount: number
  under: number
  over: number
}

/** Pidätys yhdestä maksusta, kun tulorajaan on jo laskettu `counted` euroa */
export function withholding(gross: number, counted: number, card: Pick<TaxCard, 'p1' | 'p2' | 'limit' | 'baseRateOnly'>): Withholding {
  if (card.baseRateOnly) return { amount: r2((gross * card.p1) / 100), under: r2(gross), over: 0 }
  const under = Math.max(0, Math.min(gross, card.limit - counted))
  const over = Math.max(0, gross - under)
  return { amount: r2((under * card.p1 + over * card.p2) / 100), under: r2(under), over: r2(over) }
}

export interface TaxStatus {
  card: TaxCard
  /** Tulorajaan laskettu tulo (verokortin voimaantulosta) */
  counted: number
  limitLeft: number
  /** Tulot vuoden alusta */
  ytd?: number
  estimate?: number
  overLimit: boolean
  overEstimate: boolean
  /** Toteutunut pidätys vuoden alusta (laskelmalta), jos tiedossa */
  withheld?: number
  warnings: string[]
}

const eur = (v: number) => `${v.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' ')} €`

/**
 * Verokortin tilanne viimeisimmän laskelman mukaan (+ valinnaisesti tulevan maksun ennuste).
 * Tulorajan kertymä: laskelman ennakkorivin yksiköt, jos laskelma on verokortin voimassaoloajalta;
 * muuten voimaantulon jälkeen maksettujen laskelmien brutot.
 */
export function taxStatus(card: TaxCard | undefined, slips: ParsedPayslip[], extra = 0): TaxStatus | undefined {
  if (!card?.validFrom || !card.validTo) return undefined
  const inCard = slips.filter((s) => s.payDate >= card.validFrom && s.payDate <= card.validTo).sort((a, b) => b.payDate.localeCompare(a.payDate))
  const latest = inCard[0]
  const units = latest?.lines.find((l) => l.kind === 'ennakko')?.units
  const counted = r2((latest?.tax?.counted ?? units ?? inCard.reduce((a, s) => a + s.gross, 0)) + extra)
  const year = card.validTo.slice(0, 4)
  const ofYear = slips.filter((s) => s.payDate.startsWith(year)).sort((a, b) => b.payDate.localeCompare(a.payDate))
  const ytdBase = ofYear[0]?.ytd?.taxable
  const ytd = ytdBase !== undefined ? r2(ytdBase + extra) : ofYear.length ? r2(ofYear.reduce((a, s) => a + s.gross, 0) + extra) : undefined
  const estimate = card.annualEstimate || undefined
  const overLimit = counted > card.limit
  const overEstimate = estimate !== undefined && ytd !== undefined && ytd > estimate
  const warnings: string[] = []
  if (overEstimate) {
    warnings.push(
      `Tulosi vuoden alusta (${eur(ytd!)}) ylittävät verokortin vuositulojen arvion (${eur(estimate!)}) ${eur(r2(ytd! - estimate!))}:lla. ` +
        `Perusprosentti ${String(card.p1).replace('.', ',')} % on laskettu arvion mukaan, joten pidätys voi jäädä liian pieneksi ja seurauksena voi olla jäännösveroa. ` +
        `Voit tilata uuden verokortin OmaVerossa (vero.fi).`,
    )
  }
  if (overLimit) {
    warnings.push(
      card.baseRateOnly
        ? `Verokortin tuloraja ${eur(card.limit)} on ylittynyt. Ennuste käyttää asetuksesi mukaan vain ${String(card.p1).replace('.', ',')} %; verokortin mukaan tulorajan ylittävästä tulosta pidätettäisiin ${String(card.p2).replace('.', ',')} %.`
        : `Verokortin tuloraja ${eur(card.limit)} on ylittynyt: loppuvuoden palkoista pidätetään ${String(card.p2).replace('.', ',')} %.`,
    )
  }
  return {
    card, counted, limitLeft: r2(Math.max(0, card.limit - counted)), ytd, estimate, overLimit, overEstimate,
    withheld: ofYear[0]?.ytd?.withheld, warnings,
  }
}
