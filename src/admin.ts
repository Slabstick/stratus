// Function for /verwaltung: form, preview and saving. The Access check runs before anything
// else and cannot be switched off (the only exception is localhost).
//
// The admin page is German, so all text the user sees here is German.

import { html, raw, type RawHtml } from "./html.ts";
import {
  EMPTY,
  hasContent,
  isExpired,
  isVisible,
  LIMITS,
  noticeFromForm,
  parseNotice,
  TIME_ZONE,
  type Entry,
  type Notice,
} from "./model.ts";
import { inject, safeRender, withoutConditionals } from "./homepage.ts";
import { KEY, type Handler, type Metadata, type Render, type StratusEnv } from "./env.ts";
import { checkAccess } from "./access.ts";

export const BASE = "/verwaltung";

export interface AdminOptions {
  render: Render;
  /** Fills the form as long as nothing is saved yet, e.g. a first notice when moving a site. */
  initial?: Notice;
  /** The page with the placeholder, for the preview. Default: "/". */
  page?: string;
  /** For "until". Default: Europe/Berlin. */
  timeZone?: string;
  /** How the admin page addresses its users: formal "sie" (default) or informal "du". */
  address?: Address;
}

export type Address = "sie" | "du";

/** The only sentences that depend on the form of address; everything else is neutral. */
interface Texts {
  errorsIntro: string;
  untilHelp: string;
  previewHelp: string;
  guideSaving: string;
}

export const TEXTS: Record<Address, Texts> = {
  sie: {
    errorsIntro: "Bitte prüfen Sie Ihre Angaben, es wurde noch nichts gespeichert:",
    untilHelp:
      "Ab 0 Uhr an diesem Tag ist die Anzeige verschwunden. Leer lassen, wenn sie bleiben soll, bis Sie sie ausblenden.",
    previewHelp:
      "So sieht die Startseite mit Ihren Angaben aus, auch wenn die Anzeige ausgeblendet ist. Nach dem Speichern ist die Änderung spätestens nach einer Minute online.",
    guideSaving:
      "Die Vorschau unten zeigt beim Tippen, wie die Startseite aussehen wird. Öffentlich wird erst, was Sie speichern, spätestens nach einer Minute.",
  },
  du: {
    errorsIntro: "Bitte prüfe deine Angaben, es wurde noch nichts gespeichert:",
    untilHelp:
      "Ab 0 Uhr an diesem Tag ist die Anzeige verschwunden. Leer lassen, wenn sie bleiben soll, bis du sie ausblendest.",
    previewHelp:
      "So sieht die Startseite mit deinen Angaben aus, auch wenn die Anzeige ausgeblendet ist. Nach dem Speichern ist die Änderung spätestens nach einer Minute online.",
    guideSaving:
      "Die Vorschau unten zeigt beim Tippen, wie die Startseite aussehen wird. Öffentlich wird erst, was du speicherst, spätestens nach einer Minute.",
  },
};

interface FormState {
  texts: Texts;
  notice: Notice;
  errors: string[];
  message?: string;
  status: string;
}

function germanDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

function germanDateTime(iso: string, timeZone: string): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return "";
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(time);
}

export function statusText(notice: Notice | null, now: Date, timeZone: string): string {
  if (!notice) return "Noch nichts gespeichert. Auf der Startseite ist keine Anzeige zu sehen.";
  if (!notice.enabled) return "Ausgeblendet. Auf der Startseite ist keine Anzeige zu sehen.";
  if (!hasContent(notice)) return "Leer. Auf der Startseite ist keine Anzeige zu sehen.";
  if (isExpired(notice, now, timeZone) && notice.until) {
    return `Seit ${germanDate(notice.until)} automatisch ausgeblendet. Auf der Startseite ist keine Anzeige zu sehen.`;
  }
  if (isVisible(notice, now, timeZone) && notice.until) {
    return `Wird auf der Startseite angezeigt und verschwindet am ${germanDate(notice.until)} um 0 Uhr.`;
  }
  return "Wird auf der Startseite angezeigt.";
}

function securityHeaders(nonce: string): Headers {
  return new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": [
      "default-src 'none'",
      `style-src 'nonce-${nonce}'`,
      `script-src 'nonce-${nonce}'`,
      "img-src 'self'",
      "frame-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ].join("; "),
  });
}

function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

const STYLE = `
:root { color-scheme: light; --accent: #1f5f8b; --border: #c9ced6; --error: #a11d2b; }
* { box-sizing: border-box; }
body { margin: 0; font: 1.0625rem/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1b1e23; background: #f4f5f7; }
main { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem 4rem; }
h1 { font-size: 1.6rem; margin: 0 0 .5rem; }
h2 { font-size: 1.2rem; margin: 2rem 0 .25rem; }
.status { margin: 0 0 1.5rem; padding: .75rem 1rem; background: #fff; border-left: 4px solid var(--accent); }
.message { padding: .75rem 1rem; background: #e6f4ea; border-left: 4px solid #1e7d3a; }
.errors { padding: .75rem 1rem; background: #fdecee; border-left: 4px solid var(--error); color: var(--error); }
.errors ul { margin: .25rem 0 0; padding-left: 1.25rem; }
fieldset { border: 1px solid var(--border); border-radius: .5rem; background: #fff; margin: 1rem 0; padding: .75rem 1rem 1rem; }
legend { font-weight: 600; padding: 0 .25rem; }
label { display: block; font-weight: 600; margin-top: .75rem; }
.choice label { font-weight: 400; margin-top: .25rem; }
.help { display: block; font-weight: 400; color: #555b66; font-size: .95rem; }
input[type=text], input[type=tel], input[type=date], textarea { display: block; width: 100%; margin-top: .25rem; padding: .5rem .6rem; font: inherit; border: 1px solid var(--border); border-radius: .375rem; background: #fff; }
textarea { resize: vertical; }
.delete { font-weight: 400; }
.buttons { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
button { font: inherit; font-weight: 600; padding: .65rem 1.25rem; border-radius: .375rem; border: 2px solid var(--accent); cursor: pointer; }
.save { background: var(--accent); color: #fff; }
.preview-button { background: #fff; color: var(--accent); }
.privacy { font-size: .95rem; color: #555b66; }
.guide { margin: 0 0 1.5rem; background: #fff; border: 1px solid var(--border); border-radius: .5rem; }
.guide summary { cursor: pointer; padding: .6rem 1rem; font-weight: 600; color: var(--accent); }
.guide[open] summary { border-bottom: 1px solid var(--border); }
.guide div { padding: .25rem 1rem .75rem; }
.guide h2 { font-size: 1rem; margin: .9rem 0 .2rem; }
.guide p, .guide ul { margin: 0 0 .5rem; }
.guide ul { padding-left: 1.25rem; }
iframe { display: block; width: 100%; height: 40rem; border: 1px solid var(--border); border-radius: .5rem; background: #fff; }
`;

const SCRIPT = `
const form = document.getElementById("form");
const button = document.getElementById("preview-button");
let timer;
const show = () => form.requestSubmit(button);
form.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(show, 700); });
show();
`;

function entryFields(entry: Entry | null, n: number): RawHtml {
  const id = (field: string) => `entry-${n}-${field}`;
  return html`<fieldset>
  <legend>${entry ? `Eintrag ${n + 1}` : "Neuer Eintrag"}</legend>
  <label for="${id("title")}">Name<span class="help">Zum Beispiel der Name einer Praxis. Bei Bedarf zwei Zeilen.</span></label>
  <textarea id="${id("title")}" name="${id("title")}" rows="2" maxlength="${LIMITS.title}">${entry?.title ?? ""}</textarea>
  <label for="${id("lines")}">Weitere Angaben<span class="help">Eine Angabe pro Zeile, zum Beispiel Straße und Ort.</span></label>
  <textarea id="${id("lines")}" name="${id("lines")}" rows="3">${entry?.lines.join("\n") ?? ""}</textarea>
  <label for="${id("phone")}">Telefon</label>
  <input type="tel" id="${id("phone")}" name="${id("phone")}" maxlength="${LIMITS.phone}" value="${entry?.phone ?? ""}">
  ${entry ? html`<label class="delete"><input type="checkbox" name="${id("delete")}" value="yes"> Diesen Eintrag löschen</label>` : ""}
</fieldset>`;
}

/** Short help behind a disclosure, so the form stays uncluttered. */
function guide(texts: Texts): RawHtml {
  return html`<details class="guide">
<summary>So funktioniert diese Seite</summary>
<div>
<h2>Anzeigen und ausblenden</h2>
<p>„Auf der Startseite zeigen“ oder „Ausblenden“ wählen und speichern. Ausgeblendet bleibt alles hier gespeichert und lässt sich später wieder zeigen.</p>
<h2>Text und Datum</h2>
<p>Zeilenumbrüche im Text erscheinen auch auf der Startseite. Bei „Automatisch ausblenden am“ verschwindet die Anzeige ab 0 Uhr an diesem Tag von selbst, der Inhalt bleibt hier stehen. Wer sie danach wieder zeigen will, setzt ein neues Datum oder leert das Feld. Ein Datum in der Vergangenheit blendet sofort aus.</p>
<h2>Einträge</h2>
<ul>
<li>Unter den Einträgen steht immer ein leerer „Neuer Eintrag“. Ausfüllen und speichern, dann erscheint der nächste leere.</li>
<li>Höchstens ${LIMITS.entries} Einträge mit je bis zu ${LIMITS.linesPerEntry} weiteren Zeilen.</li>
<li>Entfernen: Haken bei „Diesen Eintrag löschen“ setzen und speichern.</li>
</ul>
<h2>Vorschau und Speichern</h2>
<p>${texts.guideSaving}</p>
<h2>Anmeldung</h2>
<p>Ist die Anmeldung abgelaufen, erscheint wieder die Anmeldeseite. Dort die eigene E-Mail-Adresse eingeben und den Code aus der Mail eintragen.</p>
</div>
</details>`;
}

function formPage(state: FormState, nonce: string): string {
  const { notice, errors, message, status, texts } = state;
  const entries = notice.entries.map((e, n) => entryFields(e, n));
  if (notice.entries.length < LIMITS.entries) {
    entries.push(entryFields(null, notice.entries.length));
  }
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Hinweis auf der Startseite</title>
<style nonce="${nonce}">${raw(STYLE)}</style>
</head>
<body>
<main>
<h1>Hinweis auf der Startseite</h1>
<p class="status"><strong>Gerade:</strong> ${status}</p>
${guide(texts)}
${message ? html`<p class="message" role="status">${message}</p>` : ""}
${errors.length > 0 ? html`<div class="errors" role="alert">${texts.errorsIntro}<ul>${errors.map((e) => html`<li>${e}</li>`)}</ul></div>` : ""}
<form id="form" method="post" action="${BASE}/">
<fieldset class="choice">
  <legend>Anzeige</legend>
  <label><input type="radio" name="enabled" value="yes"${raw(notice.enabled ? " checked" : "")}> Auf der Startseite zeigen</label>
  <label><input type="radio" name="enabled" value="no"${raw(notice.enabled ? "" : " checked")}> Ausblenden (Text und Einträge bleiben hier gespeichert)</label>
</fieldset>
<label for="text">Text</label>
<textarea id="text" name="text" rows="4" maxlength="${LIMITS.text}">${notice.text}</textarea>
<label for="until">Automatisch ausblenden am (freiwillig)<span class="help">${texts.untilHelp}</span></label>
<input type="date" id="until" name="until" value="${notice.until ?? ""}">
<h2>Einträge (freiwillig)</h2>
<p class="help">Erscheinen unter dem Text, zum Beispiel Vertretungen mit Anschrift und Telefon. Leere Einträge fallen weg.</p>
${entries}
<p class="privacy">Die Anzeige ist öffentlich. Bitte keine Angaben zur Gesundheit von Personen und keine anderen vertraulichen Daten eintragen.</p>
<div class="buttons">
  <button type="submit" id="preview-button" class="preview-button" formaction="${BASE}/vorschau" formtarget="preview">Vorschau aktualisieren</button>
  <button type="submit" class="save">Speichern</button>
</div>
</form>
<h2>Vorschau</h2>
<p class="help">${texts.previewHelp}</p>
<iframe name="preview" title="Vorschau der Startseite" src="about:blank"></iframe>
</main>
<script nonce="${nonce}">${raw(SCRIPT)}</script>
</body>
</html>`.html;
}

function simplePage(status: number, title: string, text: string): Response {
  const nonce = newNonce();
  const page = html`<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title}</title>
<style nonce="${nonce}">${raw(STYLE)}</style></head>
<body><main><h1>${title}</h1><p>${text}</p></main></body></html>`;
  return new Response(page.html, { status, headers: securityHeaders(nonce) });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (origin) return origin === new URL(request.url).origin;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

async function load(
  env: StratusEnv,
): Promise<{ notice: Notice | null; savedAt?: string; broken: boolean }> {
  if (!env.STRATUS) throw new Error("KV binding STRATUS missing");
  const { value, metadata } = await env.STRATUS.getWithMetadata<Metadata>(KEY);
  if (value === null) return { notice: null, broken: false };
  let notice: Notice | null = null;
  try {
    notice = parseNotice(JSON.parse(value));
  } catch {
    notice = null;
  }
  return { notice, savedAt: metadata?.savedAt, broken: notice === null };
}

function formResponse(state: FormState, status = 200): Response {
  const nonce = newNonce();
  return new Response(formPage(state, nonce), { status, headers: securityHeaders(nonce) });
}

const NO_STORAGE =
  "Der Speicher ist nicht eingerichtet (KV-Binding „STRATUS“ fehlt). Bitte an die Person wenden, die die Website betreut.";

export function admin(options: AdminOptions): Handler {
  const { render, initial, page = "/", timeZone = TIME_ZONE, address = "sie" } = options;
  const texts = TEXTS[address];

  async function showForm(env: StratusEnv, message?: string): Promise<Response> {
    let loaded;
    try {
      loaded = await load(env);
    } catch (error) {
      console.error("stratus:", error);
      return simplePage(500, "Hinweis auf der Startseite", NO_STORAGE);
    }
    let status = statusText(loaded.notice, new Date(), timeZone);
    if (loaded.savedAt) {
      status += ` Zuletzt gespeichert: ${germanDateTime(loaded.savedAt, timeZone)}.`;
    }
    const errors = loaded.broken
      ? ["Der gespeicherte Eintrag war nicht lesbar. Bitte neu ausfüllen und speichern."]
      : [];
    const notice = loaded.notice ?? (loaded.broken ? EMPTY : (initial ?? EMPTY));
    return formResponse({ notice, errors, message, status, texts });
  }

  async function save(request: Request, env: StratusEnv): Promise<Response> {
    const result = noticeFromForm(await request.formData());
    if (!result.ok) {
      return formResponse(
        { notice: result.draft, errors: result.errors, status: "Nicht gespeichert, siehe unten.", texts },
        422,
      );
    }
    if (!env.STRATUS) return simplePage(500, "Nicht gespeichert", NO_STORAGE);
    const metadata: Metadata = { savedAt: new Date().toISOString() };
    await env.STRATUS.put(KEY, JSON.stringify(result.notice), { metadata });
    return new Response(null, {
      status: 303,
      headers: { Location: `${BASE}/?gespeichert=1`, "Cache-Control": "no-store" },
    });
  }

  async function preview(request: Request, env: StratusEnv): Promise<Response> {
    const result = noticeFromForm(await request.formData());
    const draft = result.ok ? result.notice : result.draft;
    const content = hasContent(draft) ? safeRender(render, draft) : "";
    const url = new URL(page, request.url);
    const homepage = await env.ASSETS.fetch(withoutConditionals(new Request(url), url));
    const response = new Response(inject(homepage, content).body, homepage);
    for (const name of ["ETag", "Last-Modified", "Content-Length", "X-Frame-Options"]) {
      response.headers.delete(name);
    }
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    const csp = response.headers.get("Content-Security-Policy");
    if (csp) {
      response.headers.set(
        "Content-Security-Policy",
        csp.replace(/frame-ancestors[^;]*/i, "frame-ancestors 'self'"),
      );
    }
    return response;
  }

  return async ({ request, env }) => {
    const access = await checkAccess(request, env);
    if (!access.ok) {
      return simplePage(
        403,
        "Kein Zugang",
        `Diese Seite ist nur nach Anmeldung erreichbar (${access.reason}).`,
      );
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    const method = request.method;

    if (method === "POST" && !sameOrigin(request)) {
      return simplePage(403, "Kein Zugang", "Die Anfrage kam nicht von dieser Seite.");
    }
    if (path === BASE) {
      if (method === "GET" || method === "HEAD") {
        const message = url.searchParams.has("gespeichert")
          ? "Gespeichert. Auf der Startseite ist die Änderung spätestens nach einer Minute zu sehen."
          : undefined;
        return showForm(env, message);
      }
      if (method === "POST") {
        try {
          return await save(request, env);
        } catch (error) {
          console.error("stratus: saving failed", error);
          return simplePage(
            500,
            "Nicht gespeichert",
            "Beim Speichern ging etwas schief. Bitte noch einmal versuchen.",
          );
        }
      }
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    if (path === `${BASE}/vorschau`) {
      if (method === "POST") return preview(request, env);
      return Response.redirect(new URL(`${BASE}/`, url).toString(), 303);
    }
    return simplePage(404, "Nicht gefunden", "Diese Seite gibt es nicht.");
  };
}
