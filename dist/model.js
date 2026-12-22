// The fixed data model of the notice. Deliberately without configurable fields: whoever needs
// more is building a CMS, not using this package.
//
// User-facing messages (form errors) are German, like the admin page.
export const LIMITS = {
    text: 1000,
    title: 200,
    line: 200,
    linesPerEntry: 6,
    phone: 40,
    entries: 6,
};
export const TIME_ZONE = "Europe/Berlin";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^[0-9+()/\-\s]{3,}$/;
export function isDate(value) {
    if (!DATE.test(value))
        return false;
    const day = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}
export function isPhone(value) {
    return value.length <= LIMITS.phone && PHONE.test(value);
}
/** Today's date as YYYY-MM-DD in the given time zone. */
export function today(now = new Date(), timeZone = TIME_ZONE) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(now);
    const part = (type) => parts.find((p) => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
}
export function hasContent(notice) {
    return notice.text.trim() !== "" || notice.entries.length > 0;
}
export function isExpired(notice, now = new Date(), timeZone = TIME_ZONE) {
    return notice.until !== undefined && today(now, timeZone) >= notice.until;
}
/** Whether the notice shows on the page right now. */
export function isVisible(notice, now = new Date(), timeZone = TIME_ZONE) {
    return notice.enabled && hasContent(notice) && !isExpired(notice, now, timeZone);
}
export const EMPTY = { enabled: false, text: "", entries: [] };
function isText(value, limit) {
    return typeof value === "string" && value.length <= limit;
}
function parseEntry(value) {
    if (typeof value !== "object" || value === null)
        return null;
    const { title, lines, phone } = value;
    if (!isText(title, LIMITS.title) || title.trim() === "")
        return null;
    if (!Array.isArray(lines) ||
        lines.length > LIMITS.linesPerEntry ||
        !lines.every((line) => isText(line, LIMITS.line))) {
        return null;
    }
    if (phone !== undefined && (typeof phone !== "string" || !isPhone(phone)))
        return null;
    return phone === undefined ? { title, lines } : { title, lines, phone };
}
/**
 * Checks a stored value strictly. Anything that does not match the model exactly gives null:
 * an empty notice is better than showing garbage.
 */
export function parseNotice(value) {
    if (typeof value !== "object" || value === null)
        return null;
    const { enabled, text, until, entries } = value;
    if (typeof enabled !== "boolean")
        return null;
    if (!isText(text, LIMITS.text))
        return null;
    if (until !== undefined && (typeof until !== "string" || !isDate(until)))
        return null;
    if (!Array.isArray(entries) || entries.length > LIMITS.entries)
        return null;
    const parsed = entries.map(parseEntry);
    if (parsed.some((e) => e === null))
        return null;
    const notice = { enabled, text, entries: parsed };
    if (until !== undefined)
        notice.until = until;
    return notice;
}
/** Normalizes line breaks and trims whitespace around each line. */
function clean(value) {
    if (typeof value !== "string")
        return "";
    return value
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
/**
 * Reads the admin form. Fields: enabled ("yes"/"no"), text, until, entry-<n>-title,
 * entry-<n>-lines (one per line), entry-<n>-phone, entry-<n>-delete. An entry with no input
 * at all is dropped.
 */
export function noticeFromForm(form) {
    const errors = [];
    const text = clean(form.get("text"));
    const until = clean(form.get("until"));
    const enabled = form.get("enabled") === "yes";
    if (text.length > LIMITS.text) {
        errors.push(`Der Text ist zu lang (höchstens ${LIMITS.text} Zeichen).`);
    }
    if (until !== "" && !isDate(until)) {
        errors.push("Das Datum zum Ausblenden ist ungültig.");
    }
    const numbers = new Set();
    for (const name of form.keys()) {
        const match = /^entry-(\d{1,2})-/.exec(name);
        if (match)
            numbers.add(Number(match[1]));
    }
    const entries = [];
    for (const n of [...numbers].sort((a, b) => a - b)) {
        if (form.get(`entry-${n}-delete`) === "yes")
            continue;
        const title = clean(form.get(`entry-${n}-title`));
        const lines = clean(form.get(`entry-${n}-lines`))
            .split("\n")
            .filter((line) => line !== "");
        const phone = clean(form.get(`entry-${n}-phone`)).replace(/\n/g, " ");
        if (title === "" && lines.length === 0 && phone === "")
            continue;
        const nr = entries.length + 1;
        if (title === "")
            errors.push(`Eintrag ${nr}: Bitte einen Namen eintragen.`);
        if (title.length > LIMITS.title) {
            errors.push(`Eintrag ${nr}: Der Name ist zu lang (höchstens ${LIMITS.title} Zeichen).`);
        }
        if (lines.length > LIMITS.linesPerEntry) {
            errors.push(`Eintrag ${nr}: Höchstens ${LIMITS.linesPerEntry} weitere Zeilen.`);
        }
        if (lines.some((line) => line.length > LIMITS.line)) {
            errors.push(`Eintrag ${nr}: Eine Zeile ist zu lang (höchstens ${LIMITS.line} Zeichen).`);
        }
        if (phone !== "" && !isPhone(phone)) {
            errors.push(`Eintrag ${nr}: Die Telefonnummer darf nur Ziffern, Leerzeichen und + ( ) / - enthalten.`);
        }
        entries.push(phone === "" ? { title, lines } : { title, lines, phone });
    }
    if (entries.length > LIMITS.entries) {
        errors.push(`Höchstens ${LIMITS.entries} Einträge.`);
    }
    const draft = { enabled, text, entries };
    if (until !== "")
        draft.until = until;
    if (enabled && !hasContent(draft)) {
        errors.push("Die Anzeige ist eingeschaltet, aber leer. Bitte einen Text eintragen.");
    }
    return errors.length === 0 ? { ok: true, notice: draft } : { ok: false, errors, draft };
}
