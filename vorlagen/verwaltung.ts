// /verwaltung: Formular zum Pflegen der Anzeige (Paket „stratus“). Cloudflare Access schützt
// die Seite, die Function prüft das Access-Token zusätzlich selbst.
import { verwaltung } from "stratus/functions";
import { render } from "{{RENDER}}";

export const onRequest = verwaltung({ render });
