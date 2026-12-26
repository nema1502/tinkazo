import { playableGame, type Beacon, type Game } from "../../state";
import { sonidoDelJuego } from "../../sound";
import { usa3D } from "../engine";
import { juegoBase } from "../ediciones";
import { conTope, TOPE_DEL_3D } from "../tope-del-3d";
import { JUEGOS } from "./kit/catalogo";
import { PixiInitError, warmPixi } from "./stage";

/**
 * Qué juegos tienen versión en el motor nuevo, y cómo se lanzan.
 *
 * El sitio pregunta acá primero (salvo con `?motor=clasico` o sin WebGL, ver
 * `../engine.ts`). Cada versión se carga recién cuando se pide.
 */
type Launch = (names: string[], winners: readonly number[], beacon: Beacon, done: () => void) => Promise<void>;

const PIXI: Partial<Record<Game, () => Promise<Launch>>> = {
  // Los del kit se cargan desde su catálogo: un juego nuevo no toca este archivo.
  ...Object.fromEntries(JUEGOS.map((j) => [j.id, j.cargar])),
  // La carrera, y su 3D (three.js se trae solo ahí). Si el 3D no baja, no hay carrera en dos dimensiones: `playPixi` lo dice.
  race: async () => {
    if (!usa3D("race")) return (await import("../llamas/carrera")).carreraPixi;
    const [carrera, v] = await Promise.all([import("../llamas/carrera"), import("../llamas/carrera-3d")]);
    return carrera.carreraPixi3D(v.crearVista3D);
  },
  // La carrera de noche: el mismo juego con el lugar, la luz y la ropa de su edición, que bajan solo acá.
  salar: async () => {
    const [carrera, e, v] = await Promise.all([import("../llamas/carrera"), import("../llamas/carrera-salar-edicion"), usa3D("salar") ? import("../llamas/carrera-3d") : null]);
    return carrera.carreraDeEdicion(e.EDICION_SALAR, v?.crearVista3D ?? null);
  },
  wheel: async () => (await import("./wheel")).wheelPixi,
  tombola: async () => (await import("./tombola")).tombolaPixi,
  trompo: async () => (await import("./trompo")).trompoPixi,
  pinata: async () => (await import("./pinata")).pinataPixi,
  sapo: async () => (await import("./sapo")).sapoPixi,
  oruro: async () => (await import("./oruro")).oruroPixi,
  luz: async () => (await import("./luz")).luzPixi,
  chovena: async () => (await import("./chovena")).chovenaPixi,
  totora: async () => {
    const m = await import("../llamas/pixi-race");
    return (n, w, b, d) => m.llamasPixi(n, w, b, d, "lago");
  },
  teleferico: async () => (await import("./cablecar")).cableCarPixi,
  pasanaku: async () => (await import("./pasanaku")).pasanakuPixi,
  ledger: async () => (await import("./ledger")).ledgerPixi,
  stellar: async () => (await import("./constellation")).constellationPixi,
  trueque: async () => (await import("./trueque")).truequePixi,
  rockets: async () => {
    const m = await import("../llamas/pixi-race");
    return (n, w, b, d) => m.llamasPixi(n, w, b, d, "stellar");
  },
};

/**
 * Baja el juego y lo que PixiJS pide recién al arrancar, sin crear nada.
 * Ver `preloadGame` en `../engine.ts`. Con `nombres`, el 3D además va preparando a la gente de esa lista.
 * Si algo no bajó, falla: `preloadGame` lo vuelve a pedir solo.
 */
export async function preloadPixi(game: Game, nombres?: readonly string[], canStart?: () => boolean): Promise<void> {
  // Si el juego se ve en 3D, también baja su módulo (three.js viaja en un trozo propio que se comparte entre juegos).
  const tres = usa3D(game) && juegoBase(game) !== "race" ? import("../tres/registro").then((m) => {
    if (!canStart || canStart()) return m.precargar3D(game, undefined, nombres);
  }) : undefined;
  await Promise.all([PIXI[game]?.(), warmPixi(), tres]);
}

/** `true` si el juego tiene versión en PixiJS. */
export const hasPixi = (game: Game): boolean => game in PIXI;

/**
 * Lanza el juego. Devuelve `false` si no hay, si el motor no arrancó en este equipo o si se ve en 3D y el 3D no llegó a
 * bajar en `tope` ms (`topeDel3D`): ahí el show es el mundo sin WebGL (`../mundo/`), nunca el dibujo en dos dimensiones.
 * `seArma` se pregunta cuando ya bajó y antes de armar nada: con `false` no se arma, porque el show ya terminó sin él.
 */
export async function playPixi(game: Game, names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tope: number = TOPE_DEL_3D, seArma: () => boolean = () => true): Promise<boolean> {
  // La misma sustitución que hace el sorteo, también acá: si el juego no
  // aguanta esa lista, la carrera. Así ningún camino (la escena fija, una
  // repetición) le pasa a un juego más nombres de los que sabe contar.
  game = playableGame(game, names.length, names, winners);
  const load = PIXI[game];
  if (!load) return false;
  // Los sonidos de archivo del juego: si el sorteo ya los pidió, no hace nada (la escena fija y las repeticiones no pasan por la tarjeta).
  sonidoDelJuego(game, false);
  // Lo que PixiJS pide recién al arrancar baja a la par del trozo del juego, no
  // después. Con el juego precargado ya está (ver `preloadPixi`); en frío (la
  // escena fija, o un sorteo que no alcanzó a precargarlo) era un viaje más a la
  // red antes del primer cuadro: medio segundo en un celular con 4G lento.
  void warmPixi().catch(() => undefined);
  // Si algo no baja (el wifi del evento se cortó justo), todavía no se montó nada: quien llama sigue con el mundo.
  let launch: Launch | null;
  try {
    const pedido = usa3D(game) && juegoBase(game) !== "race" ? import("../tres/registro").then((m) => m.lanzador3D(game)) : load();
    launch = await conTope<Launch | null>(pedido, usa3D(game) ? tope : null, null);
  } catch {
    return false;
  }
  if (!launch) return false;
  if (!seArma()) return true;
  document.getElementById("stadium")?.setAttribute("data-juego", game);
  try {
    await launch(names, winners, beacon, done);
  } catch (err) {
    if (err instanceof PixiInitError) return false;
    throw err;
  }
  return true;
}
