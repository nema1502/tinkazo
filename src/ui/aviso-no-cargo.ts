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

/**
 * El paso de la cuenta sigue bajando, lento pero sin fallar (el wifi de un evento). Recargar la página reiniciaría la
 * descarga en la misma red: el aviso no lo ofrece, dice que sigue cargando y que se toque de nuevo, y un toque nuevo
 * aprovecha la descarga que ya viene en camino. Si después la descarga falla de verdad, `avisarQueNoCargo` lo reemplaza.
 */
export function avisarQueTarda(): void {
  if (typeof document === "undefined" || !document.body) return;
  // Solo el propio: los avisos de no cargó de otros módulos (campaña, cupo, sorteos) no se tocan.
  document.querySelector(`.${CLASE_TARDA}`)?.remove();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO} ${CLASE_TARDA}`;
  el.setAttribute("role", "status");
  const frase = document.createElement("p");
  frase.textContent = t("clTarda");
  const acciones = document.createElement("div");
  acciones.className = "wallet-notice-acciones";
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "mini ghost";
  cerrar.textContent = t("loginClose");
  cerrar.addEventListener("click", () => el.remove());
  acciones.append(cerrar);
  el.append(frase, acciones);
  document.body.append(el);
}

/** Quita el aviso de tardanza: la persona volvió a tocar y el paso ya está en camino. */
export function quitarAvisoDeTardanza(): void {
  document.querySelector(`.${CLASE_TARDA}`)?.remove();
}

export function avisarQueNoCargo(recargar: () => void = () => location.reload()): void {
  if (typeof document === "undefined" || !document.body) return;
  // Reemplaza a otro de no cargó (el mismo aviso, no se apilan) o al de tardanza, que lleva esa clase y ya no es cierto.
  document.querySelector(`.${CLASE_TARDA}`)?.remove();
  document.querySelector(`.${CLASE_NO_CARGO}:not(.${CLASE_TARDA})`)?.remove();
  const el = document.createElement("div");
  el.className = `wallet-notice bad ${CLASE_NO_CARGO}`;
  el.setAttribute("role", "alert");
  const frase = document.createElement("p");
  frase.textContent = t("clNoCargo");
  const acciones = document.createElement("div");
  acciones.className = "wallet-notice-acciones";
  const otraVez = document.createElement("button");
  otraVez.type = "button";
  otraVez.className = "mini ghost";
  otraVez.dataset.accion = "recargar";
  otraVez.textContent = t("loginRecargar");
  otraVez.addEventListener("click", () => recargar());
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "mini ghost";
  cerrar.textContent = t("loginClose");
  cerrar.addEventListener("click", () => el.remove());
  acciones.append(otraVez, cerrar);
  el.append(frase, acciones);
  document.body.append(el);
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
