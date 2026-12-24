import { disposicionDeMarcas, medidasMarcador } from "./kit/marcador";
import type { Caja, Zona } from "./encuadre";

/**
 * Cómo sale alguien de un juego de plaza (el trompo, la piñata y el sapo), en tres tiempos que se entienden sin leer y sin sonido:
 *
 * 1. **A quién le toca.** Un haz de luz cae sobre esa persona, su nombre se agranda con su cara y los demás nombres se apagan.
 * 2. **Qué le pasa.** El hecho del juego: el trompo que vuela a su mano, el dulce que ataja, la ranita que cae al agua.
 * 3. **Ya no juega.** Una de las luces del contador, la suya, vuela hasta ella y se vuelve su farolito. Queda prendido hasta el final.
 *
 * El contador es la misma cuenta que la plaza: cada luz que se va de arriba es un farolito más entre la gente. Puro, sin Pixi ni DOM. No sabe
 * quién gana: recibe quién sale y a qué hora, que es lo que el juego ya decidió.
 */

/** Alguien que sale: su puesto en la lista, la hora del hecho que lo saca y cuánto después tiene lo suyo en las manos (o su ranita, en el agua). */
export interface Sale {
  quien: number;
  at: number;
  llega: number;
  /** Casi: le toca igual que a los demás, y al final se queda. Hasta el hecho no hay forma de saberlo. */
  casi?: boolean;
  /** Sale sin que nadie lo anuncie: solo se prende su farolito. */
  callada?: boolean;
}

/** Los tiempos de una salida, en segundos de juego. */
export const TIEMPOS = {
  /** Cuánto antes del hecho cae la luz. */
  avisa: 0.7,
  /** Cuánto sigue la ficha grande cuando ya tiene lo suyo. */
  sigue: 0.25,
  /** Cuándo sale la luz del contador, desde el hecho: llega con lo suyo. */
  parte: 0.05,
  /** Cuánto dura el estallido de color cuando llega. */
  estalla: 0.5,
} as const;

const c01 = (x: number): number => Math.max(0, Math.min(1, x));
const suave = (x: number): number => { const k = c01(x); return k * k * (3 - 2 * k); };
/** Llega pasándose un poco y vuelve. */
const salta = (x: number): number => { const k = c01(x) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };

/** Lo que se ve de la salida de alguien `x` segundos después de su hecho (negativo: todavía le toca). */
export interface Momento {
  /** Cuánto del haz de luz. */
  luz: number;
  /** El tamaño de su ficha grande, de 0 a 1 y un poco más con el golpe. */
  ficha: number;
  /** Por dónde va el estallido, de 0 a 1, o -1 si no hay. */
  estalla: number;
  /** Por dónde va su luz desde el contador, de 0 a 1, o -1 si no viaja. */
  viaja: number;
  /** El tamaño de su farolito. */
  farol: number;
}

/** Hasta cuándo dura lo de alguien, desde su hecho. */
export const terminaDe = (s: Pick<Sale, "llega" | "casi">): number => (s.casi ? 0.75 : s.llega + TIEMPOS.sigue);

export function momentoDe(x: number, s: Pick<Sale, "llega" | "casi" | "callada">): Momento {
  const T = TIEMPOS, fin = terminaDe(s), y = x - s.llega, golpe = x > 0 && x < 0.3 ? Math.sin((Math.PI * x) / 0.3) : 0;
  return {
    luz: s.callada || x >= fin ? 0 : suave((x + T.avisa) / 0.22) * (1 - suave((x - fin + 0.3) / 0.3)),
    ficha: s.callada || x < -T.avisa || x >= fin ? 0 : salta((x + T.avisa) / 0.26) * (1 - suave((x - fin + 0.2) / 0.2)) * (1 + 0.16 * golpe),
    estalla: !s.casi && y >= 0 && y < T.estalla ? y / T.estalla : -1,
    viaja: !s.casi && x >= T.parte && y < 0 ? (x - T.parte) / (s.llega - T.parte) : -1,
    farol: s.casi || y < 0 ? 0 : salta(y / 0.3),
  };
}

/**
 * Quiénes llevan la ficha grande: a lo sumo `tope` a la vez. Salen de la lista entera, así una ficha no aparece y desaparece según el cuadro.
 * Primero una por cada grupo que sale junto, así ningún grupo se va sin que se lea de quién es, y después las demás que entren. Las que no
 * entran llevan igual su luz y su farolito. `aire` es lo que tiene que pasar entre una ficha y otra que no son del mismo grupo: dos
 * nombres grandes que entran casi a la vez no los lee nadie.
 */
export function conFicha(salen: readonly Sale[], tope: number, aire = 0.3): Set<number> {
  const orden = salen.filter((s) => !s.callada).sort((a, b) => a.at - b.at || a.quien - b.quien), van: Sale[] = [];
  const entra = (s: Sale): boolean => !van.some((o) => s.at !== o.at && Math.abs(s.at - o.at) < aire)
    && van.filter((o) => s.at - TIEMPOS.avisa < o.at + terminaDe(o) && o.at - TIEMPOS.avisa < s.at + terminaDe(s)).length < tope;
  const primera = (s: Sale, i: number): boolean => i === 0 || (orden[i - 1] as Sale).at !== s.at;
  for (const vuelta of [true, false]) orden.forEach((s, i) => { if (primera(s, i) === vuelta && entra(s)) van.push(s); });
  // En el orden en que salen: así se sabe cuál ficha hace falta primero.
  return new Set(van.sort((a, b) => a.at - b.at || a.quien - b.quien).map((s) => s.quien));
}

/** Lo más que crece el contador cuando late: su lugar se cuenta siempre con este tamaño. */
export const LATE = 1.17;
/** Cuánto se agranda el contador: late con cada hecho, y con muchos juntos no crece más. */
export function latido(t: number, horas: readonly number[]): number {
  let k = 0;
  for (const h of horas) {
    const x = t - h;
    if (x >= 0 && x < 0.36) k = Math.max(k, x < 0.08 ? x / 0.08 : 1 - suave((x - 0.08) / 0.28));
  }
  return 1 + (LATE - 1) * k;
}

/** El camino de la luz, del contador a la persona: sube un poco y cae. */
export function enViaje(u: number, de: { x: number; y: number }, a: { x: number; y: number }): { x: number; y: number } {
  const k = c01(u) ** 1.35, lejos = Math.hypot(a.x - de.x, a.y - de.y);
  // De costado y no para arriba: el contador ya está contra el borde.
  return { x: de.x + (a.x - de.x) * k + 0.18 * lejos * Math.sin(Math.PI * k), y: de.y + (a.y - de.y) * k };
}

/**
 * Dónde está la luz número `i` (desde 0) de la fila de marcas, contado desde la esquina del contador. Sin fila (demasiadas personas), el medio
 * de la caja del número, que mide `ancho`.
 */
export function luzDelContador(i: number, o: { total: number; k: number; w: number; ancho: number; anchoMax?: number | undefined; filasMax?: number | undefined }): { x: number; y: number; d: number } {
  const m = medidasMarcador(o.k), d = disposicionDeMarcas(o.total, o.k, o.w, o.anchoMax, o.filasMax);
  if (!d) return { x: o.ancho / 2, y: m.alto / 2, d: m.fuente * 0.8 };
  const j = Math.max(0, Math.min(o.total - 1, i));
  return { x: d.pad + d.paso / 2 + (j % d.cols) * d.paso, y: m.alto + 8 * Math.max(0.01, o.k) + d.pad + d.paso / 2 + Math.floor(j / d.cols) * d.paso, d: d.d };
}

/** Una persona en la pantalla: el medio, lo de arriba de su cabeza, sus pies y lo ancho. */
export interface EnLaPantalla {
  x: number;
  arriba: number;
  pie: number;
  ancho: number;
}

/** Desde qué peso algo no se tapa nunca: el contador. Si no hay otro lugar, la ficha no se ve. */
export const INTOCABLE = 20;
export const pisa = (a: Caja, b: Caja): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** El peso de otra ficha grande: no se tapan entre ellas. */
export const DE_OTRA = 9;

/**
 * Dónde va la ficha grande de alguien, que mide `w` por `h`: encima de su cabeza y, si ahí tapa algo que importa, a un costado, a sus pies o un
 * escalón más allá, donde no pise la de quien sale con ella. Siempre entera adentro de la `zona`. `cuida` son las cajas que no conviene
 * tapar y cuánto pesa cada una. `fijo` es el puesto que ya tenía: lo conserva aunque algo se mueva atrás, porque un nombre que salta de
 * lugar no se lee. Solo lo cambia por no tapar el contador.
 */
export function lugarDeLaFicha(p: EnLaPantalla, w: number, h: number, zona: Zona, cuida: readonly (Caja & { peso: number })[], aire: number, fijo?: number): Caja & { puesto: number } {
  const medio = (p.arriba + p.pie) / 2, escalon = h + 0.4 * aire;
  // Lo más alto de lo que hay encima de esa persona (la gente de atrás, la piñata): por ahí arriba no tapa a nadie.
  const techo = Math.min(p.arriba, ...cuida.filter((o) => o.peso < DE_OTRA && o.x < p.x + w / 2 && o.x + o.w > p.x - w / 2 && o.y < p.pie).map((o) => o.y));
  let mejor = { x: 0, y: 0, w, h, puesto: 0 }, costo = Infinity;
  ([
    [p.x - w / 2, p.arriba - h - aire], [p.x + p.ancho / 2 + aire, medio - h], [p.x - p.ancho / 2 - aire - w, medio - h],
    [p.x - w / 2, p.arriba - h - aire - escalon], [p.x - w / 2, p.pie + aire], [p.x - w / 2, p.pie + aire + escalon],
    [p.x - w / 2, techo - h - aire], [p.x - w / 2, techo - h - aire - escalon], [p.x - w / 2, p.pie + aire + 2 * escalon],
  ] as const).forEach(([x0, y0], puesto) => {
    const x = Math.max(zona.x0, Math.min(Math.max(zona.x0, zona.x1 - w), x0)), y = Math.max(zona.y0, Math.min(Math.max(zona.y0, zona.y1 - h), y0)), c = { x, y, w, h, puesto };
    let suyo = (puesto === fijo ? -50 : 0.12 * puesto) + (0.8 * Math.hypot(x - x0, y - y0)) / h + (3 * pisa(c, { x: p.x - p.ancho / 2, y: p.arriba, w: p.ancho, h: p.pie - p.arriba })) / (w * h);
    for (const o of cuida) suyo += (o.peso * pisa(c, o)) / Math.max(1, Math.min(w * h, o.w * o.h)) + (o.peso >= INTOCABLE && pisa(c, o) > 0.03 * w * h ? 100 : 0);
    if (suyo < costo) {
      costo = suyo;
      mejor = c;
    }
  });
  return mejor;
}

/** Los puestos que no dependen de lo que hay alrededor: se sabe dónde caen sin mirar a nadie más. */
const SIN_TECHO = new Set([0, 1, 2, 3, 4, 5, 8]);
/**
 * El lugar de la ficha que ya tiene su puesto, sin volver a mirar todo lo que hay alrededor: es el mismo que da `lugarDeLaFicha`. Nada si todavía no
 * tiene puesto, si depende de lo que hay encima o si taparía el contador: ahí se busca de nuevo.
 */
export function sigueEnSuLugar(p: EnLaPantalla, w: number, h: number, zona: Zona, contador: Caja & { peso: number }, aire: number, puesto: number | undefined): (Caja & { puesto: number }) | null {
  if (puesto === undefined || !SIN_TECHO.has(puesto)) return null;
  const c = lugarDeLaFicha(p, w, h, zona, [contador], aire, puesto);
  return c.puesto === puesto ? c : null;
}

/**
 * Con la cámara en marcha dos fichas que entraron separadas se pueden arrimar. La que llegó después se corre lo justo, para el lado en que está.
 */
export function despegar<T extends Caja>(c: T, otras: readonly Caja[], zona: Zona): T {
  let y = c.y;
  for (const o of otras) {
    if (pisa({ ...c, y }, o) <= 0) continue;
    const abajo = o.y + o.h, arriba = o.y - c.h;
    y = (y + c.h / 2 >= o.y + o.h / 2 ? abajo + c.h <= zona.y1 : arriba < zona.y0) ? abajo : arriba;
  }
  return { ...c, y };
}

/**
 * Dónde cuelga un farolito de radio `r` que iría en (x, y), para no tapar lo que está `libre` (la piñata, quien gana): se corre a un costado, para el lado
 * en que ya está, sin alejarse de su persona más que su propio ancho. Si igual lo pisa, se apaga de a poco.
 */
export function lugarDelFarol(x: number, y: number, r: number, libre: readonly Caja[]): { x: number; alfa: number } {
  const cerca = (px: number, b: Caja): number => Math.max(b.x - px, px - b.x - b.w, b.y - y, y - b.y - b.h);
  let corre = 0;
  for (const b of libre) {
    const falta = r - cerca(x, b);
    if (falta <= 0) continue;
    const lado = x < b.x + b.w / 2 ? -1 : 1, para = lado < 0 ? b.x - r : b.x + b.w + r;
    // Si lo que lo pisa le llega recién de arriba o de abajo, se corre de a poco: nunca de un salto.
    const cuanto = Math.min(Math.abs(para - x), falta * 1.5, 2 * r) * lado;
    if (Math.abs(cuanto) > Math.abs(corre)) corre = cuanto;
  }
  return { x: x + corre, alfa: Math.min(1, ...libre.map((b) => Math.max(0, (cerca(x + corre, b) - 0.2 * r) / (0.8 * r)))) };
}
