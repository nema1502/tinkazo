/**
 * ¿Van los retratos de los muñecos en este aparato (`src/personajes/retrato.ts`)? En todos los que juegan en 3D, también en los más
 * flojos: ahí se hacen de a menos y con menos detalle (`enLoMinimo`). No trae three.js.
 *
 * Con una conexión lenta o con ahorro de datos también: el sorteo baja lo mismo (`engine.ts`), y mientras llega se ve la silueta de cada quien.
 * Nunca se guarda que no: se vuelve a mirar cada vez.
 */
import { hasWebGL } from "../../webgl";
import { entornoDelEquipo3D, nivelInicial3D } from "../calidad";

let minimo: boolean | null = null;

export const vanLosRetratos = (): boolean => hasWebGL();

/** Los juegos abrirían en la calidad mínima. */
export const enLoMinimo = (): boolean => (minimo ??= nivelInicial3D(entornoDelEquipo3D()).nivel === "minima");
