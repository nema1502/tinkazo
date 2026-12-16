/** Solo al tocar: coteja la lista y el resultado publicado. No verifica la firma ni vuelve a sortear. */
import { canonicalList, listHash } from "../protocol/canonical";
import { decodeProof } from "../protocol/proof";
import { bytesToHex, roundTime } from "../protocol/quicknet";
import { anclaDe, camposDistintos, MIN_LEAD_SECS } from "../protocol/verificacion";
import { cuentaValida } from "../sala/campana";
import { leerHistorial } from "../stellar/historial";
import { leerPromocion } from "../stellar/premios";
import { leerRegistro } from "../stellar/registro";
import { esLineaDePersona } from "./forma-persona";
import type { Campana } from "./modelo";

export interface Consulta extends Pick<Campana, "red" | "contrato" | "promo"> {
  /** Sin cuenta se cotejan los puestos publicados, no la identidad de la persona. */
  cuenta: string | null;
  signal?: AbortSignal;
  comprobante: string;
  sorteo: string;
  ronda: number;
  premios: number;
  ganadoras: readonly string[];
}

export type Dictamen = "coincide" | "sin-confirmar" | "red";

// Sin sondeo ni reintentos automáticos: a lo sumo un pedido a Horizon, uno por la promoción y uno por el resultado.
function lectores(signal?: AbortSignal) {
  // El import del SDK no se puede cancelar. Si termina tarde, ni siquiera la lectura interna de la promoción sale.
  const pedir: typeof fetch = async (url, init) => {
    if (signal?.aborted) throw signal.reason;
    if (!signal) return fetch(url, init);
    const combinada = init?.signal && AbortSignal.any ? AbortSignal.any([signal, init.signal]) : signal;
    return fetch(url, { ...init, signal: combinada });
  };
  return {
    leer: (red: Consulta["red"], hash: string) => leerHistorial(red, hash, {
      intentos: 1,
      fetch: pedir,
      leerPromocion: (contrato, id) => leerPromocion(contrato, id, { intentos: 1, fetch: pedir }),
    }),
    consultar: (contrato: Parameters<typeof leerRegistro>[0], id: string) => leerRegistro(contrato, id, pedir, 0, 1),
  };
}

export async function comprobar(c: Consulta, red = lectores(c.signal)): Promise<Dictamen> {
  const corte = c.comprobante.indexOf("#");
  if (corte < 0) return "sin-confirmar";
  const prueba = await decodeProof(c.comprobante.slice(corte)).catch(() => null);
  if (!prueba || prueba.net !== c.red || prueba.id !== c.sorteo || prueba.round !== c.ronda || !prueba.stx) return "sin-confirmar";
  const ancla = anclaDe(prueba);
  if (ancla.tipo !== "oficial") return "sin-confirmar";
  if (ancla.contrato.ultimoId !== undefined && BigInt(c.sorteo) > BigInt(ancla.contrato.ultimoId)) return "sin-confirmar";
  const nombres = prueba.names;
  if (!Array.isArray(nombres) || !nombres.every(c.cuenta === null ? esLineaDePersona : cuentaValida)) return "sin-confirmar";
  const lista = canonicalList(nombres.join("\n"));
  if (lista.length !== nombres.length || lista.some((nombre, i) => nombre !== nombres[i])) return "sin-confirmar";
  if (c.cuenta !== null && !lista.includes(c.cuenta)) return "sin-confirmar";
  if (!c.ganadoras.every((g) => lista.includes(g)) || c.premios !== c.ganadoras.length) return "sin-confirmar";

  if (new Set(c.ganadoras).size !== c.premios) return "sin-confirmar";
  if (c.signal?.aborted) return "red";
  const lectura = await red.leer(c.red, prueba.stx);
  if (c.signal?.aborted) return "red";
  if (!lectura.ok) return lectura.error === "red-caida" ? "red" : "sin-confirmar";
  const sello = lectura.sello;
  if (sello.hash !== prueba.stx && sello.hashInterior !== prueba.stx) return "sin-confirmar";
  if (c.contrato && c.contrato !== sello.contractId && c.contrato !== sello.premio?.contrato) return "sin-confirmar";
  if (sello.premio && sello.premio.sorteoId !== c.sorteo) return "sin-confirmar";
  if (c.promo !== null && c.promo !== sello.premio?.promocionId) return "sin-confirmar";
  if (sello.numWinners !== c.premios || sello.count !== lista.length || sello.listHash !== bytesToHex(listHash(lista))) return "sin-confirmar";
  if (sello.contractId !== ancla.contrato.contractId) return "sin-confirmar";
  if (sello.round !== c.ronda || sello.closedAt + MIN_LEAD_SECS > roundTime(c.ronda)) return "sin-confirmar";

  // La transacción sola no acredita el número ni quién ganó. El registro del contrato sí trae ambas cosas.
  const registro = await red.consultar(ancla.contrato, c.sorteo).catch(() => null);
  if (!registro || c.signal?.aborted) return "red";
  const { wasm, sello: guardado, resultado } = registro;
  if (wasm !== ancla.contrato.wasmSha256 || !guardado?.drawn || guardado.id !== c.sorteo || !resultado) return "sin-confirmar";
  if (camposDistintos(guardado, sello, ancla.contrato.contractId).length) return "sin-confirmar";
  if (resultado.raffleId !== c.sorteo || resultado.round !== c.ronda || resultado.drawnAt < roundTime(c.ronda)) return "sin-confirmar";
  if (new Set(resultado.winners).size !== c.premios) return "sin-confirmar";
  if (resultado.winners.length !== c.premios || resultado.winners.some((i, puesto) => lista[i] !== c.ganadoras[puesto])) return "sin-confirmar";
  return "coincide";
}
