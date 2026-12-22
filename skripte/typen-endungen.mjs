// tsc schreibt in die .d.ts-Dateien die Importe mit „.ts“, wie im Quelltext. Für Seiten, die
// das Paket einbinden, sollen sie auf die .js-Dateien in dist zeigen.
import { readdir, readFile, writeFile } from "node:fs/promises";

const ordner = new URL("../dist/", import.meta.url);
for (const name of await readdir(ordner)) {
  if (!name.endsWith(".d.ts")) continue;
  const datei = new URL(name, ordner);
  const alt = await readFile(datei, "utf8");
  const neu = alt.replace(/(from\s+"\.\/[^"]+)\.ts"/g, '$1.js"');
  if (neu !== alt) await writeFile(datei, neu);
}
