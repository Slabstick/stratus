/** An entry below the text, e.g. a practice covering during a holiday. */
export interface Entry {
    /** Name or heading. Line breaks are allowed. */
    title: string;
    /** Further lines, e.g. street and town. */
    lines: string[];
    /** Phone number as displayed. */
    phone?: string;
}
export interface Notice {
    /** Off: the notice disappears, text and entries stay saved. */
    enabled: boolean;
    /** The notice text. Line breaks are allowed. */
    text: string;
    /** Day (YYYY-MM-DD) from which the notice is hidden, from midnight. Missing: no end. */
    until?: string;
    entries: Entry[];
}
export declare const LIMITS: {
    readonly text: 1000;
    readonly title: 200;
    readonly line: 200;
    readonly linesPerEntry: 6;
    readonly phone: 40;
    readonly entries: 6;
};
export declare const TIME_ZONE = "Europe/Berlin";
export declare function isDate(value: string): boolean;
export declare function isPhone(value: string): boolean;
/** Today's date as YYYY-MM-DD in the given time zone. */
export declare function today(now?: Date, timeZone?: string): string;
export declare function hasContent(notice: Notice): boolean;
export declare function isExpired(notice: Notice, now?: Date, timeZone?: string): boolean;
/** Whether the notice shows on the page right now. */
export declare function isVisible(notice: Notice, now?: Date, timeZone?: string): boolean;
export declare const EMPTY: Notice;
/**
 * Checks a stored value strictly. Anything that does not match the model exactly gives null:
 * an empty notice is better than showing garbage.
 */
export declare function parseNotice(value: unknown): Notice | null;
export type FormResult = {
    ok: true;
    notice: Notice;
} | {
    ok: false;
    errors: string[];
    draft: Notice;
};
/**
 * Reads the admin form. Fields: enabled ("yes"/"no"), text, until, entry-<n>-title,
 * entry-<n>-lines (one per line), entry-<n>-phone, entry-<n>-delete. An entry with no input
 * at all is dropped.
 */
export declare function noticeFromForm(form: FormData): FormResult;
