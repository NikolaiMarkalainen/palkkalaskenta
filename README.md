# Palkkatarkistin: vartijan palkkalaskelman tarkistin

Tarkistaa, vastaako palkkalaskelma **Vartiointialan työehtosopimuksen** (1.4.2025–31.3.2028) mukaista palkkaa:
tasopalkka, ylityö, ilta-, yö- ja lauantailisät, sunnuntai- ja pyhäkorotukset, työvuoron pidennykset ja hälytystyö.

- **Ei tekoälyä, ei palvelinta.** Laskenta on deterministinen ja perustuu TES:n pykäliin.
- **Tiedot pysyvät laitteellasi.** Sovellus toimii kokonaan selaimessa ja offline-tilassa, ja sen voi asentaa
  puhelimeen (PWA). Varmuuskopio otetaan viemällä tiedot tiedostoon.

**Tila:** käyttöliittymän runko valmis keksityllä esimerkkidatalla. Seuraavaksi laskentaydin.

## Kehitys

```bash
npm install
npm run dev      # kehityspalvelin
npm run check    # tyyppitarkistus
npm run build    # tuotantoversio hakemistoon dist/ (staattinen, esim. GitHub Pages)
```

## Rakenne

| Polku | Sisältö |
|---|---|
| `src/screens/` | Näkymät: Yhteenveto, Vuorot, Laskelmat, Tarkistus, Asetukset |
| `src/components/` | Yhteiset komponentit |
| `src/lib/types.ts` | Tietomalli (vuorot, palkkajaksot, laskelmat, tarkistukset, palkkaperusteet) |
| `src/lib/mock.ts` | Keksitty esimerkkidata, korvataan laskentaytimellä |
| `data/tes_vartiointiala_2025.json` | TES:n palkat ja lisät koneluettavana |
| [`docs/tes-analyysi.md`](docs/tes-analyysi.md) | TES:n laskentasäännöt pykäläviittauksin |

Laskelma on apuväline, ei oikeudellinen neuvo. Epäselvissä tapauksissa käänny luottamusmiehen tai PAMin puoleen.
