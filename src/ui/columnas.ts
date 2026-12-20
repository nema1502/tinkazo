/**
 * Los nombres en columnas numeradas, encima del cuadro, mientras no se escribe (16 de diciembre de 2026).
 *
 * En la compu el cuadro tiene ancho para tres columnas y mostraba una: de 25 nombres se veían 11, y revisar que no falte nadie
 * obligaba a bajar. En el celular un nombre largo seguía en el renglón rayado de abajo y parecía otra persona. Esta vista muestra
 * lo que se va a sellar, ya sin repetidos y numerado, y se va en cuanto el cuadro recibe el foco. Tocar un nombre lleva el
 * cursor a su renglón. Cuántas columnas lo decide `ficha.css` por el ancho (una, dos o tres, fuera del stand), con diez nombres
 * por columna como mínimo.
 *
 * Si la lista entra entera, se numera de arriba abajo y cada columna corre por su cuenta: un nombre en dos renglones no deja
 * un hueco en la de al lado. Si no entra y hay que bajar, se numera por filas (1, 2 y 3 en la primera): así lo que se ve nunca
 * salta números, y nadie cree que falta alguien.
 *
 * El cuadro sigue siendo el de siempre y el único que se lee, se guarda y se sella. Esto lo repite, así que es decorativo para
 * el lector de pantalla y no recibe el foco del teclado: `tabindex="-1"`, porque una caja que se desplaza se puede enfocar con
 * Tab, y con el foco adentro el cuadro la escondería.
 */

import { avatarTinta } from "../avatar";
import { escribir } from "./movimiento";

/** Con más nombres las columnas ya no se revisan de un vistazo: queda el cuadro, que los trae todos. */
export const MAX_EN_COLUMNAS = 300;

/** Hasta diez nombres son una sola columna: menos que eso, repartidos, se leen peor. */
const POR_COLUMNA = 10;

const caja = (): HTMLElement | null => document.getElementById("ta-columnas");

/** Cuántas columnas pide la lista donde entran `hasta`: una cada diez nombres, como mucho esas. */
export const columnasPara = (n: number, hasta: number): number => Math.max(1, Math.min(hasta, Math.ceil(n / POR_COLUMNA)));

/** ¿La caja se dibuja? El cuadro con el foco la tapa con la hoja de estilos (`display: none`). */
const seVe = (el: HTMLElement): boolean => typeof el.getClientRects === "function" && el.getClientRects().length > 0;

/** ¿Lo de adentro pasa el alto de la caja? Entonces se numera por filas. Sin caja dibujada (el cuadro con el foco) no se toca. */
function ordenar(el: HTMLElement): void {
  if (el.hidden || el.clientHeight === 0) return;
  el.classList.remove("por-filas");
  el.classList.toggle("por-filas", el.scrollHeight > el.clientHeight + 1);
}

let mirando: ResizeObserver | null = null;

/** Los nombres de la última pintada, para saber cuáles entraron recién. `null` antes de la primera: al abrir no se escribe nada. */
let nombresAntes: Set<string> | null = null;

/**
 * Los nombres que entraron mientras la hoja no se veía (el cuadro con el foco la tapa): se escriben recién cuando aparece, así
 * nadie se pierde el gesto. Si alguno se va antes, ya no se escribe.
 */
let porEscribir = new Set<string>();

/** La hoja de la mesa por momentos (#626): cada renglón lleva el dibujo de la persona, y los que entran se escriben. */
const conLaHoja = (): boolean => typeof document !== "undefined" && document.body?.dataset.ficha === "momentos";

/** Un renglón de la hoja: el número lo pone la hoja de estilos, después el dibujo de la persona (en tinta, sale del nombre) y el nombre entero. */
function renglonDeLaHoja(nombre: string): HTMLLIElement {
  const li = document.createElement("li");
  li.dataset.nombre = nombre;
  const dibujo = document.createElement("span");
  dibujo.className = "columna-dibujo";
  dibujo.append(avatarTinta(nombre));
  const texto = document.createElement("span");
  texto.className = "columna-nombre";
  texto.textContent = nombre;
  li.append(dibujo, texto);
  return li;
}

/** Los nombres de ahora. Sin nombres, con demasiados o con una lista de equipos (renglones que son cuentas), no hay columnas. */
export function pintarColumnas(cuadro: HTMLTextAreaElement, nombres: readonly string[]): void {
  const el = caja();
  if (!el) return;
  el.hidden = nombres.length === 0 || nombres.length > MAX_EN_COLUMNAS;
  el.tabIndex = -1;
  cuadro.parentElement?.classList.toggle("con-columnas", !el.hidden);
  if (el.hidden) {
    el.replaceChildren();
    delete el.dataset.lista;
    // Lo de ahora queda anotado igual: al volver a las columnas (de más de 300 a menos), los que ya estaban no son nuevos.
    nombresAntes = new Set(nombres);
    porEscribir.clear();
    return;
  }
  const hoja = conLaHoja();
  // Con la hoja, la misma lista no se rehace: los renglones que se están escribiendo siguen siendo los mismos.
  const clave = nombres.join("\n");
  if (hoja && el.dataset.lista === clave && el.firstElementChild) {
    ordenar(el);
    return;
  }
  if (hoja) el.dataset.lista = clave;
  else delete el.dataset.lista;
  const nuevos: HTMLLIElement[] = [];
  let lista: HTMLOListElement;
  if (hoja) {
    // Los renglones que ya estaban se quedan, con su dibujo y su tapa a medio escribir: al teclear solo cambia el renglón del
    // nombre que se escribe, no la hoja entera.
    lista = el.firstElementChild instanceof HTMLOListElement ? el.firstElementChild : document.createElement("ol");
    const deAntes = new Map<string, HTMLLIElement>();
    for (const li of lista.children) if (li instanceof HTMLLIElement && li.dataset.nombre !== undefined) deAntes.set(li.dataset.nombre, li);
    nombres.forEach((nombre, i) => {
      const li = deAntes.get(nombre) ?? renglonDeLaHoja(nombre);
      deAntes.delete(nombre);
      if (nombresAntes !== null && !nombresAntes.has(nombre)) porEscribir.add(nombre);
      if (porEscribir.has(nombre)) nuevos.push(li);
      if (lista.children[i] !== li) lista.insertBefore(li, lista.children[i] ?? null);
    });
    while (lista.children.length > nombres.length) lista.lastElementChild?.remove();
  } else {
    lista = document.createElement("ol");
    for (const nombre of nombres) {
      const li = document.createElement("li");
      li.textContent = nombre;
      lista.append(li);
    }
  }
  nombresAntes = new Set(nombres);
  el.style.setProperty("--c2", String(columnasPara(nombres.length, 2)));
  el.style.setProperty("--c3", String(columnasPara(nombres.length, 3)));
  // Las mismas cuentas como atributo: numerada por filas, la última columna deja libre la esquina del botón de otro nombre.
  el.dataset.c2 = String(columnasPara(nombres.length, 2));
  el.dataset.c3 = String(columnasPara(nombres.length, 3));
  if (el.firstElementChild !== lista || el.childElementCount !== 1) el.replaceChildren(lista);
  // Cada nombre que entra se ve entrar: su renglón se escribe, los diez primeros (`movimiento.ts`). Si la hoja no se ve ahora
  // (el cuadro tiene el foco), espera a aparecer: el cuadro vuelve a pintarla al soltar el foco.
  const presentes = new Set(nombres);
  porEscribir = new Set([...porEscribir].filter((n) => presentes.has(n)));
  if (nuevos.length > 0 && seVe(el)) {
    escribir(nuevos, "escribir");
    porEscribir.clear();
  } else if (!seVe(el) && document.activeElement !== cuadro) {
    // La hoja no se ve por otra cosa que el foco (la mesa del celular): cuando vuelva, lo de ahora ya no es recién llegado.
    porEscribir.clear();
  }
  // Cada vez que la caja cambia de tamaño (otra ventana, el cuadro que suelta el foco) se vuelve a mirar si entra.
  if (!mirando && typeof ResizeObserver !== "undefined") {
    mirando = new ResizeObserver(() => ordenar(el));
    mirando.observe(el);
  }
  ordenar(el);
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

/** Escribe los renglones que entraron mientras la hoja no se veía, si ahora se ve. */
function escribirLosPendientes(): void {
  const el = caja();
  if (!el || porEscribir.size === 0 || !seVe(el)) return;
  const renglones = [...el.querySelectorAll<HTMLLIElement>("li")].filter((li) => porEscribir.has(li.querySelector(".columna-nombre")?.textContent ?? ""));
  porEscribir.clear();
  if (renglones.length > 0) escribir(renglones, "escribir");
}

/** Tocar las columnas es ponerse a escribir: el foco va al cuadro, con el cursor en ese nombre. */
export function alTocarColumnas(cuadro: HTMLTextAreaElement): void {
  // Al soltar el foco del cuadro la hoja vuelve a verse: lo que entró mientras tanto se escribe ahí.
  cuadro.addEventListener("blur", () => queueMicrotask(escribirLosPendientes));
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
