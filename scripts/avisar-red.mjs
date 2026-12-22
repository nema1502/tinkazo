#!/usr/bin/env node
/**
 * Abre o actualiza el issue de aviso de la vigilancia de la red (scripts/lib/aviso-red-issue.mjs).
 * Lo corre .github/workflows/vigilar-red.yml después del guion de vigilancia, con lo que ese
 * guion dejó en sus salidas. Usa `gh` y el token de la corrida; los valores entran por el entorno.
 *
 *   RESUMEN=... CODIGO=1 [DIARIO=--diario] GH_TOKEN=... node scripts/avisar-red.mjs
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { TITULO, aplicarAviso, decidirAvisoDeRed, describirFallo, limpiarEstado } from "./lib/aviso-red-issue.mjs";

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });

function issueAbierto() {
  const lista = JSON.parse(gh("issue", "list", "--state", "open", "--search", `"${TITULO}" in:title`, "--json", "number,title,body", "--limit", "20"));
  const uno = lista.find((i) => i.title === TITULO);
  return uno ? { numero: uno.number, cuerpo: uno.body } : null;
}

try {
  const plan = decidirAvisoDeRed({
    resumen: process.env.RESUMEN,
    codigo: process.env.CODIGO ?? "1",
    diario: Boolean(process.env.DIARIO),
    abierto: issueAbierto(),
  });
  aplicarAviso(plan, gh);
  if (plan.accion === "nada") console.log("Sin novedades: no hay nada que avisar.");
  else if (plan.accion === "abrir") console.log("Issue de aviso abierto.");
  else console.log(`Issue ${plan.numero} al día${plan.comentario ? " y comentado" : ""}.`);
} catch (e) {
  // Que el aviso no se haya entregado se dice en la corrida (anotación y resumen) con el estado que se
  // quería avisar, para que no se pierda. El paso lleva continue-on-error: lo rojo es el de la vigilancia.
  const motivo = describirFallo(e);
  const estado = limpiarEstado(process.env.RESUMEN);
  console.log(`::error title=No se pudo avisar en un issue::${motivo}. Estado que se quería avisar: ${estado}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `No se pudo avisar en un issue (${motivo}).\n\nEstado que se quería avisar: ${estado}\n`);
  }
  process.exitCode = 1;
}
