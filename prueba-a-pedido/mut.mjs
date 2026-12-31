// Saca cada arreglo, corre su prueba y dice si falla.
import { readFileSync, writeFileSync } from "node:fs"; import { spawnSync } from "node:child_process";
const L = "src/games/pixi/bolillas-lugares.ts", P = "src/games/pixi/bolillas-plan.ts", M = "src/games/tres/bolillas-3d-mira.ts", V = "src/games/tres/bolillas-3d.ts", G = "scripts/lib/delatores-grabador.mjs", S = "src/state.ts", B = "src/games/pixi/bolillas.ts", N = "src/games/pixi/bolillas-nombres-3d.ts";
const T3 = "src/games/tres/bolillas-3d.test.ts", TA = "src/games/tres/bolillas-3d-aparato.test.ts", TP = "src/games/pixi/bolillas-plan.test.ts";
const casos = [
  ["luz de quien pierde", M, "(sale === null ? 1 : 1 - suave((t - sale) / (0.3 * d.E)))", "1", T3, "apaga el claro de sol"],
  ["muestra corta", P, "h.vuelven = t + muestra - VUELVE - 0.02;", "h.vuelven = t + 3.1;", T3, "jugada de muestra"],
  ["una sola raya de dos", P, "ctx.apurado ? PUNTAS_DE_RAPIDO : PUNTAS", "PUNTAS", T3, "en la raya cada quien"],
  ["sin mirar los pies", P, ", pisa(a), pisa(b));", ");", T3, "pasa por los pies"],
  ["buscar camino para cientos", P, "if (x.gente.length > CON_CAMINO_LIBRE) return caminosDeMuchas(x, n, E);", "", TP, "con mil y con dos mil"],
  ["más de doscientas", S, 'if (game === "bolillas" && people > WHEEL_MAX) return "pinata";', "", "src/state.test.ts", "Bolillas cuenta"],
  ["banco junto en el celular", M, "if (abierto && parada && m <= CANICAS_MAX) return enElBancoAbierto(m, alto);", "", T3, "el celular"],
  ["nombre del banco", N, 'donde: parada ? "pecho" : sentados', 'donde: sentados', "src/games/pixi/bolillas-nombres.test.ts", "debajo de la cara"],
  ["capa de la palabra", G, "ds.corona !== undefined)", "(ds.corona !== undefined || app.stage.children.at(-1).children.some((x) => x.visible)))", "scripts/lib/delatores-grabador.test.mjs", "cara nueva"],
  ["vuelven a su asiento", P, 'va(i, y.t + 0.5 * E, "hoyo", esperanAlLado++)', 'va(i, y.t + 0.5 * E, "banco", i)', T3, "quien ya tiró y sigue"],
  ["bolilla que vuela", V, "donde = vuelve ? (b.u < 0.5 ? [p.x, p.h - r0 + r, p.y] : enPuno(quien, r))", "donde = vuelve ? mezcla(suelo, enPuno(quien, r), suave(b.u), 0.03)", TA, "no cruza sola"],
  ["sin acercarse", M, "if (mano) c = mezclar(c, mano, deCerca(d, t));", "", T3, "se acerca a la mano"],
  ["al mismo punto", V, "[suyo.x, hundida(r0) + 0.02, suyo.y]", "[0, hundida(r0) + 0.02, 0]", TA, "en su lugar del hoyo"],
  ["sin la que viene", P, "if (viene) otras.push", "if (false && viene) otras.push", TP, "tampoco en Rápido"],
  ["sin flor", V, "const son = Math.min(PETALOS, Math.max(12, d.n))", "const son = 0 * PETALOS", TA, "se abre una flor"],
  ["número antes", P, "[tCae + CAE * E] : [])], cuenta", "[tCae] : [])], cuenta", TP, "el número baja a uno"],
  ["plano sin encoger", B, "if (!v3) m = mapeoPlano(d, p);", "if (!v3) m = mapeoPlano(d, p);", "", ""],
  ["plano", P, "return { ...m, e: Math.min(m.e,", "return { ...m, e: Math.max(m.e,", "src/games/pixi/bolillas-plano.test.ts", ""],
];
let mal = 0;
for (const [que, f, a, b, prueba, nombre] of casos) {
  if (!prueba) continue;
  const antes = readFileSync(f, "utf8"); if (antes.split(a).length !== 2) { console.log("NO ENCONTRADO", que); mal = 1; continue; }
  writeFileSync(f, antes.replace(a, () => b));
  const r = spawnSync("pnpm", ["exec", "vitest", "run", prueba, ...(nombre ? ["-t", nombre] : [])], { encoding: "utf8", timeout: 240000 });
  writeFileSync(f, antes);
  const linea = (r.stdout.match(/AssertionError: [^\n]*/) ?? r.stdout.match(/Error: [^\n]*/) ?? [""])[0];
  console.log(r.status ? "FALLA, bien" : "PASA, MAL", "|", que, "|", linea.slice(0, 170)); if (!r.status) mal = 1;
}
process.exit(mal);
