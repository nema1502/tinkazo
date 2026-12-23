import {
  AdditiveBlending, BufferGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Mesh, Object3D, PlaneGeometry, Points,
  PointsMaterial, type Material, type Texture,
} from "three";
import { hash } from "./ids";
import type { Basura, Motor3D } from "./motor";
import type { Hora } from "./wheel-3d-hora";
import type { CrearMaterial } from "./wheel-3d-kermes";
import { alLejos } from "./wheel-3d-lejos";
import type { Plano } from "./wheel-3d-plano";
import { texturaLuna, type Punto } from "./wheel-3d-taller";

/**
 * El cielo de la kermés de la ruleta: el degradado, la luna con sus manchas y su halo, las estrellas y unas nubes que pasan
 * muy despacio. Va con la cámara: nunca se acerca. En una esfera de radio 1 que se agranda al dibujar.
 */
export interface Cielo {
  readonly grupo: Group;
  /** `prendida`: cuánta luz tiene el cielo, de 0 (la ciudad a oscuras) a 1. */
  mover(t: number, camara: readonly [number, number, number], k: number, prendida: number): void;
}

/** En qué parte de la ola le toca al cielo: al final, cuando la luz llega a los cerros. */
const TURNO = 0.9;

/** El color de un cielo a `el` grados sobre el horizonte. */
function colorA(cielo: readonly (readonly [number, number])[], el: number, sale: Color, otro: Color): Color {
  let j = 1;
  while (j < cielo.length - 1 && (cielo[j] as readonly [number, number])[0] < el) j++;
  const [e0, c0] = cielo[j - 1] as readonly [number, number], [e1, c1] = cielo[j] as readonly [number, number];
  return sale.setHex(c0).lerp(otro.setHex(c1), Math.max(0, Math.min(1, (el - e0) / (e1 - e0))));
}

const GRAD = Math.PI / 180;
/** El radio de la esfera del cielo, en unidades de la escena. */
const LEJOS = 2200;

export function armarCielo(motor: Motor3D, B: Basura, p: Plano, H: Hora, noche: boolean, brillo: Texture | null, mat: CrearMaterial): Cielo {
  const grupo = new Group(), { luna, sube, semi } = alLejos(p);
  const en = (az: number, el: number, r = 0.97): Punto => [r * Math.sin(az * GRAD) * Math.cos(el * GRAD), r * Math.sin(el * GRAD), -r * Math.cos(az * GRAD) * Math.cos(el * GRAD)];

  const NA = 24, pos: number[] = [], col: number[] = [], sin: number[] = [], idx: number[] = [], c = new Color(), otro = new Color();
  [...new Set([...H.cielo, ...H.aOscuras.cielo].map(([el]) => el))].sort((a, b) => a - b).forEach((el, j) => {
    for (let i = 0; i <= NA; i++) {
      pos.push(...en(-100 + (200 * i) / NA, el, 1));
      colorA(H.cielo, el, c, otro);
      col.push(c.r, c.g, c.b);
      colorA(H.aOscuras.cielo, el, c, otro);
      sin.push(c.r, c.g, c.b);
      const a = (j - 1) * (NA + 1) + i;
      if (j && i < NA) idx.push(a, a + 1, a + NA + 1, a + 1, a + NA + 2, a + NA + 1);
    }
  });
  const geo = B.add(new BufferGeometry());
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.setAttribute("apagada", new Float32BufferAttribute(sin, 3));
  geo.setIndex(idx);
  const boveda = new Mesh(geo, mat({ vertexColors: true, side: DoubleSide, depthWrite: false }, { ola: true, turno: TURNO }));
  boveda.renderOrder = -10;
  boveda.frustumCulled = false;
  grupo.add(boveda);

  /** Un dibujo chato en el cielo, mirando a la cámara. */
  const colgar = (g: BufferGeometry, m: Material, az: number, el: number, orden: number, r: number): void => {
    const me = new Mesh(B.add(g), m);
    me.position.set(...en(az, el, r));
    me.rotation.set(el * GRAD, -az * GRAD, 0, "YXZ");
    me.renderOrder = orden;
    me.frustumCulled = false;
    grupo.add(me);
  };
  let estrellas: PointsMaterial | null = null;
  if (noche) {
    const el = p.alta ? 8.9 : 9.6, ps: number[] = [], cs: number[] = [];
    for (let i = 0; i < 190; i++) {
      const e = 5.5 + 26 * hash(i, 571), k = (0.35 + 0.65 * hash(i, 572)) * Math.max(0, Math.min(1, (e - 4) / 8));
      ps.push(...en(-42 + 84 * hash(i, 573), e));
      cs.push(k, k * 0.95, k * (0.85 + 0.15 * hash(i, 574)));
    }
    const g = B.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(ps, 3));
    g.setAttribute("color", new Float32BufferAttribute(cs, 3));
    estrellas = B.add(new PointsMaterial({ size: 3 * motor.ajustes.pixelRatio, sizeAttenuation: false, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, map: brillo }));
    const puntos = new Points(g, estrellas);
    puntos.renderOrder = -9;
    puntos.frustumCulled = false;
    grupo.add(puntos);
    // La luna, con sus manchas y su halo en un solo dibujo.
    colgar(new PlaneGeometry(0.352, 0.352), mat({ map: texturaLuna(B), transparent: true, depthWrite: false }, { aOscuras: 0xffffff }), luna, el, -7, 0.96);
  }

  // Las nubes: bolas blandas, chatas abajo.
  const NUBES = p.alta ? 4 : 7, POR = 7;
  const nubes = new InstancedMesh(B.add(new PlaneGeometry(1, 1)), mat({ map: brillo, color: noche ? 0xb06a9c : 0xffffff, transparent: true, opacity: noche ? 0.36 : 0.8, depthWrite: false }, { turno: TURNO, aOscuras: noche ? 0x4a5590 : 0xc4a8cc }), NUBES * POR);
  nubes.renderOrder = -5;
  nubes.frustumCulled = false;
  B.add({ dispose: () => nubes.dispose() });
  grupo.add(nubes);
  const d = new Object3D(), ancho = semi + 14;
  d.rotation.order = "YXZ";
  return {
    grupo,
    mover(t, camara, k, prendida) {
      grupo.position.set(camara[0] / k, camara[1] / k, camara[2] / k);
      grupo.scale.setScalar(LEJOS / k);
      if (estrellas) estrellas.opacity = (0.92 + 0.08 * Math.sin(t * 1.7)) * (1 - 0.45 * prendida);
      for (let i = 0; i < NUBES; i++) {
        const az = ((hash(i, 601) + Math.max(0, t) * 0.00035) % 1) * 2 * ancho - ancho, el = (noche ? 4.5 : 6) + sube + (noche ? 6 : 8) * hash(i, 602), k0 = (noche ? 0.8 : 0.72) + 0.6 * hash(i, 603);
        for (let j = 0; j < POR; j++) {
          const q = j / (POR - 1) - 0.5, alto = (1 - 4 * q * q) * 0.55 + 0.45, a = az + q * 9 * k0;
          d.position.set(...en(a, el + (noche ? 0.1 : 0.7) * alto * k0 + 0.3 * (hash(i * 9 + j, 604) - 0.5), 0.94));
          d.rotation.set(el * GRAD, -a * GRAD, 0);
          d.scale.set(0.16 * k0 * (0.7 + 0.5 * alto), (noche ? 0.022 : 0.075) * k0 * alto, 1);
          d.updateMatrix();
          nubes.setMatrixAt(i * POR + j, d.matrix);
        }
      }
      nubes.instanceMatrix.needsUpdate = true;
    },
  };
}
