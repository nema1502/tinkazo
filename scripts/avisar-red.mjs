#!/usr/bin/env node
/**
 * Abre o actualiza el issue de aviso de la vigilancia de la red (scripts/lib/aviso-red-issue.mjs).
 * Lo corre .github/workflows/vigilar-red.yml después del guion de vigilancia, con lo que ese
 * guion dejó en sus salidas. Usa `gh` y el token de la corrida; los valores entran por el entorno.
 *
 *   RESUMEN=... CODIGO=1 [DIARIO=--diario] GH_TOKEN=... node scripts/avisar-red.mjs
 */
import { execFileSync } from "node:child_process";
import { TITULO, decidirAvisoDeRed } from "./lib/aviso-red-issue.mjs";

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });

function issueAbierto() {
  const lista = JSON.parse(gh("issue", "list", "--state", "open", "--search", `"${TITULO}" in:title`, "--json", "number,title,body", "--limit", "20"));
  const uno = lista.find((i) => i.title === TITULO);
  return uno ? { numero: uno.number, cuerpo: uno.body } : null;
}

const plan = decidirAvisoDeRed({
  resumen: process.env.RESUMEN,
  codigo: process.env.CODIGO ?? "1",
  diario: Boolean(process.env.DIARIO),
  abierto: issueAbierto(),
});

if (plan.accion === "nada") {
  console.log("Sin novedades: no hay nada que avisar.");
} else if (plan.accion === "abrir") {
  gh("issue", "create", "--title", TITULO, "--body", plan.cuerpo);
  console.log("Issue de aviso abierto.");
} else {
  const n = String(plan.numero);
  gh("issue", "edit", n, "--body", plan.cuerpo);
  if (plan.comentario) gh("issue", "comment", n, "--body", plan.comentario);
  console.log(`Issue ${n} al día${plan.comentario ? " y comentado" : ""}.`);
}
