import { hastaDondeLlega } from "../../estiramiento";

/**
 * Cuánto dura de verdad el Trompo: lo que el selector de duración promete antes de jugar (`src/duraciones.ts`, que carga la portada). Solo
 * cuentas, sin Pixi y sin el DOM.
 *
 * Entre pocas personas hay pocos choques, y ni con todo lo que se deja estirar llega a Épico, ni entre dos o tres a Normal. Ahí se dice lo que
 * va a durar, y el juego no cambia. `lo-que-dura.test.ts` lo compara con el juego.
 */

/** Los segundos que no se estiran: el cartel de quien gana y la tarjeta de cómo se juega. */
const FIJOS = 3 + 3.5;

/** Lo que dura sin estirar y hasta el cartel, en la mitad de lo que mueven los arcos, con las paradas de los golpes y la cámara lenta del último. */
function duracionBase(n: number, premios: number): number {
  const varios = premios >= 2 && premios <= n, radio = Math.max(0.035, Math.min(0.13, Math.sqrt(0.3 / n)));
  // Con muchos premios no llegan todos al final bailando: los que entran en la ronda (`losQueLlegan`, trompo-historia.ts). Si ganan todas
  // las personas y entran, llegan todas y nadie se cae.
  const llegan = varios ? Math.min(premios + 1, n, n > 60 ? 11 : Infinity, Math.floor(Math.PI / Math.asin(radio / (0.87 - radio)))) : 2;
  // Con varios, cada premio tiene su golpe (`paraLosGolpes`).
  const golpes = varios ? Math.min(0.8, 0.32 * ((llegan >= n ? n : llegan - 1) - 1)) : 0;
  // Entre dos, del tiro al mano a mano. El duelo suma un choque.
  if (n === 2) return 2.2 + 7.3 + 1.6 + golpes + 0.69 + 1.24;
  const pelea = Math.min(7.8, Math.max(2.6, 2.6 + (n - llegan) * 0.32));
  return 4.6 + pelea + 3 + 1.6 + golpes + 0.69 + 0.45;
}

/** Los segundos de show con `n` personas y `premios` premios si la duración elegida apunta a `meta`: esa, o la más cercana a la que el juego llega. */
export const segundosTrompo = (meta: number, n: number, premios: number): number => (n >= 2 ? hastaDondeLlega(meta, duracionBase(n, premios), FIJOS) : meta);
