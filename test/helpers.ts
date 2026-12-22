// Stand-ins for the Cloudflare runtime in tests: KV, ASSETS, HTMLRewriter, Access.

import type { KvStore, StratusEnv } from "../src/env.ts";

export class TestKv implements KvStore {
  data = new Map<string, { value: string; metadata: unknown }>();
  broken = false;

  async get(key: string) {
    if (this.broken) throw new Error("KV unreachable");
    return this.data.get(key)?.value ?? null;
  }
  async getWithMetadata<M>(key: string) {
    if (this.broken) throw new Error("KV unreachable");
    const item = this.data.get(key);
    return { value: item?.value ?? null, metadata: (item?.metadata ?? null) as M | null };
  }
  async put(key: string, value: string, options?: { metadata?: unknown }) {
    this.data.set(key, { value, metadata: options?.metadata ?? null });
  }
}

export const PAGE = `<!doctype html><html><body><header>Example Practice</header><div data-stratus class="slot"></div><main>Content</main></body></html>`;

export class TestAssets {
  requests: Request[] = [];
  async fetch(input: Request | URL | string): Promise<Response> {
    const request = input instanceof Request ? input : new Request(input);
    this.requests.push(request);
    if (request.headers.get("If-None-Match") === '"v1"') return new Response(null, { status: 304 });
    if (new URL(request.url).pathname !== "/") return new Response("gone", { status: 404 });
    return new Response(request.method === "HEAD" ? null : PAGE, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ETag: '"v1"',
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'self'",
        "X-Frame-Options": "DENY",
      },
    });
  }
}

type ElementHandler = {
  element(e: { setInnerContent(content: string, o: { html: boolean }): void }): void;
};

/** Enough HTMLRewriter for one selector on an empty div with data-stratus. */
class TestRewriter {
  handler: ElementHandler | undefined;
  on(selector: string, handler: ElementHandler) {
    if (selector !== "[data-stratus]") throw new Error(`Selector ${selector} not supported`);
    this.handler = handler;
    return this;
  }
  transform(response: Response): Response {
    const handler = this.handler;
    const body = response.text().then((text) =>
      text.replace(/(<div\b[^>]*\bdata-stratus\b[^>]*>)([\s\S]*?)(<\/div>)/, (_, open, old, close) => {
        let content = old as string;
        handler?.element({ setInnerContent: (next) => (content = next) });
        return `${open}${content}${close}`;
      }),
    );
    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(new TextEncoder().encode(await body));
        controller.close();
      },
    });
    return new Response(stream, response);
  }
}

(globalThis as unknown as { HTMLRewriter: unknown }).HTMLRewriter = TestRewriter;

export function testEnv(parts: Partial<StratusEnv> = {}): StratusEnv & { ASSETS: TestAssets } {
  return { ASSETS: new TestAssets(), ...parts } as StratusEnv & { ASSETS: TestAssets };
}

function base64url(input: Uint8Array | string): string {
  const binary = typeof input === "string" ? input : String.fromCharCode(...input);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface TestTeam {
  domain: string;
  sign(payload: Record<string, unknown>, kid?: string): Promise<string>;
}

/**
 * A made-up Access team with its own RSA key. Replaces fetch so that
 * https://<domain>/cdn-cgi/access/certs returns the public key.
 */
export async function testTeam(domain: string): Promise<TestTeam> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const kid = `kid-${domain}`;
  const previous = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `https://${domain}/cdn-cgi/access/certs`) {
      return Response.json({ keys: [{ ...publicJwk, kid, alg: "RS256", use: "sig" }] });
    }
    return previous(input, init);
  }) as typeof fetch;

  return {
    domain,
    async sign(payload, ownKid = kid) {
      const header = base64url(JSON.stringify({ alg: "RS256", kid: ownKid, typ: "JWT" }));
      const body = base64url(new TextEncoder().encode(JSON.stringify(payload)));
      const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        pair.privateKey,
        new TextEncoder().encode(`${header}.${body}`),
      );
      return `${header}.${body}.${base64url(new Uint8Array(signature))}`;
    },
  };
}

export function validPayload(team: TestTeam, aud: string, extra: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: `https://${team.domain}`,
    aud: [aud],
    exp: now + 600,
    iat: now,
    email: "test@example.com",
    ...extra,
  };
}
