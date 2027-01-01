/**
 * Dónde se para cada persona en el mundo sin WebGL. Puro: se prueba en Node.
 *
 * Filas parejas, de atrás hacia adelante, con el nombre debajo de cada figura. Cuantos menos quedan, más grandes: es el
 * acercamiento de cámara de este show. Nadie tapa a nadie y ningún nombre queda debajo de otra figura.
 */
export interface Pantalla {
  w: number;
  h: number;
  /** Lo que ocupan la barra de arriba y el relator. */
  arriba: number;
  abajo: number;
}

export interface Lugar {
  /** El medio de los pies de la figura. */
  x: number;
  y: number;
  /** El lado del cuadrado de la figura. */
  lado: number;
}

export interface Formacion {
  lugares: Lugar[];
  /** El tamaño de letra de los nombres y lo que mide de ancho cada lugar. */
  letra: number;
  ancho: number;
}

/** Lo que ocupan la barra de arriba, con el contador debajo, y el relator. En un celular girado el contador va en la barra. */
export function pantallaDelMundo(w: number, h: number): Pantalla {
  const arriba = esBaja(h) ? 74 : Math.round(102 + 1.5 * Math.min(40, Math.max(17, h * 0.027)));
  return { w, h, arriba, abajo: h > w * 1.1 ? 124 : esBaja(h) ? 96 : 112 };
}
/** Una pantalla baja (un celular girado), en píxeles. `vista.ts` se lo dice a `mundo.css`. */
const BAJA = 520;
export const esBaja = (h: number): boolean => h < BAJA;

/** La letra de la casa: 2,6 % del alto en una pantalla ancha, 17 px en un celular parado. */
export const letraDelNombre = (p: Pick<Pantalla, "w" | "h">): number => (p.h > p.w * 1.1 ? 17 : Math.max(17, Math.round(p.h * 0.027)));

/** Lo menos que mide una figura. */
const LADO_MINIMO = 40;
/** Lo que piden los nombres de quienes se van a ver: el ancho de un lugar, en letras, y en cuántos renglones van. */
export interface Rotulos {
  letras: number;
  renglones: number;
}
/** Un nombre corriente: diez letras de ancho, que es lo que mide un apellido, y dos renglones. */
export const ROTULO: Rotulos = { letras: 5.4, renglones: 2 };
/** Lo más ancho que se le da a un lugar por un nombre: una palabra que ni así entra se parte. */
const LETRAS_MAX = 7.6;
/** El alto de los nombres, en letras: los renglones y el aire que los separa de la fila de adelante. */
const altoDelRotulo = (r: Rotulos): number => 0.83 + 1.06 * r.renglones;

/** Lo que piden estos nombres. `medir`: el ancho de un texto, en letras. `partir`: los renglones de un nombre en ese ancho, en letras. */
export function rotulosDe(nombres: readonly string[], medir: (s: string) => number, partir: (s: string, ancho: number) => readonly string[]): Rotulos {
  let letras = ROTULO.letras;
  for (const n of nombres) for (const palabra of n.split(/[\s_-]+/u)) letras = Math.max(letras, medir(palabra) + 0.95);
  letras = Math.min(LETRAS_MAX, letras);
  let renglones = 1;
  for (const n of nombres) renglones = Math.max(renglones, partir(n, letras - 0.7).length);
  return { letras, renglones };
}

function formar(m: number, filas: number, p: Pantalla, letra: number, r: Rotulos): { lado: number; col: number; ancho: number } | null {
  const col = Math.ceil(m / filas);
  const ancho = (p.w * 0.96) / col;
  if (ancho < letra * r.letras) return null;
  const util = p.h - p.arriba - p.abajo;
  // Con pocas filas la gente deja ver el mundo: no pasa de cuatro quintos del alto. Con muchas, usa todo.
  const alto = (filas <= 2 ? util * 0.8 : util) / filas;
  const lado = Math.min(ancho * 0.98, alto - letra * altoDelRotulo(r), p.h * 0.27);
  return lado >= LADO_MINIMO ? { lado, col, ancho } : null;
}

/** Cuántas personas entran como mucho en esta pantalla con su nombre a la letra de la casa. */
export function cuantasEntran(p: Pantalla, r: Rotulos = ROTULO): number {
  const letra = letraDelNombre(p);
  const col = Math.max(1, Math.floor((p.w * 0.96) / (letra * r.letras)));
  const filas = Math.max(1, Math.floor((p.h - p.arriba - p.abajo) / (LADO_MINIMO + letra * altoDelRotulo(r))));
  return Math.min(48, col * filas);
}

/** La foto de la pista (`public/juegos/mundo/race.webp`): su forma, y a qué altura empieza la tierra. */
const FOTO = { forma: 16 / 9, tierra: 0.41 };
/** Cuánto más alta que la pantalla va esa foto, y cuánto se acerca como mucho. Lo primero también lo mira `mundo.css`. */
const ALTO_DE_LA_FOTO = 1.12, CERCA = 1.12;

/**
 * Cómo mira la cámara de la carrera. Con pocas llamas se ve el nevado entero. Con muchas, baja y se acerca lo justo para que la fila de atrás
 * también corra por la tierra, y nadie quede parado en el cielo. `pisa`: a qué altura tiene los pies esa fila, en píxeles.
 */
export function encuadre(p: Pick<Pantalla, "w" | "h">, pisa: number): { baja: number; cerca: number } {
  const alto = ALTO_DE_LA_FOTO * p.h, sobra = alto - p.h, tierra = Math.max(alto, p.w / FOTO.forma) * (1 - FOTO.tierra), falta = alto - tierra - pisa;
  return falta > sobra ? { baja: sobra, cerca: Math.min(CERCA, (p.h - pisa) / tierra) } : { baja: Math.max(0, falta), cerca: 1 };
}

/** La formación de `m` personas: la cantidad de filas que deja las figuras más grandes. */
export function acomodar(m: number, p: Pantalla, r: Rotulos = ROTULO): Formacion {
  const letra = letraDelNombre(p);
  if (m <= 0) return { lugares: [], letra, ancho: p.w };
  let mejor: { lado: number; col: number; ancho: number; filas: number } | null = null;
  for (let filas = 1; filas <= m; filas++) {
    const f = formar(m, filas, p, letra, r);
    if (f && (!mejor || f.lado > mejor.lado * 1.02)) mejor = { ...f, filas };
  }
  // No entran ni a lo mínimo (una pantalla rarísima): lo mejor que se pueda, sin cortar a nadie.
  if (!mejor) {
    const col = Math.max(1, Math.floor((p.w * 0.96) / (letra * r.letras)));
    const filas = Math.ceil(m / col);
    mejor = { filas, col, ancho: (p.w * 0.96) / col, lado: Math.max(24, (p.h - p.arriba - p.abajo) / filas - letra * altoDelRotulo(r)) };
  }
  const { filas, col, ancho, lado } = mejor;
  const alto = lado + letra * altoDelRotulo(r);
  const piso = p.h - p.abajo - letra * altoDelRotulo(r);
  const lugares: Lugar[] = [];
  for (let i = 0; i < m; i++) {
    // La fila de adelante es la última y la que va completa: si sobra lugar, sobra atrás.
    const falta = filas * col - m;
    const k = i + falta;
    const fila = Math.floor(k / col);
    const enFila = fila === 0 ? col - falta : col;
    const lugar = fila === 0 ? i : k % col;
    lugares.push({
      x: p.w / 2 + (lugar - (enFila - 1) / 2) * Math.min(ancho, Math.max(lado * 1.25, letra * r.letras)),
      y: piso - (filas - 1 - fila) * alto,
      lado,
    });
  }
  return { lugares, letra, ancho: Math.min(ancho, Math.max(lado * 1.25, letra * r.letras)) };
}
