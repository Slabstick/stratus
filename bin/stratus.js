#!/usr/bin/env node
import { einbauen, HILFE } from "./einbauen.js";

const [befehl, ...rest] = process.argv.slice(2);
try {
  if (befehl === "einbauen") einbauen(rest);
  else {
    console.log(HILFE);
    if (befehl && befehl !== "hilfe" && befehl !== "--help") process.exitCode = 1;
  }
} catch (fehler) {
  console.error(`stratus: ${fehler instanceof Error ? fehler.message : fehler}`);
  process.exitCode = 1;
}
