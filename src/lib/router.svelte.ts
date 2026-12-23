// Kevyt hash-reititin: toimii staattisena tiedostona (GitHub Pages, offline) ilman palvelinta.

export type Route = 'yhteenveto' | 'vuorot' | 'laskelmat' | 'tarkistus' | 'asetukset' | 'tilastot'

/** Alavalikon sivut */
export const routes: { id: Route; label: string }[] = [
  { id: 'yhteenveto', label: 'Yhteenveto' },
  { id: 'vuorot', label: 'Vuorot' },
  { id: 'laskelmat', label: 'Laskelmat' },
  { id: 'tarkistus', label: 'Tarkistus' },
  { id: 'asetukset', label: 'Asetukset' },
]

/** Kaikki sivut (myös alavalikon ulkopuoliset) */
export const allRoutes: { id: Route; label: string }[] = [...routes, { id: 'tilastot', label: 'Tilastot' }]

function parse(): Route {
  const id = location.hash.replace(/^#\/?/, '') as Route
  return allRoutes.some((r) => r.id === id) ? id : 'yhteenveto'
}

export const router = $state({ route: parse() })

window.addEventListener('hashchange', () => {
  router.route = parse()
  window.scrollTo({ top: 0 })
})

export function go(route: Route) {
  location.hash = `/${route}`
}
