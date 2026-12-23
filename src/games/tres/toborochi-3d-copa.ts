import { puntoDe, ramitaDe, type Geo } from "../pixi/toborochi-arbol";
import { hash } from "./ids";
import { distanciaDe, profMax } from "./toborochi-3d-mapa";

/**
 * La copa del Toborochi en 3D, la cuenta pura: los racimos rosados, las flores chicas de adorno que los cubren y a qué
 * profundidad va la flor de cada persona. Sin three.js ni DOM: se prueba en Node.
 *
 * El árbol se ve igual de lleno con 2 personas que con 200, porque la copa no sale de la gente: sale solo del tamaño del árbol.
 * Las flores de la gente van siempre adelante, más grandes, con su contorno y su nombre. Nada de acá sabe quién es quién.
 *
 * Las medidas van en píxeles del dibujo, con el mundo de `toborochi-3d-mapa.ts`: `x` a lo ancho, `y` la altura sobre el piso y
 * `z` hacia quien mira. El plano de las flores de la gente está cerca de `z = 0`.
 */

/** Un racimo: una bola de flores un poco aplastada. */
export interface Racimo {
  x: number;
  y: number;
  z: number;
  /** El radio a lo ancho y a lo hondo. A lo alto mide `r * APLASTE`. */
  r: number;
  /** De 0 (abajo, en sombra) a 1 (arriba, al sol). */
  luz: number;
}

/** Una flor chica de adorno: dónde está, hacia dónde mira, cuánto mide y su giro. */
export interface Adorno {
  x: number;
  y: number;
  z: number;
  r: number;
  nx: number;
  ny: number;
  nz: number;
  giro: number;
  /** De 0 a 1: su tono entre los rosados de la copa. */
  tono: number;
}

export interface Copa {
  racimos: Racimo[];
  /** En un orden repartido: con menos calidad se dibujan las primeras, y la copa sigue pareja. */
  adornos: Adorno[];
  /** Hasta dónde llega la copa hacia quien mira: todo lo de la gente va adelante de esto. */
  frente: number;
}

export const APLASTE = 0.84;
/** Cuántos racimos tiene la copa y cuántas flores de adorno se prueban en cada uno. Con mucha gente son más chicas, y van más. */
/** Los del borde, en ronda, y los de adentro. */
const EN_RONDA = 17;
const RACIMOS = EN_RONDA + 13;
const POR_RACIMO = 37;
/** Lo que mide una flor de adorno contra la de una persona, como mucho. */
export const ADORNO_MAX = 0.7;
const AUREO = 2.399963229728653;

/** El ancho de la panza del tronco: la mitad de lo que se ve de alto, o menos. */
export const panzaDe = (g: Geo): number => g.troncoAncho;

/** Dónde se planta el tronco: atrás, para que ninguna flor que cae girando lo toque. */
export const fondoDelTronco = (g: Geo): number => -(panzaDe(g) * 0.62 + g.r * 0.85);

/** Hasta dónde llega la copa hacia adelante: detrás de la flor más honda de la gente, aunque tiemble con el viento. */
export const frenteDeLaCopa = (g: Geo): number => -(profMax(g.h) * 0.78 + g.r * 0.62);

/** Dónde va cada racimo en el óvalo de la copa (de -1 a 1): una ronda a la misma distancia entre vecinos, y los de adentro repartidos. */
function lugaresDeRacimos(rx: number, ry: number): { u: number; v: number }[] {
  const PASOS = 360, largo: number[] = [0];
  const punto = (i: number): [number, number] => [rx * Math.cos((i / PASOS) * 2 * Math.PI), ry * Math.sin((i / PASOS) * 2 * Math.PI)];
  for (let i = 1; i <= PASOS; i++) {
    const [x0, y0] = punto(i - 1), [x1, y1] = punto(i);
    largo.push((largo[i - 1] as number) + Math.hypot(x1 - x0, y1 - y0));
  }
  const total = largo[PASOS] as number;
  const ronda = Array.from({ length: EN_RONDA }, (_, k) => {
    const i = largo.findIndex((l) => l >= ((k + 0.5) / EN_RONDA) * total), [x, y] = punto(i);
    return { u: x / rx, v: y / ry };
  });
  const adentro = Array.from({ length: RACIMOS - EN_RONDA }, (_, k) => {
    const q = 0.72 * Math.sqrt((k + 0.5) / (RACIMOS - EN_RONDA)), a = k * AUREO + 0.6;
    return { u: q * Math.cos(a), v: q * Math.sin(a) };
  });
  return [...ronda, ...adentro];
}

export function copaDe(g: Geo): Copa {
  const rx = 0.95 * (g.copa.ancho / 2), ry = 0.45 * g.copa.alto;
  const medida = Math.sqrt(rx * ry);
  const frente = frenteDeLaCopa(g);
  const entera = medida * 0.086;
  const rAdorno = Math.min(entera, (g.r * ADORNO_MAX) / 1.22);
  const porRacimo = Math.round(POR_RACIMO * Math.min(3, Math.pow(entera / rAdorno, 1.5)));
  const base = g.suelo - g.copa.base, techo = g.suelo - g.top;
  // La copa va atrás del plano de las flores de la gente y desde la cámara se ve más chica: se agranda lo mismo.
  const D = distanciaDe(g.h), ojo = g.suelo - (g.top + g.bottom) / 2;
  const racimos: Racimo[] = [];
  const donde = lugaresDeRacimos(rx, ry);
  for (let k = 0; k < RACIMOS; k++) {
    // Uno grande y uno más chico, salteados: el borde de la copa sube y baja, como en el árbol.
    const r = medida * ((k < EN_RONDA ? (k % 2 ? 0.27 : 0.36) : 0.33) + 0.04 * hash(k, 21));
    const { u, v } = donde[k] as { u: number; v: number };
    const q = Math.hypot(u, v);
    const z = frente - rAdorno * 0.5 - r * (1 + 0.55 * q * q + 0.25 * hash(k, 22));
    const lejos = (D - z) / D;
    // Llega un poco más allá de la última flor. Los del borde bajan y los del medio suben: la copa es una sombrilla.
    const rxC = Math.max(rx * 0.5, rx + g.r * 0.3 - r * 0.5), ryC = Math.max(ry * 0.5, ry + g.r * 0.25 - r * APLASTE * 0.5);
    const y = base + g.copa.alto * 0.53 + ryC * v + ry * (0.05 - 0.1 * u * u);
    const x = rxC * u;
    racimos.push({
      x: g.cx + Math.sign(x) * Math.min(Math.abs(x), Math.max(0, g.w / 2 - r - rAdorno * 1.3 - 3)) * lejos,
      y: ojo + (Math.min(y, techo - r * APLASTE - 2) - ojo) * lejos,
      z,
      r: r * lejos,
      luz: Math.max(0, Math.min(1, 0.5 + 0.55 * v + 0.2 * (hash(k, 23) - 0.5))),
    });
  }
  const adornos: Adorno[] = [];
  for (let j = 0; j < porRacimo; j++) {
    // Los lugares de cada racimo, salteados: el primer puñado ya cubre todos los lados.
    const paso = Math.floor((((j + 1) * 0.6180339887498949) % 1) * porRacimo);
    for (let k = 0; k < RACIMOS; k++) {
      const c = racimos[k] as Racimo;
      const i = j * RACIMOS + k;
      const nz = 1 - ((paso + 0.5) / porRacimo) * 1.02, rr = Math.sqrt(Math.max(0, 1 - nz * nz));
      const a = paso * AUREO + 6.28 * hash(k, 24) + (hash(i, 25) - 0.5) * 0.5;
      const nx = rr * Math.cos(a), ny = rr * Math.sin(a);
      const x = c.x + nx * c.r, y = c.y + ny * c.r * APLASTE, z = c.z + nz * c.r;
      // La que quedaría adentro de otro racimo no se ve: no se dibuja.
      if (racimos.some((o, m) => m !== k && Math.hypot((x - o.x) / o.r, (y - o.y) / (o.r * APLASTE), (z - o.z) / o.r) < 0.96)) continue;
      const mx = nx * 0.75, my = ny * 0.75 + 0.12, mz = nz * 0.7 + 0.62, l = Math.hypot(mx, my, mz);
      adornos.push({ x, y, z, r: rAdorno * (0.78 + 0.44 * hash(i, 26)), nx: mx / l, ny: my / l, nz: mz / l, giro: 6.28 * hash(i, 27), tono: hash(i, 28) });
    }
  }
  return { racimos, adornos, frente };
}

/** Un fruto que cuelga de la copa: de dónde cuelga y su medio alto. */
export interface Fruto {
  x: number;
  y: number;
  z: number;
  r: number;
}
const FRUTOS = 9;

/**
 * Los frutos del toborochi, cerrados: cuelgan de los racimos de abajo, repartidos de punta a punta, sin tapar el tronco ni la rama
 * del colibrí. `x` se cuenta desde el medio del árbol.
 */
export function frutosDe(g: Geo): Fruto[] {
  const ramita = ramitaDe(g), libre = (x: number): boolean => Math.abs(x) > g.troncoAncho * 0.75 && Math.abs(x - (ramita.x - g.cx)) > 3.4 * ramita.s;
  const r = Math.min(g.copa.alto * 0.075, g.w * 0.028), salida: Fruto[] = [];
  const bajos = copaDe(g).racimos.slice(0, EN_RONDA).filter((c) => c.y < g.suelo - g.copa.base + g.copa.alto * 0.52).sort((a, b) => a.x - b.x);
  for (let k = 0; salida.length < FRUTOS && k < FRUTOS * 4; k++) {
    const c = bajos[k % bajos.length] as Racimo, vuelta = Math.floor(k / bajos.length), lado = vuelta % 2 ? 1 : -1;
    const dx = (vuelta ? lado * 0.52 : 0.1 * (hash(k, 71) - 0.5)) * c.r, x = c.x - g.cx + dx;
    if (!libre(x) || salida.some((o) => Math.abs(o.x - x) < 1.7 * r)) continue;
    // Donde termina el racimo en ese costado, un poco metido.
    salida.push({ x, y: c.y - c.r * APLASTE * Math.sqrt(Math.max(0, 1 - (dx / c.r) ** 2)) * 0.94, z: c.z + c.r * 0.16, r: r * (0.86 + 0.28 * hash(k, 72)) });
  }
  return salida;
}

/** Dos flores más cerca que esto, en radios, se pisan en la pantalla: tienen que ir a distinta profundidad. */
const SE_PISAN = 2.3;
const distancia = (a?: { x: number; y: number }, b?: { x: number; y: number }): number => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
const CAPAS = [-0.76, -0.38, 0, 0.38, 0.76];

/**
 * A qué profundidad va la flor de cada lugar de la copa. Dos flores que se pisan en la pantalla van en capas distintas, y así
 * una queda delante de la otra sin atravesarla. Sale solo de los lugares, nunca de quién es ni de quién gana, y no pasa de
 * `profMax`, para que ninguna se vea más grande que otra.
 */
export function capasDeFlores(lugares: readonly { u: number; v: number; i?: number }[], g: Geo): number[] {
  const max = profMax(g.h);
  const ps = lugares.map((l) => puntoDe(g, l));
  const z = new Array<number>(lugares.length).fill(Number.NaN);
  const cerca = lugares.map((_, i) => lugares.map((__, j) => j).filter((j) => j !== i && distancia(ps[i], ps[j]) < SE_PISAN * g.r));
  const llave = lugares.map((l) => hash(Math.round((l.u + 1) * 5000), Math.round(l.v * 5000)));
  // Primero la que tiene más vecinas: es la que menos puede elegir.
  const orden = lugares.map((_, i) => i).sort((a, b) => (cerca[b] as number[]).length - (cerca[a] as number[]).length || (llave[a] as number) - (llave[b] as number));
  for (const i of orden) {
    let mejor = 0, puntos = -1;
    const desde = Math.floor((llave[i] as number) * CAPAS.length);
    for (let c = 0; c < CAPAS.length; c++) {
      const capa = (CAPAS[(desde + c) % CAPAS.length] as number) * max;
      let hueco = 2 * max;
      for (const j of cerca[i] as number[]) if (!Number.isNaN(z[j] as number)) hueco = Math.min(hueco, Math.abs(capa - (z[j] as number)));
      if (hueco > puntos + 1e-9) {
        puntos = hueco;
        mejor = capa;
      }
    }
    z[i] = mejor;
  }
  return z;
}
