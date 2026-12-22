# stratus

Eine Hinweis-Anzeige für statische Seiten auf Cloudflare Pages, die die Betreiber selbst
pflegen: Urlaub, Vertretung, kurze Ankündigungen. Steht nichts an, schalten sie die Anzeige aus.

- Die Seite bleibt statisch. Eine Pages Function setzt den Hinweis beim Aufruf in einen
  Platzhalter. Änderungen sind ohne Neubau online.
- Gespeichert wird in Cloudflare KV, angemeldet wird über Cloudflare Access mit Einmalcode.
  Außer Cloudflare ist kein Dienst beteiligt.
- Ein festes Datenmodell statt frei konfigurierbarer Felder. Das Aussehen bestimmt jede Seite
  selbst über eine kleine Render-Funktion.

## Einbau in fünf Schritten

1. Paket installieren und Dateien anlegen:

   ```sh
   npm i github:Slabstick/stratus#v1.0.0
   npx stratus einbauen
   ```

   `npx stratus` erst nach der Installation aufrufen: Auf npm gehört der Name einem anderen
   Paket, das npx sonst herunterladen würde.

   Der Befehl legt nur an, was fehlt, und überschreibt nichts:
   `functions/index.ts`, `functions/verwaltung/[[pfad]].ts`, `src/stratus/render.ts` und
   `public/_routes.json`. Eine vorhandene `_routes.json` ergänzt er um `/`, `/verwaltung` und
   `/verwaltung/*`. Gibt es noch keine, übernimmt er die Routen bestehender Functions
   (etwa `/api/*`), damit sie weiter laufen.

2. Den Platzhalter an die Stelle der Anzeige setzen und die Render-Funktion
   (`src/stratus/render.ts`) an das Aussehen der Seite anpassen:

   ```html
   <div data-stratus></div>
   ```

   Der Platzhalter bleibt im statischen HTML leer. Mit Tailwind blendet ihn `empty:hidden`
   aus, solange nichts drin steht. Die Render-Funktion läuft in der Function, nicht im Build.
   Ihre CSS-Klassen müssen trotzdem im CSS landen: Die Datei muss in einem Ordner liegen, den
   Tailwind scannt, oder per `@source` eingetragen sein. Sonst ist die Anzeige ungestylt.

3. KV-Namespace `stratus-<seite>` anlegen (Dashboard: Storage & Databases → KV) und im
   Pages-Projekt unter Settings → Bindings als KV-Binding `STRATUS` eintragen, für
   Produktion und Vorschau.

4. Zero Trust einrichten und eine Access-Anwendung (Self-hosted) für
   `<domain>/verwaltung*` anlegen, Anmeldung per Einmalcode (One-time PIN) an die Adressen,
   die pflegen dürfen. Dann im Pages-Projekt zwei Variablen eintragen und neu deployen:

   | Variable              | Inhalt                                                         |
   | --------------------- | -------------------------------------------------------------- |
   | `STRATUS_ACCESS_TEAM` | Team-Domain, z. B. `muster.cloudflareaccess.com`               |
   | `STRATUS_ACCESS_AUD`  | „Application Audience (AUD) Tag“ der Access-Anwendung          |

5. Unter `https://<domain>/verwaltung/` anmelden und den ersten Eintrag speichern.

## Was die Functions tun

**Startseite (`startseite`).** Holt die fertige Seite über `env.ASSETS`, liest den Eintrag
aus KV und setzt das HTML der Render-Funktion mit `HTMLRewriter` in `[data-stratus]`. Das
Datum „ausblenden am“ prüft sie bei jedem Aufruf, ein Neubau ist dafür nicht nötig. Fehlt das
Binding, ist KV leer oder nicht erreichbar, passt der Eintrag nicht zum Datenmodell oder wirft
die Render-Funktion, kommt die Seite mit leerem Platzhalter. Browser dürfen die Seite
60 Sekunden behalten (`Cache-Control: public, max-age=60`). Die Header aus `_headers` bleiben
erhalten.

**Verwaltung (`verwaltung`).** Formular auf Deutsch mit Vorschau der echten Startseite.
Vor allem anderen prüft die Function das Access-Token im Header `Cf-Access-Jwt-Assertion`:
Signatur gegen die Schlüssel des Teams, Aussteller, Audience, Gültigkeit. Ohne gültiges Token
antwortet sie mit 403. Das gilt auch unter `*.pages.dev` und den Vorschau-Adressen der
Branches, die Access nicht schützt. Fehlen die beiden Variablen, ist die Verwaltung
geschlossen. Formulare werden nur von der eigenen Adresse angenommen.

## Datenmodell

```ts
interface Hinweis {
  anzeigen: boolean; // aus: Anzeige weg, Inhalt bleibt gespeichert
  text: string; // Zeilenumbrüche erlaubt
  bis?: string; // JJJJ-MM-TT: ab 0 Uhr an diesem Tag ausgeblendet (Europe/Berlin)
  eintraege: Eintrag[]; // höchstens 6
}

interface Eintrag {
  titel: string; // z. B. Name einer Vertretung, Zeilenumbrüche erlaubt
  zeilen: string[]; // z. B. Straße und Ort
  telefon?: string;
}
```

Gespeichert ist das als JSON unter dem Schlüssel `hinweis`, mit dem Zeitpunkt des letzten
Speicherns in den Metadaten.

## Render-Funktion

```ts
import { html, mitZeilenumbruch, telefonLink, type Hinweis } from "stratus";

export function render(hinweis: Hinweis) {
  return html`<aside class="rounded-xl bg-white p-6">
    <p>${mitZeilenumbruch(hinweis.text)}</p>
    ${hinweis.eintraege.map(
      (e) => html`<p><strong>${e.titel}</strong><br />${e.zeilen.join(", ")}</p>`,
    )}
  </aside>`;
}
```

`html` maskiert alle eingesetzten Werte. Arrays werden aneinandergehängt, `null`, `undefined`
und `false` ergeben nichts. Weitere Helfer: `mitZeilenumbruch(text, anpassen?)` macht aus
Zeilen `<br>`, `zeilen(text)` zerlegt Text in Zeilen, `telefonLink("01234 56789")` ergibt
`tel:0123456789`, `roh(html)` setzt festes Markup unmaskiert ein.

## Optionen

```ts
startseite({ render, zeitzone: "Europe/Berlin", cacheSekunden: 60 });
verwaltung({ render, vorlage, seite: "/", zeitzone: "Europe/Berlin" });
```

`vorlage` steht im Formular, solange in KV noch nichts gespeichert ist, etwa ein Starteintrag
beim Umzug. `seite` ist die Seite mit dem Platzhalter, die die Vorschau zeigt.

## Lokal ausprobieren

```sh
npm run build
npx wrangler pages dev dist --kv STRATUS --binding STRATUS_LOKAL_OHNE_ANMELDUNG=ja
```

`STRATUS_LOKAL_OHNE_ANMELDUNG=ja` öffnet die Verwaltung ohne Anmeldung, aber nur für Anfragen
an `localhost`, `127.0.0.1` oder `[::1]`. Im Pages-Projekt nie setzen.

## Datenschutz

Die Anzeige ist öffentlich. Keine Angaben zur Gesundheit von Personen und keine anderen
vertraulichen Daten eintragen. Für die Datenschutzerklärung ändert sich für Besucher nichts:
Die Anzeige ist HTML von der eigenen Domain. Access und KV sind Cloudflare-Dienste. Wer
Cloudflare per Auftragsverarbeitungsvertrag nutzt, sollte prüfen, ob dort die Zwecke einzeln
aufgezählt sind, und die Anmeldung (Access) und Speicherung (KV) ergänzen.

## Update

```sh
npm i github:Slabstick/stratus#v1.1.0
```

Die angelegten Dateien sind dünne Aufrufe ins Paket und ändern sich bei einem Update nicht.

## Entwicklung

```sh
npm install
npm run pruefen   # Typen, Tests, Build und Abgleich von dist/
```

`dist/` liegt mit im Repo, weil `npm i github:…` nichts baut. Vor jedem Release
`npm run pruefen`, dann Version in `package.json` erhöhen, committen und taggen (`v1.1.0`).
Das Repo ist öffentlich: keine Daten von Kunden, auch nicht in Tests oder im Verlauf. Beispiele
nur mit erfundenen Namen und `example.com`.

## Lizenz

MIT
