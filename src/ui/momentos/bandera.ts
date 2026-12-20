/**
 * La bandera de la herramienta por momentos (#626): `VITE_FICHA_MOMENTOS`. **Apagada por defecto**: sin la variable y
 * sin el parámetro, la herramienta es la de siempre para todo el mundo.
 *
 * Se prende de dos maneras. Con `VITE_FICHA_MOMENTOS=1` al construir, para todo el sitio. O con `?ficha=momentos` en
 * la dirección, para mirarla sin cambiar lo que ven los demás: el parámetro se recuerda en la pestaña, igual que
 * `?modo=` (src/modos/bandera.ts), porque entrar con la cuenta es irse a otra dirección y volver sin él. Cualquier
 * otro valor de `?ficha=` (por ejemplo `?ficha=clasica`) la apaga y la olvida en esa pestaña, salvo que el sitio se
 * haya construido con la variable: ahí vale para todos.
 *
 * Prendida, la página lleva `body[data-ficha="momentos"]`, y de ahí cuelgan los estilos y el armado por momentos.
 *
 * No importa `state.ts` a propósito: ese módulo lee la dirección al cargar y esta bandera tiene que poder probarse sola.
 */

/** El valor de `?ficha=` que prende la herramienta por momentos. */
export const FICHA_MOMENTOS = "momentos";

/** Donde queda recordada en esta pestaña: vive en `sessionStorage`, como el modo y el borrador. */
const CLAVE_FICHA = "tinkazo.ficha";

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/** La bandera de construcción: apagada por defecto, solo `1` la prende. */
export function fichaMomentosEnElArmado(valor: unknown = import.meta.env.VITE_FICHA_MOMENTOS): boolean {
  return valor === "1" || valor === 1;
}

/**
 * Lo que pide la dirección: `true` con `?ficha=momentos`, `false` con otro valor de `?ficha=` y `null` si no trae
 * el parámetro.
 */
export function fichaPedida(search: string = currentSearch()): boolean | null {
  const valor = new URLSearchParams(search).get("ficha");
  if (valor === null) return null;
  return valor.trim().toLowerCase() === FICHA_MOMENTOS;
}

/** ¿Quedó prendida en esta pestaña con el parámetro? */
export function fichaRecordada(): boolean {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(CLAVE_FICHA) === FICHA_MOMENTOS;
  } catch {
    return false;
  }
}

/** Recuerda (o olvida) en esta pestaña lo que pidió la dirección. */
function recordarFicha(prendida: boolean): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (prendida) sessionStorage.setItem(CLAVE_FICHA, FICHA_MOMENTOS);
    else sessionStorage.removeItem(CLAVE_FICHA);
  } catch {
    /* sin almacenamiento, la bandera vale solo mientras la dirección la trae */
  }
}

/**
 * ¿La herramienta va por momentos? Con la bandera de construcción, con `?ficha=momentos` en la dirección o con el
 * parámetro ya visto en esta pestaña. Lo que pide la dirección se recuerda (o se olvida) al leerlo.
 */
export function fichaMomentosActiva(valor: unknown = import.meta.env.VITE_FICHA_MOMENTOS, search: string = currentSearch()): boolean {
  const pedida = fichaPedida(search);
  if (pedida !== null) recordarFicha(pedida);
  if (fichaMomentosEnElArmado(valor)) return true;
  return pedida ?? fichaRecordada();
}

/**
 * Al arrancar la página: con la bandera prendida marca el cuerpo con `data-ficha="momentos"`. Apagada no toca nada,
 * así la página queda exactamente como siempre. Devuelve si quedó prendida.
 */
export function aplicarFichaMomentos(
  body: { dataset: DOMStringMap } = document.body,
  valor: unknown = import.meta.env.VITE_FICHA_MOMENTOS,
  search: string = currentSearch(),
): boolean {
  if (!fichaMomentosActiva(valor, search)) return false;
  body.dataset.ficha = FICHA_MOMENTOS;
  return true;
}
