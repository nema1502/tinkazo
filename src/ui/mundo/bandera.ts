/**
 * La bandera de la pantalla del mundo (#773): `VITE_MUNDO`. **Apagada por defecto**: sin la variable y sin el parámetro, la
 * herramienta es la de siempre y no baja nada de esta carpeta, salvo estas líneas.
 *
 * Se prende como las otras de la herramienta: `VITE_MUNDO=1` al construir, para todo el sitio, o `?mundo=1` en la dirección, que
 * se recuerda en la pestaña porque entrar con la cuenta es irse y volver sin él. Cualquier otro valor de `?mundo=` la apaga y la
 * olvida en esa pestaña, salvo que el sitio se haya construido con la variable.
 *
 * El mundo se arma encima de la mesa por momentos (`../momentos/momentos.ts`): prenderlo la prende también. La página lleva
 * `body[data-mundo="1"]`, y mientras baja lo que falta la herramienta no se ve a medio vestir: la cabecera y la cuenta sí. Si tarda
 * se ve la mesa, y a quien ya empezó con ella no se le cambia la página en la mano.
 */

const CLAVE = "tinkazo.mundo";

/** Lo más que la herramienta queda sin verse esperando el mundo. Después se ve la mesa, que hace todo lo mismo. */
export const TOPE_DEL_MUNDO_MS = 2000;

/** La mesa quedó a la vista porque el mundo tardó, y si la persona ya tocó algo en ella. */
let tarda = false;
let empezo = false;

/** ¿Va el mundo? Lo que pide la dirección se recuerda (o se olvida) al leerlo. */
export function mundoActivo(valor: unknown = import.meta.env.VITE_MUNDO, search: string = location.search): boolean {
  const pedido = new URLSearchParams(search).get("mundo");
  let si = pedido === "1";
  try {
    if (si) sessionStorage.setItem(CLAVE, "1");
    else if (pedido !== null) sessionStorage.removeItem(CLAVE);
    else si = sessionStorage.getItem(CLAVE) === "1";
  } catch {
    /* sin almacenamiento, la bandera vale mientras la dirección la trae */
  }
  return si || valor === "1" || valor === 1;
}

/** Al arrancar la página: con la bandera, marca el cuerpo y prende la mesa. Apagada no toca nada. Devuelve si quedó prendida. */
export function aplicarMundo(valor?: unknown, search?: string): boolean {
  if (!mundoActivo(valor, search)) return false;
  const { body } = document;
  body.dataset.mundo = "1";
  body.dataset.ficha = "momentos";
  const espera = document.createElement("style");
  espera.textContent = 'body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo]) main { visibility: hidden; }';
  document.head.append(espera);
  tarda = empezo = false;
  setTimeout(() => {
    if (body.dataset.mundoListo) return;
    tarda = true;
    quedaLaMesa();
    for (const e of ["click", "input", "keydown"]) document.addEventListener(e, anotar, true);
  }, TOPE_DEL_MUNDO_MS);
  return true;
}

const anotar = (e: Event): void => {
  if (document.body.dataset.vista === "app" && e.target instanceof Element && e.target.closest("main")) empezo = true;
};

/** Lo que oye la página para volver a pintar la mesa sin el mundo. */
export const SIN_EL_MUNDO = "tinkazo:sin-mundo";

/** El mundo no llegó, o todavía no: se ve la mesa, como con su propia bandera. */
export function quedaLaMesa(): void {
  delete document.body.dataset.mundo;
  mundoListo();
  document.dispatchEvent(new Event(SIN_EL_MUNDO));
}

/** El mundo terminó de bajar: ¿se arma? No, si tardó y la persona ya empezó con la mesa. */
export function todaviaVaElMundo(): boolean {
  for (const e of ["click", "input", "keydown"]) document.removeEventListener(e, anotar, true);
  if (tarda && empezo) return false;
  document.body.dataset.mundo = "1";
  return true;
}

/** Ya se puede ver la herramienta: el mundo está armado, no llegó, o tardó de más. */
export const mundoListo = (): void => {
  document.body.dataset.mundoListo = "1";
};
