// Für die Render-Funktion der Seite: Datenmodell und HTML-Helfer.
export type { Eintrag, Hinweis } from "./modell.ts";
export { GRENZEN, istSichtbar, leseHinweis } from "./modell.ts";
export { html, maskieren, mitZeilenumbruch, roh, RohesHtml, telefonLink, zeilen } from "./html.ts";
export type { Render } from "./umgebung.ts";
