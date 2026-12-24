import { conMundo } from "../games/cara";
import { sinGrabar } from "../ensayo-modo";
import { app, juegoQueSeJuega, type Game } from "../state";
import { lugaresDeMeta, premioDeLugarEn } from "./lugares-de-meta";
import { lugarDelProximoShow, ordenDeMuestra } from "./orden-de-premios";
import { recomendar, SELECTOR } from "./recomendar";

/**
 * Con qué juego sale cada premio, cuando van de a uno (#773). Por defecto, el mismo para todos. Un premio puede tener el suyo,
 * elegido al armar el sorteo, y en la pantalla de quien ganó se cambia el del que sigue: vale para ese y los que vienen después.
 *
 * El juego es presentación: no entra en lo que se sella, no cambia quién gana y no se graba. Por eso vive acá y no en el premio. Va
 * con la pantalla del mundo: sin ella no hay dónde elegirlo y todo sale con el juego de siempre (`app.game`).
 *
 * `app.game` es el juego del show que corre o del último que corrió. Pasa a ser el del premio que sigue recién en su toque
 * (`siguientePremio`, draw.ts), y así a los celulares que miran les llega junto con su hora.
 */

/** Cuántas personas juegan ese show, sin quienes ya ganaron, y cuántas hay en la lista. */
export interface Gente {
  readonly quedan: number;
  readonly todos: number;
  /** Cuántos premios tiene el sorteo entero: con muchos, el show cambia el sapo por otro juego (`playGame`, draw.ts). */
  readonly premios?: number;
}

const GUARDADO = "tinkazo.juego-por-premio";
/** Los premios con juego propio, por su nombre. */
let propios: Map<string, Game> | null = null;
/** El juego de los demás en el sorteo sellado que se está mostrando. `null` si no hay uno con premios de a uno. */
let siempre: Game | null = null;

const clave = (premio: string): string => premio.trim().replace(/\s+/g, " ").toLocaleLowerCase();
const esJuego = (g: unknown): g is Game => (SELECTOR as readonly unknown[]).includes(g);

function losPropios(): Map<string, Game> {
  if (propios) return propios;
  propios = new Map();
  if (!conMundo() || sinGrabar()) return propios;
  try {
    // Lo que no tiene la forma esperada no pone nada.
    for (const x of JSON.parse(sessionStorage.getItem(GUARDADO) ?? "[]") as unknown[]) {
      if (Array.isArray(x) && typeof x[0] === "string" && esJuego(x[1])) propios.set(x[0], x[1]);
    }
  } catch {
    /* sin almacenamiento, duran lo que la página */
  }
  return propios;
}
function guardar(): void {
  if (sinGrabar()) return;
  try {
    const l = [...losPropios()];
    if (l.length) sessionStorage.setItem(GUARDADO, JSON.stringify(l));
    else sessionStorage.removeItem(GUARDADO);
  } catch {
    /* ídem */
  }
}

/** El juego va con esa cantidad de gente, y este aparato lo muestra. La ruleta deja en la rueda a quienes ya ganaron: cuenta a todos. */
const entra = (g: Game, { quedan, todos, premios = 1 }: Gente): boolean =>
  juegoQueSeJuega(g, todos, premios) === g && recomendar(g === "wheel" ? todos : quedan).games.some((r) => r.game === g && r.fits !== false);

/** Los que se pueden elegir para un premio, siempre en el mismo orden. */
export const juegosParaElPremio = (gente: Gente): Game[] => SELECTOR.filter((g) => entra(g, gente));

/**
 * Con qué juego sale ese premio. Uno propio que ya no va con la gente que hay no cuenta. Es el que se juega de verdad con esa lista y
 * esos premios (`juegoQueSeJuega`): con él se dibuja la carta y se promete el tiempo.
 */
export function juegoDelPremio(premio: string, gente: Gente, elDeTodos: Game = siempre ?? app.game): Game {
  const suyo = losPropios().get(clave(premio));
  return juegoQueSeJuega(suyo && entra(suyo, gente) ? suyo : elDeTodos, gente.todos, gente.premios ?? 1);
}

/** Al armar el sorteo: el juego de ese premio, o `null` para que siga al de todos. */
export function ponerJuegoDelPremio(premio: string, g: Game | null): void {
  if (g) losPropios().set(clave(premio), g);
  else losPropios().delete(clave(premio));
  guardar();
}

/** Un premio cambió de nombre: su juego va con él. */
export function mudarJuegoDelPremio(antes: string, despues: string): void {
  const suyo = losPropios().get(clave(antes));
  if (!suyo || clave(antes) === clave(despues)) return;
  losPropios().delete(clave(antes));
  ponerJuegoDelPremio(despues, suyo);
}

/** El premio del lugar `indice` (desde cero) según el texto sellado. Con un solo premio para todos, ese. */
export const premioSellado = (sellado: string, indice: number): string => (lugaresDeMeta(sellado) ? (premioDeLugarEn(sellado, indice + 1) ?? "") : sellado);

/** El primero que ve la sala. */
const elPrimero = (sellado: string, total: number): string => premioSellado(sellado, ordenDeMuestra(total, sellado)[0] ?? 0);

/** La lista se selló con el juego de ahora para todos. Devuelve con cuál sale el primer premio. */
export function empezarLosPremios(sellado: string, total: number, personas: number): Game {
  siempre = app.game;
  return juegoDelPremio(elPrimero(sellado, total), { quedan: personas, todos: personas, premios: total });
}

/** El premio que sigue por mostrar y quienes lo juegan. `null` si todavía no salió ninguno, si ya salieron todos o si el resultado está en duda. */
export function elQueSigue(): { premio: string; gente: Gente } | null {
  const { frozen, drawn } = app, lugar = frozen && drawn && !drawn.noCoincide ? lugarDelProximoShow(drawn.winners.length, drawn.revelados, frozen.prize) : null;
  if (!frozen || !drawn || lugar === null) return null;
  const todos = frozen.names.length;
  return { premio: premioSellado(frozen.prize, lugar), gente: { quedan: todos - (drawn.revelados ?? 0), todos, premios: drawn.winners.length } };
}
/** Con qué juego sale, y los que se pueden elegir para él. */
export const juegoDelQueSigue = (sigue = elQueSigue()): Game | null => sigue && juegoDelPremio(sigue.premio, sigue.gente);
export const juegosDelQueSigue = (sigue = elQueSigue()): Game[] | null => sigue && juegosParaElPremio(sigue.gente);
/** Desde el que sigue se juega con `g`. Devuelve si hay uno por salir. */
export function cambiarElQueSigue(g: Game, sigue = elQueSigue()): boolean {
  if (sigue) elegirDesdeEste(sigue.premio, g);
  return sigue !== null;
}

/** Alguien cambió el juego de los premios que faltan: lo anotado para recargar se pone al día (`mundo/noche.ts`). */
export const CAMBIO_EL_DE_TODOS = "tinkazo:juego-de-los-que-faltan";

/** Desde este premio en adelante se juega con `g`. Los que tienen el suyo lo conservan, menos este. */
export function elegirDesdeEste(premio: string, g: Game): void {
  siempre = g;
  if (losPropios().has(clave(premio))) ponerJuegoDelPremio(premio, g);
  document.dispatchEvent(new Event(CAMBIO_EL_DE_TODOS));
}

/** El juego de los premios que no tienen el suyo, para anotarlo. */
export const elDeTodos = (): Game => siempre ?? app.game;

/**
 * Se recargó con la lista ya sellada: el juego de todos vuelve a ser el que era y cada premio conserva el suyo. Devuelve con cuál sale el
 * primero, o `null` si lo anotado no es un juego que se ofrezca.
 */
export function retomarElDeTodos(g: unknown, sellado: string, total: number, personas: number): Game | null {
  if (!esJuego(g)) return null;
  if (siempre === null) return g;
  siempre = g;
  return juegoDelPremio(elPrimero(sellado, total), { quedan: personas, todos: personas, premios: total });
}

/** Lo mismo para el primero, mientras se espera el número. Sin premios de a uno no hace nada. */
export function elegirEnLaEspera(sellado: string, total: number, g: Game): void {
  if (siempre !== null) elegirDesdeEste(elPrimero(sellado, total), g);
}

/** El sello se soltó. Devuelve el juego que era de todos, para que el sorteo que viene no herede el de un premio. */
export function terminarLosPremios(): Game | null {
  const g = siempre;
  siempre = null;
  return g;
}

/** Para las pruebas: como una página recién abierta. */
export function olvidarJuegosDeLosPremios(): void {
  propios = siempre = null;
}
