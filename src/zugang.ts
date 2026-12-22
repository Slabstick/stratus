// Prüft das Token von Cloudflare Access (Header Cf-Access-Jwt-Assertion). Access schützt nur
// die Domains, für die eine Anwendung eingetragen ist. Unter *.pages.dev und den
// Vorschau-Adressen wäre /verwaltung sonst offen. Darum prüft die Function selbst: Signatur
// gegen die Schlüssel des Teams, Aussteller, Audience und Gültigkeit.

import type { StratusEnv } from "./umgebung.ts";

export type Zugang = { ok: true; email?: string } | { ok: false; grund: string };

interface Schluessel {
  kid?: string;
  kty?: string;
  [feld: string]: unknown;
}

interface Zwischenspeicher {
  schluessel: Schluessel[];
  geholt: number;
}

const SPIELRAUM_SEKUNDEN = 60;
const SCHLUESSEL_GUELTIG_MS = 60 * 60 * 1000;
const NEU_HOLEN_FRUEHESTENS_MS = 60 * 1000;
const zwischenspeicher = new Map<string, Zwischenspeicher>();
const LOKALE_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** „muster“, „muster.cloudflareaccess.com“ oder „https://muster.cloudflareaccess.com/“. */
export function teamDomain(eingabe: string): string {
  const domain = eingabe
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .toLowerCase();
  return domain.includes(".") ? domain : `${domain}.cloudflareaccess.com`;
}

function base64url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binaer = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binaer.length);
  for (let i = 0; i < binaer.length; i++) bytes[i] = binaer.charCodeAt(i);
  return bytes;
}

function leseJson(teil: string): Record<string, unknown> | null {
  try {
    const wert: unknown = JSON.parse(new TextDecoder().decode(base64url(teil)));
    return typeof wert === "object" && wert !== null ? (wert as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function holeSchluessel(domain: string, neu: boolean): Promise<Schluessel[]> {
  const gespeichert = zwischenspeicher.get(domain);
  const alter = gespeichert ? Date.now() - gespeichert.geholt : Infinity;
  if (gespeichert && alter < SCHLUESSEL_GUELTIG_MS && !(neu && alter > NEU_HOLEN_FRUEHESTENS_MS)) {
    return gespeichert.schluessel;
  }
  const antwort = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!antwort.ok) throw new Error(`Schlüssel nicht abrufbar (${antwort.status})`);
  const { keys } = (await antwort.json()) as { keys?: Schluessel[] };
  const schluessel = Array.isArray(keys) ? keys : [];
  zwischenspeicher.set(domain, { schluessel, geholt: Date.now() });
  return schluessel;
}

async function signaturStimmt(
  schluessel: Schluessel,
  eingabe: string,
  signatur: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const algorithmus = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey(
    "jwk",
    schluessel as JsonWebKey,
    algorithmus,
    false,
    ["verify"],
  );
  return crypto.subtle.verify(algorithmus, key, signatur, new TextEncoder().encode(eingabe));
}

/** Prüft ein Access-Token. Gibt nie eine Ausnahme weiter: im Zweifel kein Zugang. */
export async function pruefeToken(
  token: string,
  team: string,
  audience: string,
  jetzt: Date = new Date(),
): Promise<Zugang> {
  try {
    const domain = teamDomain(team);
    const teile = token.split(".");
    if (teile.length !== 3) return { ok: false, grund: "Token unlesbar" };
    const [kopfTeil = "", inhaltTeil = "", signaturTeil = ""] = teile;
    const kopf = leseJson(kopfTeil);
    const inhalt = leseJson(inhaltTeil);
    if (!kopf || !inhalt) return { ok: false, grund: "Token unlesbar" };
    if (kopf.alg !== "RS256" || typeof kopf.kid !== "string") {
      return { ok: false, grund: "Unerwarteter Algorithmus" };
    }

    let schluessel = (await holeSchluessel(domain, false)).find((s) => s.kid === kopf.kid);
    if (!schluessel) {
      schluessel = (await holeSchluessel(domain, true)).find((s) => s.kid === kopf.kid);
    }
    if (!schluessel) return { ok: false, grund: "Unbekannter Schlüssel" };
    const gueltig = await signaturStimmt(
      schluessel,
      `${kopfTeil}.${inhaltTeil}`,
      base64url(signaturTeil),
    );
    if (!gueltig) return { ok: false, grund: "Signatur ungültig" };

    if (inhalt.iss !== `https://${domain}`) return { ok: false, grund: "Falscher Aussteller" };
    const aud = Array.isArray(inhalt.aud) ? inhalt.aud : [inhalt.aud];
    if (!aud.includes(audience.trim())) return { ok: false, grund: "Falsche Audience" };
    const sekunden = Math.floor(jetzt.getTime() / 1000);
    if (typeof inhalt.exp !== "number" || inhalt.exp < sekunden - SPIELRAUM_SEKUNDEN) {
      return { ok: false, grund: "Token abgelaufen" };
    }
    if (typeof inhalt.nbf === "number" && inhalt.nbf > sekunden + SPIELRAUM_SEKUNDEN) {
      return { ok: false, grund: "Token noch nicht gültig" };
    }
    return typeof inhalt.email === "string" ? { ok: true, email: inhalt.email } : { ok: true };
  } catch {
    return { ok: false, grund: "Prüfung fehlgeschlagen" };
  }
}

/**
 * Zugang zur Verwaltung. Ohne eingerichtete Variablen oder ohne gültiges Token: kein Zugang.
 * Einzige Ausnahme ist die lokale Entwicklung, und nur, wenn die Anfrage an localhost geht.
 */
export async function pruefeZugang(anfrage: Request, env: StratusEnv): Promise<Zugang> {
  const host = new URL(anfrage.url).hostname;
  if (env.STRATUS_LOKAL_OHNE_ANMELDUNG === "ja" && LOKALE_HOSTS.has(host)) {
    return { ok: true };
  }
  const team = env.STRATUS_ACCESS_TEAM?.trim();
  const audience = env.STRATUS_ACCESS_AUD?.trim();
  if (!team || !audience) return { ok: false, grund: "Anmeldung nicht eingerichtet" };
  const token = anfrage.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, grund: "Nicht angemeldet" };
  return pruefeToken(token, team, audience);
}
