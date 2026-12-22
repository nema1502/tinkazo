import { sha256 } from "@noble/hashes/sha2.js";
import { listHash } from "../protocol/canonical";
import { concatBytes } from "@noble/hashes/utils.js";
import type { Almacen } from "./guardado";
import type { HuellaDeLosQueLlegan } from "./lineas";
import { nuevoEvento, programaDe, salioElNumero, tandaSellada, type EventoV3 } from "./estado";
import { planDeLaTanda, type PedidoDeTanda, type PlanDeLaTanda } from "./plan";

/** Lo común de las pruebas del evento. No viaja en el sitio. Los nombres son inventados. */

export const CUENTA = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
export const CONTRATO = "CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB";
/** 21 de diciembre de 2026, en milisegundos. */
export const AHORA = 1_797_811_200_000;

/** Una huella con un dato secreto por tanda, como la que va a dar el protocolo. */
export const huellaDeMentira: HuellaDeLosQueLlegan = (lineas, tanda) => sha256(concatBytes(new Uint8Array(32).fill(tanda), listHash([...lineas])));

export const eventoDePrueba = (premios: readonly string[], otraVuelta = false): EventoV3 =>
  nuevoEvento({ red: "testnet", cuenta: CUENTA, contrato: CONTRATO, ahora: AHORA, programa: programaDe(premios), otraVuelta });

export function planear(e: EventoV3, pide: Omit<PedidoDeTanda, "huellaDeLosQueLlegan">): PlanDeLaTanda {
  const r = planDeLaTanda(e, { ...pide, huellaDeLosQueLlegan: huellaDeMentira });
  if (!r.ok) throw new Error(`el plan no sale: ${r.freno}`);
  return r.plan;
}

/** Anota un sello como si la red lo hubiera aceptado. */
export const sellar = (e: EventoV3, plan: PlanDeLaTanda): EventoV3 =>
  tandaSellada(e, plan, { hash: `sello-${plan.tanda}`, ronda: BigInt(33_000_000 + plan.tanda), sala: 10_001n, terminaA: AHORA / 1000 + 43_200 });

/** Una semilla con la que salen exactamente esas líneas en los primeros lugares, buscándola. */
export function semillaPara(e: EventoV3, sirve: (elegidas: readonly number[]) => boolean): string {
  for (let i = 0; i < 20_000; i++) {
    const semilla = i.toString(16).padStart(64, "0");
    if (sirve(salioElNumero(e, e.tandas.length, semilla).tandas[e.tandas.length - 1]?.elegidas ?? [])) return semilla;
  }
  throw new Error("ninguna semilla sirve");
}

/** Sella la tanda que sigue y saca su número, con la semilla que cumpla lo que se pide. */
export function sortear(e: EventoV3, pide: Omit<PedidoDeTanda, "huellaDeLosQueLlegan">, sirve: (elegidas: readonly number[]) => boolean = () => true): EventoV3 {
  const sellado = sellar(e, planear(e, pide));
  return salioElNumero(sellado, sellado.tandas.length, semillaPara(sellado, sirve));
}

/** Un almacén como el del navegador, en memoria. `lleno` hace fallar cada escritura. */
export function almacenDeMentira(lleno = false): Almacen & { readonly datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    get length() {
      return datos.size;
    },
    key: (i) => [...datos.keys()][i] ?? null,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      if (lleno) throw new DOMException("sin lugar", "QuotaExceededError");
      datos.set(k, v);
    },
    removeItem: (k) => void datos.delete(k),
  };
}
