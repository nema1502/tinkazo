import "../espera-viva/micro/micro.css";
import { copiaDelRetrato, pedirRetratos } from "../../personajes/retrato";
import { figuraSvg } from "../../personajes/svg";
import { ALTO_MICRO, ANCHO_MICRO, bultoSvg, chapaSvg, flecosSvg, letreroSvg, llamaSvg, LOGO_STELLAR, ruedasHtml, sombraSvg, TECHO, VENTANILLA, VOLANTE } from "../espera-viva/micro/bus";
import type { Persona } from "./lista";
import { azar, dibujar, esperar, nodo, quieto } from "./piezas";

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
/** Lo que asoma del techo, en cuadritos. */
const CARGA = 7;
const u = (n: number): string => `calc(var(--u)*${n})`;
const caja = (x: number, y: number, ancho: number, alto: number): string => `left:${u(x)};top:${u(y)};width:${u(ancho)};height:${u(alto)}`;

export function montarParada(lugar: HTMLElement, op: { seVe: () => boolean }): Parada {
  const micro = nodo("div", "mu-micro");
  micro.setAttribute("aria-hidden", "true");
  lugar.prepend(micro);
  let van: readonly Persona[] = [], pintados = "";

  /** El micro crece con el lugar que hay, en medios cuadritos para que quede nítido. */
  function medir(): void {
    const ancho = lugar.clientWidth, alto = innerHeight;
    if (ancho < 40) return;
    const cabe = Math.min((ancho * 0.94) / ANCHO_MICRO, (alto * (alto < 620 ? 0.2 : 0.26)) / (ALTO_MICRO + CARGA));
    const mide = Math.max(1, Math.floor(cabe * 4) / 4);
    micro.style.setProperty("--u", `${mide}px`);
    // La fila va adelante: la escena le deja el alto entero al micro.
    lugar.style.setProperty("--mu-micro-alto", `${Math.ceil(mide * (ALTO_MICRO + CARGA))}px`);
  }

  /** Quien ya tiene su retrato lo muestra. Los demás, su figura. */
  function ponerRetratos(): void {
    micro.querySelectorAll(".mi-gente").forEach((asiento, i) => {
      const r = copiaDelRetrato(van[i]?.clave ?? null);
      if (r) asiento.querySelector("svg.fig")?.replaceWith(r);
    });
  }

  /** De a ratos alguien se asoma, como en el viaje. */
  async function asomar(): Promise<void> {
    if (!van.length || quieto() || !op.seVe()) return;
    const v = micro.querySelectorAll(".mi-gente")[Math.floor(azar() * van.length)];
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
        const asientos = Array.from({ length: ASIENTOS }, (_, i) => {
          const p = van[i];
          return `<div class="mi-gente" style="${caja(VENTANILLA.x + i * VENTANILLA.paso, VENTANILLA.y, VENTANILLA.ancho, VENTANILLA.alto)}">${p ? figuraSvg(p.clave, "chico") : ""}</div>`;
        }).join("");
        const carga = Array.from({ length: TECHO.cuantos }, (_, i) => `<div class="mi-carga" style="${caja(TECHO.x + i * TECHO.paso, TECHO.y, TECHO.lado, TECHO.lado)}">${bultoSvg(i)}</div>`).join("");
        dibujar(micro, `<div class="mi-micro" data-cerca>${sombraSvg()}<div class="mi-brinco">${carga}${chapaSvg(0, null)}<img class="mi-stellar" src="/terceros/stellar/stellar-logo-blanco-511x128.webp" alt="" style="${caja(LOGO_STELLAR.x, LOGO_STELLAR.y, LOGO_STELLAR.ancho, LOGO_STELLAR.alto)}" /><div class="mi-destino">${letreroSvg("Vamos")}</div>${asientos}<div class="mi-gente" style="${caja(VOLANTE.x, VOLANTE.y, VOLANTE.ancho, VOLANTE.alto)}">${llamaSvg(0)}</div>${flecosSvg(0)}</div>${ruedasHtml()}</div>`);
        ponerRetratos();
        void pedirRetratos(van.map((p) => p.clave)).then(() => {
          if (ahora === pintados) ponerRetratos();
        });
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
