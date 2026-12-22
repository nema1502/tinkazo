import type { Zona } from "../../games/largadas/tipos";

/**
 * Los nombres sobre las figuras de la vitrina (#626): toda la lista o nadie. Mostrar a unos pocos justo antes del sorteo se
 * lee como si ya los hubieran elegido. Va el nombre corto (Ana Flores, y si no entran todos así, Ana F.), con letra de 16 px o
 * más, y solo si cada uno se lee entero, sin pisarse con otro, con las flechas ni con el nombre del juego. Puro, para probarlo.
 */

/** La letra de los nombres, en píxeles: la mínima de la herramienta (docs/marca.md). */
export const LETRA_DEL_NOMBRE = 16;
/** El alto de la ficha del nombre y lo que se le suma a lo ancho. */
export const ALTO_DE_LA_FICHA = 22;
const RELLENO = 12;
const AIRE = 3;

export interface FichaDeNombre {
  texto: string;
  /** El centro de abajo de la ficha: se apoya arriba de la cabeza. */
  x: number;
  y: number;
}

export interface PedidoDeNombres {
  /** Los nombres cortos de toda la lista, en su orden: cada forma, de la que se prefiere a la más corta. */
  formas: readonly (readonly string[])[];
  /** Cuántas figuras hay a la vista. */
  figuras: number;
  /** Dónde cae la cabeza de cada figura y cuánto mide de alto, en píxeles de la carta, o null si no se ve. */
  cabeza: (i: number) => { x: number; y: number; alto: number } | null;
  /** Cuánto mide un texto a lo ancho con la letra de los nombres. */
  medir: (texto: string) => number;
  /** Dónde pueden ir, y lo que no se puede tapar. */
  libre: Zona;
  obstaculos?: readonly Zona[];
}

const pisa = (a: Zona, b: Zona): boolean => a.x0 < b.x1 + AIRE && b.x0 < a.x1 + AIRE && a.y0 < b.y1 + AIRE && b.y0 < a.y1 + AIRE;

/** Las fichas de toda la lista, o ninguna si una sola no se puede leer. */
export function fichasDeNombres(p: PedidoDeNombres): FichaDeNombre[] {
  for (const nombres of p.formas) {
    const fichas = conEstaForma(p, nombres);
    if (fichas.length > 0) return fichas;
  }
  return [];
}

function conEstaForma(p: PedidoDeNombres, nombres: readonly string[]): FichaDeNombre[] {
  if (nombres.length < 2 || nombres.length !== p.figuras) return [];
  const cajas: Zona[] = [...(p.obstaculos ?? [])];
  const fichas: FichaDeNombre[] = [];
  // Una ficha tampoco tapa el medio de otra figura: el nombre quedaría encima de quien no es.
  const cuerpos = nombres.map((_, i): Zona | null => {
    const c = p.cabeza(i);
    return c && { x0: c.x - c.alto * 0.12, y0: c.y + c.alto * 0.2, x1: c.x + c.alto * 0.12, y1: c.y + c.alto * 0.6 };
  });
  for (const [i, texto] of nombres.entries()) {
    const c = p.cabeza(i);
    if (!c || !texto) return [];
    const mitad = (p.medir(texto) + RELLENO) / 2;
    const caja = { x0: c.x - mitad, y0: c.y - ALTO_DE_LA_FICHA, x1: c.x + mitad, y1: c.y };
    if (caja.x0 < p.libre.x0 || caja.x1 > p.libre.x1 || caja.y0 < p.libre.y0 || caja.y1 > p.libre.y1) return [];
    if (cajas.some((otra) => pisa(caja, otra)) || cuerpos.some((otro, j) => j !== i && otro !== null && pisa(caja, otro))) return [];
    cajas.push(caja);
    fichas.push({ texto, x: c.x, y: c.y });
  }
  return fichas;
}
