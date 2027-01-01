/**
 * Pure label placement for the Piñata game (no Pixi, no DOM).
 * Every label is a rectangle whose (x, y) is its TOP-LEFT corner in screen pixels.
 */

import { palabras, type Formas } from "../nombres";

export interface Rect { x: number; y: number; w: number; h: number }
/** `rings`: how far it may be moved, when far from its owner is worse than not at all. */
export interface LabelItem extends Rect { id: number; priority: number; ignoreBlocked?: boolean; rings?: number }
export interface Bounds { w: number; h: number; top: number; bottom: number }
export interface Placed { id: number; x: number; y: number }

/** Ring search reach, and the smaller reach of the fallback pass that ignores `blocked`. */
const MAX_RINGS = 12;
const FALLBACK_RINGS = 3;
/** Hard cap on labels processed per call; lower priorities beyond it are dropped. */
export const MAX_LABEL_ITEMS = 40;

const fin = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);
const size = (v: number): number => Math.max(0, fin(v));

function hits(x: number, y: number, w: number, h: number, list: Rect[]): boolean {
  for (let i = 0; i < list.length; i++) {
    const o = list[i] as Rect;
    if (x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h) return true;
  }
  return false;
}

/**
 * Greedy, deterministic de-overlap. Higher priority is placed first and keeps its
 * (clamped) anchor; the rest search outward in rings for the nearest free spot.
 * Only the top MAX_LABEL_ITEMS items by priority are processed: extras are dropped,
 * so the result covers processed items only. Labels that find no free spot are
 * omitted too (cap them upstream). `blocked` rectangles (e.g. the piñata) are avoided
 * when possible; if that fails, a cheap short search ignores them but still never
 * overlaps another label. `hard` rectangles (the counter, the kid) are never overlapped,
 * not even by that short search.
 */
export function layoutLabels(items: LabelItem[], bounds: Bounds, blocked: Rect[] = [], hard: Rect[] = []): Placed[] {
  const bw = size(bounds.w), top = fin(bounds.top), bot = Math.max(top, fin(bounds.h) - fin(bounds.bottom));
  const order = items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => fin(b.it.priority) - fin(a.it.priority) || a.i - b.i)
    .slice(0, MAX_LABEL_ITEMS);
  const placed: Rect[] = [...hard];
  const withBlocked: Rect[] = [...blocked, ...hard];
  const out: Placed[] = [];
  let w = 0, h = 0, ax = 0, ay = 0, sx = 1, sy = 1, rx = 0, ry = 0;
  const clampX = (x: number): number => Math.min(Math.max(0, x), Math.max(0, bw - w));
  const clampY = (y: number): number => Math.min(Math.max(top, y), Math.max(top, bot - h));

  /** Nearest free spot within `rings`; result goes to rx/ry (no allocation per probe). */
  const search = (avoid: Rect[], rings: number): boolean => {
    rx = ax; ry = ay;
    if (!hits(rx, ry, w, h, avoid)) return true;
    for (let r = 1; r <= rings; r++) {
      let found = false, bestD = Infinity, bx = 0, by = 0;
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const cx = clampX(ax + i * sx), cy = clampY(ay + j * sy);
          const d = (cx - ax) ** 2 + (cy - ay) ** 2;
          if (d < bestD && !hits(cx, cy, w, h, avoid)) { found = true; bestD = d; bx = cx; by = cy; }
        }
      }
      if (found) { rx = bx; ry = by; return true; }
    }
    return false;
  };

  for (const { it } of order) {
    w = size(it.w); h = size(it.h);
    ax = clampX(fin(it.x)); ay = clampY(fin(it.y));
    sx = Math.max(1, w / 2); sy = Math.max(1, h * 0.6);
    // Un item con `ignoreBlocked` no se corre por lo blando:
    // se busca lugar cerca de su sitio, sin pasar por encima de los demás ni de los obstáculos duros.
    const found = it.ignoreBlocked ? search(placed, it.rings ?? MAX_RINGS) : search(withBlocked, MAX_RINGS) || search(placed, FALLBACK_RINGS);
    if (!found) continue;
    const r = { x: rx, y: ry, w, h };
    placed.push(r);
    withBlocked.push(r);
    out.push({ id: it.id, x: rx, y: ry });
  }
  return out;
}

/** Los nombres que van a los pies: el que se encima con otro baja un renglón, y nunca sube a taparle la cara a nadie. */
export function haciaAbajo<T extends Rect>(items: readonly T[], aire: number): T[] {
  const puestos: T[] = [];
  for (const it of items) {
    let y = it.y;
    while (hits(it.x - aire, y, it.w + 2 * aire, it.h, puestos)) y += it.h + aire;
    puestos.push({ ...it, y });
  }
  return puestos;
}

/**
 * Of the people who just caught their candy, label the `max` most recent ones and report
 * how many are left over, for a single compact "+N" chip.
 */
export function capRecent(items: { id: number; seq: number }[], max: number): { shown: number[]; more: number } {
  const m = Math.max(0, Math.floor(fin(max)));
  const sorted = [...items].sort((a, b) => b.seq - a.seq || a.id - b.id);
  return { shown: sorted.slice(0, m).map((x) => x.id), more: Math.max(0, sorted.length - m) };
}

/** Cuántos nombres hay como mucho en el piso de una pantalla parada, en tres columnas: con más renglones taparían a la gente. */
export const EN_EL_PISO = 15;
/** Cuántos lugares hay en el piso, entre los `pies` de la gente y el `fondo`, con renglones de `alto`: siempre uno, y renglones enteros. */
export const lugaresEnElPiso = (pies: number, fondo: number, alto: number): number => Math.min(EN_EL_PISO, 3 * Math.max(1, Math.floor((fondo - pies) / Math.max(1, alto))));

/**
 * De los `lugares` del piso, cuántos quedan para quienes acaban de atajar cuando hay `esperan` personas que esperan sin verse: dos renglones. Uno solo si con eso
 * entran todas las que esperan, o si en el piso no hay más de dos.
 */
export const paraQuienAtaja = (lugares: number, esperan: number): number => (lugares <= 6 || esperan <= lugares - 3 ? 3 : 6);

/**
 * Cómo va cada nombre en el piso cuando hay mucha gente, y cuántas columnas ocupa: con su apellido si entra, y si no o si lleva un número, con la inicial. Si
 * tampoco entra, el nombre solo, cuando nadie más se llama así. Nunca se corta ni se achica más de lo que se lee: si no entra de ninguna forma en una columna,
 * ocupa dos, y si no, el renglón. `cabe` prueba un texto con la letra más chica que se lee.
 */
export function nombresDelPiso(nombres: readonly string[], formas: readonly Formas[], cabe: (s: string, columnas: number) => boolean): { texto: string; columnas: number }[] {
  const pila = nombres.map((s) => palabras(s)[0] ?? ""), cuantas = new Map<string, number>(), llano = (s: string): string => s.toLocaleLowerCase("es");
  for (const p of pila) cuantas.set(llano(p), (cuantas.get(llano(p)) ?? 0) + 1);
  return formas.map((f, i) => {
    const solo = pila[i] as string, van = [...(/\s\d+$/.test(nombres[i] as string) ? [] : [f[2]]), f[1], ...(solo && cuantas.get(llano(solo)) === 1 ? [solo] : [])];
    for (const columnas of [1, 2, 3]) {
      const texto = van.find((s) => cabe(s, columnas));
      if (texto) return { texto, columnas };
    }
    return { texto: van.at(-1) as string, columnas: 3 };
  });
}
