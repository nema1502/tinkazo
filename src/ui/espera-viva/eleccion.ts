/**
 * Qué animación acompaña la espera antes del juego (#626): Falta un momento y Ya casi, entre el sello y el show.
 *
 * Hay tres versiones para elegir, y ninguna se ve si nadie la pide: sin el parámetro y sin la herramienta por momentos,
 * la espera queda exactamente como siempre.
 *
 * - `?espera=tejido`, `?espera=llama` o `?espera=senal` elige una, en la herramienta, la pantalla grande, la cortina
 *   del show y el celular de quien mira.
 * - Con la herramienta por momentos prendida (`momentos/bandera.ts`) y sin parámetro, va `tejido`.
 * - `?espera=no` la apaga, también con la herramienta por momentos.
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

/** Las tres versiones, en el orden en que se ofrecen. */
export const VERSIONES_DE_ESPERA = ["tejido", "llama", "senal"] as const;
export type VersionDeEspera = (typeof VERSIONES_DE_ESPERA)[number];

/** La que va con la herramienta por momentos cuando nadie pidió otra. */
export const ESPERA_DE_MOMENTOS: VersionDeEspera = "tejido";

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

/**
 * La versión que se ve, o `null` para la espera de siempre. Primero la dirección (y se recuerda, salvo en la demo o el
 * ensayo), después lo recordado en la pestaña, y al final la herramienta por momentos.
 */
export function esperaElegida(search: string = currentSearch(), momentos: () => boolean = () => fichaMomentosActiva(undefined, search)): VersionDeEspera | null {
  const pedida = esperaPedida(search);
  if (pedida !== null && !seEstaProbando(search)) recordar(pedida);
  const vale = pedida ?? esperaRecordada();
  if (vale === ESPERA_APAGADA) return null;
  if (vale !== null) return vale;
  return momentos() ? ESPERA_DE_MOMENTOS : null;
}
