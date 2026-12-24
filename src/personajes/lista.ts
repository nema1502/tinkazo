/**
 * Las claves de una lista entera, para que dos personas de la misma lista no salgan iguales.
 *
 * La figura de siempre sale solo del nombre (`clave`). Esta función es aparte y la pide quien tiene la lista a la vista: a quien
 * saldría igual a alguien que ya está, o con un pelo muy repetido, le toca otra vuelta. Lo que devuelve es la clave de cada uno,
 * que se guarda o se manda entera: sin ella, otra pantalla dibujaría a la persona de su nombre a secas.
 *
 * Si alguien eligió su personaje no se mira acá: a los demás no les cambia nada, y lo pone `src/quien-es-quien.ts` en su lugar.
 *
 * Es siempre lo mismo para la misma lista en el mismo orden. No sabe qué lista es ni qué se hace con ella.
 */

import { claveSola, SEPARADOR, type Clave } from "./clave";
import { APELLIDO_PRIMERO, EN_DUDA, leerFila } from "./genero";
import { elegir, seVe, type Eleccion } from "./motor";

/** Una vuelta ya probada de un nombre. */
interface Intento {
  readonly clave: Clave;
  readonly eleccion: Eleccion;
  readonly pelo: string;
  readonly ropa: string;
  /** Ya hay alguien que se ve igual, y eso no cambia más. */
  tomado: boolean;
}

/** Las primeras vueltas buscan además que no se repita el pelo. Después alcanza con que no se repita la figura. */
const VUELTAS_CON_VARIEDAD = 40;
const VUELTAS = 9_999;

/**
 * La clave de cada nombre, en su orden. Sin nombre va `null`, como en `clave`. Sumar a alguien al final no cambia a los que ya
 * estaban, salvo que con esa persona la lista pase a leerse en otro orden (ver `formatosDe`).
 */
export function clavesDeLista(nombres: readonly (string | null | undefined)[]): (Clave | null)[] {
  const deAUna = clavesDeAUna(nombres);
  for (;;) {
    const { done, value } = deAUna.next();
    if (done) return value;
  }
}

/** Lo mismo, soltando después de cada persona: con una lista larga, quien la pide puede seguir en otro momento y no traba la página. */
export function* clavesDeAUna(nombres: readonly (string | null | undefined)[]): Generator<undefined, (Clave | null)[], undefined> {
  const claves = nombres.map(claveSola), formatos = yield* formatosDe(nombres, claves);
  const dibujos = new Set<string>(), ropas = new Set<string>(), pelos = new Map<string, number>(), probados = new Map<string, Intento[]>();
  let lugar = 0;
  const suya = (k: Clave | null, i: number): Clave | null => {
    if (k === null) return null;
    const n = lugar++, final = formatos[i] as string;
    // Quien se llama igual que otro prueba lo mismo: lo que ya se eligió no se elige de nuevo.
    const suyos = probados.get(k + final) ?? [];
    probados.set(k + final, suyos);
    for (let vuelta = 0; ; vuelta++) {
      const intento = (suyos[vuelta] ??= probar(`${k}${SEPARADOR}${vuelta}${final}` as Clave));
      if (intento.tomado && vuelta < VUELTAS) continue;
      const veces = pelos.get(intento.pelo) ?? 0;
      if (vuelta < VUELTAS_CON_VARIEDAD && (veces > 1 + n / 25 || (n < 60 && ropas.has(intento.ropa)))) continue;
      const dibujo = seVe(intento.eleccion);
      intento.tomado = true;
      if (vuelta < VUELTAS && dibujos.has(dibujo)) continue;
      dibujos.add(dibujo);
      ropas.add(intento.ropa);
      pelos.set(intento.pelo, veces + 1);
      return intento.clave;
    }
  };
  const van: (Clave | null)[] = [];
  for (const [i, k] of claves.entries()) {
    van.push(suya(k, i));
    yield;
  }
  return van;
}

function probar(clave: Clave): Intento {
  const eleccion = elegir(clave), pelo = eleccion.pelo + eleccion.tonoPelo;
  return { clave, eleccion, pelo, ropa: pelo + eleccion.cuerpo + eleccion.tonoCuerpo, tomado: false };
}

/**
 * Lo que va al final de cada clave: nada si la lista va con el nombre primero, el separador si va con el apellido primero y el
 * separador con un signo de pregunta si no se sabe. Lo dice la lista entera, porque una fila sola casi nunca alcanza.
 */
function* formatosDe(nombres: readonly (string | null | undefined)[], claves: readonly (Clave | null)[]): Generator<undefined, string[], undefined> {
  const total = claves.filter((k) => k !== null).length;
  const enMayusculas = nombres.map((nombre) => (nombre ?? "") === (nombre ?? "").toUpperCase());
  const mezclada = claves.some((k, i) => k !== null && !enMayusculas[i]);
  const votos = [0, 0];
  // Un curso en mayúsculas pegado junto con la profe vota aparte: los adultos no le dan vuelta la lista a nadie.
  const grupos: number[] = [];
  for (const [i, k] of claves.entries()) {
    yield;
    if (k === null) {
      grupos.push(0);
      continue;
    }
    const fila = leerFila(k), grupo = +(mezclada && !!enMayusculas[i] && fila.palabras.length > 1);
    if (!fila.sinConfirmar && !fila.conTitulo) votos[grupo]! += fila.voto;
    grupos.push(grupo);
  }
  return grupos.map((grupo) => {
    const suma = votos[grupo]!;
    // Hace falta más de una fila de cada cuatro para el apellido primero, y más de una de cada ocho para el nombre primero.
    if (suma > 1 + total / 4) return SEPARADOR + APELLIDO_PRIMERO;
    return suma < -3 - total / 8 ? "" : SEPARADOR + EN_DUDA;
  });
}
