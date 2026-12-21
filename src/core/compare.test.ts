// Vertailu: laskelma, joka on rakennettu odotetusta palkasta, menee läpi; jokainen poikkeama havaitaan.
import { describe, expect, it } from 'vitest'
import { compare, matchExtra, moneyTolerance, type Comparison } from './compare'
import { expectedPay, type ExpectedPay } from './expected'
import { profile } from './testProfile'
import type { LineKind, ParsedPayslip, PayslipLine } from './import/payslip'

const P = { start: '2027-03-01', end: '2027-03-15' }
const shifts = [
  { date: '2027-03-01', start: '14:00', end: '22:00' }, // ma ilta
  { date: '2027-03-05', start: '22:00', end: '06:00' }, // pe–la yö
  { date: '2027-03-06', start: '14:00', end: '22:00' }, // la
  { date: '2027-03-07', start: '14:00', end: '00:00' }, // su
  { date: '2027-03-10', start: '04:30', end: '12:30' }, // § 10 alku
]
const CODES: Partial<Record<LineKind, string>> = {
  tuntipalkka: '11005', ylityoPerus: '20000', ylityo50: '20050', su: '20114', ilta: '30001', yo: '30002', suIlta: '30005', suYo: '30006', la: '30060',
}

/** Laskelma, jonka työnantaja tekisi oikein: tunnit pyöristetty 2 desimaaliin kuten oikealla laskelmalla */
function slipFrom(e: ExpectedPay, over: Partial<ParsedPayslip> = {}): ParsedPayslip {
  const lines: PayslipLine[] = e.lines.map((l) => {
    const qty = Math.round(l.qty * 100) / 100
    return {
      code: l.extra?.code ?? CODES[l.kind] ?? '40000',
      label: l.label,
      kind: l.extra ? 'muu' : l.kind,
      qty,
      rate: l.rate,
      total: Math.round(qty * l.rate * l.factor * 100) / 100,
    }
  })
  const gross = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100
  const tyel = Math.round(gross * 7.3) / 100
  const tvm = Math.round(gross * 0.89) / 100
  const tax = Math.round(gross * 20) / 100
  lines.push(
    { code: '90000', label: 'Ennakonpidätys', kind: 'ennakko', units: 3000 + gross, total: -tax },
    { code: '90100', label: 'Työeläkemaksu TyEL', kind: 'tyel', rate: gross, units: 7.3, total: -tyel },
    { code: '90200', label: 'Työttömyysvakuutusmaksu', kind: 'tvm', rate: gross, units: 0.89, total: -tvm },
  )
  return {
    payDate: '2027-03-31',
    lines,
    gross,
    net: Math.round((gross - tax - tyel - tvm) * 100) / 100,
    tax: { p1: 20, p2: 40, limit: 30000 },
    ...over,
  }
}

const exp = (over: Parameters<typeof profile>[0] = {}, kta?: number) => expectedPay({ period: P, shifts, profile: profile(over), kta, payDate: '2027-03-31' })
const byId = (c: Comparison, id: string) => c.checks.find((x) => x.id === id)
const status = (c: Comparison) => Object.fromEntries(c.checks.map((x) => [x.id, x.status]))
const editLine = (s: ParsedPayslip, kind: LineKind, f: (l: PayslipLine) => PayslipLine | undefined): ParsedPayslip => {
  const lines = s.lines.map((l) => (l.kind === kind ? f(l) : l)).filter((l): l is PayslipLine => !!l)
  const gross = Math.round(lines.filter((l) => !['ennakko', 'tyel', 'tvm'].includes(l.kind)).reduce((a, l) => a + l.total, 0) * 100) / 100
  return { ...s, lines, gross }
}

describe('oikein maksettu laskelma', () => {
  const e = exp({}, 17)
  const c = compare(e, slipFrom(e))

  it('kaikki palkkaerät, tunnit ja vähennykset ok', () => {
    const notOk = c.checks.filter((x) => x.status !== 'ok' && x.group !== 'saatavat')
    expect(notOk).toEqual([])
    expect(c.diff).toBe(0)
  })

  it('tarkistaa jokaisen odotetun erän', () => {
    expect(c.checks.filter((x) => x.group === 'erat').map((x) => x.id)).toEqual(
      ['tuntipalkka', 'su', 'ilta', 'yo', 'la', 'suIlta', 'suYo'].map((k) => `era-${k}`),
    )
    expect(byId(c, 'tunnit')?.status).toBe('ok')
    expect(c.checks.filter((x) => x.group === 'vahennykset').map((x) => x.id)).toEqual(['vah-tyel', 'vah-tvm', 'vah-ennakko', 'vah-netto'])
  })

  it('§ 10 -saatava raportoidaan huomiona, ei erotukseen', () => {
    const s = byId(c, 'saatava-s10')!
    expect(s.status).toBe('warn')
    expect(s.expected).toBe(12.75) // 1,5 h × ½ × 17
    expect(s.explanation).toMatch(/10\.03\. alku 04:30/)
    expect(c.status).toBe('warn')
    expect(c.counts.err).toBe(0)
  })

  it('pyöristyserot (tunnit 2 desimaalia) mahtuvat toleranssiin', () => {
    expect(moneyTolerance(10)).toBe(0.1)
    expect(moneyTolerance(1000)).toBe(2)
  })
})

describe('poikkeamat havaitaan', () => {
  const e = exp()
  const ok = slipFrom(e)

  it('puuttuva sunnuntaikorotus → virhe', () => {
    const c = compare(e, editLine(ok, 'su', () => undefined))
    const s = byId(c, 'era-su')!
    expect(s.status).toBe('err')
    expect(s.paid).toBe(0)
    expect(s.diff).toBe(-148.4)
    expect(s.explanation).toMatch(/puuttuu laskelmalta/)
    expect(c.status).toBe('err')
    expect(c.diff).toBe(-148.4)
  })

  it('tunteja vähemmän → tunnit ja tuntipalkka virhe', () => {
    const c = compare(e, editLine(ok, 'tuntipalkka', (l) => ({ ...l, qty: l.qty! - 2, total: Math.round((l.qty! - 2) * l.rate! * 100) / 100 })))
    expect(byId(c, 'tunnit')?.status).toBe('err')
    expect(byId(c, 'tunnit')?.explanation).toMatch(/2:00 h vähemmän/)
    expect(byId(c, 'era-tuntipalkka')?.status).toBe('err')
  })

  it('tunteja enemmän → huomio (puuttuuko vuoro sovelluksesta)', () => {
    const c = compare(e, editLine(ok, 'tuntipalkka', (l) => ({ ...l, qty: l.qty! + 1, total: Math.round((l.qty! + 1) * l.rate! * 100) / 100 })))
    expect(byId(c, 'tunnit')?.status).toBe('warn')
    expect(byId(c, 'era-tuntipalkka')?.status).toBe('warn')
  })

  it('väärä tuntipalkka (vanha taulukko) → virhe ja hinnan selitys', () => {
    const c = compare(e, editLine(ok, 'tuntipalkka', (l) => ({ ...l, rate: 14.48, total: Math.round(l.qty! * 14.48 * 100) / 100 })))
    const t = byId(c, 'era-tuntipalkka')!
    expect(t.status).toBe('err')
    expect(t.explanation).toMatch(/14,48 €\/h, TES:n mukaan 14,84 €\/h/)
  })

  it('sunnuntain iltalisä maksettu yksinkertaisena → virhe', () => {
    const c = compare(e, editLine(ok, 'suIlta', (l) => ({ ...l, total: Math.round(l.qty! * l.rate! * 100) / 100 })))
    expect(byId(c, 'era-suIlta')?.status).toBe('err')
    expect(byId(c, 'laskenta-30005')?.status).toBe('err') // rivin oma laskutoimitus ei täsmää kertoimeen 2
  })

  it('lauantailisä puuttuu yövuoron osalta (8 h → 2 h)', () => {
    const c = compare(e, editLine(ok, 'la', (l) => ({ ...l, qty: 8, total: 17.84 })))
    const s = byId(c, 'era-la')!
    expect(s.status).toBe('err')
    expect(s.explanation).toMatch(/Vuoroista 14:00 h, laskelmalla 8:00 h/)
  })

  it('ylimaksu → huomio, ei virhe', () => {
    const c = compare(e, editLine(ok, 'ilta', (l) => ({ ...l, qty: l.qty! + 4, total: Math.round((l.qty! + 4) * l.rate! * 100) / 100 })))
    expect(byId(c, 'era-ilta')?.status).toBe('warn')
  })

  it('odottamaton erä tunnetulla tyypillä → huomio', () => {
    const extra: PayslipLine = { code: '20120', label: 'Erityislauantaikorotus 50%', kind: 'erla', qty: 2, rate: 14.84, total: 14.84 }
    const c = compare(e, { ...ok, lines: [...ok.lines, extra], gross: ok.gross + 14.84 })
    expect(byId(c, 'era-erla')?.status).toBe('warn')
    expect(byId(c, 'era-erla')?.explanation).toMatch(/ei odotettu/)
  })

  it('rivin laskutoimitus väärin → laskentavirhe', () => {
    const c = compare(e, editLine(ok, 'yo', (l) => ({ ...l, total: l.total - 1 })))
    expect(byId(c, 'laskenta-30002')?.status).toBe('err')
  })

  it('brutto ei vastaa eriä', () => {
    const c = compare(e, { ...ok, gross: ok.gross + 5 })
    expect(byId(c, 'laskenta-brutto')?.status).toBe('err')
  })

  it('TyEL väärällä prosentilla → huomio', () => {
    const c = compare(e, editLine(ok, 'tyel', (l) => ({ ...l, total: -Math.round(ok.gross * 8.8) / 100 })))
    expect(byId(c, 'vah-tyel')?.status).toBe('warn')
  })

  it('netto ei vastaa → virhe', () => {
    const c = compare(e, { ...ok, net: ok.net - 10 })
    expect(byId(c, 'vah-netto')?.status).toBe('err')
  })
})

describe('ennakonpidätys tulorajan ylittyessä', () => {
  const e = exp()
  const base = slipFrom(e)
  const g = base.gross
  // kertymä ennen = 8 000 €, tuloraja 8 300 € → 300 € × 9 %, loput × 35 %
  const tax = Math.round((300 * 9 + (g - 300) * 35)) / 100
  const slip = editLine({ ...base, tax: { p1: 9, p2: 35, limit: 8300 } }, 'ennakko', (l) => ({ ...l, units: 8000 + g, total: -tax }))
  const fixedNet = { ...slip, net: Math.round((g - tax + slip.lines.filter((l) => l.kind === 'tyel' || l.kind === 'tvm').reduce((a, l) => a + l.total, 0)) * 100) / 100 }

  it('kaksi prosenttia, selitys tulorajasta', () => {
    const c = compare(e, fixedNet)
    const t = byId(c, 'vah-ennakko')!
    expect(t.status).toBe('ok')
    expect(t.detail).toMatch(/300,00 € × 9 %/)
    expect(t.explanation).toMatch(/tuloraja/)
    expect(byId(c, 'vah-netto')?.status).toBe('ok')
  })

  it('pidätys on tieto (virallinen verokortti), ei tarkistus; ei lasketa kunnossa-määrään', () => {
    const c = compare(e, editLine(fixedNet, 'ennakko', (l) => ({ ...l, total: l.total - 20 })))
    expect(byId(c, 'vah-ennakko')).toMatchObject({ status: 'ok', info: true, paid: Math.abs(-tax - 20) })
    expect(byId(c, 'vah-ennakko')?.expected).toBeUndefined()
    // laskelman oma laskutoimitus (netto) tarkistetaan edelleen
    expect(byId(c, 'vah-netto')?.status).not.toBe('ok')
    expect(c.counts.ok).toBe(c.checks.filter((x) => x.status === 'ok' && !x.info).length)
  })
})

describe('viikkoylityö vertailussa', () => {
  const week = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'].map((d) => ({ date: d, start: '08:00', end: '17:00' }))
  const e = expectedPay({ period: P, shifts: week, profile: profile() })

  it('oikein maksettu ylityö ok', () => {
    const c = compare(e, slipFrom(e))
    expect(status(c)).toMatchObject({ tunnit: 'ok', 'era-tuntipalkka': 'ok', 'era-ylityoPerus': 'ok', 'era-ylityo50': 'ok' })
  })

  it('ylityö maksettu tavallisena tuntina → ylityö puuttuu, tunnit täsmäävät', () => {
    const s = slipFrom(e)
    const lines = s.lines
      .filter((l) => l.kind !== 'ylityoPerus' && l.kind !== 'ylityo50')
      .map((l) => (l.kind === 'tuntipalkka' ? { ...l, qty: 45, total: 668.7 } : l))
    const c = compare(e, { ...s, lines, gross: 668.7 })
    expect(byId(c, 'tunnit')?.status).toBe('ok')
    expect(byId(c, 'era-ylityo50')?.status).toBe('warn') // oletussääntö → huomio
    expect(byId(c, 'era-ylityo50')?.explanation).toMatch(/viikoittain.*45:00 h/)
  })
})

describe('kuukausipalkkainen: ylityö koko tuntina (1,5 / 2)', () => {
  it('rivin laskutoimitus hyväksyy kertoimen 1,5', () => {
    const e = expectedPay({
      schedule: { base: P, supplements: P, overtime: { rule: '3vk', limit: 120, periods: [{ start: '2027-02-15', end: '2027-03-07' }] } },
      shifts: Array.from({ length: 21 }, (_, i) => ({ date: `2027-02-${String(15 + i).padStart(2, '0')}`, start: '08:00', end: '15:00' }))
        .map((s, i) => ({ ...s, date: i < 14 ? s.date : `2027-03-${String(i - 13).padStart(2, '0')}` })),
      profile: profile({ payType: 'kk', payRhythm: '1xkk' }),
    })
    // 21 × 7 h = 147 h → 27 h ylityötä: 18 h × 1,5, 9 h × 2
    expect(e.overtimePeriods).toEqual([{ start: '2027-02-15', end: '2027-03-07', hours: 147, overtime: 27, ot50: 18, ot100: 9, absence: 0 }])
    const c = compare(e, slipFrom(e))
    expect(c.checks.filter((x) => x.group === 'laskenta')).toEqual([])
    expect(byId(c, 'era-ylityo50')?.status).toBe('ok')
    expect(byId(c, 'era-ylityo100')?.status).toBe('ok')
  })
})

describe('omat lisäerät', () => {
  const extras = [
    { id: 'v', name: 'Vaatehuoltokorvaus', amount: 25, frequency: 'joka' as const },
    { id: 'k', name: 'Kiinteä lisä', amount: 50, frequency: 'joka' as const, code: '40200' },
  ]
  const e = exp({ extras })

  it('nimellä ja koodilla kohdistus', () => {
    const lines: PayslipLine[] = [
      { code: '40100', label: 'Vaatehuoltokor vaus', kind: 'muu', total: 25 },
      { code: '40200', label: 'Lisä', kind: 'muu', total: 50 },
    ]
    expect(matchExtra(e.lines.find((l) => l.extra?.id === 'v')!, lines)?.code).toBe('40100')
    expect(matchExtra(e.lines.find((l) => l.extra?.id === 'k')!, lines)?.code).toBe('40200')
  })

  it('molemmat maksettu → ok, eivät näy tuntemattomina', () => {
    const c = compare(e, slipFrom(e))
    expect(byId(c, 'oma-v')?.status).toBe('ok')
    expect(byId(c, 'oma-k')?.status).toBe('ok')
    expect(c.checks.filter((x) => x.group === 'tuntemattomat')).toEqual([])
    expect(c.diff).toBe(0)
  })

  it('puuttuva lisä → virhe', () => {
    const s = slipFrom(e)
    const c = compare(e, { ...s, lines: s.lines.filter((l) => l.code !== '40200'), gross: s.gross - 50 })
    expect(byId(c, 'oma-k')?.status).toBe('err')
    expect(byId(c, 'oma-k')?.explanation).toMatch(/koodi 40200/)
  })

  it('väärä summa → virhe', () => {
    const s = slipFrom(e)
    const c = compare(e, { ...s, lines: s.lines.map((l) => (l.code === '40200' ? { ...l, total: 40 } : l)), gross: s.gross - 10 })
    expect(byId(c, 'oma-k')?.status).toBe('err')
    expect(byId(c, 'oma-k')?.diff).toBe(-10)
  })

  it('tuntematon erä listataan erikseen eikä riko vertailua', () => {
    const plain = exp()
    const s = slipFrom(plain)
    const c = compare(plain, { ...s, lines: [...s.lines, { code: '40900', label: 'Työkalukorvaus', kind: 'muu', total: 12 }], gross: s.gross + 12 })
    const u = c.checks.find((x) => x.group === 'tuntemattomat')!
    expect(u.label).toBe('Työkalukorvaus')
    expect(u.status).toBe('warn')
    expect(u.explanation).toMatch(/Asetuksiin/)
    expect(c.checks.filter((x) => x.group === 'erat').every((x) => x.status === 'ok')).toBe(true)
  })
})

describe('checkPay: maksupäivästä vertailuun', async () => {
  const { checkPay } = await import('./check')
  const me = profile()
  const shiftsNov = [
    { date: '2026-11-16', start: '14:00', end: '22:00' },
    { date: '2026-11-22', start: '08:00', end: '16:00' }, // su
    { date: '2026-11-30', start: '08:00', end: '16:00' },
    { date: '2026-12-01', start: '08:00', end: '16:00' }, // seuraava jakso
  ]
  it('valitsee työajan maksupäivän mukaan ja vertaa', () => {
    const r = checkPay('2026-12-15', me, shiftsNov)
    expect(r.schedule.base).toEqual({ start: '2026-11-16', end: '2026-11-30' })
    expect(r.expected.hours).toBe(24)
    expect(r.comparison).toBeUndefined()
    const c = checkPay('2026-12-15', me, shiftsNov, slipFrom(r.expected, { payDate: '2026-12-15' })).comparison!
    expect(c.checks.filter((x) => x.status !== 'ok')).toEqual([])
  })
  it('TES-taulukon ulkopuolinen jakso → virheviesti, ei kaatumista', () => {
    const r = checkPay('2024-01-15', me, [{ date: '2023-12-20', start: '08:00', end: '16:00' }])
    expect(r.error).toMatch(/TES/)
  })
})

describe('ylityön maksuajankohta ja pyöristys', () => {
  const P1 = { start: '2026-10-12', end: '2026-11-01' }
  const days = Array.from({ length: 21 }, (_, i) => {
    const t = new Date(2026, 9, 12 + i)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  })
  const shifts = days.map((d) => ({ date: d, start: '08:00', end: '14:30' })) // 136,5 h
  const sch = (payDate: string) => ({ ...P, payRhythm: '2xkk' as const, base: { start: '2026-11-01', end: '2026-11-15' }, supplements: { start: '2026-11-01', end: '2026-11-15' }, overtime: { rule: '3vk' as const, limit: 120, periods: [P1] }, payDate })

  it('jakso päättyy 1.11. → TES § 36: viimeistään 13.11.; maksu 30.11. → huomio', () => {
    const e = expectedPay({ schedule: sch('2026-11-30'), shifts, profile: profile() })
    const c = compare(e, slipFrom(e, { payDate: '2026-11-30' }))
    const t = byId(c, 'ajoitus-2026-10-12')!
    expect(t.status).toBe('warn')
    expect(t.detail).toMatch(/16:30 h ylityötä.*viim\. 13\.11\./)
    expect(t.explanation).toMatch(/luottamusmieheltä/)
  })
  it('ajallaan → ok', () => {
    const e = expectedPay({ schedule: sch('2026-11-13'), shifts, profile: profile() })
    expect(byId(compare(e, slipFrom(e, { payDate: '2026-11-13' })), 'ajoitus-2026-10-12')?.status).toBe('ok')
  })
  it('vuorokohtainen pyöristys tunnistetaan ja selitetään', () => {
    // 12 × 8:20 h = 100 h; palkanlaskenta 12 × 8,33 = 99,96 h (ero 2,4 min ylittää tunti-toleranssin)
    const s12 = Array.from({ length: 12 }, (_, i) => ({ date: `2027-03-${String(i + 1).padStart(2, '0')}`, start: '08:00', end: '16:20' }))
    const e = expectedPay({ schedule: { base: P, supplements: P, overtime: { rule: '3vk', limit: 120, periods: [] } }, shifts: s12, profile: profile() })
    expect(e.hoursRounded).toBe(99.96)
    const slip = slipFrom(e)
    slip.lines.find((l) => l.kind === 'tuntipalkka')!.qty = 99.96
    const c = compare(e, slip)
    expect(byId(c, 'tunnit')?.status).toBe('ok')
    expect(byId(c, 'tunnit')?.explanation).toMatch(/pyöristää.*2 min/)
    slip.lines.find((l) => l.kind === 'tuntipalkka')!.qty = 99.5 // oikea vaje → virhe
    expect(byId(compare(e, slip), 'tunnit')?.status).toBe('err')
  })
})

describe('laskelman erät: hälytys ja sairaus tunnistetaan', async () => {
  const { classify } = await import('./import/payslip')
  it.each([
    ['Hälytysraha', 'halytys'],
    ['Hälytystyökorvaus', 'halytys'],
    ['Sairausajan palkka', 'sairaus'],
  ])('%s → %s', (label, kind) => expect(classify('99999', label)).toBe(kind))
})
