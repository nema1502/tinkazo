/**
 * El viaje al juego (#626), la cuarta versión de la espera (`?espera=viaje`). Mientras dice Falta un momento, la llama de
 * Tinkazo trota como en un juego de desplazamiento lateral por postales que cambian cada 8 segundos, la mitad de Santa
 * Cruz, guiada por una pareja de parabas azules. En Ya casi llega al lugar del juego que de verdad se va a jugar.
 *
 * Qué postal se ve sale de `ruta.ts`: de la ronda sellada, del juego y de los segundos que faltan, así la sala y cada
 * celular muestran la misma sin hablar entre ellos. Este archivo arma la franja, prepara la postal siguiente unos
 * segundos antes (escondida y en pausa), la cambia en el borde con solo cambiar atributos `data-`, cruza las parabas,
 * pone el rótulo y maneja la llegada. No lleva intervalos ni `requestAnimationFrame`: lo llaman los tics de la espera
 * que ya existen. Guarda su estado en un `WeakMap` por franja y no escucha nada global: cuando la espera se cierra y sus
 * nodos se van, no queda nada.
 *
 * Lo que leen el lector de pantalla, la barra de lo que sigue y los auditores no cambia: la animación va con
 * `aria-hidden` y sin una letra adentro (el rótulo es contenido de la hoja de estilos), y en el botón solo cambian
 * atributos `data-`, que el observador de la barra no mira.
 */

import "../espera-viva.css";
import "./viaje.css";
import { cssDeColores } from "./colores";
import { ESCENAS } from "./escenas";
import { parabas } from "./parabas";
import { CASI_S, HECHAS, POSTAL_S, arriboDe, conParabasAlAbrir, lazoDe, postalEn, segundosEnLaPostal, type EscenaId } from "./ruta";
import { rotuloDe } from "./textos";
import { viajera } from "./viajera";

/** Lo que el viaje necesita de la espera: los segundos que faltan, la ronda sellada y el juego que se juega. */
export interface DatosDelViaje {
  s: number;
  ronda: number;
  juego: string;
}

export type FaseDelViaje = "momento" | "casi";
type Rol = "paso" | "llegada";

/** El nombre de la animación con que se va una postal: solo su `animationend` la saca. */
export const ANIMACION_DE_SALIDA = "v-sale";
/** A partir de cuántos segundos dentro de la postal ya pasó su suceso. */
const SUCESO_S = 4;
/** Con cuántos segundos de anticipación se arma la postal siguiente, escondida y en pausa. */
const PREPARA_S = 3;

/* ------------------------------------------------------------------ el entorno */

let colores = false;
/** La hoja de los colores, una vez: sale de la misma tabla que mide la prueba de contraste. */
export function ponerColores(): void {
  if (colores || typeof document === "undefined") return;
  colores = true;
  const hoja = document.createElement("style");
  hoja.dataset.viaje = "colores";
  hoja.textContent = cssDeColores();
  document.head.append(hoja);
}

let movimiento: MediaQueryList | null | undefined;
/** Con el movimiento reducido, `?instant=1` o el modo quieto: la postal quieta. La consulta se guarda una vez. */
function quieta(): boolean {
  if (movimiento === undefined) movimiento = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  if (movimiento?.matches) return true;
  return typeof location !== "undefined" && new URLSearchParams(location.search).get("instant") === "1";
}

/** Un equipo justo (4 GB o menos, o 4 núcleos o menos): sin chispas ni polvo, como en `espera.ts`. */
function liviana(): boolean {
  const n = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { deviceMemory?: number });
  return (n?.deviceMemory ?? 8) <= 4 || (n?.hardwareConcurrency ?? 8) <= 4;
}

/**
 * Para revisar y sacar capturas, solo con `?espera=viaje`: `?escena=toborochi` deja esa escena sola en su bucle, y con
 * `&casi=1` la muestra en su llegada. Sin esto, nada cambia.
 */
function escenaPedida(): { escena: EscenaId; casi: boolean } | null {
  if (typeof location === "undefined") return null;
  const q = new URLSearchParams(location.search);
  const escena = q.get("escena") as EscenaId | null;
  return escena && HECHAS.includes(escena) ? { escena, casi: q.get("casi") === "1" } : null;
}

const idioma = (): string => (typeof document === "undefined" ? "es" : document.documentElement.lang || "es");

/* ------------------------------------------------------------------ el marcado */

const ICONOS = HECHAS.filter((id) => ESCENAS[id]?.icono);

/** Los íconos de las llegadas, todos: el botón muestra el del juego que viene con un atributo, sin tocar su contenido. */
export const iconosHtml = (): string => ICONOS.map((id) => `<span class="v-icono" data-de="${id}">${ESCENAS[id]?.icono?.() ?? ""}</span>`).join("");

const cache = new Map<string, string>();

/** El marcado de una postal: cielo, fondo, medio, protagonista (y en la llegada lo suyo), piso y rótulo. */
export function postalHtml(id: EscenaId, rol: Rol, lengua: string = idioma()): string {
  const clave = `${id}/${rol}`;
  let cuerpo = cache.get(clave);
  if (cuerpo === undefined) {
    const e = ESCENAS[id];
    cuerpo = e
      ? (e.cielo?.() ?? "") +
        e.fondo() +
        e.medio() +
        e.piso() +
        `<span class="v-prota">${e.prota()}${rol === "llegada" ? (e.llegada?.() ?? "") : ""}</span>` +
        (rol === "llegada" ? (e.ancho?.() ?? "") : "")
      : "";
    cache.set(clave, cuerpo);
  }
  const ancla = ESCENAS[id]?.ancla ?? 64;
  return `<span class="v-postal" data-escena="${id}" data-rol="${rol}" data-estado="prepara" style="--ancla:${ancla}">${cuerpo}<span class="v-rotulo" data-rotulo="${rotuloDe(id, lengua)}"></span></span>`;
}

/** La franja vacía: el piso liso de respaldo, las postales, la viajera y las parabas. */
export const franjaHtml = (fase: FaseDelViaje, conParabas: boolean): string =>
  `<span class="v-franja" data-fase="${fase}">` +
  `<span class="v-piso-liso"></span><span class="v-postales"></span>` +
  viajera() +
  (conParabas ? parabas() : "") +
  `</span>`;

const atributos = (fase: FaseDelViaje, lugar: string, juego: string): string =>
  `class="espera-viva" data-version="viaje" data-fase="${fase}" data-lugar="${lugar}" data-icono="${arriboDe(juego)}"` +
  `${quieta() ? " data-quieta" : ""}${liviana() ? " data-liviana" : ""} aria-hidden="true"`;

const nodo = (html: string): HTMLElement => {
  const molde = document.createElement("template");
  molde.innerHTML = html;
  return molde.content.firstElementChild as HTMLElement;
};

/* ------------------------------------------------------------------ el estado de cada franja */

interface Estado {
  ronda: number;
  juego: string;
  arribo: EscenaId;
  lazo: EscenaId[];
  /** El borde de 8 s en que va (`-1` en Ya casi): solo se cambia de postal al pasar de borde. */
  borde: number | null;
  vuelo: "a" | "b";
  lengua: string;
}

const estados = new WeakMap<HTMLElement, Estado>();

const claveDe = (id: EscenaId | null, rol: Rol): string => (id ? `${id}/${rol}` : "");
const postales = (franja: HTMLElement): HTMLElement[] => Array.from(franja.querySelector(".v-postales")?.children ?? []) as HTMLElement[];
const enEstado = (franja: HTMLElement, estado: string): HTMLElement[] => postales(franja).filter((p) => p.dataset.estado === estado);
const deClave = (p: HTMLElement): string => `${p.dataset.escena ?? ""}/${p.dataset.rol ?? ""}`;

/** Cruzan las parabas: cambiar de nombre de animación la vuelve a empezar sin tocar el marcado. */
function cruzar(franja: HTMLElement, st: Estado): void {
  const vuelan = franja.querySelector<HTMLElement>(":scope > .v-parabas");
  if (!vuelan) return;
  st.vuelo = st.vuelo === "a" ? "b" : "a";
  vuelan.dataset.vuelo = st.vuelo;
}

/** Arma una postal escondida y en pausa, lista para entrar. */
function preparar(franja: HTMLElement, id: EscenaId, rol: Rol, lengua: string): HTMLElement {
  const lugar = franja.querySelector(".v-postales") as HTMLElement;
  const p = nodo(postalHtml(id, rol, lengua));
  lugar.append(p);
  return p;
}

/**
 * Muestra la postal `clave`: la que se veía se va con su fundido (y una que todavía se iba se saca enseguida), y la
 * nueva entra. Nunca hay más de tres: la que se ve, la que se va y la que se prepara.
 */
function mostrar(franja: HTMLElement, st: Estado, id: EscenaId | null, rol: Rol, s: number, como: "abre" | "borde" | "rapida"): void {
  for (const p of enEstado(franja, "sale")) p.remove();
  const clave = claveDe(id, rol);
  let nueva = id ? enEstado(franja, "prepara").find((p) => deClave(p) === clave) : undefined;
  for (const p of enEstado(franja, "prepara")) if (p !== nueva) p.remove();
  const vieja = enEstado(franja, "ve")[0];
  if (vieja) {
    if (como === "abre") vieja.remove();
    else vieja.dataset.estado = "sale";
  }
  franja.dataset.postal = id ?? "";
  if (!id) return;
  nueva ??= preparar(franja, id, rol, st.lengua);
  // Arriba de la que se va: moverla al final también la hace empezar desde cero.
  nueva.parentElement?.append(nueva);
  if (como === "abre") {
    const dentro = segundosEnLaPostal(s);
    nueva.dataset.entrada = "no";
    if (rol === "paso" && dentro >= SUCESO_S) nueva.dataset.sinSuceso = "";
    else if (dentro > 0) nueva.style.setProperty("--t0", `${-dentro}s`);
  } else if (como === "rapida") nueva.dataset.entrada = "rapida";
  nueva.dataset.estado = "ve";
}

/** El tic de la franja grande: decide la postal del momento, prepara la siguiente y maneja la llegada. */
function actualizar(anim: HTMLElement, fase: FaseDelViaje, d: DatosDelViaje): void {
  const franja = anim.querySelector<HTMLElement>(".v-franja");
  if (!franja) return;
  const arribo = arriboDe(d.juego);
  let st = estados.get(franja);
  const abre = !st;
  if (!st) {
    st = { ronda: d.ronda, juego: d.juego, arribo, lazo: lazoDe(d.ronda, HECHAS, arribo), borde: null, vuelo: "b", lengua: idioma() };
    estados.set(franja, st);
    // La vieja se saca en su propio `animationend`: el evento sube desde los hijos, y la entrada del rótulo la sacaría antes.
    franja.addEventListener("animationend", (e) => {
      const t = e.target;
      if (t instanceof HTMLElement && t.parentElement?.classList.contains("v-postales") && t.dataset.estado === "sale" && e.animationName === ANIMACION_DE_SALIDA) t.remove();
    });
  }
  const cambioDeJuego = st.arribo !== arribo;
  if (cambioDeJuego || st.ronda !== d.ronda) {
    st.ronda = d.ronda;
    st.juego = d.juego;
    st.arribo = arribo;
    st.lazo = lazoDe(d.ronda, HECHAS, arribo);
  }
  franja.dataset.llegada = arribo;
  if (franja.dataset.fase !== fase) franja.dataset.fase = fase;
  // Si cambió el idioma con la espera abierta, se reescriben los rótulos.
  const lengua = idioma();
  if (lengua !== st.lengua) {
    st.lengua = lengua;
    for (const p of postales(franja)) {
      const r = p.querySelector<HTMLElement>(":scope > .v-rotulo");
      if (r && p.dataset.escena) r.dataset.rotulo = rotuloDe(p.dataset.escena as EscenaId, lengua);
    }
  }
  // La postal quieta: toda la espera, una sola escena, la de la llegada, sin parabas ni cambios.
  if (anim.hasAttribute("data-quieta")) {
    if (!enEstado(franja, "ve").some((p) => deClave(p) === claveDe(arribo, "llegada"))) mostrar(franja, st, arribo, "llegada", d.s, "abre");
    return;
  }
  const pedida = escenaPedida();
  if (pedida) {
    // Una escena sola, para revisarla: en su bucle o en su llegada, sin cambios de postal.
    const rol: Rol = pedida.casi ? "llegada" : "paso";
    franja.dataset.fase = pedida.casi ? "casi" : "momento";
    if (!enEstado(franja, "ve").some((p) => deClave(p) === claveDe(pedida.escena, rol))) {
      mostrar(franja, st, pedida.escena, rol, d.s, "abre");
      cruzar(franja, st);
    }
    return;
  }
  const casi = fase === "casi" || d.s <= CASI_S;
  const borde = casi ? -1 : Math.floor((d.s - CASI_S - 0.001) / POSTAL_S);
  if (casi) {
    const ve = enEstado(franja, "ve")[0];
    if (!ve || deClave(ve) !== claveDe(arribo, "llegada")) {
      // Llega: cruzan las parabas. Si solo cambió el juego en Ya casi, el lugar cambia con un fundido corto y sin parabas.
      const soloJuego = st.borde === -1 && !!ve;
      mostrar(franja, st, arribo, "llegada", d.s, abre ? "abre" : soloJuego ? "rapida" : "borde");
      if (!soloJuego) cruzar(franja, st);
    }
    st.borde = -1;
    return;
  }
  if (borde !== st.borde) {
    const id = postalEn(d.s, st.lazo, arribo);
    mostrar(franja, st, id, "paso", d.s, abre ? "abre" : "borde");
    if (!abre || conParabasAlAbrir(d.s)) cruzar(franja, st);
    st.borde = borde;
  }
  // La siguiente se arma antes, escondida y en pausa: en el borde solo cambia un atributo.
  const despues = d.s - PREPARA_S;
  const siguiente = despues <= CASI_S ? claveDe(arribo, "llegada") : claveDe(postalEn(despues, st.lazo, arribo), "paso");
  const ve = enEstado(franja, "ve")[0];
  if (siguiente && (!ve || deClave(ve) !== siguiente) && !enEstado(franja, "prepara").some((p) => deClave(p) === siguiente)) {
    for (const p of enEstado(franja, "prepara")) p.remove();
    const [id, rol] = siguiente.split("/") as [EscenaId, Rol];
    preparar(franja, id, rol, st.lengua);
  }
}

/* ------------------------------------------------------------------ lo que usa la espera */

/** Arma la animación de un lugar. */
function crear(lugar: "boton" | "reloj", fase: FaseDelViaje, juego: string): HTMLElement {
  ponerColores();
  const adentro = lugar === "boton" ? iconosHtml() : franjaHtml(fase, !quieta());
  return nodo(`<span ${atributos(fase, lugar, juego)}><span class="ea-escena">${adentro}</span></span>`);
}

/**
 * Escribe la frase de la espera en `caja` (el botón o la frase grande) con el viaje al lado. La caja queda con dos hijos,
 * la animación sin texto y la frase en un `span`, así su `textContent` es la frase, como siempre. En el botón va el ícono
 * del juego que viene y adentro solo cambian atributos `data-`. En la frase grande va el paseo y, en Ya casi, la llegada.
 */
export function pintarViaje(caja: HTMLElement, texto: string, fase: FaseDelViaje, lugar: "boton" | "reloj", datos?: DatosDelViaje): boolean {
  const juego = datos?.juego ?? "wheel";
  let anim = caja.querySelector<HTMLElement>(":scope > .espera-viva");
  let frase = caja.querySelector<HTMLElement>(":scope > .espera-viva-texto");
  if (!anim || !frase || caja.childNodes.length !== 2 || anim.dataset.version !== "viaje" || anim.dataset.lugar !== lugar) {
    anim = crear(lugar, fase, juego);
    frase = document.createElement("span");
    frase.className = "espera-viva-texto";
    frase.textContent = texto;
    if (lugar === "boton") caja.replaceChildren(anim, frase);
    else caja.replaceChildren(frase, anim);
  }
  if (frase.textContent !== texto) frase.textContent = texto;
  if (anim.dataset.fase !== fase) anim.dataset.fase = fase;
  const icono = arriboDe(juego);
  if (anim.dataset.icono !== icono) anim.dataset.icono = icono;
  if (lugar === "reloj") actualizar(anim, fase, { s: datos?.s ?? CASI_S, ronda: datos?.ronda ?? 0, juego });
  return true;
}

/**
 * Lo que va debajo de Ya casi mientras llega el número (la cortina, la línea de mientras llega y la línea de la tarjeta
 * del juego): la llegada ya hecha, que arranca directo en su bucle que respira, con la viajera saludando y sin texto. En
 * la línea de la tarjeta la hoja de estilos deja solo el ícono. Es texto de HTML: quien lo pinta no lo vuelve a tocar.
 */
export function lineaDelViaje(juego: string): string {
  ponerColores();
  const arribo = arriboDe(juego);
  const postal = postalHtml(arribo, "llegada").replace('data-estado="prepara"', 'data-estado="ve" data-entrada="no"');
  return (
    `<span ${atributos("casi", "linea", juego)}><span class="ea-escena">` +
    `<span class="v-franja" data-fase="casi" data-hecha data-llegada="${arribo}" data-postal="${arribo}"><span class="v-piso-liso"></span><span class="v-postales">${postal}</span>${viajera()}</span>` +
    iconosHtml() +
    `</span></span>`
  );
}
