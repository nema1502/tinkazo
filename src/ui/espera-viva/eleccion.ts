/**
 * Qué animación acompaña la espera antes del juego (#626): Falta un momento y Ya casi, entre el sello y el show.
 *
 * Hay cinco versiones para elegir, y ninguna se ve si nadie la pide: sin el parámetro y sin la herramienta por momentos,
 * la espera queda exactamente como siempre.
 *
 * - `?espera=tejido`, `?espera=llama`, `?espera=senal` o `?espera=viaje` elige una, en la herramienta, la pantalla
 *   grande, la cortina
 *   del show y el celular de quien mira.
 * - Con la herramienta por momentos prendida (`momentos/bandera.ts`) y sin parámetro, va `tejido`.
 * - `?espera=micro` es el viaje en micro (#773), a pantalla completa. Es también la que va con la pantalla del mundo
 *   (`?mundo=1`) cuando nadie pidió otra.
 * - `?espera=no` la apaga, también con la herramienta por momentos y con la pantalla del mundo.
 *
 * Lo que pide la dirección se recuerda en la pestaña (`sessionStorage`), igual que la bandera: entrar con la cuenta o
 * pasar a la pantalla grande es irse a otra dirección y volver sin el parámetro. Desde la demo o el ensayo vale mientras
 * la dirección lo trae, pero no se recuerda: el sorteo de verdad que viene después se ve como lo pide su propia dirección.
 * Lo recordado nunca pisa lo que pide la dirección. Un valor que no es ninguno de estos no cambia nada.
 *
 * No importa `state.ts`: ese módulo lee la dirección al cargar, y esto tiene que poder probarse solo.
 */

import { fichaMomentosActiva } from "../momentos/bandera";
import { enEnsayo } from "../../ensayo-modo";

/** Las versiones, en el orden en que se ofrecen: `viaje` es el viaje al juego (`viaje/index.ts`) y `micro`, el viaje en micro (`micro/index.ts`). */
export const VERSIONES_DE_ESPERA = ["tejido", "llama", "senal", "viaje", "micro"] as const;
export type VersionDeEspera = (typeof VERSIONES_DE_ESPERA)[number];

/** La que va con la herramienta por momentos cuando nadie pidió otra. */
export const ESPERA_DE_MOMENTOS: VersionDeEspera = "tejido";

/** La que va con la pantalla del mundo cuando nadie pidió otra. */
export const ESPERA_DEL_MUNDO: VersionDeEspera = "micro";

/**
 * Si va la pantalla del mundo: `?mundo=1` en la dirección, lo que quedó de ella en la pestaña, o el sitio construido con
 * `VITE_MUNDO`. Acá solo se lee, con las mismas claves de su bandera, que es la que lo recuerda.
 */
export function conMundo(search: string = currentSearch(), valor: unknown = import.meta.env.VITE_MUNDO): boolean {
  if (valor === "1" || valor === 1) return true;
  const pedido = new URLSearchParams(search).get("mundo");
  if (pedido !== null) return pedido === "1";
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem("tinkazo.mundo") === "1";
  } catch {
    return false;
  }
}

/** El valor que la apaga. */
export const ESPERA_APAGADA = "no";

/** Donde queda recordada en esta pestaña. */
const CLAVE_ESPERA = "tinkazo.espera";

const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

const esVersion = (v: string | null | undefined): v is VersionDeEspera => (VERSIONES_DE_ESPERA as readonly string[]).includes(v ?? "");

/** Lo que pide la dirección: una versión, `no`, o `null` si no trae el parámetro o trae otra cosa. */
export function esperaPedida(search: string = currentSearch()): VersionDeEspera | typeof ESPERA_APAGADA | null {
  const valor = new URLSearchParams(search).get("espera")?.trim().toLowerCase();
  if (valor === ESPERA_APAGADA) return ESPERA_APAGADA;
  return esVersion(valor) ? valor : null;
}

/** Lo que quedó recordado en esta pestaña, si quedó algo válido. */
export function esperaRecordada(): VersionDeEspera | typeof ESPERA_APAGADA | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const v = sessionStorage.getItem(CLAVE_ESPERA);
    if (v === ESPERA_APAGADA) return ESPERA_APAGADA;
    return esVersion(v) ? v : null;
  } catch {
    return null;
  }
}

function recordar(valor: VersionDeEspera | typeof ESPERA_APAGADA): void {
  try {
    // Se lee en cada cuarto de segundo de la espera: solo se escribe si cambió.
    if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(CLAVE_ESPERA) !== valor) sessionStorage.setItem(CLAVE_ESPERA, valor);
  } catch {
    /* sin almacenamiento, vale mientras la dirección lo traiga */
  }
}

/** Si se está probando (la demo o el ensayo): lo que pide la dirección vale, pero no queda para después. */
function seEstaProbando(search: string): boolean {
  if (new URLSearchParams(search).has("demo")) return true;
  if (typeof document !== "undefined" && document.body?.dataset.demo === "1") return true;
  return enEnsayo();
}

/** La versión que trae el enlace del celular de quien mira (`a`), mientras esa vista está abierta. No se recuerda. */
let delEnlace: VersionDeEspera | null = null;

/**
 * Fija la versión que trae el enlace del celular, así el celular ve la misma que la sala. La llama la vista del celular
 * antes de bajar los dibujos y la suelta al salir (con `null`). Un valor que no es una versión no cambia nada.
 */
export function fijarVersionDelEnlace(a: string | null | undefined): void {
  delEnlace = esVersion(a) ? a : null;
}

/**
 * La versión que se ve, o `null` para la espera de siempre. Primero la dirección (y se recuerda, salvo en la demo o el
 * ensayo), después la del enlace del celular, después lo recordado en la pestaña, y al final la pantalla del mundo y la
 * herramienta por momentos.
 */
export function esperaElegida(search: string = currentSearch(), momentos: () => boolean = () => fichaMomentosActiva(undefined, search)): VersionDeEspera | null {
  const pedida = esperaPedida(search);
  if (pedida !== null && !seEstaProbando(search)) recordar(pedida);
  const vale = pedida ?? delEnlace ?? esperaRecordada();
  if (vale === ESPERA_APAGADA) return null;
  if (vale !== null) return vale;
  if (conMundo(search)) return ESPERA_DEL_MUNDO;
  return momentos() ? ESPERA_DE_MOMENTOS : null;
}
