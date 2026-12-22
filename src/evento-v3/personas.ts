import { resolveAbsences } from "../protocol/v3/ausencias";
import { groupOf } from "../protocol/v3/participaciones";

/**
 * Las participaciones de una misma persona dentro de una tanda, y quién se lleva cada premio (docs/protocolo-v3.md §8.2 y
 * §8.5). Es la única función que lo decide: la usan la pantalla, el celular de quien mira y la página que comprueba, para que
 * los tres digan siempre lo mismo.
 *
 * El contrato no ve nombres y cuenta cada línea por separado. Si Ana tiene tres líneas puede salir dos veces, o quedar de
 * suplente de ella misma. Por eso, al dar un premio se saltea a todo suplente que ya tiene otro premio de esa tanda o que es
 * la misma persona que no estaba, y ese lugar se declara también. Se revisa al salir los nombres y después de cada No está.
 *
 * Al salir los nombres se reparte como la página de comprobación cuando nadie cerró el evento (`repeatNotices`, §8.5): desde el
 * premio mayor, cada persona se queda con el primero que le toca y los demás pasan al suplente que sigue. Después de un No está
 * no: la sala ya vio los otros premios, así que ninguno cambia de manos y cede el suplente recién llamado. Como se declara, la
 * página dice lo mismo.
 */

/**
 * La persona de una línea: lo que va antes de « (k/m)», leído con la regla del protocolo, o la línea entera. Así «Ana» y
 * «Ana (1/2)» son la misma, igual que en el protocolo (`groupsByLine`): quien ganó como «Ana» no vuelve a entrar cuando se pega la
 * lista otra vez y ahora tiene dos participaciones. El retiro queda con su motivo en el plan y el nombre en lo que dice `leerCuadro`.
 */
export const personaDe = (linea: string): string => groupOf(linea) ?? linea;

/** Cuántas líneas tiene cada persona, una cifra por persona. */
export function lineasPorPersona(lineas: Iterable<string>): number[] {
  const cuantas = new Map<string, number>();
  for (const linea of lineas) cuantas.set(personaDe(linea), (cuantas.get(personaDe(linea)) ?? 0) + 1);
  return [...cuantas.values()];
}

/** Cuántas personas distintas hay en unas líneas. */
export const cuantasPersonas = (lineas: Iterable<string>): number => lineasPorPersona(lineas).length;

/** Lo que salió en una tanda. */
export interface Elegidas {
  readonly premios: number;
  readonly suplentes: number;
  /** Las líneas elegidas, por lugar: primero los premios, después los suplentes. */
  readonly elegidas: readonly number[];
}

/**
 * Por qué se declaró un lugar:
 * - `no-estaba`: se tocó No está.
 * - `otro-premio`: esa persona ya tenía otro premio de la misma tanda.
 * - `misma-persona`: es otra línea de alguien que no estaba.
 */
export type MotivoDeAusencia = "no-estaba" | "otro-premio" | "misma-persona";

export interface AusenciaLeida {
  /** El lugar declarado, por su posición en la tanda. */
  readonly lugar: number;
  /** La línea de ese lugar. */
  readonly linea: number;
  readonly motivo: MotivoDeAusencia;
  /** El premio que cambió de manos, por su posición en la tanda. */
  readonly premio: number;
  /** La línea que lo recibió en ese paso, o null si no quedaban suplentes. */
  readonly para: number | null;
}

export interface ResultadoDeLaTanda {
  /** Lo que se declara en el sello siguiente o en el cierre, en su orden. */
  readonly ausencias: readonly AusenciaLeida[];
  /** Por cada premio, el lugar de quien se lo lleva, o null si quedó sin dueño. */
  readonly lugares: readonly (number | null)[];
  /** Por cada premio, la línea de quien se lo lleva, o null si quedó sin dueño. */
  readonly duenos: readonly (number | null)[];
  /** Los premios que quedaron sin dueño, por su posición en la tanda. */
  readonly sinDueno: readonly number[];
  /** Las líneas que no vuelven a entrar: los premios y los suplentes que se llamaron. */
  readonly usadas: readonly number[];
  /** Cuántos suplentes quedan sin llamar. */
  readonly suplentesLibres: number;
}

/**
 * Lee las ausencias ya declaradas, en su orden, y dice por qué fue cada una. El motivo no está en la red: sale de los nombres
 * y de quién tenía cada premio en ese momento. Una lista que no sigue la regla del protocolo devuelve null.
 */
export function leerAusencias(tanda: Elegidas, nombreDe: (linea: number) => string, declaradas: readonly number[]): ResultadoDeLaTanda | null {
  const { premios, suplentes, elegidas } = tanda;
  if (elegidas.length !== premios + suplentes) throw new RangeError("las líneas elegidas son tantas como los premios más los suplentes");
  const lineaEn = (lugar: number): number => elegidas[lugar] as number;
  const personaEn = (lugar: number): string => personaDe(nombreDe(lineaEn(lugar)));
  const final = resolveAbsences(premios, suplentes, declaradas);
  if (final === null) return null;
  const ausencias: AusenciaLeida[] = [];
  const noEstaban = new Set<string>();
  let antes = resolveAbsences(premios, suplentes, []);
  declaradas.forEach((lugar, k) => {
    const despues = resolveAbsences(premios, suplentes, declaradas.slice(0, k + 1));
    // Si la lista entera vale, también vale cada una de sus partes.
    if (!antes || !despues) return;
    const premio = antes.owners.indexOf(lugar);
    const persona = personaEn(lugar);
    let motivo: MotivoDeAusencia = "no-estaba";
    if (noEstaban.has(persona)) motivo = "misma-persona";
    else if (antes.owners.some((o) => o !== null && o !== lugar && personaEn(o) === persona)) motivo = "otro-premio";
    else noEstaban.add(persona);
    const nuevo = despues.owners[premio] ?? null;
    ausencias.push({ lugar, linea: lineaEn(lugar), motivo, premio, para: nuevo === null ? null : lineaEn(nuevo) });
    antes = despues;
  });
  return {
    ausencias,
    lugares: final.owners,
    duenos: final.owners.map((o) => (o === null ? null : lineaEn(o))),
    sinDueno: final.vacant,
    usadas: elegidas.slice(0, premios + final.consumed),
    suplentesLibres: suplentes - final.consumed,
  };
}

/**
 * Quién se lleva cada premio después de cada No está. `tocadas` son los lugares que se tocaron, en orden: cada uno tenía un
 * premio en ese momento. Los que ceden por ser de la misma persona se suman solos, cada uno en su momento, y con todo sale la
 * lista que se declara. Un toque sobre un lugar que no tenía ningún premio devuelve null.
 */
export function resolverTanda(tanda: Elegidas, nombreDe: (linea: number) => string, tocadas: readonly number[]): ResultadoDeLaTanda | null {
  const { premios, suplentes, elegidas } = tanda;
  /** De quién es cada lugar. */
  const personas = elegidas.map((linea) => personaDe(nombreDe(linea)));
  const declaradas: number[] = [];
  const noEstaban = new Set<string>();
  const duenos = (): readonly (number | null)[] => resolveAbsences(premios, suplentes, declaradas)?.owners ?? [];
  /** Pasa un premio al suplente que sigue mientras quien lo tiene no estuviera, o ya se lleve alguno de los `otros`. */
  const acomodar = (premio: number, otros: (otro: number) => boolean): void => {
    for (let ahora = duenos(); ; ahora = duenos()) {
      const lugar = ahora[premio] ?? null;
      if (lugar === null) return;
      const quien = personas[lugar] as string;
      if (!noEstaban.has(quien) && !ahora.some((o, p) => o !== null && otros(p) && personas[o] === quien)) return;
      declaradas.push(lugar);
    }
  };
  // Al salir los nombres nadie vio nada todavía: mandan los premios mayores.
  for (let premio = 0; premio < premios; premio++) acomodar(premio, (otro) => otro < premio);
  for (const lugar of tocadas) {
    const premio = duenos().indexOf(lugar);
    if (premio < 0) return null;
    noEstaban.add(personas[lugar] as string);
    acomodar(premio, (otro) => otro !== premio);
  }
  return leerAusencias(tanda, nombreDe, declaradas);
}
