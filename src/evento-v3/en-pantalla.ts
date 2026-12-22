import type { Frozen, TandaEnPantalla } from "../state";
import { afueraDe, numeroDelEvento, quienesPueden, type EventoV3 } from "./estado";
import { elegir, posicionDeLinea } from "./lineas";
import { resolverTanda } from "./personas";

/**
 * Una tanda del evento, como la juega la pantalla del sorteo.
 *
 * La pantalla y los juegos trabajan con una lista cerrada (`Frozen`) y con los puestos de quienes ganan en ella. En la v3 esa
 * lista son solo quienes pueden salir en la tanda, así que ni su cantidad ni su huella son las que se sellaron. Lo que hace falta
 * para la cuenta de verdad viaja en `v3`, y la huella es la de la tanda, tal como quedó en la red: nunca se rehace con los
 * nombres de la pantalla.
 */

/** La lista cerrada de una tanda ya sellada. Lo que no sale del evento (el premio como se lee, la hora escrita, el logo) lo suma quien la usa. */
export function listaDeLaTanda(e: EventoV3, tanda: number): Omit<Frozen, "ts" | "at" | "prize"> & { v3: TandaEnPantalla } {
  const t = e.tandas[tanda - 1];
  if (!t) throw new RangeError("esa tanda no está sellada");
  const sala = e.apertura?.sala;
  return {
    names: [...quienesPueden(e, tanda).nombres],
    listHash: t.huella,
    round: Number(t.ronda),
    numWinners: t.premios.length,
    sealTx: t.sello.hash,
    v3: {
      evento: numeroDelEvento(e),
      tanda,
      ...(sala === undefined ? {} : { sala: BigInt(sala) }),
      cantidad: t.cantidad,
      afuera: afueraDe(e, tanda),
      premios: t.premios.length,
      suplentes: t.suplentes,
    },
  };
}

export interface GanadoresDeLaTanda {
  /** Los puestos de quienes se llevan un premio, en la lista de la pantalla y en el orden de los premios. */
  readonly ganadores: readonly number[];
  /** De qué premio es cada uno, por su posición en la tanda. */
  readonly premios: readonly number[];
}

/**
 * Quiénes se llevan los premios con el número ya comprobado. La cuenta elige líneas, y la misma persona puede tener varias: antes
 * de mostrar a nadie se pasa por la regla de participaciones (`personas.ts`), que saltea a quien ya tiene un premio de la tanda. Si
 * no alcanzan los suplentes, ese premio queda sin dueño y no está en el resultado: se sortea en otra tanda.
 */
export function ganadoresDeLaTanda(f: Pick<Frozen, "names" | "listHash" | "v3">, numero: { randomness: string }): GanadoresDeLaTanda {
  const t = f.v3;
  if (!t) throw new Error("la lista no es de una tanda");
  if (f.names.length !== t.cantidad - t.afuera.length) throw new RangeError("los nombres de la pantalla no son quienes pueden salir en la tanda");
  const lugares = t.premios + t.suplentes;
  const elegidas = elegir(numero.randomness, { evento: t.evento, tanda: t.tanda, huella: f.listHash, cantidad: t.cantidad, afuera: t.afuera, lugares });
  const puestoDe = (linea: number): number => {
    const puesto = posicionDeLinea(linea, t.afuera);
    if (puesto === null) throw new RangeError("salió alguien que no podía salir");
    return puesto;
  };
  const r = resolverTanda({ premios: t.premios, suplentes: t.suplentes, elegidas }, (linea) => f.names[puestoDe(linea)] ?? "", []);
  if (r === null) throw new RangeError("la tanda no se pudo resolver");
  const conDueno = r.duenos.flatMap((linea, premio) => (linea === null ? [] : [{ premio, ganador: puestoDe(linea) }]));
  return { ganadores: conDueno.map((x) => x.ganador), premios: conDueno.map((x) => x.premio) };
}
