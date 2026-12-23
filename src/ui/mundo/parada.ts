import "../espera-viva/micro/micro.css";
import { ALTO_MICRO, ANCHO_MICRO, bultoHtml, caja, chapaHtml, fondoHtml, letreroSvg, llamaHtml, ruedasHtml, siluetaSvg, stellarHtml, TECHO, VENTANILLA } from "../espera-viva/micro/bus";
import { pedirLosDe } from "../espera-viva/micro/imagenes";
import type { Persona } from "./lista";
import { azar, dibujar, esperar, nodo, quieto } from "./piezas";
import { ponerPersona } from "./retratos";

/**
 * La parada (#773): con la lista sellada, el micro del viaje espera al fondo de la escena y la gente está subiendo. Los primeros ya
 * están en las ventanillas y los demás hacen la fila adelante. Es el mismo micro de la espera (`../espera-viva/micro/`), quieto. Es
 * un dibujo: el lector no lo oye, y no sabe nada del resultado.
 */
export interface Parada {
  /** Cuántos ya están arriba: los demás van en la fila. */
  pintar(personas: readonly Persona[]): number;
  soltar(): void;
}

const ASIENTOS = 5;
/** Lo que asoma del techo, en unidades del micro. */
const CARGA = 7;

export function montarParada(lugar: HTMLElement, op: { seVe: () => boolean }): Parada {
  const micro = nodo("div", "mu-micro");
  micro.setAttribute("aria-hidden", "true");
  lugar.prepend(micro);
  let van: readonly Persona[] = [], pintados = "";

  /** El micro crece con el lugar que hay, de a pasos chicos para que no tiemble. */
  function medir(): void {
    const ancho = lugar.clientWidth, alto = innerHeight;
    if (ancho < 40) return;
    const cabe = Math.min((ancho * 0.94) / ANCHO_MICRO, (alto * (alto < 620 ? 0.2 : 0.26)) / (ALTO_MICRO + CARGA));
    const mide = Math.max(1, Math.floor(cabe * 4) / 4);
    micro.style.setProperty("--u", `${mide}px`);
    // La fila va adelante: la escena le deja el alto entero al micro.
    lugar.style.setProperty("--mu-micro-alto", `${Math.ceil(mide * (ALTO_MICRO + CARGA))}px`);
  }

  /** De a ratos alguien se asoma, como en el viaje. */
  async function asomar(): Promise<void> {
    if (!van.length || quieto() || !op.seVe()) return;
    const v = micro.querySelectorAll("[data-va]")[Math.floor(azar() * van.length)];
    v?.setAttribute("data-hola", "");
    await esperar(900);
    v?.removeAttribute("data-hola");
  }
  const reloj = window.setInterval(() => void asomar(), 2600);
  const tamano = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
  tamano?.observe(lugar);

  return {
    pintar(personas) {
      // Con pocas, la mitad ya subió. Con muchas, el micro va lleno.
      van = personas.slice(0, Math.min(ASIENTOS, Math.ceil(personas.length / 2)));
      const ahora = van.map((p) => `${p.nombre}|${p.clave}`).join("\n");
      if (ahora !== pintados || !micro.firstChild) {
        pintados = ahora;
        const asientos = van.map((_, i) => `<div class="mi-gente" data-va style="${caja({ ...VENTANILLA, x: VENTANILLA.x + i * VENTANILLA.paso })}"></div>`).join("");
        const carga = Array.from({ length: TECHO.cuantos }, (_, i) => `<div class="mi-carga" style="${caja({ x: TECHO.x + i * TECHO.paso, y: TECHO.y, ancho: TECHO.lado, alto: TECHO.lado })}">${bultoHtml(i)}</div>`).join("");
        dibujar(micro, `<div class="mi-micro" data-cerca><i class="mi-sombra"></i><div class="mi-brinco">${siluetaSvg(0)}${fondoHtml()}${asientos}${llamaHtml()}${carga}${chapaHtml(0)}${stellarHtml()}<div class="mi-destino">${letreroSvg("Vamos")}</div></div>${ruedasHtml()}</div>`);
        // La lista ya está cerrada: se sabe qué micros va a haber, y todavía no se tocó Sortear.
        pedirLosDe(personas.length);
        micro.querySelectorAll<HTMLElement>("[data-va]").forEach((v, i) => ponerPersona(v, van[i]?.clave ?? null, { lado: 64 }));
      }
      medir();
      return van.length;
    },
    soltar() {
      clearInterval(reloj);
      tamano?.disconnect();
      micro.remove();
    },
  };
}
