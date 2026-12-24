import { figuraSvg } from "../../personajes/svg";
import { ponerEntero } from "../mundo/retratos";
import { alArrancarOtroSorteo } from "./oir-el-arranque";
import type { Festeja } from "./datos";
import { CUADROS_DE_LA_TIRA, type Fabrica } from "./fabrica";
import { abrirEnElToque } from "./sonido-del-toque";
import { tv } from "./textos";

/**
 * La burbuja del video (#748): quien ganó, bailando en el borde de la pantalla mientras el video se arma por atrás. Se toca y se vuelve.
 * Cuando arranca otro sorteo el video se deja (`fabrica.ts`) y la burbuja se va: en el momento del sorteo no queda nada encima. Con el
 * video listo tampoco se queda para siempre: el video está guardado y se vuelve a pedir desde Compartir.
 *
 * Con la escena de quien ganó abierta va adentro de ella, porque de lo que está afuera de esa ventana un lector de pantalla no cuenta
 * nada ni deja llegar. Si la escena se cierra o cambia, la burbuja la sigue.
 */

/** Cuánto se queda la burbuja desde que el video está, con la página a la vista. */
const SE_QUEDA = 30_000;

let sacar: (() => void) | null = null;
export const sacarBurbuja = (): void => sacar?.();

const SVG = "http://www.w3.org/2000/svg";
/** Donde va: en la escena abierta o, sin ella, en la página. */
const casa = (): Element => document.querySelector('.sg[aria-modal="true"]') ?? document.body;
/** Un aro de ocho pedazos que se van prendiendo, uno por cada cuadro de la tira. */
function aro(clase: string): SVGCircleElement {
  const c = document.createElementNS(SVG, "circle");
  c.setAttribute("class", clase);
  for (const [k, v] of [["cx", "50"], ["cy", "50"], ["r", "46"], ["pathLength", String(CUADROS_DE_LA_TIRA)]] as const) c.setAttribute(k, v);
  return c;
}

export function ponerBurbuja(f: Fabrica, quien: Festeja | null, alVolver: () => void, seQueda = SE_QUEDA): void {
  sacarBurbuja();
  const b = document.createElement("button"), dibujo = document.createElementNS(SVG, "svg"), fondo = aro("vd-aro"), lleno = aro("vd-aro vd-aro-lleno"), cara = document.createElement("i"), dice = document.createElement("span"), marca = document.createElement("b"), aviso = document.createElement("div");
  b.type = "button";
  b.className = "vd-burbuja";
  dibujo.setAttribute("viewBox", "0 0 100 100");
  dibujo.setAttribute("aria-hidden", "true");
  dibujo.append(fondo, lleno);
  cara.setAttribute("aria-hidden", "true");
  cara.append(document.importNode(new DOMParser().parseFromString(figuraSvg(quien?.clave ?? null, "chico", "gana"), "image/svg+xml").documentElement, true));
  ponerEntero(cara, quien?.clave ?? null, { pose: "gana", lado: 56, oro: true, ya: true });
  dice.setAttribute("aria-hidden", "true");
  // En el celular el cartel taparía la escena: va solo esta marca, y las palabras quedan para el lector de pantalla.
  marca.className = "vd-marca";
  marca.setAttribute("aria-hidden", "true");
  b.append(dibujo, cara, dice, marca);
  // Lo que se anuncia va afuera del botón: lo de adentro de un botón el lector de pantalla no lo cuenta cuando cambia.
  aviso.className = "sr-only vd-aviso";
  aviso.setAttribute("role", "status");

  let reloj = 0;
  const irse = (): void => {
    // Con el dedo o el foco encima, o con la página en otra pestaña, espera otra vuelta.
    if (document.hidden || b.matches(":hover, :focus")) reloj = window.setTimeout(irse, seQueda);
    else sacarBurbuja();
  };

  const pintar = (): void => {
    const { como } = f.estado();
    if (como === "nada") return sacarBurbuja();
    const van = como === "armando" ? f.van() : CUADROS_DE_LA_TIRA, listo = como !== "armando";
    lleno.setAttribute("stroke-dasharray", `${"0.72 0.28 ".repeat(van)}0 ${CUADROS_DE_LA_TIRA}`);
    b.classList.toggle("vd-ya", listo);
    marca.dataset.ico = como === "fallo" ? "volver" : "listo";
    const texto = como === "listo" ? tv("listo") : como === "fallo" ? tv("fallo") : "";
    for (const el of [dice, aviso]) if (el.textContent !== texto) el.textContent = texto;
    if (listo) reloj ||= window.setTimeout(irse, seQueda);
    b.setAttribute("aria-label", tv(como === "listo" ? "burbujaLista" : como === "fallo" ? "fallo" : "burbuja"));
  };
  const dejarDeOir = f.oir(pintar);
  // Otro sorteo también la saca con el video listo.
  const dejarDeMirar = alArrancarOtroSorteo(sacarBurbuja);
  const mudarse = (): void => {
    const donde = casa();
    if (b.parentElement === donde && b.isConnected) return;
    const teniaFoco = document.activeElement === b;
    donde.append(b, aviso);
    if (teniaFoco) b.focus({ preventScroll: true });
  };
  const mira = new MutationObserver(mudarse);
  sacar = () => {
    sacar = null;
    dejarDeOir();
    dejarDeMirar();
    clearTimeout(reloj);
    mira.disconnect();
    aviso.remove();
    b.remove();
  };
  b.addEventListener("click", () => {
    abrirEnElToque();
    sacarBurbuja();
    alVolver();
  });
  mudarse();
  mira.observe(document.body, { childList: true });
  pintar();
}
