import {
  AdditiveBlending, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, FrontSide, LinearFilter, LinearMipmapLinearFilter, NormalBlending,
  RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3, type IUniform,
} from "three";
import { hash } from "./ids";

/**
 * La luz del monte del Guajojó: una sola cuenta para todo lo que se dibuja (el tronco, el ave, las hojas, el piso), así todo
 * está en la misma noche. Alumbran cuatro cosas: el cielo, la luna, que está atrás y dibuja el borde de cada cosa, un relleno
 * suave que viene de donde mira la sala, y el calor de las velas de la gente, que se acerca al ave verso a verso.
 *
 * La luz se calcula en cada vértice y no en cada píxel: es lo que le deja lugar a un celular viejo.
 */

export type Uniformes = Record<string, IUniform>;

/** Lo que comparten todos los materiales de la escena: se cambia una vez por cuadro. */
export function crearLuces(K: number) {
  return {
    uT: { value: 0 },
    /** Cuántas unidades del 3D mide un metro. */
    uK: { value: K },
    uCielo: { value: new Color() },
    uPiso: { value: new Color() },
    uLuna: { value: new Color() },
    uDirLuna: { value: new Vector3(0.2, 0.5, -0.8) },
    uRelleno: { value: new Color() },
    uDirRelleno: { value: new Vector3(-0.35, 0.55, 0.76).normalize() },
    /** El calor de las velas: dónde está el centro de quienes siguen en vela, en metros, y de qué color. */
    uFuego: { value: new Vector3() },
    uCalor: { value: new Color() },
    uBruma: { value: new Color() },
    /** A cuántos metros la bruma tapa casi todo. */
    uLejos: { value: 58 },
    /** 1 con los detalles que cuestan, 0 en un equipo justo. */
    uFino: { value: 1 },
    uRuido: { value: null as DataTexture | null },
  };
}
export type Luces = ReturnType<typeof crearLuces>;

/** Un ruido que se repite sin costura: `p` lugares por lado. */
function valor(x: number, y: number, px: number, py: number, semilla: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number): number => hash(((a % px) + px) % px, (((b % py) + py) % py) * 977 + semilla);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * La única textura de la escena, hecha con cuentas: nubes suaves (rojo), grano fino (verde), vetas de madera (azul) y manchas
 * (alfa). Con ella salen la bruma, el agua que se riza, la corteza y los mares de la luna.
 */
export function texturaDeRuido(lado = 128): DataTexture {
  const datos = new Uint8Array(lado * lado * 4);
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const u = x / lado, v = y / lado, i = (y * lado + x) * 4;
    const suave = 0.5 * valor(u * 4, v * 4, 4, 4, 1) + 0.27 * valor(u * 8, v * 8, 8, 8, 2) + 0.15 * valor(u * 16, v * 16, 16, 16, 3) + 0.08 * valor(u * 32, v * 32, 32, 32, 4);
    const grano = 0.6 * valor(u * 32, v * 32, 32, 32, 5) + 0.4 * hash(x + y * lado, 6);
    const veta = 0.6 * valor(u * 32, v * 3, 32, 3, 7) + 0.4 * valor(u * 64, v * 6, 64, 6, 8);
    const mancha = 0.65 * valor(u * 6, v * 6, 6, 6, 9) + 0.35 * valor(u * 13, v * 13, 13, 13, 10);
    datos[i] = suave * 255;
    datos[i + 1] = grano * 255;
    datos[i + 2] = veta * 255;
    datos[i + 3] = mancha * 255;
  }
  const t = new DataTexture(datos, lado, lado, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Lo que todo sombreador de la escena puede leer. */
export const COMUNES = /* glsl */ `
uniform float uT, uK, uLejos, uFino;
uniform vec3 uCielo, uPiso, uLuna, uDirLuna, uRelleno, uDirRelleno, uFuego, uCalor, uBruma;
uniform sampler2D uRuido;
float bruma(float lejos) { float q = lejos / uLejos; return 1.0 - exp(-q * q * 1.7); }
`;
export const AL_FINAL = /* glsl */ `
#include <colorspace_fragment>
`;

const LUZ_VERTICE = /* glsl */ `
attribute float mece;
uniform float uBorde, uPropia, uTapa;
varying vec3 vColor2;
varying float vBruma;
#ifdef VETA
  varying vec2 vVeta;
#endif
${COMUNES}
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal, alb = color;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    alb *= instanceColor;
  #endif
  vec4 wp = modelMatrix * p;
  vec3 w = wp.xyz / uK;
  // El aire mueve las hojas, y a cada una en su momento.
  float onda = uT * 1.1 + w.x * 0.9 + w.z * 0.6;
  wp.x += uK * mece * (0.6 * sin(onda) + 0.4 * sin(onda * 2.3 + w.y * 2.0));
  wp.y += uK * mece * 0.35 * sin(onda * 1.4 + 1.0);
  vec3 N = normalize(mat3(modelMatrix) * n);
  vec3 ojo = cameraPosition / uK - w;
  float lejos = length(ojo);
  vec3 V = ojo / lejos;
  #ifdef DOS_CARAS
    if (dot(N, V) < 0.0) N = -N;
  #endif
  vec3 luz = mix(uPiso, uCielo, N.y * 0.5 + 0.5);
  luz += uLuna * max(dot(N, uDirLuna), 0.0) * 0.55;
  luz += uRelleno * max(dot(N, uDirRelleno), 0.0) * uPropia;
  vec3 af = uFuego - w;
  float d2 = dot(af, af);
  luz += uCalor * max(dot(N, af / sqrt(d2 + 0.01)) * 0.65 + 0.35, 0.0) / (1.0 + 0.055 * d2);
  // El borde que dibuja la luna, que está atrás.
  float canto = pow(1.0 - abs(dot(N, V)), 2.6) * smoothstep(-0.25, 0.75, dot(N, uDirLuna));
  vColor2 = alb * luz + uLuna * canto * uBorde * (0.35 + alb);
  vBruma = bruma(lejos) * uTapa;
  #ifdef VETA
    vVeta = vec2(w.x * 0.62 + w.z * 0.5, w.y * 0.085 + w.x * 0.05);
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const LUZ_FRAGMENTO = /* glsl */ `
varying vec3 vColor2;
varying float vBruma;
uniform vec3 uBruma;
#ifdef VETA
  uniform sampler2D uRuido;
  uniform float uFino;
  varying vec2 vVeta;
#endif
void main() {
  vec3 col = vColor2;
  #ifdef VETA
    // La corteza: surcos a lo largo, sacados del mismo ruido.
    if (uFino > 0.5) col *= 0.5 + 0.95 * smoothstep(0.25, 0.75, texture2D(uRuido, vVeta).b * 0.75 + texture2D(uRuido, vVeta * 2.7).g * 0.25);
  #endif
  gl_FragColor = vec4(mix(col, uBruma, vBruma), 1.0);
  ${AL_FINAL}
}`;

/**
 * El material de casi todo: el color va en cada vértice y la luz es la del monte. `borde` es cuánto lo dibuja la luna, `tapa`
 * cuánto lo tapa la bruma (el ave se tiene que ver) y con `veta` lleva los surcos de la corteza.
 */
export function materialDelMonte(luces: Luces, { borde = 0.9, propia = 1, tapa = 1, dosCaras = false, veta = false } = {}): ShaderMaterial {
  const defines: Record<string, string> = { ...(dosCaras ? { DOS_CARAS: "" } : {}), ...(veta ? { VETA: "" } : {}) };
  return new ShaderMaterial({
    uniforms: { ...luces, uBorde: { value: borde }, uPropia: { value: propia }, uTapa: { value: tapa } },
    defines, vertexShader: LUZ_VERTICE, fragmentShader: LUZ_FRAGMENTO, vertexColors: true, side: dosCaras ? DoubleSide : FrontSide,
  });
}

/** Un material que suma luz o vela sobre lo que ya está: la bruma, los brillos, los rayos. */
export function materialDeAire(luces: Luces, propios: Uniformes, vertice: string, fragmento: string, suma: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...luces, ...propios }, vertexShader: COMUNES + vertice, fragmentShader: COMUNES + fragmento, transparent: true, depthWrite: false,
    side: DoubleSide, blending: suma ? AdditiveBlending : NormalBlending,
  });
}

/* ------------------------------------------------------------------ las formas */

type P3 = readonly [number, number, number];

/** Junta muchas piezas en una sola malla: cada punto con su color, hacia dónde mira y cuánto lo mueve el aire. */
export class Pieza {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly mec: number[] = [];
  private readonly idx: number[] = [];
  private readonly c = new Color();

  /** Agrega un punto y devuelve su número. */
  punto(p: P3, n: P3, color: number | Color, luz = 1, mece = 0): number {
    if (typeof color === "number") this.c.setHex(color);
    else this.c.copy(color);
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(this.c.r * luz, this.c.g * luz, this.c.b * luz);
    this.mec.push(mece);
    return this.mec.length - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /**
   * Un tubo por una línea de puntos. `radio(s, ang)` lo da vuelta por vuelta, así sale con vetas o con raíces, y `color(s, ang)`
   * lo pinta. `s` va de 0 a 1.
   */
  tubo(linea: readonly P3[], lados: number, radio: (s: number, ang: number) => number, color: (s: number, ang: number) => readonly [number, number], mece: (s: number) => number = () => 0): void {
    const n = linea.length, base = this.mec.length;
    const t = new Vector3(), u = new Vector3(), v = new Vector3(), r = new Vector3();
    for (let i = 0; i < n; i++) {
      const p = linea[i] as P3, a = linea[Math.max(0, i - 1)] as P3, b = linea[Math.min(n - 1, i + 1)] as P3, s = i / (n - 1);
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      u.set(0, 0, 1).addScaledVector(t, -t.z);
      if (u.lengthSq() < 0.05) u.set(1, 0, 0).addScaledVector(t, -t.x);
      u.normalize();
      v.crossVectors(t, u);
      for (let k = 0; k <= lados; k++) {
        const ang = (k / lados) * Math.PI * 2, rr = radio(s, ang), ds = radio(s, ang + 0.05) - rr;
        r.set(0, 0, 0).addScaledVector(u, Math.cos(ang)).addScaledVector(v, Math.sin(ang));
        const q: P3 = [p[0] + r.x * rr, p[1] + r.y * rr, p[2] + r.z * rr];
        // La veta inclina la luz: sin eso, un tronco con surcos se ve liso.
        r.addScaledVector(u, (Math.sin(ang) * ds) / (0.05 * Math.max(rr, 1e-4))).addScaledVector(v, (-Math.cos(ang) * ds) / (0.05 * Math.max(rr, 1e-4))).normalize();
        const [c, luz] = color(s, ang);
        this.punto(q, [r.x, r.y, r.z], c, luz, mece(s));
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < lados; k++) {
      const a = base + i * (lados + 1) + k, b = a + lados + 1;
      this.tri(a, a + 1, b);
      this.tri(a + 1, b + 1, b);
    }
  }

  get vacia(): boolean {
    return this.idx.length === 0;
  }

  geometria(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("mece", new Float32BufferAttribute(this.mec, 1));
    g.setIndex(this.idx);
    return g;
  }
}

/** El promedio de dos colores, `k` del segundo. */
export function entreColores(a: number, b: number, k: number): number {
  const f = (d: number): number => Math.round(((a >> d) & 255) + (((b >> d) & 255) - ((a >> d) & 255)) * Math.max(0, Math.min(1, k)));
  return (f(16) << 16) | (f(8) << 8) | f(0);
}

/** Los colores ya pasados a la luz con que cuenta three.js: con miles de brillos por cuadro, sacar la misma cuenta cada vez se nota. */
export class Tintes {
  private readonly hechos = new Map<number, Color>();
  de(color: number): Color {
    let c = this.hechos.get(color);
    if (!c) this.hechos.set(color, (c = new Color(color)));
    return c;
  }
}
