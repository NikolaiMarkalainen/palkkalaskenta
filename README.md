# Palkkatarkistin: vartijan palkkalaskelman tarkistin

Tarkistaa, vastaako palkkalaskelma **Vartiointialan työehtosopimuksen** (1.4.2025–31.3.2028) mukaista palkkaa:
tasopalkka, ylityö, ilta-, yö- ja lauantailisät, sunnuntai- ja pyhäkorotukset, työvuoron pidennykset ja hälytystyö.

- **Ei tekoälyä, ei palvelinta.** Laskenta on deterministinen ja perustuu TES:n pykäliin.
- **Tiedot pysyvät laitteellasi.** Sovellus toimii kokonaan selaimessa ja offline-tilassa, ja sen voi asentaa
  puhelimeen (PWA). Varmuuskopio otetaan viemällä tiedot tiedostoon.

**Tuetut tiedostot:**

Tehty ensisijaisesti Palmian järjestyksenvalvojille: tuonnit tukevat Palmian käyttämiä järjestelmiä (TyövuoroVelho, Maventa).
Jos haluat oman työnantajasi palkkalaskelma- tai vuorojärjestelmän tuen, avaa [issue](https://github.com/NikolaiMarkalainen/palkkalaskenta/issues).
Sovellus ei ole Palmian virallinen palvelu.

| Mitä | Tiedosto |
|---|---|
| Vuorot | TyövuoroVelhon henkilökohtainen tuloste "Toteutuneet työvuorot", "Suunnitellut työvuorot" tai "Työvuorolistat" (PDF) |
| Palkkalaskelmat | Maventan palkkalaskelma (PDF) |
| Verokortti | luvut syötetään käsin |

Muita järjestelmiä ei vielä tunnisteta; vuoroja voi lisätä myös käsin.

**Tila:** vuorot, asetukset ja PDF:t tallentuvat laitteelle (IndexedDB), ja varmuuskopion voi viedä ja tuoda.
Vuorot näkyvät kuukausikalenterissa, ja TyövuoroVelhon "Toteutuneet työvuorot"- ja "Suunnitellut työvuorot" -PDF:t voi tuoda suoraan
(toteutunut korvaa suunnitellun). Vuorot voi viedä kalenteriin (.ics tai Google CSV).
Vuorot jaetaan automaattisesti ilta-, yö-, lauantai-, sunnuntai- ja pyhätunteihin.
Palkkalaskelman (Maventa) PDF luetaan erä kerrallaan ja verrataan vuoroista laskettuun palkkaan: tunnit, tuntipalkka,
lisät, sunnuntai- ja erityislauantaikorotukset, ylityö (viikko tai 3 viikon jakso maksurytmin mukaan),
omat lisäerät (esim. vaatehuoltokorvaus), laskelman laskutoimitukset ja vähennykset (TyEL, TVM, ennakonpidätys). Seuraavaksi palkan laskenta ja vertailu.

## Kehitys

```bash
npm install
npm run dev      # kehityspalvelin
npm run check    # tyyppitarkistus
npm test         # laskentaytimen testit
npm run build    # tuotantoversio hakemistoon dist/ (staattinen, esim. GitHub Pages)
```

## Rakenne

| Polku | Sisältö |
|---|---|
| `src/screens/` | Näkymät: Yhteenveto, Vuorot, Laskelmat, Tarkistus, Asetukset |
| `src/components/` | Yhteiset komponentit |
| `src/lib/types.ts` | Tietomalli (vuorot, palkkajaksot, laskelmat, tarkistukset, palkkaperusteet) |
| `src/core/` | Laskentaydin: pyhäpäivät, vuoron tuntijako, palkanmaksujaksot, TES-hinnat |
| `src/storage/` | Paikallinen tallennus (IndexedDB) ja varmuuskopio |
| `src/lib/mock.ts` | Keksitty esimerkkidata Yhteenveto- ja Tarkistus-näkymille |
| `data/tes_vartiointiala_2025.json` | TES:n palkat ja lisät koneluettavana |
| [`docs/tes-analyysi.md`](docs/tes-analyysi.md) | TES:n laskentasäännöt pykäläviittauksin |

Laskelma on apuväline, ei oikeudellinen neuvo. Epäselvissä tapauksissa käänny luottamusmiehen tai PAMin puoleen.

## Lisenssi

[MIT](LICENSE). Ohjelma toimitetaan sellaisenaan, ilman takuuta.
