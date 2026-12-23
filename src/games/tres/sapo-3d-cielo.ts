import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, SphereGeometry,
} from "three";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { Fusion, ruido, type Tema } from "./sapo-3d-luz";
import { texturaBlanda } from "./sapo-3d-texturas";

/**
 * Lo que se ve detrás de la tapia del patio del sapo: el cielo, los cerros en tres capas con su bruma, el pueblo con la torre de la
 * iglesia y, de noche, la luna y las estrellas. Está lejísimos: va colgado de la cámara y `sapo-3d-patio.ts` lo apoya en el filo de
 * la tapia. Todo es una sola malla con el color en los vértices, más la luna, su halo y las estrellas.
 */

type Tramos = readonly (readonly [number, number])[];

/** El cielo por altura (el seno del ángulo), los cerros de atrás para adelante y el pueblo. */
const CIELO: Record<Tema, { tramos: Tramos; bruma: number; cerros: readonly [number, number, number]; astro: number; halo: number; casa: number; techo: number; ventana: number }> = {
  oscuro: {
    tramos: [[-1, 0xd98a72], [0, 0xe59c78], [0.045, 0xb06f90], [0.1, 0x65508f], [0.2, 0x353578], [0.5, 0x1a1d4c], [1, 0x101233]],
    bruma: 0xe59c78, cerros: [0x7a5590, 0x4d3d78, 0x322d5c], astro: 0xfff3cf, halo: 0xffd9a0, casa: 0x282350, techo: 0x3a2f62, ventana: 0xffc26a,
  },
  claro: {
    tramos: [[-1, 0xfff1d8], [0, 0xfff1d8], [0.05, 0xdff0ee], [0.12, 0xa9d9ee], [0.3, 0x6cbbe4], [0.7, 0x4a9fd6], [1, 0x3f90cb]],
    bruma: 0xfff1d8, cerros: [0xa3c8cc, 0x86b89c, 0x5f9f74], astro: 0xfffbe6, halo: 0xfff6d0, casa: 0xf2dfc4, techo: 0xc97450, ventana: 0x7c98a2,
  },
};

function enTramos(tramos: Tramos, k: number, sale: Color, otro: Color): void {
  for (let i = 1; i < tramos.length; i++) {
    const [a, ca] = tramos[i - 1] as readonly [number, number], [b, cb] = tramos[i] as readonly [number, number];
    if (k > b && i < tramos.length - 1) continue;
    sale.setHex(ca).lerp(otro.setHex(cb), Math.min(1, Math.max(0, (k - a) / (b - a))));
    return;
  }
}

export interface CieloDelSapo {
  grupo: Group;
  /** Los que se apagan con el golpe, junto con el resto del mundo. */
  materiales: MeshBasicMaterial[];
  /** Las estrellas a la hora `t`. */
  titilar(t: number): void;
}

export function armarCielo(motor: Pick<Motor3D, "basura">, tema: Tema): CieloDelSapo {
  const B = motor.basura, P = CIELO[tema], noche = tema === "oscuro";
  const grupo = new Group(), c = new Color(), bruma = new Color(P.bruma), f = new Fusion(tema, `cielo ${tema}`), o = new Object3D();

  /* ---------------------------------------------------------------- la cúpula y los cerros */
  const R = 900, domo = new SphereGeometry(R, 14, 40);
  const ix = domo.getIndex() as BufferAttribute;
  // Se mira desde adentro: se da vuelta el orden de cada cara.
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i);
    ix.setX(i, ix.getX(i + 1));
    ix.setX(i + 1, a);
  }
  f.sumar(domo, { luz: false, color: (p, _n, s) => enTramos(P.tramos, p.y / R, s, c) });
  /** Una silueta: los cerros a la distancia `r`, con el alto en tangentes según el rumbo, y la bruma al pie. */
  const cinta = (r: number, alto: (rumbo: number) => number, color: number, neblina: number): void => {
    const pos: number[] = [], idx: number[] = [], N = 110;
    for (let i = 0; i <= N; i++) {
      const a = -1.7 + (3.4 * i) / N;
      for (const v of [-0.3, 0, alto(a)]) pos.push(Math.sin(a) * r, v * r, -Math.cos(a) * r);
      if (i === N) continue;
      for (const k of [0, 1]) {
        const b = i * 3 + k;
        idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    f.sumar(g, { luz: false, color: (p, _n, s) => void s.setHex(color).lerp(bruma, neblina * Math.min(1, Math.max(0, 1 - p.y / r / 0.055))) });
  };
  cinta(800, (a) => 0.036 + 0.036 * ruido(a * 5 + 20, 0, 1) + 0.012 * ruido(a * 17, 3, 2), P.cerros[0], 0.75);
  cinta(700, (a) => 0.018 + 0.03 * ruido(a * 6 + 40, 1, 3) + 0.007 * ruido(a * 21, 4, 4), P.cerros[1], 0.6);
  cinta(600, (a) => 0.004 + 0.016 * ruido(a * 9 + 60, 2, 5) + 0.005 * ruido(a * 40, 5, 6), P.cerros[2], 0.3);

  /* ---------------------------------------------------------------- el pueblo */
  const plano = new PlaneGeometry(1, 1);
  const poner = (rumbo: number, y: number, w: number, h: number, color: number, r: number, geo: BufferGeometry = plano): void => {
    o.position.set(Math.sin(rumbo) * r, y * r, -Math.cos(rumbo) * r);
    o.rotation.set(0, -rumbo, 0);
    o.scale.set(w * r, h * r, 1);
    o.updateMatrix();
    f.sumar(geo, { luz: false, color, m: o.matrix });
  };
  for (let i = 0; i < 30; i++) {
    const a = -1 + i * 0.068 + 0.03 * hash(i, 201), w = 0.028 + 0.03 * hash(i, 202), h = 0.012 + 0.012 * hash(i, 203);
    poner(a, h / 2 - 0.05, w, h + 0.1, P.casa, 560 - i * 0.1);
    poner(a, h, w * 1.12, 0.0042, P.techo, 558 - i * 0.1);
    if (hash(i, 204) > 0.4) poner(a + (hash(i, 205) - 0.5) * w * 0.5, h * 0.45, 0.0036, 0.005, P.ventana, 550);
  }
  // La torre de la iglesia, con su campanario prendido, su cúpula y su cruz.
  const T = -0.085;
  poner(T, 0.012, 0.02, 0.09, P.casa, 545);
  poner(T, 0.056, 0.024, 0.0035, P.techo, 544);
  poner(T, 0.063, 0.014, 0.013, P.casa, 545);
  poner(T, 0.044, 0.006, 0.0105, P.ventana, 543);
  poner(T, 0.069, 0.0074, 0.0074, P.techo, 543, new CircleGeometry(1, 16, 0, Math.PI));
  poner(T, 0.082, 0.0012, 0.0125, P.techo, 542);
  poner(T, 0.0835, 0.0048, 0.0012, P.techo, 542);

  if (!noche) {
    const bola = new CircleGeometry(1, 18);
    for (let i = 0; i < 9; i++) {
      const a = -0.8 + i * 0.19 + 0.08 * hash(i, 211), y = 0.095 + 0.13 * hash(i, 212), e = 0.8 + 0.7 * hash(i, 216);
      // Cada nube, un montón de bolas: las de abajo, en sombra, y las de arriba, blancas.
      for (const [dx, dy, r] of [[-0.034, 0, 0.012], [-0.016, 0.004, 0.018], [0.006, 0.007, 0.022], [0.028, 0.002, 0.016], [0.043, -0.002, 0.01]] as const) {
        poner(a + dx * e, y + dy * e - 0.0035 * e, r * e, r * 0.72 * e, 0xdfeef4, 862, bola);
      }
      for (const [dx, dy, r] of [[-0.034, 0, 0.012], [-0.016, 0.004, 0.018], [0.006, 0.007, 0.022], [0.028, 0.002, 0.016], [0.043, -0.002, 0.01]] as const) {
        poner(a + dx * e, y + dy * e, r * e, r * 0.62 * e, 0xffffff, 858, bola);
      }
    }
  }
  const mat = B.add(new MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, depthTest: false }));
  const malla = new Mesh(f.geometria(B), mat);
  malla.frustumCulled = false;
  malla.renderOrder = -10;
  grupo.add(malla);

  /* ---------------------------------------------------------------- la luna, o el sol, y las estrellas */
  const blanda = texturaBlanda(B), materiales = [mat];
  const suelto = (color: number, extra: object = {}): MeshBasicMaterial => {
    // Van en la lista de lo transparente, para salir en su orden: después de la cúpula y sin pisar el patio.
    const m = B.add(new MeshBasicMaterial({ color, fog: false, depthWrite: false, transparent: true, ...extra }));
    materiales.push(m);
    return m;
  };
  const rumbo = noche ? 0.09 : 0.3, alto = noche ? 0.09 : 0.17, r = 860;
  const disco = (geo: BufferGeometry, m: MeshBasicMaterial, k: number, orden: number): Mesh => {
    const x = new Mesh(B.add(geo), m);
    x.position.set(Math.sin(rumbo) * r, alto * r, -Math.cos(rumbo) * r);
    x.rotation.y = -rumbo;
    x.scale.setScalar(k * r);
    x.renderOrder = orden;
    x.frustumCulled = false;
    grupo.add(x);
    return x;
  };
  if (blanda) disco(new PlaneGeometry(2, 2), suelto(P.halo, { map: blanda, opacity: noche ? 0.42 : 0.6, blending: AdditiveBlending }), noche ? 0.1 : 0.16, -9);
  const astro = disco(new CircleGeometry(1, 40), suelto(P.astro), 0.022, -8);
  if (!noche) return { grupo, materiales, titilar: () => undefined };

  // Las manchas de la luna.
  const manchas = new InstancedMesh(B.add(new CircleGeometry(1, 14)), suelto(0xe8d5a8), 5);
  B.add({ dispose: () => manchas.dispose() });
  ([[-0.3, 0.25, 0.26], [0.28, 0.42, 0.16], [0.18, -0.2, 0.3], [-0.42, -0.32, 0.14], [0.55, 0.02, 0.1]] as const).forEach(([x, y, s], i) => {
    o.position.set(x, y, 0);
    o.rotation.set(0, 0, 0);
    o.scale.set(s, s * 0.85, 1);
    o.updateMatrix();
    manchas.setMatrixAt(i, o.matrix);
  });
  manchas.renderOrder = -7;
  manchas.frustumCulled = false;
  astro.add(manchas);

  // Las estrellas: quietas casi todas, y unas pocas titilan.
  const N = 420, TITILAN = 40, pos: number[] = [], bases: number[] = [], col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = -1.5 + 3 * hash(i, 221), y = 0.07 + 0.7 * hash(i, 222) ** 1.8, v = (0.35 + 0.65 * hash(i, 223)) * Math.min(1, (y - 0.05) * 8);
    pos.push(Math.sin(a) * 870, y * 870, -Math.cos(a) * 870);
    bases.push(v);
    c.setHex(hash(i, 224) > 0.8 ? 0xffd9b0 : 0xe6ebff).multiplyScalar(v);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = B.add(new BufferGeometry()), brillos = new BufferAttribute(col, 3).setUsage(DynamicDrawUsage);
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", brillos);
  const estrellas = new Points(g, B.add(new PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, map: blanda, transparent: true, blending: AdditiveBlending, fog: false, depthWrite: false })));
  estrellas.renderOrder = -9;
  estrellas.frustumCulled = false;
  grupo.add(estrellas);
  return {
    grupo,
    materiales,
    titilar(t) {
      for (let i = 0; i < TITILAN; i++) {
        const v = (bases[i] as number) * (0.65 + 0.55 * Math.sin(t * (1.2 + 2 * hash(i, 225)) + 6.28 * hash(i, 226)));
        col.set([v, v, v * 1.08], i * 3);
      }
      brillos.needsUpdate = true;
    },
  };
}
