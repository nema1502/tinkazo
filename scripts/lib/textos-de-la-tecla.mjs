import { readFileSync } from "node:fs";

/**
 * Lo que dice la tecla de sellar, leído de `src/i18n.ts` para que los auditores comparen contra el texto de hoy. Con dos
 * renglones o más dice cuántos («Sellar los 25 nombres», «Seal the 25 names»), con cuenta o sin ella. Con menos, la frase sola
 * («Sellar la lista»). Los auditores corren con node y no pueden importar el TypeScript de la página: por eso se lee el texto.
 */
const CON_NOMBRES = ["teclaNombres", "teclaParticipaciones", "teclaTurnos", "teclaEquipos", "teclaAmigos"];

/** Las dos apariciones de una clave en el diccionario: la primera es la de español y la segunda la de inglés. */
function dosIdiomas(fuente, clave) {
  const valores = [...fuente.matchAll(new RegExp(`(?:^|[\\s,{])${clave}: "([^"]*)"`, "gm"))].map((m) => m[1]);
  if (valores.length < 2) throw new Error(`src/i18n.ts no tiene ${clave} en los dos idiomas`);
  return { es: valores[0], en: valores[1] };
}

/** Las frases de la tecla en cada idioma: con el número (`{n}`) y la frase sola. */
export function frasesDeLaTecla(fuente = readFileSync(new URL("../../src/i18n.ts", import.meta.url), "utf8")) {
  const sola = dosIdiomas(fuente, "freeze");
  const con = CON_NOMBRES.map((k) => dosIdiomas(fuente, k));
  return {
    es: { conNombres: con.map((c) => c.es), sola: sola.es },
    en: { conNombres: con.map((c) => c.en), sola: sola.en },
  };
}

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const conNumero = (frase) => escapar(frase).replace(escapar("{n}"), "\\d+");

/**
 * La tecla con dos renglones o más: dice cuántos, en cualquiera de los dos idiomas, y nada más. Con `entera` en falso busca la
 * frase dentro de un texto más largo (lo que junta un auditor de lo que se ve).
 */
export function teclaConNombres(f = frasesDeLaTecla(), { entera = true } = {}) {
  const frases = [...f.es.conNombres, ...f.en.conNombres].map(conNumero).join("|");
  return new RegExp(entera ? `^(?:${frases})$` : `(?:${frases})`);
}

/** La tecla de sellar, con el número o con la frase sola. */
export function teclaDeSellar(f = frasesDeLaTecla()) {
  return new RegExp(`^(?:${[...f.es.conNombres, ...f.en.conNombres].map(conNumero).join("|")}|${escapar(f.es.sola)}|${escapar(f.en.sola)})$`);
}
