// Startseite: setzt die Anzeige aus dem Paket „hinweis“ in den Platzhalter <div data-hinweis>.
import { startseite } from "hinweis/functions";
import { render } from "{{RENDER}}";

export const onRequest = startseite({ render });
