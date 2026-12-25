import { Box3, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Camera, type Mesh, type Object3D, type Scene } from "three";
import { vi } from "vitest";
import { ajustesDeLaCaja, type Caja3D } from "../tres/caja";
import type { Ajustes3D } from "../tres/calidad";
import { FILA } from "../tres/gente/vinilo";
import type { Edicion } from "./carrera-edicion";
import { ZC, escala3D, type Corredora3D, type Entrada3D, type Geometria3D, type Quienes3D, type Vista3D } from "./carrera-3d-mapa";

/** La escena 3D de verdad para las pruebas, con una placa de video y un lienzo de mentira (`jsdom`): se arma entera y no se pinta nada. */

/** Se acuerda de lo que le ponen (el grosor del trazo hace falta para saber dónde terminan las letras) y mide cualquier texto igual. */
function pincel(canvas: HTMLCanvasElement): unknown {
  const puesto: Record<PropertyKey, unknown> = { canvas, measureText: () => ({ width: 200 }) };
  return new Proxy(puesto, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => undefined })), set: (o, k, v) => ((o[k] = v), true) });
}

/** Lo que se le pidió a la placa de mentira: armar un programa o dibujar, en la pantalla o aparte, y de qué. */
export interface PedidoALaPlaca { hace: "arma" | "dibuja"; aparte: boolean; que: Object3D }
export interface EscenaDePrueba { vista: Vista3D; placa: PedidoALaPlaca[]; frame(e: Partial<Entrada3D>): Scene }

/** Arma la vista con un lienzo de mentira: los letreros y la gente se pintan en uno, y sin él no estarían en la escena. */
export async function escenaDePrueba(g: Geometria3D, quienes?: Quienes3D, edicion?: Edicion, ajustes: Partial<Ajustes3D> = {}): Promise<EscenaDePrueba> {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) { return pincel(this) as never; });
  const { crearVista3D } = await import("./carrera-3d");
  const visto: { escena?: Scene } = {}, placa: PedidoALaPlaca[] = [];
  let aparte = false;
  const renderer = {
    domElement: {}, shadowMap: {}, setPixelRatio: () => undefined, getPixelRatio: () => 1, setSize: () => undefined, getContextAttributes: () => ({}), setRenderTarget: (t: unknown) => void (aparte = !!t),
    getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(800, 450), compile: (que: Object3D) => void placa.push({ hace: "arma", aparte, que }), info: { programs: [] }, initTexture: () => undefined, initRenderTarget: () => undefined,
    getClearColor: () => undefined, getClearAlpha: () => 1, setClearColor: () => undefined, clear: () => undefined,
    // La foto de llegada se revela en una escena suya, con un solo plano: la del mundo es la que tiene luces y más de una cosa.
    render: (e: Scene) => {
      placa.push({ hace: "dibuja", aparte, que: e });
      if (e.children.length > 1) visto.escena = e;
    },
  };
  const caja = { renderer, canvas: {}, ajustes: { ...ajustesDeLaCaja(1), ...ajustes }, limpiar: () => undefined, soltar: () => undefined } as unknown as Caja3D;
  const vista = crearVista3D({ lienzoPixi: {} as HTMLCanvasElement, geometria: () => g, colores: () => ({ pelaje: 0xffffff, manta: 0xff0000 }), auditar: false, tema: "claro", caja, ...(quienes ? { quienes } : {}), ...(edicion ? { edicion } : {}) });
  return {
    vista,
    placa,
    frame(e) {
      vista.frame({ t: 0, w: 800, h: 450, u: g.u, cam: { x: 0, y: 0, zoom: 1, rot: 0 }, gente: [], borla: null, campeona: -1, corona: -1, efectos: [], horas: [], ...e });
      if (!visto.escena) throw new Error("la vista no dibujó nada");
      visto.escena.updateMatrixWorld(true);
      return visto.escena;
    },
  };
}

/** Dónde cae en la pantalla de `w` por `h` la caja de la pieza que se llama `que`, con la cámara de la escena. */
export function enLaPantalla(escena: Scene, que: string, w: number, h: number): { x0: number; x1: number; y0: number; y1: number } | null {
  const camara = escena.children.find((o) => (o as Camera).isCamera) as Camera, xs: number[] = [], ys: number[] = [], v = new Vector3();
  escena.traverse((o) => {
    if (o.userData.que !== que) return;
    const p = (o as Mesh).geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camara);
      xs.push(((v.x + 1) / 2) * w);
      ys.push(((1 - v.y) / 2) * h);
    }
  });
  return xs.length ? { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } : null;
}

type Lados = [Vector3, Vector3, Vector3];
/** Recorre los triángulos de una malla: `punto` pone en el vector dónde cae un vértice en el mundo. */
function triangulos(geo: BufferGeometry, punto: (i: number, v: Vector3) => void, usar: (t: Lados) => void, sirve: (i: number) => boolean = () => true): void {
  const idx = geo.getIndex(), n = idx ? idx.count : geo.getAttribute("position").count, t: Lados = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i + 2 < n; i += 3) {
    if (!sirve(idx ? idx.getX(i) : i)) continue;
    for (let j = 0; j < 3; j++) punto(idx ? idx.getX(i + j) : i + j, t[j]!);
    usar(t);
  }
}

function recorrerLlama(escena: Scene, cual: number, usar: (t: Lados) => void): void {
  const m = new Matrix4();
  escena.traverse((o) => {
    const malla = o as InstancedMesh;
    if (!malla.isInstancedMesh || malla.userData.figura !== "llama") return;
    const de = malla.userData.de as (i: number) => number, p = malla.geometry.getAttribute("position");
    for (let i = 0; i < malla.count; i++) if (de(i) === cual) {
      malla.getMatrixAt(i, m);
      m.premultiply(malla.matrixWorld);
      triangulos(malla.geometry, (k, v) => void v.fromBufferAttribute(p, k).applyMatrix4(m), usar);
    }
  });
}

/** Con la misma cuenta que hace la placa. Es de la primera sala que se dibuja: la del grupo que llega a la recta. */
function recorrerJinete(escena: Scene, cual: number, usar: (t: Lados) => void): void {
  let listo = false;
  escena.traverse((o) => {
    const datos = ((o as Mesh).material as { userData?: { datos?: Float32Array } } | undefined)?.userData?.datos;
    if (!datos || listo) return;
    listo = true;
    const { position, hueso, quien } = (o as Mesh).geometry.attributes, f0 = cual * FILA * 4;
    const seVe = (h: number): boolean => datos[f0 + h * 12] !== 0 || datos[f0 + h * 12 + 1] !== 0 || datos[f0 + h * 12 + 2] !== 0;
    triangulos((o as Mesh).geometry, (i, v) => {
      const w = hueso!.getZ(i) / 255, p = [0, 0, 0];
      for (const [h, parte] of [[hueso!.getX(i), 1 - w], [hueso!.getY(i), w]] as const) for (let f = 0; f < 3; f++) {
        const q = f0 + h * 12 + f * 4;
        p[f]! += parte * (datos[q]! * position!.getX(i) + datos[q + 1]! * position!.getY(i) + datos[q + 2]! * position!.getZ(i) + datos[q + 3]!);
      }
      v.set(p[0]!, p[1]!, p[2]!);
    }, usar, (i) => quien!.getX(i) === cual && seVe(hueso!.getX(i)));
  });
}

const cajaDe = (recorrer: typeof recorrerLlama) => (escena: Scene, cual = 0): Box3 => {
  const caja = new Box3();
  recorrer(escena, cual, (t) => t.forEach((v) => void caja.expandByPoint(v)));
  return caja;
};
/** Lo que ocupa la llama `cual` de la escena, punto por punto y sin su sombra, en unidades del mundo 3D. */
export const cajaDeLaLlama = cajaDe(recorrerLlama);
/** Lo que ocupa quien monta en la llama `cual`. */
export const cajaDelJinete = cajaDe(recorrerJinete);

/** Lo mismo, cortado en rebanadas de `alto` desde el suelo: una cabeza que pasa por encima de un lomo no lo toca. */
const rebanadas = (recorrer: typeof recorrerLlama) => (escena: Scene, cual: number, alto: number): Box3[] => {
  const cajas: Box3[] = [];
  recorrer(escena, cual, (t) => {
    const ys = t.map((v) => v.y), a = Math.max(0, Math.floor(Math.min(...ys) / alto)), b = Math.max(0, Math.floor(Math.max(...ys) / alto));
    for (let i = a; i <= b; i++) t.forEach((v) => void (cajas[i] ??= new Box3()).expandByPoint(v));
  });
  return cajas;
};
export const rebanadasDeLaLlama = rebanadas(recorrerLlama);
export const rebanadasDelJinete = rebanadas(recorrerJinete);

/** Cuánto se mete, como mucho, quien monta en el cuello o en la cabeza de su llama, en las unidades del dibujo de ella: la lana contra lo que hay de cuerpo, de a franjas de dos unidades. */
export function seMeteEnSuCuello(escena: Scene, cual: number): number {
  const FRANJA = 2, m = new Matrix4(), v = new Vector3(), puntos: Vector3[] = [];
  let peor = 0;
  recorrerJinete(escena, cual, (t) => t.forEach((p) => void puntos.push(p.clone())));
  escena.traverse((o) => {
    const malla = o as InstancedMesh;
    if (!malla.isInstancedMesh || malla.userData.figura !== "llama" || (malla.userData.que !== "cuello" && malla.userData.que !== "cabeza")) return;
    const de = malla.userData.de as (i: number) => number, p = malla.geometry.getAttribute("position"), franjas = new Map<number, Box3>();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = Math.floor(v.y / FRANJA);
      franjas.set(k, (franjas.get(k) ?? new Box3()).expandByPoint(v));
    }
    for (let i = 0; i < malla.count; i++) if (de(i) === cual) {
      malla.getMatrixAt(i, m);
      m.premultiply(malla.matrixWorld).invert();
      for (const punto of puntos) {
        const f = franjas.get(Math.floor(v.copy(punto).applyMatrix4(m).y / FRANJA));
        if (f) peor = Math.max(peor, Math.min(v.x - f.min.x, f.max.x - v.x, v.z - f.min.z, f.max.z - v.z));
      }
    }
  });
  return peor;
}

/** Cuánto ocupa algo desde los pies de una llama, hacia cada lado, en las unidades de su dibujo. */
export interface Medida { atras: number; adelante: number; costado: number; alto: number }

/** Una caja del mundo 3D, contada desde los pies de `c` y en las unidades de su dibujo. */
export function enSuDibujo(caja: Box3, c: Pick<Corredora3D, "x" | "y" | "esc">, u: number, porTamano: number): Medida {
  const s = escala3D(u), k = c.esc * porTamano * s, x = c.x * s, z = c.y * s * ZC;
  return { atras: (x - caja.min.x) / k, adelante: (caja.max.x - x) / k, costado: Math.max(caja.max.z - z, z - caja.min.z) / k, alto: caja.max.y / k };
}
