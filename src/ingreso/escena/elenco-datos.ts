/**
 * La gente que se turna en el círculo de luz de la ventana de entrar. No son personas: cada nombre es la semilla de un dibujo. Todos saludan con
 * la mano de la derecha de la pantalla, porque a la izquierda está la llama (lo mira `elenco.test.ts`). En su placa va solo el primer nombre.
 * Sus dibujos quietos están en `public/entrada/` y los hace `scripts/entrada-a-imagen.mjs`.
 */
export const ELENCO: readonly string[] = ["Emilia Vargas", "Beto Quispe", "Lucía Paredes", "Omar Salazar", "Diego"];
export const LADO_DEL_ELENCO = 512;

export const primerNombre = (nombre: string): string => nombre.trim().split(/\s+/)[0] ?? "";
export const archivoDe = (nombre: string): string => `/entrada/${primerNombre(nombre).normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase()}.webp`;
