import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error: plain JavaScript without types
import { existingRoutes, init } from "../bin/init.js";

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "stratus-init-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

function read(dir: string, path: string): string {
  return readFileSync(join(dir, path), "utf8");
}

function quiet(f: () => void) {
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

test("creates everything and keeps existing Functions in _routes.json", () => {
  const dir = project({
    "public/robots.txt": "",
    "functions/api/contact.ts": "export const onRequestPost = () => {};",
  });
  try {
    quiet(() => init(["--dir", dir]));
    assert.match(read(dir, "functions/index.ts"), /from "\.\.\/src\/stratus\/render";/);
    assert.match(read(dir, "functions/verwaltung/[[path]].ts"), /from "\.\.\/\.\.\/src\/stratus\/render";/);
    assert.match(read(dir, "src/stratus/render.ts"), /export function render/);
    assert.deepEqual(JSON.parse(read(dir, "public/_routes.json")), {
      version: 1,
      include: ["/", "/verwaltung", "/verwaltung/*", "/api/*"],
      exclude: [],
    });
    assert.equal(read(dir, "functions/api/contact.ts"), "export const onRequestPost = () => {};");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("overwrites nothing and only extends an existing _routes.json", () => {
  const routes = { version: 1, include: ["/api/*"], exclude: ["/api/open"], description: "own" };
  const dir = project({
    "functions/index.ts": "// own home page",
    "src/stratus/render.ts": "// own render function",
    "public/_routes.json": JSON.stringify(routes),
  });
  try {
    quiet(() => init(["--dir", dir]));
    assert.equal(read(dir, "functions/index.ts"), "// own home page");
    assert.equal(read(dir, "src/stratus/render.ts"), "// own render function");
    assert.ok(existsSync(join(dir, "functions/verwaltung/[[path]].ts")));
    assert.deepEqual(JSON.parse(read(dir, "public/_routes.json")), {
      ...routes,
      include: ["/api/*", "/", "/verwaltung", "/verwaltung/*"],
    });

    // A second run changes nothing.
    const before = read(dir, "public/_routes.json");
    quiet(() => init(["--dir", dir]));
    assert.equal(read(dir, "public/_routes.json"), before);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("custom location for the render function", () => {
  const dir = project({ "public/.keep": "" });
  try {
    quiet(() => init(["--dir", dir, "--render", "src/components/notice.ts"]));
    assert.match(read(dir, "functions/index.ts"), /from "\.\.\/src\/components\/notice";/);
    assert.ok(existsSync(join(dir, "src/components/notice.ts")));
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("existingRoutes", () => {
  const dir = project({
    "functions/api/a.ts": "",
    "functions/feed.ts": "",
    "functions/index.ts": "",
    "functions/verwaltung/[[path]].ts": "",
    "functions/_middleware.ts": "",
  });
  try {
    assert.deepEqual(existingRoutes(join(dir, "functions")).sort(), ["/*", "/api/*", "/feed"]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("an unknown option aborts", () => {
  assert.throws(() => init(["--nonsense"]), /Unknown option/);
});
