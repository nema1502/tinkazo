// node .tmp-agente/repetir.mjs <etiqueta> <veces> <ahogo> archivo...   Corre los archivos juntos, varias veces, con procesos que gastan procesador.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const [etiqueta, veces, ahogo, ...archivos] = process.argv.slice(2);
const parte = process.env.PARTE || "1";
const quemar = Array.from({ length: Number(ahogo) }, () => spawn("yes", [], { stdio: "ignore" }));
const cuenta = {};
const suma = (k) => (cuenta[k] = (cuenta[k] ?? 0) + 1);
const correr = () => new Promise((ok) => {
  const h = spawn("node", ["node_modules/vitest/vitest.mjs", "run", ...archivos], { env: { ...process.env, NO_COLOR: "1" } });
  let s = "";
  h.stdout.on("data", (d) => (s += d));
  h.stderr.on("data", (d) => (s += d));
  h.on("close", (c) => ok([c, s]));
});
for (let k = 1; k <= Number(veces); k++) {
  const desde = Date.now();
  const [codigo, s] = await correr();
  const malas = [...new Set([...s.matchAll(/^ ?FAIL +(.*)$/gm), ...s.matchAll(/(This error originated in "[^"]+")/g)].map((m) => m[1].trim()))];
  malas.forEach(suma);
  const total = /^ +Tests +.*$/m.exec(s)?.[0].trim();
  console.log(`[${etiqueta} ${parte}.${k}] codigo ${codigo} en ${Math.round((Date.now() - desde) / 1000)} s, ${total}`);
  for (const m of malas) console.log("   MAL " + m);
  if (codigo !== 0) { mkdirSync(`.tmp-agente/salidas/${etiqueta}`, { recursive: true }); writeFileSync(`.tmp-agente/salidas/${etiqueta}/${parte}-${k}.txt`, s.slice(-60000)); }
}
quemar.forEach((q) => q.kill());
console.log(`RESUMEN ${etiqueta} parte ${parte}: ${veces} vueltas ${JSON.stringify(cuenta)}`);
