// npx stratus einbauen: legt die Dateien an, die eine Seite für das Paket braucht. Vorhandene
// Dateien bleiben unangetastet. Einzige Ausnahme ist _routes.json: Dort ergänzt der Befehl die
// fehlenden Einträge und lässt alle anderen stehen.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const VORLAGEN = join(dirname(fileURLToPath(import.meta.url)), "..", "vorlagen");
const ROUTEN = ["/", "/verwaltung", "/verwaltung/*"];
export const HILFE = `Aufruf: npx stratus einbauen [Optionen]

Legt an, was noch fehlt (vorhandene Dateien bleiben, wie sie sind):
  functions/index.ts                 Function für die Startseite
  functions/verwaltung/[[pfad]].ts   Function für /verwaltung
  src/stratus/render.ts              Vorlage der Render-Funktion
  public/_routes.json                Function nur für /, /verwaltung und bisherige Functions;
                                     eine vorhandene Datei wird ergänzt, nicht ersetzt

Optionen:
  --render <pfad>   Ort der Render-Funktion (Standard: src/stratus/render.ts)
  --routes <pfad>   Ort der _routes.json (Standard: public/_routes.json, sofern es public/ gibt)
  --ordner <pfad>   Projektordner (Standard: aktueller Ordner)`;

function optionen(argumente) {
  const werte = {};
  for (let i = 0; i < argumente.length; i++) {
    const name = argumente[i];
    if (!["--render", "--routes", "--ordner"].includes(name)) {
      throw new Error(`Unbekannte Option: ${name}`);
    }
    const wert = argumente[++i];
    if (!wert) throw new Error(`${name} braucht einen Pfad`);
    werte[name.slice(2)] = wert;
  }
  return werte;
}

function posix(pfad) {
  return pfad.split(sep).join("/");
}

/** Import-Pfad von einer Datei zur Render-Funktion, ohne Endung. */
function importPfad(von, zu) {
  const pfad = posix(relative(dirname(von), zu)).replace(/\.(ts|js|mjs)$/, "");
  return pfad.startsWith(".") ? pfad : `./${pfad}`;
}

function anlegen(datei, inhalt, ordner) {
  const anzeige = posix(relative(ordner, datei));
  if (existsSync(datei)) {
    console.log(`  vorhanden, nicht verändert: ${anzeige}`);
    return;
  }
  mkdirSync(dirname(datei), { recursive: true });
  writeFileSync(datei, inhalt);
  console.log(`  angelegt: ${anzeige}`);
}

function vorlage(name, render, ziel) {
  return readFileSync(join(VORLAGEN, name), "utf8").replace("{{RENDER}}", importPfad(ziel, render));
}

/** Routen der Functions, die es schon gibt, damit sie in _routes.json nicht verloren gehen. */
export function bisherigeRouten(functionsOrdner) {
  if (!existsSync(functionsOrdner)) return [];
  const routen = [];
  for (const name of readdirSync(functionsOrdner)) {
    const pfad = join(functionsOrdner, name);
    const basis = name.replace(/\.(ts|js|mjs|tsx|jsx)$/, "");
    if (statSync(pfad).isDirectory()) {
      if (name === "verwaltung") continue;
      routen.push(name.startsWith("[") ? "/*" : `/${name}/*`);
    } else if (basis !== name) {
      if (basis === "index") continue;
      if (basis === "_middleware" || basis.startsWith("[")) routen.push("/*");
      else routen.push(`/${basis}`);
    }
  }
  return [...new Set(routen)];
}

/** Ergänzt oder erzeugt _routes.json. Gibt die neue Datei als Objekt zurück. */
export function routenErgaenzen(vorhanden, bisherige) {
  const routen = vorhanden ?? { version: 1, include: [], exclude: [] };
  if (!Array.isArray(routen.include)) routen.include = [];
  if (!Array.isArray(routen.exclude)) routen.exclude = [];
  if (routen.version === undefined) routen.version = 1;
  const neu = vorhanden ? ROUTEN : [...ROUTEN, ...bisherige];
  for (const route of neu) {
    if (!routen.include.includes(route)) routen.include.push(route);
  }
  return routen;
}

export function einbauen(argumente) {
  const werte = optionen(argumente);
  const ordner = resolve(werte.ordner ?? ".");
  const render = resolve(ordner, werte.render ?? "src/stratus/render.ts");
  const functions = join(ordner, "functions");
  const startseite = join(functions, "index.ts");
  const verwaltung = join(functions, "verwaltung", "[[pfad]].ts");

  let routenDatei;
  if (werte.routes) routenDatei = resolve(ordner, werte.routes);
  else {
    const moeglich = ["public/_routes.json", "static/_routes.json", "_routes.json"].map((p) => join(ordner, p));
    routenDatei =
      moeglich.find((p) => existsSync(p)) ??
      (existsSync(join(ordner, "public")) ? moeglich[0] : moeglich[2]);
  }

  console.log("stratus einbauen:");
  // Erst die Routen der bisherigen Functions merken, bevor eigene dazukommen.
  const bisherige = bisherigeRouten(functions);
  anlegen(startseite, vorlage("index.ts", render, startseite), ordner);
  anlegen(verwaltung, vorlage("verwaltung.ts", render, verwaltung), ordner);
  anlegen(render, readFileSync(join(VORLAGEN, "render.ts"), "utf8"), ordner);

  const vorhanden = existsSync(routenDatei) ? JSON.parse(readFileSync(routenDatei, "utf8")) : null;
  const vorher = JSON.stringify(vorhanden);
  const routen = routenErgaenzen(vorhanden ? structuredClone(vorhanden) : null, bisherige);
  const anzeige = posix(relative(ordner, routenDatei));
  if (JSON.stringify(routen) === vorher) {
    console.log(`  vorhanden, schon vollständig: ${anzeige}`);
  } else {
    mkdirSync(dirname(routenDatei), { recursive: true });
    writeFileSync(routenDatei, `${JSON.stringify(routen, null, 2)}\n`);
    console.log(`  ${vorhanden ? "ergänzt" : "angelegt"}: ${anzeige} (include: ${routen.include.join(", ")})`);
  }
  const gesperrt = routen.exclude.filter((r) => ROUTEN.includes(r) || r === "/*" || r.startsWith("/verwaltung"));
  if (gesperrt.length > 0) {
    console.warn(`  Achtung: exclude in ${anzeige} sperrt ${gesperrt.join(", ")}. Bitte prüfen.`);
  }
  if (routen.include.includes("/*")) {
    console.warn(`  Achtung: "/*" in include lässt jede Anfrage durch eine Function laufen.`);
  }
  console.log(`
Weiter:
  1. Platzhalter <div data-stratus></div> an die Stelle der Anzeige setzen.
  2. ${posix(relative(ordner, render))} an das Aussehen der Seite anpassen.
  3. KV-Binding STRATUS, Access-Anwendung und die Variablen STRATUS_ACCESS_TEAM und
     STRATUS_ACCESS_AUD einrichten (README des Pakets).`);
}
