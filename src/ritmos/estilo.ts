/**
 * Los tres estilos en que se escuchan los ocho ritmos, para elegir el de la casa: con tambores, que es el que suena hoy, en 8 bits y la
 * mezcla de los dos. Acá están solo los nombres: qué toca cada uno está en `estilos.ts`, que baja aparte.
 */
export const LOS_ESTILOS = ["tambores", "8bits", "mezcla"] as const;
export type Estilo = (typeof LOS_ESTILOS)[number];

/** El estilo que pide la dirección (`?ritmo=taquirari&estilo=8bits`). Sin pedirlo, el de hoy. */
export function estiloDeLaDireccion(busqueda: string = typeof location === "undefined" ? "" : location.search): Estilo {
  const e = new URLSearchParams(busqueda).get("estilo");
  return LOS_ESTILOS.find((x) => x === e) ?? "tambores";
}
