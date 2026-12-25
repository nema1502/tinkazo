import { JUEGOS } from "../games/pixi/kit/catalogo";
import { juegoBase } from "../games/ediciones";
import type { Game } from "../state";

/**
 * El selector recomienda según la cantidad de personas (auditoría de juegos,
 * sección 8.1, con los rangos de la sección 6 y la duración de la 8.2).
 *
 * Función pura: sin DOM ni idioma. Devuelve claves de nota y los números que
 * las completan; el texto lo pone la interfaz, en español y en inglés.
 *
 * Reglas, en orden:
 * - Por encima del máximo, el juego no encaja: se atenúa y dice por qué.
 * - Sin mínimo en la auditoría, no se recomienda ni se atenúa: queda neutral.
 * - Por debajo del mínimo, no encaja.
 * - Entre el mínimo y el máximo, encaja (Recomendado). Dentro del ideal, además va primero.
 * - Entre los que encajan, primero los del ideal, y después el puntaje de la
 *   sección 5. Ese puntaje es una meta sin probar: solo desempata.
 */

/**
 * Los cinco juegos de siempre del selector, en el orden de sus botones (`GAME_BUTTONS` en `freeze.ts`): el de la
 * auditoría, de las salas chicas a las grandes. De pie y El Trueque salieron el 26 de octubre de 2026; la chovena, el
 * teleférico y La Entrada el 8 de diciembre de 2026 (issue 333: no se entendieron en la pantalla grande, o la sala ve
 * comparsas y no personas). Quedan en observación y siguen abriendo con `?demo=`.
 */
const SELECTOR_BASE: readonly Game[] = ["race", "sapo", "trompo", "pinata", "wheel"];

/** Los cinco y, al final, los del kit que ya se encendieron (`kit/catalogo.ts`). */
export const SELECTOR: readonly Game[] = [...SELECTOR_BASE, ...JUEGOS.filter((j) => j.selector && !SELECTOR_BASE.includes(j.id)).map((j): Game => j.id)];

export interface Rango {
  /** Mínimo real: con menos, el juego no se sostiene. */
  minimo?: number;
  /** El tramo en que el juego luce: el ideal para la lista. */
  ideal?: readonly [number, number];
  /** Máximo: con más, no se ofrece o no se ve. */
  maximo?: number;
  /** Puntaje de la sección 5 ("meta, sin probar"). Solo desempata. */
  meta?: number;
  /**
   * Cuántos premios (ganadores) puede contar el juego sin dejar a ninguno afuera de su historia. Con más no encaja y
   * dice por qué (`rec.<juego>.premios`). Sin este dato, el juego cuenta cualquier cantidad: la ruleta cuenta al primero
   * y el resto sale en el cartel («y 97 más»), y en los de eliminación los demás premiados se van «con premio».
   */
  premios?: number;
}

/**
 * Los carriles de la recta final de la carrera: con más premios que carriles, los que no entran se echarían del
 * grupo y después se anunciarían ganadores. Es `FINALISTAS` de `games/llamas/carrera-base.ts` (una prueba compara
 * los dos: ese módulo no se importa acá porque este viaja con la portada).
 */
export const CARRILES_CARRERA = 8;

/**
 * Los agujeros de la mesa del sapo: la final tiene un agujero por premio y la clasificatoria deja doce. Es `SAPO_MAX` de
 * `games/pixi/sapo-plan.ts` (una prueba compara los dos). Con 13 premios o más, `planQualifier` rechaza el sorteo y el
 * sapo se cierra sin mostrar nada. Pasa con solo pedir 13 ganadores en una lista de 13 a 40.
 */
export const AGUJEROS_SAPO = 12;

/**
 * Lo que dice la auditoría (sección 6) para cada juego del selector hoy.
 *
 * Sin entrada, el juego no tiene rango claro y queda neutral. La piñata no está
 * entre los ocho de la auditoría: su rango es el de `docs/juegos.md` (25 de
 * octubre de 2026) y no trae ideal ni puntaje. Sin `ideal`, todo su tramo cae del
 * lado «alto» de la nota, y sin puntaje se recomienda al final: nunca antes de un
 * juego con ideal, y el juego de siempre sigue siendo el que era. La piñata solo
 * tiene tope (anda con dos personas), así que queda neutral. La Entrada (de 30 a
 * 200) salió el 8 de diciembre de 2026 y ya no tiene rango acá. Ruleta tiene solo tope: el WHEEL_MAX de state.ts, 200 desde que reparte la
 * lista en gajos (21 de octubre de 2026; la sección 5 decía 24). No se importa de
 * state.ts porque ese módulo lee `location` al cargar: una prueba compara los dos.
 */
const RANGOS_BASE: Partial<Record<Game, Rango>> = {
  // La carrera llega a 200 desde el 26 de octubre de 2026: con 9 a 30 salen todas y se van echando de a una; con más, pasa por tandas.
  // Y no pasa de ocho premios: uno por carril de la recta final.
  race: { minimo: 2, ideal: [4, 30], maximo: 200, meta: 7.0, premios: CARRILES_CARRERA },
  // El sapo tiene doce agujeros y cada premio es uno de la final: con más de doce, el juego no arranca (`planQualifier`).
  sapo: { minimo: 2, ideal: [6, 12], maximo: 40, meta: 7.1, premios: AGUJEROS_SAPO },
  trompo: { minimo: 2, ideal: [5, 14], maximo: 14, meta: 6.3 },
  wheel: { maximo: 200 },
  pinata: { maximo: 200 },
};

/** Los rangos de la tabla y los de los juegos del kit encendidos; la tabla manda. */
export const RANGOS: Partial<Record<Game, Rango>> = {
  ...Object.fromEntries(JUEGOS.filter((j) => j.selector).map((j) => [j.id, j.rango])),
  ...RANGOS_BASE,
};

/**
 * El rango de personas que muestra el selector bajo el nombre: del mínimo (2 si el juego no tiene) al máximo ("2–40").
 * Es el mismo tramo en que `recomendar` dice que el juego encaja (la estrella), así que una tarjeta con estrella nunca
 * muestra un rango que no incluye a la lista: hasta el 26 de octubre de 2026 mostraba el ideal ("6–12" en el sapo) y la
 * estrella se veía sobre 106 de las 199 cantidades de 2 a 200 con un rango que no las incluía. El ideal, donde el juego
 * luce más, sigue ordenando los juegos (los del ideal van primero) y dice su nota.
 */
export function rangoVisible(game: Game): string | null {
  const r = RANGOS[game];
  if (!r || r.maximo === undefined) return null;
  return `${r.minimo ?? 2}–${r.maximo}`;
}

/**
 * Lo que dice la tarjeta de un juego que no encaja con `n` personas: Hasta 14, o Desde 4 si la lista es más chica que su
 * mínimo. `null` si no es por la cantidad de personas (por ejemplo, no entran los premios).
 */
export function limiteVisible(game: Game, n: number): { clave: "recHasta" | "recDesde"; n: number } | null {
  const r = RANGOS[game];
  if (!r) return null;
  if (r.maximo !== undefined && n > r.maximo) return { clave: "recHasta", n: r.maximo };
  return r.minimo !== undefined && n < r.minimo ? { clave: "recDesde", n: r.minimo } : null;
}

/**
 * El rango para leerlo en voz alta (el `aria-label` del selector): "4–30" dicho con la plantilla del idioma. La raya
 * se lee con la palabra de cada idioma: "Para 4 a 30 personas", pero "For 4 to 30 people". Hasta el 26 de octubre de
 * 2026 la unión era siempre " a ", y en inglés salía "For 4 a 30 people".
 */
export function rangoParaLeer(rango: string, plantilla: string, union: string): string {
  return plantilla.replace("{r}", rango.replace("–", union));
}

/**
 * La duración de la sección 8.2 para "Normal", en segundos, por tramo de
 * personas. No se muestra todavía: `state.ts` dice 38 s para Normal desde el 17
 * de octubre de 2026, y la ventana de 24 a 34 no cabe ahí (ver el informe).
 */
const VENTANA_NORMAL: ReadonlyArray<{ personas: readonly [number, number]; seg: readonly [number, number] }> = [
  { personas: [2, 8], seg: [24, 24] },
  { personas: [9, 20], seg: [26, 28] },
  { personas: [21, 50], seg: [28, 30] },
  { personas: [51, 100], seg: [30, 32] },
  { personas: [101, 200], seg: [32, 34] },
];

export interface Recomendacion {
  game: Game;
  /** `true`: encaja (Recomendado). `false`: no encaja (se atenúa). `null`: sin rango claro (neutral). */
  fits: boolean | null;
  /** Dentro del ideal de la sección 6. */
  ideal: boolean;
  /** Clave de la nota (`rec.<juego>.<lado>`), o `null` si no hay nota que decir. */
  note: string | null;
  /** Lo que completa la nota: la cantidad, el mínimo y el máximo del juego. */
  args: number[];
  /**
   * En un orden de turnos este juego no se ofrece: se ve apagado, con su motivo a la vista, y no se puede elegir. A
   * diferencia de `fits: false`, que atenúa pero deja tocar. Solo en un orden de turnos y solo si algún juego de
   * `JUEGOS_DE_TURNOS` puede con la lista.
   */
  apagado?: boolean;
}

export interface Recomendaciones {
  /**
   * Todos los del selector. Primero los que encajan (los del ideal antes, y
   * después por puntaje), luego los neutrales, y al final los que no encajan.
   * Dentro de cada grupo, el orden del selector.
   */
  games: Recomendacion[];
  /** La duración de la sección 8.2 en Normal, o `null` fuera de 2 a 200. */
  duracionNormal: { desde: number; hasta: number } | null;
}

function evaluar(game: Game, n: number, premios = 1, turnos = false): Recomendacion {
  const r = RANGOS[game];
  const args = [n, r?.minimo ?? 0, r?.maximo ?? 0];
  if (!r) return { game, fits: null, ideal: false, note: null, args };
  // Cada premio es un carril de la recta (la carrera) o un agujero de la final (el sapo): con más, el juego echaría o dejaría
  // afuera a quien después anuncia como ganador. En un orden de turnos la nota dice turnos: ahí no hay premios.
  if (r.premios !== undefined && premios > r.premios)
    return { game, fits: false, ideal: false, note: `rec.${game}.${turnos ? "turnos" : "premios"}`, args: [n, premios, r.premios] };
  if (r.maximo !== undefined && n > r.maximo) return { game, fits: false, ideal: false, note: `rec.${game}.largo`, args };
  if (r.minimo === undefined) return { game, fits: null, ideal: false, note: null, args };
  if (n < r.minimo) return { game, fits: false, ideal: false, note: `rec.${game}.corto`, args };
  const [ideNo, ideSi] = r.ideal ?? [0, 0];
  const ideal = n >= ideNo && n <= ideSi && !!r.ideal;
  const lado = ideal ? "ideal" : n < ideNo ? "bajo" : "alto";
  return { game, fits: true, ideal, note: `rec.${game}.${lado}`, args };
}

/** Dónde encaja el juego: 0 los que encajan, 1 los neutrales, 2 los que no. */
const grupo = (r: Recomendacion): number => (r.fits === true ? 0 : r.fits === null ? 1 : 2);
const indice = (g: Game): number => SELECTOR.indexOf(g);
const meta = (g: Game): number => RANGOS[g]?.meta ?? -1;

function ordenar(a: Recomendacion, b: Recomendacion): number {
  const ga = grupo(a);
  const gb = grupo(b);
  if (ga !== gb) return ga - gb;
  if (ga === 0) {
    return Number(b.ideal) - Number(a.ideal) || meta(b.game) - meta(a.game) || indice(a.game) - indice(b.game);
  }
  return indice(a.game) - indice(b.game);
}

/**
 * Los juegos que cuentan bien un orden de turnos: en medio del show nadie «gana» ni «se lleva el premio». Los demás
 * hablan de premios (la piñata, el trompo, el Toborochi) o no cuentan el orden (el sapo), y en
 * un orden de turnos no se ofrecen (`Recomendacion.apagado`). La carrera cuenta hasta tantos turnos como carriles tiene.
 */
export const JUEGOS_DE_TURNOS: readonly Game[] = ["wheel", "guajojo", "race"];

/**
 * En un orden de turnos solo se ofrecen los juegos de `JUEGOS_DE_TURNOS` que pueden con la lista. Los demás se apagan,
 * y también el de la lista que no entra por los turnos (la carrera con más de ocho). Si ninguno de los tres puede con
 * la lista (más de doscientos turnos), no se apaga nada: sortear tiene que seguir siendo posible.
 */
function soloLosDeTurnos(rs: Recomendacion[]): Recomendacion[] {
  const sirve = (r: Recomendacion): boolean => JUEGOS_DE_TURNOS.includes(r.game) && r.fits !== false;
  if (!rs.some(sirve)) return rs;
  return rs.map((r) => {
    if (sirve(r)) return r;
    const porTurnos = !!r.note?.endsWith(".turnos");
    // Uno de los tres que no puede con esta cantidad de turnos: se apaga solo si es por los turnos, y si no queda atenuado.
    if (JUEGOS_DE_TURNOS.includes(r.game)) return porTurnos ? { ...r, apagado: true } : r;
    // Los que hablan de premios: su motivo es ese, salvo que ya digan por qué no entran los turnos (el sapo con más de doce).
    return { ...r, fits: false, ideal: false, apagado: true, note: porTurnos ? (r.note as string) : "rec.sinTurnos" };
  });
}

/** El juego que sale elegido cuando nadie eligió otro (`app.game` en state.ts). */
export const JUEGO_DE_SIEMPRE: Game = "race";

/** ¿El juego puede contar tantos premios? Los que no tienen tope (la ruleta, la piñata, los de eliminación) sí. */
export const cabenLosPremios = (game: Game, premios: number): boolean => premios <= (RANGOS[game]?.premios ?? Number.POSITIVE_INFINITY);

/**
 * El juego que queda elegido para `n` personas si quien organiza no eligió
 * otro: el de siempre si encaja, y si no, el primero que se recomienda (el del
 * ideal y, entre esos, el de mejor puntaje). Si ninguno encaja, el de siempre.
 *
 * Hasta el 21 de octubre de 2026, con 20 personas quedaba elegida la carrera,
 * que llega hasta 8 y no estaba entre los recomendados, mientras los cuatro de
 * arriba del selector sí (D02, de la evaluación crítica de experiencia).
 *
 * `turnos`: el sorteo es un orden de turnos (`isTurnOrder`, src/modos/turnos.ts). Con la lista dentro del tope de la ruleta
 * queda la ruleta; con más, el que elige el código de siempre.
 */
export function juegoPorDefecto(n: number, premios = 1, turnos = false): Game {
  // Un orden de turnos (`isTurnOrder`) sortea a todas las personas: ningún juego cuenta un orden completo, y la ruleta es la
  // que menos promete (sortea al primero y deja a todos en el cartel). El producto es la lista de turnos, no la animación.
  // La ruleta no admite más que su tope (`RANGOS.wheel.maximo`, el `WHEEL_MAX` de state.ts): con más, queda el que ya elige el código.
  const topeRuleta = RANGOS.wheel?.maximo;
  if (turnos && topeRuleta !== undefined && n >= 2 && n <= topeRuleta) return "wheel";
  const r = recomendar(n, premios).games;
  // Hasta 30 sale la carrera sola; con más encaja (pasa por tandas) pero no es lo ideal: se recomienda otro primero.
  if (n <= 30 && r.find((x) => x.game === JUEGO_DE_SIEMPRE)?.fits === true) return JUEGO_DE_SIEMPRE;
  // Si ninguno encaja, el de siempre, salvo que no entren los premios: ahí el primero del selector que los cuente.
  return r.find((x) => x.fits === true)?.game ?? (cabenLosPremios(JUEGO_DE_SIEMPRE, premios) ? JUEGO_DE_SIEMPRE : (r.find((x) => cabenLosPremios(x.game, premios))?.game ?? JUEGO_DE_SIEMPRE));
}

/**
 * El juego que sigue para el próximo premio: otro de los que encajan con `n`
 * personas, el que viene después de `actual` en el orden de la recomendación
 * (y vuelve al primero al llegar al último). Así un evento con varios premios
 * no repite el mismo juego sin que nadie tenga que elegir (24 de octubre de
 * 2026: "seguir sorteando y seguir jugando, viendo juegos"). Si ninguno
 * encaja, o encaja uno solo, queda `actual`. Siempre el mismo para la misma
 * entrada: no hay azar.
 */
export function juegoSiguiente(n: number, actual: Game, premios = 1): Game {
  const buenos = recomendar(n, premios).games.filter((x) => x.fits === true).map((x) => x.game);
  if (!buenos.length) return actual;
  // Después de una edición sigue otro juego, y no el suyo.
  const i = buenos.indexOf(import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? juegoBase(actual) : actual);
  return buenos[(i + 1) % buenos.length] ?? actual;
}

/**
 * Qué juegos del selector sirven para `n` personas, con su nota y la duración
 * de la sección 8.2. `n` se toma entero y nunca negativo. `premios` (uno, si no
 * se dice) le importa a los juegos con tope de premios (`Rango.premios`): la carrera
 * con más de ocho y el sapo con más de doce no encajan, y dicen por qué. Con
 * `turnos`, el sorteo es un orden de turnos y esas notas dicen turnos.
 */
export function recomendar(n: number, premios = 1, turnos = false): Recomendaciones {
  const k = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  const p = Number.isFinite(premios) ? Math.max(1, Math.floor(premios)) : 1;
  const evaluados = SELECTOR.map((g) => evaluar(g, k, p, turnos));
  const games = (turnos ? soloLosDeTurnos(evaluados) : evaluados).sort(ordenar);
  const tramo = VENTANA_NORMAL.find(({ personas: [de, a] }) => k >= de && k <= a);
  return {
    games,
    duracionNormal: tramo ? { desde: tramo.seg[0], hasta: tramo.seg[1] } : null,
  };
}
