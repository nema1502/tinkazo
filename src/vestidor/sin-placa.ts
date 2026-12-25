/**
 * La foto del muñeco cuando el aparato no puede con el 3D: la misma figura y la misma luz, pintada punto por punto sin la placa. Tarda más
 * que ella, así que no se anima: se saca una cada vez que algo cambia o que la persona lo gira.
 */
import { Matrix4, type BufferGeometry, type Camera, type Mesh, type Scene, type WebGLRenderer } from "three";
import type { Cosidos } from "../games/tres/gente/ropero-logos";
import type { Gente } from "../games/tres/gente/gente";
import type { Marco } from "./escena";

type Tres = readonly [number, number, number];
const punto = (a: Tres, b: Tres): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const uni = (a: Tres): Tres => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const paso = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aSrgb = (c: number): number => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
/** Un color de 24 bits como lo suma la luz, con su fuerza. */
const luz = (h: number, k: number): Tres => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return k * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }) as unknown as Tres;

/** Las mismas luces de los retratos (`src/games/tres/gente/estudio.ts`) y la ventana que se refleja en el vinilo (`vinilo.ts`). */
const CIELO = luz(0xfff4ea, 1.7), SUELO = luz(0xb98fa8, 1.7), SOL = luz(0xfff1dc, 2.05), AL_SOL = uni([-70, 95, 110]), MEDIO = uni([AL_SOL[0], AL_SOL[1], AL_SOL[2] + 1]);
const VENTANA: readonly Tres[] = [[0.778, 0, 0.628], [0.39, 0.785, -0.482], [-0.495, 0.614, 0.614]];

const LUGAR = new Matrix4();
/** Una placa que dice que no puede: con ella, el vinilo deja cada punto en su lugar y con su color (`vestir`, en `vinilo.ts`). */
const NO_PUEDE = { getContext: () => ({ isContextLost: () => false }), capabilities: { maxVertexTextures: 0 }, info: { programs: null } } as unknown as WebGLRenderer;

/** Los puntos de unas mallas, cada una ya en su lugar: la persona, y lo que lleva en las manos. */
function juntar(mallas: readonly Mesh<BufferGeometry>[]): { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: number[] } {
  const partes = mallas.map((m) => {
    m.onAfterRender(NO_PUEDE, undefined as unknown as Scene, undefined as unknown as Camera, m.geometry, m.material as never, undefined as never);
    return { m, a: m.geometry.attributes, idx: m.geometry.index!.array, hasta: Math.min(m.geometry.drawRange.count, m.geometry.index!.count) };
  });
  const n = partes.reduce((s, { a }) => s + a.position!.count, 0), van = { pos: new Float32Array(3 * n), nor: new Float32Array(3 * n), col: new Float32Array(3 * n), idx: [] as number[] };
  let desde = 0;
  partes.forEach(({ m, a, idx, hasta }, k) => {
    van.pos.set(a.position!.array, 3 * desde);
    van.nor.set(a.normal!.array, 3 * desde);
    van.col.set(a.color!.array, 3 * desde);
    // La persona ya está donde va. Lo que lleva cuelga de ella.
    const e = m.matrix.elements;
    if (k) for (let i = desde; i < desde + a.position!.count; i++) for (const [q, w] of [[van.pos, 1], [van.nor, 0]] as const) {
      const [x, y, z] = [q[3 * i]!, q[3 * i + 1]!, q[3 * i + 2]!];
      for (let f = 0; f < 3; f++) q[3 * i + f] = e[f]! * x + e[4 + f]! * y + e[8 + f]! * z + e[12 + f]! * w;
    }
    for (let i = 0; i < hasta; i++) van.idx.push(idx[i]! + desde);
    desde += a.position!.count;
  });
  return van;
}

/** Los puntos de la foto, en RGBA, sin fondo. `g` ya está en su lugar y en su pose. */
export function fotoSinPlaca(g: Gente, { izquierda, abajo, ancho, alto }: Marco, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const { malla } = g;
  const hijos = malla.children as Mesh<BufferGeometry>[], { pos, nor, col, idx } = juntar([malla, ...hijos.filter((m) => !m.userData.logo)]), hasta = idx.length;
  const kx = w / ancho, ky = h / alto, cerca = new Float32Array(w * h).fill(-Infinity), cual = new Int32Array(w * h).fill(-1), pa = new Float32Array(w * h), pb = new Float32Array(w * h);
  for (let t = 0; t < hasta; t += 3) {
    const i = 3 * idx[t]!, j = 3 * idx[t + 1]!, l = 3 * idx[t + 2]!;
    const ax = (pos[i]! - izquierda) * kx, ay = h - (pos[i + 1]! - abajo) * ky, bx = (pos[j]! - izquierda) * kx, by = h - (pos[j + 1]! - abajo) * ky, cx = (pos[l]! - izquierda) * kx, cy = h - (pos[l + 1]! - abajo) * ky;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    // Lo que mira para atrás no se ve.
    if (!(area < 0)) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, u = ((bx - X) * (cy - Y) - (by - Y) * (cx - X)) / area, v = ((cx - X) * (ay - Y) - (cy - Y) * (ax - X)) / area, r = 1 - u - v;
      if (u < 0 || v < 0 || r < 0) continue;
      const z = pos[i + 2]! * u + pos[j + 2]! * v + pos[l + 2]! * r, px = y * w + x;
      if (z <= cerca[px]!) continue;
      cerca[px] = z;
      cual[px] = t;
      pa[px] = u;
      pb[px] = v;
    }
  }
  const salida = new Uint8ClampedArray(w * h * 4);
  for (let px = 0; px < w * h; px++) {
    const t = cual[px]!;
    if (t < 0) continue;
    const i = 3 * idx[t]!, j = 3 * idx[t + 1]!, l = 3 * idx[t + 2]!, u = pa[px]!, v = pb[px]!, r = 1 - u - v, en = (q: ArrayLike<number>, e: number): number => q[i + e]! * u + q[j + e]! * v + q[l + e]! * r;
    const n = uni([en(nor, 0), en(nor, 1), en(nor, 2)]), mira = Math.max(0, n[2]), rebota: Tres = [2 * mira * n[0], 2 * mira * n[1], 2 * mira * n[2] - 1], da = punto(n, AL_SOL), punta = Math.max(0, punto(n, MEDIO)) ** 40;
    const ventana = punto(rebota, VENTANA[2]!) > 0 ? paso(0.36, 0.25, Math.abs(punto(rebota, VENTANA[0]!))) * paso(0.46, 0.35, Math.abs(punto(rebota, VENTANA[1]!))) : 0, filo = (1 - mira) ** 3, arriba = n[1] * 0.5 + 0.5, borde = 1 - paso(0, 0.75, Math.abs(da));
    for (let e = 0; e < 3; e++) {
      const llega = (SUELO[e]! + (CIELO[e]! - SUELO[e]!) * arriba + SOL[e]! * Math.max(0, da)) / Math.PI, atraviesa = SOL[e]! * [0.16, 0.06, 0.045][e]! * borde, brillo = (CIELO[e]! + SOL[e]!) / Math.PI;
      salida[4 * px + e] = aSrgb(Math.min(1, en(col, e) * (llega + atraviesa) + brillo * (ventana * 0.3 + filo * (0.1 + 0.26 * arriba) + punta * 0.12)));
    }
    salida[4 * px + 3] = 255;
  }
  // Los logos cosidos en la ropa son mallas aparte, planas y con su dibujo: cada punto de la foto toma el promedio de lo que tapa.
  for (const m of malla.children as Cosidos[]) if (m.userData.logo && m.visible) for (let cual = 0; cual < m.count; cual++) {
    m.getMatrixAt(cual, LUGAR);
    const { width: W, height: H } = m.geometry.parameters, e = LUGAR.elements, dibujo = m.material.map!.image as HTMLCanvasElement, puntos = dibujo.getContext("2d")!.getImageData(0, 0, dibujo.width, dibujo.height).data;
    const [ax, ay, bx, by, z] = [e[0]! * W * kx, -e[1]! * W * ky, e[4]! * H * kx, -e[5]! * H * ky, e[14]!], ox = (e[12]! - izquierda) * kx, oy = h - (e[13]! - abajo) * ky, area = ax * by - ay * bx;
    // De atrás no se ve.
    if (!(area < 0)) continue;
    const n = uni([e[8]!, e[9]!, e[10]!]), da = Math.max(0, punto(n, AL_SOL)), rx = (Math.abs(ax) + Math.abs(bx)) / 2, ry = (Math.abs(ay) + Math.abs(by)) / 2, paso = Math.max(1, dibujo.width / Math.hypot(ax, ay));
    for (let y = Math.max(0, Math.floor(oy - ry)); y < Math.min(h, oy + ry); y++) for (let x = Math.max(0, Math.floor(ox - rx)); x < Math.min(w, ox + rx); x++) {
      const X = x + 0.5 - ox, Y = y + 0.5 - oy, u = (X * by - Y * bx) / area, v = (ax * Y - ay * X) / area, px = y * w + x;
      if (Math.abs(u) > 0.5 || Math.abs(v) > 0.5 || z + e[2]! * W * u + e[6]! * H * v <= cerca[px]!) continue;
      const suma = [0, 0, 0];
      let cuantos = 0;
      for (let j = -paso / 2 + 0.5; j < paso / 2; j++) for (let i = -paso / 2 + 0.5; i < paso / 2; i++) {
        const p = 4 * (Math.min(dibujo.height - 1, Math.max(0, Math.floor((0.5 - v) * dibujo.height + j))) * dibujo.width + Math.min(dibujo.width - 1, Math.max(0, Math.floor((u + 0.5) * dibujo.width + i))));
        cuantos++;
        for (let c = 0; c < 3; c++) suma[c]! += puntos[p + c]!;
      }
      for (let c = 0; c < 3; c++) {
        const claro = suma[c]! / cuantos / 255, suyo = claro <= 0.04045 ? claro / 12.92 : ((claro + 0.055) / 1.055) ** 2.4;
        salida[4 * px + c] = aSrgb(Math.min(1, (suyo * (SUELO[c]! + (CIELO[c]! - SUELO[c]!) * (n[1] * 0.5 + 0.5) + SOL[c]! * da)) / Math.PI));
      }
      salida[4 * px + 3] = 255;
    }
  }
  return salida;
}
