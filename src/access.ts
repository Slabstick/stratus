// Verifies the Cloudflare Access token (header Cf-Access-Jwt-Assertion). Access only protects
// the domains an application is set up for. On *.pages.dev and preview URLs /verwaltung would
// otherwise be open. So the Function checks for itself: signature against the team's keys,
// issuer, audience and validity.
//
// Reasons are German because the admin page shows them.

import type { StratusEnv } from "./env.ts";

export type AccessResult = { ok: true; email?: string } | { ok: false; reason: string };

interface Jwk {
  kid?: string;
  kty?: string;
  [field: string]: unknown;
}

interface CachedKeys {
  keys: Jwk[];
  fetchedAt: number;
}

const LEEWAY_SECONDS = 60;
const KEYS_VALID_MS = 60 * 60 * 1000;
const REFETCH_AFTER_MS = 60 * 1000;
const cache = new Map<string, CachedKeys>();
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** "example", "example.cloudflareaccess.com" or "https://example.cloudflareaccess.com/". */
export function teamDomain(input: string): string {
  const domain = input
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .toLowerCase();
  return domain.includes(".") ? domain : `${domain}.cloudflareaccess.com`;
}

function base64url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseJson(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64url(part)));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function fetchKeys(domain: string, refresh: boolean): Promise<Jwk[]> {
  const cached = cache.get(domain);
  const age = cached ? Date.now() - cached.fetchedAt : Infinity;
  if (cached && age < KEYS_VALID_MS && !(refresh && age > REFETCH_AFTER_MS)) {
    return cached.keys;
  }
  const response = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Keys not available (${response.status})`);
  const { keys } = (await response.json()) as { keys?: Jwk[] };
  const list = Array.isArray(keys) ? keys : [];
  cache.set(domain, { keys: list, fetchedAt: Date.now() });
  return list;
}

async function signatureValid(
  jwk: Jwk,
  input: string,
  signature: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", jwk as JsonWebKey, algorithm, false, [
    "verify",
  ]);
  return crypto.subtle.verify(algorithm, key, signature, new TextEncoder().encode(input));
}

/** Verifies an Access token. Never throws: when in doubt, no access. */
export async function verifyToken(
  token: string,
  team: string,
  audience: string,
  now: Date = new Date(),
): Promise<AccessResult> {
  try {
    const domain = teamDomain(team);
    const parts = token.split(".");
    if (parts.length !== 3) return { ok: false, reason: "Token unlesbar" };
    const [headerPart = "", payloadPart = "", signaturePart = ""] = parts;
    const header = parseJson(headerPart);
    const payload = parseJson(payloadPart);
    if (!header || !payload) return { ok: false, reason: "Token unlesbar" };
    if (header.alg !== "RS256" || typeof header.kid !== "string") {
      return { ok: false, reason: "Unerwarteter Algorithmus" };
    }

    let jwk = (await fetchKeys(domain, false)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await fetchKeys(domain, true)).find((k) => k.kid === header.kid);
    if (!jwk) return { ok: false, reason: "Unbekannter Schlüssel" };
    const valid = await signatureValid(
      jwk,
      `${headerPart}.${payloadPart}`,
      base64url(signaturePart),
    );
    if (!valid) return { ok: false, reason: "Signatur ungültig" };

    if (payload.iss !== `https://${domain}`) return { ok: false, reason: "Falscher Aussteller" };
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(audience.trim())) return { ok: false, reason: "Falsche Audience" };
    const seconds = Math.floor(now.getTime() / 1000);
    if (typeof payload.exp !== "number" || payload.exp < seconds - LEEWAY_SECONDS) {
      return { ok: false, reason: "Token abgelaufen" };
    }
    if (typeof payload.nbf === "number" && payload.nbf > seconds + LEEWAY_SECONDS) {
      return { ok: false, reason: "Token noch nicht gültig" };
    }
    return typeof payload.email === "string" ? { ok: true, email: payload.email } : { ok: true };
  } catch {
    return { ok: false, reason: "Prüfung fehlgeschlagen" };
  }
}

/**
 * Access to the admin page. Without the variables or without a valid token: no access. The
 * only exception is local development, and only for requests to localhost.
 */
export async function checkAccess(request: Request, env: StratusEnv): Promise<AccessResult> {
  const host = new URL(request.url).hostname;
  if (env.STRATUS_LOCAL_SKIP_AUTH === "true" && LOCAL_HOSTS.has(host)) {
    return { ok: true };
  }
  const team = env.STRATUS_ACCESS_TEAM?.trim();
  const audience = env.STRATUS_ACCESS_AUD?.trim();
  if (!team || !audience) return { ok: false, reason: "Anmeldung nicht eingerichtet" };
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, reason: "Nicht angemeldet" };
  return verifyToken(token, team, audience);
}
