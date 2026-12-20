/**
 * La bandera de la vitrina de juegos (#626). **Apagada por defecto**: sin el parámetro, la ficha muestra la imagen fija de
 * siempre.
 *
 * Se prende con `?vitrina=1` en la dirección y queda recordada en la pestaña, igual que la herramienta por momentos
 * (`../momentos/bandera.ts`): entrar con la cuenta es irse a otra dirección y volver sin el parámetro. Cualquier otro valor
 * (por ejemplo `?vitrina=no`) la apaga y la olvida en esa pestaña.
 *
 * No importa `state.ts` a propósito: ese módulo lee la dirección al cargar y esta bandera tiene que poder probarse sola.
 */

/** Donde queda recordada en esta pestaña. */
const CLAVE_VITRINA = "tinkazo.vitrina";

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/** Lo que pide la dirección: `true` con `?vitrina=1`, `false` con otro valor y `null` si no trae el parámetro. */
export function vitrinaPedida(search: string = currentSearch()): boolean | null {
  const valor = new URLSearchParams(search).get("vitrina");
  if (valor === null) return null;
  return valor.trim() === "1";
}

/** ¿Quedó prendida en esta pestaña? */
function vitrinaRecordada(): boolean {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(CLAVE_VITRINA) === "1";
  } catch {
    return false;
  }
}

/** Recuerda (o olvida) en esta pestaña lo que pidió la dirección. */
function recordarVitrina(prendida: boolean): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (prendida) sessionStorage.setItem(CLAVE_VITRINA, "1");
    else sessionStorage.removeItem(CLAVE_VITRINA);
  } catch {
    /* sin almacenamiento, la bandera vale solo mientras la dirección la trae */
  }
}

/** ¿La ficha muestra la vitrina? Con `?vitrina=1` o con el parámetro ya visto en esta pestaña. */
export function vitrinaActiva(search: string = currentSearch()): boolean {
  const pedida = vitrinaPedida(search);
  if (pedida !== null) recordarVitrina(pedida);
  return pedida ?? vitrinaRecordada();
}
