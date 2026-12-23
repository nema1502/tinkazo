/**
 * ¿Quién gana es una sorpresa? Lo que usa `scripts/medir-sorpresa.mjs`, puro y sin navegador.
 *
 * A tantos segundos del golpe se le pregunta a alguien de la sala por quién apostaría, si apostara por quien parece ir ganando. Cada **regla** es una
 * manera de mirar: la que va primera, la del nombre más grande, la que la cámara tiene en el medio, la que apunta la flecha, la última que nombró el
 * relator. Cuántas veces acierta se compara con el azar entre quienes todavía pueden ganar (uno sobre cuántas son). Cuando queda una sola, la
 * sorpresa ya terminó: eso se cuenta aparte (`sabido`), en segundos antes del golpe.
 */

/** A cuántos segundos reales del golpe se mira. */
export const ANTES = [5, 4, 3, 2.5, 2, 1.5, 1, 0.5];
/** La meta: a esta hora, ninguna regla acierta más que el azar y este margen. */
export const META_ANTES = 1;
export const META_MARGEN = 0.1;
/** Dos nombres que se diferencian en menos que esto miden lo mismo para quien mira. */
export const IGUAL_DE_GRANDE = 0.04;

/**
 * Una apuesta: `elige` son quienes señala la regla (una, varias si empatan, ninguna si no dice nada), `siguen` quienes todavía pueden ganar.
 * Vale 1 si acierta, y si duda entre varias, uno sobre cuántas. Sin nada que mirar se apuesta a cualquiera.
 */
export function acierto(elige, siguen, gana) {
  if (siguen.length === 1) return siguen[0] === gana ? 1 : 0;
  const g = [...new Set(elige)].filter((i) => siguen.includes(i));
  if (!g.length) return 1 / Math.max(1, siguen.length);
  return g.includes(gana) ? 1 / g.length : 0;
}

/** Las del nombre más grande entre las que siguen. `nombres` es `Map(persona → { x, y, h })`. */
export function losMasGrandes(nombres, siguen) {
  const xs = siguen.filter((i) => nombres.has(i));
  const mayor = Math.max(0, ...xs.map((i) => nombres.get(i).h));
  return xs.length > 1 ? xs.filter((i) => nombres.get(i).h >= mayor * (1 - IGUAL_DE_GRANDE)) : [];
}

/** La que la cámara tiene más cerca del medio de la pantalla, si hay más de una a la vista. */
export function laDelMedio(nombres, siguen, W, H) {
  const xs = siguen.filter((i) => nombres.has(i)).map((i) => ({ i, d: Math.hypot(nombres.get(i).x - W / 2, nombres.get(i).y - H / 2) })).sort((a, b) => a.d - b.d);
  return xs.length > 1 ? [xs[0].i] : [];
}

/**
 * Junta las rondas de un juego. Cada ronda trae `miradas`: por cada hora de `ANTES`, `{ siguen, reglas: { regla: [personas] } }`, quién `gana` y
 * `sabido`, cuántos segundos antes del golpe quedó una sola. `metaAntes` es la hora en que se le pide la meta: la de todos, salvo que a esa hora no
 * haya nada que mirar (en la carrera, la foto a oscuras). Ahí se la pide en la última hora en que sí.
 */
export function juntar(rondas, metaAntes = META_ANTES) {
  const filas = ANTES.map((antes, k) => {
    const con = rondas.filter((r) => r.miradas[k]);
    const reglas = {};
    for (const r of con) for (const [regla, elige] of Object.entries(r.miradas[k].reglas)) (reglas[regla] ??= []).push(acierto(elige, r.miradas[k].siguen, r.gana));
    const media = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const tasas = Object.fromEntries(Object.entries(reglas).map(([k2, xs]) => [k2, media(xs)]));
    const mejor = Object.entries(tasas).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    return { antes, rondas: con.length, dijo: con.filter((r) => Object.values(r.miradas[k].reglas).some((q) => q.length > 0)).length, azar: media(con.map((r) => 1 / r.miradas[k].siguen.length)), solas: media(con.map((r) => (r.miradas[k].siguen.length === 1 ? 1 : 0))), tasas, mejor: { regla: mejor[0], tasa: mejor[1] } };
  });
  const sabidos = rondas.map((r) => r.sabido).sort((a, b) => a - b);
  return { rondas: rondas.length, metaAntes, filas, sabido: sabidos[Math.floor(sabidos.length / 2)] ?? 0 };
}

/** La última hora de `ANTES` en que todavía se ve correr, si el golpe cae `golpe` segundos después del cruce. */
export const ultimaHoraCorriendo = (golpe) => Math.min(...ANTES.filter((a) => a > golpe));

/** ¿Cumple la meta? A su hora, la mejor regla acierta como mucho lo del azar y diez puntos. Si a esa hora ninguna regla dijo nada, no se midió: no cumple. */
export function cumple(j) {
  const f = j.filas.find((x) => x.antes === (j.metaAntes ?? META_ANTES));
  return !!f && f.rondas > 0 && f.dijo > 0 && f.mejor.tasa <= f.azar + META_MARGEN + 1e-9;
}

const pc = (v) => `${Math.round(v * 100)} %`;

/** La tabla, un renglón por juego: a cada hora, lo que acierta la mejor regla y, entre paréntesis, el azar. */
export function tabla(juegos) {
  const cols = ["juego", ...ANTES.map((a) => `${String(a).replace(".", ",")} s`), "queda una sola", "meta"];
  const filas = Object.entries(juegos).map(([nombre, j]) => [nombre, ...j.filas.map((f) => (f.rondas ? `${pc(f.mejor.tasa)} (${pc(f.azar)})` : "sin dato")), `${j.sabido.toFixed(1).replace(".", ",")} s antes`, cumple(j) ? "cumple" : "NO"]);
  const ancho = cols.map((c, i) => Math.max(c.length, ...filas.map((f) => f[i].length)));
  return [cols, ...filas].map((f) => `  ${f.map((c, i) => c.padEnd(ancho[i])).join("  ")}`).join("\n");
}
