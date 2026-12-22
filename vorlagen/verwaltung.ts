// /verwaltung: Formular zum Pflegen der Anzeige (Paket „hinweis“). Cloudflare Access schützt
// die Seite, die Function prüft das Access-Token zusätzlich selbst.
import { verwaltung } from "hinweis/functions";
import { render } from "{{RENDER}}";

export const onRequest = verwaltung({ render });
