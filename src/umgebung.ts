// Was die Pages Functions vom Projekt bekommen. Eigene schmale Typen statt
// @cloudflare/workers-types, damit Seiten ohne diese Typen auskommen.

import type { Hinweis } from "./modell.ts";
import type { RohesHtml } from "./html.ts";

/** Der Teil eines KV-Namespace, den das Paket nutzt. */
export interface KvSpeicher {
  get(schluessel: string): Promise<string | null>;
  getWithMetadata<M = unknown>(
    schluessel: string,
  ): Promise<{ value: string | null; metadata: M | null }>;
  put(
    schluessel: string,
    wert: string,
    optionen?: { metadata?: unknown },
  ): Promise<void>;
}

export interface Assets {
  fetch(anfrage: Request | URL | string): Promise<Response>;
}

export interface StratusEnv {
  /** Von Pages gestellt: die statischen Dateien der Seite. */
  ASSETS: Assets;
  /** KV-Binding der Seite. Fehlt es, bleibt die Anzeige leer. */
  STRATUS?: KvSpeicher;
  /** Team-Domain von Cloudflare Access, z. B. „muster.cloudflareaccess.com“. */
  STRATUS_ACCESS_TEAM?: string;
  /** Audience (AUD) der Access-Anwendung für /verwaltung. */
  STRATUS_ACCESS_AUD?: string;
  /** „ja“: /verwaltung ohne Anmeldung, aber nur unter localhost (wrangler pages dev). */
  STRATUS_LOKAL_OHNE_ANMELDUNG?: string;
}

export interface Kontext {
  request: Request;
  env: StratusEnv;
}

export type Handler = (kontext: Kontext) => Promise<Response>;

/** Macht aus dem Hinweis das HTML für den Platzhalter. Liefert die Seite. */
export type Render = (hinweis: Hinweis) => RohesHtml | string;

/** Schlüssel des Eintrags im KV-Namespace. */
export const SCHLUESSEL = "hinweis";

export interface Metadaten {
  /** Zeitpunkt des letzten Speicherns, ISO 8601. */
  gespeichert?: string;
}
