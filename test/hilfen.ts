// Nachbauten der Cloudflare-Laufzeit für die Tests: KV, ASSETS, HTMLRewriter, Access.

import type { StratusEnv, KvSpeicher } from "../src/umgebung.ts";

export class TestKv implements KvSpeicher {
  daten = new Map<string, { wert: string; metadata: unknown }>();
  kaputt = false;

  async get(schluessel: string) {
    if (this.kaputt) throw new Error("KV nicht erreichbar");
    return this.daten.get(schluessel)?.wert ?? null;
  }
  async getWithMetadata<M>(schluessel: string) {
    if (this.kaputt) throw new Error("KV nicht erreichbar");
    const eintrag = this.daten.get(schluessel);
    return { value: eintrag?.wert ?? null, metadata: (eintrag?.metadata ?? null) as M | null };
  }
  async put(schluessel: string, wert: string, optionen?: { metadata?: unknown }) {
    this.daten.set(schluessel, { wert, metadata: optionen?.metadata ?? null });
  }
}

export const SEITE = `<!doctype html><html><body><header>Praxis Muster</header><div data-stratus class="platz"></div><main>Inhalt</main></body></html>`;

export class TestAssets {
  anfragen: Request[] = [];
  async fetch(eingabe: Request | URL | string): Promise<Response> {
    const anfrage = eingabe instanceof Request ? eingabe : new Request(eingabe);
    this.anfragen.push(anfrage);
    if (anfrage.headers.get("If-None-Match") === '"v1"') return new Response(null, { status: 304 });
    if (new URL(anfrage.url).pathname !== "/") return new Response("weg", { status: 404 });
    return new Response(anfrage.method === "HEAD" ? null : SEITE, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ETag: '"v1"',
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'self'",
        "X-Frame-Options": "DENY",
      },
    });
  }
}

/** Genug HTMLRewriter für einen Selektor auf ein leeres div mit data-stratus. */
class TestRewriter {
  handler: { element(e: { setInnerContent(inhalt: string, o: { html: boolean }): void }): void } | undefined;
  on(selektor: string, handler: NonNullable<TestRewriter["handler"]>) {
    if (selektor !== "[data-stratus]") throw new Error(`Selektor ${selektor} nicht nachgebaut`);
    this.handler = handler;
    return this;
  }
  transform(antwort: Response): Response {
    const handler = this.handler;
    const body = antwort.text().then((text) =>
      text.replace(/(<div\b[^>]*\bdata-stratus\b[^>]*>)([\s\S]*?)(<\/div>)/, (_, auf, alt, zu) => {
        let inhalt = alt as string;
        handler?.element({ setInnerContent: (neu) => (inhalt = neu) });
        return `${auf}${inhalt}${zu}`;
      }),
    );
    const strom = new ReadableStream({
      async start(steuerung) {
        steuerung.enqueue(new TextEncoder().encode(await body));
        steuerung.close();
      },
    });
    return new Response(strom, antwort);
  }
}

(globalThis as unknown as { HTMLRewriter: unknown }).HTMLRewriter = TestRewriter;

export function umgebung(teile: Partial<StratusEnv> = {}): StratusEnv & { ASSETS: TestAssets } {
  return { ASSETS: new TestAssets(), ...teile } as StratusEnv & { ASSETS: TestAssets };
}

function base64url(bytes: Uint8Array | string): string {
  const binaer =
    typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(binaer).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface TestTeam {
  domain: string;
  signieren(inhalt: Record<string, unknown>, kid?: string): Promise<string>;
}

/**
 * Ein erfundenes Access-Team mit eigenem RSA-Schlüssel. Ersetzt fetch, sodass
 * https://<domain>/cdn-cgi/access/certs den öffentlichen Schlüssel liefert.
 */
export async function testTeam(domain: string): Promise<TestTeam> {
  const paar = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const oeffentlich = await crypto.subtle.exportKey("jwk", paar.publicKey);
  const kid = `kid-${domain}`;
  const bisher = globalThis.fetch;
  globalThis.fetch = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const url = String(eingabe instanceof Request ? eingabe.url : eingabe);
    if (url === `https://${domain}/cdn-cgi/access/certs`) {
      return Response.json({ keys: [{ ...oeffentlich, kid, alg: "RS256", use: "sig" }] });
    }
    return bisher(eingabe, init);
  }) as typeof fetch;

  return {
    domain,
    async signieren(inhalt, eigeneKid = kid) {
      const kopf = base64url(JSON.stringify({ alg: "RS256", kid: eigeneKid, typ: "JWT" }));
      const rumpf = base64url(new TextEncoder().encode(JSON.stringify(inhalt)).reduce((s, b) => s + String.fromCharCode(b), ""));
      const signatur = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        paar.privateKey,
        new TextEncoder().encode(`${kopf}.${rumpf}`),
      );
      return `${kopf}.${rumpf}.${base64url(new Uint8Array(signatur))}`;
    },
  };
}

export function gueltigerInhalt(team: TestTeam, aud: string, extra: Record<string, unknown> = {}) {
  const jetzt = Math.floor(Date.now() / 1000);
  return { iss: `https://${team.domain}`, aud: [aud], exp: jetzt + 600, iat: jetzt, email: "test@example.com", ...extra };
}
