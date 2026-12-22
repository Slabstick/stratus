export declare class RawHtml {
    readonly html: string;
    constructor(html: string);
    toString(): string;
}
export declare function escapeHtml(text: string): string;
/** Finished HTML that must not be escaped. Only for your own fixed markup. */
export declare function raw(html: string): RawHtml;
export declare function html(strings: TemplateStringsArray, ...values: unknown[]): RawHtml;
/** Splits text into trimmed lines, dropping empty ones. */
export declare function splitLines(text: string): string[];
/**
 * Text with line breaks as HTML with <br>. Each line can first go through `transform`, e.g. to
 * insert non-breaking spaces.
 */
export declare function withLineBreaks(text: string, transform?: (line: string) => string): RawHtml;
/** "01234 56789" → "tel:0123456789", "+49 (0)30 1234" → "tel:+49301234". */
export declare function telLink(phone: string): string;
