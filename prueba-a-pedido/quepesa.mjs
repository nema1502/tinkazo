import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { trozosDelHtml } from "../scripts/lib/peso-participar.mjs";
const dist = "dist-cara-entera", js = trozosDelHtml(readFileSync(`${dist}/index.html`, "utf8")).js;
const B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", V = Object.fromEntries([...B].map((c, i) => [c, i]));
const por = new Map();
for (const f of js) {
  const p = `${dist}/${f.replace(/^\//, "")}`; if (!existsSync(p + ".map")) { console.log("sin mapa", f); continue; }
  const code = readFileSync(p, "utf8").split("\n"), m = JSON.parse(readFileSync(p + ".map", "utf8")), trozos = m.sources.map(() => "");
  let src = 0;
  m.mappings.split(";").forEach((l, li) => { let col = 0; const segs = [];
    for (const s of l.split(",")) { if (!s) continue; const n = []; let v = 0, sh = 0; for (const c of s) { const d = V[c]; v |= (d & 31) << sh; if (d & 32) sh += 5; else { n.push(v & 1 ? -(v >> 1) : v >> 1); v = 0; sh = 0; } } col += n[0]; if (n.length > 1) { src += n[1]; segs.push([col, src]); } }
    segs.forEach(([c, s], i) => { trozos[s] += (code[li] ?? "").slice(c, segs[i + 1]?.[0]); }); });
  m.sources.forEach((s, i) => { const k = s.replace(/^(\.\.\/)+/, ""); por.set(k, (por.get(k) ?? 0) + gzipSync(trozos[i], { level: 9 }).length); });
}
const o = [...por].sort((a, b) => b[1] - a[1]);
console.log(js.length, "trozos"); console.log(o.filter(([k]) => /lista-pegada|nombres-de-pila|importer|csv|cuidado|pregunta-comas|sumar-lista/.test(k)).map(([k, n]) => n + " " + k).join("\n"));
console.log("----"); console.log(o.filter(([k]) => k.startsWith("src")).slice(0, 110).map(([k, n]) => n + " " + k).join("\n"));
