/**
 * Los rótulos del viaje (#626): el nombre del lugar que entra con cada postal, como el título de un nivel. Siempre es un
 * lugar y nunca un país. Se ven en mayúsculas por la hoja de estilos, no se leen en voz alta (van adentro de la
 * animación, con `aria-hidden`) y no cambian el texto del reloj ni del botón.
 */

import type { EscenaId } from "./ruta";

export type IdiomaDelViaje = "es" | "en";

export const ROTULOS: Readonly<Record<IdiomaDelViaje, Readonly<Partial<Record<EscenaId, string>>>>> = {
  es: {
    carreton: "Santa Cruz",
    toborochi: "Santa Cruz",
    comparsa: "Santa Cruz",
    cordillera: "Los Andes",
    patio: "Abancay",
    fiesta: "Acolman",
  },
  en: {
    carreton: "Santa Cruz",
    toborochi: "Santa Cruz",
    comparsa: "Santa Cruz",
    cordillera: "The Andes",
    patio: "Abancay",
    fiesta: "Acolman",
  },
};

/** El rótulo de una escena en el idioma de la página. */
export function rotuloDe(escena: EscenaId, idioma: string): string {
  const lengua: IdiomaDelViaje = idioma.toLowerCase().startsWith("en") ? "en" : "es";
  return ROTULOS[lengua][escena] ?? ROTULOS.es[escena] ?? "";
}
