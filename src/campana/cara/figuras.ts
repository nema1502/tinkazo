/**
 * Los lugares de la gente en las páginas de quien participa. El de la persona es de su muñeco, el mismo de los juegos, que baja aparte y con
 * la página quieta (`munecos.ts`): hasta que llega, en la campaña se ve el premio, y en la lista de los anotados, su silueta. Los que ya están no son nadie en particular: son los muñecos de muestra
 * del sitio, todos en una sola imagen.
 *
 * Lo que se cuelga es una imagen, así que nada de lo que venga en un nombre llega a la página.
 */
import { SOMBRA } from "../../personajes/sombra";

/** Lo que hace la persona: saluda, espera quieta o festeja. Festejando va en dorado, y es solo de quien ganó. */
export type Gesto = "saluda" | "quieto" | "gana";

function lugar(clase: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = `cara-p ${clase}`;
  return el;
}

/** El lugar de alguien, con su silueta. Es cuadrado desde el principio: nada se corre cuando llega su muñeco. */
export function silueta(clase: string): HTMLSpanElement {
  const el = lugar(clase);
  el.innerHTML = SOMBRA;
  return el;
}

/** Cuántos de los que ya están entran en la fila de atrás, y cuántos muñecos hay en la imagen (`GRUPO`, en `src/sitio/muestras.ts`). */
export const ATRAS = 4, EN_LA_IMAGEN = 10;
/** Uno de los que ya están. Cuál de la imagen es lo dice la hoja (`cara.css`). */
export function adorno(n: number): HTMLSpanElement {
  const el = lugar("cara-otra");
  el.style.setProperty("--k", String(n % EN_LA_IMAGEN));
  return el;
}

/** Lo que tarda en aparecer, en ms: lo mismo que en la hoja (`cara-aparece`). */
const APARECE_MS = 260;
/** El último dibujo que se pidió para cada lugar: si llega otro mientras uno se abre, vale el último. */
const va = new WeakMap<HTMLElement, string>();

/** Pone un dibujo ya hecho en su lugar, encima de lo que había, que se va cuando terminó de aparecer. `deUna`: ya se conocía y no se funde. */
export async function ponerDibujo(el: HTMLElement, dibujo: string, deUna = false): Promise<void> {
  if (va.get(el) === dibujo) return;
  va.set(el, dibujo);
  const antes = [...el.children], img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  if (deUna) img.decoding = "sync";
  img.src = dibujo;
  if (!deUna) {
    // Recién abierta se cuelga: si no, un instante no hay nadie. Una que no se abre deja lo que había.
    if (typeof img.decode === "function" && !(await img.decode().then(() => true, () => false))) return;
    if (va.get(el) !== dibujo) return;
    img.className = "cara-aparece";
  }
  el.append(img);
  if (deUna) for (const x of antes) x.remove();
  else window.setTimeout(() => antes.forEach((x) => x.remove()), APARECE_MS);
}
