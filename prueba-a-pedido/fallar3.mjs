// Saca cada parte del arreglo de la vuelta 2, de a una, y mira que alguna prueba falle. Despues, las nuevas diez veces solas.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const P = "src/llave/pagina.ts", V = "src/llave/vista.ts";
const casos = [
  ["excluir sin lo leido", P, "credencialesQueExcluir(leido?.llaves ?? [], ctx.rp.rpId)", "credencialesQueExcluir([], ctx.rp.rpId)"],
  ["al volver de Google ofrece Preparar", P, "m.pintar(elTope() ?? { p: \"P0\", confirmado: true });", "m.pintar({ p: \"P0\", confirmado: true });"],
  ["la lista no cambia de idioma", P, "        if (idioma() === enEste) return;\n", "        if (enEste) return;\n"],
  ["la lista no sabe que viene de un sello", P, "{ deSello: true as const }", "{}"],
  ["los botones de la lista no hacen nada", P, "void accionDeFallo(a, mm, acciones)", "void mm"],
  ["No salio suma un renglon", V, "{ lineas: [], estado: tx(\"llUsarNoSalio\") }", "{ estado: tx(\"llUsarNoSalio\") }"],
  ["con una lista sin sellar, sacar es el grande", V, "        if (!sinLista) return {", "        if (false) return {"],
];
const correr = (...a) => { const r = spawnSync("pnpm", ["exec", "vitest", "run", "src/llave/pagina.test.ts", "src/llave/vista.test.ts", ...a], { encoding: "utf8" }); return { s: r.status, t: r.stdout.replace(/\u001b\[[0-9;]*m/g, "") }; };
let mal = 0;
for (const [que, f, a, b] of casos) {
  const crudo = readFileSync(f, "utf8"), antes = crudo.replace(/\r\n/g, "\n");
  if (antes.split(a).length !== 2) { console.log("NO ESTA", que); mal = 1; continue; }
  writeFileSync(f, antes.replace(a, () => b));
  const n = /Tests\s+(\d+) failed/.exec(correr().t)?.[1] ?? "0";
  writeFileSync(f, crudo);
  console.log(n === "0" ? "NADIE LO NOTA" : "falla", n, que); if (n === "0") mal = 1;
}
for (let i = 1; i <= 10; i++) { const r = correr("-t", "754"); console.log("vuelta", i, r.s, /Tests .*/.exec(r.t)?.[0]); mal ||= r.s; }
process.exit(mal ? 1 : 0);
