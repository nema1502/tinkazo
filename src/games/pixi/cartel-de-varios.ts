/**
 * El cartel de quienes ganan cuando son muchos o sus nombres son largos: el primero en su renglón, más grande, y los demás
 * debajo, en dos columnas con la pantalla acostada y en una con el celular parado. Todos entran enteros, a la letra más grande
 * que se pueda y nunca más chica que la que se lee.
 *
 * Es solo la cuenta, sin placa de video: la dibuja `crown` (`stage.ts`). Con uno, dos, tres o cuatro nombres que entran, el
 * cartel es el de siempre.
 */
import { envolverConAviso } from "../nombres";

/** Hasta cuántos nombres entran en el cartel de siempre, uno debajo del otro. */
export const DE_SIEMPRE = 4;

/** La letra que se busca y el margen de cada renglón, en unidades `k`. */
const LETRA = 30;
const AIRE = 6;
/** El primero va un tercio más grande. */
const PRIMERO = 4 / 3;
/** El renglón, la cara y el hueco entre la cara y el nombre, como parte de la letra. */
const RENGLON = 1.08;
const CARA = 1;
const HUECO = 0.35;
/** Los bordes del cartel: los costados, entre las columnas y abajo. */
const COSTADO = 28;
const COLUMNAS = 26;
const ABAJO = 16;
/** Qué parte del alto de la pantalla se busca no pasar, para que el juego se siga viendo. */
const COMODO = { acostado: 0.46, parado: 0.52 } as const;

export interface EnElCartel {
  readonly texto: string;
  /** Lleva su cara al lado. El renglón de cuántos más no la lleva. */
  readonly cara: boolean;
}

export interface FilaDeVarios {
  /** La esquina de arriba a la izquierda, desde el centro del cartel. */
  readonly x: number;
  readonly y: number;
  readonly alto: number;
  readonly letra: number;
  readonly lineas: readonly string[];
  /** El lado de la cara, o cero. */
  readonly cara: number;
  /** Dónde empieza el nombre, desde `x`. */
  readonly nombreEn: number;
}

export interface CartelDeVarios {
  readonly w: number;
  readonly h: number;
  readonly filas: readonly FilaDeVarios[];
  /** La letra más chica que quedó. */
  readonly letra: number;
}

export interface PedidoDeVarios {
  readonly nombres: readonly EnElCartel[];
  readonly k: number;
  /** El alto de la pantalla y si está parada. */
  readonly pantalla: number;
  readonly parado: boolean;
  /** Lo más ancho que puede ser el cartel con ese alto. */
  ancho(alto: number): number;
  /** Lo más alto que puede ser, y hasta dónde llega si ni así entran: pegado al relator. */
  readonly alto: number;
  readonly altoMaximo: number;
  readonly titulo: { readonly w: number; readonly h: number };
  /** La letra más chica que se lee. La del primero, y hasta dónde baja si su nombre es tan largo que ocupa más de dos renglones. */
  readonly minima: number;
  readonly minimaPrimero: number;
  readonly pisoPrimero: number;
  /** Cuánto se agranda la letra que se busca (el modo para compartir). */
  readonly agranda?: number;
  /** El ancho de un texto a esa letra. */
  medir(texto: string, letra: number): number;
}

function armar(p: PedidoDeVarios, letra: number, tope: number, caras: boolean, partir: boolean): CartelDeVarios | null {
  const { k } = p, columnas = p.parado || p.nombres.length < 3 ? 1 : 2;
  // El ancho depende del alto (el cartel entra apenas girado): se arma con el tope, que es lo más angosto que puede salir.
  const util = p.ancho(tope) - 2 * COSTADO * k, anchoCol = (util - (columnas - 1) * COLUMNAS * k) / columnas;
  const fila = (n: EnElCartel, talla: number, ancho: number): Omit<FilaDeVarios, "x" | "y"> & { w: number } | null => {
    const cara = n.cara && caras ? talla * CARA : 0, nombreEn = cara ? cara + talla * HUECO : 0;
    const { lineas, partioPalabra } = envolverConAviso(n.texto, ancho - nombreEn, (s) => p.medir(s, talla), true);
    if (partioPalabra && !partir) return null;
    return { alto: Math.max(cara, lineas.length * talla * RENGLON) + AIRE * k, letra: talla, lineas, cara, nombreEn, w: nombreEn + Math.max(...lineas.map((s) => p.medir(s, talla))) };
  };
  /** El primero, a la letra más grande con que entra en dos renglones. Si no hay, en los menos que se pueda. */
  const elPrimero = (n: EnElCartel): ReturnType<typeof fila> => {
    const grande = Math.max(p.minimaPrimero, letra * PRIMERO), chica = Math.min(grande, caras ? Math.max(p.pisoPrimero, letra) : letra);
    let mejor: ReturnType<typeof fila> = null;
    for (let i = 0; i <= 4; i++) {
      const f = fila(n, grande + ((chica - grande) * i) / 4, util);
      if (f && (!mejor || f.lineas.length < mejor.lineas.length)) mejor = f;
      if (mejor && mejor.lineas.length <= 2) break;
    }
    return mejor;
  };
  const armadas = p.nombres.map((n, i) => (i === 0 ? elPrimero(n) : fila(n, letra, anchoCol)));
  if (armadas.some((f) => f === null)) return null;
  const todas = armadas as NonNullable<(typeof armadas)[number]>[], [primera, ...resto] = todas;
  if (!primera) return null;
  // Se lee para abajo: la primera columna entera y después la otra.
  const renglones = Math.ceil(resto.length / columnas);
  const anchos = Array.from({ length: columnas }, (_, c) => Math.max(0, ...resto.slice(c * renglones, (c + 1) * renglones).map((f) => f.w)));
  const altos = Array.from({ length: renglones }, (_, r) => Math.max(...Array.from({ length: columnas }, (_, c) => resto[c * renglones + r]?.alto ?? 0)));
  const arriba = 12 * k + p.titulo.h + AIRE * k;
  const h = arriba + primera.alto + altos.reduce((a, b) => a + b, 0) + ABAJO * k;
  if (h > tope) return null;
  const w = Math.max(p.titulo.w, primera.w, anchos.reduce((a, b) => a + b, 0) + (columnas - 1) * COLUMNAS * k) + 2 * COSTADO * k;
  const x0 = -w / 2 + COSTADO * k, y0 = -h / 2 + arriba;
  const filas = todas.map(({ w: _w, ...f }, i): FilaDeVarios => {
    if (i === 0) return { ...f, x: x0, y: y0 };
    const c = Math.floor((i - 1) / renglones), r = (i - 1) % renglones;
    return { ...f, alto: altos[r] as number, x: x0 + (c ? (anchos[0] as number) + COLUMNAS * k : 0), y: y0 + primera.alto + altos.slice(0, r).reduce((a, b) => a + b, 0) };
  });
  return { w, h, filas, letra };
}

/**
 * Dónde va cada nombre. Busca primero un cartel que deje ver el juego; si no entra, uno más alto, y después sin las caras, que en
 * un celular chico le sacan lugar al nombre, y con el primero a la letra de los demás si hace falta. Una palabra más ancha que su columna se parte por sílabas solo si no queda otra.
 * `null` si ni así entran todos: hay que nombrar a menos.
 */
export function cartelDeVarios(p: PedidoDeVarios): CartelDeVarios | null {
  const comodo = Math.min(p.alto, p.pantalla * (p.parado ? COMODO.parado : COMODO.acostado));
  const desde = Math.max(p.minima, LETRA * p.k * (p.agranda ?? 1)), pasos = 8;
  for (const [tope, caras, partir] of [[comodo, true, false], [p.alto, true, false], [p.alto, false, false], [p.altoMaximo, false, false], [p.altoMaximo, false, true]] as const) {
    for (let i = 0; i <= pasos; i++) {
      const c = armar(p, desde + ((p.minima - desde) * i) / pasos, tope, caras, partir);
      if (c) return c;
    }
  }
  return null;
}

/**
 * El de siempre o, si no entran todos (un celular chico acostado), el mismo con los nombres más cortos: así se nombra a los mismos
 * que dice el relator. `cortos`, de la forma más larga a la más corta. `null` si ni así entran.
 */
export function cartelQueEntre(p: PedidoDeVarios, cortos: () => readonly (readonly string[])[]): CartelDeVarios | null {
  const entero = cartelDeVarios(p);
  if (entero) return entero;
  for (const forma of cortos()) {
    const c = cartelDeVarios({ ...p, nombres: p.nombres.map((n, i) => ({ ...n, texto: forma[i] ?? n.texto })) });
    if (c) return c;
  }
  return null;
}

/** Lo que va a medir de alto con `n` nombres de un renglón, para guardarle el lugar antes de armarlo (`placaBajo`). */
export function altoDeVarios(n: number, parado: boolean, k: number, titulo: number): number {
  const fila = (letra: number): number => (letra * CARA + AIRE) * k;
  return (12 + AIRE + ABAJO) * k + titulo + fila(LETRA * PRIMERO) + Math.ceil((n - 1) / (parado ? 1 : 2)) * fila(LETRA);
}
