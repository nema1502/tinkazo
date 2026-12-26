import { t } from "../../i18n";
import { boton, nodo } from "../mundo/piezas";
import { CAMBIO_QUIEN_NO_ESTA, diceElDeTodos, diceElToque, lineaDeLoQueFalta, loDe, marcarQuienNoEsta, noEsta, sePuedeMarcar } from "../quien-no-esta";
import type { ResultadoParaVer } from "./enganche";
import { ponerNoEsta } from "./no-esta-en-la-tabla";
import { ponerQuienFalta } from "./quien-falta";

/**
 * No está con varios premios (#744), en la escena de quien ganó y con todos juntos. Es una marca: un toque la pone y otro la saca, y no
 * frena lo que sigue. Queda dicho al lado de su nombre, con la línea de qué premio se sortea de nuevo. Quién falta lo sabe
 * `../quien-no-esta.ts`. La acción principal es siempre la de la página (`showAgain`, `../draw.ts`): el premio que sigue o, con todos
 * mostrados, sortear de nuevo lo que falta.
 */

/** Lo que usa de la escena. */
interface EscenaQueSeMide {
  readonly raiz: HTMLElement;
  medir: () => void;
  readonly soltar: Array<() => void>;
}

function vestirMarca(caja: HTMLElement): void {
  const k = Number(caja.dataset.k), b = caja.querySelector("button"), dice = diceElToque(k);
  if (!b) return;
  if (b.textContent !== dice) b.textContent = dice;
  b.dataset.ico = noEsta(k) ? "volver" : "persona";
  caja.hidden = !sePuedeMarcar(k);
}

/** El toque de quien ganó el lugar `k`. */
export function marcaDe(k: number): HTMLElement {
  const caja = nodo("div", "ausente sg-ausente sg-marca"), b = boton("ausente-btn");
  caja.dataset.k = String(k);
  // De quién es, para el lector: su nombre está en la página, como el del botón de siempre.
  b.setAttribute("aria-describedby", `wn-${k}`);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    marcarQuienNoEsta(k);
  });
  caja.append(b);
  vestirMarca(caja);
  return caja;
}

/** El No está de este resultado: la marca o, con un solo premio, el que pregunta (`botonDe`), que con una sola persona ya está puesto. Un orden de turnos no lo lleva. */
export function ponerLosNoEsta(c: EscenaQueSeMide, abajo: HTMLElement, r: ResultadoParaVer, botonDe: (k: number, alConfirmar: (k: number) => void, alCancelar: () => void) => HTMLElement): void {
  const { noEsta } = r, { classList } = c.raiz;
  if (!noEsta || classList.contains("sg-de-turnos")) return;
  if (r.seMarca) ponerLasMarcas(c, abajo, r.recien);
  else if (classList.contains("sg-todos")) ponerQuienFalta(c.raiz, abajo, (k, alCancelar) => botonDe(k, noEsta, alCancelar));
}

/** Pone el toque de cada quien y la línea que lo dice, y los sigue mientras la escena está abierta. `recien`: a quién se ve, si es una sola persona. */
function ponerLasMarcas(c: EscenaQueSeMide, abajo: HTMLElement, recien: number): void {
  const { raiz } = c, unaSola = raiz.classList.contains("sg-gano"), linea = nodo("p", "sg-falta-dice");
  linea.setAttribute("role", "status");
  if (unaSola) {
    const caja = marcaDe(recien), mas = abajo.querySelector("#mas-resultado");
    if (mas) mas.before(caja);
    else abajo.append(caja);
    raiz.append(linea);
  } else {
    ponerNoEsta(raiz.querySelector(".sg-tabla"), (k) => (k < 0 ? null : marcaDe(k)));
    ponerQuienFalta(raiz, abajo);
    abajo.prepend(linea);
  }
  const vestir = (): void => {
    for (const caja of raiz.querySelectorAll<HTMLElement>(".sg-marca")) vestirMarca(caja);
    const abre = raiz.querySelector("#sg-falta-abre"), sitio = abre?.parentElement;
    if (abre && sitio) {
      const hay = !!raiz.querySelector(".sg-ausente:not([hidden])");
      if (abre.textContent !== diceElDeTodos()) abre.textContent = diceElDeTodos();
      // Con todos los premios ya pagados no queda a quién marcar: el botón abriría una lista vacía. Sin su clase, los demás usan su lugar.
      sitio.hidden = !hay;
      sitio.classList.toggle("sg-falta", hay);
    }
    for (const li of raiz.querySelectorAll<HTMLElement>(".sg-tabla > li")) {
      const falta = noEsta(Number(li.dataset.k)), tiene = li.querySelector(".sg-falto");
      if (!falta) tiene?.remove();
      else if (!tiene) (li.querySelector(".sg-premio") ?? li.querySelector(".pantalla-nombre"))?.after(nodo("em", "sg-falto", t("ausenteBtnCorto")));
    }
    const dice = unaSola ? loDe(recien) : lineaDeLoQueFalta();
    if (linea.textContent !== dice) linea.textContent = dice;
  };
  const alCambiar = (): void => {
    vestir();
    c.medir();
  };
  document.addEventListener(CAMBIO_QUIEN_NO_ESTA, alCambiar);
  c.soltar.push(() => document.removeEventListener(CAMBIO_QUIEN_NO_ESTA, alCambiar));
  vestir();
}
