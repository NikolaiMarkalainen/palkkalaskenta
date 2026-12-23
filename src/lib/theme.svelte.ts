// Ulkoasun teema: vaalea, tumma tai laitteen asetuksen mukaan. Laitekohtainen valinta (localStorage),
// ei kuulu varmuuskopioon. index.html asettaa teeman jo ennen ensimmäistä piirtoa.

export type ThemePref = 'light' | 'dark' | 'auto'

const KEY = 'theme'
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined

function stored(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

export const theme = $state({ pref: stored() })

function apply() {
  const dark = theme.pref === 'dark' || (theme.pref === 'auto' && !!media?.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1b222b' : '#1f3a5f')
}

export function setTheme(pref: ThemePref) {
  theme.pref = pref
  try {
    if (pref === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    // yksityinen selaustila tms.: valinta pysyy vain tämän istunnon
  }
  apply()
}

if (typeof document !== 'undefined') {
  apply()
  media?.addEventListener('change', () => theme.pref === 'auto' && apply())
}
