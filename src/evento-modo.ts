/**
 * El modo de un evento, para la página del evento y para lo que se comparte de él. Un evento sale del enlace: cada
 * sorteo trae el `net` de su comprobante, y un sorteo de Prueba se borra cuando Stellar reinicia esa red, así que quien lo mira
 * (o lo recibe en un grupo) tiene que saber que lo es. La verificación de un sorteo suelto ya lo dice con la
 * marca naranja (`verify.ts`); acá se hace lo mismo con el evento. Todo depende del modo Oficial: sin él, todo es de
 * Prueba y no hay nada que distinguir.
 */

/** Si algún sorteo del evento es de Prueba, según el comprobante que trae el enlace. */
export const eventoEsDePrueba = (sorteos: readonly { net?: string | undefined }[]): boolean => sorteos.some((s) => s.net === "testnet");

/**
 * Si el evento junta sorteos de Prueba con otros que no lo son: de Oficial, o hechos sin sello. Ahí no se puede decir que el evento es
 * de Prueba: lo dice cada sorteo, en la página, en la foto y, contados, en el mensaje.
 */
export const deLosDosModos = (sorteos: readonly { net?: string | undefined }[]): boolean => eventoEsDePrueba(sorteos) && sorteos.some((s) => s.net !== "testnet");

/** Cuántos sorteos son de Prueba. */
export const cuantosDePrueba = (sorteos: readonly { net?: string | undefined }[]): number => sorteos.filter((s) => s.net === "testnet").length;

/**
 * El rótulo de arriba de un evento de Prueba: Sorteo de prueba, o 3 sorteos de prueba. Si junta los dos modos, el nombre del modo adelante del
 * rótulo de siempre, y cuál es de prueba lo dice cada tarjeta.
 */
export const rotuloDePrueba = (sorteos: readonly { net?: string | undefined }[], kicker: string, t: (clave: string) => string): string =>
  deLosDosModos(sorteos) ? `${t("netTest")}, ${kicker}` : sorteos.length === 1 ? t("msgPrueba") : t("evNSorteosPrueba").replace("{n}", String(sorteos.length));

export type EstadoDelVeredicto = "ok" | "partial" | "bad" | "working";

/**
 * El rótulo y el detalle del veredicto del evento con el modo de sus sorteos. Si es de Prueba, el rótulo lo dice (`prueba`, de
 * `rotuloDePrueba`, y la página le pone la marca de siempre) y, en amarillo, el detalle suma que ahí se sortea gratis las veces que uno
 * quiera. En verde ya lo dice su texto. En rojo no va: ahí se habla de lo que no cuadra. Vacío, no es de Prueba y queda como vino.
 */
export function veredictoConModo(
  o: { estado: EstadoDelVeredicto; kicker: string; detalle: string; prueba: string },
  t: (clave: string) => string,
): { kicker: string; detalle: string; marca: boolean } {
  if (!o.prueba) return { kicker: o.kicker, detalle: o.detalle, marca: false };
  return {
    kicker: o.prueba,
    detalle: o.estado === "partial" ? `${o.detalle} ${t("pruebaGratis")}`.trim() : o.detalle,
    marca: true,
  };
}
