// Kleines HTML-Werkzeug für die Render-Funktion der Seite: Werte im Template werden
// maskiert, Arrays aneinandergehängt, fertiges HTML aus html`` oder roh() bleibt unverändert.
export class RohesHtml {
    html;
    constructor(html) {
        this.html = html;
    }
    toString() {
        return this.html;
    }
}
const ZEICHEN = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
};
export function maskieren(text) {
    return text.replace(/[&<>"']/g, (zeichen) => ZEICHEN[zeichen] ?? zeichen);
}
/** Fertiges HTML, das nicht maskiert werden soll. Nur für eigenes, festes Markup. */
export function roh(html) {
    return new RohesHtml(html);
}
function einsetzen(wert) {
    if (wert === null || wert === undefined || wert === false)
        return "";
    if (wert instanceof RohesHtml)
        return wert.html;
    if (Array.isArray(wert))
        return wert.map(einsetzen).join("");
    return maskieren(String(wert));
}
export function html(teile, ...werte) {
    let ergebnis = teile[0] ?? "";
    werte.forEach((wert, i) => {
        ergebnis += einsetzen(wert) + (teile[i + 1] ?? "");
    });
    return new RohesHtml(ergebnis);
}
/** Text in Zeilen zerlegen, leere Zeilen fallen weg. */
export function zeilen(text) {
    return text
        .split(/\r?\n/)
        .map((zeile) => zeile.trim())
        .filter((zeile) => zeile !== "");
}
/**
 * Text mit Zeilenumbrüchen als HTML mit <br>. Optional läuft jede Zeile vorher durch
 * `anpassen`, etwa für geschützte Leerzeichen.
 */
export function mitZeilenumbruch(text, anpassen = (zeile) => zeile) {
    return roh(zeilen(text)
        .map((zeile) => maskieren(anpassen(zeile)))
        .join("<br>"));
}
/** „01234 56789“ → „tel:0123456789“, „+49 (0)30 1234“ → „tel:+49301234“. */
export function telefonLink(telefon) {
    const ziffern = telefon.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
    return `tel:${ziffern.startsWith("+") ? "+" : ""}${ziffern.replace(/\+/g, "")}`;
}
