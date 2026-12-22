import { test } from "node:test";
import assert from "node:assert/strict";
import { html } from "../src/html.ts";
import type { Hinweis } from "../src/modell.ts";
import { statusText, verwaltung } from "../src/verwaltung.ts";
import { gueltigerInhalt, TestKv, testTeam, umgebung } from "./hilfen.ts";

const vorlage: Hinweis = {
  anzeigen: true,
  text: "Die Praxis Muster öffnet am 1. März.",
  bis: "2030-03-01",
  eintraege: [{ titel: "Praxis Beispiel", zeilen: ["Musterweg 1"], telefon: "01234 56789" }],
};
const render = (h: Hinweis) => html`<aside class="muster">${h.text}</aside>`;
const handler = verwaltung({ render, vorlage });
const LOKAL = "http://localhost:8788";

function lokaleUmgebung(kv = new TestKv()) {
  return umgebung({ STRATUS: kv, STRATUS_LOKAL_OHNE_ANMELDUNG: "ja" });
}

function post(pfad: string, felder: Record<string, string>, herkunft = LOKAL) {
  return new Request(`${LOKAL}${pfad}`, {
    method: "POST",
    headers: { Origin: herkunft },
    body: new URLSearchParams(felder),
  });
}

test("ohne Token 403, auch unter pages.dev und mit eingerichteten Variablen", async () => {
  const env = umgebung({
    STRATUS: new TestKv(),
    STRATUS_ACCESS_TEAM: "muster",
    STRATUS_ACCESS_AUD: "aud",
    STRATUS_LOKAL_OHNE_ANMELDUNG: "ja",
  });
  for (const adresse of [
    "https://muster.pages.dev/verwaltung",
    "https://abc123.muster.pages.dev/verwaltung/",
    "https://www.example.com/verwaltung/vorschau",
  ]) {
    for (const method of ["GET", "POST"]) {
      const antwort = await handler({ request: new Request(adresse, { method }), env });
      assert.equal(antwort.status, 403, `${method} ${adresse}`);
      assert.equal(antwort.headers.get("Cache-Control"), "no-store");
    }
  }
});

test("mit gültigem Access-Token gibt es das Formular", async () => {
  const team = await testTeam("verwaltung.cloudflareaccess.com");
  const token = await team.signieren(gueltigerInhalt(team, "aud-v"));
  const env = umgebung({
    STRATUS: new TestKv(),
    STRATUS_ACCESS_TEAM: "verwaltung",
    STRATUS_ACCESS_AUD: "aud-v",
  });
  const antwort = await handler({
    request: new Request("https://www.example.com/verwaltung/", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    }),
    env,
  });
  assert.equal(antwort.status, 200);
  assert.match(await antwort.text(), /<h1>Hinweis auf der Startseite<\/h1>/);
});

test("leerer Speicher: Formular zeigt die Vorlage", async () => {
  const antwort = await handler({ request: new Request(`${LOKAL}/verwaltung`), env: lokaleUmgebung() });
  const text = await antwort.text();
  assert.equal(antwort.status, 200);
  assert.match(text, /Noch nichts gespeichert/);
  assert.match(text, /Die Praxis Muster öffnet am 1. März./);
  assert.match(text, /value="2030-03-01"/);
  assert.match(text, /Praxis Beispiel/);
  assert.match(text, /name="eintrag-1-titel"/, "ein leerer Eintrag zum Ergänzen");
  const csp = antwort.headers.get("Content-Security-Policy") ?? "";
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce);
  assert.match(text, new RegExp(`<script nonce="${nonce.replace(/[+/=]/g, "\\$&")}">`));
});

test("Speichern legt ab und leitet zurück, Formular zeigt dann den gespeicherten Stand", async () => {
  const kv = new TestKv();
  const env = lokaleUmgebung(kv);
  const antwort = await handler({
    request: post("/verwaltung/", {
      anzeigen: "ja",
      text: "Urlaub bis Freitag",
      bis: "",
      "eintrag-0-titel": "Praxis Beispiel",
      "eintrag-0-zeilen": "Musterweg 1\n12345 Musterstadt",
      "eintrag-0-telefon": "01234 56789",
    }),
    env,
  });
  assert.equal(antwort.status, 303);
  assert.equal(antwort.headers.get("Location"), "/verwaltung/?gespeichert=1");
  const gespeichert = kv.daten.get("hinweis");
  assert.deepEqual(JSON.parse(gespeichert?.wert ?? "null"), {
    anzeigen: true,
    text: "Urlaub bis Freitag",
    eintraege: [{ titel: "Praxis Beispiel", zeilen: ["Musterweg 1", "12345 Musterstadt"], telefon: "01234 56789" }],
  });
  assert.match(String((gespeichert?.metadata as { gespeichert: string }).gespeichert), /^\d{4}-/);

  const danach = await handler({ request: new Request(`${LOKAL}/verwaltung/?gespeichert=1`), env });
  const text = await danach.text();
  assert.match(text, /Gespeichert\./);
  assert.match(text, /Wird auf der Startseite angezeigt\./);
  assert.match(text, /Zuletzt gespeichert:/);
  assert.doesNotMatch(text, /Die Praxis Muster öffnet/, "Vorlage nur bei leerem Speicher");
});

test("Fehler im Formular: 422, nichts gespeichert, Eingaben bleiben stehen", async () => {
  const kv = new TestKv();
  const antwort = await handler({
    request: post("/verwaltung/", { anzeigen: "ja", text: "Mein <Text>", bis: "2030-02-31" }),
    env: lokaleUmgebung(kv),
  });
  assert.equal(antwort.status, 422);
  const text = await antwort.text();
  assert.match(text, /Das Datum zum Ausblenden ist ungültig/);
  assert.match(text, /Mein &lt;Text&gt;/);
  assert.equal(kv.daten.size, 0);
});

test("POST von fremder Herkunft wird abgelehnt", async () => {
  const kv = new TestKv();
  const antwort = await handler({
    request: post("/verwaltung/", { anzeigen: "nein", text: "" }, "https://boese.example.com"),
    env: lokaleUmgebung(kv),
  });
  assert.equal(antwort.status, 403);
  assert.equal(kv.daten.size, 0);
});

test("Vorschau zeigt die Startseite mit dem Entwurf und erlaubt das Einbetten nur von hier", async () => {
  const antwort = await handler({
    request: post("/verwaltung/vorschau", { anzeigen: "nein", text: "Nur ein <Entwurf>" }),
    env: lokaleUmgebung(),
  });
  assert.equal(antwort.status, 200);
  assert.match(await antwort.text(), /<div data-stratus class="platz"><aside class="muster">Nur ein &lt;Entwurf&gt;<\/aside><\/div>/);
  assert.match(antwort.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'self'/);
  assert.equal(antwort.headers.get("X-Frame-Options"), null);
  assert.equal(antwort.headers.get("Cache-Control"), "no-store");
});

test("ohne KV-Binding: verständliche Fehlerseite statt Absturz", async () => {
  const env = umgebung({ STRATUS_LOKAL_OHNE_ANMELDUNG: "ja" });
  const lesen = await handler({ request: new Request(`${LOKAL}/verwaltung/`), env });
  assert.equal(lesen.status, 500);
  assert.match(await lesen.text(), /KV-Binding „STRATUS“ fehlt/);
  const speichern = await handler({ request: post("/verwaltung/", { anzeigen: "nein", text: "" }), env });
  assert.equal(speichern.status, 500);
});

test("kaputter Eintrag im Speicher: Formular startet leer mit Hinweis", async () => {
  const kv = new TestKv();
  kv.daten.set("hinweis", { wert: "{unsinn", metadata: null });
  const antwort = await handler({ request: new Request(`${LOKAL}/verwaltung/`), env: lokaleUmgebung(kv) });
  assert.match(await antwort.text(), /nicht lesbar/);
});

test("unbekannte Pfade und Methoden", async () => {
  const env = lokaleUmgebung();
  const fremd = await handler({ request: new Request(`${LOKAL}/verwaltung/etwas`), env });
  assert.equal(fremd.status, 404);
  const loeschen = await handler({ request: new Request(`${LOKAL}/verwaltung/`, { method: "DELETE" }), env });
  assert.equal(loeschen.status, 405);
  const vorschauGet = await handler({ request: new Request(`${LOKAL}/verwaltung/vorschau`), env });
  assert.equal(vorschauGet.status, 303);
});

test("statusText", () => {
  const jetzt = new Date("2030-02-01T12:00:00Z");
  assert.match(statusText(vorlage, jetzt, "Europe/Berlin"), /verschwindet am 01\.03\.2030 um 0 Uhr/);
  assert.match(statusText(vorlage, new Date("2030-03-02T12:00:00Z"), "Europe/Berlin"), /Seit 01\.03\.2030 automatisch ausgeblendet/);
  assert.match(statusText({ ...vorlage, anzeigen: false }, jetzt, "Europe/Berlin"), /^Ausgeblendet/);
  assert.match(statusText(null, jetzt, "Europe/Berlin"), /^Noch nichts gespeichert/);
});
