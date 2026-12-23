import type { Clave } from "../../personajes/clave";
import { hola } from "./textos";
import { alguien, PERSONA_NUEVA, ponerMunecos } from "./dibujos";

/**
 * Tu personaje te saluda en grande con tu nombre apenas entrás, y salta a su lugar: la ventana que siguió, o el botón de la cuenta,
 * donde queda como tu foto. Dura menos de dos segundos y un toque o una tecla lo saltea. No frena nada: lo que sigue a entrar ya está
 * corriendo debajo. Nunca sale si la persona venía de tocar Sortear (docs/ux.md, principio 9), y eso lo mira quien lo llama.
 */

/** Cuánto se queda saludando, con la entrada incluida, y cuánto tarda en irse. */
export const SALUDA_MS = 1250;
export const SE_VA_MS = 460;

const quieto = (): boolean => (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) || document.documentElement.dataset.mov === "apagado";

/** A dónde salta: a la misma figura en la ventana que siguió, o al botón de la cuenta. */
function destino(): DOMRect | null {
  for (const q of [".cuenta-lista .vn-persona, .modal-back .vn-persona", "#wallet-box .vn-cara"]) {
    const r = document.querySelector(q)?.getBoundingClientRect();
    if (r && r.width > 0 && r.bottom > 0 && r.top < innerHeight) return r;
  }
  return null;
}

/** La tecla que saltea el saludo no aprieta el botón que quedó enfocado debajo: ni al bajar, ni si queda apretada, ni al soltarla. */
function frenarLaTecla(e: KeyboardEvent): void {
  const frenar = (x: Event): void => {
    x.preventDefault();
    x.stopImmediatePropagation();
  };
  frenar(e);
  const suelta = new AbortController(), op = { capture: true, signal: suelta.signal };
  addEventListener("keydown", (x) => (x.repeat && x.key === e.key ? frenar(x) : suelta.abort()), op);
  addEventListener("keyup", (x) => {
    suelta.abort();
    if (x.key === e.key) frenar(x);
  }, op);
}

/** El saludo que está a la vista. */
let terminarElDeAhora: (() => void) | null = null;

export function saludar(nombre: string, de: Clave | null): Promise<void> {
  terminarElDeAhora?.();
  const capa = document.createElement("div");
  capa.className = "vn-saludo";
  capa.setAttribute("aria-hidden", "true");
  capa.innerHTML = `<div class="vn-foco"></div>${alguien(de ?? PERSONA_NUEVA)}<p class="vn-hola"><span></span><b></b><strong></strong></p>`;
  const [primero = "", ...resto] = nombre.split(/\s+/);
  const poner = (q: string, texto: string): void => {
    const e = capa.querySelector(q);
    if (e) e.textContent = texto;
  };
  poner(".vn-hola span", hola());
  poner(".vn-hola b", primero);
  poner(".vn-hola strong", resto.join(" "));
  // Un nombre largo entra entero, y uno corto se ve enorme.
  capa.style.setProperty("--largo", String(Math.max(3, primero.length)));
  document.body.append(capa);
  ponerMunecos(capa, true);
  // La pantalla que sigue (preparar el aparato, el paso de la cuenta) deja inerte todo lo que no es suyo. El saludo la está tapando: si
  // quedara inerte, el toque que lo saltea caería en un botón que no se ve.
  const despierto = new MutationObserver(() => {
    if (capa.hasAttribute("inert")) capa.removeAttribute("inert");
  });
  despierto.observe(capa, { attributeFilter: ["inert"] });
  return new Promise((listo) => {
    let ido = false;
    const fuera = new AbortController();
    const sacar = (): void => {
      fuera.abort();
      despierto.disconnect();
      capa.remove();
      if (terminarElDeAhora === sacar) terminarElDeAhora = null;
      listo();
    };
    terminarElDeAhora = sacar;
    const irse = (): void => {
      if (ido) return;
      ido = true;
      const figura = capa.querySelector<HTMLElement>(".vn-persona"), a = destino();
      if (quieto() || !figura || typeof figura.animate !== "function") return sacar();
      capa.classList.add("vn-se-va");
      const o = figura.getBoundingClientRect();
      const hasta = a ? `translate(${a.left + a.width / 2 - o.left - o.width / 2}px, ${a.bottom - o.bottom}px) scale(${a.width / o.width})` : "translateY(30%) scale(.8)";
      figura.animate([{ transform: "none", opacity: 1 }, { transform: hasta, opacity: a ? 1 : 0 }], { duration: SE_VA_MS, easing: "cubic-bezier(.5, -.2, .3, 1)", fill: "forwards" });
      setTimeout(sacar, SE_VA_MS);
    };
    const reloj = setTimeout(irse, SALUDA_MS);
    // Un toque o una tecla lo saltean, y nada más: lo que hay debajo está tapado, y nadie aprieta lo que no ve. Cuando ya se está yendo
    // lo de abajo se ve, así que el toque y la tecla llegan a su lugar.
    const ya = (): void => {
      clearTimeout(reloj);
      sacar();
    };
    capa.addEventListener("click", ya, { signal: fuera.signal });
    addEventListener("keydown", (e) => {
      if (!ido && !e.ctrlKey && !e.metaKey && !e.altKey) frenarLaTecla(e);
      ya();
    }, { capture: true, signal: fuera.signal });
  });
}
