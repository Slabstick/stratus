export declare class RohesHtml {
    readonly html: string;
    constructor(html: string);
    toString(): string;
}
export declare function maskieren(text: string): string;
/** Fertiges HTML, das nicht maskiert werden soll. Nur für eigenes, festes Markup. */
export declare function roh(html: string): RohesHtml;
export declare function html(teile: TemplateStringsArray, ...werte: unknown[]): RohesHtml;
/** Text in Zeilen zerlegen, leere Zeilen fallen weg. */
export declare function zeilen(text: string): string[];
/**
 * Text mit Zeilenumbrüchen als HTML mit <br>. Optional läuft jede Zeile vorher durch
 * `anpassen`, etwa für geschützte Leerzeichen.
 */
export declare function mitZeilenumbruch(text: string, anpassen?: (zeile: string) => string): RohesHtml;
/** „01234 56789“ → „tel:0123456789“, „+49 (0)30 1234“ → „tel:+49301234“. */
export declare function telefonLink(telefon: string): string;
