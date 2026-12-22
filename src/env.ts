// What the Pages Functions get from the project. Narrow types of our own instead of
// @cloudflare/workers-types, so sites do not need those types.

import type { Notice } from "./model.ts";
import type { RawHtml } from "./html.ts";

/** The part of a KV namespace the package uses. */
export interface KvStore {
  get(key: string): Promise<string | null>;
  getWithMetadata<M = unknown>(key: string): Promise<{ value: string | null; metadata: M | null }>;
  put(key: string, value: string, options?: { metadata?: unknown }): Promise<void>;
}

export interface Assets {
  fetch(request: Request | URL | string): Promise<Response>;
}

export interface StratusEnv {
  /** Provided by Pages: the site's static files. */
  ASSETS: Assets;
  /** The site's KV binding. Without it the notice stays empty. */
  STRATUS?: KvStore;
  /** Cloudflare Access team domain, e.g. "example.cloudflareaccess.com". */
  STRATUS_ACCESS_TEAM?: string;
  /** Audience (AUD) tag of the Access application for /verwaltung. */
  STRATUS_ACCESS_AUD?: string;
  /** "true": /verwaltung without sign-in, but only on localhost (wrangler pages dev). */
  STRATUS_LOCAL_SKIP_AUTH?: string;
}

export interface Context {
  request: Request;
  env: StratusEnv;
}

export type Handler = (context: Context) => Promise<Response>;

/** Turns the notice into the HTML for the placeholder. Provided by the site. */
export type Render = (notice: Notice) => RawHtml | string;

/** Key of the notice in the KV namespace. */
export const KEY = "notice";

export interface Metadata {
  /** Time of the last save, ISO 8601. */
  savedAt?: string;
}
