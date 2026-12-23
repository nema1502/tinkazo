import type { Point } from "./sapo-plan";
import { tamDeRanita } from "./sapo-coro";

/* ============================================================================ los nombres de la mesa */

/** Cuánto se separa el nombre del centro de su agujero, en radios: en un celular las ranitas son más grandes. */
export const AL_LADO_CELULAR = 1.72;
const alLado = (parado: boolean): number => (parado ? AL_LADO_CELULAR : 1.5);

/** Dónde va el nombre del agujero `h`: afuera, del lado opuesto al sapo y pegado al aro, en unidades de la mesa. */
export function puntoDelNombre(h: Point, holeR: number, parado: boolean): Point {
  const k = 1 + (holeR * alLado(parado)) / (Math.hypot(h.x, h.y) || 1);
  return { x: h.x * k, y: h.y * k };
}

/**
 * El mismo lugar con su altura, para la cámara del 3D: el del fondo, al medio, va sobre la cabeza de su ranita. Los demás, al costado de la
 * suya, y los de atrás a la altura de la cabeza.
 */
export function nombreEnEl3D(h: Point, holeR: number, parado: boolean): Point & { alto: number } {
  const p = puntoDelNombre(h, holeR, parado), R = holeR * tamDeRanita(parado);
  if (h.y >= -0.6) return { ...p, alto: 0 };
  return Math.abs(h.x) <= 0.35 ? { x: p.x, y: h.y, alto: R * 2.05 } : { ...p, alto: R * 0.9 };
}

/**
 * Por dónde se agarra la ficha: por su borde de adentro. A la derecha crece hacia la derecha, a la izquierda hacia la izquierda, y arriba y
 * abajo se centra. Centrada, una ancha volvía sobre su propio agujero. `aire` es cuánto se aparta la del medio (`apartarDelMedio`).
 */
export function anclaDelNombre(h: Point, aire = 0): { ax: number; ay: number } {
  const d = Math.hypot(h.x, h.y) || 1, ux = h.x / d, uy = h.y / d;
  return { ax: ux > 0.35 ? 0 : ux < -0.35 ? 1 : 0.5, ay: uy < -0.6 && Math.abs(ux) <= 0.35 ? 1 + aire : uy > 0.6 ? -aire : 0.5 };
}

/**
 * En un celular, el nombre de arriba y el de abajo, al medio, caían encima de los de sus vecinos: cuánto se aparta cada uno de su agujero,
 * en altos de su ficha, lo justo para quedar en otro renglón. Cada ficha, con su punto, su ancla y su ancho. `alto` es el de las que no
 * dicen el suyo (`h`).
 */
export function apartarDelMedio(fichas: readonly (Point & { ax: number; ay: number; w: number; h?: number })[], alto: number): number[] {
  const cajas = fichas.map((f) => ({ ...f, x0: f.x - f.w * f.ax, x1: f.x + f.w * (1 - f.ax), y0: f.y - (f.h ?? alto) * f.ay, y1: f.y + (f.h ?? alto) * (1 - f.ay) }));
  return cajas.map((c) => {
    if (c.ax !== 0.5 || c.ay === 0.5) return 0;
    let aire = 0;
    for (const v of cajas) {
      if (v === c || v.x1 <= c.x0 || v.x0 >= c.x1 || v.y1 <= c.y0 || v.y0 >= c.y1) continue;
      aire = Math.max(aire, (c.ay === 1 ? c.y1 - v.y0 : v.y1 - c.y0) / (c.h ?? alto));
    }
    return aire;
  });
}

/* ============================================================================ las de las coronadas */

export interface Lugar {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export type LadoDeLaFicha = "arriba" | "derecha" | "izquierda" | "arriba-derecha" | "arriba-izquierda" | "bajo-derecha" | "bajo-izquierda" | "abajo" | "abajo-derecha" | "abajo-izquierda" | "renglon" | "alto-derecha" | "alto-izquierda" | "renglon-abajo" | "renglon-abajo-derecha" | "renglon-abajo-izquierda";

/** Lo que hay que acomodar de una coronada: la caja de su ranita con la corona, lo que mide su ficha y el lado en que ya está. */
export interface FichaPedida {
  rana: Lugar;
  w: number;
  alto: number;
  antes?: LadoDeLaFicha | undefined;
  /** Lo que mide si va solo con su número, y si ya iba así: la que se acortó no vuelve a crecer, que sería un parpadeo. */
  corta?: { w: number; alto: number; ya: boolean } | undefined;
}
export type FichaPuesta = Lugar & { lado: LadoDeLaFicha; /** Va solo con su número. */ corta?: boolean };

/** Se tocan, o quedan a menos de `aire`. */
const chocan = (a: Lugar, b: Lugar, aire = 0): boolean => a.x0 < b.x1 + aire - 0.5 && a.x1 > b.x0 - aire + 0.5 && a.y0 < b.y1 + aire - 0.5 && a.y1 > b.y0 - aire + 0.5;

/** Qué parte de `cara` queda debajo de `l`, de 0 a 1. */
export const loQueTapa = (l: Lugar, cara: Lugar): number =>
  (Math.max(0, Math.min(l.x1, cara.x1) - Math.max(l.x0, cara.x0)) * Math.max(0, Math.min(l.y1, cara.y1) - Math.max(l.y0, cara.y0))) / Math.max(1e-6, (cara.x1 - cara.x0) * (cara.y1 - cara.y0));

/** Lo que separa a dos rectángulos: 0 si se tocan. */
const separa = (a: Lugar, b: Lugar): number => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
/** La ficha queda tan cerca de otra coronada como de la suya, o más: así no se sabe de quién es. */
export const seConfunde = (l: Lugar, suya: Lugar, otras: readonly Lugar[]): boolean => otras.some((o) => separa(l, o) <= separa(l, suya) + 1);

/**
 * Lo que cuesta que una ficha tape una cara entera, que deje un nombre afuera, que cambie de lado y que quede junto a otra coronada, contra ir
 * un lugar más lejos en la lista de lados.
 */
const TAPA_UNA_CARA = 60, AFUERA = 1000, CAMBIA = 15, CONFUNDE = 90;
/** Rozar una cara (menos de un décimo) cuesta poco. Más que eso ya cuesta más que cambiar de lado: si no, la ficha se quedaba tapándola. */
const costoDeTapar = (cuanto: number): number => TAPA_UNA_CARA * cuanto + (cuanto > 0.1 ? 2 * CAMBIA : 0);
/** Cuántas se acomodan mirando todas las combinaciones. Las demás van de a una donde quede lugar: con su nombre si entra, y si no, con su número. */
const JUNTAS = 3;

/** Los lados de una ficha que entran en la pantalla y no pisan a otra ranita, con lo que cuesta cada uno. */
function lados({ rana, w, alto, antes }: FichaPedida, otras: readonly Lugar[], caras: readonly Lugar[], aire: number, cabe: Lugar): (FichaPuesta & { cuesta: number })[] {
  const cx = (rana.x0 + rana.x1) / 2, medio = (rana.y0 + rana.y1) / 2 - alto / 2, arriba = rana.y0 - aire - alto, abajo = rana.y1 + aire / 2, bajo = rana.y1 - alto * 0.3, alta = rana.y0, renglon = alto + aire, corre = Math.min(w, rana.x1 - rana.x0) / 2;
  const alMedio = Math.min(cabe.x1 - w, Math.max(cabe.x0, cx - w / 2)), der = rana.x1 + aire, izq = rana.x0 - aire - w;
  const costados: [LadoDeLaFicha, number, number][] = [["derecha", der, medio], ["bajo-derecha", der, bajo], ["arriba-derecha", cx - corre, arriba], ["abajo-derecha", cx - corre, abajo], ["alto-derecha", der, alta], ["renglon-abajo-derecha", cx - corre, abajo + renglon]], enfrente: typeof costados = [["izquierda", izq, medio], ["bajo-izquierda", izq, bajo], ["arriba-izquierda", cx + corre - w, arriba], ["abajo-izquierda", cx + corre - w, abajo], ["alto-izquierda", izq, alta], ["renglon-abajo-izquierda", cx + corre - w, abajo + renglon]];
  // Primero, arriba. Después, el costado que mira hacia afuera de la mesa.
  const [a, b] = cx > (cabe.x0 + cabe.x1) / 2 ? [costados, enfrente] : [enfrente, costados];
  const todos: typeof costados = [["arriba", alMedio, arriba], ...a, ...b, ["abajo", alMedio, abajo], ["renglon", alMedio, arriba - renglon], ["renglon-abajo", alMedio, abajo + renglon]];
  return todos.flatMap(([lado, x0, y0], i) => {
    const l = { x0, y0, x1: x0 + w, y1: y0 + alto, lado };
    if (l.x0 < cabe.x0 - 0.5 || l.x1 > cabe.x1 + 0.5 || l.y0 < cabe.y0 || l.y1 > cabe.y1 || otras.some((o) => chocan(l, o))) return [];
    return [{ ...l, cuesta: i + (seConfunde(l, rana, otras) ? CONFUNDE : 0) + caras.reduce((a, c) => a + costoDeTapar(loQueTapa(l, c)), 0) + (antes && antes !== lado ? CAMBIA : 0) }];
  });
}

/**
 * Dónde va la ficha de cada coronada, del primer lugar para abajo: siempre pegada a su ranita, y lo primero que sirva entre arriba de la
 * corona, un costado, abajo o un renglón más arriba. Ninguna pisa a otra ficha ni a otra coronada, y si se puede no le tapan la cara a
 * nadie ni queda más cerca de otra coronada que de la suya. Las tres primeras se acomodan juntas: de a una, la del primero le sacaba a la tercera el único lugar que
 * tenía. Si así alguna de las demás se queda sin nada, su número va primero y las tres se acomodan alrededor. La que no entra de ninguna forma es null, y el nombre lo dice el cartel. Puro, sin Pixi ni DOM.
 *
 * `cabe` es lo que se ve de la pantalla. La que ya está en un lado se queda ahí, salvo que moleste.
 */
export function acomodarFichas(pedidas: readonly FichaPedida[], aire: number, cabe: Lugar, caras: readonly Lugar[]): (FichaPuesta | null)[] {
  const van = pedidas.map((f, i) => lados(f, pedidas.filter((_, j) => j !== i).map((o) => o.rana), caras, aire, cabe).sort((a, b) => a.cuesta - b.cuesta)), puestas: (FichaPuesta | null)[] = [];
  const juntas = van.slice(0, JUNTAS), afuera = (i: number): number => AFUERA * (JUNTAS - i);
  // Lo menos que pueden costar las que faltan: con eso se corta apenas una combinación ya no puede ganar.
  const falta = juntas.map((_, i) => juntas.slice(i).reduce((a, v, j) => a + Math.min(afuera(i + j), v[0]?.cuesta ?? Infinity), 0));
  let mejor: { cuesta: number; van: (FichaPuesta | null)[] } = { cuesta: Infinity, van: [] }, fijas: readonly FichaPuesta[] = [];
  const probar = (cuesta: number, ya: (FichaPuesta | null)[]): void => {
    const i = ya.length;
    if (cuesta + (falta[i] ?? 0) >= mejor.cuesta) return;
    if (i === juntas.length) {
      mejor = { cuesta, van: ya };
      return;
    }
    for (const l of juntas[i] as (FichaPuesta & { cuesta: number })[]) if (!ya.some((o) => o && chocan(l, o, aire)) && !fijas.some((o) => chocan(l, o, aire))) probar(cuesta + l.cuesta, [...ya, l]);
    // La del primero es la última que se deja afuera.
    probar(cuesta + afuera(i), [...ya, null]);
  };
  probar(0, []);
  puestas.push(...mejor.van);
  const lugarPara = (suyos: readonly (FichaPuesta & { cuesta: number })[], ya: readonly (FichaPuesta | null)[], tope = Infinity): FichaPuesta | null => suyos.find((l) => l.cuesta < tope && !ya.some((o) => o && chocan(l, o, aire))) ?? null;
  const cortas = pedidas.map(({ corta, ...f }, i) => (i < JUNTAS || !corta ? null : lados({ ...f, ...corta }, pedidas.filter((_, j) => j !== i).map((o) => o.rana), caras, aire, cabe).sort((a, b) => a.cuesta - b.cuesta)));
  // Con su nombre todas las que se pueda, del cuarto puesto para abajo, siempre que ninguna se quede sin nada por eso.
  let demas: (FichaPuesta | null)[] = [];
  for (let conNombre = pedidas.length; conNombre >= JUNTAS; conNombre--) {
    demas = [];
    for (let i = JUNTAS; i < pedidas.length; i++) {
      const ya = [...puestas, ...demas], suya = cortas[i], larga = suya && (i >= conNombre || pedidas[i]?.corta?.ya) ? null : lugarPara(van[i] ?? [], ya, suya ? CONFUNDE : Infinity), chica = larga || !suya ? null : lugarPara(suya, ya);
      demas.push(larga ?? (chica && { ...chica, corta: true }));
    }
    if (!demas.includes(null)) break;
  }
  if (demas.includes(null)) {
    const numeros: (FichaPuesta | null)[] = [];
    for (let i = JUNTAS; i < pedidas.length; i++) numeros.push(lugarPara(cortas[i] ?? [], numeros));
    fijas = numeros.filter((l) => l !== null);
    mejor = { cuesta: Infinity, van: [] };
    probar(0, []);
    if (!numeros.includes(null) && !mejor.van.includes(null)) {
      puestas.splice(0, puestas.length, ...mejor.van);
      demas = numeros.map((l) => l && { ...l, corta: true });
    }
  }
  return [...puestas, ...demas].map((l) => l && { x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, lado: l.lado, ...(l.corta ? { corta: true } : {}) });
}

/**
 * El pico de una ficha: un triángulo que sale de su borde y termina en su ranita, como el de un globo de historieta. `ancho` es la mitad de
 * su base. Null si la ficha ya está encima de ella.
 */
export function picoDeLaFicha(ficha: Lugar, rana: Lugar, ancho: number): readonly [Point, Point, Point] | null {
  const medio = (a: number, b: number): number => (a + b) / 2, entre = (x: number, a: number, b: number): number => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b));
  // La punta entra un poco en la ranita: en la corona si viene de arriba, en el cachete si viene del costado.
  const cx = medio(rana.x0, rana.x1), cy = medio(rana.y0, rana.y1), alto = rana.y1 - rana.y0;
  if (ficha.y1 <= rana.y0 || ficha.y0 >= rana.y1) {
    const arriba = ficha.y1 <= rana.y0, y = arriba ? ficha.y1 : ficha.y0, base = entre(cx, ficha.x0 + 2 * ancho, ficha.x1 - 2 * ancho);
    return [{ x: base - ancho, y }, { x: base + ancho, y }, { x: entre(base, rana.x0 + ancho, rana.x1 - ancho), y: arriba ? rana.y0 + 0.08 * alto : rana.y1 - 0.08 * alto }];
  }
  if (ficha.x1 <= rana.x0 || ficha.x0 >= rana.x1) {
    const izquierda = ficha.x1 <= rana.x0, x = izquierda ? ficha.x1 : ficha.x0, base = entre(cy, ficha.y0 + 1.5 * ancho, ficha.y1 - 1.5 * ancho);
    return [{ x, y: base - ancho }, { x, y: base + ancho }, { x: izquierda ? rana.x0 + 0.12 * (rana.x1 - rana.x0) : rana.x1 - 0.12 * (rana.x1 - rana.x0), y: entre(base, rana.y0 + ancho, rana.y1 - ancho) }];
  }
  return null;
}
