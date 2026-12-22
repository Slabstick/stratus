// A small HTML tool for the site's render function: values in the template are escaped,
// arrays are joined, and finished HTML from html`` or raw() passes through unchanged.

export class RawHtml {
  readonly html: string;
  constructor(html: string) {
    this.html = html;
  }
  toString(): string {
    return this.html;
  }
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

/** Finished HTML that must not be escaped. Only for your own fixed markup. */
export function raw(html: string): RawHtml {
  return new RawHtml(html);
}

function interpolate(value: unknown): string {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof RawHtml) return value.html;
  if (Array.isArray(value)) return value.map(interpolate).join("");
  return escapeHtml(String(value));
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): RawHtml {
  let result = strings[0] ?? "";
  values.forEach((value, i) => {
    result += interpolate(value) + (strings[i + 1] ?? "");
  });
  return new RawHtml(result);
}

/** Splits text into trimmed lines, dropping empty ones. */
export function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * Text with line breaks as HTML with <br>. Each line can first go through `transform`, e.g. to
 * insert non-breaking spaces.
 */
export function withLineBreaks(
  text: string,
  transform: (line: string) => string = (line) => line,
): RawHtml {
  return raw(
    splitLines(text)
      .map((line) => escapeHtml(transform(line)))
      .join("<br>"),
  );
}

/** "01234 56789" → "tel:0123456789", "+49 (0)30 1234" → "tel:+49301234". */
export function telLink(phone: string): string {
  const digits = phone.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("+") ? "+" : ""}${digits.replace(/\+/g, "")}`;
}
