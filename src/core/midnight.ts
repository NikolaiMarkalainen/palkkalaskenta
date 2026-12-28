// Palkanmaksujakson vaihteessa yön yli -vuoro on tallessa kahdessa osassa (…–00:00 ja 00:00–…), koska osat
// maksetaan eri palkassa. Näytöllä, muokkauksessa ja kalenteriviennissä osat ovat yksi vuoro.

interface Part {
  id: string
  date: string
  start: string
  end: string
  code?: string
  absence?: string
  callIn?: number
  extension?: number
}

export const nextDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)

/** Yhdistää keskiyöllä jatkuvat osat (sama koodi ja poissaolo). `tail` = seuraavan päivän osa. */
export function joinMidnight<T extends Part>(shifts: T[]): (T & { tail?: T })[] {
  const tails = new Set<string>()
  const joined = shifts.map((s): T & { tail?: T } => {
    if (s.end !== '00:00' || s.start === '00:00') return s
    const next = nextDay(s.date)
    const t = shifts.find((x) => x.date === next && x.start === '00:00' && (x.code ?? '') === (s.code ?? '') && x.absence === s.absence)
    if (!t) return s
    tails.add(t.id)
    const sum = (a?: number, b?: number) => (a || b ? (a ?? 0) + (b ?? 0) : undefined)
    return { ...s, end: t.end, callIn: sum(s.callIn, t.callIn), extension: sum(s.extension, t.extension), tail: t }
  })
  return joined.filter((s) => !tails.has(s.id))
}
