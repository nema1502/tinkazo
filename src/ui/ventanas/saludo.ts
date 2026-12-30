import { crearEscena, esDeNoche, sinMovimiento } from "../../ingreso/escena/escena";
import { tx } from "../../ingreso/escena/textos";
import type { Clave } from "../../personajes/clave";
import { beep, isMuted, note } from "../../sound";
import { PERSONA_NUEVA } from "./dibujos";

/**
 * El recibimiento (#854), en el mismo escenario de la ventana de entrar: se apaga la luz, cae tu personaje, entra tu nombre letra por letra
 * y la llama salta al lado. Después tu personaje salta a su lugar: la ventana que siguió, o el botón de la cuenta, donde queda como tu foto.
 * Dura menos de dos segundos y un toque o una tecla lo saltea. No frena nada: lo que sigue a entrar ya está corriendo debajo. Nunca sale si la
 * persona venía de tocar Sortear (docs/ux.md, principio 9), y eso lo mira quien lo llama. Baja aparte, al abrirse la ventana de entrar.
 */

/** Cuánto se queda saludando, con la entrada incluida, y cuánto tarda en irse. */
export const SALUDA_MS = 1250;
export const SE_VA_MS = 460;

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
  const quieto = sinMovimiento(), capa = document.createElement("div");
  capa.className = "ent-velo vn-saludo";
  capa.setAttribute("aria-hidden", "true");
  capa.dataset.tema = esDeNoche() ? "noche" : "dia";
  capa.toggleAttribute("data-quieto", quieto);
  capa.innerHTML = '<div class="ent-vt" data-paso="hola"><div class="ent-cielo"></div><p class="ent-hola"><span></span><b></b></p><div class="ent-apaga ent-ya"></div></div>';
  const escena = crearEscena();
  capa.querySelector(".ent-cielo")?.after(escena.e);
  // Solo el primero: enorme si es corto, y entero si es largo. Quien entra con su correo o su billetera puede no tener nombre.
  const primero = nombre.trim().split(/\s+/)[0] ?? "", grande = [...(primero ? primero + tx("fin") : tx("holaSola"))];
  const antes = capa.querySelector(".ent-hola span") as HTMLElement, letras = capa.querySelector(".ent-hola b") as HTMLElement;
  if (primero) antes.textContent = tx("hola");
  else antes.remove();
  letras.append(...grande.map((l, i) => {
    const x = document.createElement("i");
    x.textContent = x.dataset.l = l;
    x.style.setProperty("--i", String(i));
    return x;
  }));
  capa.style.setProperty("--largo", String(Math.max(4, grande.length)));
  document.body.append(capa);
  const quien = (de ?? PERSONA_NUEVA) as Clave;
  escena.poner({ de: quien, nombre: primero }, "festeja");
  escena.festejar();
  let otraNota: ReturnType<typeof setTimeout> | undefined;
  if (!isMuted()) {
    // Cae, y la llama salta: dos notas cortas, de la misma escala que lo demás.
    beep(note(0), 0.1, "triangle", 0.05);
    otraNota = setTimeout(() => capa.isConnected && beep(note(4), 0.16, "triangle", 0.05), 420);
  }
  // La pantalla que sigue (preparar el aparato, el paso de la cuenta) deja inerte todo lo que no es suyo. El saludo la está tapando: si
  // quedara inerte, el toque que lo saltea caería en un botón que no se ve.
  const despierto = new MutationObserver(() => {
    capa.removeAttribute("inert");
  });
  despierto.observe(capa, { attributeFilter: ["inert"] });
  return new Promise((listo) => {
    let ido = false;
    const fuera = new AbortController();
    const sacar = (): void => {
      clearTimeout(reloj);
      clearTimeout(otraNota);
      fuera.abort();
      despierto.disconnect();
      escena.soltar();
      capa.remove();
      if (terminarElDeAhora === sacar) terminarElDeAhora = null;
      listo();
    };
    terminarElDeAhora = sacar;
    const irse = (): void => {
      // Si algo lo sacó de la página antes de tiempo, no hay de dónde saltar.
      if (!capa.isConnected) return sacar();
      ido = true;
      const figura = capa.querySelector<HTMLElement>(".ent-tuyo"), a = destino();
      if (quieto || !figura || typeof figura.animate !== "function") return sacar();
      capa.classList.add("vn-se-va");
      const o = figura.getBoundingClientRect();
      const hasta = a ? `translate(${a.left + a.width / 2 - o.left - o.width / 2}px, ${a.bottom - o.bottom}px) scale(${a.width / o.width})` : "translateY(30%) scale(.8)";
      figura.animate([{ transform: "none", opacity: 1 }, { transform: hasta, opacity: a ? 1 : 0 }], { duration: SE_VA_MS, easing: "cubic-bezier(.5, -.2, .3, 1)", fill: "forwards" });
      reloj = setTimeout(sacar, SE_VA_MS);
    };
    let reloj = setTimeout(irse, SALUDA_MS);
    // Un toque o una tecla lo saltean, y nada más: lo que hay debajo está tapado, y nadie aprieta lo que no ve. Cuando ya se está yendo
    // lo de abajo se ve, así que el toque y la tecla llegan a su lugar.
    capa.addEventListener("click", sacar, { signal: fuera.signal });
    addEventListener("keydown", (e) => {
      if (!ido && !e.ctrlKey && !e.metaKey && !e.altKey) frenarLaTecla(e);
      sacar();
    }, { capture: true, signal: fuera.signal });
  });
}
