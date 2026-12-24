import {
  BackSide, BufferGeometry, Color, Euler, Float32BufferAttribute, Group, Matrix4, Mesh, PlaneGeometry, Points, Quaternion, ShaderMaterial, SphereGeometry,
  Vector3,
} from "three";
import { Instancias } from "./figuras";
import { hash } from "./ids";
import type { Basura } from "./motor";
import { esParada, orillaDe, planosDe, suave, tapaLaLuna } from "./guajojo-3d-mapa";
import { AL_FINAL, COMUNES, Pieza, entreColores, materialDeAire, materialDelMonte, type Luces } from "./guajojo-3d-luz";

/**
 * El monte del oriente alrededor del curichi donde canta el Guajojó: el cielo con su luna, la orilla, los árboles con sus bejucos, el
 * motacú, el patujú, los helechos y la bruma. Todo sale de un hash del lugar, así la misma ronda se ve igual en todas las pantallas.
 *
 * Las medidas van en metros: el tronco del ave está en el cero, la sala mira desde z = 19 o un poco más y el agua llega atrás hasta z = -8,6. Lo
 * que se ve de cada árbol depende de lo ancho de la pantalla, por eso se rearma con ella.
 */

/** Desde dónde se mide lo que está lejos: la cámara de siempre. */
const CAMARA = 19;

export type Tema = "claro" | "oscuro";
type Trio = readonly [number, number, number, number];

/** Las dos horas del mismo lugar, la noche y el rato antes del sol, y el amanecer con que termina la ronda. */
export interface Hora {
  /** El cielo, del horizonte para arriba. */
  cielo: Trio;
  alta: number;
  baja: number;
  luna: number;
  lunaFuerza: number;
  relleno: number;
  rellenoFuerza: number;
  bruma: number;
  /** El color del vapor que cruza bajo. */
  vapor: number;
  disco: number;
  /** El resplandor de la luna en el cielo. */
  halo: number;
  /** Las copas del fondo, contra el cielo. */
  copas: number;
  /** Cuánto se ven las estrellas. */
  estrellas: number;
}

export const NOCHE: Hora = {
  cielo: [0x3f8fb4, 0x2358a0, 0x15307c, 0x080f3a], alta: 0x4c78cc, baja: 0x14233f, luna: 0xb4d2ff, lunaFuerza: 1.25, relleno: 0x7c9ae8, rellenoFuerza: 0.46,
  bruma: 0x215680, vapor: 0x6fb0d8, disco: 0xfbf5e4, halo: 0x8fc0ff, copas: 0x081a30, estrellas: 1,
};
/** El rato morado entre la noche y el sol: por acá pasa el cielo, y así nunca se pone gris. */
export const MADRUGADA: Hora = {
  cielo: [0xff9a86, 0xc05a9c, 0x5a3c98, 0x191c62], alta: 0x8a78d0, baja: 0x3a2850, luna: 0xe0c0f0, lunaFuerza: 1.3, relleno: 0xb89ae0, rellenoFuerza: 0.56,
  bruma: 0x7c4688, vapor: 0xe09ac0, disco: 0xfdf0e0, halo: 0xe8a8e0, copas: 0x24163e, estrellas: 0.6,
};
/** El tema claro: la última hora de la noche, azul clara y con la luna todavía arriba. La noche pasa igual, y termina con el sol. */
export const CLARA: Hora = {
  cielo: [0xa4dcea, 0x66b0e0, 0x3f7eca, 0x2a559e], alta: 0x8cb8ea, baja: 0x3c5c80, luna: 0xe0f0ff, lunaFuerza: 1.35, relleno: 0xb8d0f4, rellenoFuerza: 0.6,
  bruma: 0x72b0d2, vapor: 0xc8eaf8, disco: 0xfffcf0, halo: 0xd4eeff, copas: 0x1f4468, estrellas: 0.45,
};
export const AMANECER: Hora = {
  cielo: [0xffdc8a, 0xffac80, 0xac94d2, 0x4d80cc], alta: 0xd2cfe0, baja: 0x86694e, luna: 0xffd28a, lunaFuerza: 1.6, relleno: 0xfff0dc, rellenoFuerza: 0.8,
  bruma: 0xf0a27e, vapor: 0xffd9a8, disco: 0xfff6df, halo: 0xfff0d0, copas: 0x5e5474, estrellas: 0,
};

/* ------------------------------------------------------------------- el cielo */

const CIELO_V = /* glsl */ `
varying vec3 vD;
void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** De qué color es el cielo hacia `d`. El agua lo usa para saber qué refleja. */
export const CIELO_GLSL = /* glsl */ `
uniform vec3 c0, c1, c2, c3, uHalo, uDirSol, uLunaEn;
uniform float uSol, uLunaVa, uRadio;
vec3 cieloEn(vec3 d, float nubes) {
  float k = clamp(d.y / 0.36, 0.0, 1.0);
  vec3 col = mix(c0, c1, smoothstep(0.0, 0.26, k));
  col = mix(col, c2, smoothstep(0.16, 0.6, k));
  col = mix(col, c3, smoothstep(0.45, 1.0, k));
  float cerca = 2.0 - 2.0 * dot(d, uLunaEn);
  if (uFino < 0.5) {
    // En un equipo justo, el resplandor de la luna y el del sol salen de una división.
    col += uHalo * uLunaVa * 0.3 * uRadio * uRadio / (uRadio * uRadio * 0.5 + max(0.0, cerca));
    if (uSol > 0.001) {
      float s = 2.0 - 2.0 * dot(d, uDirSol);
      col = mix(col + vec3(1.0, 0.62, 0.26) * uSol * 0.03 / (0.04 + s), vec3(1.0, 0.93, 0.7), uSol * (1.0 - smoothstep(0.0165, 0.019, s)));
    }
    return col;
  }
  float a = sqrt(max(0.0, cerca));
  float halo = (0.42 * exp(-max(0.0, a - uRadio) / (uRadio * 0.32)) + 0.2 * exp(-a / (uRadio * 2.6))) * uLunaVa;
  col += uHalo * halo * (1.0 + nubes * 0.6);
  col = mix(col, uHalo * (0.1 + halo * 1.2) + col * 0.8, nubes * 0.42 * (uLunaVa * 0.75 + 0.25));
  if (uSol > 0.001) {
    float b = sqrt(max(0.0, 2.0 - 2.0 * dot(d, uDirSol)));
    col += vec3(1.0, 0.62, 0.26) * uSol * (0.8 * exp(-b / 0.17) + 0.45 * exp(-b / 0.55));
    col = mix(col, vec3(1.0, 0.93, 0.7), uSol * (1.0 - smoothstep(0.128, 0.138, b)));
  }
  return col;
}`;
const CIELO_F = /* glsl */ `
${COMUNES}
${CIELO_GLSL}
varying vec3 vD;
void main() {
  vec3 d = normalize(vD);
  vec2 p = d.xy / max(0.2, -d.z);
  float nube = 0.0;
  if (uFino > 0.5) {
    // Nubes finas y largas que pasan despacio: se prenden cerca de la luna.
    float n = texture2D(uRuido, vec2(p.x * 0.75 + uT * 0.0035, p.y * 3.2)).r * 0.65 + texture2D(uRuido, vec2(p.x * 1.9 - uT * 0.005, p.y * 7.0 + 0.3)).r * 0.35;
    nube = smoothstep(0.5, 0.74, n) * smoothstep(0.02, 0.1, d.y);
  }
  vec3 col = cieloEn(d, nube);
  // Un grano que no se ve: sin él, el degradado sale a franjas.
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  ${AL_FINAL}
}`;

const LUNA_V = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LUNA_F = /* glsl */ `
varying vec2 vP;
uniform vec3 uDisco, uHalo;
uniform float uLunaVa;
void main() {
  float r = length(vP), aa = fwidth(r) * 1.2;
  float borde = 1.0 - smoothstep(1.0 - aa, 1.0, r);
  if (uFino < 0.5) {
    // Dos manchas alcanzan para reconocerla.
    vec2 m1 = (vP - vec2(-0.32, 0.25)) * vec2(0.8, 1.0), m2 = vP - vec2(0.32, 0.22);
    gl_FragColor = vec4(uDisco * (0.96 - 0.16 * max(1.0 - smoothstep(0.05, 0.2, dot(m1, m1)), 1.0 - smoothstep(0.03, 0.1, dot(m2, m2)))), borde * uLunaVa);
    ${AL_FINAL}
    return;
  }
  // Los mares, como los conoce cualquiera: grandes arriba a la izquierda y sueltos a la derecha.
  vec2 q = vP + (texture2D(uRuido, vP * 0.35 + 0.2).rg - 0.5) * 0.35;
  float mar = 0.0;
  mar = max(mar, 1.0 - smoothstep(0.22, 0.42, length((q - vec2(-0.34, 0.3)) * vec2(0.85, 1.0))));
  mar = max(mar, 1.0 - smoothstep(0.12, 0.27, length(q - vec2(0.2, 0.36))));
  mar = max(mar, 1.0 - smoothstep(0.1, 0.25, length(q - vec2(0.42, 0.1))));
  mar = max(mar, 0.85 * (1.0 - smoothstep(0.16, 0.4, length((q - vec2(-0.5, -0.12)) * vec2(1.0, 0.7)))));
  mar = max(mar, 0.7 * (1.0 - smoothstep(0.08, 0.2, length(q - vec2(-0.16, -0.36)))));
  float grano = texture2D(uRuido, vP * 0.8 + 0.4).a;
  float rayo = 1.0 - smoothstep(0.02, 0.3, length(vP - vec2(0.12, -0.68)));
  float luz = 0.8 + 0.2 * sqrt(max(0.0, 1.0 - r * r));
  vec3 col = uDisco * luz * (1.0 - 0.3 * mar - 0.1 * smoothstep(0.45, 0.75, grano)) + 0.12 * rayo;
  col = mix(col, uDisco * mix(vec3(0.62), uHalo, 0.5), mar * 0.42);
  gl_FragColor = vec4(col, borde * uLunaVa);
  ${AL_FINAL}
}`;

const ESTRELLAS_V = /* glsl */ `
attribute vec3 dato;
varying float vA;
void main() {
  vA = dato.x * (0.55 + 0.45 * sin(uT * dato.y + dato.z));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = 1.2 + dato.x * 2.6;
}`;
const ESTRELLAS_F = /* glsl */ `
varying float vA;
uniform float uVe;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * vA * uVe * (1.0 - smoothstep(0.2, 1.0, r)), 1.0);
}`;

/* -------------------------------------------------------------------- el aire */

const VAPOR_V = /* glsl */ `
attribute vec4 franja;
varying vec2 vP;
varying vec4 vFranja;
varying float vX;
void main() {
  vP = uv;
  vFranja = franja;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vX = wp.x / uK;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const VAPOR_F = /* glsl */ `
varying vec2 vP;
varying vec4 vFranja;
varying float vX;
uniform vec3 uVapor;
void main() {
  // Dos ruidos que se cruzan: el vapor se abre y se cierra solo.
  float a = texture2D(uRuido, vec2(vX * vFranja.x + uT * vFranja.y, vP.y * 0.32 + vFranja.z)).r;
  float b = uFino < 0.5 ? a : texture2D(uRuido, vec2(vX * vFranja.x * 2.3 - uT * vFranja.y * 1.7, vP.y * 0.6 + vFranja.z * 2.0)).r;
  float alto = smoothstep(0.0, 0.16, vP.y) * pow(1.0 - vP.y, 1.6);
  float lado = smoothstep(0.0, 0.12, vP.x) * smoothstep(1.0, 0.88, vP.x);
  float q = smoothstep(0.3, 0.8, a * 0.6 + b * 0.5) * alto * lado * vFranja.w;
  gl_FragColor = vec4(uVapor, q);
  ${AL_FINAL}
}`;

const RAYO_V = /* glsl */ `
varying vec2 vP;
varying float vQ;
attribute float cual;
void main() {
  vP = uv;
  vQ = 0.55 + 0.45 * sin(uT * (0.22 + 0.07 * cual) + cual * 2.1);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const RAYO_F = /* glsl */ `
varying vec2 vP;
varying float vQ;
uniform float uRayos;
void main() {
  float ancho = sin(vP.x * 3.14159);
  gl_FragColor = vec4(uLuna * ancho * ancho * pow(vP.y, 1.1) * (1.0 - smoothstep(0.75, 1.0, vP.y)) * vQ * uRayos, 1.0);
}`;

/* ------------------------------------------------------------------- las hojas */

const v1 = new Vector3(), v2 = new Vector3();

/** Una hoja de cuatro caras con su nervadura: sale de `o`, va hacia `d` y se dobla en la punta. */
function hoja(p: Pieza, o: readonly [number, number, number], d: Vector3, lado: Vector3, largo: number, ancho: number, color: number, cae: number, mece: number, liviana = false): void {
  const n = v1.crossVectors(lado, d).normalize();
  const en = (s: number, a: number, h: number): readonly [number, number, number] => [
    o[0] + d.x * largo * s + lado.x * ancho * a + n.x * h, o[1] + d.y * largo * s + lado.y * ancho * a + n.y * h - cae * s * s * largo, o[2] + d.z * largo * s + lado.z * ancho * a + n.z * h,
  ];
  const gira = (k: number): readonly [number, number, number] => {
    v2.copy(n).addScaledVector(lado, k).normalize();
    return [v2.x, v2.y, v2.z];
  };
  if (liviana) {
    // De lejos o en un equipo justo alcanza con dos caras: ancha cerca del tallo y de ahí en punta, para que no quede un rombo contra el cielo.
    const a = p.punto(en(0, 0, 0), gira(0), color, 0.6, 0), b = p.punto(en(0.3, -1, 0), gira(0.5), color, 1, mece * 0.4), c = p.punto(en(0.3, 1, 0), gira(-0.5), color, 1, mece * 0.5), d2 = p.punto(en(1, 0, 0), gira(0), color, 1.15, mece);
    p.tri(a, c, b);
    p.tri(b, c, d2);
    return;
  }
  const base = p.punto(en(0, 0, 0), gira(0), color, 0.55, 0), medio = p.punto(en(0.5, 0, 0), gira(0), color, 0.8, mece * 0.5);
  const izq = p.punto(en(0.42, -1, ancho * 0.35), gira(0.5), color, 1.05, mece * 0.5), der = p.punto(en(0.42, 1, ancho * 0.35), gira(-0.5), color, 1.05, mece * 0.5);
  const punta = p.punto(en(1, 0, 0), gira(0), color, 1.15, mece);
  p.tri(base, medio, izq);
  p.tri(base, der, medio);
  p.tri(izq, medio, punta);
  p.tri(medio, der, punta);
}

/** Un ramito: el tallo que sale hacia adelante y se dobla, con hojas a los dos lados y una en la punta. Con cientos se hace una copa. */
function geoRamito(liviano = false): BufferGeometry {
  // Con menos ramitos y menos hojas en cada uno, cada hoja es más larga: la copa se ve igual de llena.
  const p = new Pieza(), d = new Vector3(), l = new Vector3(), N = liviano ? 3 : 4, crece = liviano ? 1.4 : 1, anchas = liviano ? 1.05 : 1;
  const tallo = (s: number): readonly [number, number, number] => [0, s * 0.72 - 0.28 * s * s, 0.42 * s];
  for (let i = 0; i < N; i++) for (const lado of [-1, 1]) {
    const s = (i + (lado > 0 ? 0.55 : 0.1)) / N, h = hash(i * 2 + (lado > 0 ? 1 : 0), 3);
    d.set(lado * (0.95 - 0.25 * s), 0.5 - 0.35 * s, 0.35 + 0.3 * h).normalize();
    l.set(-lado * 0.4, 0.55, -0.6 * lado * (h - 0.4)).cross(d).cross(d).normalize();
    hoja(p, tallo(s), d, l, (0.42 + 0.2 * h - 0.1 * s) * crece, (0.115 + 0.03 * h) * anchas, 0xffffff, 0.3, 0.035, liviano);
  }
  d.set(0, 0.35, 0.9).normalize();
  hoja(p, tallo(1), d, l.set(1, 0, 0), 0.46 * crece, 0.12 * anchas, 0xffffff, 0.35, 0.05, liviano);
  return p.geometria();
}

/**
 * El patujú, la flor del oriente y de Bolivia: hojas largas como de plátano y, en algunas, la flor que cuelga en zigzag, roja,
 * amarilla y verde, los tres colores.
 */
function geoPatuju(conFlor: boolean, liviana = false): BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < (liviana ? 5 : 7); i++) {
    const a = i * 2.4 + 0.4, abre = 0.22 + 0.34 * hash(i, 41), alto = 1.5 + 0.55 * hash(i, 42), c = Math.cos(a), s = Math.sin(a), M = liviana ? 3 : 7;
    const eje = (t: number): readonly [number, number, number] => [c * abre * (t * 0.5 + 1.5 * t * t), alto * (1.22 * t - 0.5 * Math.pow(t, 3)), s * abre * (t * 0.5 + 1.5 * t * t)];
    let antes = -1;
    for (let j = 0; j <= M; j++) {
      const t = j / M, o = eje(t), q = Math.max(0, (t - 0.3) / 0.7), w = 0.012 + 0.2 * Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * q)) * (q > 0 ? 1 : 0), luz = 0.35 + 0.75 * t, mece = 0.05 * t * t;
      const izq = p.punto([o[0] - s * w, o[1] + w * 0.32, o[2] + c * w], [-s * 0.55 - c * 0.2, 0.8, c * 0.55 - s * 0.2], 0x5aa04c, luz, mece);
      p.punto(o, [-c * 0.4, 0.85, -s * 0.4], 0xa8cc6e, luz * 0.95, mece);
      p.punto([o[0] + s * w, o[1] + w * 0.32, o[2] - c * w], [s * 0.55 - c * 0.2, 0.8, -c * 0.55 - s * 0.2], 0x4c9148, luz, mece);
      if (antes >= 0) for (const k of [0, 1]) {
        p.tri(antes + k, izq + k, antes + k + 1);
        p.tri(antes + k + 1, izq + k, izq + k + 1);
      }
      antes = izq;
    }
  }
  if (conFlor) {
    const d = new Vector3(), l = new Vector3(), N = liviana ? 6 : 8;
    const tallo = (t: number): readonly [number, number, number] => [0.42 * Math.sin(t * 1.9), 1.62 * Math.min(1, t * 1.5) - 0.95 * Math.max(0, t - 0.52) * 2.1, 0.55 * t];
    p.tubo(Array.from({ length: liviana ? 5 : 10 }, (_, i, { length } = { length: liviana ? 5 : 10 }) => tallo(i / (length - 1))), liviana ? 3 : 4, () => 0.018, () => [0xc8402e, 1], (t) => 0.05 * t);
    for (let i = 0; i < N; i++) {
      const t = 0.55 + (0.45 * i) / (N - 1), o = tallo(t), lado = i % 2 ? 1 : -1, largo = 0.3 - 0.017 * i;
      d.set(lado * 0.85, 0.1, 0.35).normalize();
      l.set(0, 0.9, 0.5).normalize();
      hoja(p, o, d, l, largo, 0.052, 0xf0412c, -0.1, 0.05, liviana);
      // La punta amarilla con su filo verde.
      const punta: readonly [number, number, number] = [o[0] + d.x * largo * 0.62, o[1] + d.y * largo * 0.62 + 0.02, o[2] + d.z * largo * 0.62 + 0.012];
      hoja(p, punta, d, l, largo * 0.5, 0.034, 0xffcf3a, -0.1, 0.05, liviana);
      if (liviana) continue;
      hoja(p, [punta[0], punta[1] + 0.026, punta[2]], d, l, largo * 0.42, 0.014, 0x58b04a, -0.1, 0.05);
    }
  }
  return p.geometria();
}

/** Una palma del motacú: el nervio arqueado y las hojas finas a los dos lados, que cuelgan. */
function geoPalma(liviana = false): BufferGeometry {
  const p = new Pieza(), N = liviana ? 5 : 13, d = new Vector3(), l = new Vector3();
  const nervio = (s: number): readonly [number, number, number] => [s * 1.0 - 0.12 * s * s, 0.62 * s - 0.95 * s * s, 0];
  const linea = Array.from({ length: 6 }, (_, i) => nervio(i / 5));
  if (!liviana) p.tubo(linea, 3, (s) => 0.016 * (1 - 0.75 * s), () => [0xb9c48a, 0.8], (s) => 0.05 * s * s);
  for (let i = 1; i <= N; i++) for (const lado of [-1, 1]) {
    const s = 0.1 + (0.88 * i) / N, o = nervio(s), largo = 0.36 * Math.sin(Math.PI * Math.min(1, 0.18 + s * 0.8)) + 0.07;
    d.set(0.55, -0.42 - 0.3 * s, lado * 0.9).normalize();
    l.set(1, 0.3, -lado * 0.35).normalize();
    hoja(p, o, d, l, largo, liviana ? 0.058 : 0.021, 0xffffff, 0.35, 0.05 * s, liviana);
  }
  return p.geometria();
}

/** Un helecho: siete frondas dentadas en ronda, o cinco más simples. */
function geoHelecho(liviano = false): BufferGeometry {
  const p = new Pieza(), F = liviano ? 5 : 7;
  for (let i = 0; i < F; i++) {
    const a = (i / F) * Math.PI * 2 + hash(i, 21), alto = 0.75 + 0.35 * hash(i, 22), c = Math.cos(a), s = Math.sin(a), N = liviano ? 3 : 6;
    let antes = p.punto([0, 0, 0], [0, 1, 0], 0xffffff, 0.35);
    for (let j = 1; j <= N; j++) {
      const f = j / N, r = 0.85 * f, y = alto * (1.25 * f - 0.95 * f * f), w = 0.17 * Math.sin(Math.PI * (0.12 + 0.86 * f)) + 0.01;
      const centro = p.punto([c * r, y, s * r], [c * 0.3, 0.95, s * 0.3], 0xffffff, 0.45 + 0.6 * f, 0.04 * f);
      const atras = 0.07;
      const izq = p.punto([c * (r - atras) - s * w, y - 0.05, s * (r - atras) + c * w], [-s * 0.5, 0.85, c * 0.5], 0xffffff, 0.7 + 0.55 * f, 0.04 * f);
      const der = p.punto([c * (r - atras) + s * w, y - 0.05, s * (r - atras) - c * w], [s * 0.5, 0.85, -c * 0.5], 0xffffff, 0.7 + 0.55 * f, 0.04 * f);
      p.tri(antes, izq, centro);
      p.tri(antes, centro, der);
      antes = centro;
    }
  }
  return p.geometria();
}

/** Una mata de pasto: nueve hojas finas que se abren. */
function geoPasto(liviano = false): BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < (liviano ? 5 : 9); i++) {
    const a = hash(i, 31) * 6.28, r = 0.1 * hash(i, 32), alto = 0.55 + 0.45 * hash(i, 33), abre = 0.3 + 0.35 * hash(i, 34), c = Math.cos(a), s = Math.sin(a), w = 0.028;
    const n: readonly [number, number, number] = [c * 0.4, 0.8, s * 0.4];
    const a1 = p.punto([c * r - s * w, 0, s * r + c * w], n, 0xffffff, 0.4), a2 = p.punto([c * r + s * w, 0, s * r - c * w], n, 0xffffff, 0.4);
    const m1 = p.punto([c * (r + abre * 0.35) - s * w * 0.8, alto * 0.6, s * (r + abre * 0.35) + c * w * 0.8], n, 0xffffff, 0.85, 0.02), m2 = p.punto([c * (r + abre * 0.35) + s * w * 0.8, alto * 0.6, s * (r + abre * 0.35) - c * w * 0.8], n, 0xffffff, 0.85, 0.02);
    const q = p.punto([c * (r + abre), alto, s * (r + abre)], n, 0xffffff, 1.2, 0.05);
    if (liviano) {
      p.tri(a1, a2, q);
      continue;
    }
    p.tri(a1, a2, m1);
    p.tri(a2, m2, m1);
    p.tri(m1, m2, q);
  }
  return p.geometria();
}

/* -------------------------------------------------------------------- el monte */

const CORTEZA = 0x7a6757;
const HOJAS = [0x4f8a4a, 0x3d7547, 0x6a9a4a, 0x2f6446] as const;

const SILUETA_V = /* glsl */ `
varying float vCopa;
void main() { vCopa = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SILUETA_F = /* glsl */ `
${COMUNES}
varying float vCopa;
uniform vec3 uCopas;
void main() {
  gl_FragColor = vec4(mix(uBruma, uCopas, vCopa), 1.0);
  ${AL_FINAL}
}`;

/** Cada cuántos metros asoma una palmera en el monte del fondo. */
const PALMERA = 9;
type Punto3 = [x: number, y: number, z: number];
/** Lo que se dibuja hasta que le toca su forma: nada. */
const VACIA = new BufferGeometry();

export type Nivel = "alta" | "media" | "baja" | "minima";
/** Qué parte de las hojas se dibuja en cada calidad. */
const PARTE: Readonly<Record<Nivel, number>> = { alta: 1, media: 0.69, baja: 0.25, minima: 0.19 };

/** Lo que en un equipo justo no se dibuja: de lejos lo tapa el pasto, y son dos llamadas menos. */
const NO_VAN = new Set(["hojas secas", "helechos"]);

export interface Monte {
  /** Lo que el agua necesita del cielo para reflejarlo. */
  readonly delCielo: Readonly<Record<string, { value: unknown }>>;
  /** Pone la hora: `k` de 0 (la del tema) a 1 (el amanecer), `sol` cuánto salió y `fuerza` cuánta luz queda en los silencios. */
  hora(k: number, sol: number, fuerza: number): void;
  /** Dónde mira la cámara y dónde están la luna, con su radio en radianes, y el sol. */
  cielo(camara: readonly [number, number, number], luna: Vector3, radio: number, sol: Vector3): void;
  calidad(nivel: Nivel): void;
  /** Con `deAPoco`, arma un pedacito más de lo que falta. Dice si todavía queda algo. */
  seguir(): boolean;
}

/** Lo que se repite por cientos y se dibuja de una vez, con su lugar y su color. */
class Monton {
  readonly puestas: { m: Matrix4; color: Color; orden: number }[] = [];
  poner(p: readonly [number, number, number], q: Quaternion, escala: number | readonly [number, number, number], color: number, luz: number): void {
    const s = typeof escala === "number" ? new Vector3(escala, escala, escala) : new Vector3(...escala);
    this.puestas.push({ m: new Matrix4().compose(new Vector3(...p), q, s), color: new Color(color).multiplyScalar(luz), orden: hash(this.puestas.length, 971) });
  }
}

/**
 * Arma el monte para una pantalla de esa forma, adentro de `grupo`. Todo lo que crea queda en `B`. Con `deAPoco` vuelve con el cielo y el
 * vapor, y lo demás sale de a pedazos con `seguir`: entero de una vez, el primer cuadro del show se congelaba.
 */
export function armarMonte(grupo: Group, aspecto: number, K: number, tema: Tema, luces: Luces, B: Basura, deAPoco = false): Monte {
  const H = tema === "oscuro" ? NOCHE : CLARA;
  const parada = esParada(aspecto), abre = Math.tan(planosDe(aspecto).base.fov / 2);
  /** Hasta dónde se ve hacia un costado a esa distancia de la cámara, en metros. */
  const seVe = (D: number): number => abre * aspecto * D;
  const zDe = (D: number): number => CAMARA - D;
  /** El primer lugar seco hacia ese lado, a esa profundidad. */
  const seco = (x: number, z: number, aire = 0.5): number => (z < -9.4 - aire ? x : Math.sign(x || 1) * Math.max(Math.abs(x), orillaDe(aspecto, z) + aire));
  const eul = new Euler(), hacia = new Vector3(), frente = new Vector3(0, 0, 1);
  const giro = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromEuler(eul.set(x, y, z, "YXZ"));
  /** Lo que queda quieto. En metros: lo pasa a unidades del 3D. */
  const poner = (nombre: string, geo: BufferGeometry, mat: ShaderMaterial, orden: number, enMetros = true): Mesh => {
    if (enMetros) geo.scale(K, K, K);
    const m = new Mesh(B.add(geo), mat);
    m.name = nombre;
    m.frustumCulled = false;
    m.renderOrder = orden;
    grupo.add(m);
    return m;
  };

  /* ----- el cielo */
  const RC = 520 * K;
  const c = [0, 1, 2, 3].map(() => ({ value: new Color() })) as [{ value: Color }, { value: Color }, { value: Color }, { value: Color }];
  const uDisco = { value: new Color(H.disco) }, uHalo = { value: new Color(H.halo) }, uLunaEn = { value: new Vector3(0, 0.1, -1) }, uDirSol = { value: new Vector3(0, 0, -1) }, uSol = { value: 0 }, uLunaVa = { value: 1 }, uRadio = { value: 0.1 };
  const delCielo = { c0: c[0], c1: c[1], c2: c[2], c3: c[3], uDisco, uHalo, uLunaEn, uDirSol, uSol, uLunaVa, uRadio, uCopas: { value: new Color(H.copas) } };
  const uCopas = delCielo.uCopas;
  const domo = poner("cielo", new SphereGeometry(RC, 16, 10), B.add(new ShaderMaterial({
    uniforms: { ...luces, ...delCielo }, vertexShader: CIELO_V, fragmentShader: CIELO_F, side: BackSide, depthWrite: false,
    // Va al final de lo sólido: el agua y los árboles tapan la mitad, y esa parte no se calcula.
  })), 20, false);
  const uVe = { value: 1 };
  {
    const pos: number[] = [], dato: number[] = [];
    for (let i = 0; i < 280; i++) {
      const az = (hash(i, 1) - 0.5) * 2.6, el = 0.03 + 0.5 * Math.pow(hash(i, 2), 1.2), brilla = Math.pow(hash(i, 3), 3);
      pos.push(Math.sin(az) * Math.cos(el) * RC * 0.97, Math.sin(el) * RC * 0.97, -Math.cos(az) * Math.cos(el) * RC * 0.97);
      dato.push(0.22 + 0.78 * brilla, 0.6 + 1.6 * hash(i, 4), 6.28 * hash(i, 5));
    }
    const geo = B.add(new BufferGeometry());
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("dato", new Float32BufferAttribute(dato, 3));
    const puntos = new Points(geo, B.add(materialDeAire(luces, { uVe }, ESTRELLAS_V, ESTRELLAS_F, true)));
    puntos.frustumCulled = false;
    puntos.renderOrder = -19;
    domo.add(puntos);
  }
  const luna = new Mesh(B.add(new PlaneGeometry(2.04, 2.04)), B.add(materialDeAire(luces, { uDisco, uHalo, uLunaVa }, LUNA_V, LUNA_F, false)));
  luna.name = "luna";
  luna.renderOrder = -18;
  luna.frustumCulled = false;
  domo.add(luna);

  /* ----- el aire: el vapor que cruza bajo y la luz de la luna entre las copas */
  const uVapor = { value: new Color(H.vapor) };
  let vapor: Mesh;
  {
    const pos: number[] = [], uv: number[] = [], franja: number[] = [], idx: number[] = [];
    // De atrás para adelante. Cada franja: cuánto se estira, qué tan rápido pasa, dónde empieza y cuánto tapa.
    for (const [D, alto, ancho, vel, fase, tapa] of [[41, 7, 0.02, 0.006, 0.1, 0.75], [33, 5, 0.026, 0.008, 0.45, 0.7], [26.4, 2.0, 0.036, 0.011, 0.7, 0.5], [21.5, 1.0, 0.05, 0.014, 0.25, 0.26], [15.2, 0.6, 0.07, 0.018, 0.9, 0.1]] as const) {
      const w = seVe(D) * 1.9, b = pos.length / 3;
      pos.push(-w, 0.02, zDe(D), w, 0.02, zDe(D), w, alto, zDe(D), -w, alto, zDe(D));
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) franja.push(ancho, vel, fase, tapa);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geo.setAttribute("franja", new Float32BufferAttribute(franja, 4));
    geo.setIndex(idx);
    vapor = poner("vapor", geo, B.add(materialDeAire(luces, { uVapor }, VAPOR_V, VAPOR_F, false)), 2);
  }
  const uRayos = { value: 0.1 };
  let rayos: Mesh;
  {
    const pos: number[] = [], uv: number[] = [], cual: number[] = [], idx: number[] = [];
    [[-0.62, 1.1], [-0.36, 0.7], [0.3, 0.9], [0.56, 1.3], [0.78, 0.8]].forEach(([en = 0, ancho = 1], i) => {
      const D = 24 + i * 0.8, x = seVe(D) * en, sale = x * 0.52, b = pos.length / 3;
      pos.push(x - ancho, 0, zDe(D), x + ancho, 0, zDe(D), sale + ancho * 0.5, 9.5, zDe(D), sale - ancho * 0.5, 9.5, zDe(D));
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let k = 0; k < 4; k++) cual.push(i);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geo.setAttribute("cual", new Float32BufferAttribute(cual, 1));
    geo.setIndex(idx);
    rayos = poner("rayos", geo, B.add(materialDeAire(luces, { uRayos }, RAYO_V, RAYO_F, true)), 1);
  }

  /** Lo que se repite por cientos, a medida que se arma, y con qué calidad se dibuja. */
  const montones: { i: Instancias; total: number; fina: BufferGeometry | null; hechas: () => BufferGeometry; gruesa: (() => BufferGeometry) | null; hecha?: BufferGeometry }[] = [];
  let ahora: Nivel = "alta", troncos: { malla: Mesh; moldear: (liviana: boolean) => BufferGeometry; hechas: [BufferGeometry | null, BufferGeometry | null] } | null = null;
  const esJusto = (): boolean => ahora === "baja" || ahora === "minima";
  /** Cada cosa con las caras y la cantidad que le tocan ahora. Lo que no se usa no se moldea. */
  const ajustar = (): void => {
    const j = esJusto();
    for (const m of montones) {
      // El motacú no se ralea tanto: le faltarían palmas y dejaría de serlo. Lo que crece bajo en la orilla, en un equipo justo, no va.
      const parte = m.i.malla.name === "motacú" ? Math.max(0.5, PARTE[ahora]) : j && NO_VAN.has(m.i.malla.name) ? 0 : PARTE[ahora];
      m.i.usar(Math.round(m.total * parte));
      m.i.malla.geometry = j && m.gruesa ? (m.hecha ??= B.add(m.gruesa())) : (m.fina ??= B.add(m.hechas()));
    }
    if (troncos) troncos.malla.geometry = troncos.hechas[j ? 1 : 0] ??= B.add(troncos.moldear(j));
  };

  const pasos = (function* (): Generator<void, void> {
  /* ----- la orilla: de donde termina el agua para afuera, la tierra sube despacio y se llena de pasto */
  {
    const p = new Pieza(), M = 44, pasos = [[-0.5, -0.12], [0, 0.0], [0.35, 0.1], [1.2, 0.26], [4, 0.5], [16, 0.9], [90, 1.2]] as const;
    let antes = -1;
    for (let i = 0; i <= M; i++) {
      // Media vuelta: de la derecha de la sala, por atrás, a la izquierda.
      const a = (Math.PI * i) / M, zz = 24 - 32.5 * Math.pow(Math.sin(a), 0.7), lado = Math.cos(a), atras = suave((-4 - zz) / 5), x0 = lado * orillaDe(aspecto, Math.max(-8.55, zz)) * (zz < 7 ? 1 : 1 + 0.02 * (zz - 7));
      const nx = Math.sign(lado || 1) * (1 - atras) + lado * 0.6 * atras, nz = -atras, primero = p.punto([0, 0, 0], [0, 1, 0], 0);
      pasos.forEach(([sale, y], k) => {
        const h = hash(i * 7 + k, 661), s = sale + (k > 1 ? 0.5 * (h - 0.5) * Math.min(1, sale) : 0), pasto = k > 2 ? 0.55 + 0.45 * h : 0.2 * h;
        p.punto([x0 + nx * s, y + (k > 2 ? 0.12 * h : 0), Math.max(-8.6, zz) + nz * s], [-nx * 0.35, 1, -nz * 0.35], entreColores(0x4a3626, entreColores(0x3f6b3a, 0x5d8a44, h), pasto), k === 0 ? 0.2 : 0.34 + 0.26 * h);
      });
      if (antes >= 0) for (let k = 1; k < pasos.length; k++) {
        p.tri(antes + k, antes + k + 1, primero + k);
        p.tri(primero + k, antes + k + 1, primero + k + 1);
      }
      antes = primero;
    }
    poner("orilla", p.geometria(), B.add(materialDelMonte(luces, { borde: 0.4, dosCaras: true })), -7);
  }
  yield;

  /* ----- el fondo: dos cortinas de monte, la de atrás más clara. El color de cada punto dice cuánto es copa y cuánto es bruma. */
  const matSilueta = B.add(new ShaderMaterial({ uniforms: { ...luces, uCopas }, vertexShader: SILUETA_V, fragmentShader: SILUETA_F, vertexColors: true }));
  const cortina = (D: number, semilla: number, alto: number, copa: number): void => {
    const ancho = seVe(D) * 2.2, cols = Math.min(760, Math.max(160, Math.round(ancho * 7))), paso = 1.15, p = new Pieza(), z = zDe(D), tono = new Color(copa, copa, copa);
    // El oriente es llano: una fila pareja de copas redondas y chicas, sin una loma. En el medio, atrás del ave, apenas más bajas.
    const llano = (x: number): number => alto * (0.6 + 0.07 * suave(Math.abs(x) / (Math.max(24, seVe(D)) * 1.1)));
    const alturaEn = (x: number): number => {
      const k = Math.floor(x / paso);
      let y = 0;
      for (let j = k - 2; j <= k + 2; j++) {
        const q = (x - (j + 0.25 + 0.5 * hash(j, semilla + 2)) * paso) / (0.78 + 0.3 * hash(j, semilla + 3));
        if (Math.abs(q) < 1) y = Math.max(y, 0.25 * hash(j, semilla) + 0.5 * Math.sqrt(1 - q * q));
      }
      return llano(x) + y;
    };
    for (let i = 0; i <= cols; i++) {
      const x = -ancho + (2 * ancho * i) / cols, a = p.punto([x, 0, z], [0, 0, 1], 0x000000);
      p.punto([x, alturaEn(x) + 0.1 * (hash(i, semilla + 4) - 0.5), z], [0, 0, 1], tono);
      if (i) {
        p.tri(a - 2, a, a - 1);
        p.tri(a - 1, a, a + 1);
      }
    }
    // Cada tanto asoma una palmera: es lo que dice que allá atrás hay monte y no cerros.
    for (let j = Math.ceil(-ancho / PALMERA); j < ancho / PALMERA; j++) {
      const x = (j + 0.15 + 0.7 * hash(j, semilla + 5)) * PALMERA, dobla = 0.5 * (hash(j, semilla + 6) - 0.5), y0 = llano(x), y1 = y0 + 1.35 + 0.7 * hash(j, semilla + 7), arriba: Punto3 = [x + dobla, y1, z];
      p.tri(p.punto([x - 0.07, y0, z], [0, 0, 1], tono), p.punto([x + 0.07, y0, z], [0, 0, 1], tono), p.punto(arriba, [0, 0, 1], tono));
      for (let h = 0; h < 7; h++) {
        // Cada hoja sale del copete y se le cae la punta.
        const an = -0.35 + (Math.PI + 0.7) * (h / 6), r = 0.62 + 0.2 * hash(j * 7 + h, semilla + 8), mx = arriba[0] + Math.cos(an) * r * 0.6, my = y1 + Math.sin(an) * r * 0.6 + 0.1;
        const c = p.punto(arriba, [0, 0, 1], tono), m1 = p.punto([mx - 0.07 * Math.sin(an), my + 0.07 * Math.cos(an), z], [0, 0, 1], tono), m2 = p.punto([mx + 0.07 * Math.sin(an), my - 0.07 * Math.cos(an), z], [0, 0, 1], tono);
        p.tri(c, m2, m1);
        p.tri(m1, m2, p.punto([arriba[0] + Math.cos(an) * r, y1 + Math.sin(an) * r * 0.75 - 0.12, z], [0, 0, 1], tono));
      }
    }
    poner("fondo", p.geometria(), matSilueta, -9);
  };
  cortina(60, 301, 6.9, 0.4);
  yield;
  cortina(44, 341, 5.0, 0.72);
  yield;

  /* ----- los árboles, los bejucos y el motacú */
  /** Los troncos, las ramas y los bejucos son todos tubos. Se anotan y se moldean juntos: enteros, o con menos vueltas y menos tramos. */
  const tubos: Parameters<Pieza["tubo"]>[] = [], madera = { tubo: (...a: Parameters<Pieza["tubo"]>): void => void tubos.push(a) };
  const patujus = new Monton(), flores = new Monton(), ramitos = new Monton(), palmas = new Monton(), helechos = new Monton(), pastos = new Monton(), secas = new Monton();
  /** El hueco de cielo que se deja en el medio, para la luna y la cabeza del ave: ahí arriba no cuelga nada. */
  const hueco = (D: number): number => D * Math.min(0.29, 0.72 * abre * aspecto);
  const tapaElCielo = (x: number, y: number, z: number, aire = 0): boolean => y > 2.6 && Math.abs(x) < hueco(CAMARA - z) + aire;
  /** Un racimo de hojas: ramitos por afuera de una bola, cada uno mirando para su lado. */
  const racimo = (x: number, y: number, z: number, r: number, cuantos: number, tamano: number, semilla: number, tono = 0): void => {
    for (let i = 0; i < cuantos; i++) {
      const a = 2.399963 * i + semilla, h = 1 - (2 * (i + 0.5)) / cuantos, w = Math.sqrt(1 - h * h);
      hacia.set(Math.cos(a) * w, h * 0.75, Math.sin(a) * w);
      const px = x + hacia.x * r, py = y + hacia.y * r * 0.8, pz = z + hacia.z * r * 0.8;
      if (tapaElCielo(px, py, pz)) continue;
      hacia.y += 0.25;
      hacia.z += 0.55;
      const q = new Quaternion().setFromUnitVectors(frente, hacia.normalize()).multiply(giro(0, 0, 6.28 * hash(i, semilla + 1)));
      ramitos.poner([px, py, pz], q, tamano * (0.75 + 0.5 * hash(i, semilla + 2)), HOJAS[Math.floor(hash(i, semilla + 3) * 3.99)] ?? HOJAS[0], (0.62 + 0.34 * (h * 0.5 + 0.5) + 0.12 * hash(i, semilla + 4)) * (1 - tono));
    }
  };
  const pintaCorteza = (semilla: number) => (s: number, ang: number): readonly [number, number] => {
    const v = hash(Math.round(ang * 9), semilla), musgo = Math.max(0, Math.cos(ang - 2.2)) * Math.max(0, 1 - s * 2.4);
    return [entreColores(CORTEZA, 0x5c7a3e, musgo * 0.7), 0.62 + 0.42 * v];
  };
  const arbol = (x: number, z: number, alto: number, r: number, semilla: number, copas: number, hojas: number, tamano: number): void => {
    // Un árbol pelado adentro del claro taparía la luna: se corre para afuera.
    const libre = hueco(CAMARA - z) + 0.7;
    if (Math.abs(x) < libre) x = Math.sign(x || 1) * (libre + 0.8 * hash(semilla, 403));
    x = seco(x, z, 0.35 + r);
    const inclina = (hash(semilla, 401) - 0.5) * 1.1, curva = (hash(semilla, 402) - 0.5) * 0.9;
    const en = (s: number): readonly [number, number, number] => [x + inclina * s + curva * Math.sin(Math.PI * s), alto * s - 0.12, z];
    madera.tubo(Array.from({ length: 9 }, (_, i) => en(Math.pow(i / 8, 1.35))), z > -16 ? 12 : 7, (s, ang) => {
      const y = Math.pow(s, 1.35) * alto;
      // Las raíces como aletas de los árboles grandes del monte, y los surcos de la corteza.
      const aletas = Math.exp(-y / 0.55) * (0.55 + 0.75 * Math.max(0, Math.cos(5 * ang + semilla)));
      return r * (1 - 0.5 * s) * (1 + aletas + 0.05 * Math.sin(9 * ang + 3 * s + semilla));
    }, pintaCorteza(semilla));
    for (let i = 0; i < copas; i++) {
      const s = 0.52 + (0.46 * (i + 0.5)) / copas, a = 2.4 * i + semilla, de = en(s), largo = alto * (0.17 + 0.09 * hash(i, semilla + 5));
      const punta: readonly [number, number, number] = [de[0] + Math.cos(a) * largo * 1.25, de[1] + largo * (0.45 + 0.4 * hash(i, semilla + 6)), de[2] + Math.sin(a) * largo * 0.6];
      if (tapaElCielo(...punta, 0.3)) continue;
      const medio: readonly [number, number, number] = [(de[0] + punta[0]) / 2, de[1] + (punta[1] - de[1]) * 0.35, (de[2] + punta[2]) / 2];
      madera.tubo([de, medio, punta], 5, (q) => r * 0.34 * (1 - 0.75 * q), pintaCorteza(semilla + i));
      racimo(punta[0], punta[1], punta[2], alto * 0.145, hojas, tamano, semilla * 7 + i * 13);
    }
    racimo(...en(1), alto * 0.17, hojas, tamano, semilla * 7 + 97);
  };
  const bejuco = (a: readonly [number, number, number], b: readonly [number, number, number], cae: number, r: number, semilla: number): void => {
    const N = 14, linea = Array.from({ length: N + 1 }, (_, i): readonly [number, number, number] => {
      const s = i / N;
      return [a[0] + (b[0] - a[0]) * s + 0.07 * Math.sin(s * 9 + semilla), a[1] + (b[1] - a[1]) * s - cae * 4 * s * (1 - s), a[2] + (b[2] - a[2]) * s];
    });
    if (linea.some((q) => tapaElCielo(q[0], q[1], q[2]))) return;
    madera.tubo(linea, 4, () => r, () => [0x6a6a45, 0.75]);
    for (let i = 1; i < N; i++) {
      const p = linea[i] as readonly [number, number, number];
      if (hash(i, semilla) < 0.7) ramitos.poner(p, giro(0.5, hash(i, semilla + 1) * 6, hash(i, semilla + 2) * 6), 0.2 + 0.16 * hash(i, semilla + 3), HOJAS[i % 4] ?? HOJAS[0], 0.85);
    }
  };
  const motacu = (x: number, z: number, alto: number, largo: number, semilla: number): void => {
    const dobla = (hash(semilla, 501) - 0.5) * 0.5;
    const en = (s: number): readonly [number, number, number] => [x + dobla * s * s, alto * s - 0.1, z];
    // El tronco corto y grueso, con los restos de las hojas viejas en escalones.
    madera.tubo(Array.from({ length: 13 }, (_, i) => en(i / 12)), 9, (s, ang) => 0.2 * (1 + 0.14 * ((s * 12) % 2 > 1 ? 1 : -1) + 0.08 * Math.sin(5 * ang + s * 20)), (s, ang) => [0x7c6950, 0.6 + 0.4 * hash(Math.round(s * 12), Math.round(ang * 4) + semilla)]);
    const cima = en(1);
    for (let i = 0; i < 17; i++) {
      const s = i / 16, a = 2.399963 * i + semilla;
      const q = giro(0, a, 0).multiply(giro(0, 0, 1.05 - 1.15 * s + 0.12 * hash(i, semilla)));
      palmas.poner(cima, q, largo * (0.85 + 0.25 * hash(i, semilla + 1)), entreColores(0x4f8a42, 0x8a9a4a, s * 0.6), 0.72 + 0.3 * (1 - s));
    }
  };

  // Los grandes de los costados, parados en la orilla: enmarcan sin taparle el agua a nadie.
  const grueso = parada ? 0.72 : 1;
  for (const [i, [lado, D, en, alto, r]] of ([[-1, 17.2, 0.9, 11.5, 0.5], [1, 18.2, 0.92, 12.5, 0.56], [-1, 22.4, 0.84, 12, 0.42], [1, 23.6, 0.88, 11, 0.44], [-1, 13.6, 1.04, 11, 0.5], [1, 12.8, 1.06, 11, 0.5]] as const).entries()) {
    arbol(lado * seVe(D) * en, zDe(D), alto, r * grueso, 11 + i * 7, 6, 19, 1.02);
    if (i % 2) yield;
  }
  // Los de atrás, donde la bruma ya los aclara.
  for (let i = 0; i < 12; i++) {
    const D = 29.5 + 7 * hash(i, 601), lado = i % 2 ? 1 : -1, x = lado * seVe(D) * (0.4 + (0.95 * Math.floor(i / 2)) / 5 + 0.1 * hash(i, 602));
    arbol(x, zDe(D), 6.4 + 3 * hash(i, 603) + 2.2 * Math.min(1, Math.abs(x) / seVe(D)), 0.24, 101 + i * 7, 3, 11, 1.3);
    if (i % 4 === 3) yield;
  }
  // El motacú, la palmera del monte cruceño, contra el cielo claro de los dos lados de la luna.
  const chica = parada ? 0.62 : 1;
  const costado = (D: number, en: number): number => Math.max(seVe(D) * Math.abs(en), hueco(D) + 1.75 * chica) * Math.sign(en);
  motacu(seco(costado(26, 0.62), zDe(26)), zDe(26), 4.6, 3.0 * chica, 1);
  motacu(seco(costado(28.4, -0.5), zDe(28.4)), zDe(28.4), 5.4, 3.2 * chica, 2);
  motacu(costado(31, 0.68), zDe(31), 6.4, 3.4 * chica, 3);
  motacu(costado(33, -0.36), zDe(33), 5.0, 3.0 * chica, 4);
  motacu(seco(costado(21, -0.84), zDe(21)), zDe(21), 3.2, 2.9 * chica, 5);
  // Y los que asoman por arriba del monte del fondo.
  for (let i = 0; i < 6; i++) motacu(costado(39 + i, (i % 2 ? 1 : -1) * (0.3 + 0.3 * Math.floor(i / 2) + 0.12 * hash(i, 681))), zDe(39 + i), 6.4 + 1.8 * hash(i, 682), 2.7 * chica, 40 + i);
  // Un bibosi abrazado a un motacú, como se los ve en el oriente.
  {
    const z = zDe(28.4), x = seco(costado(28.4, -0.5), z);
    for (const fase of [0, 2.1, 4.2]) {
      const linea = Array.from({ length: 16 }, (_, i): readonly [number, number, number] => {
        const s = i / 15, a = fase + s * 5.2;
        return [x + Math.cos(a) * 0.27, s * 5 - 0.1, z + Math.sin(a) * 0.27];
      });
      madera.tubo(linea, 5, (s) => 0.13 - 0.05 * s, () => [0x9a8c78, 0.85]);
    }
    racimo(x - 0.7, 4.9, z, 1.0, 22, 0.8, 907);
    racimo(x + 0.75, 4.4, z, 0.8, 16, 0.75, 931);
  }
  yield;
  // Los bejucos: cuelgan de los grandes y cruzan de copa en copa por arriba.
  for (const lado of [-1, 1]) {
    const x = seco(lado * seVe(18) * 0.92, zDe(17.9)), z = zDe(17.9);
    bejuco([x, 8.4, z], [lado * Math.max(hueco(19.5) + 0.5, Math.abs(x) - seVe(18) * 0.3), 9.2, z - 1.5], 1.9, 0.05, lado > 0 ? 3 : 8);
    bejuco([x + lado * 2.2, 7.6, z], [x - lado * 0.4, 7.2, z + 0.3], 2.6, 0.04, lado > 0 ? 5 : 9);
    for (let i = 0; i < 3; i++) {
      const bx = x - lado * (0.9 + 1.0 * i), alto = 8.6 - 0.4 * i, hasta = 3.6 + 1.7 * hash(i, 611 + lado);
      bejuco([bx, alto, z - 0.4 * i], [bx + 0.25 * lado, hasta, z - 0.4 * i], 0, 0.032, 20 + i + lado * 3);
    }
  }
  // Lo que crece en la otra orilla, bajo, para que la cabeza del ave quede contra el cielo: patujú y matas.
  for (let i = 0; i < 17; i++) {
    const D = 28.6 + 2.4 * hash(i, 621), x = ((i + 0.5) / 17 - 0.5) * 2 * seVe(D) * 1.1;
    racimo(x, 0.35 + 0.2 * hash(i, 622), zDe(D), 0.7 + 0.4 * hash(i, 623), 13, 0.95, 700 + i * 11, 0.12);
  }
  for (let i = 0; i < 26; i++) {
    const cerca = i < 10, lado = i % 2 ? 1 : -1, D = cerca ? 13.6 + 10 * hash(i, 661) : 28 + 2 * hash(i, 661), z = zDe(D);
    const x = cerca ? seco(lado * seVe(D) * (0.86 + 0.16 * hash(i, 665)), z, 0.3) : ((i - 9.5) / 16 - 0.5) * 2 * seVe(D) * 1.1;
    (i % 3 === 0 || cerca ? flores : patujus).poner([x, 0.12, z], giro(0, (hash(i, 663) - 0.5) * 2.2, 0), (0.95 + 0.5 * hash(i, 662)) * (cerca ? 0.95 : 1.15), entreColores(0xffffff, 0xd8f0b8, hash(i, 664)), 0.92);
  }

  yield;

  /* ----- lo que crece en la orilla */
  for (let i = 0; i < 34; i++) {
    const lado = i % 2 ? 1 : -1, D = i < 22 ? 9.5 + 16 * hash(i, 631) : 27.8 + 2 * hash(i, 632), z = zDe(D);
    const x = i < 22 ? seco(0.01 * lado, z, 0.15 + 0.8 * hash(i, 633)) : lado * seVe(D) * hash(i, 634);
    helechos.poner([x, 0.1, z], giro(0, 6 * hash(i, 635), 0), 0.75 + 0.5 * hash(i, 636), entreColores(0x4f8f45, 0x7fae4e, hash(i, 637)), 0.95);
  }
  for (let i = 0; i < 300; i++) {
    // Los juncos entran un poco al agua, y afuera el pasto se va ralo.
    const lado = i % 2 ? 1 : -1, atras = i % 5 === 0, D = atras ? 27.4 + 1.6 * hash(i, 641) : 6 + 20 * hash(i, 641), z = zDe(D);
    const x = atras ? (hash(i, 642) - 0.5) * 2 * seVe(D) : lado * (orillaDe(aspecto, z) - 0.25 + 1.8 * Math.pow(hash(i, 642), 1.6)), alto = (atras ? 0.7 : 0.45) + 0.6 * hash(i, 644);
    pastos.poner([x, 0, z], giro(0, 6 * hash(i, 645), 0), [alto * 0.75, alto, alto * 0.75], entreColores(0x4c8045, 0x98a552, hash(i, 646)), 0.95);
  }
  for (let i = 0; i < 40; i++) {
    const D = 8 + 17 * hash(i, 652), z = zDe(D), x = seco(i % 2 ? 0.01 : -0.01, z, 0.3 + 1.6 * hash(i, 651));
    secas.poner([x, 0.2, z], giro(-1.5 + 0.25 * hash(i, 653), 6 * hash(i, 654), 0.2), 0.16 + 0.14 * hash(i, 655), entreColores(0xa86a35, 0x6a4a30, hash(i, 656)), 1);
  }

  yield;
  const moldear = (liviana: boolean): BufferGeometry => {
    const p = new Pieza();
    for (const [linea, lados, ...resto] of tubos) p.tubo(liviana ? linea.filter((_, i) => i % 2 === 0 || i === linea.length - 1) : linea, liviana ? Math.max(3, Math.round(lados * 0.45)) : lados, ...resto);
    const g = p.geometria();
    return g.scale(K, K, K);
  };
  {
    const j = esJusto(), g = B.add(moldear(j)), malla = poner("madera", g, B.add(materialDelMonte(luces, { borde: 1.0, veta: true })), -5, false);
    troncos = { malla, moldear, hechas: j ? [null, g] : [g, null] };
  }
  yield;
  const matHojas = B.add(materialDelMonte(luces, { borde: 1.5, dosCaras: true }));
  const matPasto = B.add(materialDelMonte(luces, { borde: 0.5, dosCaras: true, propia: 1.2 }));
  const geoSeca = (): BufferGeometry => {
    const p = new Pieza();
    hoja(p, [0, 0, 0], new Vector3(1, 0, 0), new Vector3(0, 1, 0), 1, 0.3, 0xffffff, 0, 0);
    return p.geometria();
  };
  for (const [nombre, m, hechas, mat, gruesa] of [
    ["ramitos", ramitos, () => geoRamito(), matHojas, () => geoRamito(true)], ["patujú", patujus, () => geoPatuju(false), matHojas, () => geoPatuju(false, true)], ["patujú en flor", flores, () => geoPatuju(true), matHojas, () => geoPatuju(true, true)],
    ["motacú", palmas, () => geoPalma(), matHojas, () => geoPalma(true)], ["helechos", helechos, () => geoHelecho(), matPasto, () => geoHelecho(true)], ["pasto", pastos, () => geoPasto(), matPasto, () => geoPasto(true)], ["hojas secas", secas, geoSeca, matPasto, null],
  ] as const) {
    // En una pantalla parada la luna va entre las ramas: se le abre un claro para que se la vea entera.
    const van = m === ramitos || m === palmas ? m.puestas.filter(({ m: { elements: q } }) => !tapaLaLuna(aspecto, q[12]!, q[13]!, q[14]!, 0.8 * Math.hypot(q[0]!, q[1]!, q[2]!))) : m.puestas;
    const inst = new Instancias(VACIA, mat, van.length, B);
    const aMundo = new Matrix4().makeScale(K, K, K), mm = new Matrix4();
    // En un orden repartido: si se dibujan menos, el monte se ralea parejo y no pierde un árbol entero.
    [...van].sort((a, b) => a.orden - b.orden).forEach((p, i) => {
      inst.ponerMatriz(i, mm.multiplyMatrices(aMundo, p.m));
      inst.malla.setColorAt(i, p.color);
    });
    inst.malla.name = nombre;
    inst.fin();
    inst.malla.renderOrder = m === ramitos || m === palmas ? -6 : -4;
    grupo.add(inst.malla);
    montones.push({ i: inst, total: m.puestas.length, fina: null, hechas, gruesa });
    ajustar();
    yield;
  }
  })();
  const seguir = (): boolean => !pasos.next().done;
  if (!deAPoco) while (seguir());

  /* ----- la hora */
  const PASO = 0.45, D0 = MADRUGADA;
  const cA = new Color(), cB = new Color(), dirNoche = new Vector3(0.28, 0.55, -0.78).normalize(), dirDia = new Vector3(0.04, 0.34, -0.94).normalize();
  const entre = (de: number, por0: number, a: number, k: number, en: Color, por = 1): Color => {
    // La noche pasa por el morado de la madrugada antes de llegar al día.
    return (k < PASO ? en.copy(cA.setHex(de)).lerp(cB.setHex(por0), k / PASO) : en.copy(cA.setHex(por0)).lerp(cB.setHex(a), (k - PASO) / (1 - PASO))).multiplyScalar(por);
  };
  return {
    delCielo,
    hora(k, sol, fuerza) {
      const A = AMANECER, cielo = 0.45 + 0.55 * fuerza;
      for (let i = 0; i < 4; i++) entre(H.cielo[i] as number, D0.cielo[i] as number, A.cielo[i] as number, k, (c[i] as { value: Color }).value, cielo);
      entre(H.alta, D0.alta, A.alta, k, luces.uCielo.value, 0.62 * fuerza);
      entre(H.baja, D0.baja, A.baja, k, luces.uPiso.value, 0.62 * fuerza);
      entre(H.luna, D0.luna, A.luna, k, luces.uLuna.value, (H.lunaFuerza + (A.lunaFuerza - H.lunaFuerza) * k) * fuerza);
      entre(H.relleno, D0.relleno, A.relleno, k, luces.uRelleno.value, (H.rellenoFuerza + (A.rellenoFuerza - H.rellenoFuerza) * k) * fuerza);
      entre(H.bruma, D0.bruma, A.bruma, k, luces.uBruma.value, cielo);
      entre(H.vapor, D0.vapor, A.vapor, k, uVapor.value, cielo);
      entre(H.copas, D0.copas, A.copas, k, uCopas.value, cielo);
      luces.uDirLuna.value.copy(dirNoche).lerp(dirDia, k).normalize();
      uSol.value = sol;
      uLunaVa.value = Math.max(0, 1 - 1.25 * k) * (0.7 + 0.3 * fuerza);
      uVe.value = H.estrellas * (1 - k) * fuerza;
      uRayos.value = 0.13 * fuerza;
    },
    cielo(camara, donde, radio, sol) {
      domo.position.set(camara[0], camara[1], camara[2]);
      uLunaEn.value.copy(donde);
      uDirSol.value.copy(sol);
      uRadio.value = radio;
      const lejos = RC * 0.96;
      luna.position.copy(donde).multiplyScalar(lejos);
      luna.quaternion.setFromUnitVectors(frente, hacia.copy(donde).negate());
      luna.scale.setScalar(Math.tan(radio) * lejos);
      luna.visible = uLunaVa.value > 0.01;
    },
    seguir,
    calidad(nivel) {
      ahora = nivel;
      ajustar();
      const justo = esJusto();
      luces.uFino.value = justo ? 0 : 1;
      rayos.visible = !justo;
      vapor.geometry.setDrawRange(justo ? 12 : 0, justo ? 6 : Infinity);
    },
  };
}
