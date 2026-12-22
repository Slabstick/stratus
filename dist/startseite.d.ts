import { type Hinweis } from "./modell.js";
import { type Handler, type HinweisEnv, type Render } from "./umgebung.js";
export declare const PLATZHALTER = "[data-hinweis]";
export interface StartseiteOptionen {
    render: Render;
    /** Für „Anzeigen bis“. Standard: Europe/Berlin. */
    zeitzone?: string;
    /** Wie lange Browser die Seite behalten dürfen. Standard: 60. */
    cacheSekunden?: number;
}
/** Die Anfrage ohne If-None-Match & Co.: Sonst käme 304 und der Hinweis bliebe alt. */
export declare function ohneBedingungen(anfrage: Request, url?: URL | string): Request;
/** Rendert einen Hinweis, oder "" bei jedem Fehler. */
export declare function sicherRendern(render: Render, hinweis: Hinweis): string;
/** HTML für den Platzhalter, oder "" wenn nichts anzuzeigen ist oder etwas fehlt. */
export declare function inhaltFuerStartseite(env: HinweisEnv, render: Render, jetzt?: Date, zeitzone?: string): Promise<string>;
/**
 * Setzt `inhalt` in den Platzhalter einer HTML-Antwort. Andere Antworten (404, Weiterleitung,
 * kein HTML) gehen unverändert durch.
 */
export declare function einsetzen(seite: Response, inhalt: string): Response;
export declare function startseite(optionen: StartseiteOptionen): Handler;
