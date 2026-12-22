import { test } from "node:test";
import assert from "node:assert/strict";
import {
  heute,
  hinweisAusFormular,
  istDatum,
  istSichtbar,
  leseHinweis,
  type Hinweis,
} from "../src/modell.ts";

const muster: Hinweis = {
  anzeigen: true,
  text: "Die Praxis Muster ist im Urlaub.",
  bis: "2030-08-15",
  eintraege: [
    { titel: "Praxis Beispiel", zeilen: ["Musterweg 1", "12345 Musterstadt"], telefon: "01234 56789" },
  ],
};

test("istDatum erkennt gültige und ungültige Tage", () => {
  assert.equal(istDatum("2030-02-28"), true);
  assert.equal(istDatum("2030-02-30"), false);
  assert.equal(istDatum("30.02.2030"), false);
  assert.equal(istDatum(""), false);
});

test("heute rechnet in der Zeitzone Berlin", () => {
  // 23:30 UTC am 14.08. ist in Berlin (Sommerzeit) schon der 15.08.
  assert.equal(heute(new Date("2030-08-14T23:30:00Z")), "2030-08-15");
  assert.equal(heute(new Date("2030-08-14T21:30:00Z")), "2030-08-14");
});

test("istSichtbar: bis zum Vortag sichtbar, ab 0 Uhr am Tag „bis“ nicht mehr", () => {
  assert.equal(istSichtbar(muster, new Date("2030-08-14T21:59:00Z")), true);
  assert.equal(istSichtbar(muster, new Date("2030-08-14T22:00:00Z")), false);
});

test("istSichtbar: ausgeschaltet oder leer heißt unsichtbar", () => {
  const jetzt = new Date("2030-01-01T12:00:00Z");
  assert.equal(istSichtbar({ ...muster, anzeigen: false }, jetzt), false);
  assert.equal(istSichtbar({ anzeigen: true, text: " ", eintraege: [] }, jetzt), false);
  const { bis: _bis, ...ohneEnde } = muster;
  assert.equal(istSichtbar(ohneEnde, new Date("2099-01-01T00:00:00Z")), true);
});

test("leseHinweis nimmt gültige Daten an", () => {
  assert.deepEqual(leseHinweis(JSON.parse(JSON.stringify(muster))), muster);
});

test("leseHinweis lehnt alles ab, was nicht zum Modell passt", () => {
  const falsch: unknown[] = [
    null,
    "text",
    { ...muster, anzeigen: "ja" },
    { ...muster, text: 5 },
    { ...muster, text: "x".repeat(1001) },
    { ...muster, bis: "morgen" },
    { ...muster, eintraege: "keine" },
    { ...muster, eintraege: [{ titel: "", zeilen: [] }] },
    { ...muster, eintraege: [{ titel: "A", zeilen: "B" }] },
    { ...muster, eintraege: [{ titel: "A", zeilen: [], telefon: "ruf an" }] },
    { ...muster, eintraege: Array(7).fill({ titel: "A", zeilen: [] }) },
  ];
  for (const wert of falsch) assert.equal(leseHinweis(wert), null, JSON.stringify(wert));
});

function formular(felder: Record<string, string>): FormData {
  const daten = new FormData();
  for (const [name, wert] of Object.entries(felder)) daten.append(name, wert);
  return daten;
}

test("hinweisAusFormular liest Felder, säubert Leerraum und lässt leere Einträge weg", () => {
  const ergebnis = hinweisAusFormular(
    formular({
      anzeigen: "ja",
      text: "  Urlaub vom 1. bis 14.8.\r\n\r\n\r\n\r\nVertretung:  ",
      bis: "2030-08-15",
      "eintrag-0-titel": "Praxis Beispiel\r\nDr. Muster",
      "eintrag-0-zeilen": "Musterweg 1\r\n\r\n12345 Musterstadt\r\n",
      "eintrag-0-telefon": "01234 56789",
      "eintrag-1-titel": "",
      "eintrag-1-zeilen": "",
      "eintrag-1-telefon": "",
    }),
  );
  assert.deepEqual(ergebnis, {
    ok: true,
    hinweis: {
      anzeigen: true,
      text: "Urlaub vom 1. bis 14.8.\n\nVertretung:",
      bis: "2030-08-15",
      eintraege: [
        {
          titel: "Praxis Beispiel\nDr. Muster",
          zeilen: ["Musterweg 1", "12345 Musterstadt"],
          telefon: "01234 56789",
        },
      ],
    },
  });
});

test("hinweisAusFormular: Löschen-Haken entfernt den Eintrag, Reihenfolge bleibt", () => {
  const ergebnis = hinweisAusFormular(
    formular({
      anzeigen: "nein",
      text: "",
      "eintrag-0-titel": "Erste",
      "eintrag-0-loeschen": "ja",
      "eintrag-1-titel": "Zweite",
      "eintrag-2-titel": "Dritte",
    }),
  );
  assert.equal(ergebnis.ok, true);
  assert.deepEqual(
    ergebnis.ok && ergebnis.hinweis.eintraege.map((e) => e.titel),
    ["Zweite", "Dritte"],
  );
});

test("hinweisAusFormular meldet Fehler und behält den Entwurf", () => {
  const ergebnis = hinweisAusFormular(
    formular({
      anzeigen: "ja",
      text: "",
      bis: "2030-02-30",
      "eintrag-0-titel": "",
      "eintrag-0-zeilen": "Nur eine Zeile",
      "eintrag-0-telefon": "bitte anrufen",
    }),
  );
  assert.equal(ergebnis.ok, false);
  if (ergebnis.ok) return;
  assert.equal(ergebnis.fehler.length, 3);
  assert.match(ergebnis.fehler.join(" "), /Datum/);
  assert.match(ergebnis.fehler.join(" "), /Namen/);
  assert.match(ergebnis.fehler.join(" "), /Telefonnummer/);
  assert.equal(ergebnis.entwurf.eintraege[0]?.zeilen[0], "Nur eine Zeile");
});

test("hinweisAusFormular: eingeschaltet, aber ganz leer, ist ein Fehler", () => {
  const ergebnis = hinweisAusFormular(formular({ anzeigen: "ja", text: "  " }));
  assert.equal(ergebnis.ok, false);
});

test("hinweisAusFormular: ausgeschaltet und leer ist erlaubt", () => {
  const ergebnis = hinweisAusFormular(formular({ anzeigen: "nein", text: "" }));
  assert.deepEqual(ergebnis, { ok: true, hinweis: { anzeigen: false, text: "", eintraege: [] } });
});
