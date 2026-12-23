/**
 * Qué nombres se muestran mientras se juega, para que ninguno le tape la cara a otra persona. Puro: se prueba en Node.
 *
 * Al llegar cada quien ya leyó el suyo, de a ocho. Durante la noche las fichas se turnan entre quienes siguen en vela, y una ficha es
 * más ancha que dos personas: con mucha gente en el agua, la de adelante taparía la cara de quien está atrás. Por eso en cada turno
 * salen solo las que tienen dónde ponerse.
 */
export interface Recuadro {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Cuánto de una cara puede rozar una ficha. */
const ROCE = 0.15;

function encima(a: Recuadro, b: Recuadro): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * De `vivos`, hasta `tope` nombres para el turno `turno`: los que no tapan a nadie de `caras` (en el orden de las personas, `null` si no
 * se ve) ni se pisan entre ellos. Cada turno empieza por la persona que sigue, así a todas las que tienen lugar les toca.
 */
export function nombresQueEntran(vivos: readonly number[], tope: number, turno: number, ficha: (i: number) => Recuadro | null, caras: readonly (Recuadro | null)[]): number[] {
  const n = vivos.length, van: number[] = [], puestas: Recuadro[] = [];
  for (let k = 0; k < n && van.length < tope; k++) {
    const i = vivos[(turno + k) % n] as number, f = ficha(i);
    if (!f || puestas.some((p) => encima(f, p) > 0) || caras.some((c, j) => c && j !== i && encima(f, c) > ROCE * c.w * c.h)) continue;
    van.push(i);
    puestas.push(f);
  }
  return van;
}
