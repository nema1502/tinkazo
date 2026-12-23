import { bytesToHex } from "@noble/hashes/utils.js";
import { canonicalList, listHash } from "../protocol/canonical";
import { verifyRoundAsync } from "../protocol/firma";
import { fetchRound } from "../protocol/quicknet";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import type { ContratoOficialV3 } from "../recibo-v3/tipos";
import { SAMPLE } from "../state";
import deployments from "../stellar/deployments.json";
import { deUnEvento, filtroDe, leerAvisos } from "../stellar/v3/avisos";
import { redV3, type RedV3 } from "../stellar/v3/contrato";
import { buscarElCierre, codigoDelContrato, verTransacciones } from "../stellar/v3/historial";
import { leerEvento } from "../stellar/v3/lecturas";
import type { AvisosVistos, Fuentes, Tramo } from "./juntar";
import { eventoDeLaSala, type EventoDeLaSala } from "./otros";

/** De dónde lee la página que comprueba: la red de Stellar, su historial y drand. Todo es lectura pública, sin cuenta ni permiso. */

interface FilaV3 {
  readonly wasmSha256: string;
  readonly firstRoom: number;
  /** La transacción que lo creó. Su sobre no baja con el sitio (`src/stellar/lista-en-el-build.ts`): lo trae la red. */
  readonly creation?: { readonly tx: string };
}

/** La red y su fila en la lista de los oficiales. `null` si esa red no tiene un contrato v3 oficial. */
function deLaLista(nombre: string): { red: RedV3; fila: FilaV3 } | null {
  if (nombre !== "testnet" && nombre !== "mainnet") return null;
  const red = redV3(nombre);
  const fila = (deployments as unknown as Record<string, { v3?: FilaV3 } | null>)[nombre]?.v3;
  return red && fila ? { red, fila } : null;
}

/** Lo que se esperan los avisos. Si la red está trabada, quien mira no puede quedar esperando con la página en blanco. */
const PLAZO_DE_LOS_AVISOS_MS = 25_000;
const conTope = <T>(tarea: Promise<T>, ms: number): Promise<T | null> => {
  let reloj: ReturnType<typeof setTimeout>;
  const tope = new Promise<null>((listo) => (reloj = setTimeout(() => listo(null), ms)));
  return Promise.race([tarea.catch(() => null), tope]).finally(() => clearTimeout(reloj));
};

/** Cuántos eventos con la misma lista se identifican: son los filtros que admite un pedido. */
const OTROS = 5;

async function avisosDe(red: RedV3, { numero, huella }: { readonly numero: string; readonly huella: string | null }, { desde, hasta }: Tramo): Promise<AvisosVistos> {
  const tramo = { ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }) };
  const filtros = [deUnEvento(numero), ...(huella === null ? [] : [filtroDe({ name: "sealed", batch: 1, commitment: huella })])];
  const { avisos, recortado } = await leerAvisos(red, filtros, tramo);
  // Con otra lista igual a la vista, hace falta su apertura: ahí está quién la organizó y su número de sala.
  const ajenos = [...new Set(avisos.flatMap((a) => (a.name === "sealed" && a.id !== numero ? [a.id] : [])))].slice(0, OTROS);
  if (ajenos.length === 0) return { avisos, recortado };
  const suyas = await leerAvisos(red, ajenos.map((id) => filtroDe({ name: "opened", id })), tramo);
  return { avisos: [...avisos, ...suyas.avisos], recortado };
}

export const FUENTES: Fuentes = {
  oficial(nombre): ContratoOficialV3 | null {
    const o = deLaLista(nombre);
    return o && { red: nombre, contrato: o.red.contractId, wasm: o.fila.wasmSha256, frase: o.red.passphrase };
  },
  async transacciones(nombre, hashes, corte) {
    const o = deLaLista(nombre);
    return o ? verTransacciones(o.red, hashes, corte) : new Map();
  },
  async codigo(nombre) {
    const o = deLaLista(nombre);
    return o && codigoDelContrato(o.red, o.fila.creation);
  },
  async estado(nombre, numero) {
    const o = deLaLista(nombre);
    return o && leerEvento(o.red, numero).catch(() => null);
  },
  async avisos(nombre, que, tramo) {
    const o = deLaLista(nombre);
    return o && conTope(avisosDe(o.red, que, tramo), PLAZO_DE_LOS_AVISOS_MS);
  },
  async cierre(nombre, cuenta, evento, desde) {
    const o = deLaLista(nombre);
    return o && buscarElCierre(o.red, cuenta, evento, desde);
  },
  firma: (ronda) =>
    fetchRound(ronda, { attempts: 3, delayMs: 1_000, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) }).then(
      (r) => r.signature,
      () => null,
    ),
  firmaVale: verifyRoundAsync,
  ahora: () => BigInt(Math.floor(Date.now() / 1_000)),
  deEjemplo: () => bytesToHex(listHash(canonicalList(SAMPLE.join("\n")))),
};

/** Lo que pasó al buscar un número de sala. `de-antes`: es menor que el primero del contrato v3, así que es de un sorteo suelto. */
export type SalaBuscada = { readonly que: "esta"; readonly evento: EventoDeLaSala } | { readonly que: "no-esta" | "de-antes" | "sin-mirar" };

/** ¿Hay eventos que buscar en esa red? */
export const haySalas = (red: string): boolean => deLaLista(red) !== null;

export async function buscarSala(nombre: string, sala: bigint): Promise<SalaBuscada> {
  const o = deLaLista(nombre);
  if (!o) return { que: "no-esta" };
  if (sala < BigInt(o.fila.firstRoom)) return { que: "de-antes" };
  const mirar = async (): Promise<SalaBuscada> => {
    const abiertos = await leerAvisos(o.red, { name: "opened", room: sala });
    const abrio = abiertos.avisos.find((a) => a.name === "opened" && a.room === sala);
    if (!abrio) return { que: "no-esta" };
    const { avisos } = await leerAvisos(o.red, deUnEvento(abrio.id), { desde: abrio.bloque });
    const evento = eventoDeLaSala(sala, avisos);
    return evento ? { que: "esta", evento } : { que: "sin-mirar" };
  };
  return (await conTope(mirar(), PLAZO_DE_LOS_AVISOS_MS)) ?? { que: "sin-mirar" };
}
