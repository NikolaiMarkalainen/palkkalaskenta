const eur = new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' })
const dec = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const money = (v: number) => eur.format(v)
export const decimal = (v: number) => dec.format(v)

/** 9.8333 → "9:50" */
export function hm(hours: number): string {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

const weekday = ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la']

/** "2026-12-19" → "la 19.12." */
export function day(iso: string): string {
  const d = new Date(iso + 'T12:00:00')
  return `${weekday[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`
}

/** "2026-12-19" → "19.12.2026" */
export function date(iso: string): string {
  const d = new Date(iso + 'T12:00:00')
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`
}

export function signed(v: number): string {
  if (Math.abs(v) < 0.005) return money(0)
  return (v > 0 ? '+' : '−') + money(Math.abs(v))
}
