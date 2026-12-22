// Das feste Datenmodell der Anzeige. Bewusst ohne frei konfigurierbare Felder: Wer mehr
// braucht, baut ein CMS, nicht dieses Paket.
export const GRENZEN = {
    text: 1000,
    titel: 200,
    zeile: 200,
    zeilenJeEintrag: 6,
    telefon: 40,
    eintraege: 6,
};
export const ZEITZONE = "Europe/Berlin";
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const TELEFON = /^[0-9+()/\-\s]{3,}$/;
export function istDatum(wert) {
    if (!DATUM.test(wert))
        return false;
    const tag = new Date(`${wert}T00:00:00Z`);
    return !Number.isNaN(tag.getTime()) && tag.toISOString().startsWith(wert);
}
export function istTelefon(wert) {
    return wert.length <= GRENZEN.telefon && TELEFON.test(wert);
}
/** Heutiges Datum als JJJJ-MM-TT in der gegebenen Zeitzone. */
export function heute(jetzt = new Date(), zeitzone = ZEITZONE) {
    const teile = new Intl.DateTimeFormat("en-CA", {
        timeZone: zeitzone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(jetzt);
    const teil = (typ) => teile.find((t) => t.type === typ)?.value ?? "";
    return `${teil("year")}-${teil("month")}-${teil("day")}`;
}
export function hatInhalt(hinweis) {
    return hinweis.text.trim() !== "" || hinweis.eintraege.length > 0;
}
export function istAbgelaufen(hinweis, jetzt = new Date(), zeitzone = ZEITZONE) {
    return hinweis.bis !== undefined && heute(jetzt, zeitzone) >= hinweis.bis;
}
/** Ob die Anzeige jetzt auf der Seite erscheint. */
export function istSichtbar(hinweis, jetzt = new Date(), zeitzone = ZEITZONE) {
    return (hinweis.anzeigen &&
        hatInhalt(hinweis) &&
        !istAbgelaufen(hinweis, jetzt, zeitzone));
}
export const LEER = { anzeigen: false, text: "", eintraege: [] };
function istText(wert, grenze) {
    return typeof wert === "string" && wert.length <= grenze;
}
function leseEintrag(wert) {
    if (typeof wert !== "object" || wert === null)
        return null;
    const { titel, zeilen, telefon } = wert;
    if (!istText(titel, GRENZEN.titel) || titel.trim() === "")
        return null;
    if (!Array.isArray(zeilen) ||
        zeilen.length > GRENZEN.zeilenJeEintrag ||
        !zeilen.every((z) => istText(z, GRENZEN.zeile))) {
        return null;
    }
    if (telefon !== undefined && (typeof telefon !== "string" || !istTelefon(telefon))) {
        return null;
    }
    return telefon === undefined ? { titel, zeilen } : { titel, zeilen, telefon };
}
/**
 * Prüft einen gespeicherten Wert streng. Alles, was nicht genau dem Modell entspricht, ergibt
 * null: Dann bleibt die Anzeige lieber leer, als Unsinn zu zeigen.
 */
export function leseHinweis(wert) {
    if (typeof wert !== "object" || wert === null)
        return null;
    const { anzeigen, text, bis, eintraege } = wert;
    if (typeof anzeigen !== "boolean")
        return null;
    if (!istText(text, GRENZEN.text))
        return null;
    if (bis !== undefined && (typeof bis !== "string" || !istDatum(bis)))
        return null;
    if (!Array.isArray(eintraege) || eintraege.length > GRENZEN.eintraege)
        return null;
    const gelesen = eintraege.map(leseEintrag);
    if (gelesen.some((e) => e === null))
        return null;
    const hinweis = { anzeigen, text, eintraege: gelesen };
    if (bis !== undefined)
        hinweis.bis = bis;
    return hinweis;
}
/** Zeilenumbrüche vereinheitlichen, Leerraum am Rand der Zeilen weg. */
function saeubern(wert) {
    if (typeof wert !== "string")
        return "";
    return wert
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((zeile) => zeile.trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
/**
 * Liest das Formular der Verwaltung. Felder: anzeigen ("ja"/"nein"), text, bis,
 * eintrag-<n>-titel, eintrag-<n>-zeilen (eine Zeile je Zeile), eintrag-<n>-telefon,
 * eintrag-<n>-loeschen. Ein Eintrag ganz ohne Angaben fällt weg.
 */
export function hinweisAusFormular(formular) {
    const fehler = [];
    const text = saeubern(formular.get("text"));
    const bis = saeubern(formular.get("bis"));
    const anzeigen = formular.get("anzeigen") === "ja";
    if (text.length > GRENZEN.text) {
        fehler.push(`Der Text ist zu lang (höchstens ${GRENZEN.text} Zeichen).`);
    }
    if (bis !== "" && !istDatum(bis)) {
        fehler.push("Das Datum zum Ausblenden ist ungültig.");
    }
    const nummern = new Set();
    for (const name of formular.keys()) {
        const treffer = /^eintrag-(\d{1,2})-/.exec(name);
        if (treffer)
            nummern.add(Number(treffer[1]));
    }
    const eintraege = [];
    for (const n of [...nummern].sort((a, b) => a - b)) {
        if (formular.get(`eintrag-${n}-loeschen`) === "ja")
            continue;
        const titel = saeubern(formular.get(`eintrag-${n}-titel`));
        const zeilen = saeubern(formular.get(`eintrag-${n}-zeilen`))
            .split("\n")
            .filter((zeile) => zeile !== "");
        const telefon = saeubern(formular.get(`eintrag-${n}-telefon`)).replace(/\n/g, " ");
        if (titel === "" && zeilen.length === 0 && telefon === "")
            continue;
        const nr = eintraege.length + 1;
        if (titel === "")
            fehler.push(`Eintrag ${nr}: Bitte einen Namen eintragen.`);
        if (titel.length > GRENZEN.titel) {
            fehler.push(`Eintrag ${nr}: Der Name ist zu lang (höchstens ${GRENZEN.titel} Zeichen).`);
        }
        if (zeilen.length > GRENZEN.zeilenJeEintrag) {
            fehler.push(`Eintrag ${nr}: Höchstens ${GRENZEN.zeilenJeEintrag} weitere Zeilen.`);
        }
        if (zeilen.some((zeile) => zeile.length > GRENZEN.zeile)) {
            fehler.push(`Eintrag ${nr}: Eine Zeile ist zu lang (höchstens ${GRENZEN.zeile} Zeichen).`);
        }
        if (telefon !== "" && !istTelefon(telefon)) {
            fehler.push(`Eintrag ${nr}: Die Telefonnummer darf nur Ziffern, Leerzeichen und + ( ) / - enthalten.`);
        }
        eintraege.push(telefon === "" ? { titel, zeilen } : { titel, zeilen, telefon });
    }
    if (eintraege.length > GRENZEN.eintraege) {
        fehler.push(`Höchstens ${GRENZEN.eintraege} Einträge.`);
    }
    const entwurf = { anzeigen, text, eintraege };
    if (bis !== "")
        entwurf.bis = bis;
    if (anzeigen && !hatInhalt(entwurf)) {
        fehler.push("Die Anzeige ist eingeschaltet, aber leer. Bitte einen Text eintragen.");
    }
    return fehler.length === 0 ? { ok: true, hinweis: entwurf } : { ok: false, fehler, entwurf };
}
