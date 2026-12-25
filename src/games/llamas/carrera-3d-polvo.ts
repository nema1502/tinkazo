import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from "three";
import { hash } from "../tres/ids";
import { LLAMA_ALTO } from "./carrera-forma";
import type { TemaCarrera } from "./carrera-luz";

/**
 * El aire de la carrera en 3D: el polvo que levantan las patas de cada llama que corre, y los brillos que cruzan despacio la pampa.
 *
 * Dos nubes de puntos, dos dibujos. Dónde está cada punto sale de la hora del juego, de un hash de su número y de dónde va la llama en
 * este cuadro: sin azar, y la misma ronda se ve igual.
 */

interface Guarda {
  add<T extends { dispose(): void }>(x: T): T;
}

/** Cuántas nubecitas lleva cada llama, cuántas entran en total y cuántos brillos flotan. */
const POR_LLAMA = 5, MAX_POLVO = 400, BRILLOS = 70;
/** La polvareda de los que llegan: cuántas nubes, cuánto antes del cambio empieza a verse y cuánto después termina de irse, en segundos. */
const POLVAREDA = 90, LLEGA = 0.45, SE_VA = 0.95;

const VERTICE = /* glsl */ `
attribute vec2 suyo;
uniform float uFoco;
varying float vAlfa;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vAlfa = suyo.y;
  gl_PointSize = min(160.0, suyo.x * uFoco / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PIXEL = /* glsl */ `
uniform vec3 uColor;
varying float vAlfa;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(uColor, vAlfa * (1.0 - smoothstep(0.25, 1.0, r)));
  #include <colorspace_fragment>
}`;

/** Una llama que corre: dónde pisa, su tamaño (unidades del mundo por unidad del dibujo) y a qué velocidad mueve las patas. */
export interface Corre {
  persona: number;
  x: number;
  y: number;
  z: number;
  escala: number;
  velocidad: number;
}

export interface Polvo3D {
  readonly puntos: readonly Points[];
  /** `foco`: los píxeles que mide algo de tamaño 1 a distancia 1. `parte`: cuánto se dibuja en este equipo, de 0 a 1. */
  cuadro(t: number, foco: number, mira: readonly [number, number, number], corren: readonly Corre[], parte: number, relevo?: { tau: number; x0: number; x1: number; z0: number; z1: number } | null): void;
}

/** Cuánto cubre la polvareda a los `tau` segundos del cambio, de 0 a 1: en el cambio mismo, del todo. */
export const polvareda = (tau: number): number => (tau < 0 ? suave(1 + tau / LLEGA) : 1 - suave((tau - 0.12) / (SE_VA - 0.12)));
const suave = (x: number): number => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };

export function crearPolvo(b: Guarda, tema: TemaCarrera, colores?: { polvo: number; brillos: number }): Polvo3D {
  const nube = (max: number, color: number): { puntos: Points; pos: BufferAttribute; suyo: BufferAttribute; foco: { value: number } } => {
    const geo = b.add(new BufferGeometry()), pos = new BufferAttribute(new Float32Array(max * 3), 3), suyo = new BufferAttribute(new Float32Array(max * 2), 2), foco = { value: 1 };
    geo.setAttribute("position", pos);
    geo.setAttribute("suyo", suyo);
    geo.setDrawRange(0, 0);
    const puntos = new Points(geo, b.add(new ShaderMaterial({ uniforms: { uFoco: foco, uColor: { value: new Color(color) } }, vertexShader: VERTICE, fragmentShader: PIXEL, transparent: true, depthWrite: false })));
    puntos.frustumCulled = false;
    puntos.renderOrder = 6;
    return { puntos, pos, suyo, foco };
  };
  const oscuro = tema === "oscuro", polvo = nube(MAX_POLVO + POLVAREDA, colores?.polvo ?? (oscuro ? 0xf0b98a : 0xf3dfba)), brillos = nube(BRILLOS, colores?.brillos ?? (oscuro ? 0xffd9a0 : 0xfff6d8));
  return {
    puntos: [polvo.puntos, brillos.puntos],
    cuadro(t, foco, mira, corren, parte, relevo) {
      polvo.foco.value = brillos.foco.value = foco;
      const n = Math.max(2, Math.round(POR_LLAMA * parte));
      let k = 0;
      for (const c of corren) {
        // Parada o en el aire no levanta polvo.
        if (c.velocidad < 0.12 || c.y > 0.4) continue;
        const L = c.escala * LLAMA_ALTO;
        for (let j = 0; j < n && k < MAX_POLVO; j++, k++) {
          const vuelta = t * 1.35 + j / n + hash(c.persona, 181), edad = vuelta % 1, id = Math.floor(vuelta) * 7 + j;
          polvo.pos.setXYZ(k, c.x - L * (0.16 + 0.75 * edad) + 0.12 * L * hash(id, 182), L * (0.03 + 0.24 * edad * (0.5 + hash(id, 183))), c.z + L * 0.22 * (hash(id, 184) - 0.4));
          polvo.suyo.setXY(k, L * (0.16 + 0.42 * edad), 0.42 * Math.min(1, c.velocidad) * (1 - edad) * Math.min(1, edad * 7));
        }
      }
      const cubre = relevo ? polvareda(relevo.tau) : 0;
      if (relevo && cubre > 0) for (let i = 0; i < POLVAREDA; i++, k++) {
        const a = hash(i, 185), b = hash(i, 186), sube = 0.5 + 0.5 * hash(i, 187), z = relevo.z0 + b * (relevo.z1 - relevo.z0), edad = relevo.tau + LLEGA;
        polvo.pos.setXYZ(k, relevo.x0 + a * (relevo.x1 - relevo.x0) + 1.4 * edad, 0.5 + 2.2 * sube * (0.6 + 0.5 * edad), z);
        polvo.suyo.setXY(k, 3.6 + 2.6 * hash(i, 188) + 1.4 * edad, 0.62 * cubre);
      }
      polvo.puntos.geometry.setDrawRange(0, k);
      polvo.pos.needsUpdate = polvo.suyo.needsUpdate = true;
      const m = Math.round(BRILLOS * parte), ancho = 46;
      for (let i = 0; i < m; i++) {
        // Se quedan en el mundo y vuelven a entrar por el otro lado de lo que mira la cámara.
        const x0 = hash(i, 191) * ancho + t * (0.5 + 0.5 * hash(i, 192)), x = mira[0] - ancho / 2 + ((((x0 - mira[0]) % ancho) + ancho) % ancho);
        brillos.pos.setXYZ(i, x, 0.5 + 5.5 * hash(i, 193) + 0.4 * Math.sin(t * 0.8 + i), mira[2] - 15 + 24 * hash(i, 194) + 0.5 * Math.sin(t * 0.6 + i * 2));
        brillos.suyo.setXY(i, 0.09 + 0.1 * hash(i, 195), 0.55 * (0.5 + 0.5 * Math.sin(t * (1 + hash(i, 196)) + i)));
      }
      brillos.puntos.geometry.setDrawRange(0, m);
      brillos.pos.needsUpdate = brillos.suyo.needsUpdate = true;
    },
  };
}
