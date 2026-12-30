import { esResultadoDeTurnos } from "../../modos/turnos";
import { normalGuajojo, POR_TANDA, T_AMANECER, T_CANTO, T_CRAC, T_LLAMADA, T_POR_TANDA, T_ULTIMO, TOPE_NORMAL, FIJOS, TARJETA, LISTA_MAX, silencioDe, silenciosPara } from "./guajojo-duracion";
import { nombresDelJuego } from "../nombres";
import type { FinalParaElVideo } from "../para-el-video";
import { acotar } from "./kit/azar";
import { decisivo as momentoDecisivo, primeraQueDejaSoloPremiados } from "./decisivo";
import { planoEntero, planoSobre } from "./kit/director";
import { PRIORIDAD } from "./kit/guion";
import { lugarDe, type Lugar } from "./kit/respuestas";
import type { Arc, Caja, Contexto, Kit, LineaGuion, Momentos, Plan, Respuestas, TipoPaso } from "./kit/tipos";

/**
 * Guajojó: el plan, puro.
 *
 * La noche en vela. Cada quien llega al curichi con su vela y se queda en su hoja
 * de victoria. El canto del guajojó da sueño: con cada verso, quienes siguen en
 * vela saltan a la hoja que sigue, más cerca del ave. Cuando calla abre sus dos
 * ojos amarillos, la mirada pasa por las caras a ver quién sigue en vela, y a
 * alguien se le cierran los ojos: se le apaga la vela, se acurruca en su hoja y
 * las luciérnagas lo tapan. La última persona en vela ve amanecer, y el guajojó
 * vuela para ella.
 *
 * Esto es lo único que sabe lo que va a pasar y cuándo. El ganador llega dado
 * (`ctx.ganadores`) y el plan solo lo cuenta: nunca se duerme, pero la sala no lo
 * sabe porque la mirada, los cabeceos y el orden en que se duerme cada uno salen
 * del azar de la ronda, no de quién gana. Sin DOM, sin reloj y sin
 * `Math.random`: se prueba en Node.
 *
 * Con varios premios la noche termina cuando quedan en vela quienes ganan
 * (`enVela`), en los mismos segundos: ver `plumaDe`.
 *
 * Los lugares son del camino al ave, no de la pantalla: `x` de -1 a 1 a lo ancho y `z`
 * de 0 (la largada, cerca) a 1 (el palo, lejos). La escena los proyecta con
 * `proyectar`, y la cámara del kit encuadra esa proyección.
 *
 * Los giros de los cuatro arcos:
 * - **susto**: en el penúltimo silencio la mirada se detiene en la ganadora (o en
 *   una de las que ganan), que cabecea y aguanta.
 * - **remontada**: sale última y en el último canto pasa a todos.
 * - **duelo**: un silencio más, con la rival adelante hasta el final.
 * - **tapada**: el canto corto (dos notas) y cae una tanda grande.
 */

/* ------------------------------------------------------------- las medidas */
// Los tiempos viven en `guajojo-duracion.ts`, sin dependencias: el selector necesita saber cuánto dura antes de jugarlo.
export { POR_TANDA, T_AMANECER, T_CANTO, T_CRAC, T_LLAMADA, T_POR_TANDA, T_ULTIMO, silenciosPara };
/** El canto corto de la tapada. */
export const T_CANTO_CORTO = 1.7;
/** El palo (donde está el guajojó), al fondo del sendero. */
export const Z_PALO = 1.06;
/** Adonde llega la ganadora al amanecer, a los pies del palo. */
export const Z_META = 0.97;
/** Dónde esperan los dos últimos, a cada lado del palo. */
export const Z_ULTIMOS = 0.74;
/** Cuánto se va de lado a quien se le cierran los ojos. */
const ARRASTRE = 0.028;
/** Cuánto lleva acurrucarse. */
export const T_SIENTA = 0.28;

/* ------------------------------------------------------------------- tipos */
export interface Pant {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
}

export interface Tramo {
  t0: number;
  t1: number;
  x0: number;
  x1: number;
}

export interface Tambaleo {
  quien: number;
  t0: number;
  t1: number;
  /** `true` si no aguanta: es el que cae en el crac de este silencio. */
  cae: boolean;
}

export interface Ciclo {
  c: number;
  /** El último silencio: quedan quienes ganan y la rival, y solo cae la rival. */
  ultimo: boolean;
  /** Un silencio de práctica: nadie se sienta. */
  practica: boolean;
  /** La tapada: el canto se corta antes. */
  corto: boolean;
  /** Empieza el canto, empieza el silencio, empieza el crac y termina. */
  t0: number;
  tSil0: number;
  tCrac0: number;
  t1: number;
  /** A quiénes se les apaga la vela en este silencio, en orden, y la hora de cada uno. */
  victimas: number[];
  tCae: number[];
  /** Las notas que baja el canto (de tres a cinco). */
  notas: number;
  mirada: Tramo[];
  tambaleos: Tambaleo[];
  /** Quién tambalea y aguanta a la vista de todos en este silencio (el que cuenta el relator), y cuándo. */
  destacado?: { quien: number; t: number };
  /** En el último silencio: a quién mira primero. */
  primero?: number;
}

export interface Datos {
  n: number;
  ganador: number;
  rival: number;
  ganadores: readonly number[];
  /** Quiénes llegan en vela al amanecer, en el orden de los premios: quien gana y, con varios premios, todos los que ganan. */
  enVela: readonly number[];
  arco: Arc;
  ciclos: Ciclo[];
  tLista0: number;
  tLista1: number;
  tAmanecer0: number;
  /** Cuándo se duerme cada uno (Infinity si nunca), y en qué ciclo. */
  sienta: number[];
  cicloDe: number[];
  /** Dónde largan y hacia dónde van, por persona. */
  x0: number[];
  z0: number[];
  /** Hasta dónde llega cada uno al final de cada canto. */
  meta: number[][];
  /** A qué lado de la hinchada va cada uno cuando se sienta. */
  xHinchada: number[];
  /** Los tambaleos de cada persona. */
  tamb: Tambaleo[][];
  /** De a ocho, el orden en que se muestran en la lista. */
  orden: number[];
  /** El lugar, de lado a lado, adonde van en los últimos cantos quienes llegan al último silencio. Los demás no tienen. */
  xFinal: (number | undefined)[];
}

/* ---------------------------------------------------------------- utilidades */
const suave = (v: number): number => {
  const x = acotar(v, 0, 1);
  return x * x * (3 - 2 * x);
};
const entre = (a: number, b: number, k: number): number => a + (b - a) * k;

/** La permutación sembrada de una lista. */
function mezclar<T>(xs: readonly T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/**
 * Cuántos se sientan en cada silencio de práctica o de verdad (sin contar el último, que es de la rival sola).
 * Más al principio; con la tapada, el primero es una tanda grande; con más de 64, el primero sienta a la mitad.
 * Si hay menos gente que silencios, los de práctica van primero.
 */
export function repartoDe(victimas: number, ciclos: number, arco: Arc, n: number): number[] {
  const m = Math.max(1, ciclos - 1);
  if (victimas <= 0) return Array.from({ length: m }, () => 0);
  if (victimas < m) return Array.from({ length: m }, (_, c) => (c >= m - victimas ? 1 : 0));
  const peso = Array.from({ length: m }, (_, c) => Math.pow(ciclos - c, 1.4) * (c === 0 ? (arco === "tapada" ? 1.7 : n > 64 ? 2.6 : 1) : 1));
  const suma = peso.reduce((a, b) => a + b, 0);
  const crudo = peso.map((p) => (p / suma) * victimas);
  const cuenta = crudo.map((v) => Math.max(1, Math.floor(v)));
  let resto = victimas - cuenta.reduce((a, b) => a + b, 0);
  // Lo que sobra se reparte a quienes más les faltaba; lo que se pasa se saca del más grande.
  const falta = crudo.map((v, c) => ({ c, f: v - (cuenta[c] as number) })).sort((a, b) => b.f - a.f || a.c - b.c);
  for (let i = 0; resto > 0; i = (i + 1) % m) {
    const f = falta[i];
    if (f) cuenta[f.c] = (cuenta[f.c] as number) + 1;
    resto--;
  }
  while (resto < 0) {
    const big = cuenta.indexOf(Math.max(...cuenta));
    cuenta[big] = (cuenta[big] as number) - 1;
    resto++;
  }
  return cuenta;
}

/* ------------------------------------------------------------- la proyección */
export interface Geo {
  yH: number;
  yPie: number;
  mitad: number;
  cuerpo: number;
  cx: number;
  alto: number;
  retrato: boolean;
}

export function geoDe(p: Pant): Geo {
  const alto = p.bottom - p.top;
  const retrato = p.h > p.w * 1.1;
  return {
    yH: p.top + alto * (retrato ? 0.3 : 0.33),
    yPie: p.bottom - alto * 0.05,
    mitad: retrato ? p.w * 0.55 : p.w * 0.46,
    cuerpo: alto * (retrato ? 0.19 : 0.23),
    cx: p.w / 2,
    alto,
    retrato,
  };
}

/** De un lugar del sendero a la pantalla: dónde pisa y cuánto mide ahí un cuerpo (`s`, de 0 a 1). */
export function proyectar(g: Geo, x: number, z: number): { x: number; y: number; s: number } {
  const s = 1 / (1 + 1.8 * z);
  return { x: g.cx + x * g.mitad * s, y: g.yH + (g.yPie - g.yH) * s, s };
}

/**
 * El lugar de las marcas del contador. A lo ancho, solo la esquina: en un renglón llegaban a media pantalla y le tapaban un ojo y el
 * pico al guajojó justo cuando canta. En una pantalla parada el ave va más abajo, y quedan como siempre.
 */
export const filaDeMarcas = (p: { w: number; retrato: boolean }): { ancho: number; filas: number } | null => (p.retrato ? null : { ancho: p.w * 0.27, filas: 4 });

/** El palo del guajojó: la caja que la cámara guarda en todo cuadro (el palo entero, con los ojos). */
export function cajaDelPalo(g: Geo): Caja {
  const base = proyectar(g, 0, Z_PALO);
  const alto = g.alto * 0.34;
  const ancho = alto * 0.62;
  return { x: g.cx - ancho / 2, y: base.y - alto, w: ancho, h: alto + g.alto * 0.04 };
}

/** La caja de un cuerpo que está en (x, z), con su nombre arriba. */
export function cajaDeCuerpo(g: Geo, x: number, z: number): Caja {
  const q = proyectar(g, x, z);
  const h = g.cuerpo * q.s;
  const w = Math.max(h * 0.55, 70 * Math.min(1, g.alto / 540));
  return { x: q.x - w / 2, y: q.y - h * 1.5, w, h: h * 1.5 + h * 0.1 };
}

/* ---------------------------------------------------------------- el movimiento */
/** Cuánto camina de 0 a 1 en un canto, con arranque y freno. */
const paso = (f: number): number => suave(f);

/** Con una sola persona en vela, al amanecer se acerca a los pies del palo. Si ganan varias no se mueve ninguna: la que caminara sería la primera. */
const caminaAlPalo = (d: Datos, i: number, t: number): boolean => i === d.ganador && d.enVela.length === 1 && t > d.tAmanecer0;

/** Dónde está la persona `i` a lo largo del sendero en el segundo `t`. */
export function zDe(d: Datos, i: number, t: number): number {
  let z = d.z0[i] as number;
  const cae = d.cicloDe[i] as number;
  for (const c of d.ciclos) {
    if (t <= c.t0) return z;
    const g = (d.meta[i] as number[])[c.c] as number;
    if (t < c.tSil0) return entre(z, g, paso((t - c.t0) / (c.tSil0 - c.t0)));
    z = g;
    if (cae === c.c) {
      // No le alcanzó el freno: arrastra los pies hasta que pisa la ramita.
      const ts = d.sienta[i] as number;
      return z + ARRASTRE * (1 - Math.exp(-3 * (Math.min(t, ts) - c.tSil0)));
    }
  }
  if (caminaAlPalo(d, i, t)) return entre(z, Z_META, suave((t - d.tAmanecer0) / T_AMANECER));
  return z;
}

/** Dónde está de lado a lado. Quienes llegan al último silencio van a su lugar junto al palo, y los que se sientan van a la hinchada. */
export function xDe(d: Datos, i: number, t: number): number {
  const base = d.x0[i] as number;
  const ult = d.ciclos[d.ciclos.length - 1] as Ciclo;
  const pen = d.ciclos[Math.max(0, d.ciclos.length - 2)] as Ciclo;
  let x = base;
  const destino = d.xFinal[i];
  if (destino !== undefined) {
    x = entre(base, destino, suave((t - pen.t0) / Math.max(0.1, ult.tSil0 - pen.t0)));
    if (caminaAlPalo(d, i, t)) x = entre(x, 0, suave((t - d.tAmanecer0) / T_AMANECER));
  }
  const ts = d.sienta[i] as number;
  if (t > ts) {
    const xs = d.xHinchada[i] as number;
    // Se quedan donde cayeron casi un segundo, para que se vea que se sientan, y recién ahí van a la hinchada.
    x = entre(x, xs, suave((t - ts - 0.9) / 0.7));
  }
  return x;
}

/** Cuánto cabecea, de 0 a 1: los ojos se le cierran cuando la alcanza la mirada, y al aguantar se despabila. Igual a quien se duerme que a quien no. */
export function cabeceoDe(d: Datos, i: number, t: number): number {
  let s = 0;
  for (const e of d.tamb[i] ?? []) {
    if (t < e.t0 || t > e.t1 + 0.45) continue;
    const sube = suave((t - e.t0) / 0.18);
    const baja = t > e.t1 ? 1 - suave((t - e.t1) / 0.4) : 1;
    s = Math.max(s, sube * baja);
  }
  return s;
}

/** Lo que se mueve en el 2D: el cabeceo, y un poco más en quien se está por dormir. */
export function swayDe(d: Datos, i: number, t: number): number {
  let s = cabeceoDe(d, i, t);
  // El que no alcanza a frenar viene tambaleando desde que se calló el canto.
  const ts = d.sienta[i] as number;
  const c = d.ciclos[d.cicloDe[i] as number];
  if (c && t >= c.tSil0 && t < ts) s = Math.max(s, 0.35 + 0.4 * suave((t - c.tSil0) / Math.max(0.1, ts - c.tSil0)));
  return s;
}

/** De 0 a 1: cuánto se sentó la persona `i` (0 de pie, 1 sentada). */
export const sentadaDe = (d: Datos, i: number, t: number): number => {
  const ts = d.sienta[i] as number;
  return Number.isFinite(ts) ? suave((t - ts) / T_SIENTA) : 0;
};

/** Cuántos siguen de pie en `t`. */
export function quedanEn(d: Datos, t: number): number {
  let sentados = 0;
  for (let i = 0; i < d.n; i++) if ((d.sienta[i] as number) <= t) sentados++;
  return Math.max(1, d.n - sentados);
}

/** Quiénes siguen de pie en `t`. */
export function enPieEn(d: Datos, t: number): number[] {
  const r: number[] = [];
  for (let i = 0; i < d.n; i++) if ((d.sienta[i] as number) > t) r.push(i);
  return r;
}

/** Dónde está la mirada en `t` y cuánto abiertos tiene los ojos (de 0 a 1), o `null` si están cerrados. */
export function miradaDe(d: Datos, t: number): { x: number; abierto: number } | null {
  for (const c of d.ciclos) {
    const ab = suave((t - (c.tSil0 + 0.05)) / 0.3) * (1 - suave((t - (c.t1 - 0.25)) / 0.25));
    if (t < c.tSil0 + 0.05 || t > c.t1) continue;
    let x = (c.mirada[0] as Tramo).x0;
    for (const tr of c.mirada) {
      if (t >= tr.t0) x = entre(tr.x0, tr.x1, suave((t - tr.t0) / Math.max(0.01, tr.t1 - tr.t0)));
      if (t < tr.t1) break;
    }
    return { x, abierto: ab };
  }
  return null;
}

/** El ciclo que está pasando en `t` y en qué fase está. */
export type FaseJuego = "llamada" | "lista" | "canto" | "silencio" | "crac" | "amanecer";
export function faseDe(d: Datos, t: number): { fase: FaseJuego; ciclo: Ciclo | null } {
  if (t < d.tLista0) return { fase: "llamada", ciclo: null };
  if (t < (d.ciclos[0] as Ciclo).t0) return { fase: "lista", ciclo: null };
  for (const c of d.ciclos) {
    if (t < c.tSil0) return { fase: "canto", ciclo: c };
    if (t < c.tCrac0) return { fase: "silencio", ciclo: c };
    if (t < c.t1) return { fase: "crac", ciclo: c };
  }
  return { fase: "amanecer", ciclo: null };
}

/** Quiénes se ven con su nombre en `t` en la lista: de a ocho, repartidos por la lista, 1,5 s cada tanda. */
export function tandaDeLista(d: Datos, t: number): number[] {
  const m = Math.min(d.n, 64);
  if (d.n > 64 || t < d.tLista0 || t >= d.tLista1) return [];
  const B = Math.max(1, Math.ceil(m / POR_TANDA));
  const b = Math.min(B - 1, Math.floor(((t - d.tLista0) / (d.tLista1 - d.tLista0)) * B));
  return d.orden.filter((_, j) => j % B === b);
}

/**
 * Cuándo recibe su pluma de oro quien ganó el premio `j` (de 0 en adelante). El primer premio siempre es el golpe, el último y el más
 * grande, y nada se alarga: las demás caen antes, mientras amanece, del último lugar al segundo.
 *
 * - con dos o tres, a tres cuartos de segundo una de otra;
 * - de cuatro a diez, en una ola;
 * - con más, o si gana más de la mitad de la gente, primero todas las demás juntas y después la tercera y la segunda.
 *
 * En ese orden, la del primero es la que falta: es como se cuenta un podio, y para entonces ya no queda en vela nadie que no gane.
 *
 * Es la hora del juego, o `null` si cae con el golpe.
 */
export function plumaDe(d: Pick<Datos, "enVela" | "tAmanecer0" | "n">, j: number): number | null {
  const k = d.enVela.length, fin = d.tAmanecer0 + T_AMANECER;
  if (j === 0) return null;
  if (k <= 3) return fin - 0.75 * j;
  if (k > 10 || k > d.n / 2) return fin - (j < 3 ? 0.45 * j : 1.3);
  return fin - 0.3 - 0.13 * (j - 1);
}

/* ------------------------------------------------------------------ el plan */
/** El soplo que apaga una vela: un aire corto y una nota baja que se va. */
function soplo(k: Kit, vol: number, corre = 0): void {
  k.sonido.viento(0.32, 0.3, 41 + corre);
  k.sonido.tono(7 - corre, "evento", { dur: 0.22, timbre: "sine", vol });
}

/**
 * El último silencio cuando ganan varias personas: la mirada pasa por todas las que siguen en vela, de una punta a la otra, se detiene
 * lo mismo en cada una y todas cabecean igual. Recién después va a quien se duerme (si le tocó el final, ahí se queda). Dura lo de
 * siempre, y a quién le toca primero lo sortea la ronda.
 */
function repasarATodas(ci: Ciclo, orden: readonly number[], x: (i: number) => number, rival: number): void {
  const s = ci.tSil0, cada = 2.85 / orden.length, viaja = 0.45 * cada, tCae = ci.tCrac0 + 0.1;
  let desde = 0;
  orden.forEach((i, j) => {
    const a = s + 0.05 + j * cada, llega = a + viaja, cae = i === rival && j === orden.length - 1;
    ci.mirada.push({ t0: a, t1: llega, x0: desde, x1: x(i) }, { t0: llega, t1: cae ? ci.t1 : a + cada, x0: x(i), x1: x(i) });
    ci.tambaleos.push({ quien: i, t0: llega, t1: cae ? tCae : llega + 0.6, cae });
    desde = x(i);
  });
  if (orden[orden.length - 1] !== rival) {
    ci.mirada.push({ t0: s + 2.9, t1: s + 3.25, x0: desde, x1: x(rival) }, { t0: s + 3.25, t1: ci.t1, x0: x(rival), x1: x(rival) });
    ci.tambaleos.push({ quien: rival, t0: s + 3.25, t1: tCae, cae: true });
  }
  ci.primero = orden[0] as number;
  ci.destacado = { quien: ci.primero, t: s + 0.05 + viaja + 0.1 };
}

type Evento = { desde: number; tipo: TipoPaso; quien?: number };

/**
 * El momento decisivo del Guajojó (`decisivo.ts`), en segundos de juego. Lo primero de:
 *
 * - el último silencio: ahí la mirada va a una, después a la otra, y se queda en la rival hasta que cae;
 * - el silencio del susto: la mirada se detiene en la ganadora, que tambalea y aguanta;
 * - con varios premios, el silencio que deja solo a premiados: las dos últimas son la ganadora y la segunda premiada.
 */
export function decisivoDelGuajojo(d: Pick<Datos, "ciclos" | "n" | "arco">, ganadores: readonly number[]): number {
  const ultimo = d.ciclos[d.ciclos.length - 1];
  const susto = cicloDelSusto(d);
  return momentoDecisivo(ultimo ? ultimo.tSil0 : Infinity, susto ? susto.tSil0 : Infinity, quedanSoloPremiados(d, ganadores));
}

/** Cuándo llega el silencio que deja de pie solo a quienes ganan, o `Infinity`: desde que empieza, o desde el momento que diga `cuando`. */
function quedanSoloPremiados(d: Pick<Datos, "ciclos" | "n">, ganadores: readonly number[], cuando = (c: Ciclo): number => c.tSil0): number {
  const fuera = new Set<number>();
  const tramos = d.ciclos.map((c) => {
    for (const v of c.victimas) fuera.add(v);
    return { desde: cuando(c), siguen: Array.from({ length: d.n }, (_, i) => i).filter((i) => !fuera.has(i)) };
  });
  return primeraQueDejaSoloPremiados(tramos, new Set(ganadores), d.n);
}

/** Cuánto antes de que se apague la primera vela la mirada deja de pasar y se clava, en segundos (`guajojo-salida.ts`). */
export const CLAVA = 0.7;
/** Lo que tarda el soplo en bajar por el rayo. */
export const SOPLO = 0.26;
/** Desde cuándo se ve quién se duerme en ese silencio: la mirada se le clava. En el último se clava igual en los dos, y lo dice el soplo que sale. */
const seSabe = (c: Ciclo): number => (c.ultimo ? (c.tCae[0] ?? c.tCrac0) - SOPLO : c.tCrac0 - CLAVA);

/** El silencio del susto, si lo hay. */
function cicloDelSusto(d: Pick<Datos, "ciclos" | "arco">): Ciclo | undefined {
  // El susto es siempre de la ganadora, en el penúltimo silencio (`sustoEn` del plan). Con otro arco, si la mirada se
  // detiene en ella es por azar, como en cualquiera de los que se salvan: no la nombra.
  const sustoEn = Math.max(0, d.ciclos.length - 2);
  return d.arco === "susto" ? d.ciclos.find((c) => c.c === sustoEn && !c.ultimo && !c.practica) : undefined;
}

/** En el último silencio, el pájaro abre los ojos y todavía no miró a nadie. */
const ABRE_LOS_OJOS = 0.32;

/**
 * Cómo termina, para el video del sorteo: el último silencio, con uno o con varios premios. No se ve el rato en que la mirada se
 * detiene en alguien que gana (el susto) ni a alguien con premio durmiéndose. Cuando quedan solo quienes ganan algo, nadie lleva nombre.
 *
 * `vista`: a qué hora se ve lo que la mirada hace en una hora del plan, y cuánto antes de la primera vela se clava en quienes salen. La
 * escena adelanta las dos cosas (`guajojo-salida.ts`), y los ratos tapados tienen que ser los que se ven.
 */
export function finalDelGuajojo(d: Datos, ganadores: readonly number[], vista?: { cuando(c: Ciclo, hora: number): number; clava: number }): FinalParaElVideo {
  const solos = quedanSoloPremiados(d, ganadores), foto = Math.min(d.ciclos.at(-1)?.tSil0 ?? 0, solos) + ABRE_LOS_OJOS;
  // En el susto la mirada se detiene en una sola persona, que es siempre de las que ganan.
  const silencio = cicloDelSusto(d), susto = silencio?.tambaleos.filter((e) => e.quien === silencio.destacado?.quien) ?? [];
  return {
    foto,
    sinNombres: solos,
    seLoLlevan: [
      // Cabecea y se afloja: todo el rato.
      ...susto.map((e) => { const desde = silencio && vista ? vista.cuando(silencio, e.t0) : e.t0; return [desde - 0.1, desde + e.t1 - e.t0 + 0.45] as const; }),
      ...ganadores.flatMap((g) => {
        const t = d.sienta[g] ?? Infinity, c = vista && d.ciclos[d.cicloDe[g] ?? -1];
        return t < foto ? [[c ? Math.min(t - 0.25, c.tCrac0 - vista.clava - 0.1) : t - 0.25, t + T_SIENTA + 0.9] as const] : [];
      }),
    ],
  };
}

export function planGuajojo(ctx: Contexto): Plan<Datos> {
  const n = ctx.nombres.length;
  const ganador = ctx.ganadores[0] ?? 0;
  // Con varios premios ganan los últimos que quedan en vela, todos juntos. Si alcanza para todos (o es un orden de turnos), la noche
  // se cuenta hasta la última persona, y quien se duerme antes también se lleva lo suyo.
  const juntos = ctx.ganadores.length > 1 && new Set(ctx.ganadores).size < n && !esResultadoDeTurnos();
  const enVela = juntos ? [...ctx.ganadores] : [ganador];
  // Con quién se cuenta el giro de la ronda (el susto, el medio de la tapada). Si ganan varias personas la sortea entre ellas, sin
  // mirar qué premio es de cuál: la noche es la misma aunque los premios se repartan al revés, y así nada adelanta quién es la primera.
  const deLaHistoria = juntos ? ([...enVela].sort((a, b) => a - b)[Math.floor(ctx.azar("historia") * enVela.length)] as number) : ganador;
  // La historia del director de emoción: su arco da el sabor de la cámara y del foco.
  // El plan la pide acá, antes de gastar el azar en otra cosa: así el orden es siempre el mismo.
  const historia = ctx.historia(Math.max(2, n), deLaHistoria % Math.max(2, n));
  const arco = historia.arc;
  const rng = ctx.rng;
  // Quien se duerme al último: alguien sin premio si ganan varios; si no, la segunda premiada o la de la historia.
  const propuesta = n < 2 ? ganador : !juntos && ctx.ganadores[1] !== undefined ? ctx.ganadores[1] : historia.rival === ganador ? (ganador + 1) % n : historia.rival % n;
  let rival = propuesta;
  if (juntos) while (enVela.includes(rival)) rival = (rival + 1) % n;

  /* ------------------------------------------------- quién cae y cuándo */
  const resto = mezclar(
    Array.from({ length: n }, (_, i) => i).filter((i) => i !== rival && !enVela.includes(i)),
    rng,
  );
  const NC = silenciosPara(n) + (arco === "duelo" && n > 2 ? 1 : 0);
  const reparto = repartoDe(resto.length, NC, arco, n);
  const lista = n <= LISTA_MAX;
  const tandas = lista ? Math.ceil(n / POR_TANDA) : 0;
  const tLista0 = T_LLAMADA;
  const tLista1 = tLista0 + tandas * T_POR_TANDA;

  const sienta: number[] = Array.from({ length: n }, () => Infinity);
  const cicloDe: number[] = Array.from({ length: n }, () => -1);
  const tamb: Tambaleo[][] = Array.from({ length: n }, () => []);

  // Los lugares de la largada: la de la historia en el medio del grupo con la tapada.
  const orden = Array.from({ length: n }, (_, i) => i).sort((a, b) => ctx.azar(`orden:${a}`) - ctx.azar(`orden:${b}`));
  if (arco === "tapada" && n > 2) {
    orden.splice(orden.indexOf(deLaHistoria), 1);
    orden.splice(Math.floor(orden.length / 2), 0, deLaHistoria);
  }
  const filas = n <= 6 ? 1 : n <= 24 ? 3 : n <= 60 ? 5 : 9;
  const x0 = Array.from({ length: n }, () => 0);
  const z0 = Array.from({ length: n }, () => 0);
  const ancho = Math.min(0.84, 0.18 + 0.12 * n);
  orden.forEach((idx, k) => {
    x0[idx] = n === 1 ? 0 : -ancho + (2 * ancho * k) / (n - 1) + (ctx.azar(`x:${idx}`) - 0.5) * 0.03;
    z0[idx] = ((k % filas) / Math.max(1, filas)) * 0.08;
  });
  // La ganadora y la rival, al final, quedan a cada lado del palo; de qué lado, lo sortea la ronda.
  const ladoG = ctx.azar("lado") < 0.5 ? -1 : 1;
  const xFinal: (number | undefined)[] = Array.from({ length: n }, () => undefined);
  xFinal[rival] = -0.4 * ladoG;
  xFinal[ganador] = 0.4 * ladoG;
  // Si ganan varias, todas las que llegan al último silencio se reparten a lo ancho, en el orden en que ya estaban.
  const finalistas = [...new Set([...enVela, rival])];
  const enFila = juntos ? [...finalistas].sort((a, b) => (x0[a] as number) - (x0[b] as number) || a - b) : [];
  const mitad = Math.min(0.84, 0.2 * (enFila.length - 1)), filasAlFinal = Math.min(4, Math.ceil(enFila.length / 8));
  enFila.forEach((i, j) => (xFinal[i] = -mitad + (2 * mitad * j) / (enFila.length - 1)));

  /* ----------------------------------------------------------- los ciclos */
  const ciclos: Ciclo[] = [];
  let t = tLista1;
  let dado = 0;
  const hacia = (c: number): number => (ctx.azar(`dir:${c}`) < 0.5 ? -1 : 1);
  for (let c = 0; c < NC; c++) {
    const ultimo = c === NC - 1;
    const corto = arco === "tapada" && c === 0 && NC > 2;
    const canto = corto ? T_CANTO_CORTO : T_CANTO;
    const sil = ultimo ? T_ULTIMO : silencioDe(c);
    const t0 = t;
    const tSil0 = t0 + canto;
    const tCrac0 = tSil0 + sil;
    const t1 = tCrac0 + T_CRAC;
    const quienes = ultimo ? [rival] : resto.slice(dado, dado + (reparto[c] as number));
    if (!ultimo) dado += reparto[c] as number;
    ciclos.push({
      c, ultimo, practica: !ultimo && quienes.length === 0, corto, t0, tSil0, tCrac0, t1,
      victimas: quienes, tCae: [], notas: corto ? 2 : 3 + Math.floor(ctx.azar(`notas:${c}`) * 3), mirada: [], tambaleos: [],
    });
    t = t1;
  }
  const tAmanecer0 = t;
  const duracion = tAmanecer0 + T_AMANECER;

  /* ------------------------------------------------ hasta dónde llega cada uno */
  const pace = Array.from({ length: n }, (_, i) => 0.76 + 0.18 * ctx.azar(`pace:${i}`));
  const meta = Array.from({ length: n }, () => [] as number[]);
  // Quién va adelante cuando quedan dos lo sortea la ronda, en todos los arcos: si la remontada dejara siempre atrás a la
  // ganadora y el duelo adelante a la rival, el que va atrás ganaría en la mitad de las rondas (lo mide `audit-delatores`).
  const delante = ctx.azar("delante") < 0.5 ? ganador : rival;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < NC; c++) {
      // Desde el primer canto el grupo se acerca al palo: lo que falta se ve en el sendero, no solo en el contador.
      const f = 0.28 + (0.72 * (c + 1)) / (NC + 1.1);
      let g = (pace[i] as number) * f;
      const alFinal = juntos ? enFila.indexOf(i) : -1, zFinal = alFinal < 0 ? Z_ULTIMOS : Z_ULTIMOS - 0.06 * (alFinal % filasAlFinal);
      if (i === ganador || i === rival || alFinal >= 0) {
        const comun = arco === "remontada" ? 0.9 * Math.pow(f, 1.9) : arco === "duelo" ? 0.97 * f : 0.92 * f;
        g = Math.min(comun * (juntos ? 0.95 + 0.1 * ctx.azar(`delante:${i}`) : i === delante ? 1.05 : 0.95), zFinal - 0.03);
        // Los últimos llegan juntos a sus lugares junto al palo.
        if (c === NC - 1) g = zFinal;
      }
      (meta[i] as number[]).push(Math.max(g, (z0[i] as number) + 0.02));
    }
  }
  // Un solo valor a la mitad del sendero para los que quedan: ni el más adelantado ni el último delata.
  const xHinchada = Array.from({ length: n }, (_, i) => {
    const lado = (x0[i] as number) < 0 ? -1 : 1;
    return lado * (1.25 + 0.55 * ctx.azar(`hin:${i}`));
  });

  /* ----------------------------------- la mirada, los tambaleos y los cracs */
  const datos: Datos = {
    n, ganador, rival, ganadores: ctx.ganadores, enVela, arco, ciclos, tLista0, tLista1, tAmanecer0, sienta, cicloDe, x0, z0, meta, xHinchada,
    tamb, orden: orden.slice(0, Math.min(n, 64)), xFinal,
  };
  const eventos: Evento[] = [{ desde: 0, tipo: "empezo" }];
  const sustoEn = Math.max(0, NC - 2);

  for (const ci of ciclos) {
    const dir = hacia(ci.c);
    const vivos: number[] = [];
    for (let i = 0; i < n; i++) if ((sienta[i] as number) > ci.tSil0) vivos.push(i);
    // El barrido: de un borde del sendero al otro, entre que se abren los ojos y el crac.
    const b0 = ci.tSil0 + 0.45;
    const b1 = ci.tCrac0 - 0.1;
    const xAt = (i: number): number => xDe(datos, i, ci.tSil0);

    if (ci.ultimo && juntos) {
      repasarATodas(ci, dir > 0 ? enFila : [...enFila].reverse(), (i) => xFinal[i] as number, rival);
      ci.tCae = [ci.tCrac0 + 0.1];
    } else if (ci.ultimo) {
      // Los dos últimos, quietos junto al palo: la mirada va a uno, después al otro, y cae la rival.
      // A quién mira primero lo sortea la ronda en todos los arcos: si el susto empezara siempre por la ganadora, el último que se nombra solo sería ella.
      const empieza = ctx.azar("primero") < 0.5 ? ganador : rival;
      ci.primero = empieza;
      const xg = xFinal[ganador] as number, xr = xFinal[rival] as number;
      const s = ci.tSil0;
      const aGanador = (a: number, b: number, hold: number): Tambaleo => ({ quien: ganador, t0: s + a, t1: s + b + hold, cae: false });
      if (empieza === ganador) {
        ci.mirada = [
          { t0: s + 0.05, t1: s + 0.55, x0: 0, x1: xg },
          { t0: s + 0.55, t1: s + 1.9, x0: xg, x1: xg },
          { t0: s + 1.9, t1: s + 2.5, x0: xg, x1: xr },
          { t0: s + 2.5, t1: ci.t1, x0: xr, x1: xr },
        ];
        ci.tambaleos = [aGanador(0.8, 1.7, 0), { quien: rival, t0: s + 2.55, t1: ci.tCrac0 + 0.1, cae: true }];
        ci.destacado = { quien: ganador, t: s + 0.9 };
      } else {
        ci.mirada = [
          { t0: s + 0.05, t1: s + 0.5, x0: 0, x1: xr },
          { t0: s + 0.5, t1: s + 1.4, x0: xr, x1: xr },
          { t0: s + 1.4, t1: s + 1.9, x0: xr, x1: xg },
          { t0: s + 1.9, t1: s + 2.7, x0: xg, x1: xg },
          { t0: s + 2.7, t1: s + 3.2, x0: xg, x1: xr },
          { t0: s + 3.2, t1: ci.t1, x0: xr, x1: xr },
        ];
        ci.tambaleos = [
          { quien: rival, t0: s + 0.8, t1: s + 1.4, cae: false },
          aGanador(2.0, 2.6, 0),
          { quien: rival, t0: s + 3.25, t1: ci.tCrac0 + 0.1, cae: true },
        ];
        ci.destacado = { quien: rival, t: s + 0.9 };
      }
      ci.tCae = [ci.tCrac0 + 0.1];
    } else {
      // El barrido pasa por cada lugar del sendero; el que cae se tambalea cuando lo alcanza y pisa la ramita en el crac.
      const x0b = -1.1 * dir;
      const x1b = 1.1 * dir;
      const llega = (x: number): number => b0 + ((x - x0b) / (x1b - x0b)) * (b1 - b0);
      const vict = [...ci.victimas].sort((a, b) => (xAt(a) - xAt(b)) * dir);
      // Con alguien que gana en vilo (el susto) la mirada se detiene en ella, tambalea y sigue.
      const conSusto = arco === "susto" && ci.c === sustoEn && !ci.practica;
      const hold = 0.75;
      const xw = xAt(deLaHistoria);
      // Cuándo llega la mirada a un lugar: lo que está más allá de ella la alcanza después de que se detuvo en ella.
      const llegaCon = (x: number): number => llega(x) + (conSusto && (x - xw) * dir > 0 ? hold : 0);
      if (conSusto) {
        const tw = llega(xw);
        ci.mirada = [
          { t0: b0, t1: tw, x0: x0b, x1: xw },
          { t0: tw, t1: tw + hold, x0: xw, x1: xw },
          { t0: tw + hold, t1: b1 + hold, x0: xw, x1: x1b },
        ];
        ci.tambaleos.push({ quien: deLaHistoria, t0: tw, t1: tw + hold, cae: false });
        ci.destacado = { quien: deLaHistoria, t: tw + 0.1 };
      } else ci.mirada = [{ t0: b0, t1: b1, x0: x0b, x1: x1b }];
      // Cuándo cae cada uno: en el orden de la mirada, apilados al principio del crac.
      const sep = Math.min(0.12, 0.55 / Math.max(1, vict.length - 1));
      vict.forEach((i, j) => {
        const tc = ci.tCrac0 + 0.04 + j * sep;
        ci.tCae.push(tc);
        ci.tambaleos.push({ quien: i, t0: Math.min(tc - 0.25, llegaCon(xAt(i))), t1: tc, cae: true });
      });
      ci.victimas = vict;
      // Algunos de los que se salvan también tambalean: así tambalear no delata a quien cae, ni a quien gana.
      const salvos = vivos.filter((i) => !vict.includes(i) && i !== deLaHistoria);
      const quiere = Math.min(salvos.length, n <= 8 ? 1 : Math.min(6, Math.round(vivos.length * 0.35)));
      const elegidos = mezclar(salvos, rng).slice(0, quiere);
      // Ella tambalea con la misma chance que los demás que se salvan.
      if (!conSusto && vivos.includes(deLaHistoria) && rng() < quiere / Math.max(1, salvos.length + 1)) elegidos.push(deLaHistoria);
      for (const i of elegidos) {
        const ta = llegaCon(xAt(i));
        ci.tambaleos.push({ quien: i, t0: ta, t1: ta + 0.6, cae: false });
      }
      if (!ci.destacado) {
        const d = ci.tambaleos.filter((e) => !e.cae).sort((a, b) => a.t0 - b.t0)[0];
        if (d && !ci.practica) ci.destacado = { quien: d.quien, t: d.t0 + 0.1 };
        else if (d) ci.destacado = { quien: d.quien, t: d.t0 + 0.1 };
      }
      // La práctica: la mirada pasa, todos aguantan y nadie se sienta; sin tambaleos no habría nada que mirar.
      if (ci.practica && ci.tambaleos.length === 0 && vivos.length > 0) {
        const i = vivos.find((v) => v !== deLaHistoria) ?? (vivos[0] as number);
        const ta = llegaCon(xAt(i));
        ci.tambaleos.push({ quien: i, t0: ta, t1: ta + 0.7, cae: false });
        ci.destacado = { quien: i, t: ta + 0.1 };
      }
    }
    for (const e of ci.tambaleos) (tamb[e.quien] as Tambaleo[]).push(e);
    ci.victimas.forEach((i, j) => {
      sienta[i] = ci.tCae[j] as number;
      cicloDe[i] = ci.c;
    });
    // Un solo hecho por silencio le cuenta al niño qué pasó: el que se sienta (el primero), o el que aguanta.
    if (ci.destacado && (ci.victimas.length === 0 || ci.destacado.t < (ci.tCae[0] as number) - 0.4)) {
      eventos.push({ desde: ci.destacado.t, tipo: "casi", quien: ci.destacado.quien });
    }
    if (ci.victimas.length) eventos.push({ desde: ci.tCae[0] as number, tipo: "salio", quien: ci.victimas[0] });
  }
  eventos.push({ desde: duracion, tipo: "gano", quien: ganador });
  eventos.sort((a, b) => a.desde - b.desde);

  /* ------------------------------------------------------------- el guion */
  const cortos = nombresDelJuego(ctx.nombres);
  const nom = (i: number): string => cortos[i] ?? "";
  const guion: LineaGuion[] = [];
  const decir = (tt: number, clave: string, o: Partial<LineaGuion> = {}, ...args: unknown[]): void => {
    guion.push({ t: tt, texto: ctx.txt(clave, ...args), ...o });
  };
  decir(0.3, "intro", { calor: 0.1 });
  decir(tLista0 + 0.1, "lista", { calor: 0.15 });
  // En la lista, cada tres segundos una frase: la sala nunca espera cuatro sin que le digan algo.
  for (let tt = tLista0 + 2.9; tt < tLista1 - 0.4; tt += 2.9) decir(tt, "busquen", { calor: 0.15 });
  // La llamada: cae el sol, el silbo del guajojó de lejos (tres notas que bajan) y los grillos, que siguen mientras se pasa lista.
  guion.push({ t: 0.2, hacer: (k) => k.sonido.tono(14, "evento", { dur: 0.55, timbre: "sine", vol: 0.05 }) });
  [12, 9, 5].forEach((grado, j) => guion.push({ t: 0.95 + j * 0.4, hacer: (k) => k.sonido.tono(grado, "evento", { dur: 0.22, timbre: "sine", vol: 0.04 }) }));
  for (let j = 0; 0.5 + j * 0.8 < tLista1 - 0.2; j++) guion.push({ t: 0.5 + j * 0.8, hacer: (k) => { k.sonido.tono(17 + (j % 2), "fondo", { dur: 0.05, vol: 0.022 }); k.sonido.despues(110, () => k.sonido.tono(17 + (j % 2), "fondo", { dur: 0.05, vol: 0.02 })); } });
  for (let i = 0; i < tandas; i++) guion.push({ t: tLista0 + i * T_POR_TANDA, hacer: (k) => k.sonido.escalera([7, 8, 9], 70) });
  for (const ci of ciclos) {
    const cal = 0.2 + 0.5 * (ci.c / Math.max(1, NC - 1));
    // Del tercer canto en adelante cambia la frase: el ciclo 2 no repite lo que ya se dijo en el 1. El último canto dice que
    // quedan los dos últimos (es verdad desde el crac de antes): su silencio es el de la palabra de la sala, como todos.
    decir(ci.t0 + 0.05, ci.ultimo ? (juntos ? "ultimosVarios" : "ultimos") : ci.c === 0 ? "canta" : ci.c === 1 ? "cantaOtra" : "cantaMas", { calor: cal });
    // El silbo, y las notas que bajan; en la grave se calla.
    guion.push({ t: ci.t0 + 0.05, hacer: (k) => k.sonido.tono(14, "evento", { dur: 0.55, timbre: "sine", vol: 0.06 }) });
    for (let j = 0; j < ci.notas; j++) {
      const grado = [12, 11, 9, 7, 5][j] as number;
      const tn = ci.t0 + (ci.corto ? 0.65 : 0.7) + j * (ci.corto ? 0.4 : 0.32);
      guion.push({ t: tn, hacer: (k) => k.sonido.tono(grado, "evento", { dur: 0.22, timbre: "sine", vol: j === ci.notas - 1 ? 0.055 : 0.045 }) });
    }
    // Los saltos de hoja en hoja: se oyen mientras canta.
    for (let j = 0; ci.t0 + 0.2 + j * 0.5 < ci.tSil0 - 0.15; j++) guion.push({ t: ci.t0 + 0.2 + j * 0.5, hacer: (k) => k.sonido.tono(3 + (j % 2), "fondo", { dur: 0.06, vol: 0.022 }) });
    // La palabra de la sala: «¡DESPIERTOS!» grande en la escena cada vez que calla el ave, la misma en todos los silencios, y no
    // el nombre de quien se duerme después. La sala le grita a su gente que no se duerma: lo que haga no cambia nada.
    decir(ci.tSil0 + 0.02, "despiertos", { calor: cal + 0.1, prioridad: PRIORIDAD.importante, palabra: true });
    guion.push({ t: ci.tSil0 + 0.02, hacer: (k) => { k.sonido.tono(15, "evento", { dur: 0.25, timbre: "sine", vol: 0.05 }); k.sonido.despues(110, () => k.sonido.tono(17, "evento", { dur: 0.25, timbre: "sine", vol: 0.045 })); } });
    // El latido del silencio.
    for (let j = 0; ci.tSil0 + 0.5 + j * 0.75 < ci.tCrac0; j++) guion.push({ t: ci.tSil0 + 0.5 + j * 0.75, hacer: (k) => k.sonido.tono(3, "fondo", { dur: 0.1, timbre: "sine", vol: 0.03 }) });
    if (ci.destacado && (ci.victimas.length === 0 || ci.destacado.t < (ci.tCae[0] as number) - 0.4)) {
      const q = ci.destacado.quien;
      guion.push({
        t: ci.destacado.t,
        // Quien aguanta no se nombra nunca (los nombres están en las etiquetas): el rótulo pasa a quien mira la mirada, y si nombrara
        // a la ganadora, o nunca la nombrara, el último nombrado que sigue de pie la delataría (o delataría a las demás): lo mide `audit-delatores`.
        texto: ci.ultimo ? ctx.txt("alguien") : ctx.txt(ctx.azar(`frase:${ci.c}`) < 0.5 ? "enUnPie" : "aguanta", nom(q)),
        calor: cal + 0.15,
        prioridad: PRIORIDAD.importante,
        hecho: { tipo: "casi", quien: q },
        hacer: (k) => k.sonido.tono(13, "evento", { dur: 0.12, timbre: "square", vol: 0.05 }),
      });
    }
    // A alguien se le apaga la vela: el primero lleva su nombre, y con muchos se cuenta de una vez.
    ci.victimas.forEach((i, j) => {
      const tc = ci.tCae[j] as number;
      if (j === 0) {
        const textos = ci.ultimo && !juntos && ctx.ganadores.length > 1 && !esResultadoDeTurnos() ? ctx.txt("conPremio") : ci.victimas.length > 3 ? ctx.txt("varios") : ctx.txt("duerme", nom(i));
        guion.push({
          t: tc, texto: textos, calor: cal + 0.3, prioridad: PRIORIDAD.importante, hecho: { tipo: "salio", quien: i },
          hacer: (k) => { soplo(k, 0.05); k.sonido.salida(); },
        });
      } else if (j < 4 || j % 3 === 0) {
        guion.push({ t: tc, hacer: (k) => soplo(k, 0.036, j % 3) });
      }
    });
  }
  // El amanecer: el ave alza vuelo.
  guion.push({ t: tAmanecer0 + 0.1, texto: ctx.txt("amanece"), calor: 0.9, prioridad: PRIORIDAD.importante, hacer: (k) => k.sonido.escalera([5, 7, 9, 12, 14], 180) });
  // Con varios premios, cada pluma que llega suena, y cada una más arriba que la anterior: la que falta es la del golpe.
  const plumas = enVela.map((_, j) => plumaDe({ enVela, tAmanecer0, n }, j)).filter((q): q is number => q !== null), horas = [...new Set(plumas)].sort((a, b) => a - b);
  horas.forEach((tp, j) => guion.push({ t: tp, hacer: (k) => k.sonido.tono(12 + Math.max(0, 4 - (horas.length - 1 - j)), "evento", { dur: 0.3, timbre: "sine", vol: 0.05 }) }));
  for (let j = 0; tAmanecer0 + 0.6 + j * 0.6 < duracion - 0.2; j++) guion.push({ t: tAmanecer0 + 0.6 + j * 0.6, hacer: (k) => k.sonido.tic(j) });
  const ultimoCiclo = ciclos[ciclos.length - 1] as Ciclo;

  /* -------------------------------------------------------- el marcador y las respuestas */
  const marcador = (tt: number): number => (tt >= duracion ? 1 : quedanEn(datos, tt));
  const respuestas = (tt: number): Respuestas => {
    const ult = [...eventos].filter((e) => e.desde <= tt).at(-1) ?? (eventos[0] as Evento);
    const vivos = tt >= duracion ? [...enVela] : enPieEn(datos, tt);
    // Dónde están los que siguen: su medio en la pantalla de siempre.
    const g = geoDe({ w: 1280, h: 720, k: 1, top: 82, bottom: 614 });
    let sx = 0, sy = 0;
    for (const i of vivos) {
      const q = proyectar(g, xDe(datos, i, tt), zDe(datos, i, tt));
      sx += q.x;
      sy += q.y;
    }
    const lugar: Lugar = lugarDe(sx / Math.max(1, vivos.length), sy / Math.max(1, vivos.length), 1280, 720);
    const vieja = tt - ult.desde > 3 && ult.tipo !== "empezo" && ult.tipo !== "gano";
    return {
      adelante: { quienes: vivos, lugar },
      hacia: "arriba",
      progreso: acotar(tt / duracion, 0, 1),
      paso: { tipo: vieja ? "nada" : ult.tipo, quien: vieja ? undefined : ult.quien, desde: ult.desde },
    };
  };

  /* --------------------------------------------------------------- la cámara */
  const geo = (k: Kit): Geo => geoDe(k.pantalla());
  const elPalo = (k: Kit): Caja => cajaDelPalo(geo(k));
  const enLaCancha = (k: Kit, tt: number): Caja[] => {
    const g = geo(k);
    const vivos = enPieEn(datos, tt);
    const cajas = vivos.length ? vivos.map((i) => cajaDeCuerpo(g, xDe(datos, i, tt), zDe(datos, i, tt))) : [cajaDeCuerpo(g, 0, Z_META)];
    return cajas;
  };
  const mundo = (k: Kit): Caja => {
    const p = k.pantalla();
    return { x: 0, y: p.top, w: p.w, h: p.bottom - p.top };
  };
  // Los planos intermedios: detrás del grupo mientras camina, y a los ojos del palo cuando calla.
  const tomas: { desde: number; toma: ReturnType<typeof planoSobre> }[] = [];
  for (const ci of ciclos) {
    if (ci.ultimo) continue;
    tomas.push({ desde: ci.t0, toma: planoSobre((k, tt) => [...enLaCancha(k, tt), elPalo(k)], { margen: 18, zoomMax: 1.2, ritmo: 2 }) });
    tomas.push({ desde: ci.tSil0 + 0.2, toma: planoSobre((k, tt) => [...enLaCancha(k, tt), elPalo(k)], { margen: 6, zoomMax: 1.4, ritmo: 2.5 }) });
  }
  const momentos: Momentos = {
    presentacion: { hasta: tLista1, toma: planoEntero(mundo) },
    tomas,
    // La tensión mira a todos los que quedan y al palo, no a quien gana solo: es lo que se decide.
    tension: {
      // Un rato después de que cae el último de los otros, para que ese crac no quede fuera de cuadro.
      desde: ultimoCiclo.t0 + 0.6,
      toma: planoSobre(
        (k, tt) => {
          const g = geo(k);
          const q = (i: number): Caja => cajaDeCuerpo(g, xDe(datos, i, tt), zDe(datos, i, tt));
          // Hasta que cae la rival, todos; después, quienes siguen en vela, con el palo.
          return [...(tt < ultimoCiclo.tCrac0 + 0.3 ? finalistas : enVela).map(q), elPalo(k)];
        },
        { margen: 10, zoomMax: 1.6, ritmo: 2.5 },
      ),
    },
    // El palo está en todo cuadro: ahí se mira y ahí llega quien gana.
    meta: (k) => elPalo(k),
    // Dónde queda quien gana en la pantalla cuando amanece.
    foco: (k) => {
      // Con el 3D, donde lo dibujó su cámara.
      const en3D = (k.escena as { focoEn3D?: () => { x: number; y: number; r: number } | null } | undefined)?.focoEn3D?.();
      if (en3D) return en3D;
      const p = k.pantalla();
      const g = geoDe(p);
      const q = proyectar(g, xDe(datos, ganador, duracion), zDe(datos, ganador, duracion));
      const s = k.cam.toScreen(q.x, q.y - g.cuerpo * q.s * 0.55, p.w, p.h);
      const z = Math.max(0.3, k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x);
      return { x: s.x, y: s.y, r: Math.max(36 * p.k, g.cuerpo * q.s * 0.9) * z };
    },
  };

  return {
    duracion,
    decisivo: decisivoDelGuajojo(datos, ctx.ganadores),
    // La salida que deja de pie solo a quienes ganan. En un orden de turnos ganan todos: la última, que deja solo al primero.
    seVe: Math.min(quedanSoloPremiados(datos, ctx.ganadores, seSabe), seSabe(ciclos.at(-1) as Ciclo)),
    video: finalDelGuajojo(datos, ctx.ganadores),
    arco,
    sentido: "arriba",
    marcador,
    // El contador no adelanta el final: se apaga cuando calla el ave por última vez, con dos de pie, y ya no vuelve:
    // si no, el crac de la rival lo pasaba a 1 tres segundos antes del cartel y el cartel solo confirmaba.
    marcadorApagado: ultimoCiclo.tSil0,
    filaDeMarcas,
    // La coronación de la carrera: el cartel dice quién gana y entra con el golpe, y el relator no repite el nombre encima.
    // Sin latidos en el medio segundo previo para que destaque el golpe del cartel.
    // Sin penumbra, rayos ni papel picado: el sol que sale, el ave y la pluma ya dicen dónde mirar.
    alCoronar: { sinAnuncio: true, sinLatidos: true, cartelConGolpe: true, sinPenumbra: true, sinPapelitos: true, destello: 0.2, ...(juntos ? { renglonesJuntos: true } : {}) },
    respuestas,
    momentos,
    guion,
    quedanAlFinal: enVela.length,
    // Lo que promete «Normal» no depende del arco: sale de la cantidad de gente (`guajojo-duracion.ts`), y el estiramiento absorbe el duelo.
    normal: n >= 2 ? normalGuajojo(n) : Math.min(TOPE_NORMAL, Math.round(duracion + FIJOS + TARJETA)),
    marcas: { guajojo: `${n}/${NC}` },
    datos,
  };
}
