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
import { leerEvento, leerEventos } from "../stellar/v3/lecturas";
import type { AvisosVistos, Fuentes, Tramo } from "./juntar";
import { aperturasDe, eventoDeLaSala, type Apertura, type EventoDeLaSala } from "./otros";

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

/** Lo que se guarda para contestar con los avisos ya leídos antes de que se acabe ese plazo. */
const MARGEN_MS = 1_000;

/** De cuántos eventos con la misma lista se averigua quién los abrió. De los que quedan afuera no se sabe, y la página lo dice. */
const OTROS = 1_000;
const GUARDADOS_POR_PEDIDO = 100;
/** Los que ya no están guardados se buscan por su aviso: de a tantos por pedido, que es lo que admite la red, y hasta tantos pedidos. */
const POR_PEDIDO = 5;
const PEDIDOS = 4;
/** Lo que se espera por eso. Lo que no llegó queda sin saber, y los avisos ya leídos no se pierden. */
const PLAZO_DE_LAS_APERTURAS_MS = 10_000;

/**
 * Quién abrió esos eventos. Primero, los que la red todavía guarda, de a cien. De los demás se busca el aviso de su apertura desde
 * lo más viejo que haya: uno sellado después que el que se comprueba se pudo haber abierto mucho antes. `demasiados`: la red contestó, y
 * quedaron más de los que se buscan.
 */
async function quienesAbrieron(
  red: RedV3,
  ajenos: readonly { readonly id: string; readonly abierto: bigint | undefined }[],
  hasta: number | undefined,
  plazo: number,
  corte: Promise<void> | undefined,
): Promise<{ readonly aperturas: Apertura[]; readonly demasiados: boolean }> {
  const aperturas: Apertura[] = [];
  let demasiados = false;
  const buscar = async (): Promise<void> => {
    const ids = [...new Set(ajenos.map((a) => a.id))].slice(0, OTROS);
    const deACien = Array.from({ length: Math.ceil(ids.length / GUARDADOS_POR_PEDIDO) }, (_, i) => ids.slice(i * GUARDADOS_POR_PEDIDO, (i + 1) * GUARDADOS_POR_PEDIDO));
    const guardados = await Promise.all(deACien.map((unos) => leerEventos(red, unos).catch(() => null)));
    for (const [numero, { organizer, openedAt, room }] of guardados.flatMap((g) => [...(g ?? [])])) {
      if (organizer !== undefined && openedAt !== undefined) aperturas.push({ numero, abierto: openedAt, organiza: organizer, sala: room ?? null });
    }
    const faltan = [...new Set(ajenos.flatMap((a) => (aperturas.some((x) => x.numero === a.id && x.abierto === a.abierto) ? [] : [a.id])))];
    demasiados = faltan.length > PEDIDOS * POR_PEDIDO && !guardados.includes(null);
    const pedidos = Array.from({ length: PEDIDOS }, (_, i) => faltan.slice(i * POR_PEDIDO, (i + 1) * POR_PEDIDO)).filter((p) => p.length > 0);
    await Promise.all(
      pedidos.map(async (ids) => {
        const leidos = await leerAvisos(red, ids.map((id) => filtroDe({ name: "opened", id })), hasta === undefined ? {} : { hasta }).catch(() => null);
        aperturas.push(...aperturasDe(leidos?.avisos ?? []));
      }),
    );
  };
  await conTope(Promise.race([buscar(), ...(corte ? [corte] : [])]), plazo);
  return { aperturas: [...aperturas], demasiados };
}

async function avisosDe(red: RedV3, { numero, huella }: { readonly numero: string; readonly huella: string | null }, { desde, hasta }: Tramo, corte?: Promise<void>): Promise<AvisosVistos> {
  const fin = Date.now() + PLAZO_DE_LOS_AVISOS_MS - MARGEN_MS;
  const tramo = { ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }) };
  const filtros = [deUnEvento(numero), ...(huella === null ? [] : [filtroDe({ name: "sealed", batch: 1, commitment: huella })])];
  const { avisos, recortado } = await leerAvisos(red, filtros, tramo);
  // Con otra lista igual a la vista, hace falta su apertura: ahí está quién la organizó y su número de sala.
  const ajenos = avisos.flatMap((a) => (a.name === "sealed" && a.id !== numero ? [{ id: a.id, abierto: a.opened_at }] : []));
  if (ajenos.length === 0) return { avisos, recortado };
  return { avisos, recortado, ...(await quienesAbrieron(red, ajenos, hasta, Math.max(0, Math.min(PLAZO_DE_LAS_APERTURAS_MS, fin - Date.now())), corte)) };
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
  async avisos(nombre, que, tramo, corte) {
    const o = deLaLista(nombre);
    return o && conTope(avisosDe(o.red, que, tramo, corte), PLAZO_DE_LOS_AVISOS_MS);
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
