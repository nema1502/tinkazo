/**
 * El módulo de la llave para la red de prueba: lo que baja `carga.ts` con `VITE_LLAVE=prueba`, solo en local. Le suma al
 * módulo la fila de la red de prueba, y es el único archivo del módulo que la importa: la fila de la red principal no está en
 * este grafo.
 */
import { FILA_DE_PRUEBA } from "./fila-de-prueba";
import { contextoPara, type ContextoDeLaLlave, type LugarDeLaPagina } from "./modulo";

export * from "./modulo";

/** La fila de la red de este armado. */
export const FILA = FILA_DE_PRUEBA;

/** El contexto de la llave en este armado y esta página, o null (ver `contextoPara`). */
export const contextoDelArmado = (lugar?: LugarDeLaPagina): ContextoDeLaLlave | null => contextoPara(FILA_DE_PRUEBA, lugar);
