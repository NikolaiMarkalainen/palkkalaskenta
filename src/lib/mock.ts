// KEKSITTYÄ esimerkkidataa näkymien rakentamiseen. Ei kenenkään oikeita tietoja.
// Korvataan laskentaytimellä ja käyttäjän omilla (laitteelle tallennetuilla) tiedoilla.

import type { CheckItem, PayPeriod, Payslip, Profile, Shift } from './types'

export const profile: Profile = {
  payType: 'tunti',
  region: 'paakaupunkiseutu',
  level: 'III',
  step: 'perus',
  personalPart: 0,
  trainingBonus: true,
  payRhythm: '2xkk',
  periodAnchor: '2025-12-01',
}

export const hourlyRate = 13.43 // Taso III, PKS, perus, 1.9.2026–

export const periods: PayPeriod[] = [
  { id: '2026-12b', start: '2026-12-16', end: '2026-12-31', payDate: '2027-01-15', status: 'pending', expected: 1138.42 },
  { id: '2026-12a', start: '2026-12-01', end: '2026-12-15', payDate: '2026-12-31', status: 'err', expected: 1025.76, paid: 1006.3, diff: -19.46 },
  { id: '2026-11b', start: '2026-11-16', end: '2026-11-30', payDate: '2026-12-15', status: 'ok', expected: 1187.05, paid: 1187.07, diff: 0.02 },
  { id: '2026-11a', start: '2026-11-01', end: '2026-11-15', payDate: '2026-11-30', status: 'ok', expected: 964.2, paid: 964.2, diff: 0 },
]

export const shifts: Shift[] = [
  { id: 's1', date: '2026-12-01', start: '06:00', end: '14:00', total: 8, hours: { normaali: 8 } },
  { id: 's2', date: '2026-12-02', start: '14:00', end: '22:00', total: 8, hours: { normaali: 4, ilta: 4 } },
  { id: 's3', date: '2026-12-03', start: '22:00', end: '06:00', total: 8, hours: { yo: 8 } },
  { id: 's4', date: '2026-12-08', start: '06:00', end: '16:00', total: 10, hours: { normaali: 10 } },
  { id: 's5', date: '2026-12-12', start: '18:00', end: '02:00', total: 8, hours: { ilta: 4, yo: 4, la: 2 }, note: 'Jatkuu lauantain puolelle' },
  { id: 's6', date: '2026-12-13', start: '14:00', end: '22:00', total: 8, hours: { normaali: 4, la: 8, ilta: 4 } },
  { id: 's7', date: '2026-12-14', start: '10:00', end: '20:00', total: 10, hours: { normaali: 8, su: 10, suIlta: 2 } },
]

export const payslip: Payslip = {
  periodId: '2026-12a',
  payDate: '2026-12-31',
  employer: 'Esimerkki Turva Oy',
  rows: [
    { code: '11005', label: 'Tasopalkka /tp', qty: 60, rate: 13.43, total: 805.8 },
    { code: '20114', label: 'Sunnuntaikorotus 100 %', qty: 10, rate: 13.43, total: 134.3 },
    { code: '30001', label: 'Iltatyölisä', qty: 12, rate: 1.14, total: 13.68 },
    { code: '30002', label: 'Yötyölisä', qty: 12, rate: 2.51, total: 30.12 },
    { code: '30005', label: 'Iltatyölisä sunnuntai', qty: 2, rate: 2.28, total: 4.56 },
    { code: '30060', label: 'Lauantailisä', qty: 8, rate: 2.23, total: 17.84 },
  ],
  deductions: [
    { code: '90000', label: 'Ennakonpidätys', qty: 1006.3, rate: 20, total: -201.26 },
    { code: '90100', label: 'Työeläkemaksu TyEL', qty: 1006.3, rate: 7.3, total: -73.46 },
    { code: '90200', label: 'Työttömyysvakuutusmaksu', qty: 1006.3, rate: 0.89, total: -8.96 },
  ],
  gross: 1006.3,
  net: 722.62,
}

export const checks: CheckItem[] = [
  {
    id: 'c-la',
    label: 'Lauantaityölisä',
    detail: '10:00 h × 2,23 €',
    expected: 22.3,
    paid: 17.84,
    status: 'err',
    ref: '§ 28',
    explanation:
      'Laskelmassa on 8 h lauantailisää, vuoroista kertyy 10 h. Puuttuvat 2 h ovat la 13.12. klo 00–02 (perjantain yövuoron loppu). Lauantailisä maksetaan kaikilta lauantain tunneilta klo 00–24.',
  },
  {
    id: 'c-koul',
    label: 'Koulutuslisä',
    detail: '60:00 h × 0,25 €',
    expected: 15.0,
    paid: 0,
    status: 'warn',
    ref: '§ 25',
    explanation:
      'Asetuksissa on valittu, että sinulla on turvallisuusalan tutkinto. Koulutuslisää (0,25 €/h) ei löydy laskelmasta. Tarkista, onko tutkintotodistus toimitettu työnantajalle.',
  },
  { id: 'c-tp', label: 'Tuntipalkka', detail: '60:00 h × 13,43 €', expected: 805.8, paid: 805.8, status: 'ok', ref: '§ 25, § 35' },
  { id: 'c-su', label: 'Sunnuntaikorotus 100 %', detail: '10:00 h × 13,43 €', expected: 134.3, paid: 134.3, status: 'ok', ref: '§ 30' },
  { id: 'c-ilta', label: 'Iltatyölisä', detail: '12:00 h × 1,14 €', expected: 13.68, paid: 13.68, status: 'ok', ref: '§ 27' },
  { id: 'c-yo', label: 'Yötyölisä', detail: '12:00 h × 2,51 €', expected: 30.12, paid: 30.12, status: 'ok', ref: '§ 27' },
  { id: 'c-suilta', label: 'Iltatyölisä sunnuntai', detail: '2:00 h × 2,28 €', expected: 4.56, paid: 4.56, status: 'ok', ref: '§ 27, § 30' },
  { id: 'c-yli', label: 'Ylityö', detail: 'Ei ylityötunteja', expected: 0, paid: 0, status: 'ok', ref: '§ 29' },
]
