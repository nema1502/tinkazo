/**
 * El pedido: uno o dos envíos ya firmados, escritos para pasárselos a alguien que los mande.
 *
 * Adentro va solo lo que firmó la huella, así que quien lo recibe no puede cambiar a dónde van los dólares ni cuántos son. Puede mandarlo o no
 * mandarlo. Se pega en esta misma página, que lo lee entero antes de mostrarlo. Nunca llega por el enlace: se copia y se pega.
 */
import { aBase64url, deBase64url } from "../../../src/llave/contrato-portero";
import { leerAutorizacionDe } from "../../../src/dolares/revisar";
import type { RedDeDolares } from "../../../src/dolares/redes";
import type { Firmada } from "./firmar";

/** Cómo empieza un pedido, con la red adentro: uno de prueba no se confunde con uno de verdad. Y cómo termina, para saber si está entero. */
const marcaDe = (red: RedDeDolares): string => `SALIDA-${red.nombre === "mainnet" ? "1" : "PRUEBA1"}`;
const FIN = "FIN";

export const escribirPedido = (red: RedDeDolares, firmadas: readonly Firmada[]): string => [marcaDe(red), ...firmadas.map((f) => aBase64url(f.entrada.toXdr())), FIN].join(".");

/**
 * Lee un pedido de un texto pegado, aunque venga con un mensaje alrededor. Null si no hay uno entero, o si trae algo que no es una de las llamadas
 * de la lista, sin firmar, de dos cuentas o en otro orden. `desde`: en qué bloque va la red, que es desde donde lo sigue quien ayuda.
 */
export function leerPedido(red: RedDeDolares, texto: string, desde = 1): Firmada[] | null {
  // Una aplicación de mensajes puede partirlo en renglones. Si vienen varios, vale el último.
  const junto = texto.replace(/\s+/g, "");
  const principio = junto.lastIndexOf(`${marcaDe(red)}.`);
  const entero = principio < 0 ? null : /^[A-Z0-9-]+\.([\w-]+)(?:\.([\w-]+))?\.FIN/.exec(junto.slice(principio));
  if (!entero) return null;
  const firmadas: Firmada[] = [];
  for (const parte of entero.slice(1).filter((p): p is string => p !== undefined)) {
    const bytes = deBase64url(parte);
    const leida = bytes && leerAutorizacionDe(red, btoa(String.fromCharCode(...bytes)));
    if (!leida?.autorizacion.firmada) return null;
    const { llamada, numero, hasta } = leida.autorizacion;
    firmadas.push({ llamada, numero, desde, vence: hasta, entrada: leida.entrada });
  }
  const [a, b] = firmadas.map((f) => f.llamada);
  // Lo que cruza puede ir solo: el permiso ya se puso antes.
  const solo = !b && (a?.que === "mandar" || a?.que === "cruzar");
  const porElPuente = a?.que === "permitir" && b?.que === "cruzar" && a.cuenta === b.cuenta && a.monto === b.monto;
  return solo || porElPuente ? firmadas : null;
}
