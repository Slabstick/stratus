// npx stratus init: creates the files a site needs for the package. Existing files are left
// untouched. The one exception is _routes.json: the command adds the missing routes and keeps
// all others.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const ADMIN_DIR = "verwaltung";
const ROUTES = ["/", `/${ADMIN_DIR}`, `/${ADMIN_DIR}/*`];

export const HELP = `Usage: npx stratus init [options]

Creates what is missing (existing files stay as they are):
  functions/index.ts                 Function for the home page
  functions/verwaltung/[[path]].ts   Function for /verwaltung
  src/stratus/render.ts              Render function template
  public/_routes.json                Functions only for /, /verwaltung and existing Functions;
                                     an existing file is extended, not replaced

Options:
  --render <path>   Render function location (default: src/stratus/render.ts)
  --routes <path>   _routes.json location (default: public/_routes.json if public/ exists)
  --dir <path>      Project directory (default: current directory)`;

function parseOptions(args) {
  const values = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (!["--render", "--routes", "--dir"].includes(name)) {
      throw new Error(`Unknown option: ${name}`);
    }
    const value = args[++i];
    if (!value) throw new Error(`${name} needs a path`);
    values[name.slice(2)] = value;
  }
  return values;
}

function posix(path) {
  return path.split(sep).join("/");
}

/** Import path from a file to the render function, without extension. */
function importPath(from, to) {
  const path = posix(relative(dirname(from), to)).replace(/\.(ts|js|mjs)$/, "");
  return path.startsWith(".") ? path : `./${path}`;
}

function create(file, content, dir) {
  const shown = posix(relative(dir, file));
  if (existsSync(file)) {
    console.log(`  exists, unchanged: ${shown}`);
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(`  created: ${shown}`);
}

function template(name, render, target) {
  return readFileSync(join(TEMPLATES, name), "utf8").replace("{{RENDER}}", importPath(target, render));
}

/** Routes of existing Functions, so they are not lost in _routes.json. */
export function existingRoutes(functionsDir) {
  if (!existsSync(functionsDir)) return [];
  const routes = [];
  for (const name of readdirSync(functionsDir)) {
    const path = join(functionsDir, name);
    const base = name.replace(/\.(ts|js|mjs|tsx|jsx)$/, "");
    if (statSync(path).isDirectory()) {
      if (name === ADMIN_DIR) continue;
      routes.push(name.startsWith("[") ? "/*" : `/${name}/*`);
    } else if (base !== name) {
      if (base === "index") continue;
      if (base === "_middleware" || base.startsWith("[")) routes.push("/*");
      else routes.push(`/${base}`);
    }
  }
  return [...new Set(routes)];
}

/** Extends or creates _routes.json. Returns the new file as an object. */
export function addRoutes(current, existing) {
  const routes = current ?? { version: 1, include: [], exclude: [] };
  if (!Array.isArray(routes.include)) routes.include = [];
  if (!Array.isArray(routes.exclude)) routes.exclude = [];
  if (routes.version === undefined) routes.version = 1;
  const added = current ? ROUTES : [...ROUTES, ...existing];
  for (const route of added) {
    if (!routes.include.includes(route)) routes.include.push(route);
  }
  return routes;
}

export function init(args) {
  const values = parseOptions(args);
  const dir = resolve(values.dir ?? ".");
  const render = resolve(dir, values.render ?? "src/stratus/render.ts");
  const functions = join(dir, "functions");
  const homeFile = join(functions, "index.ts");
  const adminFile = join(functions, ADMIN_DIR, "[[path]].ts");

  let routesFile;
  if (values.routes) routesFile = resolve(dir, values.routes);
  else {
    const candidates = ["public/_routes.json", "static/_routes.json", "_routes.json"].map((p) =>
      join(dir, p),
    );
    routesFile =
      candidates.find((p) => existsSync(p)) ??
      (existsSync(join(dir, "public")) ? candidates[0] : candidates[2]);
  }

  console.log("stratus init:");
  // Note the routes of existing Functions before adding our own.
  const existing = existingRoutes(functions);
  create(homeFile, template("index.ts", render, homeFile), dir);
  create(adminFile, template("admin.ts", render, adminFile), dir);
  create(render, readFileSync(join(TEMPLATES, "render.ts"), "utf8"), dir);

  const current = existsSync(routesFile) ? JSON.parse(readFileSync(routesFile, "utf8")) : null;
  const before = JSON.stringify(current);
  const routes = addRoutes(current ? structuredClone(current) : null, existing);
  const shown = posix(relative(dir, routesFile));
  if (JSON.stringify(routes) === before) {
    console.log(`  exists, already complete: ${shown}`);
  } else {
    mkdirSync(dirname(routesFile), { recursive: true });
    writeFileSync(routesFile, `${JSON.stringify(routes, null, 2)}\n`);
    console.log(`  ${current ? "extended" : "created"}: ${shown} (include: ${routes.include.join(", ")})`);
  }
  const blocked = routes.exclude.filter(
    (r) => ROUTES.includes(r) || r === "/*" || r.startsWith(`/${ADMIN_DIR}`),
  );
  if (blocked.length > 0) {
    console.warn(`  Warning: exclude in ${shown} blocks ${blocked.join(", ")}. Please check.`);
  }
  if (routes.include.includes("/*")) {
    console.warn(`  Warning: "/*" in include sends every request through a Function.`);
  }
  console.log(`
Next:
  1. Put the placeholder <div data-stratus></div> where the notice should appear.
  2. Adapt ${posix(relative(dir, render))} to the look of the site.
  3. Set up the KV binding STRATUS, an Access application and the variables
     STRATUS_ACCESS_TEAM and STRATUS_ACCESS_AUD (see the package README).`);
}
