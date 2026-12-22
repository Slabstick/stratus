import { test } from "node:test";
import assert from "node:assert/strict";
import { html } from "../src/html.ts";
import type { Hinweis } from "../src/modell.ts";
import { startseite } from "../src/startseite.ts";
import { SEITE, TestKv, umgebung } from "./hilfen.ts";

const render = (h: Hinweis) => html`<aside>${h.text}</aside>`;
const handler = startseite({ render });

function kvMit(wert: unknown): TestKv {
  const kv = new TestKv();
  kv.daten.set("hinweis", { wert: typeof wert === "string" ? wert : JSON.stringify(wert), metadata: null });
  return kv;
}

async function aufruf(env: ReturnType<typeof umgebung>, init?: RequestInit) {
  const antwort = await handler({ request: new Request("https://www.example.com/", init), env });
  return { antwort, text: await antwort.text() };
}

const sichtbar: Hinweis = { anzeigen: true, text: "Urlaub <bis> Freitag", eintraege: [] };

test("setzt den Hinweis in den Platzhalter, maskiert, ohne ETag, mit kurzem Cache", async () => {
  const { antwort, text } = await aufruf(umgebung({ STRATUS: kvMit(sichtbar) }));
  assert.equal(antwort.status, 200);
  assert.match(text, /<div data-stratus class="platz"><aside>Urlaub &lt;bis&gt; Freitag<\/aside><\/div>/);
  assert.equal(antwort.headers.get("ETag"), null);
  assert.equal(antwort.headers.get("Cache-Control"), "public, max-age=60");
  // Header aus _headers bleiben erhalten
  assert.match(antwort.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
});

test("ausgeschaltet: Platzhalter bleibt leer", async () => {
  const { text } = await aufruf(umgebung({ STRATUS: kvMit({ ...sichtbar, anzeigen: false }) }));
  assert.equal(text, SEITE);
});

test("abgelaufen: Platzhalter bleibt leer", async () => {
  const { text } = await aufruf(umgebung({ STRATUS: kvMit({ ...sichtbar, bis: "2001-01-01" }) }));
  assert.equal(text, SEITE);
});

test("KV leer, Binding fehlt, KV kaputt, Unsinn gespeichert: Seite kommt unverändert", async () => {
  const kaputt = new TestKv();
  kaputt.kaputt = true;
  for (const env of [
    umgebung({ STRATUS: new TestKv() }),
    umgebung(),
    umgebung({ STRATUS: kaputt }),
    umgebung({ STRATUS: kvMit("{kein json") }),
    umgebung({ STRATUS: kvMit({ anzeigen: "ja" }) }),
  ]) {
    const { antwort, text } = await aufruf(env);
    assert.equal(antwort.status, 200);
    assert.equal(text, SEITE);
  }
});

test("Fehler in der Render-Funktion: Seite kommt unverändert", async () => {
  const fehlerhaft = startseite({
    render: () => {
      throw new Error("kaputt");
    },
  });
  const env = umgebung({ STRATUS: kvMit(sichtbar) });
  const antwort = await fehlerhaft({ request: new Request("https://www.example.com/"), env });
  assert.equal(await antwort.text(), SEITE);
});

test("If-None-Match geht nicht an ASSETS weiter, sonst bliebe ein alter Hinweis im Browser", async () => {
  const env = umgebung({ STRATUS: kvMit(sichtbar) });
  const { antwort, text } = await aufruf(env, { headers: { "If-None-Match": '"v1"' } });
  assert.equal(antwort.status, 200);
  assert.match(text, /<aside>/);
  assert.equal(env.ASSETS.anfragen[0]?.headers.get("If-None-Match"), null);
});

test("HEAD und POST gehen ohne KV-Zugriff durch", async () => {
  const kv = kvMit(sichtbar);
  kv.kaputt = true;
  const env = umgebung({ STRATUS: kv });
  const kopf = await handler({ request: new Request("https://www.example.com/", { method: "HEAD" }), env });
  assert.equal(kopf.status, 200);
  const post = await handler({ request: new Request("https://www.example.com/", { method: "POST" }), env });
  assert.equal(post.status, 200);
});
