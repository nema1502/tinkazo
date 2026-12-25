import { SAMPLE } from "../../ejemplo";

/**
 * La gente que se turna en el círculo de luz de la ventana de entrar. Las dos primeras son de la lista de ejemplo (`src/ejemplo.ts`, la de la
 * demostración). Los demás nombres son solo la semilla de un dibujo. Todos saludan con la mano de la derecha de la pantalla, porque a la
 * izquierda está la llama (lo mira `elenco.test.ts`). En la placa va solo el primer nombre.
 * Sus dibujos quietos están en `public/entrada/`, por su lugar en esta lista, y los hace `scripts/entrada-a-imagen.mjs`.
 */
export const ELENCO: readonly string[] = [SAMPLE[4] ?? "", SAMPLE[2] ?? "", "Emilia Vargas", "Beto Quispe", "Lucía Paredes", "Omar Salazar", "Diego"];
export const LADO_DEL_ELENCO = 512;

export const primerNombre = (nombre: string): string => nombre.trim().split(/\s+/)[0] ?? "";
export const archivoDe = (lugar: number): string => `/entrada/gente-${lugar + 1}.webp`;
