import { BufferGeometry, Float32BufferAttribute, PlaneGeometry, type ShaderMaterial } from "three";
import type { Basura } from "./motor";
import { Laminas } from "./guajojo-3d-agua";
import { materialDeAire, type Luces } from "./guajojo-3d-luz";

/**
 * Lo que pasa cuando a alguien le gana el sueño: el hilo de humo de su vela, las luciérnagas que se le posan encima como una manta y la z que
 * sube despacio. Nadie desaparece: cada quien que se duerme deja el agua más linda que antes.
 */

/* ------------------------------------------------------------------ la manta */

const MANTA_V = /* glsl */ `
attribute vec2 dato;
varying vec2 vU;
varying vec2 vD;
varying vec3 vC;
varying vec3 vN;
varying vec3 vP;
varying float vA;
void main() {
  vU = uv;
  vD = dato;
  vC = instanceColor;
  vA = length(instanceMatrix[0].xyz);
  // Respira con quien duerme abajo.
  vec3 p = position;
  p.y *= 1.0 + 0.055 * sin(uT * 1.5 + dato.y * 40.0);
  vec4 c = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vP = c.xyz;
  gl_Position = projectionMatrix * c;
}`;
const MANTA_F = /* glsl */ `
varying vec2 vU;
varying vec2 vD;
varying vec3 vC;
varying vec3 vN;
varying vec3 vP;
varying float vA;
float azar(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
/**
 * Las luciérnagas posadas: cada una en su lugar, de su tamaño, y late a su tiempo. Son redondas aunque la espalda de quien duerme
 * se curve: lo que falta hasta su centro se mide en la pantalla. Hacia los bordes hay cada vez menos, así que no se ve dónde termina.
 */
vec2 posadas(vec2 cuantas, float grande, float capa, mat2 aPantalla, float unidad, float orilla) {
  vec2 g = vU * cuantas, celda = floor(g), q = fract(g) - 0.5;
  float a = azar(celda + capa * 3.1 + vD.y * 7.0), b = azar(celda.yx * 1.7 + capa + vD.y), c = azar(celda + 9.3 + capa + vD.y * 3.0);
  float r = length(aPantalla * ((q - (vec2(a, b) - 0.5) * 0.42) / cuantas)) * unidad, suyo = grande * (0.55 + 0.75 * c), tam = max(suyo, 0.8 * unidad);
  float late = 0.22 + 0.78 * pow(0.5 + 0.5 * sin(uT * (0.6 + 1.3 * b) + a * 6.283), 2.0), llega = smoothstep(a * 0.75, a * 0.75 + 0.22, vD.x) * step(c, 0.92 * orilla);
  vec2 borde = smoothstep(vec2(0.5), vec2(0.36), abs(q));
  float e = r / tam;
  return vec2(exp(-e * e), 0.42 * exp(-e * 0.95)) * late * llega * borde.x * borde.y * (suyo / tam);
}
void main() {
  // De un paso en la manta a un paso en la pantalla, y cuánto mide un punto de la pantalla contra la persona.
  vec2 dx = dFdx(vU), dy = dFdy(vU);
  float det = dx.x * dy.y - dy.x * dx.y;
  mat2 aPantalla = mat2(dy.y, -dx.y, -dy.x, dx.x) / (abs(det) < 1e-9 ? 1e-9 : det);
  float unidad = length(vec2(dFdx(vP.x), dFdy(vP.y))) * 0.7071 / vA;
  float deFrente = abs(dot(normalize(vN), normalize(vP)));
  float orilla = smoothstep(0.0, 0.3, vU.x) * smoothstep(1.0, 0.72, vU.x) * smoothstep(0.0, 0.3, vU.y) * smoothstep(1.0, 0.7, vU.y) * smoothstep(0.05, 0.4, deFrente);
  vec2 p = posadas(vec2(7.0, 8.0), 0.036, 1.0, aPantalla, unidad, orilla) + posadas(vec2(12.0, 14.0), 0.023, 2.0, aPantalla, unidad, orilla) + posadas(vec2(19.0, 22.0), 0.014, 3.0, aPantalla, unidad, orilla);
  // Entre todas dejan una luz tibia sobre su ropa, sin orilla: no hay tela.
  vec3 tibia = mix(vec3(0.55, 0.68, 0.12), vC, 0.15);
  float luz = 0.2 * orilla, punto = clamp(p.x * 1.5 + p.y, 0.0, 1.0);
  vec3 col = mix(tibia, vec3(0.8, 0.95, 0.24) + vec3(0.6, 0.5, 0.5) * p.x, punto);
  gl_FragColor = vec4(col, (luz + (1.0 - luz) * punto) * smoothstep(0.0, 0.4, vD.x));
  #include <colorspace_fragment>
}`;

/** Una manta tirada sobre alguien acostado: de 1 de largo por 1 de ancho, con el bulto de quien está abajo. `M` y `N` son sus cortes. */
export function geoManta(M = 14, N = 12): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
    const u = i / M, v = j / N, a = Math.PI * v, bulto = (0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.35 + 0.1))) * Math.pow(Math.sin(Math.PI * Math.min(0.5, 0.06 + 2.6 * Math.min(u, 1 - u))), 0.5);
    pos.push(u - 0.5, Math.pow(Math.sin(a), 0.62) * bulto + 0.015 * Math.sin(u * 31 + v * 5), 0.5 * Math.cos(a) * (0.94 + 0.06 * Math.sin(u * 17)));
    uv.push(u, v);
    if (i < M && j < N) {
      const k = i * (N + 1) + j;
      idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* --------------------------------------------------------------- el humo y la z */

const LAMINA_V = /* glsl */ `
attribute vec2 dato;
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
void main() {
  vP = uv;
  vD = dato;
  vC = instanceColor;
  // Siempre de frente a quien mira.
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  c.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  gl_Position = projectionMatrix * c;
}`;
const HUMO_F = /* glsl */ `
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
void main() {
  // \`vD.x\` son los segundos desde que se apagó: el hilo sube, se enrosca y se abre.
  float y = vP.y, sube = vD.x * 0.75, x = vP.x - 0.5 - (0.05 + 0.24 * y) * y * sin(y * 7.0 - uT * 1.6 + vD.y) * 1.3;
  float grueso = 0.028 + 0.13 * y * y;
  float a = exp(-(x * x) / (grueso * grueso)) * smoothstep(sube, sube - 0.25, y) * smoothstep(0.0, 0.03, y) * (1.0 - 0.55 * y) * smoothstep(3.0, 1.3, vD.x);
  gl_FragColor = vec4(vC, a * 0.85 * smoothstep(1.0, 0.7, y));
  #include <colorspace_fragment>
}`;
const ZETA_F = /* glsl */ `
varying vec2 vP;
varying vec2 vD;
varying vec3 vC;
float palito(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
void main() {
  vec2 p = vP * 2.0 - 1.0;
  float d = min(min(palito(p, vec2(-0.5, 0.55), vec2(0.5, 0.55)), palito(p, vec2(0.5, 0.55), vec2(-0.5, -0.55))), palito(p, vec2(-0.5, -0.55), vec2(0.5, -0.55)));
  float a = smoothstep(0.2, 0.13, d), borde = smoothstep(0.36, 0.26, d);
  gl_FragColor = vec4(mix(vec3(0.07, 0.09, 0.2), vC, a), max(a, borde * 0.75) * vD.x);
  #include <colorspace_fragment>
}`;

export interface Sueno {
  readonly mantas: Laminas;
  readonly humos: Laminas;
  readonly zetas: Laminas;
  /** En un equipo justo la manta va con menos cortes. */
  justo(si: boolean): void;
  empezar(): void;
  fin(): void;
}
export function crearSueno(luces: Luces, B: Basura, n: number): Sueno {
  const lamina = (f: string): ShaderMaterial => B.add(materialDeAire(luces, {}, LAMINA_V, f, false));
  const plano = (): PlaneGeometry => {
    const g = B.add(new PlaneGeometry(1, 1));
    return g;
  };
  const alto = plano();
  alto.translate(0, 0.5, 0);
  // Con cientos, cada manta mide unos pocos píxeles. El humo dura un rato y la z es solo para listas de hasta sesenta y cuatro.
  const formas = [B.add(n > 300 ? geoManta(4, 3) : n > 40 ? geoManta(8, 5) : geoManta()), B.add(n > 300 ? geoManta(4, 3) : geoManta(7, 4))] as const;
  const mantas = new Laminas(formas[0], B.add(materialDeAire(luces, {}, MANTA_V, MANTA_F, false)), n, B), humos = new Laminas(alto, lamina(HUMO_F), Math.min(n, 400), B), zetas = new Laminas(plano(), lamina(ZETA_F), Math.min(n, 64), B);
  mantas.malla.renderOrder = 3;
  humos.malla.renderOrder = 6;
  zetas.malla.renderOrder = 7;
  const todas = [mantas, humos, zetas];
  return { mantas, humos, zetas, justo: (si) => mantas.conForma(formas[si ? 1 : 0]), empezar: () => todas.forEach((x) => x.empezar()), fin: () => todas.forEach((x) => x.fin()) };
}
