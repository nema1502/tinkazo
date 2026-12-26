import { t } from "../i18n";
import { ponerHtml } from "../textos-html";

/**
 * Lo que acompaña a Mandar a Tinkazo cuando el correo del aparato no alcanza (#717): el botón que manda el mismo mensaje desde el
 * navegador, para la compu que no tiene programa de correo, y el aviso de que en el correo entra solo una parte del detalle.
 */

/** El mismo mensaje de un enlace de correo, ya escrito, en el correo de Google adentro del navegador. */
export function enElNavegador(correo: string): string {
  const m = new URL(correo);
  const u = new URL("https://mail.google.com/mail/?view=cm&fs=1");
  u.searchParams.set("to", m.pathname);
  u.searchParams.set("su", m.searchParams.get("subject") ?? "");
  u.searchParams.set("body", m.searchParams.get("body") ?? "");
  return u.href;
}

/** El botón, en otra pestaña: lo que se estaba haciendo queda como estaba. */
function filaDelNavegador(correo: () => string): HTMLElement {
  const enlace = document.createElement("a");
  enlace.className = "ghost mini";
  enlace.target = "_blank";
  enlace.rel = "noopener noreferrer";
  enlace.dataset.ico = "correo";
  enlace.dataset.iHtml = "errMandarNavegador";
  // El mensaje y el nombre dependen del idioma: se ponen al mostrarlo, y el mensaje otra vez al enfocar o tocar.
  const alDia = (): void => enlace.setAttribute("href", enElNavegador(correo()));
  alDia();
  enlace.addEventListener("focus", alDia);
  enlace.addEventListener("click", alDia);
  ponerHtml(enlace, t("errMandarNavegador"));
  const fila = document.createElement("div");
  fila.className = "txdetalle-acciones";
  fila.append(enlace);
  return fila;
}

/**
 * Suma las dos cosas alrededor de la línea de ayuda. El botón está a la vista solo mientras la ayuda dice algo: cuándo sale la
 * ayuda lo decide quien la escribe. `correo` da el enlace de Mandar a Tinkazo, en el idioma del momento.
 */
export function sumarElNavegador(ayuda: HTMLElement, linea: string, correo: () => string): void {
  if (new URL(correo()).searchParams.get("body") !== linea) {
    const corta = document.createElement("p");
    corta.className = "note";
    corta.dataset.i = "errMandarCorta";
    corta.textContent = t("errMandarCorta");
    ayuda.before(corta);
  }
  let fila: HTMLElement | null = null;
  new MutationObserver(() => {
    if (!ayuda.textContent) {
      fila?.remove();
      fila = null;
    } else if (!fila) {
      fila = filaDelNavegador(correo);
      ayuda.after(fila);
    }
  }).observe(ayuda, { childList: true });
}
