import { groupOf, resolveAbsences } from "../protocol/v3";

/**
 * Las participaciones de una misma persona dentro de una tanda, y quién se lleva cada premio (docs/protocolo-v3.md §8.2 y
 * §8.5). Es la única función que lo decide: la usan la pantalla, el celular de quien mira y la página que comprueba, para que
 * los tres digan siempre lo mismo.
 *
 * El contrato no ve nombres y cuenta cada línea por separado. Si Ana tiene tres líneas puede salir dos veces, o quedar de
 * suplente de ella misma. Por eso, al dar un premio se saltea a todo suplente que ya tiene otro premio de esa tanda o que es
 * la misma persona que no estaba, y ese lugar se declara también. Se revisa al salir los nombres y después de cada No está.
 */

/**
 * La persona de una línea: lo que va antes de « (k/m)», leído con la regla del protocolo, o la línea entera.
 *
 * Es a propósito más estricto que el protocolo, que no agrupa una línea sin sufijo: acá «Ana» y «Ana (1/2)» son la misma
 * persona. Así, quien ganó como «Ana» no vuelve a entrar cuando se pega la lista otra vez y ahora tiene dos participaciones.
 * Nunca incumple la regla del protocolo, y el retiro queda con su motivo en el plan y el nombre en lo que dice `leerCuadro`.
 */
export const personaDe = (linea: string): string => groupOf(linea) ?? linea;

/** Cuántas personas distintas hay en unas líneas. */
export const cuantasPersonas = (lineas: Iterable<string>): number => new Set([...lineas].map(personaDe)).size;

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
 * El lugar que hay que declarar sin que nadie lo toque, o null si no hay ninguno. Entre dos lugares de la misma persona cede el
 * de número más alto: entre dos premios, se queda con el mayor. Entre un premio y un suplente recién llamado cede el suplente,
 * así a nadie se le saca un premio que ya se mostró.
 */
function lugarQueSobra(duenos: readonly (number | null)[], personaEn: (lugar: number) => string, noEstaban: ReadonlySet<string>): number | null {
  const tiene = new Map<string, number>();
  for (const lugar of duenos) {
    if (lugar === null) continue;
    const persona = personaEn(lugar);
    if (noEstaban.has(persona)) return lugar;
    const otro = tiene.get(persona);
    if (otro !== undefined) return Math.max(lugar, otro);
    tiene.set(persona, lugar);
  }
  return null;
}

/**
 * Quién se lleva cada premio después de cada No está. `tocadas` son los lugares que se tocaron, en orden: cada uno tenía un
 * premio en ese momento. Los que ceden por ser de la misma persona se suman solos, cada uno en su momento, y con todo sale la
 * lista que se declara. Un toque sobre un lugar que no tenía ningún premio devuelve null.
 */
export function resolverTanda(tanda: Elegidas, nombreDe: (linea: number) => string, tocadas: readonly number[]): ResultadoDeLaTanda | null {
  const { premios, suplentes, elegidas } = tanda;
  const personaEn = (lugar: number): string => personaDe(nombreDe(elegidas[lugar] as number));
  const declaradas: number[] = [];
  const noEstaban = new Set<string>();
  const duenos = (): readonly (number | null)[] => resolveAbsences(premios, suplentes, declaradas)?.owners ?? [];
  const acomodar = (): void => {
    for (let sobra = lugarQueSobra(duenos(), personaEn, noEstaban); sobra !== null; sobra = lugarQueSobra(duenos(), personaEn, noEstaban)) {
      declaradas.push(sobra);
    }
  };
  acomodar();
  for (const lugar of tocadas) {
    if (!duenos().includes(lugar)) return null;
    noEstaban.add(personaEn(lugar));
    declaradas.push(lugar);
    acomodar();
  }
  return leerAusencias(tanda, nombreDe, declaradas);
}
