import { escribinos } from "../escribinos";
import { iconoSvg } from "../iconos-vivos/svg";
import { premioSvg } from "../premios-vivos/svg";
import { svgDeLlama, type PoseDeLlama } from "../ui/llama-lanuda";
import { ESTACIONES, sePuedeEntrar, type Estacion, type EstadoDelCamino } from "./camino";
import { CALENDARIO, CODIGO, PUESTITO, TILDE } from "./dibujo";
import { loQuePone, tc, type ClaveDelCamino } from "./textos-camino";
import { irAPagina } from "../se-va";

/**
 * El mapa de una empresa: cuatro paradas unidas por un camino, como el de un juego, y la llama parada en la que toca. Hay una sola tecla
 * grande, que siempre lleva a lo que sigue. Lo hecho queda con su tilde y con lo que se eligió, y se puede volver a tocar. Tocar una parada
 * que todavía no toca no es un error: dice cuál va primero.
 */

export function nodo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", dice = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (dice) e.textContent = dice;
  return e;
}

/** Un dibujo nuestro, sin nada que haya escrito nadie. */
export function dibujo(clase: string, svg: string): HTMLElement {
  const e = nodo("span", clase);
  e.setAttribute("aria-hidden", "true");
  e.innerHTML = svg;
  return e;
}

/** El logo de la empresa, o null si todavía no puso uno. */
export function imagenDe(logo: EstadoDelCamino["logo"], clase: string): HTMLImageElement | null {
  if (!logo) return null;
  const img = nodo("img", clase);
  img.alt = "";
  img.src = `data:${logo.tipo};base64,${logo.datos}`;
  return img;
}

const DIBUJO: Readonly<Record<Estacion, () => string>> = { marca: () => PUESTITO, premio: () => premioSvg("sorpresa"), cuando: () => CALENDARIO, codigo: () => CODIGO };
export const dibujoDe = (e: Estacion): string => DIBUJO[e]();

const QUE_SIGUE: Readonly<Record<Estacion, ClaveDelCamino>> = { marca: "aMarca", premio: "aPremio", cuando: "aCuando", codigo: "aCodigo" };

/** El camino dibujado: un tramo entre cada par de paradas, a lo alto en el celular y a lo ancho en la compu. */
const TRAMOS = {
  alto: ["M15 12.500C15 26 25 24 25 37.500", "M25 37.500C25 51 15 49 15 62.500", "M15 62.500C15 76 25 74 25 87.500"],
  ancho: ["M12.500 40C24 40 26 60 37.500 60", "M37.500 60C49 60 51 40 62.500 40", "M62.500 40C74 40 76 60 87.500 60"],
} as const;
function camino(forma: keyof typeof TRAMOS, hechos: number): string {
  const tramos = TRAMOS[forma].map((d, i) => `<path d="${d}" class="${i < hechos ? "ya" : ""}" vector-effect="non-scaling-stroke"/>`).join("");
  return `<svg class="mapa-camino-${forma}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${tramos}</svg>`;
}

export interface DepsDelMapa {
  estado: () => EstadoDelCamino;
  /** La campaña ya se abrió: el camino está completo y la tecla lleva a ella. */
  abierta: () => boolean;
  /** El sorteo de esa campaña ya salió: falta entregar el premio. */
  salio: () => boolean;
  entrar: (e: Estacion) => void;
  /** Lleva a la campaña abierta, o a la lista de las suyas. */
  direccion: () => string;
  probar: () => void;
  sortear?: () => void;
  otra: () => void;
  /** Si la lista de sus campañas se puede pedir. */
  tusHay: () => boolean;
}

export interface Mapa {
  raiz: HTMLElement;
  pintar: () => void;
  enfocar: () => void;
}

export function crearMapa(d: DepsDelMapa): Mapa {
  const raiz = nodo("section", "mapa"), titulo = nodo("h1", "mapa-titulo"), lista = nodo("ol", "mapa-paradas"), tablero = nodo("div", "mapa-tablero");
  const llama = nodo("span", "mapa-llama"), abajo = nodo("div", "mapa-abajo"), sigue = nodo("p", "mapa-sigue"), cuesta = nodo("p", "mapa-cuesta"), tecla = nodo("button", "mapa-tecla"), otras = nodo("div", "mapa-otras");
  raiz.id = "mapa";
  titulo.id = "mapa-t";
  titulo.tabIndex = -1;
  raiz.setAttribute("aria-labelledby", titulo.id);
  llama.setAttribute("aria-hidden", "true");
  sigue.id = "mapa-sigue";
  sigue.setAttribute("role", "status");
  tecla.type = "button";
  tecla.id = "mapa-tecla";
  // Lo que pasa al tocarla se oye con ella.
  tecla.setAttribute("aria-describedby", "mapa-sigue mapa-cuesta");
  cuesta.id = "mapa-cuesta";
  const fondo = nodo("div", "mapa-fondo");
  tablero.append(fondo, lista, llama);
  abajo.append(sigue, cuesta, tecla, otras);
  raiz.append(titulo, tablero, abajo);
  // Quien quiere contratar o tiene una duda está acá, y en esta página el pie no se ve. Va después del panel, que queda fijo: adentro le
  // sumaba un renglón y tapaba el camino en una pantalla baja.
  const correo = escribinos("mapa-otra mapa-correo");
  if (correo.length) {
    const escribir = nodo("div", "mapa-escribir");
    escribir.append(...correo);
    raiz.append(escribir);
  }

  let pose: PoseDeLlama | null = null;
  const ponerLlama = (nueva: PoseDeLlama): void => {
    if (pose === nueva) return;
    pose = nueva;
    llama.innerHTML = svgDeLlama(nueva, "chica");
  };

  function parada(e: Estacion, i: number, s: EstadoDelCamino): HTMLElement {
    const hecha = s.hechas.includes(e), ahora = !d.abierta() && s.sigue === e, puede = d.abierta() ? e === "codigo" : sePuedeEntrar(s, e);
    const li = nodo("li", "mapa-parada"), b = nodo("button", "mapa-boton"), ficha = dibujo("mapa-ficha", dibujoDe(e)), dice = nodo("span", "mapa-dice");
    li.dataset.como = hecha ? "hecha" : ahora ? "ahora" : "falta";
    b.type = "button";
    b.id = `mapa-${e}`;
    if (ahora) b.setAttribute("aria-current", "step");
    if (!puede) b.setAttribute("aria-disabled", "true");
    const logo = e === "marca" ? imagenDe(s.logo, "mapa-logo") : null;
    if (logo) ficha.replaceChildren(logo);
    if (hecha) ficha.append(dibujo("mapa-tilde", TILDE));
    dice.append(nodo("strong", "", `${i + 1}. ${tc(e)}`), nodo("span", "mapa-elegido", s.dice[e] ?? ""), nodo("span", "sr-only", `. ${tc(hecha ? "hecha" : ahora ? "ahora" : "falta")}`));
    b.append(ficha, dice);
    b.addEventListener("click", () => {
      if (d.abierta()) return e === "codigo" ? irAPagina(d.direccion()) : undefined;
      if (sePuedeEntrar(d.estado(), e)) return d.entrar(e);
      sigue.textContent = tc("primero", { parada: tc(d.estado().sigue) });
      tecla.classList.remove("mapa-mira");
      void tecla.offsetWidth;
      tecla.classList.add("mapa-mira");
    });
    li.append(b);
    return li;
  }

  /** Lo que no es el camino: con su dibujo, y nunca más de tres. */
  function otra(id: string, svg: string, dice: string, alTocar: (() => void) | string): HTMLElement {
    const e = typeof alTocar === "string" ? nodo("a", "mapa-otra") : nodo("button", "mapa-otra");
    if (e instanceof HTMLAnchorElement) e.href = alTocar as string;
    else {
      e.type = "button";
      e.addEventListener("click", alTocar as () => void);
    }
    e.id = id;
    e.append(dibujo("mapa-otra-dibujo", svg), nodo("span", "", dice));
    return e;
  }

  function pintar(): void {
    const s = d.estado(), abierta = d.abierta(), i = ESTACIONES.indexOf(s.sigue), teniaElFoco = document.activeElement?.id ?? "";
    titulo.textContent = abierta ? tc(d.salio() ? "salioT" : "tituloHecha") : s.nombre ? tc("tituloMarca", { marca: s.nombre }) : tc("titulo");
    lista.replaceChildren(...ESTACIONES.map((e, n) => parada(e, n, s)));
    const hechos = abierta ? 3 : i;
    fondo.innerHTML = camino("alto", hechos) + camino("ancho", hechos);
    ponerLlama(abierta ? "festeja" : i === 0 ? "saluda" : i === 3 ? "festeja" : "anima");
    raiz.style.setProperty("--en", String(i));
    raiz.dataset.en = String(i);
    sigue.textContent = tc(abierta ? (d.salio() ? "salioB" : "aVer") : s.hechas.length === 0 ? "aEmpezar" : QUE_SIGUE[s.sigue]);
    // Antes de tocar: cuánto se pone. Con el premio elegido, el total se ve siempre. Con solo la marca puesta, que se guarda sola.
    // Antes de elegir el premio va en un renglón, así el camino y la llama quedan del tamaño de siempre.
    const plata = !s.cuesta ? tc("sinPagar") : s.cuesta.total === undefined ? tc("cuestaEnElMapa", { servicio: s.cuesta.servicio }) : loQuePone(s.cuesta);
    cuesta.textContent = abierta ? "" : s.hechas.length > 0 && s.sigue !== "codigo" && !s.hechas.includes("premio") ? tc("nadaEscrito") : plata;
    cuesta.hidden = abierta;
    // Sacar mi código lo dice solo la tecla que lo saca, en la última parada.
    tecla.textContent = tc(abierta ? "verMia" : s.hechas.length > 0 ? "seguir" : "empezar");
    otras.replaceChildren(
      ...(abierta ? [otra("mapa-otra", PUESTITO, tc("otra"), d.otra)] : [otra("mapa-probar", iconoSvg("celular", ""), tc("probar"), d.probar)]),
      ...(d.sortear ? [otra("mapa-sortear", premioSvg("sorpresa"), tc("sortear"), d.sortear)] : []),
      ...(d.tusHay() ? [otra("mapa-tus", CALENDARIO, tc("tus"), d.direccion())] : []),
    );
    if (teniaElFoco.startsWith("mapa-")) document.getElementById(teniaElFoco)?.focus({ preventScroll: true });
  }

  tecla.addEventListener("click", () => {
    if (d.abierta()) return irAPagina(d.direccion());
    d.entrar(d.estado().sigue);
  });
  return { raiz, pintar, enfocar: () => titulo.focus({ preventScroll: true }) };
}

let ultima: Estacion | null = null;
/**
 * La tira de arriba, adentro de cada parada: las mismas cuatro, chicas, con la llama en la de ahora, que llega caminando desde la anterior.
 * La primera ficha vuelve al mapa.
 */
export function tiraDelCamino(s: EstadoDelCamino, ahora: Estacion, ir: (e: Estacion) => void, volver: () => void): HTMLElement {
  const raiz = nodo("div", "tira"), alMapa = nodo("button", "tira-volver"), lista = nodo("ol", "tira-paradas");
  alMapa.type = "button";
  alMapa.id = "tira-volver";
  alMapa.setAttribute("aria-label", tc("volver"));
  alMapa.title = tc("volver");
  alMapa.append(dibujo("", '<svg viewBox="0 0 24 24" focusable="false"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M14.500 5L7.500 12l7 7"/></svg>'));
  alMapa.addEventListener("click", volver);
  const antes = ultima === null ? -1 : ESTACIONES.indexOf(ultima), aca = ESTACIONES.indexOf(ahora);
  ESTACIONES.forEach((e, i) => {
    const hecha = s.hechas.includes(e), li = nodo("li", "tira-parada"), b = nodo("button", "tira-boton");
    b.type = "button";
    b.id = `tira-${e}`;
    li.dataset.como = e === ahora ? "ahora" : hecha ? "hecha" : "falta";
    b.disabled = e !== ahora && !sePuedeEntrar(s, e);
    b.setAttribute("aria-label", `${i + 1}. ${tc(e)}${e === ahora ? "" : `. ${tc(hecha ? "hecha" : "falta")}`}`);
    if (e === ahora) b.setAttribute("aria-current", "step");
    b.append(dibujo("tira-ficha", e === ahora ? svgDeLlama("anima", "chica") : hecha ? TILDE : dibujoDe(e)), nodo("span", "tira-dice", tc(e)));
    b.addEventListener("click", () => ir(e));
    if (e === ahora && antes >= 0 && antes !== aca) {
      b.classList.add("tira-llega");
      b.style.setProperty("--desde", String(antes - aca));
    }
    li.append(b);
    lista.append(li);
  });
  ultima = ahora;
  raiz.append(alMapa, lista);
  return raiz;
}
