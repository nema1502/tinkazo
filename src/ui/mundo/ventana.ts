import { boton, decir, esperar, nodo, quieto } from "./piezas";

/**
 * Las ventanas del mundo (#773): una hoja que sube en el celular y un panel al costado en la compu. Es un `<dialog>` de verdad: el
 * foco queda adentro, Escape cierra, lo de atrás no se toca y, al cerrar, el foco vuelve a donde estaba. Mientras hay una abierta,
 * lo de atrás no se anima (`mundo.css`).
 */
export interface Ventana {
  caja: HTMLDialogElement;
  cuerpo: HTMLElement;
  cabecera: HTMLElement;
  numero: HTMLElement;
  /** `foco`: a dónde va al abrir. Sin decirlo, a la X, que no abre el teclado del celular. */
  abrir(foco?: HTMLElement | null): void;
  cerrar(): Promise<void>;
  abierta(): boolean;
}

const abiertas = new Set<HTMLDialogElement>();
export const hayVentana = (): boolean => abiertas.size > 0;
/** Qué hacer al abrirse o cerrarse una: el mundo se para o sigue. */
let alCambiar: () => void = () => undefined;
export function oirLasVentanas(f: () => void): void {
  alCambiar = f;
}
function marcar(): void {
  document.body.toggleAttribute("data-mundo-tapado", hayVentana());
  alCambiar();
}

export function crearVentana(id: string, titulo: string, o: { alAbrir?: () => void; alCerrar?: () => void; conListo?: boolean } = {}): Ventana {
  const caja = nodo("dialog", "mu-ventana");
  caja.id = id;
  const cabecera = nodo("div", "mu-v-cab"), h2 = decir(nodo("h2"), titulo), numero = nodo("span", "mu-num");
  h2.id = `${id}-t`;
  numero.hidden = true;
  caja.setAttribute("aria-labelledby", h2.id);
  const x = decir(boton("mu-cerrar", "cerrar"), "salaCerrar", "aria");
  cabecera.append(h2, numero, x);
  const cuerpo = nodo("div", "mu-v-cuerpo");
  caja.append(cabecera, cuerpo);
  let volverA: Element | null = null;
  const abierta = (): boolean => abiertas.has(caja);

  const cerrar = async (): Promise<void> => {
    if (!abierta() || caja.classList.contains("mu-se-va")) return;
    if (!quieto()) {
      caja.classList.add("mu-se-va");
      await esperar(150);
      caja.classList.remove("mu-se-va");
    }
    abiertas.delete(caja);
    if (typeof caja.close === "function") caja.close();
    else caja.removeAttribute("open");
    marcar();
    if (volverA instanceof HTMLElement && volverA.isConnected && volverA.closest("[hidden]") === null) volverA.focus({ preventScroll: true });
    o.alCerrar?.();
  };
  if (o.conListo) {
    const listo = decir(boton("mu-tecla"), "partListo");
    listo.addEventListener("click", () => void cerrar());
    caja.append(listo);
  }
  x.addEventListener("click", () => void cerrar());
  caja.addEventListener("cancel", (e) => {
    if (e.target !== caja) return;
    e.preventDefault();
    void cerrar();
  });
  // Un toque afuera cierra. El que empieza adentro y termina afuera (marcar un texto) no.
  let empezoAfuera = false;
  const afuera = (e: MouseEvent): boolean => {
    if (e.target !== caja) return false;
    const r = caja.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  caja.addEventListener("pointerdown", (e) => { empezoAfuera = afuera(e); });
  caja.addEventListener("click", (e) => { if (empezoAfuera && afuera(e)) void cerrar(); });

  return {
    caja, cuerpo, cabecera, numero, cerrar, abierta,
    abrir(foco) {
      if (abierta()) return;
      volverA = document.activeElement;
      abiertas.add(caja);
      marcar();
      o.alAbrir?.();
      if (typeof caja.showModal === "function") caja.showModal();
      else caja.setAttribute("open", "");
      (foco ?? x).focus({ preventScroll: true });
    },
  };
}
