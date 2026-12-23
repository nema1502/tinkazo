import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, type Scene, SphereGeometry, Vector3,
  type CanvasTexture,
} from "three";
import type { Postura } from "../tres/gente/poses";
import { juntar, materialDelAguayo, vestir } from "./carrera-3d-llama";

/**
 * Lo que tiende quien se queda de picnic: su aguayo, con el tejido y el color del que llevaba su llama, y encima la comida para compartir. Todos los
 * aguayos son un dibujo y toda la comida, otro. No decide nada: dónde y cuándo viene de `carrera-picnic.ts`.
 */

type Pierna = Postura["piernas"][0];
type P3 = Postura["pecho"];

interface Guarda { add<T extends { dispose(): void }>(x: T): T }

/** Un aguayo de 1 por 1 que se desenrolla: `z` va de 0, donde está la llama, a 1. */
function geoTendido(): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [], NX = 6, NZ = 26;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    pos.push(i / NX - 0.5, 0, j / NZ);
    nor.push(0, 1, 0);
    uv.push(i / NX, j / NZ);
    if (i < NX && j < NZ) {
      const a = j * (NX + 1) + i, b = a + NX + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Los flecos de los dos costados.
  for (const l of [-1, 1]) for (let i = 0; i < 18; i++) {
    const z = (i + 0.5) / 18, k = pos.length / 3;
    pos.push(l * 0.5, 0, z - 0.016, l * 0.5, 0, z + 0.016, l * 0.535, 0, z);
    for (let q = 0; q < 3; q++) nor.push(0, 1, 0);
    uv.push(0, z, 0, z, 0, z);
    idx.push(...(l < 0 ? [k, k + 2, k + 1] : [k, k + 1, k + 2]).reverse());
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Lo que pasa del borde de lo desenrollado va envuelto en un rollo, que se afina hasta terminar. */
const ENROLLA = (v: string): string => v
  .replace("void main() {", "attribute float abre;\nvoid main() {")
  .replace("#include <uv_vertex>", `#include <uv_vertex>
#ifdef USE_MAP
vMapUv.x *= length( instanceMatrix[ 0 ] ) / length( instanceMatrix[ 2 ] );
#endif`)
  .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
float falta = max( 0.0, position.z - abre ), radio = 0.03 + 0.085 * ( 1.0 - abre ), vuelta = falta / radio, suyo = radio * max( 0.35, 1.0 - 0.045 * vuelta );
if ( falta > 0.0 ) objectNormal = vec3( 0.0, cos( vuelta ), -sin( vuelta ) );`)
  .replace("#include <begin_vertex>", `vec3 transformed = position;
if ( falta > 0.0 ) { transformed.z = abre + suyo * sin( vuelta ); transformed.y = radio - suyo * cos( vuelta ); }
else transformed.y = 0.006 * sin( position.x * 21.0 + position.z * 13.0 );`);

type RGB = readonly [number, number, number];
const luz = (hex: number): RGB => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
/** Papas, dos choclos y un queso, en las unidades del muñeco y con el cero en el medio del piso. `simple`: lo mismo con la cuarta parte de las caras, para un equipo justo. */
function geoComida(simple: boolean): BufferGeometry {
  const [a, b, c] = simple ? [5, 4, 8] : [9, 7, 14];
  const papa = luz(0xa06a3c), papa2 = luz(0x7d4a55), choclo = luz(0xfff0c2), hoja = luz(0x5f9e45), queso = luz(0xfffaf0), plato = luz(0xb5533c), partes: BufferGeometry[] = [];
  partes.push(vestir(new CylinderGeometry(6.6, 5, 1.3, c).translate(-6.2, 0.75, -1), plato));
  for (const [x, y, z, r, color] of [[-8.6, 2.6, -2.6, 2.3, papa], [-4.2, 2.6, -2.8, 2.1, papa2], [-6.2, 2.7, 1.6, 2.5, papa], [-6.3, 5, -1.2, 2.1, papa2]] as const) partes.push(vestir(new SphereGeometry(1, a, b).scale(r * 1.2, r * 0.92, r).translate(x, y, z), color, { rulos: 0.03, blando: true }));
  for (const [x, z, giro] of [[5.4, 4.2, 0.35], [6.4, 0.4, -0.2]] as const) {
    partes.push(vestir(new SphereGeometry(1, a, simple ? b : 10).scale(5.6, 1.9, 1.9).translate(1.2, 1.9, 0).rotateY(giro).translate(x, 0, z), choclo, { caras: 0.09, semilla: 3 }));
    for (const l of [-1, 1]) partes.push(vestir(new ConeGeometry(1.9, 7.5, simple ? 3 : 5, 1, simple).rotateZ(Math.PI / 2 + 0.12).rotateX(l * 0.9).translate(-3.6, 1.6, l * 1.1).rotateY(giro).translate(x, 0, z), hoja, { caras: 0.1 }));
  }
  partes.push(vestir(new CylinderGeometry(4.1, 4.3, 3.1, c).translate(5.8, 1.6, -5.6), queso, { blando: true }));
  return juntar(partes);
}

export interface Tendal3D {
  /** Tiende el de la persona `i` desde (x, y, z), hacia quien mira, con `abre` desenrollado. La comida va corrida `corre` a un lado y `adelante` del fondo, de 0 a 1. Con `abre` en 0 no hay nada. */
  poner(i: number, e: { x: number; y: number; z: number; ancho: number; hondo: number; abre: number; comida: number; tamano: number; corre: number; adelante: number }): void;
  sacar(i: number): void;
  /** La vista de frente angosta la pista alrededor de `z`: los aguayos van con ella. */
  angostar(a: { z: number; k: number } | null): void;
  /** Con la comida más simple, en un equipo justo. */
  liviana(on: boolean): void;
  fin(): void;
  destruir(): void;
}

/** `cuantos` es cuántos aguayos puede haber a la vez, como mucho. A la placa van solo los que están tendidos. */
export function crearTendal(escena: Scene, tela: CanvasTexture | null, cuantos: number, colorDe: (persona: number) => number, liviano: boolean): Tendal3D {
  const cosas: { dispose(): void }[] = [], b: Guarda = { add: (x) => (cosas.push(x), x) }, n = Math.max(1, cuantos), abre = new InstancedBufferAttribute(new Float32Array(n), 1), geo = b.add(geoTendido());
  abre.setUsage(DynamicDrawUsage);
  geo.setAttribute("abre", abre);
  const telas = new InstancedMesh(geo, materialDelAguayo(b, tela, ENROLLA), n), comidas = [b.add(geoComida(false)), b.add(geoComida(true))] as const, comida = new InstancedMesh<BufferGeometry>(comidas[liviano ? 1 : 0], b.add(new MeshLambertMaterial({ vertexColors: true })), n);
  const m = new Matrix4(), nada = new Matrix4().makeScale(0, 0, 0), p = new Vector3(), q = new Quaternion(), e3 = new Vector3(), color = new Color(), eje = new Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) telas.setColorAt(i, color.setHex(0xffffff));
  /** De quién es cada lugar de la lista que va a la placa, y qué lugar tiene cada uno. */
  const de: number[] = [], lugar = new Map<number, number>();
  for (const malla of [telas, comida]) {
    malla.frustumCulled = false;
    malla.receiveShadow = true;
    malla.instanceMatrix.setUsage(DynamicDrawUsage);
    malla.userData.aparte = true;
    malla.count = 0;
    cosas.push(malla);
    escena.add(malla);
  }
  telas.userData.que = "aguayos";
  let cambio = true;
  const t: Tendal3D = {
    poner(i, e) {
      if (e.abre <= 0) return t.sacar(i);
      cambio = true;
      let k = lugar.get(i);
      if (k === undefined) {
        lugar.set(i, (k = de.push(i) - 1));
        telas.setColorAt(k, color.setHex(colorDe(i)));
      }
      telas.setMatrixAt(k, m.compose(p.set(e.x, e.y, e.z), q.identity(), e3.set(e.ancho, e.hondo, e.hondo)));
      abre.setX(k, e.abre);
      comida.setMatrixAt(k, e.comida > 0 ? m.compose(p.set(e.x + e.corre, e.y, e.z + e.adelante * e.hondo), q.setFromAxisAngle(eje, 0.5 * Math.sin(i * 2.4)), e3.setScalar(e.tamano * e.comida)) : nada);
    },
    sacar(i) {
      const k = lugar.get(i), ultimo = de.length - 1;
      if (k === undefined) return;
      cambio = true;
      // El último de la lista pasa al lugar que quedó libre.
      const pasa = de[ultimo] as number;
      for (const malla of [telas, comida]) {
        malla.getMatrixAt(ultimo, m);
        malla.setMatrixAt(k, m);
      }
      abre.setX(k, abre.getX(ultimo));
      telas.getColorAt(ultimo, color);
      telas.setColorAt(k, color);
      de[k] = pasa;
      lugar.set(pasa, k);
      de.length = ultimo;
      lugar.delete(i);
    },
    angostar(a) {
      for (const malla of [telas, comida]) {
        malla.scale.z = a?.k ?? 1;
        malla.position.z = a ? a.z * (1 - a.k) : 0;
      }
    },
    liviana: (on) => void (comida.geometry = comidas[on ? 1 : 0]),
    fin() {
      if (!cambio) return;
      cambio = false;
      telas.count = comida.count = de.length;
      if (telas.instanceColor) telas.instanceColor.needsUpdate = true;
      abre.needsUpdate = telas.instanceMatrix.needsUpdate = comida.instanceMatrix.needsUpdate = true;
    },
    destruir() {
      telas.removeFromParent();
      comida.removeFromParent();
      for (const c of cosas) c.dispose();
    },
  };
  return t;
}

/** Las piernas cruzadas en el piso: hacia dónde van el muslo y la canilla de cada lado. */
const CRUZADAS: Postura["piernas"] = [[[0.74, -0.3, 0.62], [-0.72, -0.16, 0.66]], [[0.7, -0.3, 0.66], [-0.5, -0.12, 0.86]]];
/** Sentado en el piso con las piernas cruzadas. `come`, de 0 a 1, es cuánto se lleva la mano a la boca, y `k` cuánto le falta para estar sentado, con 1 del todo. */
export function sentadoEnElPiso(p: Postura, come: number, k = 1): void {
  const entre = (a: Pierna, b: Pierna): Pierna => a.map((v, i) => v.map((q, j) => q + ((b[i] as P3)[j] as number - q) * k)) as unknown as Pierna;
  p.piernas = [entre(p.piernas[0], CRUZADAS[0]), entre(p.piernas[1], CRUZADAS[1])];
  p.pecho = [0.05 + 0.05 * come, p.pecho[1], 0];
  if (come <= 0) return;
  const a = p.brazos[0], va = (x: number, y: number): number => x + (y - x) * come;
  p.brazos = [{ mano: [va(a.mano[0], 6.4), va(a.mano[1], 28.4), va(a.mano[2], 17)], fija: 1, codo: [1, -0.7, 0], dedos: [-0.62, 0.7, 0.05], palma: [-0.4, 0, -0.9] }, p.brazos[1]];
  p.puno = [0.7 * come, p.puno[1]];
  if (come > 0.8) p.boca = 4;
}
