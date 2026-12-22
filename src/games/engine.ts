import { precargarPista } from "../sonidos/pistas-enganche";
import { motorNuevo, params, playableGame, type Game } from "../state";
import { permite3D, quiere3D } from "./permite3d";
import { showDeNoche } from "./tema-del-show";
import { ofrece3D } from "./tres/ofrecidos";
import { hasWebGL } from "./webgl";

/**
 * Con qué se ven los juegos (docs/motores.md):
 *
 * - En 3D, en todo aparato con WebGL (`usa3D`). Lo que cambia de un equipo a otro es la calidad (`tres/calidad.ts`).
 * - Sin WebGL, o si el 3D no llegó a bajar, en el mundo del juego hecho con una imagen y las personas de la lista (`mundo/`).
 *
 * El dibujo en dos dimensiones de PixiJS y el motor anterior siguen en el código solo detrás de `?motor=`, para los auditores.
 */
export function usePixi(): boolean {
  return motorNuevo() && hasWebGL();
}

/**
 * `true` si este juego se dibuja en 3D: los de la lista (`JUEGOS_CON_3D`) siempre que haya WebGL, en Prueba, en Oficial, en la
 * demostración, en la repetición y en el celular de quien mira. `?motor=3d` lo pide en cualquier juego con versión, y otro valor
 * lo apaga: solo para probar. La regla vive en `quiere3D` y `permite3D` (`permite3d.ts`).
 */
export function usa3D(juego: Game): boolean {
  return quiere3D({ motor: params.get("motor"), ofrecido: ofrece3D(juego) }) && permite3D({ webgl: hasWebGL() });
}

const pedidos = new Set<Game>();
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

/**
 * Baja el motor y el juego elegido sin arrancarlos: no crea nada, no toca el sorteo, y si falla no pasa nada, porque el show lo
 * vuelve a pedir. Antes se bajaba recién al tocar Sortear, con la sala mirando. Se baja una sola vez por página, también con
 * una conexión lenta o con ahorro de datos: es lo que el show necesita.
 *
 * El mundo sin WebGL se pide primero, y no espera al 3D ni depende de él: hace falta justo cuando el 3D no termina de bajar.
 */
export function preloadGame(game: Game, people: number): void {
  // La misma sustitución que hace draw.ts: con mucha gente la ruleta no entra.
  const g: Game = playableGame(game, people);
  // La pista de música del juego, si tiene y está prendida (`src/sonidos/pistas-enganche.ts`). Sin la bandera, nada.
  precargarPista(g);
  if (!motorNuevo()) return;
  void precargarElMundo(g);
  if (pedidos.has(g)) return;
  pedidos.add(g);
  if (usePixi()) import("./pixi").then((m) => m.preloadPixi(g)).catch(() => pedidos.delete(g));
}

/** Cuánto se espera, como mucho, a que la página se aquiete: una que nunca para (una animación) baja igual. */
const PLAZO_DE_REPOSO = 3000;
let enReposo: { game: Game; people: number } | null = null;

/**
 * Lo mismo, pero apenas hay lista y con la página quieta: no le saca la conexión ni el procesador a quien está escribiendo
 * nombres. Si el juego o la cantidad de gente cambian antes de que se aquiete, valen los últimos.
 */
export function precargarConLista(game: Game, people: number): void {
  if (people < 2 || pedidos.has(playableGame(game, people))) return;
  const yaEspera = enReposo !== null;
  enReposo = { game, people };
  if (yaEspera) return;
  const bajar = (): void => {
    const ultimo = enReposo;
    enReposo = null;
    if (ultimo) preloadGame(ultimo.game, ultimo.people);
  };
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout?: number }) => number };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(bajar, { timeout: PLAZO_DE_REPOSO });
  else setTimeout(bajar, PLAZO_DE_REPOSO / 2);
}
