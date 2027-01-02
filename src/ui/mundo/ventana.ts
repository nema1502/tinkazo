import { cerrarAlTocarElFondo, fueraDelPanel } from "../fondo";
import { seTocoSellar } from "../logo-a-tiempo";
import { app } from "../../state";
import { listaBloqueada } from "../participants";
import { hayToqueQueEspera } from "../toque-que-espera";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { laSalaMira, vaAparte } from "../tapa-la-sala";
import { VA_A_VER } from "../ver-un-juego";
import { boton, decir, esperar, nodo, quieto } from "./piezas";

/**
 * Las ventanas del mundo (#773): una hoja que sube en el celular y un panel al costado en la compu. Es un `<dialog>` de verdad: el
 * foco queda adentro, Escape cierra, lo de atrás no se toca y, al cerrar, el foco vuelve a donde estaba. Mientras hay una abierta,
 * lo de atrás no se anima (`mundo.css`).
 *
 * Cerrada, su cuerpo queda con `hidden`: un aviso de siempre que vive adentro no cuenta como visto, y quien lo cuida antes del
 * sello (`../participants.ts`, `faltaDecirQuienesYaGanaron`) lo sabe. Desde el toque de Sellar no se abre ninguna, y con la
 * lista ya sellada, tampoco desde el toque de sortear ni mientras la sala mira la espera, el juego o a quien ganó.
 */
export interface Ventana {
  caja: HTMLDialogElement;
  cuerpo: HTMLElement;
  cabecera: HTMLElement;
  numero: HTMLElement;
  /** `foco`: a dónde va al abrir. Sin decirlo, a la X, que no abre el teclado del celular. Mientras se sella no abre. */
  abrir(foco?: HTMLElement | null): void;
  /** `ya`: sin esperar a que baje. */
  cerrar(ya?: boolean): Promise<void>;
  abierta(): boolean;
}

/** Se tocó Sellar (también mientras la tecla dice Revisando, antes de que la lista se cierre), o ya está sellada. */
export const yaSeToco = (): boolean => seTocoSellar() || hayToqueQueEspera() || listaBloqueada();

/**
 * Se está sellando, se tocó para sortear, o la sala mira la espera o el show: nada nuevo se abre. Si el número tarda, entre el
 * toque y el juego no hay nada que tape la página, y es el mismo momento. Con la lista ya sellada y la página a la vista, sí, y también
 * si la persona volvió a ella con Atrás: cuando el show vuelve, se cierran (`../lo-de-encima.ts`).
 */
const enElMomento = (): boolean => (app.frozen ? !vaAparte() && (laSalaMira() || sorteoEnMarcha()) : yaSeToco());

const abiertas = new Set<HTMLDialogElement>();
export const hayVentana = (): boolean => abiertas.size > 0;
/** Qué hacer al abrirse o cerrarse una: el mundo se para o sigue. */
let alCambiar: () => void = () => undefined;
export function oirLasVentanas(f: () => void): void {
  alCambiar = f;
}

/** Una ventana de la página que no es un `<dialog>` (elegir de una planilla, la lista en grande): la de acá la taparía y no dejaría tocarla. */
const deLaPagina = (): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>('.modal-back, .sala, [aria-modal="true"]')].find((e) => !e.closest("dialog, [hidden]")) ?? null;

/**
 * El menú Luma o archivo es un `<dialog>` que no es del mundo y en el celular vive adentro de Tu gente. Se cierra con su propio botón:
 * abierto taparía a la que llega, y escondido con Tu gente dejaría la página entera sin responder.
 */
export function cerrarLumaOArchivo(): boolean {
  if (!document.getElementById("momento-agregar-menu")?.hasAttribute("open")) return false;
  document.getElementById("momento-agregar-cerrar")?.click();
  return true;
}

/** Con otra adelante, la de la página no pudo tomar el foco al abrirse. Lo que todavía no se ve no lo puede tomar. */
function darleElFoco(suya: HTMLElement): void {
  if (!suya.contains(document.activeElement)) ([...suya.querySelectorAll<HTMLElement>("[role][tabindex]")].find((e) => !e.closest("[hidden]")) ?? suya.querySelector<HTMLElement>("button:enabled:not([hidden])"))?.focus();
}

/**
 * Cuando la página abre una de las suyas, la del mundo que esté abierta le deja el lugar en el acto, y vuelve al cerrarse esa.
 * `alVolver` recibe la que volvió y cuánta gente había. Si desde ahí se va a ver un juego (`VA_A_VER`), no vuelve. Devuelve cómo dejar de mirar.
 */
export function dejarPasar(ventanas: readonly Ventana[], cuantos: () => number, alVolver: (v: Ventana, habia: number) => void): () => void {
  let espera: { v: Ventana; foco: HTMLElement | null; habia: number } | null = null;
  const mo = new MutationObserver(() => {
    const suya = deLaPagina();
    if (!suya) {
      const e = espera;
      espera = null;
      e?.v.abrir(e.foco);
      if (e?.v.abierta()) alVolver(e.v, e.habia);
      return;
    }
    const tapaba = cerrarLumaOArchivo();
    const v = ventanas.find((x) => x.abierta());
    if (!v) {
      if (tapaba) darleElFoco(suya);
      return;
    }
    const foco = document.activeElement;
    espera = { v, foco: foco instanceof HTMLElement && v.cuerpo.contains(foco) ? foco : null, habia: cuantos() };
    void v.cerrar(true);
    darleElFoco(suya);
  });
  mo.observe(document.body, { childList: true });
  const noVuelve = (): void => void (espera = null);
  if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") document.addEventListener(VA_A_VER, noVuelve);
  return () => {
    mo.disconnect();
    if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") document.removeEventListener(VA_A_VER, noVuelve);
  };
}

/** `alSalir`: antes de que la persona la cierre (Listo, la X, Escape o un toque afuera). Con `false` queda abierta: hay algo que decirle. */
export function crearVentana(id: string, titulo: string, o: { alAbrir?: () => void; alCerrar?: () => void; conListo?: boolean; vuelve?: string; alSalir?: () => boolean } = {}): Ventana {
  const caja = nodo("dialog", "mu-ventana");
  caja.id = id;
  const cabecera = nodo("div", "mu-v-cab"), h2 = decir(nodo("h2"), titulo), numero = nodo("span", "mu-num");
  h2.id = `${id}-t`;
  numero.hidden = true;
  caja.setAttribute("aria-labelledby", h2.id);
  const x = decir(boton("mu-cerrar", "cerrar"), "salaCerrar", "aria");
  cabecera.append(h2, numero, x);
  const cuerpo = nodo("div", "mu-v-cuerpo");
  cuerpo.hidden = true;
  caja.append(cabecera, cuerpo);
  let volverA: Element | null = null;
  const abierta = (): boolean => abiertas.has(caja);

  const cerrar = async (ya = false): Promise<void> => {
    if (!abierta() || caja.classList.contains("mu-se-va")) return;
    if (!ya && !quieto()) {
      caja.classList.add("mu-se-va");
      await esperar(150);
      caja.classList.remove("mu-se-va");
    }
    abiertas.delete(caja);
    cuerpo.hidden = true;
    if (typeof caja.close === "function") caja.close();
    else caja.removeAttribute("open");
    alCambiar();
    o.alCerrar?.();
    // El botón que la abrió se pudo volver a dibujar: vuelve al que está en su lugar.
    const destino = volverA?.isConnected ? volverA : document.getElementById(volverA?.id || (o.vuelve ?? ""));
    if (destino instanceof HTMLElement && destino !== document.body && destino.closest("[hidden]") === null) destino.focus({ preventScroll: true });
  };
  const salir = (): void => {
    if (!abierta() || caja.classList.contains("mu-se-va") || o.alSalir?.() === false) return;
    void cerrar();
  };
  if (o.conListo) {
    const listo = decir(boton("mu-tecla"), "partListo");
    listo.addEventListener("click", salir);
    caja.append(listo);
  }
  x.addEventListener("click", salir);
  caja.addEventListener("cancel", (e) => {
    if (e.target !== caja) return;
    e.preventDefault();
    salir();
  });
  // Un toque afuera cierra. El segundo clic de quien hace doble clic para abrirla, no.
  const recienAbierta = cerrarAlTocarElFondo(caja, salir, { esFondo: fueraDelPanel(caja), soloConToque: true });

  return {
    caja, cuerpo, cabecera, numero, cerrar, abierta,
    abrir(foco) {
      if (abierta() || enElMomento()) return;
      cuerpo.hidden = false;
      recienAbierta();
      volverA = document.activeElement;
      abiertas.add(caja);
      alCambiar();
      o.alAbrir?.();
      if (typeof caja.showModal === "function") caja.showModal();
      else caja.setAttribute("open", "");
      (foco ?? x).focus({ preventScroll: true });
    },
  };
}
