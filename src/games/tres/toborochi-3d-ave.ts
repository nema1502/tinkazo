import { BufferGeometry, Color, ConeGeometry, DoubleSide, Euler, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Quaternion, SphereGeometry, Vector3 } from "three";
import { Instancias } from "./figuras";
import type { Motor3D } from "./motor";
import type { ColibriE } from "./toborochi-3d-mapa";

/**
 * El colibrí del Toborochi: el picaflor esmeralda que se ve en Santa Cruz, verde brillante entero, con el pico rojo de punta negra y
 * la cola azul acero. Son dos llamadas de dibujo: el cuerpo, en una sola pieza con el color en cada vértice, y las alas.
 *
 * Mira hacia +x y una unidad es la mitad de su cuerpo: de la cola a la punta del pico mide unas 4,3. No decide nada: el 2D dice
 * dónde está, hacia dónde mira y cuánto aletea.
 */

/** Junta piezas en una sola geometría, cada una con sus colores: de arriba (`claro`) a abajo (`oscuro`). */
export function juntar(piezas: readonly { geo: BufferGeometry; claro: number; oscuro?: number; m: Matrix4 }[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const v = new Vector3(), w = new Vector3(), c = new Color(), a = new Color(), b = new Color();
  for (const { geo, claro, oscuro, m } of piezas) {
    const suelta = geo.index ? geo.toNonIndexed() : geo, P = suelta.getAttribute("position"), N = suelta.getAttribute("normal");
    a.setHex(claro);
    b.setHex(oscuro ?? claro);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      w.fromBufferAttribute(N, i).transformDirection(m);
      pos.push(v.x, v.y, v.z);
      nor.push(w.x, w.y, w.z);
      c.copy(b).lerp(a, Math.max(0, Math.min(1, 0.5 + 0.75 * w.y)));
      col.push(c.r, c.g, c.b);
    }
    if (suelta !== geo) suelta.dispose();
    geo.dispose();
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

function cuerpo(): BufferGeometry {
  const en = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, 0, rz)), new Vector3(sx, sy, sz));
  const bola = (a = 14, b = 10): BufferGeometry => new SphereGeometry(1, a, b);
  /** Un cono acostado, con la punta hacia +x o hacia -x, que empieza en el cero. */
  const punta = (hacia: 1 | -1): BufferGeometry => {
    const c = new ConeGeometry(1, 1, 8, 1);
    c.rotateZ((-hacia * Math.PI) / 2);
    c.translate(hacia * 0.5, 0, 0);
    return c;
  };
  const VERDE = 0x25d98b, HONDO = 0x0a7a55, PECHO = 0x5ff0b0, ACERO = 0x3f6fd0, ACERO_HONDO = 0x182f6b;
  return juntar([
    { geo: bola(), claro: VERDE, oscuro: HONDO, m: en(-0.02, 0, 0, 0.98, 0.46, 0.47, 0.06) },
    { geo: bola(12, 8), claro: VERDE, oscuro: PECHO, m: en(0.56, 0.02, 0, 0.56, 0.4, 0.42, 0.24) },
    { geo: bola(), claro: 0x3df0a4, oscuro: 0x12a06d, m: en(1.02, 0.17, 0, 0.39, 0.37, 0.37) },
    // El ojo, con su brillo, de cada lado.
    ...[1, -1].flatMap((l) => [
      { geo: bola(8, 6), claro: 0x120d1c, m: en(1.13, 0.24, 0.29 * l, 0.1, 0.1, 0.09) },
      { geo: bola(6, 4), claro: 0xffffff, m: en(1.16, 0.275, 0.36 * l, 0.034, 0.034, 0.03) },
    ]),
    // El pico: rojo, con la punta negra.
    { geo: punta(1), claro: 0xff5a4a, oscuro: 0xc9222a, m: en(1.3, 0.13, 0, 1.26, 0.115, 0.115, -0.03) },
    { geo: punta(1), claro: 0x2a2230, oscuro: 0x15101c, m: en(2.08, 0.107, 0, 0.48, 0.058, 0.058, -0.03) },
    // La cola: dos plumas azul acero que se abren.
    ...[1, -1].map((l) => ({ geo: punta(-1), claro: ACERO, oscuro: ACERO_HONDO, m: new Matrix4().compose(new Vector3(-0.62, 0.02, 0.09 * l), new Quaternion().setFromEuler(new Euler(0, 0.16 * l, 0.1)), new Vector3(1.2, 0.09, 0.24)) })),
  ]);
}

/** Un ala de largo 1, hacia +x: ancha cerca del hombro y afinada, con la punta hacia atrás. */
function ala(): BufferGeometry {
  const borde: readonly (readonly [number, number])[] = [[0, 0.1], [0.3, 0.2], [0.62, 0.17], [0.88, 0.05], [1, -0.08]], filo: readonly (readonly [number, number])[] = [[0, -0.12], [0.3, -0.2], [0.62, -0.19], [0.88, -0.15], [1, -0.08]];
  const pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [a, b, c, d] = [borde[i]!, borde[i + 1]!, filo[i]!, filo[i + 1]!];
    pos.push(a[0], a[1], 0, c[0], c[1], 0, b[0], b[1], 0, b[0], b[1], 0, c[0], c[1], 0, d[0], d[1], 0);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  return g;
}

export interface Ave {
  readonly grupo: Group;
  /** Lo acomoda como dice el 2D, con el lugar ya en el mundo del dibujo. `mide`: más chico, si se lo trae más cerca de quien mira. */
  poner(c: ColibriE, t: number, x: number, y: number, z: number, mide?: number): void;
}

export function crearAve(motor: Motor3D): Ave {
  const B = motor.basura, grupo = new Group();
  grupo.add(new Mesh(B.add(cuerpo()), B.add(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x0d5a3c, emissiveIntensity: 0.55 }))));
  const matAla = B.add(new MeshBasicMaterial({ color: 0xe6fff4, transparent: true, opacity: 0.42, side: DoubleSide, depthWrite: false }));
  const alas = new Instancias(B.add(ala()), matAla, 6, B);
  alas.usar(6);
  grupo.add(alas.malla);
  const o = new Object3D(), volando = new Color(0xe6fff4), plegada = new Color(0x1c6a52);
  return {
    grupo,
    poner(c, t, x, y, z, mide = 1) {
      grupo.visible = c.visible;
      if (!c.visible) return;
      const p = c.posado, giro = (1 - Math.max(-1, Math.min(1, c.mira))) / 2;
      grupo.position.set(x, y, z);
      grupo.scale.setScalar(c.escala * mide);
      // Se da vuelta por adelante, y no de golpe. Posado, levanta la cabeza hacia la copa.
      grupo.rotation.set(0, -Math.PI * giro, Math.sin(t * 5) * 0.04 * c.aleteo + 0.5 * p + 0.03 * p * Math.sin(t * 1.7), "YXZ");
      matAla.opacity = 0.42 + 0.5 * p;
      matAla.color.copy(volando).lerp(plegada, p);
      let i = 0;
      for (const l of [1, -1]) for (const abre of [-0.4, 0, 0.4]) {
        // En el aire, tres aspas de cada lado que tiemblan: nunca un aleteo cuadro a cuadro, que sería un destello.
        const vuelo = Math.PI - 0.95 + abre + Math.sin(t * 30 + (l > 0 ? 0 : 1.7)) * 0.08 * c.aleteo, quieta = Math.PI + 0.05 + abre * 0.08;
        o.position.set(0.16, 0.2 - 0.06 * p, 0.2 * l + 0.17 * l * p);
        o.rotation.set(0, l * (0.34 * (1 - p) + 0.02 * p), vuelo + (quieta - vuelo) * p, "YXZ");
        o.scale.set(1.75 - 0.35 * p, 1.7 - 0.5 * p, 1);
        o.updateMatrix();
        alas.ponerMatriz(i++, o.matrix);
      }
      alas.fin();
    },
  };
}
