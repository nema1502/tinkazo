/**
 * La palabra de la sala: lo que toda la sala puede gritar junta en un momento fijo del juego («¡QUIETOS!», «¡DALE, DALE,
 * DALE!», «¿SERÁ ANA?»), grande y adentro de la escena. Sale del «¡QUIETOS!» de la chovena: clara con borde de tinta,
 * de unos 64 px por la escala, aparece con un salto y se va. Reemplaza la línea del relator de ese momento, así que no suma
 * texto. No tapa a quien va adelante: el juego le dice lo que no puede tapar, y si no entra en ningún lado, no sale y la
 * dice el relator.
 *
 * La palabra nombra un hecho del juego: nunca ordena nada ni parece cambiar el resultado. Se invita, no se exige.
 *
 * Acá está lo puro, sin Pixi ni DOM (se prueba en Node): cuánto se ve en cada instante, dónde va y cómo se parte en dos
 * renglones si no entra en uno. El dibujo vive en `stage.ts` (`PixiStage.palabra`).
 */

/** Un rectángulo de la pantalla, en píxeles. */
export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Las medidas de la palabra, las del «¡QUIETOS!» de la chovena: el salto dura 0,18 s, se ve firme hasta los 0,85 s y se
 * apaga a los 1,1 s, en segundos del reloj del juego desde que se dice. La letra es de 64 px en un diseño de 720 de alto; el
 * borde de tinta y el aire entre letras, en proporción a la letra.
 */
export const PALABRA = { salto: 0.18, firme: 0.85, fin: 1.1, letra: 64, borde: 9 / 64, aire: 2 / 64 } as const;

/** Los saltos que se prueban al entrar, de mayor a menor: el primero que entra sin pisar nada. */
const SALTOS = [0.35, 0.2, 0.1] as const;
/** Los tamaños que se prueban si la palabra entera no entra, y las columnas, como fracción del ancho desde el centro pedido. */
const TAMANOS = [1, 0.75, 0.55] as const;
const COLUMNAS = [0, -0.12, 0.12, -0.22, 0.22, -0.32, 0.32, -0.37, 0.37, -0.42, 0.42] as const;
/** La palabra nunca ocupa más que esto del ancho de la pantalla. */
const ANCHO_MAX = 0.8;

const acotar = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** El rebote del salto, el mismo de la chovena (`ease.outBack` de `overlay.ts`). */
const rebote = (p: number): number => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2);

/**
 * Cómo se ve la palabra a `dt` segundos de decirla: si se ve, cuánto del salto le queda (1 al aparecer, 0 al asentarse; el
 * rebote pasa un poco por debajo) y su alfa.
 */
export function momentoDeLaPalabra(dt: number): { visible: boolean; salto: number; alfa: number } {
  if (!(dt >= 0) || dt >= PALABRA.fin) return { visible: false, salto: 0, alfa: 0 };
  const u = Math.min(1, dt / PALABRA.salto);
  return { visible: true, salto: 1 - rebote(u), alfa: 1 - acotar((dt - PALABRA.firme) / (PALABRA.fin - PALABRA.firme), 0, 1) };
}

/** Lo que pide la palabra para buscar su lugar. */
export interface PedidoDeLugar {
  /** El ancho y el alto de la palabra a escala 1, en píxeles. */
  ancho: number;
  alto: number;
  /** El ancho y el alto de la pantalla, y la franja libre de arriba abajo (entre la barra de arriba y el relator). */
  W: number;
  H: number;
  y0: number;
  y1: number;
  /** La unidad del estadio (un píxel de un diseño de 720 de alto). */
  k: number;
  /** Dónde la quiere el juego: el lugar libre más cercano gana. */
  centro: { x: number; y: number };
  /** Lo que nunca tapa: quien va adelante, el contador. */
  duras: readonly Caja[];
  /** Lo que mejor no tapa: los nombres. Si con ellos no entra en ningún lado, entra sin mirarlos. */
  blandas: readonly Caja[];
}

/** Dónde va la palabra: su centro, la escala con que se dibuja (1 es la letra entera) y cuánto puede crecer al saltar. */
export interface LugarDePalabra {
  x: number;
  y: number;
  escala: number;
  salto: number;
}

const libre = (cx: number, cy: number, w: number, h: number, en: readonly Caja[]): boolean =>
  !en.some((r) => r.x < cx + w / 2 && r.x + r.w > cx - w / 2 && r.y < cy + h / 2 && r.y + r.h > cy - h / 2);

/**
 * El lugar de la palabra, como el cartel de la chovena: se recorre la franja libre de arriba abajo en columnas alrededor del
 * centro pedido, con la palabra entera y, si no entra, más chica. Gana la más cercana al centro, pero achicarse cuesta:
 * chica en el lugar pedido le gana a grande en una esquina. Primero sin tapar nada; si así no entra, tapando nombres
 * (`blandas`) pero nunca lo de `duras`. Si ni así, `null`: la palabra no sale.
 */
export function lugarDeLaPalabra(p: PedidoDeLugar): LugarDePalabra | null {
  const { ancho, alto, W, H, y0, y1, k, centro } = p;
  if (!(ancho > 0 && alto > 0) || !(y1 > y0)) return null;
  const ajuste = Math.min(1, (W * ANCHO_MAX) / ancho);
  const margen = 8 * k;
  const buscar = (obstaculos: readonly Caja[]): { x: number; y: number; sc: number; costo: number } | null => {
    let mejor: { x: number; y: number; sc: number; costo: number } | null = null;
    for (const sc of TAMANOS) {
      const tw = ancho * ajuste * sc, th = alto * ajuste * sc;
      if (th > y1 - y0) continue;
      for (const f of COLUMNAS) {
        const bx = centro.x + f * W;
        if (bx - tw / 2 < margen || bx + tw / 2 > W - margen) continue;
        // Solo los obstáculos de esta columna: con doscientos nombres son muchos.
        const col = obstaculos.filter((r) => r.x < bx + tw / 2 && r.x + r.w > bx - tw / 2);
        for (let cy = y0 + th / 2; cy <= y1 - th / 2 + 1e-9; cy += 3 * k) {
          const costo = Math.hypot(bx - centro.x, cy - centro.y) + (1 - sc) * 0.9 * H;
          if ((!mejor || costo < mejor.costo) && libre(bx, cy, tw, th, col)) mejor = { x: bx, y: cy, sc, costo };
        }
      }
    }
    return mejor;
  };
  const todo = [...p.duras, ...p.blandas];
  const conTodo = buscar(todo);
  const m = conTodo ?? buscar(p.duras);
  if (!m) return null;
  const usada = conTodo ? todo : p.duras;
  const tw = ancho * ajuste * m.sc, th = alto * ajuste * m.sc;
  // El salto del principio, solo hasta donde no se sale de la pantalla ni pisa nada.
  const salto = SALTOS.find((pp) => m.x - (tw * (1 + pp)) / 2 >= 4 * k && m.x + (tw * (1 + pp)) / 2 <= W - 4 * k && libre(m.x, m.y, tw * (1 + pp), th * (1 + pp), usada)) ?? 0;
  return { x: m.x, y: m.y, escala: ajuste * m.sc, salto };
}

/**
 * La palabra en dos renglones, si en uno no entra: el corte entre palabras que deja el renglón más ancho lo más angosto
 * posible, después de una coma si la hay («¡DALE, / DALE, DALE!», nunca «HIT IT, HIT / IT, HIT IT!»). `medir` da el ancho
 * de un renglón a escala 1. Sin espacios no hay corte: `null`.
 */
export function partirEnDos(texto: string, medir: (renglon: string) => number): [string, string] | null {
  const palabras = texto.trim().split(/\s+/);
  if (palabras.length < 2) return null;
  const cortes = Array.from({ length: palabras.length - 1 }, (_, j) => j + 1);
  const conComa = cortes.filter((i) => /[,;:]$/.test(palabras[i - 1] as string));
  let mejor: { a: string; b: string; ancho: number } | null = null;
  for (const i of conComa.length ? conComa : cortes) {
    const a = palabras.slice(0, i).join(" "), b = palabras.slice(i).join(" ");
    const ancho = Math.max(medir(a), medir(b));
    if (!mejor || ancho < mejor.ancho) mejor = { a, b, ancho };
  }
  return mejor ? [mejor.a, mejor.b] : null;
}

/**
 * En cuántos renglones va: en uno, salvo que en dos la letra quede bastante más grande (un celular parado, o la piñata, que
 * en la pantalla ancha deja lugar a un costado y no a lo ancho). Si en uno no entra en ningún lado, en dos.
 */
export function elegirRenglones<L extends { escala: number }>(uno: L | null, dos: L | null): L | null {
  if (!uno || !dos) return uno ?? dos;
  return dos.escala > uno.escala * 1.15 ? dos : uno;
}

/** Cuánto se tapan dos cajas, como fracción del área de `b` (0 si no se tocan). */
export function tapado(a: Caja, b: Caja): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && b.w > 0 && b.h > 0 ? (w * h) / (b.w * b.h) : 0;
}
