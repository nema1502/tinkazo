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

/** Cuánto de una cara puede tapar un nombre: el borde del pelo, no la cara. */
const TAPA = 0.08;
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
 * `null`: no hay lugar cerca suyo, y queda el cartel.
 */
export function nombresDeQuienesGanan(quienes: readonly (QuienGana | null)[], zona: Zona, caras: readonly Zona[], aire: number, antes: readonly (number | undefined)[] = []): (LugarDelNombre | null)[] {
  const puestos: Zona[] = [];
  const cuerpos = quienes.map((q) => (q ? { x0: q.x - (q.menton - q.arriba) * 0.35, x1: q.x + (q.menton - q.arriba) * 0.35, y0: q.menton, y1: q.pies } : null));
  const cosas = quienes.flatMap((q) => (q?.cosa ? [q.cosa] : []));
  return quienes.map((q, i) => {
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
    const suyo = candidatos.find((p) => p.cual === antes[i]);
    const elegido = (suyo && libre(suyo, true) ? suyo : undefined) ?? candidatos.find((p) => libre(p, true)) ?? candidatos.find((p) => libre(p, false));
    if (!elegido) return null;
    puestos.push({ x0: elegido.x - w / 2 - 1, x1: elegido.x + w / 2 + 1, y0: elegido.y - h / 2 - 1, y1: elegido.y + h / 2 + 1 });
    return elegido;
  });
}

/** ¿El nombre quedó lejos de su dueño, y hace falta un hilo que los una? */
export const pideHilo = (q: QuienGana, p: LugarDelNombre): boolean => p.y + q.h / 2 < q.arriba - q.h || p.y - q.h / 2 > q.pies + q.h;

/**
 * Pone la ficha de cada quien en su lugar (el borde izquierdo y el medio de su alto) y, si quedó lejos, tira un hilo hasta su dueño.
 * La que no tiene lugar se apaga. `antes` se anota para el cuadro que sigue.
 */
export function ponerNombres(fichas: readonly (Container | undefined)[], quienes: readonly (QuienGana | null)[], lugares: readonly (LugarDelNombre | null)[], o: { hilos: Graphics; antes: (number | undefined)[]; k: number; tinta: number; papel: number }): void {
  o.hilos.clear();
  fichas.forEach((f, i) => {
    const q = quienes[i], p = lugares[i];
    if (!f) return;
    f.visible = !!q && !!p;
    if (!q || !p) return;
    o.antes[i] = p.cual;
    f.position.set(p.x - q.w / 2, p.y);
    if (!pideHilo(q, p)) return;
    const [de, a] = p.y < q.arriba ? [p.y + q.h / 2, q.arriba] : [p.y - q.h / 2, q.menton];
    o.hilos.moveTo(p.x, de).lineTo(q.x, a).stroke({ width: 4 * o.k, color: o.tinta }).moveTo(p.x, de).lineTo(q.x, a).stroke({ width: 2 * o.k, color: o.papel });
  });
}
