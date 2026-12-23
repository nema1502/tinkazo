import type { Container, Graphics } from "pixi.js";
import type { Zona } from "./bolillas-nombres";

/**
 * Los nombres de quienes ganan, con el cartel puesto y varios premios: cada quien con el suyo, también el primero. Puro: las mismas
 * cajas dan los mismos lugares.
 */

/** Alguien que ganó, en píxeles de la pantalla: el medio de su cuerpo, de arriba de la cabeza a los pies, y lo que mide su nombre. */
export interface QuienGana {
  x: number;
  arriba: number;
  menton: number;
  pies: number;
  w: number;
  h: number;
  /** Lo que tiene en alto (su trompo): el nombre lo deja a la vista si puede. */
  cosa?: Zona;
}

/** El centro del nombre, y en qué lugar de la lista de candidatos quedó: con él vuelve al mismo sitio en el cuadro que sigue. */
export interface LugarDelNombre {
  x: number;
  y: number;
  cual: number;
}

/** La marca de una ficha que ya tiene su lugar calculado: el estadio la esquiva con las demás y no la mueve. */
export const NOMBRE_PUESTO = "nombre-puesto";

/** Cuánto de una cara puede tapar un nombre: el borde del pelo, no la cara. */
const TAPA = 0.08;
/** Desde qué número un lugar es un hueco suelto y no uno de los candidatos de cerca. */
const HUECO = 1000;
/** Cuánto se corre a un costado, en anchos del nombre. */
const CORRE = [0, -0.3, 0.3, -0.55, 0.55] as const;

const comun = (a: Zona, b: Zona): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
/** La cara de alguien: la mitad de arriba de su cuerpo, apenas más ancha que alta. */
export const caraDeQuien = (q: Pick<QuienGana, "x" | "arriba" | "menton">): Zona => {
  const medio = (q.menton - q.arriba) * 0.48;
  return { x0: q.x - medio, x1: q.x + medio, y0: q.arriba, y1: q.menton };
};

/**
 * Dónde va el nombre de cada quien, en el orden en que vienen: a sus pies si entra, y si no, encima de su cabeza, subiendo de a
 * renglones. Nunca sobre la cara de nadie, ni sobre otro nombre, ni sobre el cuerpo de otra persona que gana si hay otro lugar.
 * `zona` va del borde del cartel al del relator, `caras` son las de todos, y `antes`, dónde quedó cada uno en el cuadro anterior.
 * Si cerca no hay lugar, va en el hueco libre más cercano. Si aun así alguien queda sin nombre, van todos en renglones
 * (`enRenglones`). `null`: está fuera de la pantalla o no entra en ningún lado, y queda el cartel.
 */
export function nombresDeQuienesGanan(quienes: readonly (QuienGana | null)[], zona: Zona, caras: readonly Zona[], aire: number, antes: readonly (number | undefined)[] = []): (LugarDelNombre | null)[] {
  const puestos: Zona[] = [];
  const cuerpos = quienes.map((q) => (q ? { x0: q.x - (q.menton - q.arriba) * 0.35, x1: q.x + (q.menton - q.arriba) * 0.35, y0: q.menton, y1: q.pies } : null));
  const cosas = quienes.flatMap((q) => (q?.cosa ? [q.cosa] : []));
  // El que ya iba en renglones sigue así: cambiar de armado de un cuadro a otro haría saltar los nombres.
  const enFila = quienes.some((_, i) => (antes[i] ?? 0) < 0);
  const cerca = quienes.map((q, i) => {
    if (!q || q.x < zona.x0 || q.x > zona.x1) return null;
    const { w, h } = q, paso = h + aire;
    const alturas = [...[0, 1, 2].map((k) => q.pies + aire + h / 2 + k * paso), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => q.arriba - aire - h / 2 - k * paso)];
    const candidatos = alturas.flatMap((y, fila) => CORRE.map((f, c) => ({ x: Math.min(zona.x1 - w / 2, Math.max(zona.x0 + w / 2, q.x + f * w)), y, cual: fila * CORRE.length + c })));
    const libre = (p: { x: number; y: number }, conCuerpos: boolean): boolean => {
      const caja = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y - h / 2, y1: p.y + h / 2 };
      if (caja.y0 < zona.y0 || caja.y1 > zona.y1) return false;
      if (puestos.some((o) => comun(caja, o) > 0)) return false;
      if (caras.some((c) => comun(caja, c) > TAPA * (c.x1 - c.x0) * (c.y1 - c.y0))) return false;
      return !conCuerpos || (cosas.every((c) => comun(caja, c) < 0.25 * w * h) && cuerpos.every((c, j) => j === i || !c || comun(caja, c) < 0.25 * w * h));
    };
    // El hueco libre más cercano: lo alto pesa más que lo ancho, así el nombre no se va lejos de su altura.
    const enElHueco = (cual: number): LugarDelNombre => ({ x: zona.x0 + w / 2 + ((cual - HUECO) % HUECO) * 8, y: zona.y0 + h / 2 + Math.floor((cual - HUECO) / HUECO) * 4, cual });
    const hueco = (): LugarDelNombre | undefined => {
      let mejor: LugarDelNombre | undefined, cuesta = Infinity;
      for (let f = 0; zona.y0 + h + f * 4 <= zona.y1; f++) {
        for (let c = 0; zona.x0 + w + c * 8 <= zona.x1 && c < HUECO; c++) {
          const p = enElHueco(HUECO + f * HUECO + c), costo = (p.x - q.x) ** 2 + 4 * (p.y - q.arriba) ** 2;
          if (costo < cuesta && libre(p, false)) [mejor, cuesta] = [p, costo];
        }
      }
      return mejor;
    };
    const guardado = antes[i];
    const suyo = guardado === undefined ? undefined : guardado >= HUECO ? enElHueco(guardado) : candidatos.find((p) => p.cual === guardado);
    const elegido = (suyo && libre(suyo, guardado! < HUECO) ? suyo : undefined) ?? candidatos.find((p) => libre(p, true)) ?? candidatos.find((p) => libre(p, false)) ?? hueco();
    if (!elegido) return null;
    puestos.push({ x0: elegido.x - w / 2 - 1, x1: elegido.x + w / 2 + 1, y0: elegido.y - h / 2 - 1, y1: elegido.y + h / 2 + 1 });
    return elegido;
  });
  const falta = quienes.some((q, i) => q && q.x >= zona.x0 && q.x <= zona.x1 && !cerca[i]);
  if (!falta && !enFila) return cerca;
  const filas = enRenglones(quienes, zona, aire);
  return filas.filter(Boolean).length >= cerca.filter(Boolean).length ? filas : cerca;
}

/**
 * Todos en renglones, cuando cerca de cada quien no alcanza el lugar: primero encima de las cabezas, subiendo, y después debajo de
 * las caras. De izquierda a derecha se reparten de a uno por renglón, así dos vecinos no comparten altura, y cada nombre queda lo
 * más cerca de su dueño que dejan los de al lado. Se usan los menos renglones que alcancen.
 */
function enRenglones(quienes: readonly (QuienGana | null)[], zona: Zona, aire: number): (LugarDelNombre | null)[] {
  const van = quienes.flatMap((q, i) => (q && q.x >= zona.x0 && q.x <= zona.x1 ? [{ q, i }] : [])).sort((a, b) => a.q.x - b.q.x || a.i - b.i);
  const lugares: (LugarDelNombre | null)[] = quienes.map(() => null);
  if (!van.length) return lugares;
  const h = Math.max(...van.map((v) => v.q.h)), paso = h + aire, alturas: number[] = [];
  for (let y = Math.min(...van.map((v) => v.q.arriba)) - aire - h / 2; y - h / 2 >= zona.y0; y -= paso) alturas.push(y);
  for (let y = Math.max(...van.map((v) => v.q.menton)) + aire + h / 2; y + h / 2 <= zona.y1; y += paso) alturas.push(y);
  if (!alturas.length) return lugares;
  const repartir = (n: number): (typeof van)[] => Array.from({ length: n }, (_, f) => van.filter((_v, k) => k % n === f));
  const entra = (fila: typeof van): boolean => fila.reduce((s, v) => s + v.q.w + aire, -aire) <= zona.x1 - zona.x0;
  let n = 1;
  while (n < alturas.length && !repartir(n).every(entra)) n++;
  repartir(n).forEach((todos, f) => {
    // Lo que no entra ni así se queda sin ficha, del último hacia atrás: lo dice el cartel.
    const fila = [...todos];
    while (fila.length && !entra(fila)) fila.pop();
    const xs: number[] = [];
    let libre = zona.x0;
    fila.forEach((v, k) => {
      xs[k] = Math.max(libre + v.q.w / 2, v.q.x);
      libre = xs[k]! + v.q.w / 2 + aire;
    });
    let tope = zona.x1;
    for (let k = fila.length - 1; k >= 0; k--) {
      const v = fila[k]!;
      xs[k] = Math.min(xs[k]!, tope - v.q.w / 2);
      tope = xs[k]! - v.q.w / 2 - aire;
    }
    fila.forEach((v, k) => (lugares[v.i] = { x: xs[k]!, y: alturas[f]!, cual: -1 }));
  });
  return lugares;
}

/** ¿El nombre quedó lejos de su dueño, o corrido hasta casi no estar encima suyo, y hace falta un hilo que los una? */
export const pideHilo = (q: QuienGana, p: LugarDelNombre): boolean => p.y + q.h / 2 < q.arriba - q.h || p.y - q.h / 2 > q.pies + q.h || Math.abs(p.x - q.x) > q.w * 0.4;

/**
 * Pone la ficha de cada quien en su lugar (el borde izquierdo y el medio de su alto) y, si quedó lejos, tira un hilo hasta su dueño.
 * La que no tiene lugar se apaga. `antes` se anota para el cuadro que sigue. La ficha queda marcada como puesta, así el estadio
 * no la corre ni la calla al separar nombres.
 */
export function ponerNombres(fichas: readonly (Container | undefined)[], quienes: readonly (QuienGana | null)[], lugares: readonly (LugarDelNombre | null)[], o: { hilos: Graphics; antes: (number | undefined)[]; k: number; tinta: number; papel: number }): void {
  o.hilos.clear();
  fichas.forEach((f, i) => {
    const q = quienes[i], p = lugares[i];
    if (!f) return;
    f.visible = !!q && !!p;
    if (!q || !p) return;
    o.antes[i] = p.cual;
    f.label = NOMBRE_PUESTO;
    f.position.set(p.x - q.w / 2, p.y);
    if (!pideHilo(q, p)) return;
    const [de, a] = p.y < q.arriba ? [p.y + q.h / 2, q.arriba] : [p.y - q.h / 2, q.menton];
    // Sale del punto de la ficha más cercano a su dueño.
    const sale = Math.min(p.x + q.w / 2 - 8 * o.k, Math.max(p.x - q.w / 2 + 8 * o.k, q.x));
    o.hilos.moveTo(sale, de).lineTo(q.x, a).stroke({ width: 4 * o.k, color: o.tinta }).moveTo(sale, de).lineTo(q.x, a).stroke({ width: 2 * o.k, color: o.papel });
  });
}
