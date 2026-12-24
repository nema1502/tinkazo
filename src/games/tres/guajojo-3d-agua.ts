import { AdditiveBlending, type BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, type Object3D, PlaneGeometry, ShaderMaterial, Vector4 } from "three";
import { hash } from "./ids";
import type { Basura } from "./motor";
import { AL_FINAL, COMUNES, Pieza, Tintes, entreColores, materialDeAire, type Luces } from "./guajojo-3d-luz";
import { CIELO_GLSL } from "./guajojo-3d-monte";

/**
 * El agua del curichi, quieta y negra, y lo que flota en ella: las hojas de victoria con su borde levantado, las flores, las ondas de
 * quien salta y el reflejo de cada vela.
 *
 * El reflejo no dibuja la escena dos veces. El agua calcula hacia dónde rebota la mirada en cada punto y ahí pregunta qué hay: el
 * cielo con su luna, las copas de la otra orilla, el tronco y la silueta del ave. Cada vela deja su mancha de luz estirada, y todas
 * juntas son una sola llamada.
 */

type P3 = readonly [number, number, number];

const AGUA_V = /* glsl */ `
${COMUNES}
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz / uK;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
/** El agua de un equipo justo: un solo ruido, el cielo de a franjas, la luna y la sombra del ave. Lo mismo, con la quinta parte de las cuentas. */
const AGUA_JUSTA_F = /* glsl */ `
${COMUNES}
uniform vec3 c0, c1, c2, uDisco, uLunaEn, uHondo, uCopas;
uniform float uLunaVa, uRadio, uRiza;
varying vec3 vW;
void main() {
  vec3 V = vW - cameraPosition / uK;
  V /= length(V);
  vec2 onda = texture2D(uRuido, vW.xz * vec2(0.1, 0.5) + vec2(uT * 0.008, uT * 0.014)).rg - 0.5;
  vec3 R = vec3(V.x + 0.05 * onda.x, -V.y + (0.1 + 0.1 * uRiza) * onda.y, min(V.z, -0.02));
  float k = clamp(R.y * 2.8, 0.0, 1.0);
  vec3 col = mix(mix(uCopas, c0, 0.5), mix(c1, c2, k), min(1.0, 0.3 + k * 1.6));
  vec3 d = R * vec3(1.0, 1.35, 1.0) - uLunaEn;
  col = mix(col, uDisco, (1.0 - smoothstep(uRadio * uRadio * 0.9, uRadio * uRadio, dot(d, d))) * uLunaVa);
  vec2 q = (vW.xz - vec2(0.0, 3.2)) * vec2(0.6, 0.24);
  col = mix(col, uCopas, 0.6 * (1.0 - smoothstep(0.5, 1.1, dot(q, q))));
  gl_FragColor = vec4(mix(uHondo, col, 0.42 + 0.58 * pow(1.0 - max(0.0, -V.y), 3.0)), 1.0);
  ${AL_FINAL}
}`;
const AGUA_F = /* glsl */ `
${COMUNES}
${CIELO_GLSL}
varying vec3 vW;
uniform vec3 uHondo, uCopas, uDisco;
uniform vec4 uAve;
uniform float uRiza, uOjosAve;
void main() {
  vec3 V = vW - cameraPosition / uK;
  float lejos = length(V);
  V /= lejos;
  bool fino = uFino > 0.5;
  vec2 onda = texture2D(uRuido, vW.xz * vec2(0.09, 0.17) + vec2(uT * 0.006, uT * 0.011)).rg - 0.5;
  if (fino) onda += 0.7 * (texture2D(uRuido, vW.xz * vec2(0.27, 0.46) - vec2(uT * 0.013, uT * 0.008)).ra - 0.5);
  // Las rayitas: cortas a lo ancho y muy finas de atrás para adelante. Son las que parten la luna.
  if (fino) onda.y += 0.9 * (texture2D(uRuido, vW.xz * vec2(0.11, 1.25) + vec2(uT * 0.01, -uT * 0.03)).r - 0.5);
  float riza = 0.055 + 0.07 * uRiza;
  vec3 R = reflect(V, normalize(vec3(onda.x * riza * 0.55, 1.0, onda.y * riza)));
  R.y = abs(R.y) + 0.002;
  R.z = min(R.z, -0.02);
  vec3 col = cieloEn(R, 0.0);
  float lejosDeLaLuna = length(normalize(R * vec3(1.0, 1.35, 1.0)) - uLunaEn);
  col = mix(col, uDisco * 0.96, (1.0 - smoothstep(uRadio * 0.94, uRadio, lejosDeLaLuna)) * uLunaVa);
  // Las copas de la otra orilla.
  float s = (-11.0 - vW.z) / R.z, x = vW.x + R.x * s, y = R.y * s;
  float copas = 1.0 + 1.2 * texture2D(uRuido, vec2(x * 0.021, 0.37)).r + (fino ? 0.8 * texture2D(uRuido, vec2(x * 0.09, 0.61)).g : 0.4) + 4.0 * smoothstep(7.0, 17.0, abs(x));
  col = mix(col, mix(uBruma, uCopas, 0.72) * 0.85, 0.92 * (1.0 - smoothstep(copas - 0.7, copas + 0.9, y)));
  // El tronco y el ave, como silueta.
  if (vW.z > 0.0) {
    // Un poco aplastado: así entra en el cuadro entero, con sus ojos.
    s = -vW.z / R.z;
    vec2 q = vec2(vW.x + R.x * s, R.y * s * 1.8);
    float palo = (1.0 - smoothstep(0.95 - 0.1 * q.y, 1.2 - 0.1 * q.y, abs(q.x))) * (1.0 - smoothstep(2.0, 2.3, q.y));
    float cuerpo = 1.0 - smoothstep(0.85, 1.1, length((q - vec2(0.0, 3.3)) / vec2(1.12, 2.3)));
    cuerpo = max(cuerpo, 1.0 - smoothstep(0.85, 1.1, length((q - vec2(0.0, 5.3)) / vec2(1.66, 1.0))));
    float posada = 1.0 - smoothstep(0.1, 0.9, length(uAve.xyz));
    col = mix(col, vec3(0.5, 0.38, 0.3) * (uCielo * 0.9 + uCalor * 0.04), 0.92 * max(palo, cuerpo * posada));
    // Los ojos, dos lunas amarillas, cada una por su lado: juntas eran una sola mancha.
    vec2 o = vec2(abs(q.x) - 0.95, q.y - 5.4);
    col += vec3(1.0, 0.58, 0.08) * uOjosAve * posada * (3.0 * exp(-dot(o, o) / 0.24) + 0.07 * exp(-dot(o, o) / 3.0));
  }
  if (uAve.w > 0.01) {
    // Con las alas abiertas.
    s = (uAve.z - vW.z) / R.z;
    vec2 q = (vec2(vW.x + R.x * s, R.y * s) - vec2(uAve.x, 3.2 + uAve.y)) / vec2(5.0 * uAve.w, 1.0);
    float ala = (1.0 - smoothstep(0.8, 1.0, abs(q.x))) * (1.0 - smoothstep(0.7, 1.2, abs(q.y - 0.5) / (0.35 + 1.1 * (1.0 - q.x * q.x)))) * step(0.0, s);
    col = mix(col, uCopas * 0.5, 0.88 * ala);
  }
  float f = 0.55 + 0.45 * pow(1.0 - max(0.0, -V.y), 3.0);
  col = mix(uHondo, col, f);
  // El calor de las velas, que se extiende por el agua.
  vec3 af = uFuego - vW;
  col += uCalor * 0.009 * (1.0 + onda.y) / (1.0 + 0.09 * dot(af, af));
  gl_FragColor = vec4(mix(col, uBruma, 0.55 * bruma(lejos)), 1.0);
  ${AL_FINAL}
}`;

export interface Agua {
  /** `riza` de 0 a 1 cuánto la mueve el canto, los ojos del ave y dónde está: corrida de su rama, y `alas` cuánto las abre. */
  poner(riza: number, ojos: number, ave: { x: number; y: number; z: number; alas: number }): void;
  justa(si: boolean): void;
}
export function armarAgua(donde: Object3D, luces: Luces, delCielo: Readonly<Record<string, { value: unknown }>>, tema: "claro" | "oscuro", K: number, B: Basura): Agua {
  const uAve = { value: new Vector4() }, uRiza = { value: 0 }, uOjosAve = { value: 0 }, uHondo = { value: new Color(tema === "oscuro" ? 0x02202c : 0x14506e) };
  const geo = B.add(new PlaneGeometry(150, 80));
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 14);
  geo.scale(K, K, K);
  const material = (f: string): ShaderMaterial => B.add(new ShaderMaterial({ uniforms: { ...luces, ...delCielo, uAve, uRiza, uOjosAve, uHondo }, vertexShader: AGUA_V, fragmentShader: f }));
  const entera = material(AGUA_F), simple = material(AGUA_JUSTA_F), m = new Mesh(geo, entera);
  m.name = "agua";
  m.renderOrder = -11;
  m.frustumCulled = false;
  donde.add(m);
  return {
    poner(riza, ojos, ave) {
      uRiza.value = riza;
      uOjosAve.value = ojos;
      uAve.value.set(ave.x, ave.y, ave.z, ave.alas);
    },
    justa: (si) => void (m.material = si ? simple : entera),
  };
}

/** Muchos planos que se dibujan de una vez, cada uno con su lugar, su color y dos números propios. */
export class Laminas {
  readonly malla: InstancedMesh;
  protected i = 0;
  protected readonly m = new Matrix4();
  private readonly tintes = new Tintes();
  private readonly dato: InstancedBufferAttribute;
  constructor(geo: BufferGeometry, material: ShaderMaterial, readonly max: number, B: Basura) {
    this.malla = new InstancedMesh(geo, material, Math.max(1, max));
    this.malla.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 3), 3);
    this.dato = new InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 2), 2);
    geo.setAttribute("dato", this.dato);
    for (const a of [this.malla.instanceMatrix, this.malla.instanceColor, this.dato]) a.setUsage(DynamicDrawUsage);
    this.malla.frustumCulled = false;
    B.add({ dispose: () => this.malla.dispose() });
  }
  empezar(): void {
    this.i = 0;
  }
  /** Pone una más, del tamaño `ancho` por `alto` por `hondo` y girada `ry` en el piso. */
  poner(x: number, y: number, z: number, ancho: number, alto: number, hondo: number, ry: number, color: number, a: number, b: number): void {
    if (this.i >= this.max) return;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    this.m.set(ancho * cs, 0, hondo * sn, x, 0, alto, 0, y, -ancho * sn, 0, hondo * cs, z, 0, 0, 0, 1);
    this.malla.setMatrixAt(this.i, this.m);
    this.malla.setColorAt(this.i, this.tintes.de(color));
    this.dato.setXY(this.i++, a, b);
  }
  /** La misma lámina con otra forma, para cuando el equipo queda justo. */
  conForma(geo: BufferGeometry): void {
    if (this.malla.geometry === geo) return;
    geo.setAttribute("dato", this.dato);
    this.malla.geometry = geo;
  }
  fin(): void {
    this.malla.count = this.i;
    this.malla.instanceMatrix.needsUpdate = this.dato.needsUpdate = true;
    if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
  }
}

const LAMINA_V = /* glsl */ `
attribute vec2 dato;
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
void main() {
  vP = uv * 2.0 - 1.0;
  vD = dato;
  vC = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
/** El reflejo de una llama: una mancha angosta que el agua parte en rayitas. */
const ESTELA_F = /* glsl */ `
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
void main() {
  float y = vP.y * 0.5 + 0.5, corre = 0.3 * sin(vP.y * 11.0 + uT * 1.9 + vD.y) * (1.0 - y);
  float x = (vP.x + corre) * (1.25 - 0.5 * y);
  float raya = 0.62 + 0.38 * sin(vP.y * 34.0 + 3.0 * sin(vP.x * 2.0 + vD.y) - uT * 2.6);
  float a = exp(-x * x * 7.0) * smoothstep(0.0, 0.5, y) * smoothstep(1.0, 0.86, y);
  gl_FragColor = vec4(vC * vD.x * a * mix(raya, 1.0, y * y), 1.0);
}`;
/** Las estelas van pegadas al agua: se dibujan justo después de ella y todo lo demás les pasa por encima. */
export function crearEstelas(luces: Luces, B: Basura, max: number): Laminas {
  const mat = B.add(materialDeAire(luces, {}, LAMINA_V, ESTELA_F, true));
  mat.transparent = false;
  mat.depthTest = false;
  mat.blending = AdditiveBlending;
  const l = new Laminas(B.add(new PlaneGeometry(1, 1)), mat, max, B);
  l.malla.renderOrder = -10;
  return l;
}

const ONDA_F = /* glsl */ `
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
void main() {
  float r = length(vP), a = 0.0;
  // Quieto, un aro solo: marca de quién es un nombre.
  float q = (r - 0.86) / 0.07;
  if (vD.x < 0.0) a = exp(-q * q * q * q);
  // Tres anillos, uno atrás del otro, que se abren y se apagan.
  else for (int i = 0; i < 3; i++) {
    float va = vD.x - 0.16 * float(i);
    if (va > 0.0) a += (1.0 - va) * exp(-pow((r - va) / 0.045, 2.0)) * (1.0 - 0.28 * float(i));
  }
  gl_FragColor = vec4(vC * a * vD.y * (1.0 - smoothstep(vD.x < 0.0 ? 0.95 : 0.85, 1.0, r)), 1.0);
}`;
export function crearOndas(luces: Luces, B: Basura, max: number): Laminas {
  const geo = B.add(new PlaneGeometry(2, 2));
  geo.rotateX(-Math.PI / 2);
  const l = new Laminas(geo, B.add(materialDeAire(luces, {}, LAMINA_V, ONDA_F, true)), max, B);
  l.malla.renderOrder = 1;
  return l;
}

/* ------------------------------------------------------------- lo que flota */

/** La hoja más simple: un plato con su borde rojizo, su tajo y dos verdes. Es la de un equipo justo y la de las listas de cientos. */
export function geoPlato(M = 9): BufferGeometry {
  const p = new Pieza(), medio = p.punto([0, 0.05, 0], [0, 1, 0], 0x5f9a62, 0.95);
  let antes = -1;
  for (let k = 0; k <= M; k++) {
    const a = -Math.PI / 2 + 0.05 + ((2 * Math.PI - 0.1) * k) / M, c = Math.cos(a), s = Math.sin(a), h = hash(k, 883);
    const borde = p.punto([c * 0.92, 0.075, s * 0.92], [0.1 * c, 1, 0.1 * s], entreColores(0x2f7a4c, 0x7fb574, k % 2 ? 0.45 : 0.15), 0.9 + 0.14 * h);
    p.punto([c, 0.02, s], [0.6 * c, 0.8, 0.6 * s], 0xa2506a, 0.95);
    if (antes >= 0) {
      p.tri(medio, borde, antes);
      p.tri(antes, borde, antes + 1);
      p.tri(antes + 1, borde, borde + 1);
    }
    antes = borde;
  }
  return p.geometria();
}

/**
 * La hoja de la victoria, de radio 1: un plato verde con sus nervios, el tajo por donde respira y el borde levantado, rojizo. La `deFiesta`,
 * donde se para quien ganó, se ve de muy cerca y casi de canto: su tajo es corto, lejos de los pies, y el plato va derecho y más claro.
 */
export function geoVictoria(justa = false, deFiesta = false): BufferGeometry {
  const p = new Pieza(), M = justa ? 16 : 44;
  const anillos: readonly (readonly [r: number, y: number])[] = justa ? [[0.5, 0.045], [0.9, 0.06], [0.98, 0.2], [0.94, -0.03]] : [[0.16, 0.05], [0.42, 0.045], [0.68, 0.045], [0.87, 0.055], [0.93, 0.09], [0.965, 0.19], [1.0, 0.2], [0.97, 0.06], [0.93, -0.03]];
  const medio = p.punto([0, 0.055, 0], [0, 1, 0], 0x5f9a62, 0.95);
  let antes = -1;
  for (let k = 0; k <= M; k++) {
    // El tajo va atrás, donde no lo pisa nadie.
    const nervio = k % (justa ? 2 : 4) === 0;
    let primero = -1;
    anillos.forEach(([r, y], j) => {
      const tajo = deFiesta && r < 0.8 ? 0 : 0.05, a = -Math.PI / 2 + tajo + ((2 * Math.PI - 2 * tajo) * k) / M, c = Math.cos(a), s = Math.sin(a), seno = 0.012 * Math.sin(a * 7);
      const afuera = j >= (justa ? 3 : 7), borde = j >= (justa ? 2 : 4), h = hash(k * 11 + j, 881);
      const color = afuera ? 0x8a3a52 : borde ? entreColores(0x4a8a54, 0xb8647a, j === (justa ? 2 : 6) ? 0.8 : 0.3) : deFiesta ? entreColores(entreColores(0x5f9a62, 0x4a9058, r), 0x9ccf86, nervio ? 0.4 : 0.1 * h) : entreColores(entreColores(0x1f5a44, 0x2f7a4c, r), 0x7fb574, nervio ? 0.34 : 0.1 * h);
      const n: P3 = afuera ? [c, 0.1, s] : !justa && j === 5 ? [-c * 0.9, 0.5, -s * 0.9] : deFiesta || j === (justa ? 2 : 6) ? [0, 1, 0] : [0.1 * c, 1, 0.1 * s];
      const i = p.punto([c * (r + seno * r), y + (borde && !afuera ? 0.6 * seno : 0), s * (r + seno * r)], n, color, !justa && j === 4 ? 0.62 : 0.9 + 0.14 * h);
      if (primero < 0) primero = i;
    });
    if (antes >= 0) {
      p.tri(medio, primero, antes);
      for (let j = 0; j < anillos.length - 1; j++) {
        p.tri(antes + j, primero + j, antes + j + 1);
        p.tri(antes + j + 1, primero + j, primero + j + 1);
      }
    }
    antes = primero;
  }
  return p.geometria();
}

/** La flor de la victoria, abierta de noche: muchos pétalos en ronda, blancos por afuera y rosados hacia el medio. */
export function geoFlor(justa = false): BufferGeometry {
  const p = new Pieza();
  // En un equipo justo, la mitad de los pétalos y el doble de anchos.
  for (const [ronda, n, abre, alto, color] of justa ? ([[0, 8, 1.0, 0.3, 0xfff4ee], [1, 7, 0.72, 0.52, 0xffd2da], [2, 5, 0.4, 0.65, 0xf890b0]] as const) : ([[0, 13, 1.0, 0.3, 0xfff4ee], [1, 12, 0.78, 0.5, 0xffe3e6], [2, 10, 0.54, 0.64, 0xffb9cc], [3, 8, 0.3, 0.66, 0xf580a8]] as const)) for (let i = 0; i < n; i++) {
    const a = ((i + 0.5 * ronda) / n) * 6.283, c = Math.cos(a), s = Math.sin(a), M = justa ? 2 : 4;
    let antes = -1;
    for (let j = 0; j <= M; j++) {
      const q = j / M, r = 0.08 + abre * q * (1 - 0.18 * q), y = 0.04 + alto * Math.pow(q, 1.4), w = (justa ? 0.27 : 0.17) * Math.sin(Math.PI * (0.16 + 0.8 * q)) * (0.6 + 0.4 * abre), luz = 0.62 + 0.5 * q;
      const n2: P3 = [-c * 0.12, 1, 0.3], izq = p.punto([c * r - s * w, y + 0.03, s * r + c * w], n2, color, luz);
      p.punto([c * r, y, s * r], n2, entreColores(color, 0xffffff, 0.2), luz);
      p.punto([c * r + s * w, y + 0.03, s * r - c * w], n2, color, luz);
      if (antes >= 0) for (const k of [0, 1]) {
        p.tri(antes + k, izq + k, antes + k + 1);
        p.tri(antes + k + 1, izq + k, izq + k + 1);
      }
      antes = izq;
    }
  }
  p.tubo([[0, 0.04, 0], [0, 0.26, 0], [0, 0.34, 0]], justa ? 4 : 8, (s) => 0.15 * (1 - 0.6 * s), () => [0xffcf5a, 1.25]);
  return p.geometria();
}
