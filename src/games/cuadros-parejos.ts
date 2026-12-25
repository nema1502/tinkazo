import { enPasoIntermedio, PASO_S } from "./en-hora";

/**
 * Los cuadros del show en un equipo que va justo. Puro: se prueba en Node.
 *
 * Dos cosas distintas, que juntas hacen que el mismo sorteo cuente lo mismo, en el mismo segundo, en todos los aparatos:
 *
 * - `Cadencia`: con la calidad mínima del 3D (`tres/calidad.ts`) el estadio dibuja veinticuatro veces por segundo, parejo, y
 *   deja pasar las demás vueltas de la pantalla. Lo que sobra es para el sonido.
 * - `pasosDelCuadro`: un cuadro que tardó más que un paso del juego se reparte en varios. Antes contaba como uno solo de 0,05 s,
 *   y una pantalla que dibujaba menos de veinte veces por segundo estiraba el show entero.
 */

/** Cuántos cuadros por segundo dibuja la calidad mínima. */
export const CUADROS_DEL_MINIMO = 24;
const CADA = 1000 / CUADROS_DEL_MINIMO;
/** Una vuelta de la pantalla que llega un poco antes de la hora vale: si no, a 60 Hz se perdería una de cada dos. */
const MARGEN = 4;

export class Cadencia {
  private toca = -1;

  /** Si en esta vuelta de la pantalla (`now`, en ms) hay que dibujar. La hora que sigue se cuenta desde la que tocaba, así no se corre. */
  dibuja(now: number): boolean {
    if (this.toca >= 0 && now < this.toca - MARGEN) return false;
    this.toca = this.toca < 0 || now - this.toca > CADA ? now + CADA : this.toca + CADA;
    return true;
  }
}

/** Un hueco suelto más largo que esto no es un cuadro lento: es la pestaña que estuvo escondida o la compu que se durmió. */
export const HUECO_MS = 1000;
/** En un equipo muy lento (`Repartidor`) un cuadro así de largo también se reparte. Más que esto, un hueco siempre. */
export const HUECO_SEGURO_MS = 4000;
/** Con esta cantidad de cuadros largos seguidos y la pestaña a la vista, es un equipo muy lento. Uno o dos son trabas sueltas. */
export const LARGOS_DE_UN_EQUIPO_LENTO = 3;
/**
 * Lo que entrega como mucho el primer cuadro largo que se reparte. Tres trabas de tres segundos y después nada se ven como un salto
 * de 1,5 s y no de 3, apenas más que el segundo que ya puede traer un cuadro cualquiera (`HUECO_MS`). Un equipo que dibuja cada
 * 1,3 s no pierde nada acá. Del siguiente en adelante, cada cuadro entrega todo lo que tardó.
 */
export const TOPE_AL_EMPEZAR_MS = 1500;

/**
 * Los pasos del juego, en segundos de reloj, para un cuadro que llegó `ms` después del anterior. Uno solo si entra en un paso.
 * Con un hueco (`HUECO_MS`), uno solo también: el show sigue donde estaba y no salta. `seguido`: los anteriores también
 * pasaron de `HUECO_MS`, y entonces no es un hueco (`Repartidor`).
 */
export function pasosDelCuadro(ms: number, seguido = false): number[] {
  if (!(ms > 0)) return [0];
  const s = ms / 1000;
  if (ms > (seguido ? HUECO_SEGURO_MS : HUECO_MS)) return [PASO_S];
  // Un pelo más que un paso no vale otro dibujo del juego entero: son los 50,1 ms de tres vueltas de una pantalla de 60 Hz.
  if (s <= PASO_S * 1.02) return [Math.min(PASO_S, s)];
  const n = Math.ceil(s / PASO_S - 1e-6);
  return Array.from({ length: n }, () => s / n);
}

/**
 * `pasosDelCuadro` para los cuadros de un show sin hora fija, uno atrás del otro (con hora fija manda la de la sala: `en-hora.ts`).
 * La pestaña que vuelve, la compu que se despierta o la que se traba dejan uno o dos cuadros larguísimos, y el show sigue donde
 * estaba. Un equipo que de verdad dibuja a menos de uno por segundo los deja todos así, y si cada uno contara como un hueco, el
 * show duraría veinte veces más: desde el tercero seguido se reparten. Un cuadro normal vuelve la cuenta a cero, así que quien
 * alterna uno de 900 ms y uno de 1.100 pierde los largos.
 */
export class Repartidor {
  /** Los cuadros largos que van seguidos. */
  private largos = 0;
  /** Ya se repartió uno de los largos que van seguidos. */
  private reparte = false;

  /** `oculta`: la pestaña está escondida, y ahí el show espera. */
  pasos(ms: number, oculta = false): number[] {
    this.largos = ms > HUECO_MS && !oculta ? this.largos + 1 : 0;
    if (this.largos === 0) this.reparte = false;
    if (this.largos < LARGOS_DE_UN_EQUIPO_LENTO || ms > HUECO_SEGURO_MS) return pasosDelCuadro(ms);
    const entrega = this.reparte ? ms : Math.min(ms, TOPE_AL_EMPEZAR_MS);
    this.reparte = true;
    return pasosDelCuadro(entrega, true);
  }
}

/** Lo que los pasos de en medio de un cuadro pueden atrasarse, en ms, contra el tiempo de juego que recuperan. */
export const HOLGURA_DE_CALCULO_MS = 100;

/**
 * Da los pasos de un cuadro (`pasosDelCuadro`): los de en medio sin dibujar el 3D, y el último, siempre, dibujando. Si los de en
 * medio vienen costando más que el tiempo de juego que recuperan, los que faltan se saltan: ahí cada cuadro pediría más pasos
 * que el anterior. Un equipo lento donde el paso cuesta menos de lo que dura, que son todos los que se midieron, los da siempre.
 */
export function darLosPasos(pasos: readonly number[], paso: (s: number) => void, ahora: () => number = () => performance.now()): void {
  const c0 = ahora();
  let recuperado = 0;
  for (let i = 0; i < pasos.length - 1 && ahora() - c0 <= recuperado + HOLGURA_DE_CALCULO_MS; i++) {
    enPasoIntermedio(() => paso(pasos[i] as number));
    recuperado += (pasos[i] as number) * 1000;
  }
  paso(pasos[pasos.length - 1] ?? 0);
}
