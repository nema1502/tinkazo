/** Cuándo bajan la gente y los premios de las páginas de quien participa: después de que la persona ya puede tocar, nunca antes. */
import { texto } from "../../idioma";
import { siguioGanando } from "./estado";

/** Con el botón de Google del sitio, su guion va primero: es lo que la persona está esperando. */
const DESPUES_DE_GOOGLE_MS = 1_500;

/** Corre `f` con la pantalla ya pintada y el navegador libre. */
export const enCalma = (f: () => void): void => {
  if (window.requestIdleCallback) window.requestIdleCallback(f, { timeout: 2_000 });
  else window.setTimeout(f, 300);
};

/** Llama a `traer` una vez, cuando `raiz` ya muestra algo más que la espera de la carga. */
export function cuandoSePuedaTocar(raiz: HTMLElement, traer: () => void): void {
  const mirar = (): boolean => {
    // La espera de la carga queda escrita en su parte cuando se esconde: se mira solo lo que está a la vista.
    const bloque = raiz.querySelector("section:not([hidden]) .cmp-hero");
    if (!bloque || bloque.textContent === texto("cpCargando")) return false;
    ojo.disconnect();
    window.setTimeout(() => enCalma(traer), raiz.querySelector(".cmp-google") ? DESPUES_DE_GOOGLE_MS : 0);
    return true;
  };
  const ojo = new MutationObserver(mirar);
  if (!mirar()) ojo.observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
}

/**
 * Quien ganó y vuelve cuando la campaña ya terminó ve su cartel amarillo y en su lugar desde que se pinta, sin esperar a que baje
 * el dibujo. El aviso del navegador llega antes de que la pantalla se vea, así que nada cambia a la vista.
 */
export function marcarAQuienGano(seccion: HTMLElement): void {
  const mirar = (): void => void seccion.classList.toggle("cmp-ganada", siguioGanando(seccion));
  mirar();
  new MutationObserver(mirar).observe(seccion, { childList: true });
}

/** Con la pestaña escondida nada se mueve: la hoja (`base.css`) frena todo mientras dure, y al volver sigue donde estaba. */
export function frenarConLaPestanaEscondida(): void {
  const mirar = (): void => void document.documentElement.toggleAttribute("data-quieta", document.hidden);
  mirar();
  document.addEventListener("visibilitychange", mirar);
}
