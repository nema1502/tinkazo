import { t } from "../i18n";
import { avisarError } from "../errores/aviso";
import { colgarElAviso } from "./donde-avisar";
import { recargarPagina } from "../se-va";

/**
 * El paso «Dejá tu cuenta lista» no se pudo bajar (el wifi de un evento cortó justo esa descarga). Sin esto, en modo
 * Oficial el botón de sellar o de sortear quedaba callado: volvía a su texto y no pasaba nada. El navegador recuerda
 * una descarga fallida hasta recargar, así que tocar de nuevo no sirve: el aviso lo dice y ofrece volver a cargar.
 *
 * Vive aparte y sin otras dependencias que los textos y dónde se cuelga: lo usan `cuenta-lista-flujo.ts`, `freeze.ts`, `draw.ts` y
 * `wallet-ui.ts`, también cuando lo que no bajó es el propio flujo.
 */
export const CLASE_NO_CARGO = "cl-no-cargo";
/** El aviso de tardanza lleva también la clase de no cargó, para que nada de la página lo tape, y esta para distinguirlo. */
export const CLASE_TARDA = "cl-tarda";
/** Los avisos que solo existen con `VITE_CUENTA_AL_SORTEO` (sigue cargando, ya cargó): solo se quitan entre sí. */
export const CLASE_CUENTA = "cl-cuenta";
export const CLASE_LISTO = "cl-listo";
/** El de algo que no frena el sorteo (la lista que se pegó, la ayuda): se va al sellar, y no queda encima de la espera. */
export const CLASE_APARTE = "cl-aparte";
export const quitarLoQueNoFrena = (): void => document.querySelectorAll(`.${CLASE_APARTE}`).forEach((el) => el.remove());

/**
 * El ciclo del sello con la cuenta: cada toque en Sellar abre un intento, y cerrar sesión o cambiar de cuenta suelta el
 * ciclo. Lo que llega tarde de un intento viejo no avisa sobre una sesión que ya no existe ni sobre un toque más nuevo.
 */
let intentoActual = 0;
export const nuevoIntento = (): number => ++intentoActual;
export const esElIntento = (n: number): boolean => n === intentoActual;

/** Los avisos de tardanza y de listo. Nunca toca los de no cargó de otros módulos (campaña, cupo, sorteos). */
export function quitarAvisosDeLaCuenta(): void {
  if (typeof document === "undefined") return;
  for (const el of Array.from(document.querySelectorAll(`.${CLASE_CUENTA}`))) el.remove();
}

/** Cerrar sesión o cambiar de cuenta: el ciclo del sello se suelta y sus avisos se van. */
export function soltarElCicloDeLaCuenta(): void {
  intentoActual++;
  quitarAvisosDeLaCuenta();
}

/** El aviso de tardanza de ese intento sigue a la vista: nadie lo pisó ni la persona lo cerró. */
export function tardaSigueA(intento: number): boolean {
  return typeof document !== "undefined" && document.querySelector(`.${CLASE_TARDA}[data-intento="${intento}"]`) !== null;
}

function conCerrar(el: HTMLElement, frase: string, extra: HTMLElement[] = []): void {
  const p = document.createElement("p");
  p.textContent = frase;
  const acciones = document.createElement("div");
  acciones.className = "wallet-notice-acciones";
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "mini ghost";
  cerrar.textContent = t("loginClose");
  cerrar.addEventListener("click", () => el.remove());
  acciones.append(...extra, cerrar);
  el.append(p, acciones);
}

/**
 * El paso de la cuenta sigue bajando, lento pero sin fallar (el wifi de un evento). Recargar la página reiniciaría la
 * descarga en la misma red: el aviso no lo ofrece, dice que sigue cargando y que se toque de nuevo, y un toque nuevo
 * aprovecha la descarga que ya viene en camino. Si después la descarga falla de verdad, `avisarQueNoCargo` lo reemplaza;
 * si llega bien, `avisarQueListo`. Solo reemplaza a los de su familia (tardanza y listo), nunca a uno de no cargó.
 */
export function avisarQueTarda(intento = 0): void {
  if (typeof document === "undefined" || !document.body) return;
  quitarAvisosDeLaCuenta();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO} ${CLASE_CUENTA} ${CLASE_TARDA}`;
  el.dataset.intento = String(intento);
  el.setAttribute("role", "status");
  conCerrar(el, t("clTarda"));
  colgarElAviso(el);
}

/** La descarga que tardaba llegó bien: el paso no se abre solo, y el aviso dice que ya se puede tocar Sellar. */
export function avisarQueListo(): void {
  if (typeof document === "undefined" || !document.body) return;
  quitarAvisosDeLaCuenta();
  const el = document.createElement("div");
  el.className = `wallet-notice ${CLASE_CUENTA} ${CLASE_LISTO}`;
  el.setAttribute("role", "status");
  conCerrar(el, t("clListo"));
  colgarElAviso(el);
}

function volverACargar(recargar: () => void = recargarPagina): HTMLButtonElement {
  const otraVez = document.createElement("button");
  otraVez.type = "button";
  otraVez.className = "mini ghost";
  otraVez.dataset.accion = "recargar";
  otraVez.textContent = t("loginRecargar");
  otraVez.addEventListener("click", () => recargar());
  return otraVez;
}

/**
 * Una parte que no frena nada no bajó (`mundo/volver-a-cargar.ts`): lo dice sin interrumpir a quien está armando su lista. Si ya hay un
 * aviso de no cargó, que ofrece lo mismo y es de algo que sí frena, queda ese y devuelve `null`. El de algo que no frena le deja el lugar.
 */
export function avisarQueFaltaUnaParte(dice: string, recargar?: () => void): HTMLElement | null {
  if (document.querySelector(`.${CLASE_NO_CARGO}:not(.${CLASE_APARTE})`)) return null;
  quitarLoQueNoFrena();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO}`;
  el.setAttribute("role", "status");
  conCerrar(el, dice, [volverACargar(recargar)]);
  colgarElAviso(el);
  return el;
}

/**
 * El paso de la cuenta (o lo que necesita) no se pudo bajar. Como siempre, reemplaza a cualquier otro aviso de no cargó
 * (de la campaña, el cupo, los sorteos o el paso: nunca hay dos iguales), y además a los de tardanza y de listo, que ya
 * no dicen nada cierto. `dice`: lo que no bajó no es de la cuenta (la lista que se pegó, la ayuda), y se dice qué fue: no frena nada,
 * así que solo reemplaza a otro igual, y el que sí frena sigue debajo.
 */
export function avisarQueNoCargo(recargar?: () => void, dice?: string): void {
  if (typeof document === "undefined" || !document.body) return;
  for (const el of Array.from(document.querySelectorAll(dice ? `.${CLASE_APARTE}` : `.${CLASE_NO_CARGO}, .${CLASE_LISTO}`))) el.remove();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO}${dice ? ` ${CLASE_APARTE}` : ""}`;
  el.setAttribute("role", "alert");
  conCerrar(el, dice ?? t("clNoCargo"), [volverACargar(recargar)]);
  colgarElAviso(el);
  if (!dice) avisarError("clNoCargo", "cuenta", undefined, el.querySelector("p") ?? el);
}

/**
 * El flujo del paso no bajó: ¿hace falta frenar? Solo con una cuenta de Google o de correo (la que se activa y se
 * protege). Con billetera propia (Freighter) el paso nunca aplica y se sigue como siempre. Si ni eso se puede saber, se
 * frena con el aviso: en Oficial no se graba a ciegas.
 */
export async function frenarSinElPaso(): Promise<boolean> {
  let frenar = true;
  try {
    const { activeWallet } = await import("../stellar/wallet-lite");
    const w = activeWallet() as { submitsItself?: unknown } | null;
    frenar = !!w && w.submitsItself === true;
  } catch {
    frenar = true;
  }
  if (frenar) avisarQueNoCargo();
  return frenar;
}
