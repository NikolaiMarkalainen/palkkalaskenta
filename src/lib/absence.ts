// TyövuoroVelhon poissaolo-/merkintäkirjaimet (kirjain ajan perässä, esim. "04:55-14:30S*2KPA").
// S = sairaus (§ 34, KTA), K = koulutus (§ 48, aikapalkka). Muut näytetään sellaisenaan.
const LABELS: Record<string, string> = { S: 'Sairaus', K: 'Koulutus' }

export const absenceLabel = (a: string) => LABELS[a] ?? a

/** Koulutus on työaikaa (tuntipalkka), mutta siitä ei makseta vuorolisiä */
export const isTraining = (a?: string) => a === 'K'
