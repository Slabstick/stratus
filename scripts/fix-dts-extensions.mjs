// tsc writes the imports in the .d.ts files with ".ts", as in the source. Sites that use the
// package need them to point at the .js files in dist.
import { readdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("../dist/", import.meta.url);
for (const name of await readdir(dir)) {
  if (!name.endsWith(".d.ts")) continue;
  const file = new URL(name, dir);
  const before = await readFile(file, "utf8");
  const after = before.replace(/(from\s+"\.\/[^"]+)\.ts"/g, '$1.js"');
  if (after !== before) await writeFile(file, after);
}
