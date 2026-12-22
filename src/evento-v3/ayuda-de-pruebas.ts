import { arrivalsHash } from "../protocol/v3";
import type { Almacen } from "./guardado";
import type { HuellaDeLosQueLlegan } from "./lineas";
import { nuevoEvento, programaDe, salioElNumero, tandaSellada, type EventoV3 } from "./estado";
import { planDeLaTanda, type PedidoDeTanda, type PlanDeLaTanda } from "./plan";

/** Lo común de las pruebas del evento. No viaja en el sitio. Los nombres son inventados. */

export const CUENTA = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
export const CONTRATO = "CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB";
/** 21 de diciembre de 2026, en milisegundos. */
export const AHORA = 1_797_811_200_000;

/** 32 bytes con un número adentro: una clave, una sal o una semilla que es la misma en cada corrida. */
export const bytes32 = (n: number): string => n.toString(16).padStart(64, "0");

/** La sal de quienes llegan en una tanda. En un evento de verdad son 32 bytes al azar (§6). */
export const salDeMentira = (tanda: number): string => bytes32(tanda);
/** La huella de quienes llegan, con la cuenta del protocolo y esa sal. */
export const huellaDeMentira: HuellaDeLosQueLlegan = (lineas, tanda) => arrivalsHash(lineas, salDeMentira(tanda));

let claves = 0;
/** Un evento sin abrir. Su clave cambia quiénes salen (§7.2), así que va numerada y no al azar: cada prueba da siempre lo mismo. */
export const eventoDePrueba = (premios: readonly string[], otraVuelta = false, clave = bytes32(++claves)): EventoV3 =>
  nuevoEvento({ red: "testnet", cuenta: CUENTA, contrato: CONTRATO, ahora: AHORA, programa: programaDe(premios, "es"), otraVuelta, clave });

export function planear(e: EventoV3, pide: Omit<PedidoDeTanda, "huellaDeLosQueLlegan">): PlanDeLaTanda {
  const r = planDeLaTanda(e, { ...pide, huellaDeLosQueLlegan: huellaDeMentira });
  if (!r.ok) throw new Error(`el plan no sale: ${r.freno}`);
  return r.plan;
}

/** Anota un sello como si la red lo hubiera aceptado. */
export function sellar(e: EventoV3, plan: PlanDeLaTanda): EventoV3 {
  const segundos = AHORA / 1000;
  return tandaSellada(e, plan, { hash: `sello-${plan.tanda}`, ronda: BigInt(33_000_000 + plan.tanda), sala: 100_001n, abiertoA: BigInt(segundos), terminaA: segundos + 43_200 });
}

/** Una semilla con la que salen exactamente esas líneas en los primeros lugares, buscándola. */
export function semillaPara(e: EventoV3, sirve: (elegidas: readonly number[]) => boolean): string {
  for (let i = 0; i < 20_000; i++) {
    const semilla = bytes32(i);
    if (sirve(salioElNumero(e, e.tandas.length, semilla).tandas[e.tandas.length - 1]?.elegidas ?? [])) return semilla;
  }
  throw new Error("ninguna semilla sirve");
}

/** Sella la tanda que sigue y saca su número, con la semilla que cumpla lo que se pide. */
export function sortear(e: EventoV3, pide: Omit<PedidoDeTanda, "huellaDeLosQueLlegan">, sirve: (elegidas: readonly number[]) => boolean = () => true): EventoV3 {
  const sellado = sellar(e, planear(e, pide));
  return salioElNumero(sellado, sellado.tandas.length, semillaPara(sellado, sirve));
}

/** Números al azar que se repiten, de cero a uno menos que el tope: la misma semilla da siempre los mismos. */
export function azar(semilla: number): (tope: number) => number {
  let s = semilla;
  return (tope) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % tope;
  };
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
