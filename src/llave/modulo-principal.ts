/**
 * El módulo de la llave para la red principal: lo que baja `carga.ts` con `VITE_LLAVE=1`. Le suma al módulo la fila de la red
 * principal, y es el único archivo del módulo que la importa: la fila de la red de prueba no está en este grafo.
 */
import { FILA_PRINCIPAL } from "./fila-principal";
import { contextoPara, type ContextoDeLaLlave, type LugarDeLaPagina } from "./modulo";

export * from "./modulo";

/** La fila de la red de este armado. */
export const FILA = FILA_PRINCIPAL;

/** El contexto de la llave en este armado y esta página, o null (ver `contextoPara`). */
export const contextoDelArmado = (lugar?: LugarDeLaPagina): ContextoDeLaLlave | null => contextoPara(FILA_PRINCIPAL, lugar);
