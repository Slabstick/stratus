// Function für /verwaltung: Formular, Vorschau und Speichern. Die Prüfung des Access-Tokens
// läuft vor allem anderen und lässt sich nicht abschalten (Ausnahme nur unter localhost).

import { html, roh, type RohesHtml } from "./html.ts";
import {
  GRENZEN,
  hatInhalt,
  hinweisAusFormular,
  istAbgelaufen,
  istSichtbar,
  leseHinweis,
  LEER,
  ZEITZONE,
  type Eintrag,
  type Hinweis,
} from "./modell.ts";
import { einsetzen, ohneBedingungen, sicherRendern } from "./startseite.ts";
import {
  SCHLUESSEL,
  type Handler,
  type HinweisEnv,
  type Metadaten,
  type Render,
} from "./umgebung.ts";
import { pruefeZugang } from "./zugang.ts";

export const BASIS = "/verwaltung";

export interface VerwaltungOptionen {
  render: Render;
  /** Steht im Formular, solange noch nichts gespeichert ist. */
  vorlage?: Hinweis;
  /** Seite mit dem Platzhalter, für die Vorschau. Standard: „/“. */
  seite?: string;
  /** Für „Anzeigen bis“. Standard: Europe/Berlin. */
  zeitzone?: string;
}

interface Formularzustand {
  hinweis: Hinweis;
  fehler: string[];
  meldung?: string;
  status: string;
}

function datumDeutsch(iso: string): string {
  const [jahr, monat, tag] = iso.split("-");
  return `${tag}.${monat}.${jahr}`;
}

function zeitpunktDeutsch(iso: string, zeitzone: string): string {
  const zeit = new Date(iso);
  if (Number.isNaN(zeit.getTime())) return "";
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: zeitzone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(zeit);
}

export function statusText(hinweis: Hinweis | null, jetzt: Date, zeitzone: string): string {
  if (!hinweis) return "Noch nichts gespeichert. Auf der Startseite ist keine Anzeige zu sehen.";
  if (!hinweis.anzeigen) return "Ausgeblendet. Auf der Startseite ist keine Anzeige zu sehen.";
  if (!hatInhalt(hinweis)) return "Leer. Auf der Startseite ist keine Anzeige zu sehen.";
  if (istAbgelaufen(hinweis, jetzt, zeitzone) && hinweis.bis) {
    return `Seit ${datumDeutsch(hinweis.bis)} automatisch ausgeblendet. Auf der Startseite ist keine Anzeige zu sehen.`;
  }
  if (istSichtbar(hinweis, jetzt, zeitzone) && hinweis.bis) {
    return `Wird auf der Startseite angezeigt und verschwindet am ${datumDeutsch(hinweis.bis)} um 0 Uhr.`;
  }
  return "Wird auf der Startseite angezeigt.";
}

function sicherheitsKopf(nonce: string): Headers {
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

function neueNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

const STIL = `
:root { color-scheme: light; --akzent: #1f5f8b; --rand: #c9ced6; --fehler: #a11d2b; }
* { box-sizing: border-box; }
body { margin: 0; font: 1.0625rem/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1b1e23; background: #f4f5f7; }
main { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem 4rem; }
h1 { font-size: 1.6rem; margin: 0 0 .5rem; }
h2 { font-size: 1.2rem; margin: 2rem 0 .25rem; }
.status { margin: 0 0 1.5rem; padding: .75rem 1rem; background: #fff; border-left: 4px solid var(--akzent); }
.meldung { padding: .75rem 1rem; background: #e6f4ea; border-left: 4px solid #1e7d3a; }
.fehler { padding: .75rem 1rem; background: #fdecee; border-left: 4px solid var(--fehler); color: var(--fehler); }
.fehler ul { margin: .25rem 0 0; padding-left: 1.25rem; }
fieldset { border: 1px solid var(--rand); border-radius: .5rem; background: #fff; margin: 1rem 0; padding: .75rem 1rem 1rem; }
legend { font-weight: 600; padding: 0 .25rem; }
label { display: block; font-weight: 600; margin-top: .75rem; }
.wahl label { font-weight: 400; margin-top: .25rem; }
.hilfe { display: block; font-weight: 400; color: #555b66; font-size: .95rem; }
input[type=text], input[type=tel], input[type=date], textarea { display: block; width: 100%; margin-top: .25rem; padding: .5rem .6rem; font: inherit; border: 1px solid var(--rand); border-radius: .375rem; background: #fff; }
textarea { resize: vertical; }
.loeschen { font-weight: 400; }
.knoepfe { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
button { font: inherit; font-weight: 600; padding: .65rem 1.25rem; border-radius: .375rem; border: 2px solid var(--akzent); cursor: pointer; }
.speichern { background: var(--akzent); color: #fff; }
.vorschau-knopf { background: #fff; color: var(--akzent); }
.hinweis-regel { font-size: .95rem; color: #555b66; }
iframe { display: block; width: 100%; height: 40rem; border: 1px solid var(--rand); border-radius: .5rem; background: #fff; }
`;

const SKRIPT = `
const formular = document.getElementById("formular");
const knopf = document.getElementById("vorschau-knopf");
let warten;
const zeigen = () => formular.requestSubmit(knopf);
formular.addEventListener("input", () => { clearTimeout(warten); warten = setTimeout(zeigen, 700); });
zeigen();
`;

function eintragFelder(eintrag: Eintrag | null, n: number): RohesHtml {
  const id = (feld: string) => `eintrag-${n}-${feld}`;
  return html`<fieldset>
  <legend>${eintrag ? `Eintrag ${n + 1}` : "Neuer Eintrag"}</legend>
  <label for="${id("titel")}">Name<span class="hilfe">Zum Beispiel der Name einer Praxis. Bei Bedarf zwei Zeilen.</span></label>
  <textarea id="${id("titel")}" name="${id("titel")}" rows="2" maxlength="${GRENZEN.titel}">${eintrag?.titel ?? ""}</textarea>
  <label for="${id("zeilen")}">Weitere Angaben<span class="hilfe">Eine Angabe pro Zeile, zum Beispiel Straße und Ort.</span></label>
  <textarea id="${id("zeilen")}" name="${id("zeilen")}" rows="3">${eintrag?.zeilen.join("\n") ?? ""}</textarea>
  <label for="${id("telefon")}">Telefon</label>
  <input type="tel" id="${id("telefon")}" name="${id("telefon")}" maxlength="${GRENZEN.telefon}" value="${eintrag?.telefon ?? ""}">
  ${eintrag ? html`<label class="loeschen"><input type="checkbox" name="${id("loeschen")}" value="ja"> Diesen Eintrag löschen</label>` : ""}
</fieldset>`;
}

function formularSeite(zustand: Formularzustand, nonce: string): string {
  const { hinweis, fehler, meldung, status } = zustand;
  const eintraege = hinweis.eintraege.map((e, n) => eintragFelder(e, n));
  if (hinweis.eintraege.length < GRENZEN.eintraege) {
    eintraege.push(eintragFelder(null, hinweis.eintraege.length));
  }
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Hinweis auf der Startseite</title>
<style nonce="${nonce}">${roh(STIL)}</style>
</head>
<body>
<main>
<h1>Hinweis auf der Startseite</h1>
<p class="status"><strong>Gerade:</strong> ${status}</p>
${meldung ? html`<p class="meldung" role="status">${meldung}</p>` : ""}
${fehler.length > 0 ? html`<div class="fehler" role="alert">Bitte prüfen Sie Ihre Angaben, es wurde noch nichts gespeichert:<ul>${fehler.map((f) => html`<li>${f}</li>`)}</ul></div>` : ""}
<form id="formular" method="post" action="${BASIS}/">
<fieldset class="wahl">
  <legend>Anzeige</legend>
  <label><input type="radio" name="anzeigen" value="ja"${roh(hinweis.anzeigen ? " checked" : "")}> Auf der Startseite zeigen</label>
  <label><input type="radio" name="anzeigen" value="nein"${roh(hinweis.anzeigen ? "" : " checked")}> Ausblenden (Text und Einträge bleiben hier gespeichert)</label>
</fieldset>
<label for="text">Text</label>
<textarea id="text" name="text" rows="4" maxlength="${GRENZEN.text}">${hinweis.text}</textarea>
<label for="bis">Automatisch ausblenden am (freiwillig)<span class="hilfe">Ab 0 Uhr an diesem Tag ist die Anzeige verschwunden. Leer lassen, wenn sie bleiben soll, bis Sie sie ausblenden.</span></label>
<input type="date" id="bis" name="bis" value="${hinweis.bis ?? ""}">
<h2>Einträge (freiwillig)</h2>
<p class="hilfe">Erscheinen unter dem Text, zum Beispiel Vertretungen mit Anschrift und Telefon. Leere Einträge fallen weg.</p>
${eintraege}
<p class="hinweis-regel">Die Anzeige ist öffentlich. Bitte keine Angaben zur Gesundheit von Personen und keine anderen vertraulichen Daten eintragen.</p>
<div class="knoepfe">
  <button type="submit" id="vorschau-knopf" class="vorschau-knopf" formaction="${BASIS}/vorschau" formtarget="vorschau">Vorschau aktualisieren</button>
  <button type="submit" class="speichern">Speichern</button>
</div>
</form>
<h2>Vorschau</h2>
<p class="hilfe">So sieht die Startseite mit Ihren Angaben aus, auch wenn die Anzeige ausgeblendet ist. Nach dem Speichern ist die Änderung spätestens nach einer Minute online.</p>
<iframe name="vorschau" title="Vorschau der Startseite" src="about:blank"></iframe>
</main>
<script nonce="${nonce}">${roh(SKRIPT)}</script>
</body>
</html>`.html;
}

function einfacheSeite(status: number, titel: string, text: string): Response {
  const nonce = neueNonce();
  const seite = html`<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${titel}</title>
<style nonce="${nonce}">${roh(STIL)}</style></head>
<body><main><h1>${titel}</h1><p>${text}</p></main></body></html>`;
  return new Response(seite.html, { status, headers: sicherheitsKopf(nonce) });
}

function gleicherUrsprung(anfrage: Request): boolean {
  const herkunft = anfrage.headers.get("Origin");
  if (herkunft) return herkunft === new URL(anfrage.url).origin;
  return anfrage.headers.get("Sec-Fetch-Site") === "same-origin";
}

async function lesen(
  env: HinweisEnv,
): Promise<{ hinweis: Hinweis | null; gespeichert?: string; kaputt: boolean }> {
  if (!env.HINWEIS) throw new Error("KV-Binding HINWEIS fehlt");
  const { value, metadata } = await env.HINWEIS.getWithMetadata<Metadaten>(SCHLUESSEL);
  if (value === null) return { hinweis: null, kaputt: false };
  let hinweis: Hinweis | null = null;
  try {
    hinweis = leseHinweis(JSON.parse(value));
  } catch {
    hinweis = null;
  }
  return { hinweis, gespeichert: metadata?.gespeichert, kaputt: hinweis === null };
}

function formularAntwort(zustand: Formularzustand, status = 200): Response {
  const nonce = neueNonce();
  return new Response(formularSeite(zustand, nonce), { status, headers: sicherheitsKopf(nonce) });
}

const KEIN_SPEICHER =
  "Der Speicher ist nicht eingerichtet (KV-Binding „HINWEIS“ fehlt). Bitte an die Person wenden, die die Website betreut.";

export function verwaltung(optionen: VerwaltungOptionen): Handler {
  const { render, vorlage, seite = "/", zeitzone = ZEITZONE } = optionen;

  async function zeigeFormular(env: HinweisEnv, meldung?: string): Promise<Response> {
    let gelesen;
    try {
      gelesen = await lesen(env);
    } catch (fehler) {
      console.error("hinweis:", fehler);
      return einfacheSeite(500, "Hinweis auf der Startseite", KEIN_SPEICHER);
    }
    const jetzt = new Date();
    let status = statusText(gelesen.hinweis, jetzt, zeitzone);
    if (gelesen.gespeichert) {
      status += ` Zuletzt gespeichert: ${zeitpunktDeutsch(gelesen.gespeichert, zeitzone)}.`;
    }
    const fehler = gelesen.kaputt
      ? ["Der gespeicherte Eintrag war nicht lesbar. Bitte neu ausfüllen und speichern."]
      : [];
    const hinweis = gelesen.hinweis ?? (gelesen.kaputt ? LEER : (vorlage ?? LEER));
    return formularAntwort({ hinweis, fehler, meldung, status });
  }

  async function speichern(request: Request, env: HinweisEnv): Promise<Response> {
    const ergebnis = hinweisAusFormular(await request.formData());
    if (!ergebnis.ok) {
      return formularAntwort(
        {
          hinweis: ergebnis.entwurf,
          fehler: ergebnis.fehler,
          status: "Nicht gespeichert, siehe unten.",
        },
        422,
      );
    }
    if (!env.HINWEIS) return einfacheSeite(500, "Nicht gespeichert", KEIN_SPEICHER);
    const metadaten: Metadaten = { gespeichert: new Date().toISOString() };
    await env.HINWEIS.put(SCHLUESSEL, JSON.stringify(ergebnis.hinweis), { metadata: metadaten });
    return new Response(null, {
      status: 303,
      headers: { Location: `${BASIS}/?gespeichert=1`, "Cache-Control": "no-store" },
    });
  }

  async function vorschau(request: Request, env: HinweisEnv): Promise<Response> {
    const ergebnis = hinweisAusFormular(await request.formData());
    const entwurf = ergebnis.ok ? ergebnis.hinweis : ergebnis.entwurf;
    const inhalt = hatInhalt(entwurf) ? sicherRendern(render, entwurf) : "";
    const adresse = new URL(seite, request.url);
    const startseite = await env.ASSETS.fetch(ohneBedingungen(new Request(adresse), adresse));
    const antwort = new Response(einsetzen(startseite, inhalt).body, startseite);
    for (const name of ["ETag", "Last-Modified", "Content-Length", "X-Frame-Options"]) {
      antwort.headers.delete(name);
    }
    antwort.headers.set("Cache-Control", "no-store");
    antwort.headers.set("X-Robots-Tag", "noindex, nofollow");
    const csp = antwort.headers.get("Content-Security-Policy");
    if (csp) {
      antwort.headers.set(
        "Content-Security-Policy",
        csp.replace(/frame-ancestors[^;]*/i, "frame-ancestors 'self'"),
      );
    }
    return antwort;
  }

  return async ({ request, env }) => {
    const zugang = await pruefeZugang(request, env);
    if (!zugang.ok) {
      return einfacheSeite(
        403,
        "Kein Zugang",
        `Diese Seite ist nur nach Anmeldung erreichbar (${zugang.grund}).`,
      );
    }
    const url = new URL(request.url);
    const pfad = url.pathname.replace(/\/+$/, "");
    const methode = request.method;

    if (methode === "POST" && !gleicherUrsprung(request)) {
      return einfacheSeite(403, "Kein Zugang", "Die Anfrage kam nicht von dieser Seite.");
    }
    if (pfad === BASIS) {
      if (methode === "GET" || methode === "HEAD") {
        const meldung = url.searchParams.has("gespeichert")
          ? "Gespeichert. Auf der Startseite ist die Änderung spätestens nach einer Minute zu sehen."
          : undefined;
        return zeigeFormular(env, meldung);
      }
      if (methode === "POST") {
        try {
          return await speichern(request, env);
        } catch (fehler) {
          console.error("hinweis: Speichern fehlgeschlagen", fehler);
          return einfacheSeite(500, "Nicht gespeichert", "Beim Speichern ging etwas schief. Bitte noch einmal versuchen.");
        }
      }
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    if (pfad === `${BASIS}/vorschau`) {
      if (methode === "POST") return vorschau(request, env);
      return Response.redirect(new URL(`${BASIS}/`, url).toString(), 303);
    }
    return einfacheSeite(404, "Nicht gefunden", "Diese Seite gibt es nicht.");
  };
}

