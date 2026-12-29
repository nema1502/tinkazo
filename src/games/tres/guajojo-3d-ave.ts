import { type BufferGeometry, Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { hash } from "./ids";
import type { Basura } from "./motor";
import { ALTO_AVE, CORONA_AVE, MEDIO_AVE, type Vuelo } from "./guajojo-3d-mapa";
import { AL_FINAL, COMUNES, Pieza, entreColores, materialDelMonte, type Luces } from "./guajojo-3d-luz";

/**
 * El guajojó (Nyctibius griseus), posado en la punta de un tronco seco, como se lo encuentra en el monte: parado bien derecho,
 * con el plumaje del color de la corteza, así que quieto y con los ojos cerrados es la punta del palo. De noche abre dos ojos
 * amarillos enormes. Canta con el pico para arriba y la boca abierta, y cuando calla baja la cabeza y mira.
 *
 * Toda la noche parece una rama. Cuando amanece abre las alas, que miden más del doble que su cuerpo, y vuela.
 *
 * Todo mide en palos: 1 es el alto del palo entero, con el ave (`ALTO_AVE`). Son plumas de verdad, una por una, en hileras
 * que se tapan como tejas, juntas en pocas mallas: el cuerpo, la cabeza, que gira sola, y las alas.
 */

type P3 = readonly [number, number, number];

const GRIS = 0x9c8f82, PARDO = 0x75604e, CLARO = 0xd6c6a8, NEGRO = 0x2a221d, RUFO = 0xa87149, PICO = 0xf0cf92, UNA = 0x4a3524;

const S = new Vector3(), N = new Vector3(), D = new Vector3(), q = new Vector3();

/** Una pluma corta: sale de `o`, va hacia `d` y mira hacia `n`. El cañón oscuro por el medio y la punta más clara. */
function pluma(p: Pieza, o: P3, d: Vector3, n: Vector3, largo: number, ancho: number, tono: number, punta: number, luz = 1): void {
  S.crossVectors(d, n).normalize();
  const en = (a: number, l: number, h: number): P3 => [o[0] + d.x * l * largo + S.x * a * ancho + n.x * h, o[1] + d.y * l * largo + S.y * a * ancho + n.y * h, o[2] + d.z * l * largo + S.z * a * ancho + n.z * h];
  const mira = (k: number, baja = 0): P3 => {
    q.copy(n).addScaledVector(S, k).addScaledVector(d, baja).normalize();
    return [q.x, q.y, q.z];
  };
  const base = p.punto(en(0, 0, 0), mira(0), tono, 0.42 * luz), eje = p.punto(en(0, 0.52, ancho * 0.16), mira(0), entreColores(tono, NEGRO, 0.72), 0.95 * luz);
  const i1 = p.punto(en(-0.5, 0.42, 0), mira(-0.55), tono, 0.86 * luz), d1 = p.punto(en(0.5, 0.42, 0), mira(0.55), tono, 0.86 * luz);
  const i2 = p.punto(en(-0.4, 0.82, ancho * 0.05), mira(-0.4, 0.2), entreColores(tono, punta, 0.55), 1.02 * luz), d2 = p.punto(en(0.4, 0.82, ancho * 0.05), mira(0.4, 0.2), entreColores(tono, punta, 0.55), 1.02 * luz);
  const fin = p.punto(en(0, 1, ancho * 0.05), mira(0, 0.35), punta, 1.08 * luz);
  p.tri(base, eje, i1);
  p.tri(i1, eje, i2);
  p.tri(i2, eje, fin);
  p.tri(fin, eje, d2);
  p.tri(d2, eje, d1);
  p.tri(d1, eje, base);
}

/** Una pluma larga del ala o de la cola, por una línea, con sus barras claras y oscuras. */
function remera(p: Pieza, linea: readonly P3[], n: P3, ancho: number, semilla: number): void {
  let a = -1;
  const m = linea.length - 1;
  for (let i = 0; i <= m; i++) {
    const o = linea[i] as P3, x = linea[Math.min(m, i + 1)] as P3, y = linea[Math.max(0, i - 1)] as P3, s = i / m;
    D.set(x[0] - y[0], x[1] - y[1], x[2] - y[2]).normalize();
    N.set(...n);
    S.crossVectors(D, N).normalize();
    const w = ancho * Math.sin(Math.PI * Math.min(0.97, 0.22 + 0.76 * s)) * 0.5 + 0.0008, barra = i % 2 === 0;
    const tono = barra ? entreColores(PARDO, NEGRO, 0.45) : entreColores(GRIS, CLARO, 0.25 + 0.5 * hash(i, semilla)), luz = 0.72 + 0.36 * s;
    const lado = (k: number, t: number, l: number, h: number): number => p.punto([o[0] + S.x * w * k + N.x * h, o[1] + S.y * w * k + N.y * h, o[2] + S.z * w * k + N.z * h], [n[0] + S.x * k * 0.6, n[1] + S.y * k * 0.6, n[2] + S.z * k * 0.6], t, l * luz);
    const b = lado(-1, tono, 0.9, 0);
    lado(0, entreColores(tono, NEGRO, 0.6), 0.9, w * 0.35);
    lado(1, tono, 1.05, 0);
    if (a >= 0) for (const k of [0, 1]) {
      p.tri(a + k, b + k, a + k + 1);
      p.tri(a + k + 1, b + k, b + k + 1);
    }
    a = b;
  }
}

/** El ancho del cuerpo a cada altura. */
const CUERPO: readonly (readonly [y: number, r: number])[] = [[0.3, 0.084], [0.38, 0.104], [0.46, 0.121], [0.54, 0.132], [0.61, 0.138], [0.68, 0.144], [0.74, 0.152]];
export function anchoDelAve(y: number): number {
  for (let i = 1; i < CUERPO.length; i++) {
    const [y0, r0] = CUERPO[i - 1] as readonly [number, number], [y1, r1] = CUERPO[i] as readonly [number, number];
    if (y <= y1) return r0 + (r1 - r0) * Math.max(0, (y - y0) / (y1 - y0));
  }
  return (CUERPO.at(-1) as readonly [number, number])[1];
}
const HONDO = 0.8;

/** `grueso`: cuánto más grande y más rala es cada pluma. En un equipo justo van la mitad de hileras y la mitad de plumas en cada una. */
function geoCuerpo(grueso = 1): Pieza {
  const p = new Pieza();
  const pisos = grueso > 1 ? 6 : 12;
  p.tubo(Array.from({ length: pisos }, (_, i): P3 => [0, 0.3 + 0.44 * (i / (pisos - 1)), 0]), grueso > 1 ? 10 : 18, (s, ang) => anchoDelAve(0.3 + 0.44 * s) * Math.hypot(Math.sin(ang), Math.cos(ang) * HONDO) * 0.88, () => [entreColores(NEGRO, PARDO, 0.4), 0.8]);
  const d = new Vector3(), n = new Vector3();
  // De arriba para abajo, por hileras corridas media pluma, como tejas.
  for (let fila = 0; fila < 21 / grueso; fila++) {
    const y = 0.74 - fila * 0.0202 * grueso, r = anchoDelAve(y), cuantas = Math.max(6, Math.round((r * 3.9) / 0.0275 / grueso));
    for (let k = 0; k < cuantas; k++) {
      const fi = -1.95 + (3.9 * (k + (fila % 2 ? 0.5 : 0) + 0.3 * hash(k, fila))) / cuantas, seno = Math.sin(fi), cose = Math.cos(fi);
      const o: P3 = [seno * r, y, cose * r * HONDO];
      n.set(seno, 0.1, cose * 1.15).normalize();
      d.set(seno * 0.16 - o[0] * 0.5, -1, cose * 0.2).normalize();
      const h = hash(k * 7 + fila, 71), h2 = hash(k + fila * 31, 72);
      // Jaspeado como la corteza: manchas claras, pardas y casi negras que no siguen ningún dibujo.
      const mancha = hash(Math.round(fi * 2.6 + 9), Math.round(y * 21));
      let tono = mancha > 0.72 ? entreColores(GRIS, CLARO, 0.5 * h) : mancha < 0.24 ? entreColores(PARDO, NEGRO, 0.3 + 0.3 * h) : entreColores(GRIS, PARDO, h);
      let punta = h2 > 0.5 ? CLARO : entreColores(GRIS, CLARO, 0.35);
      if (h2 < 0.12) tono = entreColores(PARDO, RUFO, 0.7);
      // El pecho claro con sus manchas negras, y el vientre rayado fino.
      if (y > 0.5 && Math.abs(fi) < 0.9) tono = entreColores(tono, CLARO, 0.3);
      if (y > 0.54 && y < 0.64 && Math.abs(fi) < 0.8 && hash(k * 17 + fila * 5, 333) > 0.72) {
        tono = entreColores(NEGRO, PARDO, 0.25);
        punta = GRIS;
      }
      pluma(p, o, d, n, (0.066 + 0.016 * h) * (0.4 + 0.6 * grueso), 0.037 * grueso, tono, punta, 0.86 + 0.26 * h2);
    }
  }
  // La cola, larga, que baja por atrás del palo y asoma por un costado: ahí se ve que es un pájaro parado en un tronco.
  const M = grueso > 1 ? 4 : 14, C = grueso > 1 ? 1 : 2;
  for (let i = -C; i <= C; i++) {
    remera(p, Array.from({ length: M + 1 }, (_, j): P3 => { const s = j / M; return [i * (0.03 + 0.012 * s) * (2 / C) - 0.2 * Math.pow(s, 1.25), 0.44 - 0.36 * s + 0.03 * i * s, -0.105 - 0.012 * Math.abs(i) + 0.05 * s]; }), [0, 0, 1], 0.056 * (2 / C), 60 + i);
  }
  return p;
}

/** Los dedos, claros y con sus uñas, prendidos del borde del tronco: ahí termina el ave. En el aire no se ven. */
function geoDedos(p: Pieza, justa: boolean): Pieza {
  for (const lado of [-1, 1]) for (const k of [-1, 0, 1]) {
    const x = lado * 0.054 + k * 0.024;
    p.tubo([[x * 0.9, 0.345, 0.088], [x, 0.35, 0.122], [x * 1.05, 0.33, 0.138], [x * 1.08, 0.3, 0.136]], justa ? 4 : 6, (s) => 0.0135 * (1 - 0.72 * s * s), (s) => (s > 0.6 ? [UNA, 0.9] : [PICO, 0.95]));
  }
  return p;
}

/** Las alas cerradas, pegadas al cuerpo: así es la punta de una rama. */
function geoAlasCerradas(justa = false): Pieza {
  const p = new Pieza(), filas = justa ? 3 : 5, columnas = justa ? 4 : 6, largas = justa ? 5 : 8, M = justa ? 5 : 12, crece = justa ? 1.6 : 1, d = new Vector3(), n = new Vector3();
  // Las alas cerradas a los costados: tres hileras de tapadas y abajo las largas, que se juntan hacia la punta del palo.
  for (const lado of [-1, 1]) {
    for (let fila = 0; fila < filas; fila++) for (let k = 0; k < columnas; k++) {
      const fi = lado * (0.98 + ((0.2 * 6) / columnas) * k), y = 0.705 - fila * 0.036 * (5 / filas) - k * 0.008, r = anchoDelAve(y) * 1.06;
      n.set(Math.sin(fi), 0.12, Math.cos(fi)).normalize();
      d.set(-lado * 0.12, -1, 0.05).normalize();
      const h = hash(k + fila * 9, 81);
      pluma(p, [Math.sin(fi) * r, y, Math.cos(fi) * r * HONDO], d, n, 0.085 * (justa ? 1.3 : 1), 0.054 * crece, entreColores(PARDO, h > 0.6 ? RUFO : NEGRO, 0.35), h > 0.35 ? CLARO : GRIS, 0.95);
    }
    for (let q = 0; q < largas; q++) {
      const i = (q * 8) / largas, fi = lado * (0.86 + 0.155 * i), y0 = 0.585 - 0.012 * i, y1 = 0.3 - 0.018 * i, r0 = anchoDelAve(y0) * 1.09;
      const linea = Array.from({ length: M + 1 }, (_, j): P3 => {
        const s = j / M, y = y0 + (y1 - y0) * s, r = r0 * (1 - 0.36 * s * s), f = fi * (1 - 0.1 * s);
        return [Math.sin(f) * r, y, Math.cos(f) * r * HONDO + 0.004 * (8 - i) * s];
      });
      remera(p, linea, [Math.sin(fi), 0.1, Math.cos(fi)], 0.05 * crece, 40 + q);
    }
  }
  return geoDedos(p, justa);
}

/** Dónde nace cada ala y dónde se dobla, y lo que mide la mano del ala. */
const HOMBRO: P3 = [0.1, 0.665, -0.035], MUNECA = 0.27;
/** El ala de +x, abierta: con `mano`, de la muñeca para afuera, y si no, del hombro a la muñeca. Se mira de frente y de atrás. */
function geoAla(mano: boolean, justa = false): Pieza {
  const p = new Pieza(), d = new Vector3(), n = new Vector3(0, 0.1, 1).normalize();
  const largas = justa ? 6 : mano ? 10 : 9, M = justa ? 4 : 10, crece = justa ? 1.65 : 1, filas = justa ? 2 : 4, columnas = justa ? 5 : mano ? 9 : 12;
  // El hueso por arriba, forrado de plumas chicas.
  const hueso = (s: number): P3 => (mano ? [0.16 * s, 0.018 * Math.sin(s * 3), 0] : [MUNECA * s, 0.05 * Math.sin(Math.PI * s * 0.6), 0]);
  p.tubo(Array.from({ length: 6 }, (_, i) => hueso(i / 5)), justa ? 4 : 7, (s) => (mano ? 0.021 * (1 - 0.7 * s) : 0.036 - 0.014 * s), () => [entreColores(PARDO, GRIS, 0.4), 0.9]);
  for (let i = 0; i < largas; i++) {
    // Las de la mano se abren en abanico, y las del brazo cuelgan parejas.
    const s = i / (largas - 1), o = hueso(mano ? 0.1 + 0.9 * s : 0.04 + 0.96 * s), a = mano ? -1.38 + 1.28 * Math.pow(s, 1.15) : -1.62 + 0.2 * s, largo = mano ? 0.3 + 0.1 * Math.sin(Math.PI * (0.25 + 0.6 * s)) : 0.255 + 0.05 * s * s;
    remera(p, Array.from({ length: M + 1 }, (_, j): P3 => {
      const q = j / M;
      return [o[0] + Math.cos(a) * largo * q, o[1] + Math.sin(a) * largo * q - (mano ? 0.02 * s * q * q : 0), 0.0025 * i + 0.012 * q * q];
    }), [0, 0, 1], (mano ? 0.066 : 0.07) * crece, 80 + i + (mano ? 20 : 0));
  }
  for (const cara of [1, -1]) for (let fila = 0; fila < filas; fila++) for (let k = 0; k < columnas; k++) {
    const s = (k + (fila % 2 ? 0.5 : 0)) / columnas, o = hueso(Math.min(1, s)), baja = 0.034 * fila * (justa ? 1.8 : 1) - 0.012, h = hash(k + fila * 13 + (mano ? 50 : 0), 91), a = mano ? -1.35 + 1.1 * s : -1.55 + 0.12 * s;
    n.set(0, 0.1, cara).normalize();
    d.set(Math.cos(a), Math.sin(a), 0).normalize();
    pluma(p, [o[0] + Math.cos(a) * baja, o[1] + Math.sin(a) * baja + 0.012, cara * (0.026 - 0.0045 * fila)], d, n, 0.078 * (justa ? 1.4 : 1), 0.046 * (justa ? 2 : 1), h > 0.68 ? entreColores(PARDO, RUFO, 0.6) : h < 0.25 ? entreColores(PARDO, NEGRO, 0.45) : entreColores(GRIS, PARDO, h), h > 0.4 ? CLARO : GRIS, 0.95 + 0.15 * h);
  }
  return p;
}

/** La pluma que deja al irse: de 1 de largo, parada, con el cañón abajo y las barbas peinadas hacia la punta. Va de oro. */
export function geoPluma(): BufferGeometry {
  const p = new Pieza(), M = 22, comba = (s: number): number => 0.2 * s * s - 0.05 * s;
  for (const cara of [1, -1]) for (let i = 0; i < M; i++) for (const lado of [-1, 1]) {
    // Cada barba es una tirita que sale del cañón y sube: entre una y otra queda el corte.
    const s = 0.2 + (0.78 * i) / M, largo = 0.15 * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.12 + 0.86 * ((s - 0.2) / 0.78))), 0.7) * (lado > 0 ? 1.12 : 0.88), sube = 0.1, ancho = 0.043, z = 0.006 * cara, tono = i % 2 ? 0xffb21e : 0xffd050;
    const n: P3 = [lado * 0.45, 0.25, cara], a = p.punto([comba(s), s, z], [0, 0.2, cara], 0xe07c08, 0.95), b = p.punto([comba(s + ancho), s + ancho, z], [0, 0.2, cara], 0xf09414, 1);
    const c = p.punto([comba(s) + lado * largo, s + sube, 0.4 * z], n, tono, 1.15), e = p.punto([comba(s) + lado * largo * 0.86, s + sube + ancho * 1.05, 0.4 * z], n, 0xffe48a, 1.25);
    p.tri(a, c, b);
    p.tri(b, c, e);
  }
  p.tubo(Array.from({ length: 12 }, (_, i): P3 => [comba(i / 11), i / 11, 0]), 5, (s) => 0.013 * (1 - 0.8 * s), () => [0xfff2c0, 1.3]);
  return p.geometria();
}

/** La cabeza va sola, con el cuello en el cero: `CUELLO` es su altura en el palo. */
const CUELLO = 0.7;
const CENTRO: P3 = [0, 0.068, 0.0], RX = 0.192, RY = 0.104, RZ = 0.15;
/** Dónde va cada ojo, en la cabeza, y de qué tamaño. */
export const OJO = { x: 0.114, y: 0.081, z: 0.128, r: 0.066 } as const;

function geoCabeza(grueso = 1): Pieza {
  const p = new Pieza(), d = new Vector3(), n = new Vector3(), o = new Vector3(), sig = new Vector3();
  const en = (teta: number, psi: number, v: Vector3, crece = 1): Vector3 => {
    // El polo es el pico, abajo y adelante: de ahí para atrás se peinan todas las plumas.
    const s = Math.sin(teta), x = s * Math.cos(psi), y = s * Math.sin(psi), z = Math.cos(teta), b = -0.42;
    const y2 = y * Math.cos(b) + z * Math.sin(b), z2 = z * Math.cos(b) - y * Math.sin(b);
    // Chata arriba, como la tiene.
    return v.set(CENTRO[0] + x * RX * crece, CENTRO[1] + y2 * (y2 > 0 ? RY * 0.7 : RY * 1.2) * crece, CENTRO[2] + z2 * RZ * crece);
  };
  // Lo de abajo de las plumas, para que no se vea el cielo por un hueco.
  const abajo: P3[] = Array.from({ length: 9 }, (_, i) => [0, CENTRO[1] - RY * 1.02 + (i / 8) * RY * 1.92, CENTRO[2]]), justa = grueso > 1;
  p.tubo(abajo, justa ? 10 : 18, (s, ang) => 0.95 * Math.sqrt(Math.max(0, 1 - Math.pow(2 * s - 1, 2))) * Math.hypot(Math.sin(ang) * RX, Math.cos(ang) * RZ) * 0.92 + 0.002, () => [entreColores(NEGRO, PARDO, 0.4), 0.9]);
  for (let fila = 0; fila < 14 / grueso; fila++) {
    const teta = 0.2 + fila * 0.17 * grueso, cuantas = Math.max(7, Math.round((6.283 * Math.sin(teta) * 0.165) / 0.029 / grueso));
    for (let k = 0; k < cuantas; k++) {
      const psi = (6.283 * (k + (fila % 2 ? 0.5 : 0) + 0.25 * hash(k, fila + 200))) / cuantas;
      en(teta, psi, o);
      en(teta + 0.12, psi, sig, 1.05);
      // Donde van los ojos no hay plumas: los rodea su propio anillo.
      d.subVectors(sig, o).normalize();
      if (o.z > 0 && [-1, 1].some((l) => [0, 0.03, 0.055].some((s) => Math.hypot(o.x + d.x * s - l * OJO.x, o.y + d.y * s - OJO.y) < OJO.r * 1.04))) continue;
      n.set((o.x - CENTRO[0]) / RX, (o.y - CENTRO[1]) / RY, (o.z - CENTRO[2]) / RZ).normalize();
      const h = hash(k * 5 + fila, 211), corona = o.y > CENTRO[1] + RY * 0.5;
      const tono = corona ? entreColores(PARDO, NEGRO, h > 0.5 ? 0.62 : 0.12) : entreColores(GRIS, h > 0.7 ? RUFO : PARDO, h * 0.8);
      pluma(p, [o.x, o.y, o.z], d, n, (0.052 + 0.016 * h) * (0.4 + 0.6 * grueso), 0.037 * grueso, tono, h > 0.42 ? CLARO : GRIS, 0.92 + 0.16 * h);
    }
  }
  for (const lado of [-1, 1]) {
    // El borde del ojo: plumitas cortas y pegadas, del color de la cabeza. Sin cejas, sin disco y sin orejas: no es un búho.
    const ronda = justa ? 13 : 26;
    for (let k = 0; k < ronda; k++) {
      const a = (k / ronda) * 6.283, c = Math.cos(a), s = Math.sin(a), h = hash(k, 241);
      n.set(lado * 0.4 + c * 0.6, s * 0.6, 0.8).normalize();
      d.set(c * 0.8, s * 0.8, -0.9).normalize();
      pluma(p, [lado * OJO.x + c * OJO.r * 0.9, OJO.y + s * OJO.r * 0.9, OJO.z - 0.004 - 0.022 * Math.max(0, c * lado)], d, n, 0.026, justa ? 0.042 : 0.021, entreColores(GRIS, PARDO, 0.3 + 0.6 * h), h > 0.6 ? CLARO : GRIS, 0.95);
    }
    // La boca le llega hasta atrás de los ojos: cerrada, es una raya larga y fina que baja apenas.
    p.tubo([[0, 0.022, 0.163], [lado * 0.05, 0.008, 0.155], [lado * 0.1, -0.006, 0.128], [lado * 0.146, -0.006, 0.084], [lado * 0.172, 0.006, 0.034]], justa ? 3 : 5, (s) => 0.0066 * (1 - 0.45 * s), () => [0x1a1210, 1]);
    // Las cerdas de al lado del pico.
    if (!justa) for (let k = 0; k < 4; k++) p.tubo([[lado * (0.014 + 0.012 * k), 0.034, 0.156], [lado * (0.03 + 0.02 * k), 0.022 - 0.006 * k, 0.17], [lado * (0.044 + 0.026 * k), 0.002 - 0.008 * k, 0.168]], 3, (s) => 0.0016 * (1 - 0.8 * s), () => [0x3a2e26, 1]);
  }
  // El pico, claro, ancho en la frente y ganchudo en la punta: se ve igual con la boca cerrada y abierta.
  p.tubo([[0, 0.07, 0.138], [0, 0.062, 0.168], [0, 0.044, 0.19], [0, 0.02, 0.196], [0, 0.0, 0.186]], justa ? 5 : 9, (s, ang) => (0.033 * Math.pow(1 - s, 0.62) + 0.0014) * (1 + 0.35 * Math.abs(Math.sin(ang)) * (1 - s)), (s) => [entreColores(PICO, UNA, Math.pow(s, 2.2)), 1.2]);
  return p;
}

/**
 * El párpado: plumas como las de al lado, que cuelgan del borde de arriba y tapan el ojo entero. Abajo queda la rendija, y por
 * ella asoma un hilo del ojo amarillo. Al abrir se junta contra la ceja.
 */
function geoParpado(lado: number, justa = false): Pieza {
  const p = new Pieza(), filas = justa ? 4 : 8, columnas = justa ? 4 : 7, M = justa ? 4 : 8, d = new Vector3(), n = new Vector3(), R = OJO.r * 1.1;
  for (let fila = 0; fila < filas; fila++) for (let k = 0; k < columnas; k++) {
    const x = (((k + (fila % 2 ? 0.5 : 0)) * (7 / columnas) - 3.2) / 3.4) * R, y = R * (0.98 - 0.235 * (8 / filas) * fila);
    if (Math.hypot(x, y) > R * 1.02) continue;
    const h = hash(k + fila * 9, lado > 0 ? 261 : 262), bulto = Math.sqrt(Math.max(0, 1 - (x * x + y * y) / (R * R * 1.1)));
    n.set((x / R) * 0.55 + lado * 0.2, (y / R) * 0.5, 0.9).normalize();
    d.set(lado * 0.3 + (x / R) * 0.25, -1, -0.12).normalize();
    pluma(p, [x, y - R, 0.006 + 0.02 * bulto], d, n, 0.036 * (justa ? 1.7 : 1), 0.025 * (justa ? 1.8 : 1), h > 0.72 ? entreColores(GRIS, CLARO, 0.35) : entreColores(GRIS, PARDO, 0.35 + 0.6 * h), h > 0.45 ? CLARO : GRIS, 0.82 + 0.25 * h);
  }
  const rendija = (sale: number, gruesa: number, color: number, luz: number): void => p.tubo(Array.from({ length: M + 1 }, (_, i): P3 => {
    const s = (2 * i) / M - 1;
    return [s * R * 0.86, -R * (1.42 - 0.24 * s * s), 0.034 - 0.018 * s * s + sale];
  }), justa ? 3 : 5, (s) => gruesa * Math.sin(Math.PI * (0.08 + 0.84 * s)), () => [color, luz]);
  rendija(0, 0.0082, 0x120c09, 1);
  rendija(0.0065, 0.0036, 0xffb82a, 2.2);
  return p;
}

/** La boca abierta: el tajo enorme que tiene, recto arriba y en punta abajo, oscuro por adentro y con las dos mitades del pico alrededor. */
function geoBoca(justa = false): Pieza {
  const p = new Pieza(), M = justa ? 11 : 22;
  /** `pico`: cuánto baja en el medio la punta de la mitad de abajo. */
  const borde = (r: number, z: number, c: number, luz: number, pico = 0): number => {
    let primero = -1;
    for (let k = 0; k <= M; k++) {
      const a = (k / M) * 6.283, x = Math.cos(a), y = Math.sin(a);
      const i = p.punto([x * r, -0.5 + (y > 0 ? 0.5 * Math.pow(y, 0.45) : 0.5 * y) * r - (y < 0 ? pico * Math.max(0, 1 - Math.abs(x) / 0.45) : 0), z - 0.028 * x * x], [0, 0.1, 1], c, luz);
      if (primero < 0) primero = i;
    }
    return primero;
  };
  const medio = p.punto([0, -0.5, -0.012], [0, 0.1, 1], 0x1a0508, 1);
  const anillos = [borde(0.6, -0.012, 0x33080e, 1), borde(0.84, -0.004, 0x7a2a2a, 0.9, 0.02), borde(0.9, 0.002, 0x231a15, 1, 0.03), borde(0.92, 0.006, PICO, 1.1, 0.05), borde(0.985, 0.003, 0xc49a62, 0.95, 0.2)];
  for (let k = 0; k < M; k++) {
    p.tri(medio, (anillos[0] ?? 0) + k, (anillos[0] ?? 0) + k + 1);
    for (let j = 1; j < anillos.length; j++) {
      const u = anillos[j - 1] ?? 0, v = anillos[j] ?? 0;
      p.tri(u + k, v + k, u + k + 1);
      p.tri(u + k + 1, v + k, v + k + 1);
    }
  }
  return p;
}

/** El palo: un tronco seco partido, con surcos, líquenes, un bejuco que lo abraza y orejas de palo. */
function geoPalo(justa = false): Pieza {
  const p = new Pieza(), ALTO = 0.415;
  const surco = (y: number, ang: number): number => 1 + 0.055 * Math.sin(11 * ang + 2.2 * Math.sin(y * 17)) + 0.035 * Math.sin(23 * ang + 5 * y) + 0.03 * Math.sin(3 * ang + 14 * y);
  // Adelante las raíces son más cortas: ahí se para quien llega.
  const radio = (y: number, ang: number): number => (0.142 - 0.05 * (y / ALTO)) * surco(y, ang) * (1 + Math.exp(-Math.max(0, y) / 0.045) * (0.28 + 0.55 * Math.max(0, -Math.cos(5 * ang)) * (0.55 - 0.45 * Math.cos(ang))));
  const pinta = (y: number, ang: number): readonly [number, number] => {
    const h = hash(Math.round(ang * 7), Math.round(y * 60)), liquen = Math.sin(ang * 3 + 1) * Math.sin(y * 31 + ang) > 0.55, musgo = Math.max(0, Math.sin(ang + 2.6)) * Math.max(0, 1 - y * 3.4);
    const hondo = Math.max(0, Math.min(1, (surco(y, ang) - 0.92) / 0.16));
    return [entreColores(liquen ? entreColores(0x8c7a69, 0xb9c4a4, 0.55) : entreColores(0x7d6a5a, 0x9a8a79, h), 0x5f8040, musgo * 0.85), 0.34 + 0.72 * hondo + 0.1 * h];
  };
  const pasos = justa ? 7 : 17;
  p.tubo(Array.from({ length: pasos }, (_, i): P3 => {
    const s = Math.pow(i / (pasos - 1), 1.7);
    return [0.012 * Math.sin(s * 5), -0.01 + s * (ALTO + 0.01), 0];
  }), justa ? 15 : 40, (s, ang) => radio(Math.pow(s, 1.7) * ALTO, ang), (s, ang) => pinta(Math.pow(s, 1.7) * ALTO, ang));
  // La rotura de arriba: astillas de alto distinto.
  const astillas = justa ? 9 : 17;
  for (let i = 0; i < astillas; i++) {
    const a = (i / astillas) * 6.283 + 0.2 * hash(i, 301), r = 0.086, sube = 0.022 + 0.06 * Math.pow(hash(i, 302), 2) * (Math.cos(a) > 0.2 ? 0.35 : 1);
    p.tubo([[Math.sin(a) * r, ALTO - 0.05, Math.cos(a) * r], [Math.sin(a) * r * 1.03, ALTO + sube * 0.3, Math.cos(a) * r * 1.03], [Math.sin(a) * r * 0.98, ALTO + sube, Math.cos(a) * r * 0.98]], justa ? 3 : 4, (s) => (justa ? 0.034 : 0.02) * (1 - 0.93 * s), (s) => [entreColores(0x7d6a5a, 0xc0a988, s), 0.95]);
  }
  // Una rama muerta que sale del costado, con su gajo, y el muñón de otra.
  p.tubo([[0.07, 0.235, 0.01], [0.16, 0.268, 0.03], [0.235, 0.262, 0.035], [0.3, 0.29, 0.02], [0.355, 0.335, 0.0]], justa ? 4 : 8, (s, ang) => 0.031 * (1 - 0.75 * s) * (1 + 0.1 * Math.sin(5 * ang + s * 9)), (_s, ang) => [0x83705f, 0.72 + 0.3 * Math.sin(3 * ang)]);
  p.tubo([[0.225, 0.264, 0.035], [0.275, 0.24, 0.06], [0.33, 0.25, 0.07]], justa ? 3 : 5, (s) => 0.0125 * (1 - 0.75 * s), () => [0x83705f, 0.85]);
  p.tubo([[-0.08, 0.17, 0.03], [-0.15, 0.2, 0.05], [-0.18, 0.226, 0.055]], justa ? 4 : 7, (s) => 0.026 * (1 - 0.3 * s), () => [0x83705f, 0.8]);
  // El bejuco que le da la vuelta, con sus hojas.
  const vuelta = Array.from({ length: 40 }, (_, i): P3 => {
    const s = i / 39, y = 0.0 + 0.36 * s, a = 1.2 + s * 8.6, r = radio(y, a) + 0.008;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  });
  p.tubo(justa ? vuelta.filter((_, i) => i % 2 === 0) : vuelta, justa ? 3 : 5, (s) => 0.0105 - 0.005 * s, () => [0x6d7a44, 0.9]);
  const d = new Vector3(), n = new Vector3();
  const hojaDe = (o: P3, a: number, largo: number, i: number): void => {
    n.set(Math.sin(a), 0.35, Math.cos(a)).normalize();
    d.set(Math.cos(a) * (i % 2 ? 1 : -1), -0.25, -Math.sin(a) * (i % 2 ? 1 : -1)).addScaledVector(n, 0.5).normalize();
    pluma(p, o, d, n, largo, largo * 0.62, entreColores(0x4f8a42, 0x7fae4e, hash(i, 311)), 0x9cc45c, 1);
  };
  vuelta.forEach((o, i) => { if (i % 3 === 1 && i > 3) hojaDe(o, 1.2 + (i / 39) * 8.6, 0.05 + 0.02 * hash(i, 312), i); });
  // Una bromelia en la horqueta de la rama.
  for (let i = 0; i < 13; i += justa ? 2 : 1) {
    const a = i * 2.4, abre = 0.35 + 0.65 * (i / 13);
    n.set(-Math.sin(a) * 0.6, 0.8, Math.cos(a) * 0.4 + 0.3).normalize();
    d.set(Math.sin(a) * abre, 1.05 - 0.6 * (i / 13), Math.cos(a) * abre * 0.8).normalize();
    pluma(p, [0.158, 0.285, 0.035], d, n, 0.075, 0.02, i < 4 ? 0xd9573f : entreColores(0x4a8a4e, 0x86b257, hash(i, 321)), i < 4 ? 0xff9a5a : 0xb6d678, 1.05);
  }
  // Las orejas de palo: repisas anaranjadas en escalera.
  for (const [a, y, r] of [[0.75, 0.115, 0.045], [0.98, 0.143, 0.034], [0.62, 0.163, 0.026], [-0.7, 0.205, 0.03], [-0.52, 0.228, 0.021]] as const) {
    const R = radio(y, a) - 0.006, M = justa ? 4 : 10, centro: P3 = [Math.sin(a) * R, y, Math.cos(a) * R];
    const arriba = p.punto([centro[0], y + r * 0.22, centro[2]], [Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3], 0xb5703c, 0.8), abajo = p.punto([centro[0], y - r * 0.25, centro[2]], [0, -1, 0.3], 0xf0d9b0, 0.7);
    let antes = -1;
    for (let k = 0; k <= M; k++) {
      const b = a - 1.5 + (3 * k) / M, o: P3 = [centro[0] + Math.sin(b) * r, y, centro[2] + Math.cos(b) * r];
      const borde = p.punto(o, [Math.sin(b) * 0.7, 0.7, Math.cos(b) * 0.7], 0xf2c27c, 1.1);
      if (antes >= 0) {
        p.tri(arriba, antes, borde);
        p.tri(abajo, borde, antes);
      }
      antes = borde;
    }
  }
  return p;
}

const OJO_V = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const OJO_F = /* glsl */ `
${COMUNES}
varying vec2 vP;
uniform float uAbre, uMira;
uniform vec3 uParpado;
void main() {
  float r = length(vP), aa = fwidth(r) * 1.3;
  if (r > 1.06) discard;
  float ang = atan(vP.y, vP.x);
  float fibra = texture2D(uRuido, vec2(ang * 0.6366, r * 0.22)).b;
  vec3 iris = mix(vec3(1.0, 0.36, 0.02), vec3(1.0, 0.76, 0.06), smoothstep(0.36, 0.72, r));
  iris = mix(iris, vec3(1.0, 0.9, 0.35), 0.45 * smoothstep(0.55, 0.85, r) * smoothstep(0.4, 0.75, fibra));
  iris *= 0.78 + 0.42 * fibra;
  iris = mix(iris, vec3(0.1, 0.045, 0.01), smoothstep(0.84, 0.98, r));
  // La pupila se corre hacia donde mira y se achica cuando los abre de golpe.
  vec2 q = vP - vec2(uMira * 0.27, -0.03);
  float rp = 0.5 - 0.1 * uAbre;
  iris = mix(vec3(0.008, 0.006, 0.012), iris, smoothstep(rp - aa, rp + aa * 2.0, length(q)));
  // La luna reflejada.
  iris += vec3(0.95, 0.98, 1.0) * (1.0 - smoothstep(0.13, 0.17, length(vP - vec2(0.3, 0.36))));
  iris += vec3(0.4, 0.42, 0.5) * (1.0 - smoothstep(0.05, 0.1, length(vP - vec2(-0.28, -0.34))));
  // Los párpados: de cerrado queda la rendija, que parece una grieta.
  float comba = 0.2 * (1.0 - vP.x * vP.x);
  float alto = mix(-0.2 - comba * 0.6, 1.2, uAbre), bajo = mix(-0.2 - comba * 0.6, -1.2, uAbre);
  float ve = smoothstep(-aa, aa, alto - vP.y) * smoothstep(-aa, aa, vP.y - bajo);
  iris *= 0.55 + 0.45 * smoothstep(0.0, 0.42, alto - vP.y);
  // Plumas finas, jaspeadas como las de al lado.
  vec3 parpado = uParpado * (0.35 + 0.95 * texture2D(uRuido, vec2(vP.x * 0.55 + 0.1 * vP.y, vP.y * 0.4) + 0.3).b) * (0.75 + 0.5 * texture2D(uRuido, vP * 0.16).a) * (1.05 - 0.35 * r * r);
  float linea = 1.0 - smoothstep(0.03, 0.09, abs(vP.y - alto));
  parpado = mix(parpado, vec3(0.012, 0.008, 0.006), linea * 0.92);
  gl_FragColor = vec4(mix(parpado, iris, ve), 1.0);
  ${AL_FINAL}
}`;

export interface Ave {
  /** El palo con el ave, con el pie en el cero y en palos. */
  readonly grupo: Group;
  /** `ojos` de 0 cerrados a 1 abiertos, `mira` adónde (de -1 a 1), `canta` de 0 a 1 cuánto abre la boca, y por dónde vuela. */
  poner(t: number, ojos: number, mira: number, canta: number, vuelo?: Vuelo): void;
  /** En un equipo justo, con menos plumas y más anchas. */
  justo(si: boolean): void;
  /** Dónde está un ojo ahora, en palos. */
  ojo(lado: number, en: Vector3): Vector3;
  /** La coronilla, en palos: ahí arriba no va ningún nombre. */
  corona(en: Vector3): Vector3;
}

export function armarAve(luces: Luces, B: Basura): Ave {
  // El cuerpo gira por su medio cuando vuela.
  const grupo = new Group(), aire = new Group(), cuerpo = new Group(), cabeza = new Group(), MEDIO = MEDIO_AVE;
  const mat = B.add(materialDelMonte(luces, { borde: 1.6, propia: 2.0, tapa: 0.2, dosCaras: true })), matPalo = B.add(materialDelMonte(luces, { borde: 1.2, propia: 1.6, tapa: 0.4, dosCaras: true, veta: true }));
  const malla = (p: Pieza, m: ShaderMaterial, donde: Group): Mesh => {
    const x = new Mesh(B.add(p.geometria()), m);
    x.frustumCulled = false;
    x.renderOrder = -7;
    donde.add(x);
    return x;
  };
  /** Cada malla con su forma entera y la de un equipo justo, que se moldea recién si hace falta. */
  const cambian: { mallas: Mesh[]; formas: [BufferGeometry, BufferGeometry | null]; hace: () => Pieza }[] = [];
  const doble = (geo: (justa: boolean) => Pieza, m: ShaderMaterial, donde: Group): Mesh => {
    const x = malla(geo(false), m, donde);
    cambian.push({ mallas: [x], formas: [x.geometry, null], hace: () => geo(true) });
    return x;
  };
  doble(geoPalo, matPalo, grupo);
  doble((j) => geoCuerpo(j ? 2.3 : 1), mat, cuerpo);
  doble((j) => geoCabeza(j ? 1.9 : 1), mat, cabeza);
  const cerradas = doble(geoAlasCerradas, mat, cuerpo);
  // Cada ala es un brazo y una mano, y la de la izquierda es la misma dada vuelta.
  const delAla = [false, true].map((mano) => {
    const c = { mallas: [] as Mesh[], formas: [B.add(geoAla(mano).geometria()), null] as [BufferGeometry, BufferGeometry | null], hace: () => geoAla(mano, true) };
    cambian.push(c);
    return c;
  });
  const alas = [1, -1].map((lado) => {
    const brazo = new Group(), mano = new Group();
    for (const [k, donde] of [brazo, mano].entries()) {
      const x = new Mesh(delAla[k]!.formas[0], mat);
      delAla[k]!.mallas.push(x);
      x.frustumCulled = false;
      x.renderOrder = -7;
      donde.add(x);
    }
    mano.position.set(MUNECA, 0.05 * Math.sin(Math.PI * 0.6), 0);
    brazo.add(mano);
    const espejo = new Group();
    espejo.scale.x = lado;
    espejo.position.set(HOMBRO[0] * lado, HOMBRO[1], HOMBRO[2]);
    espejo.add(brazo);
    cuerpo.add(espejo);
    return { brazo, mano, espejo };
  });
  const boca = doble(geoBoca, mat, cabeza);
  boca.position.set(0, 0.03, 0.176);
  const uAbre = { value: 0 }, uMira = { value: 0 }, uParpado = { value: new Color() };
  const matOjo = B.add(new ShaderMaterial({ uniforms: { ...luces, uAbre, uMira, uParpado }, vertexShader: OJO_V, fragmentShader: OJO_F }));
  const geoOjo = B.add(new PlaneGeometry(2.14, 2.14));
  for (const lado of [-1, 1]) {
    const o = new Mesh(geoOjo, matOjo);
    o.position.set(lado * OJO.x, OJO.y, OJO.z);
    o.rotation.set(-0.06, lado * 0.42, 0);
    o.scale.setScalar(OJO.r);
    o.frustumCulled = false;
    o.renderOrder = -7;
    cabeza.add(o);
  }
  const parpados = [-1, 1].map((lado) => {
    const x = doble((j) => geoParpado(lado, j), mat, cabeza);
    x.position.set(lado * OJO.x, OJO.y + OJO.r * 1.1, OJO.z + 0.004);
    x.rotation.set(-0.06, lado * 0.42, 0);
    return x;
  });
  cabeza.position.y = CUELLO;
  cuerpo.add(cabeza);
  cuerpo.position.y = -MEDIO;
  aire.position.y = MEDIO;
  aire.rotation.order = "YXZ";
  aire.add(cuerpo);
  aire.name = "ave";
  grupo.add(aire);
  const cParpado = new Color(entreColores(GRIS, PARDO, 0.45)), suma = new Color();
  /** De un punto del cuerpo posado a donde está ahora. */
  const enElAire = (en: Vector3): Vector3 => {
    en.y -= MEDIO;
    return en.applyEuler(aire.rotation).add(aire.position);
  };
  return {
    grupo,
    justo(si) {
      for (const c of cambian) {
        const g = si ? (c.formas[1] ??= B.add(c.hace().geometria())) : c.formas[0];
        for (const x of c.mallas) x.geometry = g;
      }
    },
    poner(t, ojos, mira, canta, v) {
      const abre = v?.alas ?? 0;
      aire.position.set((v?.x ?? 0) / ALTO_AVE, MEDIO + (v?.y ?? 0) / ALTO_AVE, (v?.z ?? 0) / ALTO_AVE);
      aire.rotation.set(v?.acuesta ?? 0, v?.giro ?? 0, v?.ladea ?? 0);
      cerradas.visible = abre < 0.12;
      for (const { brazo, mano, espejo } of alas) {
        espejo.visible = !cerradas.visible;
        const cierra = 1 - abre, bate = v?.aleteo ?? 0;
        brazo.scale.setScalar((0.45 + 0.55 * abre) * (v?.largo ?? 1));
        brazo.rotation.set(0, -0.55 * bate, (0.16 + (v?.alza ?? 0)) * abre - 1.35 * cierra);
        mano.rotation.set(0, -0.5 * bate, 0.1 * abre - 1.9 * cierra);
      }
      uAbre.value = ojos;
      uMira.value = mira;
      // El párpado es de plumas: lo alumbra lo mismo que al resto.
      const c = uParpado.value, af = luces.uFuego.value, lejos = af.z;
      c.copy(luces.uCielo.value).lerp(luces.uPiso.value, 0.45);
      c.add(suma.copy(luces.uRelleno.value).multiplyScalar(1.25));
      c.add(suma.copy(luces.uCalor.value).multiplyScalar(0.8 / (1 + 0.055 * lejos * lejos)));
      c.multiply(cParpado);
      // Respira. Al cantar estira el cuello para arriba, y al abrir los ojos se le para el plumaje.
      const soplo = Math.sin(t * 1.5);
      cuerpo.scale.set(1 + 0.008 * soplo + 0.035 * ojos, 1 + 0.004 * soplo + 0.02 * (1 - ojos), 1 + 0.01 * soplo + 0.035 * ojos);
      // Con los ojos cerrados apunta el pico para arriba y se alarga: así es la punta de una rama.
      cabeza.rotation.set(-0.17 * (1 - ojos) - 0.12 * canta + 0.07 * ojos, 0.55 * mira * ojos + 0.03 * Math.sin(t * 0.4) * (1 - ojos), 0.05 * Math.sin(t * 0.63) + 0.09 * mira * ojos);
      if (v && v.alas > 0) {
        // Volando, el cuerpo se ladea y se acuesta, y la cabeza se queda casi derecha, como en cualquier pájaro.
        cabeza.rotation.x -= 0.72 * v.acuesta;
        cabeza.rotation.z -= 0.85 * v.ladea;
      }
      cabeza.position.y = CUELLO + 0.01 * canta;
      for (const x of parpados) {
        // En el aire van bien abiertos: el párpado juntado arriba, visto con la cabeza inclinada, le ponía el ceño fruncido. En su rama no:
        // ahí los cierra con las alas todavía abiertas.
        x.visible = ojos < 0.97 && !(v && v.alas > 0 && !v.posada);
        x.scale.set(1, Math.max(0.03, 1 - 0.97 * ojos), 1);
      }
      boca.visible = canta > 0.02;
      // Al cantar se le abre enorme, casi de lado a lado de la cara: es su gesto.
      boca.scale.set(0.1 + 0.046 * canta, 0.004 + 0.176 * canta, 1);
    },
    ojo(lado, en) {
      en.set(lado * OJO.x, OJO.y, OJO.z + 0.01);
      return enElAire(en.applyEuler(cabeza.rotation).add(cabeza.position).multiply(cuerpo.scale));
    },
    corona: (en) => enElAire(en.set(0, CORONA_AVE, 0)),
  };
}
