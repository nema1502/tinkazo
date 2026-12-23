/**
 * Los ocho lugares del viaje en micro, en maqueta. Cada uno tiene dos planos (`lejos` y `medio`), lo suyo que se mueve (`cosas`) y su luz.
 * Las imágenes las saca `scripts/lugares-a-imagen.mjs`.
 */
import type { Maqueta } from "./maqueta";
import { acolman } from "./acolman";
import { cartagena } from "./cartagena";
import { cusco } from "./cusco";
import { lapaz } from "./lapaz";
import { montevideo } from "./montevideo";
import { santacruz } from "./santacruz";
import { sucre } from "./sucre";
import { uyuni } from "./uyuni";

/** La luz de un plano. Los colores van con su fuerza. */
export interface Luz {
  readonly cielo: readonly [color: number, fuerza: number];
  readonly suelo: readonly [color: number, fuerza: number];
  readonly sol: readonly [color: number, fuerza: number];
  /** Hacia dónde está el sol, y qué tan blando es el borde de sus sombras. */
  readonly desde: readonly [number, number, number];
  readonly blando?: number;
  /** El aire que hay en el medio: entre qué dos fondos crece, y cuánto tapa en cada uno. */
  readonly aire?: { readonly tono: number; readonly de: number; readonly a: number; readonly poco?: number; readonly mucho: number };
  /** Lo que el agua refleja del cielo, por filas de la tira. */
  readonly refleja?: readonly (readonly [fila: number, color: number])[];
  /** Lo que alumbra a su alrededor lo que está prendido. */
  readonly halo?: { readonly ancho: number; readonly cuanto: number };
}

export interface LugarEnMaqueta {
  readonly luz: Readonly<Record<"lejos" | "medio", Luz>>;
  lejos(): Maqueta;
  medio(): Maqueta;
}

export const MAQUETAS = { santacruz, lapaz, uyuni, sucre, cusco, cartagena, montevideo, acolman } as const;
