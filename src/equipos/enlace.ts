import { SERVICIO } from "../sala/cliente";
import { esCuentaPendiente } from "./modelo";

/**
 * El enlace del QR de los equipos: la página de registro del sitio, con la sala y la clave.
 *
 *   https://tinkazo.app/equipos.html?sala=<id>#<clave>
 *
 * La clave que cifra los datos del equipo va después del `#`: ningún navegador la manda a un servidor. La sala vive
 * en `s.tinkazo.app` (`workers/sala`); en local, para probar con `wrangler dev`, el enlace lleva además `servicio=`
 * y la página solo lo acepta desde `localhost`.
 *
 * El enlace propio de un equipo anotado sin cuenta (issue 575) es el mismo, con el equipo después de la clave:
 *
 *   https://tinkazo.app/equipos.html?sala=<id>#<clave>&equipo=<nombre provisorio>&llave=<llave del celular>
 *
 * Con él, el equipo se abre en otro navegador (el del teléfono, si se anotó desde una app) y pone su cuenta. Todo va
 * después del `#`: ningún navegador lo manda a un servidor.
 */

const ES_ID = /^[0-9A-Za-z]{8}$/;
const ES_CLAVE = /^[A-Za-z0-9_-]{22}$/;
const ES_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export interface SalaDeRegistro {
  id: string;
  clave: string;
  servicio: string;
}

export function enlaceDeRegistro(s: SalaDeRegistro, origen: string, red?: "mainnet" | "testnet", conModoDePrueba = false): string {
  const q = new URLSearchParams({ sala: s.id });
  // Un evento en Oficial lleva su modo en el enlace: quien lo abre entra en ese modo y la pestaña lo guarda.
  // Uno de Prueba solo lo lleva cuando existe el modo Oficial: sin él no hay otro modo al que se pueda ir a parar y el
  // enlace queda como siempre. Con los dos modos, el celular abre en el de la sala y no en el que tenía su pestaña.
  if (red === "mainnet") q.set("red", "oficial");
  else if (red === "testnet" && conModoDePrueba) q.set("red", "prueba");
  if (s.servicio !== SERVICIO) q.set("servicio", s.servicio);
  return `${origen.replace(/\/$/, "")}/equipos.html?${q.toString()}#${s.clave}`;
}

/**
 * A dónde va "Ir al sorteo" desde el registro de un equipo. Con los dos modos lleva el modo de la sala en la dirección:
 * no depende de que la pestaña haya podido guardarlo. Sin el modo Oficial es la dirección de siempre.
 */
export function direccionDelSorteo(red: "mainnet" | "testnet", hayModoOficial: boolean): string {
  return hayModoOficial ? `/?red=${red === "mainnet" ? "oficial" : "prueba"}#sortear` : "/#sortear";
}

/** La sala que dice un enlace, o `null` si le falta algo o no tiene la forma. */
export function leerEnlaceDeRegistro(search: string, hash: string, hostname: string): SalaDeRegistro | null {
  const q = new URLSearchParams(search);
  const id = q.get("sala") ?? "";
  // Después de la clave puede venir el equipo del enlace propio (`leerEquipoDelEnlace`).
  const clave = hash.replace(/^#/, "").split("&")[0] ?? "";
  if (!ES_ID.test(id) || !ES_CLAVE.test(clave)) return null;
  const otro = q.get("servicio");
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  return { id, clave, servicio: otro && local && ES_LOCAL.test(otro) ? otro : SERVICIO };
}

/** Un equipo anotado sin cuenta: su nombre provisorio y la llave del celular que lo anotó. */
export interface EquipoDelEnlace {
  cuenta: string;
  llave: string;
}

const ES_LLAVE = /^[A-Za-z0-9_-]{22,64}$/;

/** Lo que va después del `#`: la clave, y el equipo si es el enlace propio de uno sin cuenta. */
export function hashDelEquipo(clave: string, e: EquipoDelEnlace | null): string {
  return e ? `${clave}&${new URLSearchParams({ equipo: e.cuenta, llave: e.llave }).toString()}` : clave;
}

/** El equipo del enlace propio, o `null` si el enlace es el del QR o lo que trae no tiene la forma. */
export function leerEquipoDelEnlace(hash: string): EquipoDelEnlace | null {
  const [, ...resto] = hash.replace(/^#/, "").split("&");
  if (resto.length === 0) return null;
  const q = new URLSearchParams(resto.join("&"));
  const cuenta = q.get("equipo") ?? "";
  const llave = q.get("llave") ?? "";
  return esCuentaPendiente(cuenta) && ES_LLAVE.test(llave) ? { cuenta, llave } : null;
}
