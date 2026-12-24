import { readFileSync } from "node:fs"; import { gzipSync } from "node:zlib"; import { join } from "node:path";
import * as P from "../scripts/lib/peso-paginas.mjs";
const [dist, pag, ...busca] = process.argv.slice(2);
const t = readFileSync(join(dist, pag), "utf8");
const r = [...t.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
for (const x of [...new Set(r)]) { const s = readFileSync(join(dist, x)); const h = busca.filter((b) => s.includes(b)); console.log(String(gzipSync(s, { level: 9 }).length).padStart(7), x, h.join(" | ")); }
