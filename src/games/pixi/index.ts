import { playableGame, type Beacon, type Game } from "../../state";
import { sonidoDelJuego } from "../../sound";
import { puedeBajar3D, topeDel3D, usa3D } from "../engine";
import { conTope, marcarBajado3D } from "../tres/registro";
import { JUEGOS } from "./kit/catalogo";
import { PixiInitError, warmPixi } from "./stage";

/**
 * Qué juegos tienen versión en el motor nuevo, y cómo se lanzan.
 *
 * El sitio pregunta acá primero (salvo con `?motor=clasico` o sin WebGL, ver
 * `../engine.ts`); si el juego no tiene versión nueva, sigue con la de
 * siempre. Cada versión se carga recién cuando se pide.
 */
type Launch = (names: string[], winners: readonly number[], beacon: Beacon, done: () => void) => Promise<void>;

const PIXI: Partial<Record<Game, () => Promise<Launch>>> = {
  // Los del kit se cargan desde su catálogo: un juego nuevo no toca este archivo.
  ...Object.fromEntries(JUEGOS.map((j) => [j.id, j.cargar])),
  // La carrera, y su 3D (three.js se trae solo ahí; si no baja, la de siempre).
  race: async () => {
    const carrera = await import("../llamas/carrera");
    if (!usa3D("race")) return carrera.carreraPixi;
    try {
      // Con la conexión lenta, el 3D se espera poco (`topeDel3D`): si no llega, la de siempre, y lo que baje queda anotado.
      const bajada = import("../llamas/carrera-3d").then((v) => {
        marcarBajado3D("race");
        return v;
      });
      const v = await conTope<Awaited<typeof bajada> | null>(bajada, topeDel3D(), null);
      if (!v) return carrera.carreraPixi;
      return carrera.carreraPixi3D(v.crearVista3D);
    } catch {
      return carrera.carreraPixi;
    }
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
 * Ver `preloadGame` en `../engine.ts`.
 */
export async function preloadPixi(game: Game): Promise<void> {
  // Si el juego va a verse en 3D, también baja su módulo (three.js viaja en un trozo propio que se comparte entre juegos).
  const tres = usa3D(game) && game !== "race" ? import("../tres/registro").then((m) => void m.precargar3D(game)).catch(() => undefined) : undefined;
  // Con la conexión informada lenta (el wifi de un evento) el show no espera al 3D, pero se baja igual con la página quieta
  // y queda anotado. El 3D se decide al lanzar el show: si terminó antes, ese show ya lo usa; si no, va entero en 2D y los
  // que siguen lo usan, aunque se recargue la página.
  if (!usa3D(game) && puedeBajar3D(game)) {
    void import("../tres/registro")
      .then((m) => m.bajarEnReposo(game, game === "race" ? () => import("../llamas/carrera-3d") : undefined))
      .catch(() => undefined);
  }
  await Promise.all([PIXI[game]?.(), warmPixi(), tres]);
}

/** `true` si el juego tiene versión en PixiJS. */
export const hasPixi = (game: Game): boolean => game in PIXI;

/**
 * Lanza la versión en PixiJS. Devuelve `false` si no hay o si el motor no
 * arrancó en este equipo, para seguir con la de siempre.
 */
export async function playPixi(game: Game, names: string[], winners: readonly number[], beacon: Beacon, done: () => void): Promise<boolean> {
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
  // Si el trozo del juego no baja (el wifi del evento se cortó justo), todavía
  // no se montó nada: el motor de siempre lo cuenta. Antes el error se perdía
  // y no aparecía ni el juego ni el ganador.
  let launch: Awaited<ReturnType<typeof load>>;
  try {
    // El 3D (src/games/tres/README.md): si le toca al juego y tiene versión, esa; si no baja, el 2D de siempre.
    // Con la conexión lenta, el 3D se espera poco (`topeDel3D`): si el navegador ya no lo tenía guardado, sigue el 2D.
    const en3D = usa3D(game) && game !== "race" ? await import("../tres/registro").then((m) => m.lanzador3D(game, undefined, topeDel3D())).catch(() => null) : null;
    launch = en3D ?? (await load());
  } catch {
    return false;
  }
  try {
    await launch(names, winners, beacon, done);
  } catch (err) {
    if (err instanceof PixiInitError) return false;
    throw err;
  }
  return true;
}
