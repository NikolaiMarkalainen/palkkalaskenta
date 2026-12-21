// PDF → tekstielementit (pdf.js). Ladataan dynaamisesti vasta tuonnissa, jotta sovelluksen käynnistys pysyy kevyenä.

import type { TextItem } from './tyovuorovelho'

export async function pdfTextItems(data: ArrayBuffer): Promise<TextItem[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  const items: TextItem[] = []
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue
        items.push({ page: p, x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), str: it.str })
      }
    }
  } finally {
    await task.destroy()
  }
  return items
}
