import type { Graphics } from "pixi.js";
import { hash } from "../tres/ids";
import type { CoroSapo } from "../tres/sapo-3d";
import { SALTO_A_LA_FUENTE, alturaDeCabeza, lugarEnLaFuente, tamDeLaFuente, tamDeRanita } from "./sapo-coro";
import type { Layout, Point } from "./sapo-plan";

/**
 * El coro de la lluvia en el sapo de dos dimensiones, para el equipo que no puede con el 3D: las ranitas en sus agujeros, la fuente con las
 * que ya saltaron y la lluvia. Es la misma historia y sale de los mismos datos (`CoroSapo`), dibujada con lo mínimo: así lo que dice el
 * relator es lo que se ve.
 *
 * No decide ni recuerda nada: cada cuadro se dibuja entero con lo que le llega.
 */

const TINTA = 0x221a33, OJO = 0xfff6d8, PANZA = 0xfff1cf, LUZ = 0xffd75e, PIEDRA = 0xc9b3a4, PIEDRA_OSC = 0x8f7a74, AGUA = 0x4f8fd6, AGUA_CLARA = 0x9fd0f5;

/** Dónde está cada cosa este cuadro, en puntos de la escena. */
export interface EscenaDelCoro {
  /** De la mesa a la escena. */
  P(p: Point): Point;
  /** Los puntos por unidad de la mesa, y cuánto se aplasta a lo alto. */
  sc: number;
  tilt: number;
  /** Lo que mide un punto del diseño. */
  k: number;
  trazo: Pick<Layout, "holes" | "holeR">;
  parado: boolean;
  /** El centro de la fuente y su radio, y lo que se ve de la escena, para la lluvia. */
  fuente: { x: number; y: number; r: number };
  ancho: number;
  alto: number;
  noche: boolean;
  /** De un punto de la pantalla (donde estaba un nombre) a la escena. */
  aEscena(p: Point): Point;
  t: number;
}

/** La fuente: a la izquierda de la mesa y adelante o, en un celular parado, debajo de ella. `mesa` es el cajón entero en la escena. */
export function lugarDeLaFuente(mesa: { x: number; y: number; w: number; h: number }, ancho: number, bajo: number, parado: boolean): { x: number; y: number; r: number } {
  if (parado) {
    const r = Math.max(16, Math.min(ancho * 0.17, (bajo - mesa.y - mesa.h) * 0.42));
    return { x: ancho * 0.27, y: Math.min(bajo - r * 0.8, mesa.y + mesa.h + r * 1.05), r };
  }
  const r = Math.max(16, Math.min(mesa.x * 0.4, mesa.h * 0.2));
  return { x: Math.max(r * 1.15, mesa.x * 0.46), y: Math.min(bajo - r * 0.8, mesa.y + mesa.h - r * 0.7), r };
}

/** El tamaño de cada ranita de la fuente, y dónde se sienta. */
const enLaFuente = (f: { x: number; y: number; r: number }, i: number, total: number): Point => {
  const l = lugarEnLaFuente(i, total);
  return { x: f.x + l.x * f.r * 0.92, y: f.y + l.z * f.r * 0.56 };
};
const tamDeUna = (f: { r: number }, total: number): number => tamDeLaFuente(total) * f.r * 1.25;

/** Lo que ocupa la fuente con las `total` que van a cantar ahí, cada una con su salto más alto: lo que la cámara del final no corta. */
export function cajaDeLaFuente(f: { x: number; y: number; r: number }, total: number): { x: number; y: number; w: number; h: number } {
  const tam = tamDeUna(f, total);
  let x0 = f.x - f.r * 1.14, x1 = f.x + f.r * 1.14, y0 = f.y - f.r * 0.92, y1 = f.y + f.r * 0.9;
  for (let i = 0; i < total; i++) {
    const p = enLaFuente(f, i, total);
    x0 = Math.min(x0, p.x - tam);
    x1 = Math.max(x1, p.x + tam);
    y0 = Math.min(y0, p.y - tam * 2.75);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Una ranita de `r` de medio ancho, con la cabeza `alta` puntos arriba de donde está sentada. */
function ranita(g: Graphics, x: number, y: number, r: number, alta: number, color: number, k: number, o: { garganta: number; ojos: number; boca: number; mira: number; luz: number }): void {
  const medio = Math.max(r * 0.42, alta * 0.5), cy = y - alta + medio, raya = Math.max(1, 1.6 * k);
  g.ellipse(x, cy, r * 0.86, medio).fill(color).stroke({ width: raya, color: TINTA });
  // La garganta: canta cuando se infla, y con la corona se llena de luz.
  const inf = 0.34 + 0.42 * o.garganta;
  g.ellipse(x, cy + medio * 0.34, r * inf * 1.25, Math.min(medio, r * inf)).fill(o.luz > 0.3 ? LUZ : PANZA);
  if (o.garganta > 0.35) g.ellipse(x, cy - medio * 0.12, r * 0.2, r * (0.05 + 0.13 * o.boca)).fill(TINTA);
  for (const lado of [-1, 1]) {
    const ox = x + lado * r * 0.46, oy = cy - medio * 0.82, e = r * 0.34 * Math.min(1.5, o.ojos);
    g.circle(ox, oy, e).fill(OJO).stroke({ width: raya, color: TINTA });
    g.circle(ox + o.mira * e * 0.35, oy, e * 0.5).fill(TINTA);
  }
}

/** El lado hacia el que mira, de -1 a 1. */
const lado = (desde: Point, mira: Point | null): number => (mira ? Math.max(-1, Math.min(1, (mira.x - desde.x) * 1.6)) : 0);

export function pintarCoro(g: Graphics, c: CoroSapo, e: EscenaDelCoro): void {
  const { sc, k, t } = e, f = e.fuente, tam = tamDeRanita(e.parado), R0 = e.trazo.holeR * tam * sc;
  // El piso mojado, y la fuente con su chorro.
  if (c.cielo.mojado > 0.01) g.rect(-e.ancho, -e.alto, 3 * e.ancho, 3 * e.alto).fill({ color: AGUA, alpha: 0.12 * c.cielo.mojado });
  g.ellipse(f.x, f.y + f.r * 0.16, f.r * 1.12, f.r * 0.72).fill(PIEDRA_OSC).stroke({ width: 2 * k, color: TINTA });
  g.ellipse(f.x, f.y, f.r * 1.08, f.r * 0.66).fill(PIEDRA).stroke({ width: 2 * k, color: TINTA });
  g.ellipse(f.x, f.y, f.r * 0.9, f.r * 0.52).fill(AGUA);
  const columna = (): void => {
    g.rect(f.x - f.r * 0.09, f.y - f.r * 0.72, f.r * 0.18, f.r * 0.74).fill(PIEDRA).stroke({ width: 1.5 * k, color: TINTA });
    g.ellipse(f.x, f.y - f.r * 0.74, f.r * 0.36, f.r * 0.16).fill(AGUA_CLARA).stroke({ width: 2 * k, color: TINTA });
    for (const l of [-1, 1]) g.moveTo(f.x + l * f.r * 0.34, f.y - f.r * 0.72).quadraticCurveTo(f.x + l * f.r * 0.56, f.y - f.r * 0.6, f.x + l * f.r * 0.56, f.y).stroke({ width: 3 * k, color: AGUA_CLARA, alpha: 0.75 + 0.2 * Math.sin(t * 9 + l) });
  };
  // Las de la fuente, de atrás hacia adelante, con la columna en el medio. La que recién sale salta desde su nombre o desde su agujero.
  const suTam = tamDeUna(f, c.total);
  const lugares = c.fuente.map((q, i) => {
    const a = enLaFuente(f, i, c.total), u = Math.min(1, Math.max(0, (t - q.sale) / SALTO_A_LA_FUENTE));
    let p = a;
    if (u < 1) {
      const de = "agujero" in q.desde ? e.P(e.trazo.holes[q.desde.agujero] as Point) : e.aEscena(q.desde.pantalla);
      p = { x: de.x + (a.x - de.x) * u, y: de.y + (a.y - de.y) * u - sc * 1.1 * 4 * u * (1 - u) };
    }
    return { q, p, u, orden: u < 1 ? Infinity : a.y };
  }).sort((a, b) => a.orden - b.orden);
  let falta = true;
  for (const { q, p, u, orden } of lugares) {
    if (falta && orden > f.y) {
      columna();
      falta = false;
    }
    ranita(g, p.x, p.y - q.salta * suTam * 1.1, suTam, suTam * (1.5 + 0.12 * q.canta), q.color, k * 0.7, { garganta: u < 1 ? 0 : q.canta, ojos: 1, boca: q.canta, mira: 0, luz: 0 });
  }
  if (falta) columna();
  // Las de la mesa. Agachada es solo un par de ojos en lo oscuro de su agujero.
  c.mesa.forEach((r, s) => {
    if (!r.esta) return;
    const crece = r.crece ?? 1, R = R0 * crece;
    const h = e.trazo.holes[s] as Point, q = e.P(h), sube = r.sube * (1 - r.baja), alta = Math.max(0, alturaDeCabeza(e.trazo.holeR, e.parado, sube)) * sc * crece;
    if (sube < 0.35) {
      for (const l of [-1, 1]) {
        const ox = q.x + l * R * 0.4, ojo = R * 0.24 * Math.min(1.6, r.ojos);
        g.circle(ox, q.y, ojo).fill(OJO);
        g.circle(ox + lado(h, r.mira) * ojo * 0.35, q.y, ojo * 0.5).fill(TINTA);
      }
      return;
    }
    ranita(g, q.x + Math.sin(r.menea) * alta * 0.5, q.y + R * e.tilt * 0.55, R, alta + R * e.tilt * 0.55, r.color, k, { garganta: r.garganta, ojos: r.ojos, boca: r.boca, mira: lado(h, r.mira), luz: r.luz });
  });
}

/** Cuántas gotas caen a la vez cuando llueve del todo. */
export const GOTAS_2D = 90;
/** La lluvia, por delante de todo menos de los nombres. */
export function pintarLluvia(g: Graphics, llueve: number, e: Pick<EscenaDelCoro, "ancho" | "alto" | "noche" | "k" | "t">): void {
  // Más ancha y más alta que la pantalla: con la cámara lejos no se le ve el borde.
  const hay = Math.round(GOTAS_2D * Math.min(1, Math.max(0, llueve)));
  for (let i = 0; i < hay; i++) {
    const x = (hash(i, 701) * 1.5 - 0.25) * e.ancho, u = (e.t * (1.1 + 0.5 * hash(i, 702)) + hash(i, 703)) % 1, y = (u * 1.5 - 0.3) * e.alto, largo = (16 + 14 * hash(i, 704)) * e.k;
    g.moveTo(x - u * 12 * e.k, y).lineTo(x - u * 12 * e.k - largo * 0.18, y + largo);
  }
  if (hay) g.stroke({ width: 2 * e.k, color: e.noche ? 0xbfd6ff : 0x5f95cf, alpha: 0.6, cap: "round" });
}
