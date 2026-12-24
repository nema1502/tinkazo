// Vuelve a poner cada defecto, de a uno, y comprueba que su prueba falla.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const P = "src/games/pixi/", R = "src/games/tres/", viejo = readFileSync(".tmp-agente/viejo-mesa.txt", "utf8");
const casos = [
  ["delator del sapo", P + "sapo-sustos.ts", null, null, P + "sapo-sustos.test.ts", "ninguna señal acierta"],
  ["casi nunca de la que gana", P + "sapo-sustos.ts", "rimSlot = uno(quedan), landing", "rimSlot = uno(quedan.filter((s) => !premiadas.includes(s))), landing", P + "sapo-sustos.test.ts", "ninguna señal acierta"],
  ["relator nombra a quien salto", P + "sapo.ts", ".filter((s) => t < (saltaAt.get(s) ?? Infinity)).sort(", ".filter(() => t > -1).sort(", R + "sapo-3d-escena.test.ts", "se agachó"],
  ["clasificatoria al reves", P + "sapo.ts", "c.alpha = 1 - (1 - LOS_DEMAS) * Math.max(0, ola - suya);", "c.alpha = 1 - 0.5 * Math.max(0, ola - suya);", R + "sapo-3d-escena.test.ts", "clasificatoria los nombres"],
  ["la ranita no se sigue", R + "sapo-3d.ts", "volando.set(k,", "if (k < 0) volando.set(k,", R + "sapo-3d-escena.test.ts", "sobre su ranita"],
  ["ficha en la persona", P + "salida-vista.ts", "ancla: otra?.ancla ?? q, punta: otra?.punta ?? q", "ancla: q, punta: q", P + "salida-vista.test.ts", "lo que se mueve"],
  ["asusta antes de la ultima", R + "sapo-3d-gente.ts", " && sale < (m.ultima ?? Infinity)", "", R + "sapo-3d-lugares.test.ts", "cara de perder"],
  ["farol encima de las caras", P + "salida.ts", "if (p) out.push(caraDe(p));", "if (p && i < 0) out.push(caraDe(p));", P + "salida.test.ts", "farolito"],
  ["farol no se achica", P + "salida.ts", "export const FAROL_CHICO = 0.5;", "export const FAROL_CHICO = 1;", P + "salida.test.ts", "entre dos caras"],
  ["nombres debajo de la ficha", P + "pinata.ts", "...(palabra ? [palabra] : []), ...grandes.values()];", "...(palabra ? [palabra] : [])];", P + "pinata-salidas.test.ts", "no borra el nombre"],
  ["quien pega sale antes", P + "pinata.ts", "fallOrder = alFinalVa(caen, pega);", "fallOrder = caen;", P + "pinata-salidas.test.ts", "último palo"],
  ["cortado en el borde", P + "pinata.ts", ": Infinity;\n      cam.lookAt(g.ax + clamp(", ": Infinity;\n      cam.lookAt(g.ax + (0 * sobra + 1) * clamp(", P + "pinata-salidas.test.ts", "", "no"],
  ["cortado en el borde", P + "pinata.ts", "-sobra, sobra)", "-999, 999)", P + "pinata-salidas.test.ts", "entra toda la gente"],
  ["late todo el contador", P + "pinata.ts", "    cifra.scale.set(latido(", "    counterRoot.scale.set(latido(", P + "pinata-salidas.test.ts", "late el número"],
  ["casi sin turno", P + "pinata.ts", '...(story.arc === "susto" ? [turnoDelAsomo(peekIdx, T_PEEK)] : [])', "...[]", P + "pinata-salidas.test.ts", "se asoma con la luz"],
  ["casi con pose de ganar", R + "pinata-3d-ronda.ts", 'cambia("lamenta", r.asoma.cuanto * 1.6)', 'cambia("gana", r.asoma.cuanto * 1.6)', R + "pinata-3d-asomo.test.ts", "se agarra la cara"],
  ["rotura corta el alivio", P + "pinata-plan.ts", "Math.max(rotura, turnoDelAsomo(0, asomo).at + terminaDe(turnoDelAsomo(0, asomo)))", "Math.max(rotura, asomo + ASOMADO + 0.05)", P + "pinata-plan.test.ts", "se ve que se salva"],
  ["trompo delata al premiado", P + "trompo.ts", "const neutra = victims.some((v) => premiados.has(v));", "const neutra = victims.length > 1e9;", P + "trompo-salidas.test.ts", "sale antes del final"],
  ["auditor contra la mesa entera", "scripts/lib/delatores-senales.mjs", "const quedan = (t) => mesa.filter((i) => P.sigue(i, t));", "const quedan = (t) => mesa.filter(() => t > -1);", "scripts/lib/delatores-senales.test.mjs", "al lado del golpe"],
];
for (const [que, f, a, b, prueba, cual, no] of casos.filter((c) => /nombres debajo|cortado|pose/.test(c[0]))) {
  if (no) continue;
  const s = readFileSync(f, "utf8").replaceAll("\r\n", "\n");
  let nuevo;
  if (a === null) { const i = s.indexOf("/** Arma la mesa de"), j = s.indexOf("/** Cuánto después del golpe salta cada una"); nuevo = s.slice(0, i) + viejo + "\n" + s.slice(j); }
  else { if (s.split(a).length !== 2) { console.log("NO ESTA", que); continue; } nuevo = s.replace(a, () => b); }
  if (que === "cortado en el borde") nuevo = nuevo.replace("0.96 * e.todos", "e.todos");
  writeFileSync(f, nuevo);
  const r = spawnSync("pnpm", ["exec", "vitest", "run", prueba, "-t", `"${cual}"`], { encoding: "utf8", shell: true });
  console.log(r.status ? "FALLA COMO DEBE" : "PASA IGUAL (MAL)", "|", que, "|", ((r.stdout + r.stderr).match(/(?:AssertionError|Error)[^\n]*/) ?? [""])[0].slice(0, 170));
  writeFileSync(f, s);
}
