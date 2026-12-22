import { test } from "node:test";
import assert from "node:assert/strict";
import { html } from "../src/html.ts";
import type { Notice } from "../src/model.ts";
import { admin, statusText } from "../src/admin.ts";
import { TestKv, testEnv, testTeam, validPayload } from "./helpers.ts";

const initial: Notice = {
  enabled: true,
  text: "Example Practice opens on 1 March.",
  until: "2030-03-01",
  entries: [{ title: "Sample Clinic", lines: ["1 Example Road"], phone: "01234 56789" }],
};
const render = (n: Notice) => html`<aside class="sample">${n.text}</aside>`;
const handler = admin({ render, initial });
const LOCAL = "http://localhost:8788";

function localEnv(kv = new TestKv()) {
  return testEnv({ STRATUS: kv, STRATUS_LOCAL_SKIP_AUTH: "true" });
}

function post(path: string, fields: Record<string, string>, origin = LOCAL) {
  return new Request(`${LOCAL}${path}`, {
    method: "POST",
    headers: { Origin: origin },
    body: new URLSearchParams(fields),
  });
}

test("403 without a token, also on pages.dev and with the variables set", async () => {
  const env = testEnv({
    STRATUS: new TestKv(),
    STRATUS_ACCESS_TEAM: "example",
    STRATUS_ACCESS_AUD: "aud",
    STRATUS_LOCAL_SKIP_AUTH: "true",
  });
  for (const url of [
    "https://example.pages.dev/verwaltung",
    "https://abc123.example.pages.dev/verwaltung/",
    "https://www.example.com/verwaltung/vorschau",
  ]) {
    for (const method of ["GET", "POST"]) {
      const response = await handler({ request: new Request(url, { method }), env });
      assert.equal(response.status, 403, `${method} ${url}`);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
    }
  }
});

test("a valid Access token gets the form", async () => {
  const team = await testTeam("admin.cloudflareaccess.com");
  const token = await team.sign(validPayload(team, "aud-a"));
  const env = testEnv({
    STRATUS: new TestKv(),
    STRATUS_ACCESS_TEAM: "admin",
    STRATUS_ACCESS_AUD: "aud-a",
  });
  const response = await handler({
    request: new Request("https://www.example.com/verwaltung/", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    }),
    env,
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<h1>Hinweis auf der Startseite<\/h1>/);
});

test("empty storage: the form shows the initial notice", async () => {
  const response = await handler({ request: new Request(`${LOCAL}/verwaltung`), env: localEnv() });
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.match(text, /Noch nichts gespeichert/);
  assert.match(text, /Example Practice opens on 1 March./);
  assert.match(text, /value="2030-03-01"/);
  assert.match(text, /Sample Clinic/);
  assert.match(text, /name="entry-1-title"/, "one empty entry to add");
  assert.match(text, /<details class="guide">\s*<summary>So funktioniert diese Seite<\/summary>/);
  assert.match(text, /Höchstens 6 Einträge mit je bis zu 6 weiteren Zeilen/);
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce);
  assert.match(text, new RegExp(`<script nonce="${nonce.replace(/[+/=]/g, "\\$&")}">`));
});

test("saving stores and redirects, the form then shows the saved notice", async () => {
  const kv = new TestKv();
  const env = localEnv(kv);
  const response = await handler({
    request: post("/verwaltung/", {
      enabled: "yes",
      text: "Closed until Friday",
      until: "",
      "entry-0-title": "Sample Clinic",
      "entry-0-lines": "1 Example Road\n12345 Exampletown",
      "entry-0-phone": "01234 56789",
    }),
    env,
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/verwaltung/?gespeichert=1");
  const saved = kv.data.get("notice");
  assert.deepEqual(JSON.parse(saved?.value ?? "null"), {
    enabled: true,
    text: "Closed until Friday",
    entries: [
      { title: "Sample Clinic", lines: ["1 Example Road", "12345 Exampletown"], phone: "01234 56789" },
    ],
  });
  assert.match(String((saved?.metadata as { savedAt: string }).savedAt), /^\d{4}-/);

  const after = await handler({ request: new Request(`${LOCAL}/verwaltung/?gespeichert=1`), env });
  const text = await after.text();
  assert.match(text, /Gespeichert\./);
  assert.match(text, /Wird auf der Startseite angezeigt\./);
  assert.match(text, /Zuletzt gespeichert:/);
  assert.doesNotMatch(text, /Example Practice opens/, "initial notice only with empty storage");
});

test("form errors: 422, nothing saved, input stays", async () => {
  const kv = new TestKv();
  const response = await handler({
    request: post("/verwaltung/", { enabled: "yes", text: "My <text>", until: "2030-02-31" }),
    env: localEnv(kv),
  });
  assert.equal(response.status, 422);
  const text = await response.text();
  assert.match(text, /Das Datum zum Ausblenden ist ungültig/);
  assert.match(text, /My &lt;text&gt;/);
  assert.equal(kv.data.size, 0);
});

test("a POST from another origin is rejected", async () => {
  const kv = new TestKv();
  const response = await handler({
    request: post("/verwaltung/", { enabled: "no", text: "" }, "https://evil.example.com"),
    env: localEnv(kv),
  });
  assert.equal(response.status, 403);
  assert.equal(kv.data.size, 0);
});

test("the preview shows the page with the draft and allows framing only from here", async () => {
  const response = await handler({
    request: post("/verwaltung/vorschau", { enabled: "no", text: "Just a <draft>" }),
    env: localEnv(),
  });
  assert.equal(response.status, 200);
  assert.match(
    await response.text(),
    /<div data-stratus class="slot"><aside class="sample">Just a &lt;draft&gt;<\/aside><\/div>/,
  );
  assert.match(response.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'self'/);
  assert.equal(response.headers.get("X-Frame-Options"), null);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("without a KV binding: a clear error page instead of a crash", async () => {
  const env = testEnv({ STRATUS_LOCAL_SKIP_AUTH: "true" });
  const read = await handler({ request: new Request(`${LOCAL}/verwaltung/`), env });
  assert.equal(read.status, 500);
  assert.match(await read.text(), /KV-Binding „STRATUS“ fehlt/);
  const save = await handler({ request: post("/verwaltung/", { enabled: "no", text: "" }), env });
  assert.equal(save.status, 500);
});

test("a broken stored notice: the form starts empty with a message", async () => {
  const kv = new TestKv();
  kv.data.set("notice", { value: "{garbage", metadata: null });
  const response = await handler({
    request: new Request(`${LOCAL}/verwaltung/`),
    env: localEnv(kv),
  });
  assert.match(await response.text(), /nicht lesbar/);
});

test("unknown paths and methods", async () => {
  const env = localEnv();
  const unknown = await handler({ request: new Request(`${LOCAL}/verwaltung/other`), env });
  assert.equal(unknown.status, 404);
  const del = await handler({
    request: new Request(`${LOCAL}/verwaltung/`, { method: "DELETE" }),
    env,
  });
  assert.equal(del.status, 405);
  const previewGet = await handler({ request: new Request(`${LOCAL}/verwaltung/vorschau`), env });
  assert.equal(previewGet.status, 303);
});

test("statusText", () => {
  const now = new Date("2030-02-01T12:00:00Z");
  assert.match(statusText(initial, now, "Europe/Berlin"), /verschwindet am 01\.03\.2030 um 0 Uhr/);
  assert.match(
    statusText(initial, new Date("2030-03-02T12:00:00Z"), "Europe/Berlin"),
    /Seit 01\.03\.2030 automatisch ausgeblendet/,
  );
  assert.match(statusText({ ...initial, enabled: false }, now, "Europe/Berlin"), /^Ausgeblendet/);
  assert.match(statusText(null, now, "Europe/Berlin"), /^Noch nichts gespeichert/);
});

test("address: formal by default, informal with address du", async () => {
  const formal = await (await handler({ request: new Request(`${LOCAL}/verwaltung/`), env: localEnv() })).text();
  assert.match(formal, /bis Sie sie ausblenden/);
  assert.match(formal, /mit Ihren Angaben/);
  assert.match(formal, /was Sie speichern/);

  const informal = admin({ render, initial, address: "du" });
  const page = await (await informal({ request: new Request(`${LOCAL}/verwaltung/`), env: localEnv() })).text();
  assert.match(page, /bis du sie ausblendest/);
  assert.match(page, /mit deinen Angaben/);
  assert.match(page, /was du speicherst/);
  assert.doesNotMatch(page, /\b(Sie speichern|Ihre[nr]?)\b/);

  const failed = await informal({
    request: post("/verwaltung/", { enabled: "yes", text: "", until: "2030-02-31" }),
    env: localEnv(),
  });
  assert.equal(failed.status, 422);
  assert.match(await failed.text(), /Bitte prüfe deine Angaben/);
});
