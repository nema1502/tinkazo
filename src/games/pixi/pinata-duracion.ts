import { hastaDondeLlega } from "../../estiramiento";

/**
 * Cuánto dura de verdad la Piñata, sin su plan: lo que el selector de duración promete antes de jugar (`src/duraciones.ts`, que carga la
 * portada). Solo cuentas, sin Pixi y sin el DOM.
 *
 * Con pocos dulces que soltar (poca gente, o casi tantos premios como personas) hay pocos palos, y ni con todo lo que se deja estirar llega a
 * la duración elegida. Ahí se dice lo que va a durar, y el juego no cambia. `lo-que-dura.test.ts` lo compara con el juego.
 */

/** Los segundos que no se estiran: el cartel de quien gana y la tarjeta de cómo se juega. */
const FIJOS = 3 + 3.5;

/**
 * Lo que dura sin estirar y hasta el cartel, en la mitad de lo que mueven los arcos: la colgada, los palos (`planPalos`), la rotura y el baile de las luces.
 * Cuando el palo cambia de manos se suma a lo más un par de segundos, y casi siempre nada: no se cuenta.
 */
function duracionBase(n: number, premios: number): number {
  const caen = Math.max(0, n - premios - 1), todos = Math.max(Math.min(9, 5 + Math.floor(n / 6)), n <= 18 ? Math.ceil(caen / 2) + 1 : 0);
  const base = premios > 1 && caen > 3 ? Math.min(todos, caen) : todos, golpes = Math.min(base, caen);
  // Con menos dulces que palos, uno al aire antes de cada golpe. Sin ninguno, dos.
  let palos = golpes === 0 ? 2.2 : caen < base ? golpes * 1.1 : 0;
  for (let i = 0; i < golpes; i++) palos += Math.max(0.75, 1.9 - i * 0.17);
  return 3 + 0.5 + palos + 0.6 + 2.2 + (golpes > 1 ? 1 : 0.3);
}

/** Los segundos de show con `n` personas y `premios` premios si la duración elegida apunta a `meta`: esa, o la más cercana a la que el juego llega. */
export const segundosPinata = (meta: number, n: number, premios: number): number => (n >= 2 ? hastaDondeLlega(meta, duracionBase(n, premios), FIJOS) : meta);
