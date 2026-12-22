import { type Hinweis } from "./modell.js";
import { type Handler, type Render } from "./umgebung.js";
export declare const BASIS = "/verwaltung";
export interface VerwaltungOptionen {
    render: Render;
    /** Steht im Formular, solange noch nichts gespeichert ist. */
    vorlage?: Hinweis;
    /** Seite mit dem Platzhalter, für die Vorschau. Standard: „/“. */
    seite?: string;
    /** Für „Anzeigen bis“. Standard: Europe/Berlin. */
    zeitzone?: string;
}
export declare function statusText(hinweis: Hinweis | null, jetzt: Date, zeitzone: string): string;
export declare function verwaltung(optionen: VerwaltungOptionen): Handler;
