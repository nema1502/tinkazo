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

export type EstadoDelVeredicto = "ok" | "partial" | "bad" | "working";

/**
 * El rótulo y el detalle del veredicto del evento con el modo de sus sorteos. Si es de Prueba, el rótulo empieza con
 * el nombre del modo (y la página le pone la marca naranja de siempre) y, en amarillo, el
 * detalle suma que esos sorteos se borran, porque ahí no aparecía en ningún lado. En verde ya lo dice su texto. En rojo no va: la frase
 * dice que en Prueba sale igual de justo, y al lado de que algo no cuadra es mentira. Si no es de Prueba, queda como vino.
 */
export function veredictoConModo(
  o: { estado: EstadoDelVeredicto; kicker: string; detalle: string; prueba: boolean },
  t: (clave: string) => string,
): { kicker: string; detalle: string; marca: boolean } {
  if (!o.prueba) return { kicker: o.kicker, detalle: o.detalle, marca: false };
  return {
    kicker: `${t("netTest")}, ${o.kicker}`,
    detalle: o.estado === "partial" ? `${o.detalle} ${t("netTestHint")}` : o.detalle,
    marca: true,
  };
}
