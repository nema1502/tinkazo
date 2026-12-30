/**
 * La espera antes del juego, animada (#626): lo que usan el botón de la herramienta (`freeze.ts`), la pantalla grande
 * (`espera.ts`), la cortina del show (`draw.ts` y `gamecard.ts`) y el celular de quien mira (`espectador.ts`).
 *
 * Sin una versión elegida (`eleccion.ts`) no cambia nada: `puntosDeEspera` devuelve los tres puntos de siempre, letra
 * por letra, y `pintarEspera` no toca la caja. Con una versión, el texto sigue ahí (es lo que lee el lector de pantalla)
 * y la animación va al lado, con `aria-hidden` y sin una letra adentro: el texto de la caja es el mismo de siempre.
 *
 * Los dibujos y su hoja de estilos viven en `dibujos.ts`, que se baja aparte y solo cuando hay una versión elegida. Se
 * adelanta al abrir la herramienta, al sellar y al abrir la vista del celular (`precargarEsperaViva`), así ya está cuando
 * empieza la espera. Si todavía no llegó, o no baja, la espera es la de siempre: los tres puntos donde iban y la frase sola
 * en el botón y en la pantalla grande. Lo que ya está a la vista no cambia de forma cuando llegan: en la cortina abierta
 * siguen los puntos, y la animación entra en la espera siguiente (en el botón y la frase grande, que se repintan solos, en
 * el cuarto de segundo siguiente). Un navegador que no sabe dibujarla (sin `:has` ni medidas de contenedor) se queda
 * siempre con la de siempre y no baja nada. Todo se mueve con CSS: nada de intervalos ni `requestAnimationFrame`, así
 * que cuando la espera se cierra y sus nodos se van, no queda nada corriendo.
 */

import { esperaElegida, type VersionDeEspera } from "./eleccion";
import type { DatosDelMicro, Viaje as ViajeEnMicro } from "./micro/index";

export { esperaElegida, fijarVersionDelEnlace, type VersionDeEspera } from "./eleccion";

/** Los tres puntos que saltan de la espera de siempre: lo que se ve sin una versión elegida. */
export const PUNTOS_DE_SIEMPRE = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;

/** En qué momento de la espera está: Falta un momento, o Ya casi. */
export type FaseDeEspera = "momento" | "casi";

/** Dónde va: dentro del botón, debajo de la frase grande, o en lugar de los tres puntos. */
export type LugarDeEspera = "boton" | "reloj" | "linea";

type Dibujos = typeof import("./dibujos");
type Viaje = typeof import("./viaje/index");

let dibujos: Dibujos | null = null;
let cargando: Promise<void> | null = null;
/** El viaje al juego (`?espera=viaje`) se baja aparte, en su propio trozo, y solo cuando es la versión elegida. */
let viaje: Viaje | null = null;
let cargandoViaje: Promise<void> | null = null;
/**
 * El viaje en micro (`?espera=micro`, #773) también se baja aparte. No va adentro de la frase como las otras: es un fondo a
 * pantalla completa, detrás de la capa de la espera (`vestirEspera`). La frase, los tres puntos y el botón quedan los de siempre.
 */
let micro: typeof import("./micro/index") | null = null;
let cargandoMicro: Promise<void> | null = null;
let alEntrar: MutationObserver | null = null;
let tocoSellar = false;
/** El viaje de cada capa abierta, y lo último que se supo de cuánto falta. */
const viajes = new Map<HTMLElement, ViajeEnMicro>();
const faltaEn = new WeakMap<HTMLElement, number>();
/** Cuántas bajadas fallaron. La espera se repinta cada cuarto de segundo: sin tope, sin red, pediría cuatro por segundo. */
let fallidas = 0;
/** Hasta cuántas veces se prueba por página. Después, la espera de siempre hasta que se vuelva a abrir la página. */
export const INTENTOS_DE_LA_ESPERA = 3;

/** Si el navegador sabe dibujarla: la hoja de estilos mide con `:has` y con medidas de contenedor. */
function sabeDibujarla(): boolean {
  const css = (globalThis as { CSS?: { supports?: (condicion: string) => boolean } }).CSS;
  if (typeof css?.supports !== "function") return true;
  return css.supports("selector(:has(*))") && css.supports("container-type: size");
}

/** La versión que de verdad se dibuja: la elegida, si el navegador la sabe dibujar. */
const versionQueSeVe = (): VersionDeEspera | null => {
  const version = esperaElegida();
  return version && sabeDibujarla() ? version : null;
};

/** Si los dibujos ya llegaron. */
export const esperaVivaLista = (): boolean => llego(esperaElegida());

/** Lo que pide el viaje a quien lo pinta: los segundos que faltan, la ronda sellada y el juego que de verdad se juega. */
export interface DatosDelViaje {
  s: number;
  ronda: number;
  juego: string;
}

/** Baja el viaje, una vez, con el mismo tope de intentos que los dibujos. */
function cargarViaje(): Promise<void> {
  if (viaje) return Promise.resolve();
  if (!cargandoViaje && fallidas >= INTENTOS_DE_LA_ESPERA) return Promise.resolve();
  cargandoViaje ??= import("./viaje/index")
    .then((m) => {
      viaje = m;
    })
    .catch(() => {
      fallidas += 1;
      cargandoViaje = null;
    });
  return cargandoViaje;
}

/**
 * Baja el micro, una vez. Si no baja, la espera de ahora es la de siempre y no se insiste en pleno sorteo: se vuelve a probar recién en
 * la siguiente, con el mismo tope de intentos.
 */
function cargarMicro(): Promise<void> {
  if (!cargandoMicro && fallidas >= INTENTOS_DE_LA_ESPERA) return Promise.resolve();
  cargandoMicro ??= import("./micro/index")
    .then((m) => {
      micro = m;
      if (tocoSellar) m.frenarElAdelanto();
      if (!esperarHerramienta()) m.adelantar();
    })
    .catch(() => {
      fallidas += 1;
      cargandoMicro = null;
    });
  return cargandoMicro;
}

/** La portada no necesita ni el código del viaje ni sus fotos. Un pedido explícito
 * puede cargar el código antes de entrar; en ese caso solo quedan las fotos. */
function esperarHerramienta(): boolean {
  const { body } = document;
  if (!body.dataset.vista || body.dataset.vista === "app") {
    alEntrar?.disconnect();
    alEntrar = null;
    return false;
  }
  if (!alEntrar) {
    alEntrar = new MutationObserver(() => {
      if (esperarHerramienta()) return;
      if (micro) micro.adelantar();
      else void cargarMicro();
    });
    alEntrar.observe(body, { attributeFilter: ["data-vista"] });
  }
  return true;
}

/** Si lo de esta versión ya llegó. */
const llego = (version: VersionDeEspera | null): boolean => (version === "micro" ? micro !== null : version === "viaje" ? viaje !== null : dibujos !== null);

/**
 * Baja los dibujos y su hoja de estilos, una vez. Si la bajada falla, la llamada siguiente vuelve a probar, hasta
 * `INTENTOS_DE_LA_ESPERA` veces por página.
 */
export function cargarEsperaViva(): Promise<void> {
  if (esperaElegida() === "micro") return cargarMicro();
  if (esperaElegida() === "viaje") return cargarViaje();
  if (dibujos) return Promise.resolve();
  if (!cargando && fallidas >= INTENTOS_DE_LA_ESPERA) return Promise.resolve();
  cargando ??= import("./dibujos")
    .then((m) => {
      dibujos = m;
    })
    .catch(() => {
      // Sin los dibujos queda la espera de siempre. Se puede volver a probar.
      fallidas += 1;
      cargando = null;
    });
  return cargando;
}

/**
 * Adelanta los dibujos cuando hay una versión que se va a ver: al abrir la herramienta, al sellar y al abrir la vista del
 * celular. Así, cuando llega la espera, ya están, y el momento del sorteo no espera ninguna bajada. Sin versión, nada.
 */
export function precargarEsperaViva(): Promise<void> {
  const version = versionQueSeVe();
  if (version === "micro") return cargandoMicro ?? (esperarHerramienta() ? Promise.resolve() : cargarMicro());
  if (version === "viaje") return cargarViaje();
  return version ? cargarEsperaViva() : Promise.resolve();
}

/** Se tocó Sellar o Sortear: lo que la espera todavía estaba adelantando se frena, y la red queda para el sello y el juego. También si el micro llega después. */
export function frenarElAdelanto(): void {
  tocoSellar = true;
  micro?.frenarElAdelanto();
}

/** Corre `hacer` cuando los dibujos ya están (enseguida si ya llegaron). Sin una versión que se vea, nunca. */
export function alLlegarLaEspera(hacer: () => void): void {
  const version = versionQueSeVe();
  if (!version) return;
  if (llego(version)) {
    hacer();
    return;
  }
  void (version === "micro" ? cargarMicro() : precargarEsperaViva()).then(() => {
    if (llego(version)) hacer();
  });
}

/** Con el movimiento reducido, la animación es un cuadro quieto. */
const quieta = (): boolean => typeof matchMedia === "function" && !!matchMedia("(prefers-reduced-motion: reduce)")?.matches;

/** Los atributos de la animación: versión, momento, lugar y si va quieta. */
const atributos = (version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): string =>
  `class="espera-viva" data-version="${version}" data-fase="${fase}" data-lugar="${lugar}"${quieta() ? " data-quieta" : ""} aria-hidden="true"`;

/** La animación como texto de HTML, ya con sus dibujos. */
const animacionHtml = (d: Dibujos, version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): string =>
  `<span ${atributos(version, fase, lugar)}>${d.dibujo(version, lugar)}</span>`;

/**
 * Lo que va debajo de Ya casi mientras llega el número: los tres puntos de siempre o, con una versión elegida y sus
 * dibujos ya bajados, su animación en el remate. La usan la cortina del show, la tarjeta del juego, la pantalla grande y
 * el celular. Mientras los dibujos no llegaron (o si no bajan), los tres puntos, y se piden para la próxima.
 */
export function puntosDeEspera(juego?: string): string {
  const version = versionQueSeVe();
  if (!version || version === "micro") return PUNTOS_DE_SIEMPRE;
  if (version === "viaje") {
    if (viaje) return viaje.lineaDelViaje(juego ?? "wheel");
    void cargarViaje();
    return PUNTOS_DE_SIEMPRE;
  }
  if (!dibujos) {
    void cargarEsperaViva();
    return PUNTOS_DE_SIEMPRE;
  }
  return animacionHtml(dibujos, version, "casi", "linea");
}

/** Arma el nodo de la animación. */
function crearAnimacion(d: Dibujos, version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): HTMLElement {
  const molde = document.createElement("template");
  molde.innerHTML = animacionHtml(d, version, fase, lugar);
  return molde.content.firstElementChild as HTMLElement;
}

/**
 * Escribe la frase de la espera en `caja` (el botón o la frase grande) con la animación al lado. Devuelve `false` sin
 * una versión elegida o sin sus dibujos todavía, y sin animación puesta: entonces no tocó nada y la caja se escribe como
 * siempre (y los dibujos se piden, para el cuarto de segundo siguiente).
 *
 * La caja queda con dos hijos: la animación (sin texto) y la frase en un `span`. Así su `textContent` es la frase,
 * como antes. Cuando pasa de Falta un momento a Ya casi, cambia la frase y el momento de la misma animación, que no
 * vuelve a empezar. Si alguien escribió la caja por su cuenta (otro texto, otro idioma), se rearma.
 */
export function pintarEspera(caja: HTMLElement, texto: string, clave: "espMomento" | "cortinaNumero", lugar: "boton" | "reloj", datos?: DatosDelViaje): boolean {
  const elegida = versionQueSeVe();
  // Con el micro la frase va sola, como siempre: lo que se mueve está detrás de la capa.
  if (elegida === "micro") {
    const capa = lugar === "reloj" && datos ? caja.closest<HTMLElement>(".espera") : null;
    if (capa && datos) {
      faltaEn.set(capa, datos.s);
      viajes.get(capa)?.faltan(datos.s);
    }
    return false;
  }
  // El viaje va por su lado, antes de los dibujos de las otras tres.
  if (elegida === "viaje") {
    if (viaje) return viaje.pintarViaje(caja, texto, clave === "cortinaNumero" ? "casi" : "momento", lugar, datos);
    void cargarViaje();
    if (!caja.querySelector(":scope > .espera-viva")) return false;
    caja.textContent = texto;
    return true;
  }
  if (elegida && !dibujos) void cargarEsperaViva();
  const version = dibujos ? elegida : null;
  const puesta = caja.querySelector<HTMLElement>(":scope > .espera-viva");
  if (!version || !dibujos) {
    // Se apagó con la espera a la vista: vuelve a ser solo la frase.
    if (!puesta) return false;
    caja.textContent = texto;
    return true;
  }
  const fase: FaseDeEspera = clave === "cortinaNumero" ? "casi" : "momento";
  const frase = caja.querySelector<HTMLElement>(":scope > .espera-viva-texto");
  if (puesta && frase && caja.childNodes.length === 2 && puesta.dataset.version === version) {
    if (frase.textContent !== texto) frase.textContent = texto;
    if (puesta.dataset.fase !== fase) puesta.dataset.fase = fase;
    return true;
  }
  const anim = crearAnimacion(dibujos, version, fase, lugar);
  const span = document.createElement("span");
  span.className = "espera-viva-texto";
  span.textContent = texto;
  // En el botón la animación va antes de la frase; en la pantalla grande, debajo.
  if (lugar === "boton") caja.replaceChildren(anim, span);
  else caja.replaceChildren(span, anim);
  return true;
}

/** Las capas cuyo micro todavía está bajando. */
const esperanSuMicro = new Set<HTMLElement>();

/**
 * Pone el viaje en micro detrás de la capa de la espera, si es la versión elegida. Si todavía está bajando, entra cuando
 * llega y la espera sigue abierta. Si el juego ya salió, no entra: nada aparece encima de lo que la sala está mirando.
 * `datos` se pide recién ahí. Con cualquier otra versión no hace nada.
 */
export function vestirEspera(capa: HTMLElement, datos: () => DatosDelMicro): void {
  if (versionQueSeVe() !== "micro") return;
  const montar = (): void => {
    if (!micro || !capa.isConnected || viajes.has(capa)) return;
    for (const vieja of [...viajes.keys()]) if (!vieja.isConnected) viajes.delete(vieja);
    const viajeDeLaCapa = micro.montarViaje(capa, datos());
    viajes.set(capa, viajeDeLaCapa);
    const falta = faltaEn.get(capa);
    if (falta !== undefined) viajeDeLaCapa.faltan(falta);
  };
  if (micro) return montar();
  esperanSuMicro.add(capa);
  void cargarMicro().then(() => {
    if (esperanSuMicro.delete(capa)) montar();
  });
}

/** Sale el juego: el micro se va del cuadro, encima de la tarjeta que ya está puesta. Sin un viaje abierto no hace nada. */
export function llegarAlJuego(): void {
  esperanSuMicro.clear();
  for (const v of viajes.values()) v.llegar();
  viajes.clear();
}
