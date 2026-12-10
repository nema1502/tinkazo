import { t } from "../i18n";

/**
 * El paso «Dejá tu cuenta lista» no se pudo bajar (el wifi de un evento cortó justo esa descarga). Sin esto, en modo
 * Oficial el botón de sellar o de sortear quedaba callado: volvía a su texto y no pasaba nada. El navegador recuerda
 * una descarga fallida hasta recargar, así que tocar de nuevo no sirve: el aviso lo dice y ofrece volver a cargar.
 *
 * Vive aparte y sin otras dependencias que los textos: lo usan `cuenta-lista-flujo.ts`, `freeze.ts`, `draw.ts` y
 * `wallet-ui.ts`, también cuando lo que no bajó es el propio flujo.
 */
export const CLASE_NO_CARGO = "cl-no-cargo";
/** El aviso de tardanza lleva también la clase de no cargó, para que nada de la página lo tape, y esta para distinguirlo. */
export const CLASE_TARDA = "cl-tarda";
/** Lo que avisa el flujo del paso de la cuenta (tardanza, no cargó, ya cargó): un solo aviso suyo a la vez, y solo suyo. */
export const CLASE_CUENTA = "cl-cuenta";
export const CLASE_LISTO = "cl-listo";

/**
 * El ciclo del sello con la cuenta: cada toque en Sellar abre un intento, y cerrar sesión o cambiar de cuenta suelta el
 * ciclo. Lo que llega tarde de un intento viejo no avisa sobre una sesión que ya no existe ni sobre un toque más nuevo.
 */
let intentoActual = 0;
export const nuevoIntento = (): number => ++intentoActual;
export const esElIntento = (n: number): boolean => n === intentoActual;

/** Los avisos del flujo de la cuenta, los de los dos tipos. Los de otros módulos (campaña, cupo, sorteos) no se tocan. */
export function quitarAvisosDeLaCuenta(): void {
  if (typeof document === "undefined") return;
  for (const el of Array.from(document.querySelectorAll(`.${CLASE_CUENTA}`))) el.remove();
}

/** Cerrar sesión o cambiar de cuenta: el ciclo del sello se suelta y sus avisos se van. */
export function soltarElCicloDeLaCuenta(): void {
  intentoActual++;
  quitarAvisosDeLaCuenta();
}

function ponerAviso(el: HTMLElement): void {
  document.body.append(el);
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
 * si llega bien, `avisarQueListo`. Reemplaza a los avisos del flujo (nunca a los de otros módulos).
 */
export function avisarQueTarda(): void {
  if (typeof document === "undefined" || !document.body) return;
  quitarAvisosDeLaCuenta();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO} ${CLASE_CUENTA} ${CLASE_TARDA}`;
  el.setAttribute("role", "status");
  conCerrar(el, t("clTarda"));
  ponerAviso(el);
}

/** La descarga que tardaba llegó bien: el paso no se abre solo, y el aviso dice que ya se puede tocar Sellar. */
export function avisarQueListo(): void {
  if (typeof document === "undefined" || !document.body) return;
  quitarAvisosDeLaCuenta();
  const el = document.createElement("div");
  el.className = `wallet-notice ${CLASE_CUENTA} ${CLASE_LISTO}`;
  el.setAttribute("role", "status");
  conCerrar(el, t("clListo"));
  ponerAviso(el);
}

/**
 * El paso de la cuenta (o lo que necesita) no se pudo bajar. `de` dice quién avisa: el flujo de la cuenta reemplaza sus
 * propios avisos (el de tardanza y el de no cargó, así no se apilan dos que se contradicen) y nunca los de otros módulos,
 * que a su vez solo reemplazan a otro de no cargó de los suyos.
 */
export function avisarQueNoCargo(recargar: () => void = () => location.reload(), de: "cuenta" | "otro" = "otro"): void {
  if (typeof document === "undefined" || !document.body) return;
  if (de === "cuenta") quitarAvisosDeLaCuenta();
  else document.querySelector(`.${CLASE_NO_CARGO}:not(.${CLASE_CUENTA})`)?.remove();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO}${de === "cuenta" ? ` ${CLASE_CUENTA}` : ""}`;
  el.setAttribute("role", "alert");
  const otraVez = document.createElement("button");
  otraVez.type = "button";
  otraVez.className = "mini ghost";
  otraVez.dataset.accion = "recargar";
  otraVez.textContent = t("loginRecargar");
  otraVez.addEventListener("click", () => recargar());
  conCerrar(el, t("clNoCargo"), [otraVez]);
  ponerAviso(el);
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
  if (frenar) avisarQueNoCargo(undefined, "cuenta");
  return frenar;
}
