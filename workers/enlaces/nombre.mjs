#!/usr/bin/env node
// Con qué se guarda un nombre en el servicio: hace falta para sacar uno a pedido, porque el servicio no sabe cuál es cuál.
//   node nombre.mjs devfest
// Imprime lo que va en DELETE /v1/nombres/<...>. No habla con nadie. Los pasos, en README.md, Los nombres.
import { registerHooks } from "node:module";

// `reglas.ts` importa sin extensión, como todo el sitio.
registerHooks({ resolve: (e, c, sigue) => sigue(/^\.{1,2}\/[^.]*$/.test(e) ? `${e}.ts` : e, c) });
const [{ llavesDe }, { comoDireccion, paraBuscar }] = await Promise.all([import("../../src/nombre/clave.ts"), import("../../src/nombre/reglas.ts")]);

const dir = comoDireccion(process.argv[2] ?? "");
if (!dir) {
  console.error("Falta el nombre: node nombre.mjs devfest");
  process.exit(1);
}
console.log((await llavesDe(paraBuscar(dir))).pedir);
