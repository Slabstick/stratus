// Function für die Seite mit dem Platzhalter (meist „/“): holt die fertige Seite über
// env.ASSETS, liest den Hinweis aus KV und setzt das HTML in <div data-stratus>. Fehlt das
// Binding, ist KV leer oder geht etwas schief, kommt die Seite unverändert: Sie darf nie an der
// Anzeige scheitern.

import { istSichtbar, leseHinweis, ZEITZONE, type Hinweis } from "./modell.ts";
import {
  SCHLUESSEL,
  type Handler,
  type StratusEnv,
  type Render,
} from "./umgebung.ts";

export const PLATZHALTER = "[data-stratus]";

export interface StartseiteOptionen {
  render: Render;
  /** Für „Anzeigen bis“. Standard: Europe/Berlin. */
  zeitzone?: string;
  /** Wie lange Browser die Seite behalten dürfen. Standard: 60. */
  cacheSekunden?: number;
}

interface RewriterElement {
  setInnerContent(inhalt: string, optionen: { html: boolean }): void;
}

interface Rewriter {
  on(selektor: string, handler: { element(element: RewriterElement): void }): Rewriter;
  transform(antwort: Response): Response;
}

function neuerRewriter(): Rewriter {
  const Klasse = (globalThis as unknown as { HTMLRewriter: new () => Rewriter }).HTMLRewriter;
  return new Klasse();
}

/** Die Anfrage ohne If-None-Match & Co.: Sonst käme 304 und der Hinweis bliebe alt. */
export function ohneBedingungen(anfrage: Request, url: URL | string = anfrage.url): Request {
  const kopf = new Headers(anfrage.headers);
  for (const name of ["If-None-Match", "If-Modified-Since", "If-Match", "If-Unmodified-Since", "If-Range", "Range"]) {
    kopf.delete(name);
  }
  return new Request(url, { method: anfrage.method, headers: kopf });
}

/** Rendert einen Hinweis, oder "" bei jedem Fehler. */
export function sicherRendern(render: Render, hinweis: Hinweis): string {
  try {
    return String(render(hinweis));
  } catch (fehler) {
    console.error("stratus: Render-Funktion fehlgeschlagen", fehler);
    return "";
  }
}

/** HTML für den Platzhalter, oder "" wenn nichts anzuzeigen ist oder etwas fehlt. */
export async function inhaltFuerStartseite(
  env: StratusEnv,
  render: Render,
  jetzt: Date = new Date(),
  zeitzone = ZEITZONE,
): Promise<string> {
  try {
    if (!env.STRATUS) return "";
    const gespeichert = await env.STRATUS.get(SCHLUESSEL);
    if (gespeichert === null) return "";
    const hinweis = leseHinweis(JSON.parse(gespeichert));
    if (!hinweis) {
      console.error("stratus: gespeicherter Eintrag passt nicht zum Datenmodell");
      return "";
    }
    if (!istSichtbar(hinweis, jetzt, zeitzone)) return "";
    return sicherRendern(render, hinweis);
  } catch (fehler) {
    console.error("stratus: KV nicht lesbar", fehler);
    return "";
  }
}

/**
 * Setzt `inhalt` in den Platzhalter einer HTML-Antwort. Andere Antworten (404, Weiterleitung,
 * kein HTML) gehen unverändert durch.
 */
export function einsetzen(seite: Response, inhalt: string): Response {
  const typ = seite.headers.get("Content-Type") ?? "";
  if (seite.status !== 200 || !typ.includes("text/html") || !seite.body || inhalt === "") {
    return seite;
  }
  return neuerRewriter()
    .on(PLATZHALTER, {
      element(element) {
        element.setInnerContent(inhalt, { html: true });
      },
    })
    .transform(seite);
}

export function startseite(optionen: StartseiteOptionen): Handler {
  const { render, zeitzone = ZEITZONE, cacheSekunden = 60 } = optionen;
  return async ({ request, env }) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return env.ASSETS.fetch(request);
    }
    const [seite, inhalt] = await Promise.all([
      env.ASSETS.fetch(ohneBedingungen(request)),
      request.method === "GET"
        ? inhaltFuerStartseite(env, render, new Date(), zeitzone)
        : Promise.resolve(""),
    ]);
    if (seite.status !== 200) return seite;
    const antwort = new Response(einsetzen(seite, inhalt).body, seite);
    antwort.headers.delete("ETag");
    antwort.headers.delete("Last-Modified");
    antwort.headers.delete("Content-Length");
    antwort.headers.set("Cache-Control", `public, max-age=${cacheSekunden}`);
    return antwort;
  };
}
