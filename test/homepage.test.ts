import { test } from "node:test";
import assert from "node:assert/strict";
import { html } from "../src/html.ts";
import type { Notice } from "../src/model.ts";
import { homepage } from "../src/homepage.ts";
import { PAGE, TestKv, testEnv } from "./helpers.ts";

const render = (n: Notice) => html`<aside>${n.text}</aside>`;
const handler = homepage({ render });

function kvWith(value: unknown): TestKv {
  const kv = new TestKv();
  kv.data.set("notice", {
    value: typeof value === "string" ? value : JSON.stringify(value),
    metadata: null,
  });
  return kv;
}

async function call(env: ReturnType<typeof testEnv>, init?: RequestInit) {
  const response = await handler({ request: new Request("https://www.example.com/", init), env });
  return { response, text: await response.text() };
}

const visible: Notice = { enabled: true, text: "Closed <until> Friday", entries: [] };

test("puts the notice into the placeholder, escaped, without ETag, with a short cache", async () => {
  const { response, text } = await call(testEnv({ STRATUS: kvWith(visible) }));
  assert.equal(response.status, 200);
  assert.match(text, /<div data-stratus class="slot"><aside>Closed &lt;until&gt; Friday<\/aside><\/div>/);
  assert.equal(response.headers.get("ETag"), null);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=60");
  // Headers from _headers are kept
  assert.match(response.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
});

test("disabled: the placeholder stays empty", async () => {
  const { text } = await call(testEnv({ STRATUS: kvWith({ ...visible, enabled: false }) }));
  assert.equal(text, PAGE);
});

test("expired: the placeholder stays empty", async () => {
  const { text } = await call(testEnv({ STRATUS: kvWith({ ...visible, until: "2001-01-01" }) }));
  assert.equal(text, PAGE);
});

test("empty KV, missing binding, broken KV, garbage stored: the page comes through unchanged", async () => {
  const broken = new TestKv();
  broken.broken = true;
  for (const env of [
    testEnv({ STRATUS: new TestKv() }),
    testEnv(),
    testEnv({ STRATUS: broken }),
    testEnv({ STRATUS: kvWith("{not json") }),
    testEnv({ STRATUS: kvWith({ enabled: "yes" }) }),
  ]) {
    const { response, text } = await call(env);
    assert.equal(response.status, 200);
    assert.equal(text, PAGE);
  }
});

test("an error in the render function: the page comes through unchanged", async () => {
  const failing = homepage({
    render: () => {
      throw new Error("broken");
    },
  });
  const env = testEnv({ STRATUS: kvWith(visible) });
  const response = await failing({ request: new Request("https://www.example.com/"), env });
  assert.equal(await response.text(), PAGE);
});

test("If-None-Match does not reach ASSETS, otherwise the browser would keep an old notice", async () => {
  const env = testEnv({ STRATUS: kvWith(visible) });
  const { response, text } = await call(env, { headers: { "If-None-Match": '"v1"' } });
  assert.equal(response.status, 200);
  assert.match(text, /<aside>/);
  assert.equal(env.ASSETS.requests[0]?.headers.get("If-None-Match"), null);
});

test("HEAD and POST pass through without reading KV", async () => {
  const kv = kvWith(visible);
  kv.broken = true;
  const env = testEnv({ STRATUS: kv });
  const head = await handler({
    request: new Request("https://www.example.com/", { method: "HEAD" }),
    env,
  });
  assert.equal(head.status, 200);
  const post = await handler({
    request: new Request("https://www.example.com/", { method: "POST" }),
    env,
  });
  assert.equal(post.status, 200);
});
