/** Ein Eintrag unter dem Text, z. B. eine Vertretungspraxis. */
export interface Eintrag {
    /** Name oder Überschrift. Zeilenumbrüche sind erlaubt. */
    titel: string;
    /** Weitere Zeilen, z. B. Straße und Ort. */
    zeilen: string[];
    /** Telefonnummer so, wie sie angezeigt wird. */
    telefon?: string;
}
export interface Hinweis {
    /** Aus: Die Anzeige verschwindet, Text und Einträge bleiben gespeichert. */
    anzeigen: boolean;
    /** Der Text der Anzeige. Zeilenumbrüche sind erlaubt. */
    text: string;
    /** Tag (JJJJ-MM-TT), ab dem die Anzeige verschwindet, um 0 Uhr. Fehlt: kein Ende. */
    bis?: string;
    eintraege: Eintrag[];
}
export declare const GRENZEN: {
    readonly text: 1000;
    readonly titel: 200;
    readonly zeile: 200;
    readonly zeilenJeEintrag: 6;
    readonly telefon: 40;
    readonly eintraege: 6;
};
export declare const ZEITZONE = "Europe/Berlin";
export declare function istDatum(wert: string): boolean;
export declare function istTelefon(wert: string): boolean;
/** Heutiges Datum als JJJJ-MM-TT in der gegebenen Zeitzone. */
export declare function heute(jetzt?: Date, zeitzone?: string): string;
export declare function hatInhalt(hinweis: Hinweis): boolean;
export declare function istAbgelaufen(hinweis: Hinweis, jetzt?: Date, zeitzone?: string): boolean;
/** Ob die Anzeige jetzt auf der Seite erscheint. */
export declare function istSichtbar(hinweis: Hinweis, jetzt?: Date, zeitzone?: string): boolean;
export declare const LEER: Hinweis;
/**
 * Prüft einen gespeicherten Wert streng. Alles, was nicht genau dem Modell entspricht, ergibt
 * null: Dann bleibt die Anzeige lieber leer, als Unsinn zu zeigen.
 */
export declare function leseHinweis(wert: unknown): Hinweis | null;
export type Formularergebnis = {
    ok: true;
    hinweis: Hinweis;
} | {
    ok: false;
    fehler: string[];
    entwurf: Hinweis;
};
/**
 * Liest das Formular der Verwaltung. Felder: anzeigen ("ja"/"nein"), text, bis,
 * eintrag-<n>-titel, eintrag-<n>-zeilen (eine Zeile je Zeile), eintrag-<n>-telefon,
 * eintrag-<n>-loeschen. Ein Eintrag ganz ohne Angaben fällt weg.
 */
export declare function hinweisAusFormular(formular: FormData): Formularergebnis;
