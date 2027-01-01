/**
 * Cómo terminó un pedido de la huella para entrar, en el contador anónimo (`../contar.ts`): cuántas veces, nunca quién. Aparte de `pedir.ts`
 * para que lo que se pide en el toque no traiga el contador.
 */
import { contar } from "../contar";
import { contarEntradaConRed } from "../ui/contadores";
import type { ComoTermino } from "./pedir";

/** Cuánto tardó el navegador en decir que no tiene ninguna llave, en tramos: con eso se ajusta cuánto se espera. */
export const tramo = (ms: number): "0-150" | "150-300" | "300-500" | "500-700" | "700+" => (ms < 150 ? "0-150" : ms < 300 ? "150-300" : ms < 500 ? "300-500" : ms < 700 ? "500-700" : "700+");

/** Entró una persona con la huella: la primera cuenta conectada de la pestaña, como con Google. */
export const contarQueEntro = (red: "mainnet" | "testnet"): boolean => contarEntradaConRed("key", red);

export function contarLaHuella(como: ComoTermino, por: "list" | "silent", tardo: number | null): void {
  contar("entry_key", { end: como, way: por, ...(tardo === null ? {} : { took: tramo(tardo) }) });
}
