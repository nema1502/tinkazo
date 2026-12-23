import { enEnsayo, enStand } from "../ensayo-modo";
import { isSecretSanta } from "../modos/amigo";
import { hayUnEventoEnPantalla } from "../sorteo-clave";
import { salenJuntos } from "./como-salen";

/** Lo que decide si los premios van de a uno: lo que se sella o, antes de sellar, lo que se sellaría. */
export interface SorteoDeVariosPremios {
  /** Cuántas personas hay en la lista. */
  personas: number;
  /** Cuántos ganan. */
  premios: number;
  /** El premio escrito: con él se reconoce un Amigo secreto. */
  premio: string;
  /** Si el resultado es un orden de turnos. */
  turnos: boolean;
  /** Si es el sorteo de una campaña: su panel muestra todos los lugares juntos. */
  deCampana: boolean;
}

/**
 * Si este sorteo puede ir de a un premio por show: entonces se elige cómo salen (`como-salen.ts`).
 *
 * La tanda de un evento de la v3 nunca es un orden de turnos ni un Amigo secreto, aunque salgan todos (`modos/turnos.ts`).
 */
export function puedenIrDeAUno(s: SorteoDeVariosPremios): boolean {
  const saleTodoJunto = !hayUnEventoEnPantalla() && (s.turnos || isSecretSanta(s.personas, s.premios, s.premio));
  return s.premios > 1 && !saleTodoJunto && !enEnsayo() && !enStand() && !s.deCampana;
}

/**
 * Si los premios se muestran de a uno, un lugar por show con Siguiente premio (issue #102). Hace falta más de un premio, y
 * no van de a uno un orden de turnos, un Amigo secreto (no hay show ni lugares, el resultado es el reparto entero), el
 * ensayo, el stand ni una campaña, que muestran el resultado completo. Es una sola regla para el sorteo (`sortear` en
 * draw.ts, que con ella arma la tarjeta y los shows) y para la vitrina de juegos (`ficha.ts`), que antes de sellar promete
 * la frase del show que va a salir: si cada uno tuviera la suya, la vitrina podría prometer otra cosa que la tarjeta.
 *
 * Desde el #809 los premios también pueden salir todos en un solo juego, si así vienen elegidos (`como-salen.ts`). Entonces no van
 * de a uno. Yendo de a uno, qué lugares muestra cada show (el que sigue, o juntos los que faltan) lo dice `orden-de-premios.ts`.
 */
export function losPremiosVanDeAUno(s: SorteoDeVariosPremios): boolean {
  return puedenIrDeAUno(s) && !salenJuntos(s.premio);
}
