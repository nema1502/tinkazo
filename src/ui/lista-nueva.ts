import { canonicalList } from "../protocol/canonical";

/**
 * Pegar otra lista después de Cambiar lista (issue 624).
 *
 * Cambiar lista deja en el cuadro a quienes quedan (`newDraw`, draw.ts). Quien quería empezar con otra lista la pega o la
 * sube, y si eso se sumara al final sellaría una mezcla sin darse cuenta. Por eso, mientras el cuadro siga tal cual lo dejó
 * Cambiar lista (nadie escribió ni borró nada), una lista de dos nombres o más, pegada o subida, reemplaza a la de quienes
 * quedaban. Un solo nombre es sumar a alguien, y suma. Escribir a mano siempre edita normal.
 *
 * Al reemplazar, la nota de quiénes salieron y Devolver a la lista se apartan, y una línea junto al cuadro dice Se usó la
 * lista nueva con Recuperar la anterior, que con un toque vuelve a poner exactamente lo que había. Este módulo solo guarda lo
 * que dejó Cambiar lista y pinta esa línea: lo apartado lo guarda y lo devuelve draw.ts, y cuándo se pega lo sabe
 * participants.ts. Así ninguno de los dos importa al otro.
 */

/** Lo que dejó Cambiar lista: el cuadro como quedó, cómo apartar lo de Cambiar lista y cómo volver a ponerlo. */
interface Cambio {
  cuadro: string;
  /** Viene de Otro sorteo: lo que llega se suma a quienes quedan, y nunca los reemplaza. */
  suma?: boolean;
  /** Quedó puesto el premio de quien no estaba, para sortearlo de nuevo (#744): esa lista sí se está armando. */
  porSortear?: boolean;
  apartar: () => void;
  recuperar: () => void;
}

let cambio: Cambio | null = null;

/** La vuelta atrás de la última lista nueva, la que hace Recuperar la anterior. */
let alRecuperar: (() => void) | null = null;

/** Lo que suelta draw.ts cuando se suelta lo de Cambiar lista: la salida de Devolver a la lista y la de la lista anterior. */
let alSoltar: (() => void) | null = null;

/** Mientras es mayor que cero, quien pone la lista es Cambiar lista mismo y lo que guarda no se suelta. */
let sosteniendo = 0;

/** Lo registra draw.ts: qué soltar cuando el código pone otra lista. */
export function alSoltarElCambio(soltar: () => void): void {
  alSoltar = soltar;
}

/**
 * El código puso otra lista en el cuadro y la nota de Cambiar lista se escondió (`quitarAvisos`, participants.ts): lo que
 * guardaba para volver atrás se suelta también, para que lo que hay en memoria sea lo que se ve. No dentro de
 * `sinSoltarElCambio`.
 */
export function soltarElCambio(): void {
  if (sosteniendo) return;
  cambio = null;
  alRecuperar = null;
  alSoltar?.();
}

/** Pone la lista sin soltar lo de Cambiar lista: la pone Cambiar lista, o la lista nueva que se puede deshacer. */
export function sinSoltarElCambio(poner: () => void): void {
  sosteniendo++;
  try {
    poner();
  } finally {
    sosteniendo--;
  }
}

/** Lo registra draw.ts al terminar Cambiar lista, o lo suelta (null) cuando ya no hay lista que reemplazar. */
export function quedoDeCambiarLaLista(c: Cambio | null): void {
  cambio = c;
}

/**
 * Si lo que llega (pegado o subido) reemplaza la lista: el cuadro sigue como lo dejó Cambiar lista, con alguien en él, y lo
 * que llega trae dos nombres o más, contados como se sellan. Si ganaron todos, el cuadro quedó vacío y no hay nada que
 * reemplazar: pegar es solo pegar, y la nota con Devolver a la lista sigue.
 */
export function reemplazaLaLista(cuadroAhora: string, llega: string): boolean {
  return !!cambio && !cambio.suma && cuadroAhora === cambio.cuadro && canonicalList(cambio.cuadro).length > 0 && canonicalList(llega).length >= 2;
}

/** Si el cuadro sigue como lo dejó Cambiar lista: lo que llega con un solo nombre se suma al final. */
export const sigueComoLoDejoCambiar = (cuadroAhora: string): boolean => !!cambio && !cambio.suma && cuadroAhora === cambio.cuadro;

/** Lo escrito es la gente que dejó un sorteo, sin que nadie la toque: no es una lista que alguien estaba armando. */
export const esLoQueDejoUnSorteo = (cuadroAhora: string): boolean => !!cambio && !cambio.porSortear && cuadroAhora === cambio.cuadro;

/** Lo que quedó en el cuadro es de Otro sorteo: su nota dice cuántos quedan. */
export const quedoDeOtroSorteo = (): boolean => cambio?.suma === true;

/**
 * Si en el cuadro queda alguien de la lista que dejó Cambiar lista (issue 644): sin nadie (ganaron todos, o se borraron a
 * mano), lo pegado no se suma a quienes quedaban, porque no queda nadie.
 */
export function quedaAlguienDeCambiar(cuadroAhora: string): boolean {
  if (!cambio) return false;
  const ahora = new Set(canonicalList(cuadroAhora));
  return canonicalList(cambio.cuadro).some((n) => ahora.has(n));
}

/** Aparta lo de Cambiar lista (la nota, Devolver a la lista) para poner la lista nueva. Después va `mostrarListaNueva`. */
export function apartarLaDeCambiar(): void {
  const c = cambio;
  cambio = null;
  if (!c) return;
  alRecuperar = c.recuperar;
  c.apartar();
}

/**
 * La línea Se usó la lista nueva con Recuperar la anterior, junto al cuadro. La esconde también quien pone otra lista por
 * código (`quitarAvisos`, participants.ts). Recuperar la anterior hace la vuelta atrás de la última lista nueva.
 */
export function mostrarListaNueva(si: boolean): void {
  const linea = document.getElementById("lista-nueva");
  if (!linea) return;
  linea.style.display = si ? "" : "none";
  const boton = document.getElementById("btn-recuperar-anterior");
  if (!si || !(boton instanceof HTMLButtonElement)) return;
  boton.onclick = () => {
    const volver = alRecuperar;
    alRecuperar = null;
    linea.style.display = "none";
    volver?.();
  };
}

/** Si la línea de la lista nueva está a la vista. */
export function listaNuevaALaVista(): boolean {
  const linea = document.getElementById("lista-nueva");
  return !!linea && linea.style.display !== "none";
}
