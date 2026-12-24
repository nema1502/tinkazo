import "./como-salen.css";
import { currentPace, segundosDelShow, type Game } from "../../state";
import { getLang } from "../../i18n";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { comoSalen, elegirComoSalen, type ComoSalen } from "../como-salen";
import { segundosDeAUno } from "../duracion";
import { enMinutos } from "../en-minutos";
import { fotoDelJuego } from "../show/carta-juego";
import { tc } from "./como-textos";
import { animar, anunciar, boton, dibujar, nodo, pum, REBOTE } from "./piezas";
import { yaSeToco } from "./ventana";

/**
 * Cómo salen los premios (#809), abajo de la ventana de los premios y siempre a la vista: dos tarjetas con su dibujo y lo que dura
 * cada una, y un renglón con lo que hace la elegida. Un toque elige. Las mismas dos van cortas en la pantalla, debajo de los premios
 * (#854): el dibujo y el título, sin abrir nada. Aparece con dos premios o más, y siempre viene una elegida (`../como-salen.ts`).
 *
 * El dibujo es lo que va a pasar: un juego con todos los premios adentro, o cada premio en su juego. El tiempo es el de los juegos
 * elegidos con esta gente y esta duración, el mismo que promete el selector.
 */
export interface LoQueSale {
  /** El premio de cada lugar, del primero al último. */
  readonly lugares: readonly string[];
  /** Los premios, escritos como se van a sellar. */
  readonly escrito: string;
  /** Cuánta gente hay, o `null` si todavía no hay con quién. */
  readonly personas: number | null;
  /** El juego de todos, y el de cada premio si va de a uno, con los que salieron antes que él. Los que se juegan de verdad. */
  readonly deTodos: Game;
  readonly juegoDe: (premio: string, antes: number) => Game;
}

/** Lo que dura cada forma, en segundos: los juegos y, de a uno, el festejo entre uno y otro. */
export function cuantoDuran(q: LoQueSale): Record<ComoSalen, number> {
  const p = currentPace();
  return {
    juntos: segundosDelShow(p, q.deTodos, q.personas, q.lugares.length),
    deAUno: segundosDeAUno(p, q.lugares.map(q.juegoDe), q.personas),
  };
}

const MODOS: readonly ComoSalen[] = ["juntos", "deAUno"];
const TITULO = { juntos: "todosJuntos", deAUno: "unoParaCada" } as const;
const DICE = { juntos: "todosJuntosDice", deAUno: "unoParaCadaDice" } as const;

/** Un juego con sus premios adelante: sus dos fotos, la de noche y la de día, como en la carta. */
function pantallita(g: Game, premios: readonly string[]): HTMLElement {
  const caja = nodo("span", "mu-pantallita");
  for (const deDia of [false, true]) {
    const img = nodo("img", deDia ? "cj-cla" : "cj-osc");
    img.alt = "";
    img.src = fotoDelJuego(g, deDia);
    caja.append(img);
  }
  const fila = nodo("span", "mu-pantallita-p");
  for (const p of premios) {
    const cosa = nodo("span", "mu-cosa");
    dibujar(cosa, premioSvg(p.trim() ? cualPremio(p, getLang()) : "sorpresa"));
    fila.append(cosa);
  }
  caja.append(fila);
  return caja;
}

export function crearComoSalen(alElegir: () => void, corta = false): { caja: HTMLElement; pintar: (q: LoQueSale | null) => void } {
  const caja = nodo("div", corta ? "mu-salen mu-cortas" : "mu-salen");
  caja.id = corta ? "mundo-salen" : "mundo-como-salen";
  caja.setAttribute("role", "group");
  caja.hidden = true;
  const botones = MODOS.map((modo) => {
    const b = boton("mu-sale");
    b.dataset.modo = modo;
    const dibujo = nodo("span", "mu-sale-dibujo"), dice = nodo("span", "mu-sale-dice"), dura = nodo("small");
    dibujo.setAttribute("aria-hidden", "true");
    dura.dataset.ico = "historial";
    dice.append(nodo("b"), dura);
    b.append(dibujo, dice);
    caja.append(b);
    return { modo, b, dibujo, dice, dura };
  });
  // Qué cambia con la elegida. El lector ya lo oye en el nombre de cada botón.
  const que = nodo("p", "mu-salen-que");
  que.setAttribute("aria-hidden", "true");
  caja.append(que);
  let q: LoQueSale | null = null, dibujado = "";
  const pintar = (nuevo: LoQueSale | null): void => {
    const estaba = !caja.hidden;
    q = nuevo;
    caja.hidden = q === null;
    if (!q) return;
    const { lugares } = q, elegida = comoSalen(q.escrito), dura = cuantoDuran(q), { juegoDe } = q;
    caja.setAttribute("aria-label", tc("comoSalen"));
    // Uno de cada premio, con el juego del lugar en que sale. Si son todos el mismo, los primeros.
    const distintos = lugares.map((p, i) => ({ p, juego: juegoDe(p, i) })).filter(({ p }, i) => lugares.indexOf(p) === i || new Set(lugares).size === 1);
    const muestra = distintos.slice(0, 3), dibujo = JSON.stringify([muestra, q.deTodos, getLang()]);
    for (const { modo, b, dibujo: donde, dice, dura: tiempo } of botones) {
      const cuanto = enMinutos(dura[modo]), loQueHace = tc(DICE[modo], { n: lugares.length });
      b.setAttribute("aria-pressed", String(modo === elegida));
      b.setAttribute("aria-label", `${tc(TITULO[modo])}. ${loQueHace}. ${cuanto}`);
      if (modo === elegida) que.textContent = loQueHace;
      if (dice.firstElementChild) dice.firstElementChild.textContent = tc(TITULO[modo]);
      tiempo.textContent = cuanto;
      if (dibujo !== dibujado) donde.replaceChildren(...(modo === "juntos" ? [pantallita(q.deTodos, muestra.map(({ p }) => p))] : muestra.map(({ p, juego }) => pantallita(juego, [p]))));
    }
    dibujado = dibujo;
    if (!estaba) void animar(caja, [{ transform: "translateY(40px)", opacity: 0 }, { transform: "none", opacity: 1 }], 320, { easing: REBOTE });
  };
  caja.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button"), modo = MODOS.find((m) => m === b?.dataset.modo);
    // Desde el toque de Sellar ya no cambia: con eso arrancan los celulares que miran.
    if (!b || !modo || !q || yaSeToco() || modo === comoSalen(q.escrito)) return;
    elegirComoSalen(modo);
    alElegir();
    pum(b.querySelector(".mu-sale-dibujo"));
    anunciar(b.getAttribute("aria-label") ?? "");
  });
  return { caja, pintar };
}

/** Las dos veces que se ve: entera en la ventana de los premios y corta en la pantalla. Devuelve cómo pintarlas juntas. */
export function montarComoSalen(enLaVentana: Element, enLaPantalla: Element, alElegir: () => void): (q: LoQueSale | null) => void {
  const dos = [enLaVentana, enLaPantalla].map((donde, i) => {
    const { caja, pintar } = crearComoSalen(() => alElegir(), i > 0);
    donde.after(caja);
    return pintar;
  });
  return (q) => dos.forEach((pintar) => pintar(q));
}
