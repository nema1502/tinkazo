/**
 * El tope del orden de turnos en la red de pruebas, para los casos F y G de `scripts/audit-modos.mjs` (issue #95):
 * con tantas personas como el tope se sella, y con una más el botón queda apagado y sale la nota del tope.
 * Lo que no necesita navegador vive acá para poder probarlo solo.
 */

import { readFileSync } from "node:fs";

/** El tope del protocolo, el que vale cuando el contrato de la red no declara el suyo (`src/stellar/config.ts`). */
const TOPE_DEL_PROTOCOLO = 300;

/** Cuántos turnos admite el contrato vigente de la red de pruebas: `testnet.maxWinners` de `src/stellar/deployments.json`. */
export function topeDePrueba(deployments = JSON.parse(readFileSync(new URL("../../../src/stellar/deployments.json", import.meta.url), "utf8"))) {
  const n = Number(deployments?.testnet?.maxWinners);
  return Number.isInteger(n) && n > 0 ? n : TOPE_DEL_PROTOCOLO;
}

/** Una lista de `n` nombres inventados, con el número en dos cifras para que el orden se lea fácil: «Participante 07». */
export const nombresDePrueba = (n) => Array.from({ length: n }, (_, i) => `Participante ${String(i + 1).padStart(2, "0")}`);

/** ¿La nota del selector es la del tope, con la cifra de la red? La misma frase que `turnsLimit` de `src/i18n.ts`, en los dos idiomas. */
export const esNotaDelTope = (texto, tope) =>
  new RegExp(`(El orden llega hasta ${tope} turnos en este modo|The order goes up to ${tope} turns in this mode)`).test(String(texto));

/** ¿La barra de lo que sigue dice que no se puede sellar por el tope, y no que se está sellando? */
export const barraDiceElTope = (texto, tope) =>
  new RegExp(`(no se puede sellar, el orden llega hasta ${tope} turnos|can't seal, the order goes up to ${tope} turns)`).test(String(texto)) &&
  !/sellando|sealing/i.test(String(texto));

/**
 * ¿Este pedido a la red de Stellar es de un sello? Los que se miran: mandar una transacción o simularla (RPC de Soroban,
 * por POST de JSON-RPC) y cualquier POST a Horizon. Leer el ledger o el estado no cuenta: la página lo hace sola. Devuelve
 * qué pedido es, o "" si no es de un sello. `request` es el del protocolo del navegador: `{ url, method, postData }`.
 */
export function pedidoDeSello(request) {
  const url = String(request?.url ?? "");
  if (String(request?.method ?? "").toUpperCase() !== "POST") return "";
  if (/horizon/i.test(url)) return `POST ${url}`;
  if (!/soroban|rpc\./i.test(url)) return "";
  try {
    const metodo = String(JSON.parse(request.postData ?? "{}").method ?? "");
    return metodo === "sendTransaction" || metodo === "simulateTransaction" ? metodo : "";
  } catch {
    return "";
  }
}

/**
 * Las únicas frases que pueden decir «premio» o «gana» en pantalla con el orden de turnos: son de las opciones del selector de
 * modo («Sortear premios», «Gana una persona o varias») y de la nota de los juegos que el orden apaga («Este juego es para
 * premios.»), y hablan de eso a propósito. Se sacan por su texto exacto, no por el contenedor: cualquier otra cosa que se
 * cuele en esos lugares la sigue viendo `checkSinGanador`. Que sean las de `src/i18n.ts` lo prueba `tope.test.mjs`.
 */
export const FRASES_DE_OTROS_MODOS = [
  "Sortear premios",
  "Gana una persona o varias",
  "Este juego es para premios.",
  "Draw prizes",
  "One or more people win",
  "This game is for prizes.",
];
