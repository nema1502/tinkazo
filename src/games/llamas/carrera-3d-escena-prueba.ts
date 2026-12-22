import { Box3, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Mesh, type Scene } from "three";
import { vi } from "vitest";
import { ajustesDeLaCaja, type Caja3D } from "../tres/caja";
import { FILA } from "../tres/gente/vinilo";
import { ZC, escala3D, type Corredora3D, type Entrada3D, type Geometria3D, type Quienes3D, type Vista3D } from "./carrera-3d-mapa";

/** La escena 3D de verdad para las pruebas, con una placa de video y un lienzo de mentira (`jsdom`): se arma entera y no se pinta nada. */

/** Se acuerda de lo que le ponen (el grosor del trazo hace falta para saber dónde terminan las letras) y mide cualquier texto igual. */
function pincel(canvas: HTMLCanvasElement): unknown {
  const puesto: Record<PropertyKey, unknown> = { canvas, measureText: () => ({ width: 200 }) };
  return new Proxy(puesto, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => undefined })), set: (o, k, v) => ((o[k] = v), true) });
}

export interface EscenaDePrueba { vista: Vista3D; frame(e: Partial<Entrada3D>): Scene }

/** Arma la vista con un lienzo de mentira: los letreros y la gente se pintan en uno, y sin él no estarían en la escena. */
export async function escenaDePrueba(g: Geometria3D, quienes?: Quienes3D): Promise<EscenaDePrueba> {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) { return pincel(this) as never; });
  const { crearVista3D } = await import("./carrera-3d");
  const visto: { escena?: Scene } = {};
  const renderer = {
    domElement: {}, shadowMap: {}, setPixelRatio: () => undefined, getPixelRatio: () => 1, setSize: () => undefined, getContextAttributes: () => ({}), setRenderTarget: () => undefined,
    getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(800, 450), compile: () => undefined, initRenderTarget: () => undefined,
    render: (e: Scene) => void (visto.escena = e),
  };
  const caja = { renderer, canvas: {}, ajustes: ajustesDeLaCaja(1), limpiar: () => undefined, soltar: () => undefined } as unknown as Caja3D;
  const vista = crearVista3D({ lienzoPixi: {} as HTMLCanvasElement, geometria: () => g, colores: () => ({ pelaje: 0xffffff, manta: 0xff0000 }), auditar: false, tema: "claro", caja, ...(quienes ? { quienes } : {}) });
  return {
    vista,
    frame(e) {
      vista.frame({ t: 0, w: 800, h: 450, u: g.u, cam: { x: 0, y: 0, zoom: 1, rot: 0 }, gente: [], borla: null, campeona: -1, corona: -1, efectos: [], horas: [], ...e });
      if (!visto.escena) throw new Error("la vista no dibujó nada");
      visto.escena.updateMatrixWorld(true);
      return visto.escena;
    },
  };
}

const sumar = (caja: Box3, geo: BufferGeometry, matriz: Matrix4, v: Vector3): void => {
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) caja.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(matriz));
};

/** Lo que ocupa la llama `cual` de la escena, punto por punto y sin su sombra, en unidades del mundo 3D. */
export function cajaDeLaLlama(escena: Scene, cual = 0): Box3 {
  const caja = new Box3(), m = new Matrix4(), v = new Vector3();
  escena.traverse((o) => {
    const malla = o as InstancedMesh;
    if (!malla.isInstancedMesh || malla.userData.figura !== "llama") return;
    const de = malla.userData.de as (i: number) => number;
    for (let i = 0; i < malla.count; i++) if (de(i) === cual) {
      malla.getMatrixAt(i, m);
      sumar(caja, malla.geometry, m.premultiply(malla.matrixWorld), v);
    }
  });
  return caja;
}

/** Lo que ocupa quien monta en la llama `cual`, con la misma cuenta que hace la placa. */
export function cajaDelJinete(escena: Scene, cual = 0): Box3 {
  const caja = new Box3(), v = new Vector3();
  escena.traverse((o) => {
    const datos = ((o as Mesh).material as { userData?: { datos?: Float32Array } } | undefined)?.userData?.datos;
    if (!datos || !caja.isEmpty()) return;
    const { position, hueso, quien } = (o as Mesh).geometry.attributes;
    for (let i = 0; i < quien!.count; i++) {
      if (quien!.getX(i) !== cual) continue;
      const f0 = cual * FILA * 4, w = hueso!.getZ(i) / 255, p = [0, 0, 0], a = f0 + hueso!.getX(i) * 12;
      if (!datos[a] && !datos[a + 1] && !datos[a + 2]) continue;
      for (const [h, parte] of [[hueso!.getX(i), 1 - w], [hueso!.getY(i), w]] as const) for (let f = 0; f < 3; f++) {
        const q = f0 + h * 12 + f * 4;
        p[f]! += parte * (datos[q]! * position!.getX(i) + datos[q + 1]! * position!.getY(i) + datos[q + 2]! * position!.getZ(i) + datos[q + 3]!);
      }
      caja.expandByPoint(v.set(p[0]!, p[1]!, p[2]!));
    }
  });
  return caja;
}

/** Cuánto ocupa algo desde los pies de una llama, hacia cada lado, en las unidades de su dibujo. */
export interface Medida { atras: number; adelante: number; costado: number; alto: number }

/** Una caja del mundo 3D, contada desde los pies de `c` y en las unidades de su dibujo. */
export function enSuDibujo(caja: Box3, c: Pick<Corredora3D, "x" | "y" | "esc">, u: number, porTamano: number): Medida {
  const s = escala3D(u), k = c.esc * porTamano * s, x = c.x * s, z = c.y * s * ZC;
  return { atras: (x - caja.min.x) / k, adelante: (caja.max.x - x) / k, costado: Math.max(caja.max.z - z, z - caja.min.z) / k, alto: caja.max.y / k };
}
