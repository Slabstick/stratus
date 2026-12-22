// Function for the page with the placeholder (usually "/"): fetches the built page through
// env.ASSETS, reads the notice from KV and puts the HTML into <div data-stratus>. If the
// binding is missing, KV is empty or anything fails, the page comes through unchanged: it must
// never break because of the notice.

import { isVisible, parseNotice, TIME_ZONE, type Notice } from "./model.ts";
import { KEY, type Handler, type Render, type StratusEnv } from "./env.ts";

export const PLACEHOLDER = "[data-stratus]";

export interface HomepageOptions {
  render: Render;
  /** For "until". Default: Europe/Berlin. */
  timeZone?: string;
  /** How long browsers may keep the page. Default: 60. */
  cacheSeconds?: number;
}

interface RewriterElement {
  setInnerContent(content: string, options: { html: boolean }): void;
}

interface Rewriter {
  on(selector: string, handler: { element(element: RewriterElement): void }): Rewriter;
  transform(response: Response): Response;
}

function newRewriter(): Rewriter {
  const Rewriter = (globalThis as unknown as { HTMLRewriter: new () => Rewriter }).HTMLRewriter;
  return new Rewriter();
}

const CONDITIONAL_HEADERS = [
  "If-None-Match",
  "If-Modified-Since",
  "If-Match",
  "If-Unmodified-Since",
  "If-Range",
  "Range",
];

/** The request without If-None-Match & co.: otherwise a 304 would keep an old notice. */
export function withoutConditionals(request: Request, url: URL | string = request.url): Request {
  const headers = new Headers(request.headers);
  for (const name of CONDITIONAL_HEADERS) headers.delete(name);
  return new Request(url, { method: request.method, headers });
}

/** Renders a notice, or "" on any error. */
export function safeRender(render: Render, notice: Notice): string {
  try {
    return String(render(notice));
  } catch (error) {
    console.error("stratus: render function failed", error);
    return "";
  }
}

/** HTML for the placeholder, or "" when there is nothing to show or something is missing. */
export async function placeholderContent(
  env: StratusEnv,
  render: Render,
  now: Date = new Date(),
  timeZone = TIME_ZONE,
): Promise<string> {
  try {
    if (!env.STRATUS) return "";
    const stored = await env.STRATUS.get(KEY);
    if (stored === null) return "";
    const notice = parseNotice(JSON.parse(stored));
    if (!notice) {
      console.error("stratus: stored notice does not match the data model");
      return "";
    }
    if (!isVisible(notice, now, timeZone)) return "";
    return safeRender(render, notice);
  } catch (error) {
    console.error("stratus: cannot read KV", error);
    return "";
  }
}

/**
 * Puts `content` into the placeholder of an HTML response. Other responses (404, redirect,
 * not HTML) pass through unchanged.
 */
export function inject(page: Response, content: string): Response {
  const type = page.headers.get("Content-Type") ?? "";
  if (page.status !== 200 || !type.includes("text/html") || !page.body || content === "") {
    return page;
  }
  return newRewriter()
    .on(PLACEHOLDER, {
      element(element) {
        element.setInnerContent(content, { html: true });
      },
    })
    .transform(page);
}

export function homepage(options: HomepageOptions): Handler {
  const { render, timeZone = TIME_ZONE, cacheSeconds = 60 } = options;
  return async ({ request, env }) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return env.ASSETS.fetch(request);
    }
    const [page, content] = await Promise.all([
      env.ASSETS.fetch(withoutConditionals(request)),
      request.method === "GET"
        ? placeholderContent(env, render, new Date(), timeZone)
        : Promise.resolve(""),
    ]);
    if (page.status !== 200) return page;
    const response = new Response(inject(page, content).body, page);
    response.headers.delete("ETag");
    response.headers.delete("Last-Modified");
    response.headers.delete("Content-Length");
    response.headers.set("Cache-Control", `public, max-age=${cacheSeconds}`);
    return response;
  };
}
