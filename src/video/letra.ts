/** Cómo entra un texto en su lugar: del tamaño más grande que se pueda, en pocos renglones y nunca cortado. */

import { formasDeNombres } from "../games/formas-de-nombre";
import { grafemas } from "../games/nombres";

/** La letra del sistema, la misma del sitio. */
export const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Cuánto mide un texto con la letra a un píxel. */
export type Medir = (texto: string) => number;

export interface Lugar {
  readonly ancho: number;
  /** El tamaño más grande, en píxeles. */
  readonly max: number;
  readonly renglones: number;
  /** El alto que hay. Sin decirlo, lo que haga falta. */
  readonly alto?: number;
  /** Hasta este tamaño se achica antes de partir una palabra, aunque quede bastante más chica. */
  readonly entera?: number;
}
export interface Acomodado {
  readonly px: number;
  readonly lineas: readonly string[];
}

/** El alto de un renglón, en tamaños de letra. */
export const RENGLON = 1.06;

/** Los pedazos de un texto que van enteros: las palabras y, en una con guiones, lo que hay entre ellos. Cada uno dice si va pegado al anterior. */
const pedazos = (texto: string): { pedazo: string; pegado: boolean }[] =>
  texto.split(/\s+/u).filter(Boolean).flatMap((palabra) => (palabra.match(/[^-]+-*|-+/gu) ?? []).map((pedazo, i) => ({ pedazo, pegado: i > 0 })));

/** Parte un texto en renglones que entran en `ancho`. Una palabra que sola no entra se parte por una letra entera. */
function partir(texto: string, ancho: number, medir: Medir): string[] {
  const salida: string[] = [];
  let va = "";
  for (const { pedazo: palabra, pegado } of pedazos(texto)) {
    const junto = va ? `${va}${pegado ? "" : " "}${palabra}` : palabra;
    if (medir(junto) <= ancho) {
      va = junto;
      continue;
    }
    if (va) salida.push(va);
    va = "";
    for (const letra of grafemas(palabra)) {
      if (va && medir(va + letra) > ancho) {
        salida.push(va);
        va = "";
      }
      va += letra;
    }
  }
  if (va) salida.push(va);
  return salida;
}

/** Reparte las palabras para que los renglones midan parecido y no quede una sola abajo. Cambia la lista que recibe. */
function parejos(lineas: string[], texto: string, larga: number, medir: Medir): void {
  const cuantos = lineas.length, ancho = Math.max(...lineas.map(medir));
  if (cuantos < 2) return;
  for (let k = 0.5; k < 1; k += 0.02) {
    const otras = partir(texto, Math.max(larga, ancho * k), medir);
    if (otras.length === cuantos) {
      lineas.splice(0, cuantos, ...otras);
      return;
    }
  }
}

/** El tamaño más grande con que un texto entra en su lugar sin partir una palabra, salvo que por eso quede bastante más chico (`entera` dice cuánto se aguanta). */
export function acomodar(texto: string, lugar: Lugar, medir: Medir): Acomodado {
  const larga = Math.max(0, ...pedazos(texto).map((p) => medir(p.pedazo)));
  let mejor: Acomodado | undefined;
  for (let px = Math.floor(lugar.max); px >= 8; px--) {
    const lineas = partir(texto, lugar.ancho / px, medir);
    if (lineas.length > lugar.renglones || lineas.length * px * RENGLON > (lugar.alto ?? Infinity)) continue;
    const entera = larga * px <= lugar.ancho;
    if (entera) parejos(lineas, texto, larga, medir);
    mejor ??= { px, lineas };
    if (entera) return px >= Math.min(mejor.px * 0.7, lugar.entera ?? Infinity) ? { px, lineas } : mejor;
  }
  return mejor ?? { px: 8, lineas: partir(texto, lugar.ancho / 8, medir).slice(0, lugar.renglones) };
}

/** Hasta cuántas letras va entero el nombre de quien ganó: si es una sola persona, tiene toda la pantalla, y dos se la reparten. */
const LARGO_ENTERO = [0, 48, 32] as const;

/** El nombre de quien ganó: entero y, si son varios y no entra, su primer nombre y su primer apellido. */
export function nombresParaGanar(participantes: readonly string[], personas: readonly number[]): string[] {
  const formas = formasDeNombres(participantes), tope = LARGO_ENTERO[personas.length] ?? 0;
  return personas.map((i) => {
    const f = formas[i];
    if (!f) return "";
    return grafemas(f.entero).length <= tope ? f.entero : f.apellido;
  });
}

/** Hasta cuántas letras entran en un rótulo del juego. */
const LARGO_CORTO = 20;

/** El nombre corto de cada persona, para los rótulos del juego. Uno que no entra ni así termina en puntos: entero va si gana. */
export const nombresCortos = (participantes: readonly string[]): string[] => formasDeNombres(participantes).map((f) => {
  const entra = [f.apellido, f.inicial].find((n) => grafemas(n).length <= LARGO_CORTO);
  return entra ?? `${grafemas(f.apellido).slice(0, LARGO_CORTO - 2).join("")}…`;
});
