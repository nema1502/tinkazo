import type { Campana } from "../campana/modelo";
import { copiarTexto } from "./copiar-texto";

/**
 * Los botones del enlace de la inscripción: Copiar enlace y, en el celular que puede, Compartir. Van debajo del QR del
 * panel y, solo el de copiar, junto a Volver en Mostrar en grande. El enlace sale de quien los arma en el momento del toque:
 * es siempre el del QR de ahora, con su pase más nuevo. Nunca se muestra escrito. Son de las campañas de personas: el panel
 * de una campaña de cuentas se ve como siempre (`campana-cuenta-foto.test.ts`).
 */
export const conBotonesDelEnlace = (c: Pick<Campana, "identidad"> | null): boolean => c?.identidad === "persona";

export interface DepsDelEnlace {
  tx: (clave: string) => string;
  /** El enlace que lleva el QR ahora, o `null` si no hay un QR a la vista: sin enlace no hay botones. */
  enlace: () => string | null;
  /** Corre `f` dentro de `ms` y devuelve cómo cancelarlo. */
  esperar: (f: () => void, ms: number) => () => void;
}

/** Cuánto dice Copiado el botón antes de volver a su nombre. */
const DICE_COPIADO_MS = 2_000;

const icono = (trazos: string): string =>
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
  `${trazos}</svg>`;
const ICONO_COPIAR = icono('<rect x="9" y="9" width="11" height="11"/><path d="M5 15H4V4h11v1"/>');
const ICONO_COPIADO = icono('<path d="M5 12.5l4.5 4.5L19 7.5"/>');
const ICONO_COMPARTIR = icono('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>');

/** El menú de compartir del navegador, solo en un aparato que se usa con el dedo: en la computadora alcanza con copiar. */
const puedeCompartir = (): boolean =>
  typeof navigator.share === "function" && typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

function crearBoton(clase: string, dibujo: string): { boton: HTMLButtonElement; decir: (texto: string, dibujo: string) => void } {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = `ghost ${clase}`;
  boton.innerHTML = `<span class="cen-ico">${dibujo}</span><span class="cen-t" aria-live="polite"></span>`;
  const [ico, rotulo] = [...boton.children] as [HTMLElement, HTMLElement];
  let dibujado = dibujo;
  return {
    boton,
    // Solo se reescribe lo que cambió: el panel se repinta seguido y el lector de pantalla no lo tiene que repetir.
    decir: (texto, nuevo) => {
      if (rotulo.textContent !== texto) rotulo.textContent = texto;
      if (dibujado === nuevo) return;
      dibujado = nuevo;
      ico.innerHTML = nuevo;
    },
  };
}

export interface BotonDeCopiar {
  boton: HTMLButtonElement;
  copiar: () => Promise<void>;
  pintar: () => void;
}

/** El botón que copia el enlace del QR de ahora y lo dice un momento. Sin enlace, se esconde. */
export function crearCopiarEnlace(deps: DepsDelEnlace): BotonDeCopiar {
  const { boton, decir } = crearBoton("cen-copiar", ICONO_COPIAR);
  let dice: "copiado" | "fallo" | null = null;
  let parar: (() => void) | null = null;

  function pintar(): void {
    boton.hidden = deps.enlace() === null;
    if (dice === "copiado") decir(deps.tx("cpoEnlaceCopiado"), ICONO_COPIADO);
    else decir(deps.tx(dice === "fallo" ? "cpoEnlaceNoCopiado" : "cpoCopiarEnlace"), ICONO_COPIAR);
  }

  async function copiar(): Promise<void> {
    const enlace = deps.enlace();
    if (enlace === null) return pintar();
    dice = (await copiarTexto(enlace)) ? "copiado" : "fallo";
    parar?.();
    parar = deps.esperar(() => {
      parar = null;
      dice = null;
      pintar();
    }, DICE_COPIADO_MS);
    pintar();
  }

  boton.addEventListener("click", () => void copiar());
  pintar();
  return { boton, copiar, pintar };
}

/** Los botones de debajo del QR del panel: copiar y, en el celular que puede, compartir. */
export function crearBotonesDelEnlace(deps: DepsDelEnlace, raiz: HTMLElement): { pintar: () => void } {
  const copiar = crearCopiarEnlace(deps);
  const { boton, decir } = crearBoton("cen-compartir", ICONO_COMPARTIR);

  /** Con el menú cerrado sin elegir no pasa nada. Si el navegador no deja compartir, el enlace queda copiado. */
  async function compartir(): Promise<void> {
    const url = deps.enlace();
    if (url === null) return pintar();
    try {
      await navigator.share({ url });
    } catch (e) {
      if ((e as { name?: unknown } | null)?.name !== "AbortError") await copiar.copiar();
    }
  }

  /** Los botones entran a la página recién con un enlace que dar: en las demás pantallas del panel no existen. */
  function pintar(): void {
    const hay = deps.enlace() !== null;
    copiar.pintar();
    decir(deps.tx("cpoCompartirEnlace"), ICONO_COMPARTIR);
    raiz.hidden = !hay;
    const van = !hay ? [] : puedeCompartir() ? [copiar.boton, boton] : [copiar.boton];
    if (van.length !== raiz.childElementCount) raiz.replaceChildren(...van);
  }

  boton.addEventListener("click", () => void compartir());
  pintar();
  return { pintar };
}
