// Startseite: setzt die Anzeige aus dem Paket „stratus“ in den Platzhalter <div data-stratus>.
import { startseite } from "stratus/functions";
import { render } from "{{RENDER}}";

export const onRequest = startseite({ render });
