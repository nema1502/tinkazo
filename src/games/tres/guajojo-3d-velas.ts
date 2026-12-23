import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, type Object3D, PlaneGeometry } from "three";
import { AL_FINAL, Tintes, materialDeAire, type Luces } from "./guajojo-3d-luz";
import type { Basura } from "./motor";

/** Las velas de la gente del Guajojó y todo lo que brilla de noche: las llamas, los resplandores y los charcos de luz. */

const BRILLO_V = /* glsl */ `
varying vec2 vP;
varying vec3 vC;
void main() {
  vP = uv * 2.0 - 1.0;
  vC = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const BRILLO_F = /* glsl */ `
varying vec2 vP;
varying vec3 vC;
void main() {
  float r = length(vP);
  float q = max(0.0, 1.0 - r);
  gl_FragColor = vec4(vC * (q * q * 0.6 + q * q * q * q * q * 0.9), 1.0);
}`;

/** Luces redondas y blandas que se suman a lo de atrás: el resplandor de una vela, de un ojo o de una luciérnaga. */
export class Brillos {
  readonly malla: InstancedMesh;
  private readonly tintes = new Tintes();
  private i = 0;
  constructor(luces: Luces, B: Basura, readonly max: number, acostados = false) {
    const geo = B.add(new PlaneGeometry(2, 2));
    if (acostados) geo.rotateX(-Math.PI / 2);
    this.malla = new InstancedMesh(geo, B.add(materialDeAire(luces, {}, BRILLO_V, BRILLO_F, true)), Math.max(1, max));
    this.malla.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 3), 3);
    this.malla.instanceColor.setUsage(DynamicDrawUsage);
    this.malla.instanceMatrix.setUsage(DynamicDrawUsage);
    this.malla.frustumCulled = false;
    B.add({ dispose: () => this.malla.dispose() });
  }
  empezar(): void {
    this.i = 0;
  }
  poner(x: number, y: number, z: number, radio: number, color: number, fuerza: number, alto = radio): void {
    if (this.i >= this.max || fuerza <= 0.004) return;
    // Con cientos de velas van miles por cuadro: se escriben a mano, y cada color se pasa a luz una sola vez.
    const m = this.malla.instanceMatrix.array as Float32Array, c = (this.malla.instanceColor as InstancedBufferAttribute).array as Float32Array, k = 16 * this.i, q = 3 * this.i++, tinte = this.tintes.de(color);
    m[k] = radio;
    m[k + 5] = m[k + 10] = alto;
    m[k + 12] = x;
    m[k + 13] = y;
    m[k + 14] = z;
    m[k + 15] = 1;
    c[q] = tinte.r * fuerza;
    c[q + 1] = tinte.g * fuerza;
    c[q + 2] = tinte.b * fuerza;
  }
  fin(): void {
    this.malla.count = this.i;
    this.malla.instanceMatrix.needsUpdate = true;
    if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
  }
}

const LLAMA_V = /* glsl */ `
varying vec2 vP;
varying float vQ;
void main() {
  vP = vec2(uv.x * 2.0 - 1.0, uv.y);
  vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vQ = o.x * 3.1 + o.z * 1.7;
  // La punta se dobla con el aire y el pie se queda en el pabilo.
  vec4 p = vec4(position, 1.0);
  p.x += 0.28 * uv.y * uv.y * sin(uT * 7.0 + vQ) + 0.12 * uv.y * sin(uT * 13.0 + vQ * 2.0);
  p.y *= 0.92 + 0.12 * sin(uT * 9.0 + vQ * 1.3);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * p;
}`;
const LLAMA_F = /* glsl */ `
varying vec2 vP;
varying float vQ;
void main() {
  float y = vP.y, ancho = 0.86 * pow(max(0.0, 1.0 - y), 0.75) * pow(min(1.0, y * 3.2 + 0.12), 0.6);
  float d = abs(vP.x) / max(0.02, ancho);
  float a = 1.0 - smoothstep(0.55, 1.0, d);
  vec3 col = mix(vec3(1.0, 0.5, 0.08), vec3(1.0, 0.96, 0.72), (1.0 - smoothstep(0.1, 0.8, d)) * (1.0 - smoothstep(0.35, 0.95, y)));
  col = mix(vec3(0.35, 0.5, 1.0), col, smoothstep(0.0, 0.16, y));
  gl_FragColor = vec4(col, a);
  ${AL_FINAL}
}`;

/** La llama de cada vela. Todas son iguales y alumbran lo mismo. */
export class Llamas {
  private readonly malla: InstancedMesh;
  private readonly m = new Matrix4();
  constructor(donde: Object3D, luces: Luces, B: Basura, private readonly n: number) {
    const plano = B.add(new PlaneGeometry(1, 1));
    plano.translate(0, 0.5, 0);
    this.malla = new InstancedMesh(plano, B.add(materialDeAire(luces, {}, LLAMA_V, LLAMA_F, false)), Math.max(1, n));
    this.malla.renderOrder = 4;
    this.malla.count = n;
    this.malla.frustumCulled = false;
    this.malla.instanceMatrix.setUsage(DynamicDrawUsage);
    B.add({ dispose: () => this.malla.dispose() });
    donde.add(this.malla);
  }
  /** La llama `i`, con el pie en la mecha. `alto` es lo que mide la persona y `llama`, de 0 a 1, qué tan grande arde. */
  poner(i: number, x: number, y: number, z: number, alto: number, llama: number): void {
    if (i < this.n) this.malla.setMatrixAt(i, this.m.makeScale(0.095 * alto * llama, 0.19 * alto * llama, 1).setPosition(x, y, z));
  }
  fin(): void {
    this.malla.instanceMatrix.needsUpdate = true;
  }
}
