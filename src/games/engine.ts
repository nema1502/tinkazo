import { precargarPista } from "../sonidos/pistas-enganche";
import { laListaCerrada } from "../lista-cerrada";
import { elMotor, juegoQueSeJuega, motorNuevo, type Game } from "../state";
import { permite3D, quiere3D, type Entorno3D } from "./permite3d";
import { showDeNoche } from "./tema-del-show";
import { ofrece3D } from "./tres/ofrecidos";
import { hasWebGL } from "./webgl";
import { conSalida } from "../carga-con-salida";
import { cargaOpcional } from "../carga-opcional";
import { crearPaciencia, type Paciencia } from "../con-paciencia";
import { juegoBase } from "./ediciones";

/**
 * Con qué se ven los juegos (docs/motores.md):
 *
 * - En 3D, en todo aparato con WebGL (`usa3D`). Lo que cambia de un equipo a otro es la calidad (`tres/calidad.ts`).
 * - Sin WebGL, o si el 3D no llegó a bajar, en el mundo del juego hecho con una imagen y las personas de la lista (`mundo/`).
 *
 * El dibujo en dos dimensiones de PixiJS y el motor anterior siguen en el código solo detrás de `?motor=`, para los auditores: en el
 * sitio, ese parámetro no lleva a ellos (`motorPedido`, en `permite3d.ts`).
 *
 * `yaMismo`: el show está por arrancar, y un no de hace un rato se vuelve a preguntar (`webgl.ts`).
 */
export function usePixi(yaMismo = false): boolean {
  return motorNuevo() && hasWebGL(yaMismo);
}

/**
 * `true` si este juego se dibuja en 3D: los de la lista (`JUEGOS_CON_3D`) siempre que haya WebGL, en Prueba, en Oficial, en la
 * demostración, en la repetición y en el celular de quien mira. `?motor=3d` lo pide en cualquier juego con versión, y otro valor
 * lo apaga: solo para probar. La regla vive en `quiere3D` y `permite3D` (`permite3d.ts`).
 */
export function usa3D(juego: Game): boolean {
  return quiere3D({ motor: elMotor(), ofrecido: ofrece3D(juego) }) && permite3D({ webgl: hasWebGL() });
}

/** Lo que la vitrina de juegos mira de más antes de bajar el 3D para una carta. El show no lo mira. */
export interface AparatoYConexion extends Entorno3D {
  /** `prefers-reduced-data` o `saveData`. */
  ahorroDeDatos: boolean;
  /** Lo que dice el navegador (`effectiveType`), o null si no lo dice. */
  conexion: string | null;
}

/** Si hay WebGL y cómo es la conexión, para la vitrina (`ui/vitrina/cuando.ts`): ahí el 3D es un gusto y no se baja a toda costa. */
export function entorno3D(): AparatoYConexion {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  let reducido = false;
  try {
    reducido = matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    reducido = false;
  }
  return { webgl: hasWebGL(), ahorroDeDatos: reducido || nav.connection?.saveData === true, conexion: nav.connection?.effectiveType ?? null };
}

const pedidos = new Map<Game, { explicit: boolean }>();
let mundoPedido = "";

/** El mundo sin WebGL y su imagen, para que ya estén si el 3D no llega o se cae. Pesan unos pocos KB. */
function precargarElMundo(juego: Game): Promise<void> {
  const deNoche = showDeNoche();
  // Con otro tema, la imagen es otra: se pide de nuevo.
  const cual = `${juego} ${deNoche}`;
  if (mundoPedido === cual) return Promise.resolve();
  mundoPedido = cual;
  return import("./mundo").then((m) => m.precargarMundo(juego, deNoche)).catch(() => void (mundoPedido = ""));
}

let antesDeLaCarrera: Promise<typeof import("./llamas/carrera-3d-antes")> | null = null;
/** Cuántas veces se pidió adelantar o soltar: vale la última. */
let vaPorLa = 0;
/** Con la lista ya cerrada, la carrera en 3D va moldeando a su gente en los ratos libres (`carrera-3d-antes.ts`). Con otro juego, suelta lo que hizo. */
function adelantarLaCarrera(juego: Game, nombres: readonly string[]): void {
  if (juegoBase(juego) !== "race") {
    vaPorLa++;
    return void antesDeLaCarrera?.then((m) => m.soltarLoAdelantado(), () => undefined);
  }
  if (nombres.length < 2 || !usa3D(juego)) return;
  antesDeLaCarrera ??= import("./llamas/carrera-3d-antes");
  const esta = ++vaPorLa;
  // Una edición viste a la gente a su manera: se la moldea ya vestida, y si mientras bajaba su ropa se pidió otra cosa, no se moldea. La carrera de
  // siempre no espera nada: en el mismo turno que llega, así lo que se pida después la suelta después.
  const ropa = juego === "salar" ? import("./tres/gente/abrigo") : null;
  antesDeLaCarrera
    .then(ropa ? async (m) => { const { abrigado } = await ropa; if (esta === vaPorLa) m.adelantar(nombres, abrigado); } : (m) => m.adelantar(nombres))
    .catch(() => void (antesDeLaCarrera = null));
}

/**
 * Baja el motor y el juego elegido sin arrancarlos: no crea nada, no toca el sorteo, y si falla se vuelve a pedir solo (`otraVezEl3D`).
 * Antes se bajaba recién al tocar Sortear, con la sala mirando. Se baja una sola vez por página, también con una conexión lenta o con
 * ahorro de datos: es lo que el show necesita.
 *
 * El mundo sin WebGL se pide primero, y no espera al 3D ni depende de él: hace falta justo cuando el 3D no termina de bajar.
 *
 * `prizes`: de cuántos premios es el sorteo. Con muchos, el sapo y la ruleta pasan a otro juego, y hay que bajar ese.
 *
 * `nombres`: la lista ya cerrada, si se sabe. Con ella el juego en 3D va armando a su gente de a poco, con la página quieta.
 */
export function preloadGame(game: Game, people: number, prizes: number, nombres?: readonly string[]): void {
  prepareGame(game, people, prizes, nombres, false);
}

function prepareGame(game: Game, people: number, prizes: number, nombres: readonly string[] | undefined, idle: boolean): void {
  // La misma sustitución que hace draw.ts: con mucha gente la ruleta no entra.
  const g: Game = juegoQueSeJuega(game, people, prizes, true);
  // Este es el último: el que todavía esperaba a la página quieta (`precargarConLista`) es de antes, y ya no se pide.
  enReposo = null;
  // La pista de música del juego, si tiene y está prendida (`src/sonidos/pistas-enganche.ts`). Sin la bandera, nada.
  precargarPista(g);
  if (!motorNuevo()) return;
  void precargarElMundo(g);
  // Las tres imágenes de su tarjeta (`vineta/principio.ts`): si no bajan, la tarjeta es la de siempre.
  void cargaOpcional(import("./vineta/principio-vista").then((m) => m.traerPrincipio({ juego: g, premios: prizes, orden: false, stand: false }, showDeNoche())));
  adelantarLaCarrera(g, nombres ?? laListaCerrada() ?? []);
  if (elUltimo?.g !== g) elUltimo = { g, nombres, paciencia: crearPaciencia(), espera: false };
  else elUltimo.nombres = nombres ?? elUltimo.nombres;
  const pending = pedidos.get(g);
  if (pending && !nombres) {
    // Si todavía está bajando Pixi, el pedido explícito aprovecha esa misma bajada sin esperar al cierre.
    if (!idle) pending.explicit = true;
    return;
  }
  bajarEl3D(elUltimo, idle ? "idle" : "explicit");
}

/** La sala marca el show en el cuerpo (`marcarShow`), el celular que mira solo abre el estadio. Esperamos el cierre sin sondear. */
function deferDuringShow(resume: () => void): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  const stadium = document.getElementById("stadium");
  const active = () => document.body.hasAttribute("data-show") || stadium?.style.display === "block";
  if (!active()) return false;
  const observer = new MutationObserver(() => {
    if (active()) return;
    observer.disconnect();
    resume();
  });
  observer.observe(document.body, { attributeFilter: ["data-show"] });
  if (stadium) observer.observe(stadium, { attributeFilter: ["style"] });
  return true;
}

/** El último juego que se pidió: el único que se vuelve a pedir solo. `espera`: ya hay un nuevo pedido en camino. */
interface Ultimo {
  readonly g: Game;
  nombres: readonly string[] | undefined;
  readonly paciencia: Paciencia;
  espera: boolean;
}
let elUltimo: Ultimo | null = null;

function retryLatest(u: Ultimo): void {
  // Al cierre puede despertar primero el reintento, antes que el turno libre del nuevo juego.
  if (!enReposo && u === elUltimo && !pedidos.has(u.g)) bajarEl3D(u, "retry");
}

function bajarEl3D(u: Ultimo, source: "explicit" | "idle" | "retry"): void {
  // Sin WebGL en este momento no queda como pedido: si la placa estaba ocupada, baja cuando vuelva.
  if (!usePixi(source === "retry")) {
    otraVezEl3D(u, false);
    return;
  }
  const request = { explicit: source === "explicit" };
  pedidos.set(u.g, request);
  const noBajo = (): void => {
    if (pedidos.get(u.g) !== request) return;
    pedidos.delete(u.g);
    otraVezEl3D(u, true);
  };
  const yaBajo = (): void => {
    u.paciencia.bajo();
    // Lo que va armando a la gente de la carrera baja aparte: si se cortó, o si recién ahora hay WebGL, se pide con el juego ya acá.
    if (u === elUltimo && !antesDeLaCarrera) adelantarLaCarrera(u.g, u.nombres ?? laListaCerrada() ?? []);
  };
  // El show pudo arrancar mientras bajaba Pixi o mientras llegaba el registro de juegos.
  const canStart = (): boolean => {
    if (request.explicit) return true;
    if (pedidos.get(u.g) !== request) return false;
    if (!deferDuringShow(() => retryLatest(u))) return true;
    pedidos.delete(u.g);
    return false;
  };
  conSalida(import("./pixi"), async (m) => {
    if (!canStart()) return;
    if (request.explicit) await m.preloadPixi(u.g, u.nombres);
    else await m.preloadPixi(u.g, u.nombres, canStart);
    if (pedidos.get(u.g) === request) yaBajo();
  }, noBajo).catch(noBajo);
}

/**
 * El 3D no bajó (el wifi del evento): se vuelve a pedir solo, cada vez más espaciado y apenas vuelve internet (`con-paciencia.ts`), para
 * que el show lo encuentre. Solo el último juego pedido, y un pedido a la vez. `insiste`: agotadas las veces se empieza de nuevo, porque
 * un wifi que no llega a ningún lado nunca avisa que volvió. Donde no hay WebGL no hace falta insistir.
 */
function otraVezEl3D(u: Ultimo, insiste: boolean): void {
  if (u !== elUltimo || u.espera || typeof addEventListener !== "function") return;
  const pedir = (): void => {
    if (u === elUltimo && !pedidos.has(u.g) && deferDuringShow(pedir)) return;
    u.espera = false;
    retryLatest(u);
  };
  u.espera = u.paciencia.otraVez(pedir);
  if (u.espera || !insiste) return;
  u.paciencia.bajo();
  u.espera = u.paciencia.otraVez(pedir);
}

/** Cuánto se espera, como mucho, a que la página se aquiete: una que nunca para (una animación) baja igual. */
const PLAZO_DE_REPOSO = 3000;
let enReposo: { game: Game; people: number; prizes: number; nombres: readonly string[] | undefined } | null = null;

/**
 * Lo mismo, pero apenas hay lista y con la página quieta: no le saca la conexión ni el procesador a quien está escribiendo
 * nombres. Si el juego o la cantidad de gente cambian antes de que se aquiete, valen los últimos.
 */
export function precargarConLista(game: Game, people: number, prizes: number, nombres?: readonly string[]): void {
  if (people < 2 || (!nombres && pedidos.has(juegoQueSeJuega(game, people, prizes, true)))) return;
  const yaEspera = enReposo !== null;
  // Un pedido del mismo juego sin la lista no borra la que ya vino.
  enReposo = { game, people, prizes, nombres: nombres ?? (enReposo?.game === game && enReposo.people === people ? enReposo.nombres : undefined) };
  if (yaEspera) return;
  const bajar = (): void => {
    if (!enReposo || deferDuringShow(bajar)) return;
    const ultimo = enReposo;
    enReposo = null;
    prepareGame(ultimo.game, ultimo.people, ultimo.prizes, ultimo.nombres, true);
  };
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout?: number }) => number };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(bajar, { timeout: PLAZO_DE_REPOSO });
  else setTimeout(bajar, PLAZO_DE_REPOSO / 2);
}
