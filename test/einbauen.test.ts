import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error: reines JavaScript ohne Typen
import { bisherigeRouten, einbauen } from "../bin/einbauen.js";

function projekt(dateien: Record<string, string>): string {
  const ordner = mkdtempSync(join(tmpdir(), "stratus-einbauen-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(join(ordner, pfad, ".."), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

function lies(ordner: string, pfad: string): string {
  return readFileSync(join(ordner, pfad), "utf8");
}

function still(f: () => void) {
  const log = console.log;
  const warn = console.warn;
  console.log = console.warn = () => {};
  try {
    f();
  } finally {
    console.log = log;
    console.warn = warn;
  }
}

test("legt alles an und übernimmt bisherige Functions in _routes.json", () => {
  const ordner = projekt({
    "public/robots.txt": "",
    "functions/api/kontakt.ts": "export const onRequestPost = () => {};",
  });
  try {
    still(() => einbauen(["--ordner", ordner]));
    assert.match(lies(ordner, "functions/index.ts"), /from "\.\.\/src\/stratus\/render";/);
    assert.match(lies(ordner, "functions/verwaltung/[[pfad]].ts"), /from "\.\.\/\.\.\/src\/stratus\/render";/);
    assert.match(lies(ordner, "src/stratus/render.ts"), /export function render/);
    assert.deepEqual(JSON.parse(lies(ordner, "public/_routes.json")), {
      version: 1,
      include: ["/", "/verwaltung", "/verwaltung/*", "/api/*"],
      exclude: [],
    });
    assert.equal(lies(ordner, "functions/api/kontakt.ts"), "export const onRequestPost = () => {};");
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("überschreibt nichts und ergänzt eine vorhandene _routes.json nur", () => {
  const routen = { version: 1, include: ["/api/*"], exclude: ["/api/offen"], description: "eigene" };
  const ordner = projekt({
    "functions/index.ts": "// eigene Startseite",
    "src/stratus/render.ts": "// eigene Render-Funktion",
    "public/_routes.json": JSON.stringify(routen),
  });
  try {
    still(() => einbauen(["--ordner", ordner]));
    assert.equal(lies(ordner, "functions/index.ts"), "// eigene Startseite");
    assert.equal(lies(ordner, "src/stratus/render.ts"), "// eigene Render-Funktion");
    assert.ok(existsSync(join(ordner, "functions/verwaltung/[[pfad]].ts")));
    assert.deepEqual(JSON.parse(lies(ordner, "public/_routes.json")), {
      ...routen,
      include: ["/api/*", "/", "/verwaltung", "/verwaltung/*"],
    });

    // Zweiter Lauf ändert nichts mehr.
    const vorher = lies(ordner, "public/_routes.json");
    still(() => einbauen(["--ordner", ordner]));
    assert.equal(lies(ordner, "public/_routes.json"), vorher);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("eigener Ort für die Render-Funktion", () => {
  const ordner = projekt({ "public/.keep": "" });
  try {
    still(() => einbauen(["--ordner", ordner, "--render", "src/components/hinweis.ts"]));
    assert.match(lies(ordner, "functions/index.ts"), /from "\.\.\/src\/components\/hinweis";/);
    assert.ok(existsSync(join(ordner, "src/components/hinweis.ts")));
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("bisherigeRouten", () => {
  const ordner = projekt({
    "functions/api/a.ts": "",
    "functions/feed.ts": "",
    "functions/index.ts": "",
    "functions/verwaltung/[[pfad]].ts": "",
    "functions/_middleware.ts": "",
  });
  try {
    assert.deepEqual(bisherigeRouten(join(ordner, "functions")).sort(), ["/*", "/api/*", "/feed"]);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("unbekannte Option bricht ab", () => {
  assert.throws(() => einbauen(["--quatsch"]), /Unbekannte Option/);
});
