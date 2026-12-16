import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const g = (f) => gzipSync(readFileSync(f), { level: 9 }).length;
for (const d of process.argv.slice(2)) {
  const h = readFileSync(`${d}/participar.html`, "utf8");
  const js = [...new Set([...h.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]))];
  console.log(d, "html", g(`${d}/participar.html`), "js total", js.reduce((s, f) => s + g(`${d}/${f}`), 0), "trozos", js.length, "entrada", g(`${d}/${js.find((f) => /participar-/.test(f))}`));
  console.log(js.map((f) => `${f.replace(/assets\//, "").replace(/-[\w-]{8}\.js$/, "")}:${g(`${d}/${f}`)}`).join(" "));
}
