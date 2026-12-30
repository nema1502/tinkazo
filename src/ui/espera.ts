import { losElegidosDe } from "../personajes-elegidos";
import { esc } from "../dom";
import { piezaEnGrande } from "./logo-sorteo";
import type { AccionError, EventoError } from "./error-accion";
import { getLang, onLangChange, t, T } from "../i18n";
import { caraHtml, vestirCaras } from "./cara-de-persona";
import { app, currentPace, juegoQueSeJuega, type Frozen, type Game } from "../state";
import { beep, note } from "../sound";
import { RANGOS, SELECTOR, cabenLosPremios, rangoParaLeer } from "./recomendar";
import { entradaDe } from "../games/pixi/kit/catalogo";
import { QUEDA_MS, elegirAlAzar, enRueda, posiblesDe, type JuegoAzar } from "./azar";
import { enEnsayo, sinGrabar } from "../ensayo-modo";
import { pieDeLaEspera, pieSinGanador, sinSelloAhora } from "./sin-sello-textos";
import { claveDeLaEspera } from "./pasos";
import { alLlegarLaEspera, esperaElegida, pintarEspera, puntosDeEspera, vestirEspera } from "./espera-viva/index";
import { compas } from "./espera-viva/compas";
import { logoDelMicro } from "./espera-viva/logo-del-micro";
import { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO } from "./foco-a-la-vista";
import { rechazarGrande } from "./vista-grande";
import { soltarPantallaCompleta } from "./pantalla-completa";
import { etiquetasSonDePersonas, nombreDelEquipo, nombresDeLosEquipos, paraMostrar } from "../equipos/etiquetas";
import { formasDeNombres } from "../games/formas-de-nombre";
import { hayModoOficial, network } from "../stellar/config";
import { atencionPrendida } from "../estilos-atencion";
import { elNombreDelEvento } from "../evento-ahora/nombre";
import { capturaDe, esEdicion, presentarTeaser } from "./games-teaser";
import { armarQrDeEspectador, datosDeLaEspera, esconderQrDeEspectador, figuraDelQrHtml, ponerQrEnLaEspera } from "./espectador-enlace";
import { esAmigoSecreto } from "../modos/amigo";
import { esOrdenDeTurnos } from "../modos/turnos";
import { numeroALaVista } from "../sorteo-clave";
import { registrarVistasPrevias } from "./vistas-previas";
import { sorteoDeCampana } from "./sorteo-de-campana";
import { NUMERO_TARDA } from "./numero-tarda";
import { PASE_SALIDA_MS, pasoDelPase } from "./espera-pase";
import { premiosEnLaEspera } from "./orden-de-premios";

/**
 * La espera en grande: los segundos entre sellar y poder sortear, puestos en
 * escena para la sala.
 *
 * Es el corazón del producto. La lista ya está cerrada y el número que la va a
 * decidir todavía no existe: nadie lo puede elegir porque nadie lo tiene. Eran
 * cuarenta y cinco segundos en una caja violeta dentro de la página, mientras
 * la sala miraba un formulario (revisión del 16 de octubre de 2026).
 *
 * Es la vista grande: una cuenta grande, el premio y los nombres de todos
 * pasando. La primera versión cerraba con "¡Contemos juntos!", un golpe por
 * segundo y un "¡Nació!" con el botón de sortear; a quien organiza no le gustó y
 * salieron, y no vuelven.
 *
 * Desde el 26 de octubre de 2026 se abre sola al sellar: el clic de "Sellar la
 * lista" pide la pantalla completa (es el gesto que el navegador exige;
 * `freeze.ts`) y, cuando el sello está, la espera se pone en grande sin una
 * pantalla intermedia que lo pida. Si el navegador la niega o no la ofrece (el
 * iPhone), esta capa se abre igual, sin pedir nada. "Mostrar la espera en
 * grande" sigue a mano, para volver (`vista-grande.ts`).
 *
 * - Escape o "Volver a la página" salen, como siempre, y sueltan la pantalla
 *   completa. Con la pantalla completa, Escape la suelta el navegador sin
 *   avisarle a la página: la espera se queda arriba como capa (también la
 *   suelta Windows al cambiar de proyector), y un segundo Escape la cierra. Al
 *   salir, la persona dijo que no, y no se le vuelve a forzar en esta sesión.
 * - "Cambiar de juego": el selector está detrás de esta capa, así que el juego
 *   se elige sin salir (secundario: la acción principal sigue siendo una sola).
 *   Desde el 16 de noviembre de 2026 sigue con el QR de espectadores a la vista:
 *   el cambio se publica en el mismo enlace o en uno nuevo (`espectador-enlace.ts`).
 * - Si la cuenta pide aprobar cada operación en una ventana (Freighter), el
 *   sorteo no puede arrancar solo: la espera queda abierta con una sola acción
 *   grande, "Lanzar el sorteo". La cuenta de prueba y la de Google (Pollar)
 *   firman sin ventana, y arrancan solas.
 * - Si traer el número o grabar el sorteo falla, el motivo y "Reintentar el
 *   sorteo" se ven acá, en grande (`verError` de `siguiente.ts`), no en la
 *   página de atrás.
 * - Y el show desemboca en el resultado en grande, con el QR (`draw.ts` y
 *   `pantalla.ts`): la sala no ve la página tampoco al final. Al cerrarlo, la
 *   página sigue con "Siguiente premio" y suelta la pantalla completa.
 *
 * Desde el 21 de octubre de 2026 desemboca en el show. Pedido: "cuando
 * termine, empiece también, ¿no? Ahora la espera termina y se sale". Si está
 * abierta cuando nace el número, el sorteo arranca solo, como si se tocara
 * "Lanzar el sorteo" (`freeze.ts` aprieta el botón de verdad), y la espera se
 * queda arriba hasta que la tarjeta del juego o el estadio están detrás: la
 * sala no vuelve a ver el formulario. Mientras se trae el número (y, con
 * cuenta, se graba el sorteo) dice eso mismo, en el lugar de la cuenta, y hace
 * de cortina.
 *
 * Si no está abierta cuando nace el número (la persona volvió a la página), todo
 * queda como antes: el botón de sortear de la página, a la vista y con el foco.
 *
 * No decide nada ni toca el sello: muestra la cuenta que ya llevaba el botón de
 * sortear, y lo aprieta cuando nace el número.
 */

/** Un juego que se puede elegir desde la espera. */
export interface OpcionDeJuego {
  game: string;
  nombre: string;
  /** El tramo de personas en que luce ("6–12"), o vacío. */
  rango: string;
  /** Con esta cantidad no encaja: hasta cuántas personas anda (Hasta 14), o desde cuántas. */
  limite?: string;
  recomendado: boolean;
  elegido: boolean;
  /** `false`: con esta cantidad de gente el juego no encaja, y su tarjeta se ve apagada. Sin dato, se ve como las demás. */
  encaja?: boolean;
}

/** Lo que la espera necesita de la página para desembocar en el show. */
export interface Sorteo {
  /** Aprieta "Lanzar el sorteo", el botón de verdad: hace lo mismo que tocarlo. */
  sortear: () => void;
  /** La cuenta pide aprobar en una ventana (Freighter): el sorteo no puede arrancar solo. */
  aMano: () => boolean;
  /** El sorteo se graba en Stellar, y tarda unos segundos más: lo dice mientras tanto. */
  graba: boolean;
  /** Los juegos que se pueden elegir, en el orden en que los recomienda esta cantidad de gente. */
  juegos: () => OpcionDeJuego[];
  /** Quien organiza eligió otro juego sin salir de la espera. */
  elegirJuego: (game: string) => void;
  /** Cuántos premios se sortean: Sorprendeme no cae en un juego que no los cuenta todos (la carrera, el sapo). */
  premios: () => number;
  /**
   * La abrió el propio sello y no un toque: el foco queda en la capa y no en "Volver a la
   * página", para que un Enter de más (justo después de sellar) no la cierre.
   */
  alSellar?: boolean;
}

/** Cuántas veces repetir una fila de nombres para que la cinta no muestre huecos. */
function vueltas(fila: number): number {
  return Math.max(1, Math.ceil(14 / Math.max(1, fila)));
}

/**
 * Los nombres en una, dos o tres cintas, según cuántos sean. Con equipos con cupón la lista sellada son cuentas: en la
 * cinta va el nombre de cada equipo, como en el show (`paraMostrar`), no la cuenta de 56 letras. Cada persona va con su
 * nombre y su primer apellido, la misma forma con la que va a jugar.
 */
export function cintas(lista: readonly string[]): string {
  const names = paraMostrar(lista);
  const equipos = new Set(nombresDeLosEquipos());
  const formas = formasDeNombres(names, (nm) => equipos.has(nm)).map((f, i) => ({ entero: names[i] as string, corto: f.apellido }));
  const filas = names.length <= 12 ? 1 : names.length <= 60 ? 2 : 3;
  const por = Math.ceil(names.length / filas);
  let html = "";
  for (let f = 0; f < filas; f++) {
    const fila = formas.slice(f * por, (f + 1) * por);
    if (!fila.length) continue;
    const una = Array.from({ length: vueltas(fila.length) }, () => fila).flat();
    // Dos copias seguidas: la cinta corre media vuelta y empieza de nuevo sin salto.
    // Cada nombre con su cara: la sala se busca en la cinta (el dibujo es el de toda la herramienta).
    const chips = [...una, ...una].map((n) => `<span>${caraHtml(n.entero, 56)}${esc(n.corto)}</span>`).join("");
    const dur = Math.max(22, una.length * 2.2);
    html += `<div class="espera-cinta${f % 2 ? " al-reves" : ""}" style="--dur:${dur.toFixed(1)}s" aria-hidden="true">${chips}</div>`;
  }
  return html;
}

/**
 * Hasta dónde se deja achicar la espera para que entre, según cuántas cintas de nombres quedan: por debajo de esto el
 * texto ya no se lee desde el fondo de la sala. Con las tres cintas, nunca menos de 0,7; si así no entra, se quita la
 * tercera (los nombres son decoración: con dos filas pasan igual) y se deja hasta 0,65, y por último queda una sola.
 */
const AJUSTE_MIN = [0.7, 0.65, 0.6];

/**
 * Que todo entre en la pantalla, sin barra ni nada cortado (26 de octubre de 2026). Los tamaños se miden por el ancho
 * (`vw`), y en un proyector de 1280 x 720 o una laptop de 1366 x 768 un premio largo, tres cintas de nombres y el
 * número del sorteo no tenían alto para todo: lo de abajo quedaba cortado ("Nadie puede elegir…", el número que la sala
 * anota) o, con la capa recorriéndose, una barra de desplazamiento sobre la imagen proyectada. Se busca el tamaño más
 * grande al que todo entra (`--ajuste`, que multiplica los tamaños en styles.css) y, si ni con el mínimo entra, se
 * van quitando cintas de nombres (`data-apretada`). Una pantalla baja (un celular acostado, un zoom de 200 %) no se
 * achica: se le quitan cintas y, si aun así no entra, se recorre por dentro.
 */
function ajustar(capa: HTMLElement): void {
  const baja = matchMedia("(max-height: 560px)").matches;
  const sobra = (): boolean => capa.scrollHeight > capa.clientHeight + 1;
  /** ¿Entra con este nivel de cintas (0 = todas, 1 = sin la tercera, 2 = una sola)? Deja puesto el mayor tamaño que entra. */
  const probar = (nivel: number): boolean => {
    if (nivel) capa.dataset.apretada = String(nivel);
    else delete capa.dataset.apretada;
    capa.style.setProperty("--ajuste", "1");
    if (!sobra()) return true;
    if (baja) return false;
    let entra = AJUSTE_MIN[nivel] ?? 0.6;
    let noEntra = 1;
    capa.style.setProperty("--ajuste", entra.toFixed(3));
    if (sobra()) return false;
    // Con un píxel de más ya sale la barra de desplazamiento: se tolera solo si ni al tamaño más chico se va.
    const justo = capa.scrollHeight <= capa.clientHeight;
    for (let i = 0; i < 7; i++) {
      const medio = (entra + noEntra) / 2;
      capa.style.setProperty("--ajuste", medio.toFixed(3));
      if (justo ? capa.scrollHeight > capa.clientHeight : sobra()) noEntra = medio;
      else entra = medio;
    }
    capa.style.setProperty("--ajuste", entra.toFixed(3));
    return true;
  };
  // Primero lo que la sala lee desde el fondo: el reloj y las tres cintas, al tamaño completo. La presentación de la lista
  // sellada se queda solo si con ella todo entra así. Si no, se esconde (`data-sin-teaser`) y se sigue como antes de que
  // existiera: achicar y, de hacer falta, quitar cintas. Nunca paga ella el reloj ni las cintas.
  delete capa.dataset.sinTeaser;
  delete capa.dataset.apretada;
  capa.style.setProperty("--ajuste", "1");
  if (!sobra()) return;
  capa.dataset.sinTeaser = "1";
  // Sin tres cintas no hay nada que quitar: con dos o una, los niveles repiten lo mismo y se pasa al siguiente sin costo.
  for (const nivel of [0, 1, 2]) if (probar(nivel)) return;
}

/**
 * En qué está la espera: contando; esperando que alguien lance el sorteo
 * (Freighter); sorteando, hasta que el show la tape; o con un error a la vista.
 */
type Fase = "cuenta" | "lanzar" | "sorteando" | "fallo";

/** La espera abierta. `nacio`: la ronda nació, y el sorteo arranca solo o, si hay que aprobarlo a mano, se ofrece lanzarlo. */
let abierta: { nacio: () => void } | null = null;

/**
 * El show o el resultado ya están detrás de la espera: se puede ir sin que se
 * vea el formulario. El resultado en grande (sin show, con el movimiento
 * reducido) cuenta como el show: se queda con la pantalla completa.
 */
function relevo(): "show" | "resultado" | null {
  if (document.querySelector(".game-card, .pantalla") || document.getElementById("stadium")?.style.display === "block") return "show";
  if (document.getElementById("winner-box")?.style.display === "block") return "resultado";
  return null;
}

/**
 * La fila "Juego: Carrera de llamas, Cambiar de juego". Va dos veces y el CSS muestra una: en la barra de arriba
 * cuando la pantalla es ancha (una laptop o un proyector, donde cada renglón de alto cuenta), y abajo del todo cuando no.
 */
function juegoHtml(juegos: OpcionDeJuego[], lugar: "barra" | "flujo"): string {
  // Con uno solo no hay nada que cambiar.
  if (juegos.length < 2) return "";
  const actual = juegos.find((j) => j.elegido) ?? juegos[0];
  return (
    `<div class="espera-juego en-${lugar}">` +
    `<span class="espera-juego-n"><b>${esc(actual?.nombre ?? "")}</b></span>` +
    `<button class="ghost" type="button" data-juego data-ico="juego" aria-haspopup="true" aria-expanded="false">${esc(t("cambiarJuego"))}</button>` +
    `</div>`
  );
}

/** La lista para elegir otro juego, sobre toda la espera. Se llena al abrirla. */
function panelDeJuegosHtml(juegos: OpcionDeJuego[], personas: number): string {
  if (juegos.length < 2) return "";
  return (
    `<div class="espera-juegos" role="group" aria-label="${esc(t("espJuegosT"))}" hidden>` +
    `<p class="espera-juegos-t">${esc(t("espJuegosT"))}</p>` +
    // Qué quiere decir la estrella de las tarjetas: sin esta línea, quien no conoce Tinkazo no sabe por qué hay juegos con estrella.
    (juegos.some((j) => j.recomendado)
      ? `<p class="espera-juegos-sub"><i aria-hidden="true">★</i> ${esc(t("espRecomendadas").replace("{n}", String(personas)))}</p>`
      : "") +
    `<div class="espera-juegos-lista"></div>` +
    // El sorteo de verdad ya está sellado: este botón solo elige con qué juego contarlo. Sin dado ni dibujo: nada con cara de casino.
    // Los dos botones quedan siempre a la vista, abajo, aunque la lista de juegos se recorra por dentro.
    `<div class="espera-juegos-acc">` +
    `<button class="ghost" type="button" data-azar>${esc(t("espAzar"))}</button>` +
    `<button class="ghost" type="button" data-juegos-listo>${esc(t("espJuegosListo"))}</button>` +
    `</div>` +
    `</div>`
  );
}

/** La pareja de capturas de un juego, la misma del selector (`botones-kit.ts`): una por tema, oscura y clara. */
const capturasDe = (game: string): string[] => [false, true].map((claro) => capturaDe(game, claro));

/**
 * ¿Hay captura del juego? Se sabe por el catálogo y no por el markup del selector, que cambia de forma (botones, tarjetas)
 * y dejaría el panel sin imágenes sin avisar. Los juegos del selector la tienen todos: los de siempre traen las suyas con
 * la página y los del kit no se encienden sin ella (`captura` en `kit/catalogo.ts`). Los que salieron del selector, no.
 */
export function tieneCaptura(game: string): boolean {
  if (esEdicion(game)) return true;
  if (!SELECTOR.includes(game as Game)) return false;
  return entradaDe(game)?.captura ?? true;
}

/** El tramo de personas con su unidad: "2–200" se lee "2 a 200 personas". Sin la unidad parece un marcador. */
export const rangoConUnidad = (rango: string): string => rangoParaLeer(rango, t("espRangoPersonas"), t("recRangoUnion"));

/* ------------------------------------------------- vista previa en movimiento */
/*
 * La vista previa de un juego en el panel de elección (issue #116): ver cada juego en movimiento unos segundos antes de
 * elegirlo, con una escena chica que muestra su acción, en lugar de depender solo de la captura.
 *
 * Es una frontera entre la espera y los juegos: la espera arma el marco (el canvas chico de la tarjeta, la regla de
 * cuándo entra y cuándo sale de la vista, cuántas se mueven a la vez, el corte por tiempo y la vuelta a la captura) y
 * cada juego trae su dibujo, registrado por su id en `vistas-previas.ts`. Las escenas pequeñas viven en
 * `games/previas`: no abren el estadio, no usan la lista sellada, no arrancan sonido y no muestran un resultado. El
 * registro se instala al abrir la espera, sin descargar las escenas. Sin registro para un juego queda la captura
 * estática de siempre, exactamente como estaba: nada se baja, nada se monta y la carga de la página no cambia.
 */

/** Cuántos segundos corre la vista previa de un juego que no declare lo suyo, desde su primer cuadro: corta, que es lo que la sala mira. */
const PREVIA_SEGUNDOS = 8;
/** Qué tan dentro de la vista tiene que estar la tarjeta para montar su vista: más de la mitad. */
const PREVIA_EN_VISTA = 0.6;

/**
 * Cuántas vistas previas se mueven a la vez como mucho: tres, y dos en un equipo justo (4 GB o menos, o 4 núcleos o
 * menos). La espera ya tiene las cintas y el sonido, y en esos equipos la animación y el audio no se pueden trabar.
 */
function previasALaVez(): number {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency || 8) <= 4 ? 2 : 3;
}

/** Con ahorro de datos (el del navegador o el del sistema) no se baja ni se mueve nada: queda la captura. */
function ahorraDatos(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData === true) return true;
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-data: reduce)").matches;
}

/** Una vista previa en movimiento que un juego registra: una escena chica que muestra la acción del juego. */
export interface VistaPreviaJuego {
  /** El id del juego en el catálogo (`race`, `wheel`…). */
  game: string;
  /** Cuántos segundos corre desde su primer cuadro antes de volver a la captura. Sin dato, unos pocos. */
  segundos?: number;
  /**
   * Monta la vista previa en el marco: un canvas de 320 x 180 con la clase `sel-img`, dentro de la tarjeta, con la
   * captura escondida mientras corre. La misma regla del CSS que mide la captura lo mide a él: la tarjeta no crece y
   * la acción de elegir no se corre. El contrato no se negocia: sin audio, sin interacción (el toque cae en el botón
   * que elige, como siempre), sin tocar la elección ni el orden, y con lo propio del juego (código, texturas) bajado
   * recién adentro de `montar`: nada pesado viaja en la página ni se pide por una tarjeta fuera de vista.
   */
  montar(marco: HTMLCanvasElement): {
    /**
     * Si carga a demanda, se resuelve después de dibujar el primer cuadro. Hasta entonces queda la captura, y recién
     * desde ahí cuentan sus segundos.
     */
    listo?: Promise<void>;
    parar(): void;
    pausar(): void;
    reanudar(): void;
  };
}

/** Las vistas previas registradas por juego. Un juego que no está acá no tiene vista: queda su captura. */
const vistasPrevias = new Map<string, VistaPreviaJuego>();

/** Registra (o reemplaza) la vista previa de un juego. No monta nada por sí solo: el panel lo arma cuando la ve. */
export function registrarVistaPrevia(vista: VistaPreviaJuego): void {
  vistasPrevias.set(vista.game, vista);
}

/** Saca la vista previa de un juego: vuelve a quedar con su captura estática. */
export function quitarVistaPrevia(game: string): void {
  vistasPrevias.delete(game);
}

/** La vista previa de un juego, o nada: `null` es el de siempre, la captura. */
export const previaDe = (game: string): VistaPreviaJuego | null => vistasPrevias.get(game) ?? null;

/** Lo que una vista previa montada deja anotado, para pausarla, reanudarla y soltarla entera. */
interface Corriendo {
  control: ReturnType<VistaPreviaJuego["montar"]>;
  canvas: HTMLCanvasElement;
  capturas: HTMLImageElement[];
  vencer: number;
  /** Quieta, fuera de la vista o esperando su lugar: no se mueve y no cuenta entre las que se mueven. */
  pausada: boolean;
}

/** El armado vigente: su observador de vista, las vistas montadas y cómo soltar la escucha del movimiento reducido. */
let armada: { observar: IntersectionObserver | null; corriendo: Map<string, Corriendo>; soltarEscucha: () => void } | null = null;

/**
 * Suelta una vista corriendo: la para, saca la miniatura y deja la captura como estaba, sin estilo puesto a mano.
 * Si el juego falla al parar, la vista se suelta igual (la captura vuelve, que es lo que importa).
 */
function soltarVista(corriendo: Corriendo): void {
  window.clearTimeout(corriendo.vencer);
  try {
    corriendo.control.parar();
  } catch {
    /* la vista ya corrió: soltar la captura no puede fallar por ella */
  }
  corriendo.canvas.remove();
  for (const img of corriendo.capturas) {
    img.style.removeProperty("display");
    if (!img.getAttribute("style")) img.removeAttribute("style");
  }
}

/**
 * Para todas las vistas en movimiento y deja de mirar la vista: lo llama cerrar el panel, reabrirlo y cerrar la espera.
 * Sin vistas armadas no hace nada, y llamarlo dos veces no cuelga nada.
 */
export function pararVistasPrevias(): void {
  if (!armada) return;
  const { observar, corriendo, soltarEscucha } = armada;
  armada = null;
  observar?.disconnect();
  soltarEscucha();
  for (const vista of corriendo.values()) soltarVista(vista);
  corriendo.clear();
}

/**
 * Arma las vistas previas de un panel ya lleno: deja mirando la vista de cada tarjeta con vista registrada y monta la
 * miniatura recién cuando la tarjeta entra en vista (más de la mitad). Se mueven como mucho tres a la vez (dos en un
 * equipo justo), la tarjeta más visible primero, y las demás esperan su lugar con su captura. Al salir de la vista la
 * miniatura se pausa y deja su lugar, al volver se reanuda si hay lugar, y a los segundos de su primer cuadro se suelta
 * y la captura vuelve. Nada se baja ni se pide fuera de vista ni con ahorro de datos. Con movimiento reducido (como la
 * ruleta del panel) no hay nada en movimiento, y si se prende con el panel abierto todo se para. Sin la API de vista
 * (un navegador de pruebas), la captura estática se queda tal cual.
 */
export function armarVistasPrevias(panel: HTMLElement | null): void {
  // Re abrir el panel rehace la lista: lo que quedaba de la apertura anterior se suelta entero antes de mirar de nuevo.
  pararVistasPrevias();
  if (!panel || vistasPrevias.size === 0 || ahorraDatos()) return;
  // Movimiento reducido: nada en movimiento, igual que la ruleta del panel (matchMedia falta en el entorno de pruebas).
  const movimiento = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  if (movimiento?.matches) return;
  if (typeof IntersectionObserver === "undefined") return;
  const tope = previasALaVez();
  const corriendo = new Map<string, Corriendo>();
  // Una vista ya soltada por su tiempo (o que falló) no vuelve a montar: la vista previa es corta, una por apertura.
  const tocadas = new Set<string>();
  /** Lo último que avisó la vista de cada tarjeta mirada: cuánto se ve y su lugar en la grilla, para desempatar. */
  const vistas = new Map<string, { tarjeta: HTMLElement; hook: VistaPreviaJuego; parte: number; orden: number }>();
  // El movimiento reducido se escucha mientras haya vistas armadas: si se prende, se para todo y se suelta la escucha.
  const alCambiarMovimiento = (e: { matches: boolean }): void => {
    if (e.matches && armada === estado) pararVistasPrevias();
  };
  const estado = {
    observar: null as IntersectionObserver | null,
    corriendo,
    soltarEscucha: (): void => movimiento?.removeEventListener?.("change", alCambiarMovimiento),
  };
  const seMueven = (): number => [...corriendo.values()].filter((vista) => !vista.pausada).length;
  /** Suelta una vista que cumplió sus segundos o no pudo bajar, y le da su lugar a la que espera. */
  const terminar = (game: string, vista: Corriendo): void => {
    if (estado !== armada || corriendo.get(game) !== vista) return;
    soltarVista(vista);
    corriendo.delete(game);
    repartir();
  };
  const montarEn = (game: string, tarjeta: HTMLElement, hook: VistaPreviaJuego): void => {
    tocadas.add(game);
    const canvas = document.createElement("canvas");
    canvas.className = "sel-img previa-viva";
    canvas.width = 320;
    canvas.height = 180;
    canvas.setAttribute("aria-hidden", "true");
    const capturas = [...tarjeta.querySelectorAll<HTMLImageElement>("img")];
    const primera = capturas[0];
    if (primera) tarjeta.insertBefore(canvas, primera);
    else tarjeta.append(canvas);
    // Nunca una caja vacía durante la descarga: la captura ocupa su lugar hasta el primer cuadro.
    canvas.style.display = "none";
    let control: Corriendo["control"];
    try {
      control = hook.montar(canvas);
    } catch {
      // El juego no pudo armarse: la tarjeta vuelve a como estaba, con su captura a la vista, y no se reintenta.
      canvas.remove();
      return;
    }
    const vista: Corriendo = { control, canvas, capturas, vencer: 0, pausada: false };
    corriendo.set(game, vista);
    // Con el primer cuadro dibujado el canvas reemplaza a la captura, y recién ahí empiezan a contar sus segundos: una
    // descarga lenta no se come la vista previa.
    const mostrar = (): void => {
      canvas.style.removeProperty("display");
      for (const img of capturas) img.style.setProperty("display", "none");
      vista.vencer = window.setTimeout(() => terminar(game, vista), (hook.segundos ?? PREVIA_SEGUNDOS) * 1000);
    };
    if (!control.listo) {
      mostrar();
      return;
    }
    void control.listo.then(
      () => {
        if (estado === armada && corriendo.get(game) === vista) mostrar();
      },
      () => terminar(game, vista),
    );
  };
  /**
   * Reparte los lugares: lo que salió de la vista se pausa, y lo que está a la vista se mueve hasta el tope, la tarjeta
   * más visible primero (y entre dos iguales, la que va antes en la grilla). Lo que no entra espera quieto.
   */
  const repartir = (): void => {
    if (estado !== armada) return;
    for (const [game, vista] of corriendo) {
      if (vista.pausada || (vistas.get(game)?.parte ?? 0) >= PREVIA_EN_VISTA) continue;
      // Salir de la vista pausa. Sus segundos siguen corriendo, que es lo que la mantiene corta.
      vista.pausada = true;
      vista.control.pausar();
    }
    const candidatas = [...vistas]
      .filter(([game, v]) => v.parte >= PREVIA_EN_VISTA && (corriendo.get(game)?.pausada ?? !tocadas.has(game)))
      .sort(([, a], [, b]) => b.parte - a.parte || a.orden - b.orden);
    for (const [game, v] of candidatas) {
      if (seMueven() >= tope) return;
      const quieta = corriendo.get(game);
      if (quieta) {
        quieta.pausada = false;
        quieta.control.reanudar();
      } else montarEn(game, v.tarjeta, v.hook);
    }
  };
  const tarjetas = [...panel.querySelectorAll<HTMLElement>(".espera-juego-op[data-game].con-captura")];
  const observar = new IntersectionObserver(
    (entradas) => {
      // El armado se fue (el panel se cerró o se rehizo): lo que el observador viejo avise no cuenta.
      if (estado !== armada) return;
      for (const entrada of entradas) {
        const tarjeta = entrada.target as HTMLElement;
        const game = tarjeta.dataset.game ?? "";
        const hook = previaDe(game);
        if (!hook) continue;
        vistas.set(game, { tarjeta, hook, parte: entrada.isIntersecting ? entrada.intersectionRatio : 0, orden: tarjetas.indexOf(tarjeta) });
      }
      repartir();
    },
    // Además del umbral para entrar, dos más para saber cuál se ve más.
    { root: panel, threshold: [PREVIA_EN_VISTA, 0.8, 1] },
  );
  estado.observar = observar;
  for (const tarjeta of tarjetas) if (previaDe(tarjeta.dataset.game ?? "")) observar.observe(tarjeta);
  movimiento?.addEventListener?.("change", alCambiarMovimiento);
  // Recién con el observador listo es el armado válido: un aviso viejo que llegue antes no cuenta.
  armada = estado;
}

/** Las opciones de la lista de juegos: la captura del juego en su tema cuando hay (elige la lista el juego, y su
 * tarjeta se ve como la del selector de la página), y el juego sin captura queda como el botón de texto de siempre.
 * El elegido va marcado, la estrella avisa qué encaja con esta cantidad de gente y el que no encaja se ve apagado. */
export function opcionesHtml(juegos: OpcionDeJuego[]): string {
  return juegos
    .map((j) => {
      const imgs = tieneCaptura(j.game)
        ? capturasDe(j.game)
            .map(
              (src, k) =>
                `<img class="sel-img ${k ? "sel-cla" : "sel-osc"}" src="${src}" width="320" height="180" alt="" loading="lazy" decoding="async" />`,
            )
            .join("")
        : "";
      return (
        `<button type="button" class="espera-juego-op${imgs ? " con-captura" : ""}${j.encaja === false ? " no-encaja" : ""}" data-game="${esc(j.game)}" aria-pressed="${j.elegido}">` +
        imgs +
        `<span class="espera-juego-nombre">${j.recomendado ? `<i aria-hidden="true">★</i> ` : ""}${esc(j.nombre)}</span>` +
        (j.recomendado ? `<span class="sr-only">, ${esc(t("recBadge"))}</span>` : "") +
        // El que sirve no dice su tramo: va primero, con su estrella. El que no, hasta cuántas personas anda, y el lector de
        // pantalla también oye el tramo entero: si no, sonaba igual que uno que sirve.
        (j.rango
          ? j.limite
            ? `<small>${esc(j.limite)}</small><span class="sr-only">, ${esc(rangoConUnidad(j.rango))}</span>`
            : `<small class="sr-only">${esc(rangoConUnidad(j.rango))}</small>`
          : "") +
        `</button>`
      );
    })
    .join("");
}

/** Lo que se le da a la noche que todavía no existe, desde que se abre la espera: vencido, va el QR de este sorteo. */
const PLAZO_DE_LA_NOCHE_MS = 2_500;

/**
 * La noche de la espera (`juntos/`): si ya existe, y su enlace, el de la que está o el de la que se pide que nazca. El enlace
 * es null si acá va el de este sorteo: no se puede, o va atrasada y quien la escanea vería una cosa vieja. Nunca lanza.
 */
async function pedirLaNoche(): Promise<{ existe: boolean; enlace: Promise<string | null> }> {
  try {
    const m = await import("../juntos/sala");
    const pedido = m.pedirElEnlace(undefined, true);
    return { existe: m.enlaceDeLaNoche() !== null, enlace: pedido.then((e) => (m.vanAtrasados() ? null : e)) };
  } catch {
    return { existe: false, enlace: Promise.resolve(null) };
  }
}

/** Los premios en el orden en que salen y sin números: el mayor, al final. */
const premioALaVista = (f: Frozen): string => premiosEnLaEspera(f.prize, T[getLang()].losPremios);

/**
 * Abre la espera en grande. `segundos` es la misma cuenta del botón de sortear.
 * Devuelve si la abrió: con el número ya nacido, o con una abierta, no.
 */
export function mostrarEspera(segundos: () => number, sorteo: Sorteo): boolean {
  const f = app.frozen;
  if (!f || app.drawn || abierta || segundos() <= 0) return false;
  // Con la cara nueva cada tarjeta del panel de Cambiar se queda con su foto en 3D: la vista que se mueve es el dibujo plano de antes.
  if (import.meta.env.VITE_MUNDO !== "1") registrarVistasPrevias();
  // Todavía no hay ganadores: con la cantidad elegida alcanza para saber si la lista sellada es un orden.
  const orden = esOrdenDeTurnos(f, f.names.length, sorteo.premios());
  // Un Amigo secreto, con lo sellado si ya está: el orden que va a salir es el reparto entero (issue #99).
  const amigo = esAmigoSecreto(f, f.names.length, f.numWinners ?? sorteo.premios());
  // El Sorteo #N: el de la v2, o la sala de un evento de la v3 (falta hasta que la red la dice).
  const numero = numeroALaVista(f);
  const claveDelCartel = orden ? "espStickerOrden" : amigo ? "espStickerAmigo" : "espSticker";
  // Un orden de turnos y un Amigo secreto no tienen quién gane: el pie y la línea de Nadie elige no hablan de ganar.
  const sinGanador = orden || amigo;
  const back = document.createElement("div");
  back.className = "espera";
  back.setAttribute("role", "dialog");
  back.setAttribute("aria-modal", "true");
  back.setAttribute("aria-label", t(claveDelCartel));
  back.tabIndex = -1;
  // El QR del espectador, solo en un sorteo real: la demo, el ensayo y el stand no comparten número ni lista
  // (el faro del stand no comparte semilla), y el comprobante de un ensayo no se puede comprobar. En un Amigo secreto
  // tampoco: el celular que lo escanea mostraría el orden, y el orden es el reparto.
  const conEspectador = !sinGrabar() && !amigo;
  // En un Amigo secreto no se juega nada: sin el juego de la barra ni el panel para cambiarlo.
  const juegos = amigo ? [] : sorteo.juegos();
  back.innerHTML =
    `<div class="espera-top">` +
    `<span class="sticker">${esc(t(claveDelCartel))}</span>` +
    // El nombre del evento, si se le puso uno (#854).
    (elNombreDelEvento(f) ? `<b class="espera-evento">${esc(elNombreDelEvento(f))}</b>` : "") +
    // En Prueba, la sala entera ve en qué modo está el sorteo; en Oficial, nada.
    (hayModoOficial && network.name === "testnet" ? `<span class="espera-prueba">${esc(t("netTest"))}</span>` : "") +
    `<div class="espera-top-acc">${juegoHtml(juegos, "barra")}<button class="ghost" type="button" data-volver data-ico="volver" data-i-aria="espVolver" aria-label="${esc(t("espVolver"))}"><span class="espera-volver-largo" data-i="espVolver">${esc(t("espVolver"))}</span><span class="espera-volver-corto" data-i="espVolverCorto">${esc(t("espVolverCorto"))}</span></button></div>` +
    `</div>` +
    // En la práctica también se ve que no se graba, como en el estadio (ensayo.ts).
    (enEnsayo() || document.body.dataset.demo === "1" ? `<p class="espera-ensayo">${esc(t("ensEstadio"))}</p>` : "") +
    (f.prize
      ? orden
        ? `<p class="espera-premio">${esc(t("cortinaSeOrden"))}</p>`
        : `<p class="espera-premio">${esc(t("cortinaSe"))} <b>${esc(premioALaVista(f))}</b></p>`
      : "") +
    // Lo que falta, con palabras y sin reloj (`claveDeLaEspera`): lo escribe el tic de más abajo.
    `<div class="espera-reloj"></div>` +
    // Lo que pasa cuando nace el número: la línea de la cortina, la acción grande o el error. Va pegado a la frase de
    // la espera: con el QR en el medio, al nacer el número el QR subía a su lugar.
    `<div class="espera-sigue" hidden></div>` +
    // Los números públicos que van naciendo mientras se espera, con el contador de faltantes (issue #79, en freeze.ts).
    `<div class="espera-feed" hidden></div>` +
    // El QR del espectador (ui/espectador.ts): quien lo escanea ve la misma cuenta y el mismo show. Lleva solo el
    // enlace corto, que llega aparte (enlace-corto.ts): hasta entonces dice que se está preparando.
    (conEspectador ? figuraDelQrHtml() : "") +
    // La presentación de la lista sellada durante la cuenta (issue #78, games-teaser.ts): los nombres de las cintas, de a una tarjeta por persona.
    `<div class="espera-teaser-caja"></div>` +
    `<div class="espera-nombres">${cintas(f.names)}</div>` +
    // Sin sello (la red no dejó sellar) no dice "sellada": la sala lo lee desde el fondo y no debe creer que se puede comprobar.
    // A la vista, el candado y cuántos (espera y ficha.css): la frase la lee el lector de pantalla.
    `<p class="espera-pie"${sinSelloAhora(f) ? "" : ` data-ico="candado" data-n="${f.names.length}"`}>${esc(
      sinGanador ? pieSinGanador(getLang(), f.names.length, sinSelloAhora(f)) : pieDeLaEspera(getLang(), f.names.length, sinSelloAhora(f)),
    )}</p>` +
    // Desde el 20 de noviembre de 2026 la sala no la ve (el CSS la esconde): lo dice el pie, y una frase de confianza
    // por pantalla alcanza. Queda en el código para que su lugar y su texto sigan siendo los del celular de quien mira.
    `<p class="espera-nadie">${esc(t(sinGanador ? "espNadieSinGanador" : "espNadie"))}</p>` +
    // El número del sorteo, para las fotos de la sala: si después aparece otro sello, todos tienen el del bueno. Solo el
    // número, sin pedir que lo anoten: se lee igual desde el fondo y sale en las fotos.
    (numero !== undefined ? `<p class="espera-id mono">${esc(t("waitIdPagina").replace("{n}", String(numero)))}</p>` : "") +
    // El juego, para la sala y para quien organiza: el selector queda detrás de esta capa.
    juegoHtml(juegos, "flujo") +
    panelDeJuegosHtml(juegos, f.names.length);
  document.body.appendChild(back);
  // El logo de la comunidad, arriba a la izquierda y grande: es la apertura, y nadie compite todavía (logo-sorteo.ts).
  // Cuando ya se dibujó, la capa vuelve a medir: el relleno de arriba cuenta con la barra que creció (logo.css).
  const logo = piezaEnGrande("espera", () => void (back.isConnected && ajusta()));
  if (logo) back.querySelector(".espera-top")?.prepend(logo);
  vestirCaras(back.querySelector(".espera-nombres"), () => paraMostrar(f.names));
  // El viaje en micro (`?espera=micro`, #773) va detrás de esta capa. Con otra versión de la espera, o sin ninguna, nada.
  vestirEspera(back, () => ({ ronda: f.round, nombres: paraMostrar(f.names), equipos: nombresDeLosEquipos(), premio: f.prize, logo: logoDelMicro(), compas }));
  /** Salió el QR de este sorteo: queda hasta que se sortea. La sala ya lo está escaneando, y el de la noche va en el que sigue. */
  let quedaElDelSorteo = false;
  /** El plazo de la noche que todavía no existe: se cuenta una sola vez, desde el primer QR que se pide. */
  let plazoDeLaNoche: Promise<null> | null = null;
  /** El enlace de la noche que la sala ya está escaneando. Con él a la vista el plazo no corre: vencido, le ganaría siempre. */
  let nocheALaVista: string | null = null;
  /**
   * El QR del espectador (`espectador-enlace.ts`), con lo de ahora: el juego, el ritmo y, si ya está sellado en
   * Stellar, la red y el número del sorteo. Se rearma si cambia el juego desde la espera o si el sello entra tarde.
   */
  const armarQr = (): void => {
    if (!conEspectador || !app.frozen || !back.isConnected) return;
    // El enlace de la noche (`juntos/`): un solo QR para todo el evento. Si no se puede (sin sello todavía, una campaña, el
    // servicio no contesta), el de este sorteo, como siempre.
    if (quedaElDelSorteo || app.frozen.raffleId === undefined || sinSelloAhora(app.frozen)) {
      void armarQrDelSorteo();
      return;
    }
    const plazo = (plazoDeLaNoche ??= new Promise<null>((r) => window.setTimeout(r, PLAZO_DE_LA_NOCHE_MS, null)));
    const pedida = pedirLaNoche();
    void (nocheALaVista ? pedida : Promise.race([pedida, plazo])).then(async (noche) => {
      if (!back.isConnected) return;
      if (noche?.existe) {
        const enlace = await noche.enlace;
        if (enlace !== null && (await ponerQrEnLaEspera(back, enlace))) {
          nocheALaVista = enlace;
          ajusta();
        } else if (back.isConnected && nocheALaVista) {
          // Se atrasó con su QR a la vista: queda hasta tener el de este sorteo. Si no sale (sin red), sigue el de la noche.
          const nuevo = await armarQrDelSorteo(null, true);
          if (nuevo && nuevo !== nocheALaVista) quedaElDelSorteo = true;
        } else if (back.isConnected) {
          // Ya venía atrasada al abrir. Si el de este sorteo tampoco sale, se prueba otra vez cuando la noche se pone al día.
          if (await armarQrDelSorteo()) quedaElDelSorteo = true;
        }
        return;
      }
      // La primera de la noche: el de este sorteo se prepara a la vez, y va la noche solo si llega dentro del plazo.
      const turno = Promise.race([pedida.then((n) => n.enlace), plazo]).then(async (enlace) => {
        if (quedaElDelSorteo || !back.isConnected) return quedaElDelSorteo;
        if (enlace !== null && (await ponerQrEnLaEspera(back, enlace))) {
          nocheALaVista = enlace;
          ajusta();
          return false;
        }
        quedaElDelSorteo = true;
        // La de la noche no se pudo dibujar y ya se había quedado con el lugar: se vuelve a pedir el de este sorteo.
        if (enlace !== null) void armarQrDelSorteo();
        return true;
      });
      void armarQrDelSorteo(turno);
    });
  };
  /** El QR de este sorteo. Con `queda`, el que está a la vista sigue hasta tener el nuevo. Devuelve el que quedó dibujado. */
  const armarQrDelSorteo = async (turno: Promise<boolean> | null = null, queda = false): Promise<string | null> => {
    if (!app.frozen) return null;
    // El sello todavía se está reintentando: si entra, la sala va a esperar lo grabado, y un enlace sin el número del
    // sorteo dejaría al celular adelantarse. Hasta saberlo, no hay QR (`alSello` lo arma cuando entra).
    if (sinSelloAhora(app.frozen)) {
      esconderQrDeEspectador(back);
      return null;
    }
    const datos = datosDeLaEspera(app.frozen, {
      juego: app.game,
      ritmo: currentPace(),
      premios: sorteo.premios(),
      red: network.name,
      contrato: network.contractId,
      equipo: nombreDelEquipo,
      personaje: losElegidosDe(app.frozen.names),
      personas: etiquetasSonDePersonas(),
      // Una campaña muestra todos sus premios en un solo show (`draw.ts`, deCampana), y un sorteo con todos en un juego también
      // (`como-salen.ts`): el celular hace lo mismo.
      unShow: app.frozen.enUnJuego === true || sorteoDeCampana(app.frozen.raffleId, app.frozen.listHash),
      // La misma espera animada en el celular que en la sala.
      espera: esperaElegida(),
    });
    // Sin el número del sorteo en Stellar no hay QR: el celular no sabría cuándo la sala lo lanza (coronaría antes) ni
    // con qué comparar la lista del enlace.
    if (!datos) {
      esconderQrDeEspectador(back);
      return null;
    }
    // Con el QR ya visto, un cambio de juego o de duración se publica en el mismo enlace si se puede, o en uno nuevo
    // (`armarQrDeEspectador`). La sala lo anota (`espectadores-de-la-sala.ts`) y graba después de su final: algún
    // celular puede seguir con el juego de antes.
    const corto = await armarQrDeEspectador(back, datos, app.frozen, turno, queda);
    // El QR llega después de medir la espera y ocupa más que la línea de preparando: se vuelve a medir para que entre.
    if (back.isConnected) ajusta();
    return corto;
  };
  armarQr();
  const alMudar = (): void => {
    // El de este sorteo también queda si salió con Probar de nuevo.
    const qr = back.querySelector<HTMLElement>(".espera-qr")?.dataset;
    if (qr?.estado === "listo" && qr.enlace !== nocheALaVista) quedaElDelSorteo = true;
    if (!quedaElDelSorteo) armarQr();
  };
  /**
   * La presentación de la lista sellada durante la cuenta (issue #78): una
   * tarjeta por persona, con el gancho visual del juego elegido. Sale solo de
   * la lista sellada (`f.names`, con su orden, ya lista para mostrar como las
   * cintas): nada del resultado, que todavía no existe, y nada que cambie la
   * selección. Muere con la capa; si el juego cambia en medio de la cuenta, se
   * rearma con el gancho del juego nuevo.
   */
  const armarTeaser = (): void => {
    if (!back.isConnected || !app.frozen || amigo) return;
    // El juego elegido, de la misma fuente que pintarNombre: lo que muestra la sala.
    const elegido = sorteo.juegos().find((j) => j.elegido)?.game ?? app.game;
    presentarTeaser(back.querySelector<HTMLElement>(".espera-teaser-caja"), elegido, paraMostrar(app.frozen.names));
  };
  armarTeaser();
  // Que entre en la pantalla: ahora, cuando cambia el tamaño (un proyector que se conecta, un zoom) y cuando llegan las letras.
  const ajusta = (): void => ajustar(back);
  ajusta();
  // Un cambio de tamaño también rehace la presentación: un celular que se gira pasa de 2 tarjetas a más. Si lo armado ya es
  // lo que toca para ese ancho, `presentarTeaser` no hace nada.
  const alRedimensionar = (): void => {
    armarTeaser();
    ajusta();
  };
  addEventListener("resize", alRedimensionar);
  void document.fonts?.ready.then(() => back.isConnected && ajusta());

  const sticker = back.querySelector<HTMLElement>(".sticker");
  const reloj = back.querySelector<HTMLElement>(".espera-reloj");
  const sigue = back.querySelector<HTMLElement>(".espera-sigue");
  const volver = back.querySelector<HTMLButtonElement>("[data-volver]");
  const filasJuego = [...back.querySelectorAll<HTMLElement>(".espera-juego")];
  const botonesJuego = [...back.querySelectorAll<HTMLButtonElement>("[data-juego]")];
  const panel = back.querySelector<HTMLElement>(".espera-juegos");
  /** El botón que se ve ahora: de las dos filas, el CSS muestra una. */
  const botonJuego = (): HTMLButtonElement | undefined => botonesJuego.find((b) => b.offsetParent !== null) ?? botonesJuego[0];
  let fase: Fase = "cuenta";
  // La calcomanía dice Ya se puede sortear solo cuando de verdad hay que tocar Lanzar (la billetera propia). Mientras el
  // sorteo arranca solo o falla sigue con lo de la cuenta: unos segundos antes de que nazca el número sería falso.
  let listo = false;
  let timer = 0;
  let ultimoTic = -1;

  // El cartel y la línea no vienen del markup: se traducen también con la espera abierta.
  const premioLinea = back.querySelector<HTMLElement>(".espera-premio");
  onLangChange(() => {
    if (!back.isConnected) return;
    const clave = listo ? "espStickerYa" : claveDelCartel;
    if (sticker) sticker.textContent = t(clave);
    back.setAttribute("aria-label", t(clave));
    if (premioLinea) premioLinea.innerHTML = orden ? esc(t("cortinaSeOrden")) : `${esc(t("cortinaSe"))} <b>${esc(premioALaVista(f))}</b>`;
  });

  /**
   * Cierra la espera. `alShow`: el show ya la tapa y se queda con la pantalla
   * completa, que se suelta al cerrar el resultado en grande. Si no, se suelta la
   * pantalla completa, y el foco vuelve a la página: al botón de sortear si ya se
   * puede, y si no, al que abrió la espera.
   */
  const cerrar = (alShow = false): void => {
    window.clearInterval(timer);
    pararAzar();
    pararPase();
    // La espera se cierra entera (el panel va con ella): también sus vistas previas (issue #116).
    pararVistasPrevias();
    removeEventListener("resize", alRedimensionar);
    removeEventListener("resize", medirBarra);
    removeEventListener("keydown", tecla);
    document.removeEventListener("tinkazo:error", alError);
    document.removeEventListener(NUMERO_TARDA, alTardar);
    document.removeEventListener("tinkazo:sello", alSello);
    document.removeEventListener("tinkazo:cambio-con-qr", alCambiar);
    document.removeEventListener("tinkazo:ritmo", alCambiar);
    document.removeEventListener("tinkazo:juntos-enlace", alMudar);
    document.removeEventListener("tinkazo:juntos-aviso", alMudar);
    back.remove();
    document.dispatchEvent(new Event("tinkazo:destapar"));
    if (abierta === yo) abierta = null;
    if (alShow) return;
    soltarPantallaCompleta();
    const draw = document.getElementById("btn-draw") as HTMLButtonElement | null;
    const volverA = draw && !draw.disabled ? draw : document.getElementById("btn-espera");
    if (volverA && volverA.offsetParent !== null) volverA.focus({ preventScroll: true });
    // Con la pantalla del mundo esos dos siguen en la página, escondidos: el que se ve y los toca es su tecla.
    else enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
  };
  /** La persona se fue de la vista grande (Escape, "Volver a la página", salir de la pantalla completa): no se le vuelve a forzar. */
  const salir = (): void => {
    rechazarGrande();
    cerrar();
  };

  /* -------------------------------------------------------- elegir otro juego */
  const juegosAbiertos = (): boolean => !!panel && !panel.hidden;
  const pintarNombre = (): void => {
    const actual = sorteo.juegos().find((j) => j.elegido);
    if (!actual) return;
    for (const el of back.querySelectorAll<HTMLElement>(".espera-juego-n b")) el.textContent = actual.nombre;
    // El enlace del espectador lleva el juego: si cambió desde la espera, el QR se rearma con el nuevo.
    armarQr();
  };
  /**
   * El alto de la barra de Sorprendeme y Listo, que va pegada abajo. Lo que se lleva a la vista (la tarjeta donde cae la
   * ruleta, el foco con Tab) no puede quedar debajo de ella: `scroll-padding-bottom` del panel lo toma de acá.
   */
  const medirBarra = (): void => {
    const barra = panel?.querySelector<HTMLElement>(".espera-juegos-acc");
    if (panel && barra && !panel.hidden) panel.style.setProperty("--barra", `${barra.offsetHeight + 8}px`);
  };
  // Con otro tamaño de pantalla (un proyector que se conecta, un zoom) la barra puede pasar a dos renglones.
  addEventListener("resize", medirBarra);
  /** Los juegos que cuentan tantos premios como se sortean, la misma regla del selector (`cabenLosPremios`), con su tramo de gente. */
  const catalogoDeAzar = (): JuegoAzar[] => {
    const premios = sorteo.premios();
    return sorteo
      .juegos()
      // Una edición no sale nunca sola: se la elige.
      .filter((j) => !esEdicion(j.game) && cabenLosPremios(j.game as Game, premios))
      .map((j) => ({ game: j.game, rango: RANGOS[j.game as Game] ?? {} }));
  };
  const personasAhora = (): number => app.frozen?.names.length ?? 0;
  const abrirJuegos = (): void => {
    const lista = panel?.querySelector<HTMLElement>(".espera-juegos-lista");
    if (!panel || !lista) return;
    lista.innerHTML = opcionesHtml(sorteo.juegos());
    panel.hidden = false;
    // Las vistas previas en movimiento vuelven a armarse cada vez que el panel abre (issue #116).
    armarVistasPrevias(panel);
    // El pase de inactividad vuelve a armarse cada vez que el panel abre.
    armarPase();
    // Sorprendeme solo se ofrece si hay a dónde ir. Con más de doscientas personas no cabe ningún juego, y con uno solo la
    // luz se quedaría quieta en la misma tarjeta: en los dos casos el botón no haría nada.
    const sorprender = panel.querySelector<HTMLElement>("[data-azar]");
    if (sorprender) sorprender.hidden = posiblesDe(catalogoDeAzar(), personasAhora()).length < 2;
    medirBarra();
    // El pase de inactividad vuelve a armarse cada vez que el panel abre.
    armarPase();
    for (const b of botonesJuego) b.setAttribute("aria-expanded", "true");
    const elegida = lista.querySelector<HTMLElement>('[aria-pressed="true"]');
    (elegida ?? lista.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    // Al volver a abrirlo, el juego elegido tiene que verse. Si la lista se recorre por dentro (un celular, un zoom) y el elegido
    // queda abajo, se lo lleva a la vista lo justo: `scroll-padding-bottom` evita que quede debajo de la barra.
    if (elegida && panel.scrollHeight > panel.clientHeight + 1) elegida.scrollIntoView?.({ block: "nearest" });
  };
  const cerrarJuegos = (devolverFoco = true): void => {
    if (!panel || panel.hidden) return;
    pararAzar();
    pararPase();
    // Las vistas previas en movimiento se sueltan con el panel: nada del juego queda corriendo detrás (issue #116).
    pararVistasPrevias();
    panel.hidden = true;
    for (const b of botonesJuego) b.setAttribute("aria-expanded", "false");
    if (devolverFoco) botonJuego()?.focus({ preventScroll: true });
  };
  // El juego o la duración cambiaron desde la página (la duración del selector): el nombre y el QR se rehacen.
  const alCambiar = (): void => {
    if (back.isConnected && fase === "cuenta") {
      pintarNombre();
      // Con otro juego en el show, la presentación presenta con el gancho del juego nuevo.
      armarTeaser();
      // Un juego sin captura deja las tarjetas sin imagen, y uno con captura las vuelve a alzar: se vuelve a medir que entre.
      ajusta();
    }
  };
  document.addEventListener("tinkazo:cambio-con-qr", alCambiar);
  document.addEventListener("tinkazo:ritmo", alCambiar);
  document.addEventListener("tinkazo:juntos-enlace", alMudar);
  // La noche se atrasó con la espera abierta (`CAMBIO_EL_AVISO`, sin bajar `juntos/` por el nombre): pasa al QR de este sorteo.
  document.addEventListener("tinkazo:juntos-aviso", alMudar);

  /* ------------------------------------------------------------- el azar */
  /** El temporizador de la ruleta, y si está corriendo: un toque más no la arranca de nuevo, y cerrarla la para. */
  let tAzar = 0;
  let azarCorriendo = false;
  /** Deja el panel como estaba antes de girar: sin la marca de giro ni la de llegada, y con el botón disponible. */
  const pararAzar = (): void => {
    if (tAzar) window.clearTimeout(tAzar);
    tAzar = 0;
    azarCorriendo = false;
    panel?.classList.remove("girando");
    for (const tarjeta of panel?.querySelectorAll<HTMLElement>(".espera-juego-op") ?? []) {
      delete tarjeta.dataset.enJuego;
      tarjeta.classList.remove("azar-quedo");
    }
    panel?.querySelector("[data-azar]")?.removeAttribute("aria-disabled");
  };
  /** La semilla del toque: nada de `Math.random` (el navegador trae criptografía de verdad, y es un número entero). */
  const semillaAzar = (): number => {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] ?? 0;
  };
  /** El toque en Sorprendeme: elige con `azar.ts` y recorre las tarjetas. Al quedar, elige como si la hubieran tocado. */
  const alAzar = (): void => {
    if (azarCorriendo || !panel) return;
    // La ruleta manda: si el pase estaba corriendo, se corta y no se rearma hasta que ella termina.
    pararPase();
    // Las tarjetas se ordenan por su lugar en la grilla: la luz da la vuelta (arriba de izquierda a derecha, abajo de
    // derecha a izquierda) y no salta de una punta a la otra. Solo cambia el camino: el elegido sale parejo igual.
    const lista = panel.querySelector<HTMLElement>(".espera-juegos-lista");
    const tarjetas = lista ? [...lista.querySelectorAll<HTMLElement>("[data-game]")] : [];
    const tarjetaDe = (game: string | undefined): HTMLElement | null => tarjetas.find((tarjeta) => tarjeta.dataset.game === game) ?? null;
    const caja = lista?.getBoundingClientRect();
    const centro = caja ? { x: caja.left + caja.width / 2, y: caja.top + caja.height / 2 } : { x: 0, y: 0 };
    const catalogo = enRueda(catalogoDeAzar(), (j) => {
      const r = tarjetaDe(j.game)?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : centro;
    }, centro);
    const posibles = posiblesDe(catalogo, personasAhora());
    if (posibles.length < 2) return;
    // El juego que ya estaba elegido no sale: caer en el mismo es como si no hubiera pasado nada.
    const azar = elegirAlAzar(catalogo, personasAhora(), semillaAzar(), sorteo.juegos().find((j) => j.elegido)?.game);
    if (!azar.elegido) return;
    const elegido = azar.elegido;
    const tarjetaElegida = tarjetaDe(elegido.game);
    const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Una lista que se recorre por dentro no muestra todas las tarjetas. Con lugar para dos filas y media o más (un celular
    // parado) la ruleta corre y la lista sigue a la luz, y la barra de abajo no la tapa (`scroll-padding-bottom`). Con menos
    // (un celular acostado, un zoom de 200 %) la luz pasaría por tarjetas que no se ven y la lista temblaría a cada paso: ahí
    // no hay ruleta, solo la marca de dónde quedó. La media fila de más es el título y la leyenda, que ocupan el alto de
    // arriba hasta que la lista se recorre.
    const seRecorre = panel.scrollHeight > panel.clientHeight + 1;
    const lugarParaTarjetas = panel.clientHeight - (panel.querySelector<HTMLElement>(".espera-juegos-acc")?.offsetHeight ?? 0);
    const pocoLugar = seRecorre && lugarParaTarjetas < 2.5 * (tarjetas[0]?.offsetHeight ?? 0);
    const sinRuleta = sinMovimiento || !tarjetas.length || pocoLugar;
    azarCorriendo = true;
    panel.querySelector("[data-azar]")?.setAttribute("aria-disabled", "true");

    /**
     * Cae en el elegido. Se elige ya, para que si el número nace ahora el show cuente el juego que la sala está viendo, y
     * la tarjeta se queda marcada un rato (`QUEDA_MS`) antes de cerrar el panel: la sala lo lee desde el fondo.
     */
    const llegar = (): void => {
      sorteo.elegirJuego(elegido.game);
      pintarNombre();
      if (!tarjetaElegida) {
        cerrarJuegos();
        return;
      }
      for (const tarjeta of tarjetas) tarjeta.setAttribute("aria-pressed", String(tarjeta === tarjetaElegida));
      tarjetaElegida.classList.add("azar-quedo");
      // Si la lista se recorre, la lleva al medio de lo que se ve: con `scroll-padding-bottom` no queda debajo de la barra.
      if (seRecorre) tarjetaElegida.scrollIntoView?.({ block: "center", behavior: sinMovimiento ? "auto" : "smooth" });
      tAzar = window.setTimeout(() => cerrarJuegos(), QUEDA_MS);
    };
    if (sinRuleta) {
      llegar();
      return;
    }

    // Mientras gira, brilla una sola tarjeta: la que estaba elegida de partida se apaga. Las que no pueden salir se ven
    // apagadas, y el botón avisa que ya está en marcha.
    for (const tarjeta of tarjetas) {
      tarjeta.setAttribute("aria-pressed", "false");
      if (posibles.some((j) => j.game === tarjeta.dataset.game)) tarjeta.dataset.enJuego = "1";
    }
    panel.classList.add("girando");
    let marcada: HTMLElement | null = null;
    const paso = (i: number): void => {
      const pasoDe = azar.recorrido[i];
      if (!pasoDe) {
        llegar();
        return;
      }
      if (marcada) marcada.setAttribute("aria-pressed", "false");
      marcada = tarjetaDe(catalogo[pasoDe.indice]?.game);
      // El resaltado es el mismo estilo de la tarjeta elegida (el CSS de `aria-pressed`). Si la lista se recorre, la lleva a
      // la vista lo justo, sin quedar debajo de la barra.
      marcada?.setAttribute("aria-pressed", "true");
      if (seRecorre) marcada?.scrollIntoView?.({ block: "nearest" });
      // En el último paso la luz cae y se queda: de ahí en adelante manda la marca de llegada.
      if (i + 1 >= azar.recorrido.length) {
        llegar();
        return;
      }
      tAzar = window.setTimeout(() => paso(i + 1), pasoDe.pausa);
    };
    paso(0);
  };
  for (const b of botonesJuego) b.addEventListener("click", () => (juegosAbiertos() ? cerrarJuegos() : abrirJuegos()));
  panel?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-game], [data-juegos-listo], [data-azar]");
    if (!b) return;
    if (b.dataset.azar !== undefined) {
      alAzar();
      return;
    }
    if (b.dataset.game) {
      // Mientras la ruleta corre, un toque en una tarjeta no corta el recorrido.
      if (azarCorriendo) return;
      sorteo.elegirJuego(b.dataset.game);
      pintarNombre();
    }
    cerrarJuegos();
  });

  /* ------------------------------------------------------------- el pase */
  /**
   * El pase de tarjetas cuando nadie toca el panel (~6 s de inactividad): una sola vuelta de menos de 5 s en total (`espera-pase.ts`),
   * en la que cada una pasa un poco adelante y vuelve a su lugar. Terminada la vuelta, el panel queda quieto y sin marcas hasta el
   * próximo toque o movimiento, que corta lo que haya y rearma la espera. Ninguna tarjeta se apaga ni se achica: en
   * Mostrar en grande, frente a la sala, la tarjeta que se apagaba se leía como un juego que no encaja, y la vuelta sin
   * fin, como la ruleta de Sorprendeme andando sola. Es decoración de atención: no toca `aria-pressed` (esa es la
   * elección de verdad) ni decide nada del sorteo, y con la ruleta de Al azar corriendo no arranca — la de ella manda.
   */
  const PASE_TRAS = 6000;
  let tPase = 0;
  let tPasePaso = 0;
  const tarjetasPase = (): HTMLElement[] => (panel ? [...panel.querySelectorAll<HTMLElement>("[data-game]")] : []);
  /** Corta el pase: sin temporizadores colgados ni marcas puestas. */
  const pararPase = (): void => {
    if (tPase) window.clearTimeout(tPase);
    if (tPasePaso) window.clearTimeout(tPasePaso);
    tPase = 0;
    tPasePaso = 0;
    panel?.classList.remove("pase");
    for (const t of tarjetasPase()) t.classList.remove("pase-viva");
  };
  /**
   * Un paso de la vuelta: la tarjeta `i` adelante y las demás en su lugar. Pasada la última, la vuelta termina: esa
   * tarjeta vuelve con la transición del CSS, el panel suelta la marca y no queda nada armado hasta el próximo toque.
   */
  const pasoPase = (i: number): void => {
    const tarjetas = tarjetasPase();
    for (const t of tarjetas) t.classList.remove("pase-viva");
    const viva = tarjetas[i];
    if (!viva) {
      tPasePaso = window.setTimeout(() => {
        tPasePaso = 0;
        panel?.classList.remove("pase");
      }, PASE_SALIDA_MS);
      return;
    }
    viva.classList.add("pase-viva");
    tPasePaso = window.setTimeout(() => pasoPase(i + 1), pasoDelPase(tarjetas.length));
  };
  const entrarEnPase = (): void => {
    tPase = 0;
    if (!panel || panel.hidden || azarCorriendo || tarjetasPase().length < 2) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    panel.classList.add("pase");
    pasoPase(0);
  };
  /** Rearma la espera del pase: solo con el panel abierto y sin ruleta corriendo. */
  const armarPase = (): void => {
    if (tPase) window.clearTimeout(tPase);
    tPase = 0;
    // Apagado (estilos-atencion.ts, ATENCION_PRENDIDA): ni el panel quieto ni un toque lo arman.
    if (!atencionPrendida("pase")) return;
    if (azarCorriendo || !panel || panel.hidden) return;
    tPase = window.setTimeout(entrarEnPase, PASE_TRAS);
  };
  // Un toque o movimiento dentro del panel corta el pase y rearma la espera. Con el pase apagado, el panel ni escucha.
  const alToqueEnPanel = (): void => {
    pararPase();
    armarPase();
  };
  if (atencionPrendida("pase")) {
    for (const tipo of ["pointermove", "pointerdown", "keydown", "wheel", "click", "focusin"] as const)
      panel?.addEventListener(tipo, alToqueEnPanel, { passive: true });
  }

  const tecla = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    // Con la lista de juegos abierta, Escape la cierra a ella y no a la espera.
    if (juegosAbiertos()) cerrarJuegos();
    else salir();
  };
  // Con la pantalla completa, Escape la suelta el navegador y la página no se
  // entera de la tecla. Hasta el 13 de noviembre de 2026 salir de ella cerraba la
  // espera y la marcaba como rechazada, y el sorteo ya no arrancaba solo. Pero la
  // pantalla completa también la suelta Windows al cambiar de proyector, sin que
  // nadie lo pida: ahora la espera se queda arriba como capa. La cierran un
  // segundo Escape y "Volver a la página".
  addEventListener("keydown", tecla);
  volver?.addEventListener("click", salir);

  /** Pasa a otra fase: la frase de la espera deja su lugar a lo que sigue, con el mismo alto (los nombres no saltan). */
  const pasar = (a: Fase, html: string): void => {
    fase = a;
    if (a === "lanzar") {
      listo = true;
      if (sticker) sticker.textContent = t("espStickerYa");
      back.setAttribute("aria-label", t("espStickerYa"));
    }
    // El juego ya no se cambia: el sorteo arranca (o falló, y se reintenta con el que estaba).
    if (a === "sorteando" || a === "fallo") {
      cerrarJuegos(false);
      for (const fila of filasJuego) fila.hidden = true;
    }
    if (!sigue) return;
    if (reloj && !reloj.hidden) {
      sigue.style.minHeight = `${reloj.offsetHeight}px`;
      reloj.hidden = true;
      // Con el número en camino, la fila de números que nacen y su contador dejan su lugar.
      back.querySelector<HTMLElement>(".espera-feed")?.setAttribute("hidden", "");
    }
    sigue.innerHTML = html;
    sigue.hidden = false;
    // Lo que ocupa el lugar de la cuenta (el motivo de un error, con su botón) puede ser más alto que ella.
    ajusta();
  };

  /** La línea de mientras llega el número, con sus puntos. Sin texto, la de la cortina del sorteo. La que cuenta por qué tarda es larga: va más chica, para que entre con el QR. */
  const mientrasLlega = (texto?: string): string =>
    `<p class="cortina-t${texto ? " larga" : ""}" role="status">${esc(texto || t("cortinaNumero"))}</p>` + puntosDeEspera(juegoQueSeJuega(app.game, app.frozen?.names.length ?? 0, sorteo.premios()));

  /** Lo que se ve mientras llega el número: lo mismo que la cortina del sorteo. La grabación va aparte y no se espera. */
  const sortear = (): void => {
    pasar("sorteando", mientrasLlega());
    // También en la demo: cuando ella va a lanzarlo, ve que ya está en marcha y no sortea dos veces (`draw.ts`).
    sorteo.sortear();
  };

  /** Una sola acción, grande: lanzar el sorteo o reintentarlo. Con el foco, para seguir con Enter. */
  const accion = (a: Fase, texto: string, boton: string, hacer = sortear, segunda?: AccionError): void => {
    pasar(a, `<p class="espera-motivo" role="${a === "fallo" ? "alert" : "status"}">${esc(texto)}</p><button class="primary espera-accion" type="button">${esc(boton)}</button>${segunda ? `<button class="ghost mini espera-accion-2" type="button">${esc(segunda.texto)}</button>` : ""}`);
    const b = sigue?.querySelector<HTMLButtonElement>(".espera-accion");
    // La segunda salida deja anotado el cambio y sigue por el mismo camino que la principal.
    if (segunda) {
      sigue?.querySelector<HTMLButtonElement>(".espera-accion-2")?.addEventListener("click", () => {
        segunda.ejecutar();
        hacer();
      });
    }
    b?.addEventListener("click", hacer);
    b?.focus({ preventScroll: true });
  };

  /**
   * El sorteo no pudo seguir, y el motivo ya está escrito junto al botón de la
   * página. `verError` (`siguiente.ts`) lo ofrece acá antes de llevar la página
   * hasta él: con la espera abierta se ve en grande, con la acción para reintentar.
   */
  const alError = (e: Event): void => {
    // También con el motivo ya a la vista (`fallo`): el número que tarda vuelve a su línea al tocar Reintentar, y si después
    // pasa otra cosa, el motivo es el nuevo.
    if (fase !== "sorteando" && fase !== "fallo") return;
    e.preventDefault();
    const evento = e as EventoError;
    // El número que tarda: la página lo sigue pidiendo sola. La línea va en lugar de "Ya casi", sin botón, y la espera
    // sigue esperando hasta que el show la tape.
    if (evento.sigueSolo) {
      pasar("sorteando", mientrasLlega(String(evento.detail ?? "")));
      return;
    }
    accion("fallo", String(evento.detail ?? ""), evento.accion?.texto ?? t("drawRetry"), evento.accion?.ejecutar ?? sortear, evento.segunda);
  };
  document.addEventListener("tinkazo:error", alError);
  // El número tarda más de un intento (`draw.ts`): la sala lo lee en lugar de Ya casi. Sin reloj a la vista, es la única
  // señal de que algo demora.
  const alTardar = (e: Event): void => {
    const p = fase === "sorteando" ? sigue?.querySelector<HTMLElement>(".cortina-t") : null;
    if (!p) return;
    p.textContent = String((e as CustomEvent<string>).detail ?? "");
    // Una frase entera va más chica, como la que cuenta por qué tarda: tiene que entrar con el QR.
    p.classList.toggle("larga", p.textContent.includes(". "));
  };
  document.addEventListener(NUMERO_TARDA, alTardar);
  // El sello entró tarde (el reintento de "Seguir sin sello", `freeze.ts`): el pie deja de decir que no se puede comprobar.
  const alSello = (): void => {
    const pie = back.querySelector<HTMLElement>(".espera-pie");
    const pieDe = sinGanador ? pieSinGanador : pieDeLaEspera;
    if (pie && app.frozen && !sinSelloAhora(app.frozen)) {
      pie.dataset.ico = "candado";
      pie.dataset.n = String(app.frozen.names.length);
    }
    if (pie && app.frozen) pie.textContent = pieDe(getLang(), app.frozen.names.length, sinSelloAhora(app.frozen));
    // Ahora el sorteo está sellado: el enlace del espectador lleva su número, y el celular espera lo grabado como la sala.
    armarQr();
  };
  document.addEventListener("tinkazo:sello", alSello);

  const yo = {
    nacio: (): void => {
      if (fase !== "cuenta") return;
      // Con Freighter la persona aprueba el sorteo en su ventana. Con Pollar (o la cuenta de prueba) no hay otra
      // aprobación: el clic en "Sellar la lista" ya cubre el sorteo de esa lista y se lanza solo cuando nace la ronda.
      if (sorteo.aMano()) accion("lanzar", t("espAprobar"), t(amigo ? "amigoHistEnlaces" : "draw"));
      else sortear();
    },
  };
  abierta = yo;

  /** Lo que el viaje al juego (`espera-viva`) necesita: los segundos, la ronda sellada y el juego que de verdad se juega. */
  const datosDelViaje = (s: number): { s: number; ronda: number; juego: string } => ({
    s,
    ronda: app.frozen?.round ?? 0,
    juego: juegoQueSeJuega(app.game, app.frozen?.names.length ?? 0, sorteo.premios()),
  });

  const tick = (): void => {
    // Se soltó el sello: la espera no tiene nada que esperar.
    if (!app.frozen) {
      cerrar();
      return;
    }
    // Ya se sorteó: se va recién cuando el show (o el resultado, sin show) está detrás.
    if (app.drawn) {
      const r = relevo();
      if (r) cerrar(r === "show");
      return;
    }
    if (fase !== "cuenta" || !reloj) return;
    const s = Math.max(0, segundos());
    const clave = claveDeLaEspera(s);
    const texto = t(clave);
    // Con una versión de la espera elegida (`espera-viva`), la animación va debajo de la frase.
    if (!pintarEspera(reloj, texto, clave, "reloj", datosDelViaje(s)) && reloj.textContent !== texto) reloj.textContent = texto;
    // Los segundos no se ven: los lee el auditor para comparar la sala con los celulares.
    reloj.dataset.faltan = String(s);
    // Los últimos cinco segundos suben de tono, uno por uno: el pre-show sube hasta el show.
    if (s <= 5 && s !== ultimoTic) {
      ultimoTic = s;
      beep(note(12 - s * 2), 0.18, "triangle", 0.05);
    }
  };
  tick();
  // La animación de la espera llega aparte y ocupa lugar debajo de la frase: cuando llega, se pinta y se vuelve a medir.
  alLlegarLaEspera(() => {
    if (!back.isConnected) return;
    tick();
    ajusta();
  });
  timer = window.setInterval(tick, 250);
  // Si la abrió el sello, el foco queda en la capa: un Enter de más, justo después de sellar, no la cierra.
  if (sorteo.alSellar) back.focus({ preventScroll: true });
  else volver?.focus({ preventScroll: true });
  return true;
}

/** Si la espera en grande está abierta. */
export const esperaAbierta = (): boolean => abierta !== null;

/** Nació el número (lo avisa la cuenta regresiva de `freeze.ts`): con la espera abierta, desemboca en el show. */
export function nacioElNumero(): void {
  abierta?.nacio();
}
