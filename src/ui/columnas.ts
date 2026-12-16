/**
 * Los nombres en columnas numeradas, encima del cuadro, mientras no se escribe (16 de diciembre de 2026).
 *
 * En la compu el cuadro tiene ancho para tres columnas y mostraba una: de 25 nombres se veían 11, y revisar que no falte nadie
 * obligaba a bajar. En el celular un nombre largo seguía en el renglón rayado de abajo y parecía otra persona. Esta vista muestra
 * lo que se va a sellar, ya sin repetidos y numerado, y se va en cuanto el cuadro recibe el foco. Tocar un nombre lleva el
 * cursor a su renglón. Cuántas columnas lo decide `ficha.css` por el ancho: una, dos o tres, fuera del stand.
 *
 * El cuadro sigue siendo el de siempre y el único que se lee, se guarda y se sella. Esto lo repite, así que es decorativo para
 * el lector de pantalla y no recibe el foco del teclado.
 */

/** Con más nombres las columnas ya no se revisan de un vistazo: queda el cuadro, que los trae todos. */
export const MAX_EN_COLUMNAS = 300;

/** Las columnas de `ficha.css`, y cuántos renglones entran sin bajar en una laptop de 1280 x 720. */
const COLUMNAS = 3;
const FILAS = 10;

const caja = (): HTMLElement | null => document.getElementById("ta-columnas");

/** Los nombres de ahora. Sin nombres, con demasiados o con una lista de equipos (renglones que son cuentas), no hay columnas. */
export function pintarColumnas(cuadro: HTMLTextAreaElement, nombres: readonly string[]): void {
  const el = caja();
  if (!el) return;
  el.hidden = nombres.length === 0 || nombres.length > MAX_EN_COLUMNAS;
  cuadro.parentElement?.classList.toggle("con-columnas", !el.hidden);
  if (el.hidden) {
    el.replaceChildren();
    return;
  }
  const lista = document.createElement("ol");
  for (const nombre of nombres) {
    const li = document.createElement("li");
    li.textContent = nombre;
    lista.append(li);
  }
  // Se llena de arriba abajo: hasta diez nombres son una columna, y con más se reparten en tres o, donde entran dos, en dos.
  el.style.setProperty("--filas", String(Math.max(FILAS, Math.ceil(nombres.length / COLUMNAS))));
  el.style.setProperty("--filas2", String(Math.max(FILAS, Math.ceil(nombres.length / 2))));
  el.replaceChildren(lista);
}

/** El final del renglón del nombre tocado. Si no está tal cual (se le quitó un número o un espacio), el final del cuadro. */
export function lugarDelNombre(texto: string, nombre: string): number {
  let desde = 0;
  for (const renglon of texto.split("\n")) {
    if (nombre && renglon.trim().replace(/\s+/g, " ") === nombre) return desde + renglon.trimEnd().length;
    desde += renglon.length + 1;
  }
  return texto.length;
}

/** Tocar las columnas es ponerse a escribir: el foco va al cuadro, con el cursor en ese nombre. */
export function alTocarColumnas(cuadro: HTMLTextAreaElement): void {
  caja()?.addEventListener("click", (e) => {
    if (cuadro.disabled) return;
    const nombre = (e.target as HTMLElement).closest("li")?.textContent ?? "";
    const lugar = lugarDelNombre(cuadro.value, nombre);
    cuadro.focus({ preventScroll: true });
    cuadro.setSelectionRange(lugar, lugar);
    // El cuadro arranca arriba: se lleva a la altura del renglón tocado.
    const renglon = cuadro.value.slice(0, lugar).split("\n").length - 1;
    const alto = Number.parseFloat(getComputedStyle(cuadro).lineHeight) || 0;
    cuadro.scrollTop = Math.max(0, renglon * alto - cuadro.clientHeight / 2);
  });
}
