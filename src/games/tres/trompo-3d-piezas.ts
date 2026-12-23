import {
  BackSide, type BufferGeometry, Color, DataTexture, InstancedBufferAttribute, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, type Material,
  MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2,
} from "three";
import { hash } from "./ids";

/**
 * El trompo de madera torneada del 3D: el perfil, la pintura y el material. La punta es de metal, el pie queda en madera con los
 * surcos donde se enrolla la piola, y del hombro para arriba va pintado con rayas de aguayo sobre el color de cada persona. La
 * tapa lleva un remolino: al girar, las rayas corren y el remolino da vueltas de verdad, porque lo que gira es la madera.
 *
 * Un trompo es una sola pieza con una sola textura hecha por cuentas, así que doscientos son un solo dibujo. Nada usa azar.
 */

/** El perfil: el radio, la altura sobre la punta y su lugar en la pintura (de 0, la punta, a 1, el botón), para un trompo de radio 1. */
const PERFIL: readonly (readonly [r: number, y: number, v: number])[] = [
  [0, 0, 0], [0.055, 0.12, 0.03], [0.085, 0.36, 0.09],
  [0.13, 0.37, 0.1], [0.2, 0.46, 0.14], [0.36, 0.64, 0.21], [0.55, 0.86, 0.29],
  [0.72, 1.07, 0.38], [0.86, 1.28, 0.48], [0.96, 1.48, 0.58], [1, 1.64, 0.66], [0.985, 1.76, 0.72],
  [0.9, 1.86, 0.78], [0.7, 1.94, 0.85], [0.42, 1.99, 0.92], [0.2, 2.01, 0.955],
  [0.17, 2.05, 0.965], [0.21, 2.11, 0.975], [0.17, 2.17, 0.99], [0, 2.19, 1],
];
/** Los puntos que alcanzan con muchos trompos, o en un equipo justo. */
const PERFIL_LIVIANO = [0, 2, 3, 5, 7, 8, 9, 10, 12, 14, 16, 18, 19];
/** Hasta dónde llega el metal de la punta en la pintura, y dónde empieza la tapa. */
const V_METAL = 0.095, V_PINTADO = 0.31, V_TAPA = 0.79, V_BOTON = 0.96;

/**
 * Lo más abajo que llega el cuerpo de un trompo inclinado `inc` radianes sobre su púa, con la púa en 0. `ancho` y `alto` son lo que
 * mide cada unidad del perfil. Con él derecho es 0, y dado vuelta es negativo: lo que hay que levantarlo para que no se entierre.
 */
export function masBajo(inc: number, ancho: number, alto: number): number {
  const c = Math.cos(inc), s = Math.abs(Math.sin(inc));
  return Math.min(...PERFIL.map(([r, y]) => y * alto * c - r * ancho * s));
}

/** La forma de un trompo, con la punta en el piso y mirando para arriba. Con `borde` crece ese tanto hacia afuera: es el contorno. */
export function geoTrompo(liviano: boolean, borde = 0): BufferGeometry {
  const puntos = liviano ? PERFIL_LIVIANO.map((i) => PERFIL[i] as (typeof PERFIL)[number]) : PERFIL;
  const vueltas = liviano ? 12 : 26;
  const geo = new LatheGeometry(puntos.map(([r, y]) => new Vector2(r, y)), vueltas);
  const uv = geo.getAttribute("uv"), pos = geo.getAttribute("position"), nor = geo.getAttribute("normal");
  for (let i = 0; i <= vueltas; i++) puntos.forEach(([, , v], j) => uv.setY(i * puntos.length + j, v));
  if (borde) for (let i = 0; i < pos.count; i++) {
    // La punta no crece hacia abajo: quedaría enterrada.
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * borde, Math.max(0, pos.getY(i) + nor.getY(i) * borde), pos.getZ(i) + nor.getZ(i) * borde);
  }
  return geo;
}

/* ============================================================================ la pintura */

/** Las maneras de pintar un trompo: cuál le toca a cada uno sale de su número. */
export const PINTAS = 4;
const ANCHO = 128, ALTO = 256;
/** Lo que se repite de cada pinta a sus dos lados: así, en la costura, nunca se mezcla con la de otro trompo, ni de lejos. */
export const PINTA_DE_ANCHO = ANCHO, MARGEN = 16;
const CELDA = ANCHO + 2 * MARGEN;
type Rgb = readonly [number, number, number];
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const CREMA = rgb(0xfff2d8), TINTA = rgb(0x2a1424), AMBAR = rgb(0xff9a4a), FUCSIA = rgb(0xe5308f), VERDE = rgb(0x0fa58f), NARANJA = rgb(0xff7a1a), LILA = rgb(0x7a52e0);
const METAL = rgb(0xc9ced8), METAL_SOMBRA = rgb(0x7d8494), MADERA = rgb(0xd9a062), MADERA_VETA = rgb(0xa86c36);

/** Lo que va en un punto de la pintura: su color y cuánto toma del color de la persona, de 0 a 1. */
interface Punto {
  c: Rgb;
  tinte: number;
}
const fijo = (c: Rgb): Punto => ({ c, tinte: 0 });
const suyo = (luz: number): Punto => ({ c: [255 * luz, 255 * luz, 255 * luz], tinte: 1 });
const entre = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Un triángulo que sube y baja `n` veces en la vuelta, de 0 a 1. */
const sierra = (u: number, n: number): number => Math.abs(((u * n) % 1) * 2 - 1);

/** La banda ancha del medio, distinta en cada pinta. `b` va de 0 a 1 de abajo hacia arriba. */
function banda(pinta: number, u: number, b: number): Punto {
  const lejos = Math.abs(b - 0.5) * 2;
  if (pinta === 0) {
    // Rombos con el corazón de otro color, como los del aguayo.
    const d = lejos + sierra(u, 8);
    return d < 0.34 ? fijo(AMBAR) : d < 0.62 ? fijo(TINTA) : d < 0.95 ? fijo(CREMA) : suyo(0.92);
  }
  if (pinta === 1) {
    // El zigzag de dos hilos.
    const d = b - 0.18 - 0.5 * sierra(u, 9);
    return d > 0 && d < 0.17 ? fijo(CREMA) : d >= 0.17 && d < 0.3 ? fijo(TINTA) : suyo(0.95);
  }
  if (pinta === 2) {
    // Las listas que suben torcidas: al girar, trepan.
    const f = (((u * 8 + b * 0.9) % 1) + 1) % 1;
    return f < 0.3 ? fijo(CREMA) : f < 0.4 ? fijo(TINTA) : suyo(0.95);
  }
  // Los escalones de la cruz andina.
  const paso = Math.floor(sierra(u, 6) * 4) / 4;
  return b > paso * 0.8 + 0.12 ? (b < paso * 0.8 + 0.24 ? fijo(TINTA) : fijo(CREMA)) : suyo(0.95);
}

/** Las rayas finas de arriba y de abajo de la banda, en el orden en que se cruzan. */
const HILOS: readonly (readonly Rgb[])[] = [[FUCSIA, CREMA, VERDE], [AMBAR, TINTA, NARANJA], [VERDE, AMBAR, LILA], [NARANJA, CREMA, FUCSIA]];

/** Lo que va pintado en un punto del trompo: `u` es la vuelta y `v` la altura, las dos de 0 a 1. */
export function pinturaEn(pinta: number, u: number, v: number): Punto {
  if (v < V_METAL) return fijo(entre(METAL_SOMBRA, METAL, 0.5 + 0.5 * Math.cos((u - 0.2) * Math.PI * 4)));
  if (v < V_PINTADO) {
    // La madera a la vista: la veta y, cada tanto, el surco que deja el torno, donde agarra la piola.
    const surco = ((v - V_METAL) * 48) % 1;
    const veta = 0.32 * Math.sin(u * 44 + 5 * Math.sin(v * 38)) + 0.2 * Math.sin(u * 97 + v * 60);
    return fijo(entre(MADERA, MADERA_VETA, Math.max(0, Math.min(1, (surco < 0.3 ? 0.85 : 0.18) + veta * 0.5))));
  }
  if (v < V_TAPA) {
    const h = (v - V_PINTADO) / (V_TAPA - V_PINTADO), hilos = HILOS[pinta] as readonly Rgb[];
    if (h < 0.05 || (h > 0.94 && h < 0.97)) return fijo(TINTA);
    if (h < 0.14) return fijo(hilos[0] as Rgb);
    if (h < 0.18) return fijo(hilos[1] as Rgb);
    if (h < 0.3) return suyo(1);
    if (h < 0.33 || (h > 0.65 && h < 0.68)) return fijo(CREMA);
    if (h < 0.65) return banda(pinta, u, (h - 0.33) / 0.32);
    if (h < 0.8) return suyo(1);
    if (h < 0.85) return fijo(hilos[1] as Rgb);
    return fijo(hilos[2] as Rgb);
  }
  if (v < V_BOTON) {
    // El remolino de la tapa: cuatro brazos que se abren hacia el borde.
    const r = 1 - (v - V_TAPA) / (V_BOTON - V_TAPA), f = (((u * 4 + r * 0.8) % 1) + 1) % 1;
    if (r > 0.93) return fijo(TINTA);
    return f < 0.42 ? fijo(CREMA) : f < 0.5 ? fijo(TINTA) : suyo(1);
  }
  // El botón es de madera: el dorado es de quien gana y de nadie más.
  return fijo(v < V_BOTON + 0.012 ? TINTA : MADERA);
}

/** La pintura de los trompos en una sola textura, una pinta al lado de la otra. En la transparencia va cuánto toma del color de la persona. */
export function pixelesDePintura(): Uint8Array<ArrayBuffer> {
  const W = CELDA * PINTAS, datos = new Uint8Array(new ArrayBuffer(W * ALTO * 4));
  for (let y = 0; y < ALTO; y++) for (let x = 0; x < W; x++) {
    const pinta = Math.floor(x / CELDA), u = ((x % CELDA) - MARGEN + ANCHO) % ANCHO, { c, tinte } = pinturaEn(pinta, (u + 0.5) / ANCHO, (y + 0.5) / ALTO);
    // El desgaste del uso: la pintura no es pareja.
    const gasto = 0.93 + 0.07 * hash((pinta * ANCHO + u) >> 1, y >> 1);
    const i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) datos[i + k] = Math.round((c[k] as number) * gasto);
    datos[i + 3] = Math.round(128 + 127 * tinte);
  }
  return datos;
}

export function texturaDePintura(): DataTexture {
  const t = new DataTexture(pixelesDePintura(), CELDA * PINTAS, ALTO, RGBAFormat, UnsignedByteType);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Le pone a una geometría lo propio de cada trompo: qué pinta lleva (y, en la parte que no es entera, cuánto se le hacen anillos las
 * rayas, de 0 a 0,9), cuánto se prende en blanco con un golpe, cuánto alumbra como un farolito y cuánto es de oro.
 */
export function conLoDeCadaUno(geo: BufferGeometry, n: number): InstancedBufferAttribute {
  const a = new InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4);
  geo.setAttribute("aTrompo", a);
  return a;
}

/** La madera lustrada. Con `brillo` devuelve la luz; sin él, la misma pintura mate, que cuesta menos. */
export function materialTrompo(textura: DataTexture, brillo: boolean): Material {
  const m = brillo
    ? new MeshPhongMaterial({ color: 0xffffff, map: textura, shininess: 46, specular: new Color(0x5a4a44) })
    : new MeshLambertMaterial({ color: 0xffffff, map: textura });
  // Dónde empieza el dibujo de una pinta en su celda y qué parte ocupa, entre 0 y 1.
  const desde = (MARGEN / CELDA).toFixed(6), ocupa = (ANCHO / CELDA).toFixed(6);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aTrompo;\nvarying vec4 vSuyo;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv.x = (floor(aTrompo.x) + ${desde} + vMapUv.x * ${ocupa}) * ${(1 / PINTAS).toFixed(4)};\nvSuyo = vec4(fract(aTrompo.x) / 0.9, aTrompo.yzw);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vSuyo;")
      // Con las rayas hechas anillos, el color de cada altura es el de toda la vuelta: como se ve un trompo que gira parejo.
      .replace("#include <map_fragment>", `vec4 pintado = texture2D(map, vMapUv);
if (vSuyo.x > 0.01) {
  float lado = floor(vMapUv.x * ${PINTAS}.0), vuelta = (fract(vMapUv.x * ${PINTAS}.0) - ${desde}) / ${ocupa};
  vec4 toda = vec4(0.0);
  for (int i = 0; i < 7; i++) toda += textureLod(map, vec2((lado + ${desde} + fract(vuelta + float(i) * 0.1487) * ${ocupa}) / ${PINTAS}.0, vMapUv.y), 1.0);
  pintado = mix(pintado, toda / 7.0, vSuyo.x);
}
diffuseColor.rgb *= pintado.rgb;`)
      .replace("#include <color_fragment>", `diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vColor, clamp((pintado.a - 0.5) * 2.0, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.62, 0.05) * (0.62 + 0.75 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), vSuyo.w);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vSuyo.y);`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSuyo.z;");
  };
  m.customProgramCacheKey = () => `trompo-${brillo ? "brilla" : "mate"}`;
  return m;
}

/** La línea de tinta alrededor, que separa a cada trompo del de atrás. */
export const materialContorno = (color: number): MeshBasicMaterial => new MeshBasicMaterial({ color, side: BackSide });
