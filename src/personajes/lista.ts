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
 * estaban.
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
  const claves = nombres.map(claveSola);
  const dibujos = new Set<string>(), ropas = new Set<string>(), pelos = new Map<string, number>(), probados = new Map<string, Intento[]>();
  let lugar = 0;
  const suya = (k: Clave | null): Clave | null => {
    if (k === null) return null;
    const n = lugar++;
    // Quien se llama igual que otro prueba lo mismo: lo que ya se eligió no se elige de nuevo.
    const suyos = probados.get(k) ?? [];
    probados.set(k, suyos);
    for (let vuelta = 0; ; vuelta++) {
      const intento = (suyos[vuelta] ??= probar(`${k}${SEPARADOR}${vuelta}` as Clave));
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
  for (const k of claves) {
    van.push(suya(k));
    yield;
  }
  return van;
}

function probar(clave: Clave): Intento {
  const eleccion = elegir(clave), pelo = eleccion.pelo + eleccion.tonoPelo;
  return { clave, eleccion, pelo, ropa: pelo + eleccion.cuerpo + eleccion.tonoCuerpo, tomado: false };
}
