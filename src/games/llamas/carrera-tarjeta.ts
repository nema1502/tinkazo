import { envolverConAviso } from "../nombres";

/**
 * La tarjeta de nombres de la carrera en un celular parado, pura: cuántas columnas, de qué tamaño de letra y cuánto mide, para que ocupe
 * el 25 % de la pantalla como mucho (sección 4 de la dirección de la carrera, "El celular").
 *
 * Hoy la tarjeta era una lista en una o dos columnas centrada en la pantalla: con 18 personas tapaba el 28 % y el corral entero; con 30, más
 * de un tercio. Acá se elige, de las formas que entran a lo ancho de la pantalla, la que menos área ocupa:
 *
 * 1. Con el nombre y el primer apellido, como corren, y la letra de siempre. Más columnas es una tarjeta más baja y más ancha; una columna de más no entra.
 * 2. Si ninguna llega al tope, la letra baja de a un 8 % hasta el mínimo que se lee (`pxMinimo`, 16 px en un celular).
 * 3. Si todavía no, todos con el nombre y la inicial ("María G.").
 *
 * Un nombre más ancho que su columna se parte en dos renglones por el espacio más cercano al medio. Si ni así entra (una sola palabra
 * larguísima), va en los renglones que haga falta, partido por sílabas y con guion, solo ese y no los demás. Nunca se corta. Sin DOM
 * ni Pixi: el ancho de un texto lo da quien llama (`medir`).
 */

export interface EntradaTarjeta {
  /** Los nombres, en el orden en que van a leerse: con el primer apellido y con la inicial. */
  textos: readonly string[];
  cortos: readonly string[];
  /** El ancho de un texto en píxeles a un tamaño de letra. */
  medir(texto: string, px: number): number;
  /** La pantalla y su unidad de diseño. */
  w: number;
  h: number;
  u: number;
  /** El tamaño de letra de siempre y el menor que se permite. */
  pxNominal: number;
  pxMinimo: number;
  /** Cuánto de la pantalla puede ocupar, de 0 a 1 (0,25 en el celular). */
  tope?: number;
  /** Lo más alta que puede ser sin meterse debajo del relato. Sin decirlo, cualquiera. */
  alto?: number;
  /** Del pie de un renglón al del otro, en letras. Sin decirlo, la de siempre. */
  interlinea?: number;
}

export interface DisenoTarjeta {
  cols: number;
  filas: number;
  px: number;
  /** Se usan los nombres cortos. */
  corto: boolean;
  /** El ancho de cada columna y cuántos renglones lleva cada nombre. */
  anchoCol: number[];
  renglones: number[];
  /** El texto de cada nombre tal como se dibuja, con sus saltos de renglón (`\n`). Es lo que hay que poner en pantalla. */
  rotulos: string[];
  /** El alto de cada renglón y el relleno de la tarjeta. */
  lineaH: number;
  padX: number;
  padY: number;
  gap: number;
  /** La tarjeta entera, con su relleno, y qué parte de la pantalla ocupa (de 0 a 1). */
  w: number;
  h: number;
  parte: number;
}

/** Las palabras que no pueden quedar al final de un renglón. */
const CUELGA = /^(de|del|la|las|los|y|e|da|do|dos|van|von|der|san|santa)$/iu;

/** Parte un nombre en dos líneas por el espacio más cercano al medio, nunca después de «de», «la» o «y». */
export function partirEnDos(nombre: string): string[] {
  const p = nombre.split(" ");
  if (p.length < 2) return [nombre];
  let mejor = 1, dif = Infinity;
  for (let i = 1; i < p.length; i++) {
    if (CUELGA.test(p[i - 1] as string)) continue;
    const a = p.slice(0, i).join(" ").length, b = p.slice(i).join(" ").length;
    if (Math.abs(a - b) < dif) {
      dif = Math.abs(a - b);
      mejor = i;
    }
  }
  return [p.slice(0, mejor).join(" "), p.slice(mejor).join(" ")];
}

/** Las columnas máximas que prueba: en 390 px de ancho, más de cuatro dejan columnas de 80 px. */
const COLUMNAS_MAX = 4;
/** Del pie de un renglón al del otro, en letras: el de siempre, y el más apretado que no junta dos nombres. */
export const INTERLINEA = 1.4;
const JUNTOS = 1.18;
/** Cuánto de la pantalla a lo ancho puede ocupar la tarjeta, y el pasito con que baja la letra. */
const ANCHO_MAX = 0.96;
const BAJA_LETRA = 0.92;

/** Los renglones de un nombre en una columna de `maxCol`: uno, dos por un espacio y, con `partiendo`, los que haga falta por sílabas. `null` si no entra. */
function renglonesDe(e: EntradaTarjeta, t: string, px: number, maxCol: number, partiendo: boolean): string[] | null {
  const medir = (s: string): number => e.medir(s, px);
  if (medir(t) <= maxCol) return [t];
  const mitades = partirEnDos(t);
  if (mitades.length === 2 && Math.max(...mitades.map(medir)) <= maxCol) return mitades;
  return partiendo ? envolverConAviso(t, maxCol, medir, true).lineas : null;
}

/** La tarjeta en `cols` columnas con la letra `px`. Con `partiendo` siempre se arma; si no, `null` si un nombre no entra. */
function disenar(e: EntradaTarjeta, textos: readonly string[], px: number, cols: number, corto: boolean, partiendo: true): DisenoTarjeta;
function disenar(e: EntradaTarjeta, textos: readonly string[], px: number, cols: number, corto: boolean, partiendo: boolean): DisenoTarjeta | null;
function disenar(e: EntradaTarjeta, textos: readonly string[], px: number, cols: number, corto: boolean, partiendo: boolean): DisenoTarjeta | null {
  const n = textos.length;
  const gap = 10 * e.u, padX = 12 * e.u, padY = 10 * e.u;
  const lineaH = px * (e.interlinea ?? INTERLINEA);
  const filas = Math.ceil(n / cols);
  const disponible = e.w * ANCHO_MAX - 2 * padX - (cols - 1) * gap;
  const maxCol = disponible / cols;
  const anchoCol: number[] = [];
  const renglones: number[] = new Array<number>(n).fill(1);
  const rotulos: string[] = new Array<string>(n).fill("");
  let altoMax = 0;
  for (let c = 0; c < cols; c++) {
    let ancho = 0, alto = 0;
    for (let r = 0; r < filas; r++) {
      const j = c * filas + r;
      if (j >= n) break;
      const t = textos[j] as string;
      // Más ancho que su columna: en dos renglones; si ni así entra, esta forma no sirve (salvo que se permita partir una palabra).
      const lineas = renglonesDe(e, t, px, maxCol, partiendo);
      if (!lineas) return null;
      renglones[j] = lineas.length;
      rotulos[j] = lineas.join("\n");
      ancho = Math.max(ancho, ...lineas.map((s) => e.medir(s, px)));
      alto += lineas.length * lineaH;
    }
    anchoCol.push(ancho);
    altoMax = Math.max(altoMax, alto);
  }
  const w = anchoCol.reduce((a, b) => a + b, 0) + (cols - 1) * gap + 2 * padX;
  const h = altoMax + 2 * padY;
  return { cols, filas, px, corto, anchoCol, renglones, rotulos, lineaH, padX, padY, gap, w, h, parte: (w * h) / (e.w * e.h) };
}

/** Cuánto se mete debajo del relato. */
const sePasa = (e: EntradaTarjeta, d: DisenoTarjeta): number => (e.alto === undefined ? 0 : Math.max(0, d.h - e.alto));
/** Si `a` va mejor que `b`: primero que entre a lo alto, aunque con más columnas ocupe un poco más, y después la que menos ocupa. */
const conviene = (e: EntradaTarjeta, a: DisenoTarjeta, b: DisenoTarjeta, por = 0): boolean => {
  const pa = sePasa(e, a), pb = sePasa(e, b);
  return Math.abs(pa - pb) > 1e-9 ? pa < pb : a.parte < b.parte - por;
};

/**
 * La letra más grande que deje la tarjeta bajo el tope, con el apellido de todos y después con la inicial de todos. La primera que llega
 * al tope; si ninguna, la más chica que se pudo armar (`null` si no se pudo armar ninguna sin partir una palabra).
 */
function buscar(e: EntradaTarjeta, tope: number, partiendo: boolean): DisenoTarjeta | null {
  let mejorDeTodas: DisenoTarjeta | null = null;
  for (const corto of [false, true]) {
    const textos = corto ? e.cortos : e.textos;
    let px = Math.max(e.pxNominal, e.pxMinimo);
    for (let intento = 0; intento < 12; intento++) {
      let mejor: DisenoTarjeta | null = null;
      for (let cols = 1; cols <= Math.min(COLUMNAS_MAX, Math.max(1, textos.length)); cols++) {
        const d = disenar(e, textos, px, cols, corto, partiendo);
        if (d && (!mejor || conviene(e, d, mejor, 1e-9))) mejor = d;
      }
      if (mejor) {
        if (mejor.parte <= tope && sePasa(e, mejor) === 0) return mejor;
        if (!mejorDeTodas || conviene(e, mejor, mejorDeTodas)) mejorDeTodas = mejor;
      }
      if (px <= e.pxMinimo + 1e-9) break;
      px = Math.max(e.pxMinimo, px * BAJA_LETRA);
    }
  }
  return mejorDeTodas;
}

/**
 * La tarjeta del celular: la que menos pantalla ocupa de las que entran, con la letra más grande que deje bajo el tope. Si algún nombre no
 * entra ni partido en dos por un espacio, se prueba partirlo por sílabas: siempre devuelve una tarjeta.
 */
export function tarjetaRetrato(e: EntradaTarjeta): DisenoTarjeta {
  const d = laQueMenosOcupa(e);
  if (sePasa(e, d) === 0) return d;
  // No entra a lo alto ni con la letra más chica: los renglones más juntos, que se leen igual.
  const junta = laQueMenosOcupa({ ...e, interlinea: JUNTOS });
  return conviene(e, junta, d) ? junta : d;
}

function laQueMenosOcupa(e: EntradaTarjeta): DisenoTarjeta {
  const tope = (e.tope ?? 0.25) * 0.97;
  let masChica: DisenoTarjeta | null = null;
  for (const partiendo of [false, true]) {
    const d = buscar(e, tope, partiendo);
    if (!d) continue;
    if (d.parte <= tope && sePasa(e, d) === 0) return d;
    // Ninguna llega al tope: la más chica que se pudo armar, y se sigue por si partiendo una palabra sí llega.
    if (!masChica || conviene(e, d, masChica)) masChica = d;
  }
  // Una columna a la letra mínima: lo único que no puede fallar.
  return masChica ?? disenar(e, e.cortos, e.pxMinimo, 1, true, true);
}

export interface EntradaApaisada extends Pick<EntradaTarjeta, "textos" | "cortos" | "medir" | "pxNominal" | "pxMinimo"> {
  /** Lo que tiene la tarjeta para los nombres, sin su relleno, y el aire entre columnas. */
  w: number;
  h: number;
  hueco: number;
}

export interface DisenoApaisado {
  cols: number;
  filas: number;
  px: number;
  anchoCol: number;
  /** Los renglones de cada nombre, en el orden en que van a leerse: por columnas. */
  lineas: string[][];
}

/** Qué se prueba, en orden: todos con el apellido en uno o dos renglones, en hasta tres, todos con la inicial y, al final, partiendo una palabra. */
const INTENTOS: readonly { corto: boolean; max: number; partiendo: boolean }[] = [
  { corto: false, max: 2, partiendo: false },
  { corto: false, max: 3, partiendo: false },
  { corto: true, max: 3, partiendo: false },
  { corto: true, max: Infinity, partiendo: true },
];

/**
 * La tarjeta de nombres en una pantalla apaisada: las columnas, la letra y los renglones con que entran todos sin pisarse. Las menos
 * columnas y la letra más grande que se pueda, sin bajar de `pxMinimo`. Si ni así entra a lo alto, la más baja que se pudo armar.
 */
export function tarjetaApaisada(e: EntradaApaisada): DisenoApaisado {
  const n = e.textos.length;
  let masBaja: { alto: number; d: DisenoApaisado } | null = null;
  for (const { corto, max, partiendo } of INTENTOS) {
    const textos = corto ? e.cortos : e.textos;
    for (let px = Math.max(e.pxNominal, e.pxMinimo), v = 0; v < 6; v++, px = Math.max(e.pxMinimo, px * 0.9)) {
      const medir = (s: string): number => e.medir(s, px);
      for (let cols = 1; cols <= Math.min(6, Math.max(1, n)); cols++) {
        const anchoCol = (e.w - (cols - 1) * e.hueco) / cols;
        const filas = Math.ceil(n / cols);
        const lineas = textos.map((t) => {
          if (medir(t) <= anchoCol) return [t];
          const dos = partirEnDos(t);
          if (dos.every((s) => medir(s) <= anchoCol)) return dos;
          const r = envolverConAviso(t, anchoCol, medir, true);
          return r.lineas.length > max || (r.partioPalabra && !partiendo) ? null : r.lineas;
        });
        if (lineas.some((l) => l === null)) continue;
        const ls = lineas as string[][];
        const alto = Math.max(...Array.from({ length: cols }, (_, c) => ls.slice(c * filas, (c + 1) * filas).reduce((a, l) => a + l.length, 0))) * px * INTERLINEA;
        const d: DisenoApaisado = { cols, filas, px, anchoCol, lineas: ls };
        if (alto <= e.h) return d;
        if (!masBaja || alto < masBaja.alto) masBaja = { alto, d };
      }
      if (px <= e.pxMinimo + 1e-9) break;
    }
  }
  return (masBaja as { d: DisenoApaisado }).d;
}
