/**
 * Lo que acompaña a la huella de quien organiza (#850). La ventana que pide la huella, la cara o la clave es del sistema: no se puede
 * cambiar, y sin aviso parece que alguien quiere entrar al celular. Acá está lo que se ve antes y alrededor de ella:
 *
 * - `avisarLaHuella`: la tecla de sortear lleva el dibujo y una línea corta de lo que va a pasar. La primera vez en este navegador, arriba
 *   de la tecla dice además para qué es. Se oyen con la tecla.
 * - `acompanarLaHuella`: con la ventana abierta, la llama espera arriba, donde la ventana no la tapa, y dice lo mismo. Cuando la persona ya
 *   confirmó, lo dice y se va sola.
 *
 * Solo dibuja: cuándo va lo decide `llave-sello.ts`, y viaja con él (sin la llave en el armado, nada de esto existe). Nada de acá se toca ni
 * recibe el foco.
 */
import "./huella.css";
import { svgDeLlama } from "./llama-lanuda";

const LINEA = "tecla-huella";
const POR_QUE = "huella-antes";
const ESPERA = "huella-espera";
/** Cuánto queda a la vista el Listo. Después la tecla ya dice en qué va. */
export const LISTO_A_LA_VISTA_MS = 2_600;
/** Este navegador ya usó la huella para sellar: para qué es ya se leyó. */
const CLAVE_USADA = "tinkazo.llave.huella-usada";

/** El dibujo de la huella, a trazo, del color de lo que tiene alrededor. */
const TRAZOS = ["M12 11.4v2.3c0 2.7-.6 5-1.8 7.1", "M8.5 19.5c.8-1.8 1.1-3.7 1.1-5.8v-2.2a2.4 2.4 0 0 1 4.8 0v2.2c0 2.3-.3 4.5-1 6.6", "M5.5 17.3c.5-1.2.8-2.5.8-3.8v-2a5.7 5.7 0 0 1 11.4 0v2.1c0 1.6-.1 3.2-.5 4.7", "M3.4 13.4v-1.9a8.6 8.6 0 0 1 14.3-6.4", "M20 8.2c.4 1 .6 2.1.6 3.3v2"];

/** La llama con su medalla de la huella, para la pantalla que la pide una sola vez (issue 850). */
export function dibujoDelPermiso(): HTMLElement {
  const e = document.createElement("div");
  e.className = "huella-permiso";
  e.setAttribute("aria-hidden", "true");
  const llama = document.createElement("div");
  llama.className = "huella-llama";
  // Un dibujo fijo del sitio, sin nada de afuera.
  llama.innerHTML = svgDeLlama("espera", "grande");
  const sello = document.createElement("div");
  sello.className = "huella-sello";
  sello.append(dibujo());
  e.append(llama, sello);
  return e;
}

function dibujo(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("huella-dib");
  for (const d of TRAZOS) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

/** Suma (o saca) `id` de lo que describe la tecla, sin tocar lo demás. Sin cambio no escribe: la tecla se pinta seguido. */
function describir(boton: HTMLElement, id: string, si: boolean): void {
  const habia = boton.getAttribute("aria-describedby") ?? "";
  const ids = habia.split(/\s+/).filter((x) => x && x !== id);
  if (si) ids.push(id);
  const queda = ids.join(" ");
  if (queda === habia) return;
  if (queda) boton.setAttribute("aria-describedby", queda);
  else boton.removeAttribute("aria-describedby");
}

/** La pieza con el dibujo y su texto, donde la ponga `poner` si todavía no está. */
function pieza(id: string, poner: (e: HTMLElement) => void): HTMLElement {
  const hay = document.getElementById(id);
  if (hay) return hay;
  const e = document.createElement(id === LINEA ? "span" : "p");
  e.id = id;
  e.className = id;
  e.append(dibujo(), document.createElement("span"));
  poner(e);
  return e;
}

function decir(e: HTMLElement, texto: string): void {
  const donde = e.querySelector("span");
  if (donde && donde.textContent !== texto) donde.textContent = texto;
  e.hidden = false;
}

function yaSeUso(almacen: Pick<Storage, "getItem"> | null): boolean {
  try {
    return almacen?.getItem(CLAVE_USADA) === "1";
  } catch {
    return false;
  }
}

/** La huella salió bien en este navegador: desde acá la tecla solo lleva su línea corta. */
export function anotarHuellaUsada(almacen: Pick<Storage, "setItem"> | null): void {
  try {
    almacen?.setItem(CLAVE_USADA, "1");
  } catch {
    /* sin almacén: la próxima vez vuelve a decir para qué es */
  }
}

/** Antes del toque: con `textos`, este toque va a pedir la huella y la tecla lo dice. Con null, no la pide. */
export function avisarLaHuella(boton: HTMLElement, textos: { tecla: string; porQue: string } | null, almacen: Pick<Storage, "getItem"> | null): void {
  const primera = textos !== null && !yaSeUso(almacen);
  if (textos) {
    // Al lado de la tecla y no adentro: el texto del botón lo escriben otros, y lo pisarían.
    const linea = pieza(LINEA, (e) => {
      e.setAttribute("aria-hidden", "true");
      boton.after(e);
    });
    decir(linea, textos.tecla);
  }
  // Adentro de la caja de la tecla: donde la página la esconde (el panel de una campaña, el después de un sorteo), se va con ella.
  if (primera && textos) {
    const porQue = pieza(POR_QUE, (e) => {
      const caja = boton.closest(".sellar-acciones");
      if (caja) caja.prepend(e);
      else boton.before(e);
    });
    decir(porQue, textos.porQue);
  }
  for (const [id, si] of [[LINEA, textos !== null], [POR_QUE, primera]] as const) {
    const e = document.getElementById(id);
    if (e && !si) e.hidden = true;
    describir(boton, id, si);
  }
}

let seVa: ReturnType<typeof setTimeout> | undefined;

/**
 * Con la ventana del sistema abierta (`espera`), y un momento desde que la persona confirmó (`lista`, que se va sola). Con null se va. Va
 * escondida para el lector de pantalla: el sistema lee su ventana, y los pasos del sello ya se anuncian.
 */
export function acompanarLaHuella(como: "espera" | "lista" | null, textos?: { titulo: string; linea: string }): void {
  clearTimeout(seVa);
  let e = document.getElementById(ESPERA);
  if (como === null) {
    e?.remove();
    delete document.body.dataset.huella;
    return;
  }
  if (!e) {
    e = document.createElement("div");
    e.id = ESPERA;
    e.className = ESPERA;
    e.setAttribute("aria-hidden", "true");
    const llama = document.createElement("div");
    llama.className = "huella-llama";
    // Un dibujo fijo del sitio, sin nada de afuera.
    llama.innerHTML = svgDeLlama("espera", "grande");
    const sello = document.createElement("div");
    sello.className = "huella-sello";
    sello.append(dibujo());
    const titulo = document.createElement("b");
    const linea = document.createElement("span");
    const tarjeta = document.createElement("div");
    tarjeta.className = "huella-tarjeta";
    tarjeta.append(llama, sello, titulo, linea);
    e.append(tarjeta);
    // En la compu el juego ocupa el lado derecho: se centra ahí, y no sobre la lista.
    const lugar = document.querySelector(".mu-escena")?.getBoundingClientRect();
    if (lugar && lugar.width > 0) e.style.left = `${Math.max(0, Math.round(lugar.left))}px`;
    document.body.append(e);
  }
  if (como === "lista") seVa = setTimeout(() => acompanarLaHuella(null), LISTO_A_LA_VISTA_MS);
  e.dataset.huella = como;
  document.body.dataset.huella = como;
  const [titulo, linea] = [e.querySelector("b"), e.querySelector(".huella-tarjeta > span")];
  if (textos && titulo && linea) {
    titulo.textContent = textos.titulo;
    linea.textContent = textos.linea;
  }
}
