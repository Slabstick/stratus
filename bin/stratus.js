#!/usr/bin/env node
import { HELP, init } from "./init.js";

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === "init") init(rest);
  else {
    console.log(HELP);
    if (command && command !== "help" && command !== "--help") process.exitCode = 1;
  }
} catch (error) {
  console.error(`stratus: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
