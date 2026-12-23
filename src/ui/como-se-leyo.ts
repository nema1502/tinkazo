import { esLineaDePersona } from "../campana/forma-persona";
import { nombreDeLaLinea, paraMostrar } from "../equipos/etiquetas";
import { ES_CUENTA } from "../equipos/modelo";
import { modesVisible } from "../modos/bandera";
import { unaVezCadaUno } from "../participaciones";
import type { Clave } from "../personajes/clave";
import type { SuGente } from "./ventanas/enganche";

/**
 * Quién ganó en cada tarjeta de Mis sorteos: el mismo personaje que se vio en el juego (`../quien-es-quien.ts`), que sale de la lista tal
 * como se leyó ahí.
 *
 * Lo guardado es lo que se selló. Una cuenta de equipo o una línea de persona se vieron en el juego con su nombre, y ese nombre no queda
 * con el sorteo: si esta pestaña ya no lo tiene, no se sabe quién fue y va el hueco neutro, sin inventarle una cara.
 */
type Claves = readonly (Clave | null)[];
interface Fila { listHash: string; names?: readonly string[]; winners?: readonly string[]; winnerSpots?: readonly number[] }

/** Una tarjeta recién escrita a la que le falta su gente. */
export interface SinSuGente {
  /** La lista como se leyó en el juego. */
  lista(): readonly string[];
  /** Cómo se leyó a cada uno de los que ganaron, o `null` si ya no se sabe. */
  readonly suyos: readonly (string | null)[];
  /** Ya se sabe quiénes son: devuelve su dibujo. */
  llegan(claves: Claves): string;
  /** No se va a saber por ahora: el hueco neutro de cada uno, sin recordarlo. */
  sinSaber(): string;
}
/** Quién ganó en cada tarjeta ya dibujada: Mis sorteos se vuelve a pintar entero muchas veces, y así la gente sale en el acto. */
const sabidas = new Map<string, Claves>();
let faltan: SinSuGente[] = [];

/** La gente de una tarjeta. `null` si la lista no está en este aparato. */
export function suGenteDe({ listHash, names, winners = [], winnerSpots = [] }: Fila): SuGente | null {
  if (!names?.length) return null;
  const comoSeLeyo = (k: number): string | null => {
    const lugar = winnerSpots[k] ?? -1, linea = names[lugar >= 0 ? lugar : names.indexOf(winners[k] ?? "")];
    if (linea === undefined) return null;
    return nombreDeLaLinea(linea) ?? (ES_CUENTA.test(linea) || esLineaDePersona(linea) ? null : linea);
  };
  return (cuantos, dibujar) => {
    const suyos = unaVezCadaUno(winners, modesVisible()).slice(0, cuantos).map(comoSeLeyo), cual = JSON.stringify([listHash, suyos]);
    const ya = suyos.some((n) => n !== null) ? sabidas.get(cual) : suyos.map(() => null);
    if (ya) return dibujar(ya);
    return faltan.push({ lista: () => paraMostrar(names), suyos, llegan: (claves) => (sabidas.set(cual, claves), dibujar(claves)), sinSaber: () => dibujar(suyos.map(() => null)) }) - 1;
  };
}

/** Con las tarjetas ya escritas en `lista`: a las que les falta su gente les llega cuando están por verse. */
export function ponerLaGente(lista: HTMLElement): void {
  // Los lugares se toman ahora: si la lista se vuelve a pintar mientras esto baja, los de antes ya no están y nadie cae en el de otro.
  const estas = faltan, cajas = lista.querySelectorAll<HTMLElement>("[data-falta]");
  faltan = [];
  if (estas.length) void import("./gente-de-las-tarjetas").then((m) => m.vestirTarjetas(cajas, estas)).catch((e: unknown) => {
    console.warn("[mis sorteos] sin la gente", e);
    for (const caja of cajas) {
      caja.innerHTML = estas[Number(caja.dataset.falta)]?.sinSaber() ?? "";
      delete caja.dataset.falta;
    }
  });
}
