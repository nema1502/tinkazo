import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group,
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, Vector2, Vector3, type Texture,
} from "three";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { armarCielo } from "./sapo-3d-cielo";
import { ALTO_CABLE, alturaCable, CABLE_Z, esculpir, FOCOS, Fusion, luzEn, POSTES, ruido, tubo, type Tema, type V3 } from "./sapo-3d-luz";
import { LADO_ADOBE, LADO_PISO, TAMANOS, texturaAdobe, texturaBlanda, texturaPiso } from "./sapo-3d-texturas";

/**
 * El patio donde se juega al sapo: una casa vieja de adobe, con su puerta, su tapia de tejas, la buganvilla que se le cuelga, las
 * macetas y el piso de ladrillo. De noche la alumbran los focos de una guirnalda y la luna; de día es el mismo patio con sol, los
 * focos apagados y los cerros verdes atrás.
 *
 * Es fijo y no sabe nada del sorteo. Lo que se mueve (las hojas con el aire, los focos que laten, los pétalos que caen, las
 * mariposas nocturnas) es función de la hora del juego y de `hash`. Todo va en pocas mallas, con la luz ya puesta en el color.
 *
 * Las medidas son las de la mesa: la tapa está en y = 0, y la pared del fondo en z = 0 de este grupo.
 */

/** El piso: lo que mide la mesa de alto. */
export const PISO_Y = -0.98;
/** El alto de la tapia, hasta donde empiezan sus tejas. */
export const TAPIA_Y = 0.42;
/** Dónde están las paredes de los costados. */
const COSTADO = 7.6;
/** Dónde termina la casa, que es más alta que la tapia y sale un poco. */
const CASA_X = -3.15;
const CASA_Z = 0.3;
const CASA_Y = 3.4;

const PALETA: Record<Tema, { cal: number; zocalo: number; tejas: readonly number[]; puerta: number; barro: number; flor: readonly number[]; hoja: readonly number[] }> = {
  oscuro: { cal: 0xf2c892, zocalo: 0x3f7fb5, tejas: [0xb8603c, 0xa34e30, 0xc87048, 0x8f4229], puerta: 0x1f9b8c, barro: 0xc4693f, flor: [0xff4fae, 0xe92f93, 0xff7cc4, 0xc9217c], hoja: [0x4f8f4a, 0x3c7540, 0x6aa652] },
  claro: { cal: 0xfbeed6, zocalo: 0x4f9fd0, tejas: [0xd27a50, 0xbe663f, 0xe08d60, 0xa95636], puerta: 0x14a08e, barro: 0xd0794c, flor: [0xf23c9e, 0xd9288a, 0xff6db9, 0xb91c74], hoja: [0x4c9a45, 0x3a803c, 0x74b354] },
};

/** Las macetas: dónde, su tamaño y qué crece en ellas (0: un geranio; 1: hojas largas). */
const MACETAS: readonly (readonly [x: number, z: number, tam: number, planta: 0 | 1])[] = [
  [-2.75, 0.62, 0.27, 1], [-3.6, 0.85, 0.23, 0], [-5.75, 0.95, 0.3, 1], [5.05, 0.5, 0.22, 0], [5.75, 0.6, 0.29, 1], [-6.7, 3.4, 0.34, 1], [6.8, 2.6, 0.34, 0], [6.7, 4.3, 0.3, 1], [-6.9, 5.2, 0.28, 0],
];
/** Las matas de la buganvilla: el centro, los radios y cuántas flores y hojas lleva cada una. */
const MATAS: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [1.55, 0.5, 0.34, 0.5, 0.2, 0.2, 60], [2.15, 0.52, 0.36, 0.55, 0.27, 0.24, 95], [2.85, 0.52, 0.34, 0.6, 0.33, 0.26, 110], [3.6, 0.62, 0.32, 0.6, 0.35, 0.26, 110],
  [4.35, 0.76, 0.3, 0.6, 0.28, 0.24, 85], [5.05, 0.78, 0.26, 0.45, 0.2, 0.2, 45], [2.5, 0.16, 0.34, 0.3, 0.26, 0.16, 40], [3.3, 0.14, 0.32, 0.4, 0.3, 0.16, 50],
  [-3.2, 0.8, 0.56, 0.34, 0.5, 0.2, 90], [-2.75, 1.28, 0.45, 0.45, 0.24, 0.24, 80], [-2.2, 1.2, 0.36, 0.34, 0.18, 0.18, 40], [-3.45, 1.5, 0.52, 0.5, 0.4, 0.2, 80],
];
const RAMAS: readonly (readonly V3[])[] = [
  [[3.35, PISO_Y, 0.2], [3.2, -0.4, 0.16], [2.75, 0.15, 0.16], [2.1, 0.5, 0.26], [1.35, 0.58, 0.3]],
  [[3.35, PISO_Y, 0.2], [3.45, -0.3, 0.18], [3.7, 0.3, 0.2], [4.2, 0.72, 0.24], [4.9, 0.8, 0.2]],
  [[-3.3, PISO_Y, 0.45], [-3.28, 0.2, 0.42], [-3.1, 0.9, 0.42], [-2.75, 1.3, 0.36], [-2.35, 1.2, 0.3]],
];

const caja = (w: number, h: number, d: number, sx = 1, sy = 1): BoxGeometry => new BoxGeometry(w, h, d, sx, sy, 1);
const ob = new Object3D();
/** La matriz de una cosa en su lugar, con su giro y su tamaño. Es siempre la misma: quien la guarda, la copia. */
const en = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | V3 = 1): Matrix4 => {
  ob.position.set(x, y, z);
  ob.rotation.set(rx, ry, rz);
  if (typeof s === "number") ob.scale.setScalar(s);
  else ob.scale.set(...s);
  ob.updateMatrix();
  return ob.matrix;
};

/** Hace que una malla instanciada se meza con el aire, cada copia con su compás. La cuenta la hace la placa. */
function mecer(m: MeshBasicMaterial, hora: { value: number }, cuanto: number): MeshBasicMaterial {
  const c = cuanto.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHora = hora;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uHora;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
#ifdef USE_INSTANCING
float fa = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][1] * 2.3 + instanceMatrix[3][2];
transformed.x += (sin(uHora * 1.5 + fa) + 0.5 * sin(uHora * 3.7 + fa * 2.1)) * ${c} * (0.4 + position.y);
transformed.z += cos(uHora * 1.9 + fa) * ${c} * (0.4 + position.y);
#endif`);
  };
  m.customProgramCacheKey = () => `mecer${c}`;
  return m;
}

function geoDe(pos: readonly number[], tono: readonly number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(tono.flatMap((v) => [v, v, v]), 3));
  return g;
}

/** Una bráctea de buganvilla: tres hojitas de papel que se abren, más claras en el corazón. Mide 1. */
function geoBuganvilla(): BufferGeometry {
  const pos: number[] = [], tono: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, punta = [Math.cos(a), Math.sin(a), 0.42];
    const lado = (d: number): number[] => [Math.cos(a + d) * 0.62, Math.sin(a + d) * 0.62, 0.3];
    pos.push(0, 0, 0, ...lado(-0.62), ...punta, 0, 0, 0, ...punta, ...lado(0.62));
    tono.push(1.3, 0.92, 1.08, 1.3, 0.78, 0.8);
  }
  return geoDe(pos, tono);
}

/** Una hoja doblada por la nervadura. Mide 1 y nace en el origen. */
const geoHoja = (): BufferGeometry => geoDe([0, 0, 0, 0.3, 0.45, 0.1, 0, 1, -0.06, 0, 0, 0, 0, 1, -0.06, -0.3, 0.45, 0.1], [0.7, 1, 1.12, 0.6, 1, 0.78]);

export interface Patio {
  /** Lo que va con la mesa. */
  grupo: Group;
  /** El cielo, que va con la cámara. */
  cielo: Group;
  /** El patio a la hora `t`, con la luz del mundo en `luz` (1: normal). */
  cuadro(t: number, luz: number): void;
  /** La calidad bajó en medio del show: lo que anda por el aire se aligera ya. `particulas`, de 0 a 1. */
  aligerar(particulas: number): void;
  /** El cielo se apoya siempre en el filo de la tapia, desde donde esté la cámara: `borde` es un punto de ese filo, en el mundo. */
  seguir(x: number, y: number, z: number, borde: V3): void;
}

/** Una matriz y un color: una hoja, una flor, un pétalo caído. */
interface Copia {
  m: Matrix4;
  c: Color;
}

export function armarPatio(motor: Pick<Motor3D, "basura" | "ajustes">, tema: Tema, veta: Texture | null): Patio {
  const B = motor.basura, P = PALETA[tema], noche = tema === "oscuro", nivel = motor.ajustes.nivel;
  const chica = nivel === "baja" || nivel === "minima";
  const densa = chica ? 0.45 : nivel === "media" ? 0.75 : 1;
  const grupo = new Group(), cielo = armarCielo(motor, tema), blanda = texturaBlanda(B);
  const hora = { value: 0 }, n = new Vector3(), l = new Color();
  /** Los materiales que se apagan con el golpe, y su color de siempre. */
  const apagables: { color: Color; base: Color }[] = [];
  const apaga = <M extends MeshBasicMaterial>(m: M): M => {
    apagables.push({ color: m.color, base: m.color.clone() });
    return m;
  };
  cielo.materiales.forEach(apaga);
  const malla = (f: Fusion, m: MeshBasicMaterial): void => void grupo.add(new Mesh(f.geometria(B), apaga(B.add(m))));
  const muchas = (geo: BufferGeometry, m: MeshBasicMaterial, cuantas: number): InstancedMesh => {
    const im = new InstancedMesh(geo, m, Math.max(1, cuantas));
    im.frustumCulled = false;
    B.add({ dispose: () => im.dispose() });
    grupo.add(im);
    return im;
  };

  /* ---------------------------------------------------------------- las paredes */
  const paredes = new Fusion(tema, `paredes ${tema} ${chica}`);
  const cal = (p: Vector3, _n: Vector3, s: Color): void => {
    // El zócalo pintado a mano y la humedad que sube del piso.
    s.setHex(p.y < PISO_Y + 0.52 ? P.zocalo : P.cal).multiplyScalar(1 - 0.4 * Math.max(0, 1 - (p.y - PISO_Y) / 0.3));
  };
  /** Una pared parada, con vértices cada tanto para que se note la luz de cada foco. */
  const muro = (x0: number, x1: number, y1: number, m: Matrix4): void => {
    // Las filas se juntan donde cambia el color del zócalo.
    const filas = [PISO_Y, PISO_Y + 0.14, PISO_Y + 0.3, PISO_Y + 0.505, PISO_Y + 0.535];
    for (let y = PISO_Y + 0.8; y < y1 - 0.1; y += 0.3) filas.push(y);
    filas.push(y1);
    const cols = Math.max(2, Math.round((x1 - x0) / (chica ? 0.42 : 0.27))), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    filas.forEach((y, j) => {
      for (let i = 0; i <= cols; i++) {
        const x = x0 + ((x1 - x0) * i) / cols;
        pos.push(x, y, 0);
        nor.push(0, 0, 1);
        uv.push(x / LADO_ADOBE, y / LADO_ADOBE + 0.36);
        if (i === cols || j === filas.length - 1) continue;
        const a = j * (cols + 1) + i, b = a + cols + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    paredes.sumar(g, { color: cal, m });
  };
  muro(CASA_X, COSTADO, TAPIA_Y, en(0, 0, 0));
  muro(-COSTADO, CASA_X, CASA_Y, en(0, 0, CASA_Z));
  muro(0, CASA_Z, CASA_Y, en(CASA_X, 0, CASA_Z, 0, Math.PI / 2));
  muro(-13, 0, CASA_Y, en(-COSTADO, 0, 0, 0, Math.PI / 2));
  muro(0, 13, TAPIA_Y + 0.5, en(COSTADO, 0, 0, 0, -Math.PI / 2));
  malla(paredes, new MeshBasicMaterial({ vertexColors: true, map: texturaAdobe(B, TAMANOS[nivel]) }));

  /* ---------------------------------------------------------------- el piso */
  const suelo = (ancho: number, largo: number, desde: number, nx: number, nz: number): PlaneGeometry => {
    const gp = new PlaneGeometry(ancho, largo, nx, nz);
    gp.rotateX(-Math.PI / 2);
    gp.translate(0, 0, desde + largo / 2);
    const pu = gp.getAttribute("uv") as BufferAttribute, pp = gp.getAttribute("position");
    for (let i = 0; i < pp.count; i++) pu.setXY(i, pp.getX(i) / LADO_PISO, pp.getZ(i) / LADO_PISO);
    return gp;
  };
  const suyo: Parameters<Fusion["sumar"]>[1] = {
    m: en(0, PISO_Y, 0), gana: noche ? 1 : 0.88,
    color: (p, _n, s) => {
      // Lo gastado, lo húmedo y la sombra donde la pared toca el piso. De noche, lejos de la mesa, la luz se cierra: la mirada va al medio.
      const lejos = noche ? 1 / (1 + 0.02 * Math.max(0, p.x * p.x + (p.z - 3.4) ** 2 - 7)) : 1;
      s.setScalar((0.86 + 0.28 * ruido(p.x * 0.7 + 30, p.z * 0.7 + 30, 9)) * (1 - 0.5 * Math.exp(-p.z / 0.35)) * lejos);
    },
  };
  // El patio, y lo que sigue hacia quien mira: el juego no lo ve, y en la fiesta la cámara se aleja y sin eso abajo asomaba el cielo.
  malla(new Fusion(tema, `piso ${tema} ${chica}`).sumar(suelo(19, 15, 0, chica ? 28 : 48, chica ? 22 : 38), suyo).sumar(suelo(60, 30, 15, 20, 10), suyo), new MeshBasicMaterial({ vertexColors: true, map: texturaPiso(B, TAMANOS[nivel]) }));

  /* ---------------------------------------------------------------- las tejas, los postes, las macetas y las ramas */
  const fijo = new Fusion(tema, `lo fijo ${tema}`);
  const pie = { y: PISO_Y, alto: 0.22, cuanto: 0.5 };
  // Las tejas musleras: medias cañas que caen hacia el patio, sobre la tapia y en el alero de la casa.
  const teja = new CylinderGeometry(0.1, 0.085, 0.42, 7, 1, true, -Math.PI / 2, Math.PI);
  const hilera = (x0: number, x1: number, y: number, z: number, filas: number, semilla: number): void => {
    const cae = 0.45, cuantas = Math.round((x1 - x0) / 0.185);
    for (let f = 0; f < filas; f++) {
      for (let i = 0; i < cuantas; i++) {
        const h = hash(i + f * 97, semilla);
        fijo.sumar(teja, { color: P.tejas[Math.floor(h * P.tejas.length)] as number, gana: 1.1, m: en(x0 + (i + 0.5) * 0.185, y - f * 0.3 * Math.sin(cae) + 0.012 * h, z + f * 0.3 * Math.cos(cae), -Math.PI / 2 + cae) });
      }
    }
  };
  hilera(CASA_X, COSTADO, TAPIA_Y + 0.1, 0.06, 1, 231);
  hilera(-COSTADO, CASA_X + 0.1, 2.75, CASA_Z + 0.15, 2, 232);
  fijo.sumar(caja(COSTADO - CASA_X, 0.07, 0.34, 40), { color: 0x9a5b38, m: en((COSTADO + CASA_X) / 2, TAPIA_Y + 0.02, 0.04) });
  const POSTES_A_LA_VISTA = POSTES.filter((x) => Math.abs(x) < 6), altoPoste = ALTO_CABLE + 0.1 - PISO_Y;
  for (const x of POSTES_A_LA_VISTA) fijo.sumar(new CylinderGeometry(0.04, 0.05, altoPoste, 8, 10), { color: 0x8a5a34, m: en(x, PISO_Y + altoPoste / 2, CABLE_Z), apoyo: { y: PISO_Y, alto: 0.3, cuanto: 0.5 } });
  const torno = (perfil: readonly (readonly [number, number])[], caras: number): LatheGeometry => new LatheGeometry(perfil.map(([x, y]) => new Vector2(x, y)), caras);
  const maceta = torno([[0, 0], [0.62, 0], [0.66, 0.06], [0.88, 1.12], [1.02, 1.14], [1.04, 1.4], [0.9, 1.42], [0.86, 1.24], [0, 1.2]], 14);
  for (const [x, z, s] of MACETAS) {
    fijo.sumar(maceta, { m: en(x, PISO_Y, z, 0, 0, 0, s), apoyo: pie, color: (p, _n, q) => void q.setHex(P.barro).multiplyScalar(p.y > PISO_Y + s * 1.1 ? 1.12 : 0.9 + 0.14 * ruido(p.x * 9, p.y * 9, 12)) });
  }
  // Un cántaro, que en un patio así nunca falta.
  fijo.sumar(torno([[0, 0], [0.45, 0], [0.8, 0.35], [0.98, 0.85], [0.9, 1.35], [0.55, 1.75], [0.4, 1.95], [0.42, 2.2], [0.56, 2.32], [0.5, 2.34], [0.36, 2.2], [0, 2.1]], 18), { color: 0xa8603a, m: en(6.1, PISO_Y, 0.85, 0, 0, 0, 0.36), apoyo: pie });
  for (const r of RAMAS) fijo.sumar(tubo(r, (u) => 0.05 - 0.032 * u, 6, 14), { color: 0x6e4a34 });
  malla(fijo, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));

  /* ---------------------------------------------------------------- lo de madera: la puerta y el banco */
  const madera = new Fusion(tema, `puerta y banco ${tema}`), px = -4.75, pw = 1.15, ph = 1.95, uv = 0.8;
  for (let i = 0; i < 5; i++) {
    const t = 0.8 + 0.3 * hash(i, 241);
    madera.sumar(caja(pw / 5 - 0.014, ph, 0.05, 1, 6), { uv, parada: true, color: (_p, _n, q) => void q.setHex(P.puerta).multiplyScalar(t), m: en(px - pw / 2 + ((i + 0.5) * pw) / 5, PISO_Y + ph / 2, CASA_Z + 0.04) });
  }
  for (const y of [0.35, 1.05, 1.7]) madera.sumar(caja(pw - 0.05, 0.12, 0.05, 4), { uv, color: P.puerta, gana: 0.85, m: en(px, PISO_Y + y, CASA_Z + 0.08) });
  for (const [x, y, w, h] of [[px - pw / 2 - 0.08, ph / 2, 0.16, ph + 0.1], [px + pw / 2 + 0.08, ph / 2, 0.16, ph + 0.1], [px, ph + 0.1, pw + 0.5, 0.2]] as const) madera.sumar(caja(w, h, 0.16, 2, 6), { uv, parada: h > w, color: 0x9a6236, m: en(x, PISO_Y + y, CASA_Z + 0.05) });
  const bx = 5.2, bz = 1.35, giro = -0.25;
  madera.sumar(caja(1.5, 0.07, 0.36, 6), { uv, color: 0xb07a46, m: en(bx, PISO_Y + 0.5, bz, 0, giro) });
  for (const d of [-0.6, 0.6]) madera.sumar(caja(0.08, 0.47, 0.3), { uv, color: 0x8a5a32, m: en(bx + d * Math.cos(giro), PISO_Y + 0.235, bz - d * Math.sin(giro), 0, giro), apoyo: pie });
  malla(madera, new MeshBasicMaterial({ vertexColors: true, map: veta }));

  // La sombra donde cada cosa toca el piso.
  if (blanda) {
    const SOMBRAS: readonly (readonly [number, number, number, number])[] = [
      ...MACETAS.map(([x, z, s]) => [x, z, s * 1.75, s * 1.4] as const), [6.1, 0.85, 0.6, 0.5], [bx, bz, 1.1, 0.4], ...POSTES_A_LA_VISTA.map((x) => [x, CABLE_Z, 0.14, 0.12] as const),
    ];
    const gs = B.add(new PlaneGeometry(2, 2));
    gs.rotateX(-Math.PI / 2);
    const s = muchas(gs, B.add(new MeshBasicMaterial({ color: noche ? 0x0c0716 : 0x3a2030, map: blanda, transparent: true, opacity: noche ? 0.75 : 0.5, depthWrite: false })), SOMBRAS.length);
    SOMBRAS.forEach(([x, z, a, b], i) => s.setMatrixAt(i, en(x, PISO_Y + 0.006, z, 0, 0, 0, [a, 1, b])));
    s.renderOrder = 1;
    s.userData.fija = true;
  }

  /* ---------------------------------------------------------------- la buganvilla y las plantas */
  const gFlor = B.add(geoBuganvilla()), gHoja = B.add(geoHoja()), flores: Copia[] = [], hojas: Copia[] = [];
  const colorEn = (lista: readonly number[], k: number, x: number, y: number, z: number, gana: number): Color => new Color(lista[Math.floor(hash(k, 266) * lista.length)] as number).multiply(luzEn(tema, x, y, z, n, l)).multiplyScalar(gana);
  /** Una flor o una hoja que mira hacia `n` desde su lugar, girada a su manera. */
  const mirando = (k: number, x: number, y: number, z: number, tam: number): Matrix4 => {
    ob.position.set(x, y, z);
    ob.lookAt(x + n.x, y + n.y, z + n.z);
    ob.rotateZ(hash(k, 251) * 6.28);
    ob.rotateX((hash(k, 252) - 0.5) * 0.9);
    ob.scale.setScalar(tam);
    ob.updateMatrix();
    return ob.matrix.clone();
  };
  let k = 0;
  for (const [mx, my, mz, rx, ry, rz, cuantas] of MATAS) {
    for (let i = 0; i < cuantas * densa; i++, k++) {
      const u = hash(k, 261) * 2 - 1, a = hash(k, 262) * 6.28, q = Math.sqrt(1 - u * u), r = 0.72 + 0.34 * hash(k, 263);
      const nx = q * Math.cos(a), nz = Math.abs(q * Math.sin(a));
      const x = mx + nx * rx * r, y = my + u * ry * r, z = Math.max(0.05, mz + nz * rz * r);
      // Lo de adentro y lo de abajo, más oscuro: así la mata tiene bulto.
      const bulto = (0.55 + 0.45 * ((r - 0.72) / 0.34)) * (0.72 + 0.28 * u), esFlor = hash(k, 264) < 0.68;
      n.set(nx, u + 0.2, nz + 0.5).normalize();
      if (esFlor) flores.push({ m: mirando(k, x, y, z, 0.075 + 0.03 * hash(k, 265)), c: colorEn(P.flor, k, x, y, z, (noche ? 1.5 : 1.05) * bulto) });
      else hojas.push({ m: mirando(k, x, y, z, 0.13), c: colorEn(P.hoja, k, x, y, z, (noche ? 1.3 : 0.95) * bulto) });
    }
  }
  for (const [x, z, s, planta] of MACETAS) {
    const y0 = PISO_Y + s * 1.3, cuantas = Math.round((planta ? 20 : 26) * Math.max(0.6, densa));
    for (let i = 0; i < cuantas; i++, k++) {
      const a = hash(k, 271) * 6.28, abre = 0.25 + 0.95 * hash(k, 272);
      if (planta) {
        // Hojas largas que salen del medio y se abren.
        ob.position.set(x, y0 - 0.02, z);
        ob.rotation.set(0, a, 0);
        ob.rotateX(abre * 0.8);
        ob.scale.set(s * 1.5, s * (2.6 + 1.6 * hash(k, 273)) * (1.15 - 0.35 * abre), s);
      } else {
        const r = s * 1.15 * Math.sqrt(hash(k, 274)), y = y0 + s * (0.5 + 0.9 * hash(k, 275)) * (1 - 0.3 * (r / s)), fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
        if (i % 4 === 0) {
          n.set(Math.cos(a) * 0.4, 0.8, Math.sin(a) * 0.4 + 0.5).normalize();
          flores.push({ m: mirando(k, fx, y + s * 0.3, fz, s * 0.42), c: colorEn(i % 8 ? [0xff5a4a] : [0xffb02e], k, x, y, z, noche ? 1.6 : 1) });
        }
        ob.position.set(fx, y, fz);
        ob.rotation.set((hash(k, 276) - 0.2) * 1.2, a, 0);
        ob.scale.setScalar(s * 0.75);
      }
      ob.updateMatrix();
      n.set(Math.cos(a) * 0.3, 0.8, 0.5).normalize();
      hojas.push({ m: ob.matrix.clone(), c: colorEn(P.hoja, k, x, y0 + s, z, (noche ? 1.35 : 1) * (0.7 + 0.5 * hash(k, 278))) });
    }
  }
  // Los pétalos ya caídos, en el piso.
  n.set(0, 1, 0);
  for (let i = 0; i < 120 * densa; i++, k++) {
    const lejos = i % 3 === 0, x = lejos ? -4.5 + 9 * hash(k, 282) : 1.2 + 4.2 * hash(k, 281), z = 0.35 + (lejos ? 8 : 1.9) * hash(k, 283) ** 1.4;
    flores.push({ m: en(x, PISO_Y + 0.012, z, -Math.PI / 2, 0, hash(k, 284) * 6.28, [0.055, 0.055, 0.02]).clone(), c: colorEn(P.flor, k, x, PISO_Y, z, noche ? 1.3 : 0.95) });
  }
  for (const [geo, lista, cuanto] of [[gFlor, flores, 0.16], [gHoja, hojas, 0.05]] as const) {
    const im = muchas(geo, apaga(mecer(B.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })), hora, cuanto)), lista.length);
    lista.forEach((q, i) => {
      im.setMatrixAt(i, q.m);
      im.setColorAt(i, q.c);
    });
  }

  /* ---------------------------------------------------------------- la guirnalda de focos */
  const cable: V3[] = [];
  for (let i = 1; i < POSTES.length; i++) {
    const a = POSTES[i - 1] as number, b = POSTES[i] as number;
    for (let q = i === 1 ? 0 : 1; q <= 12; q++) cable.push([a + ((b - a) * q) / 12, alturaCable(a + ((b - a) * q) / 12), CABLE_Z]);
  }
  const hilo = new Fusion(tema, "guirnalda").sumar(tubo(cable, () => 0.011, 5, 72, false), { color: 0xffffff, luz: false });
  for (const [x, y, z] of FOCOS) hilo.sumar(new CylinderGeometry(0.02, 0.028, 0.08, 8), { color: 0xffffff, luz: false, m: en(x, y + 0.075, z) });
  grupo.add(new Mesh(hilo.geometria(B), B.add(new MeshBasicMaterial({ color: noche ? 0x1a1226 : 0x3a2c2a }))));
  // El vidrio: una gota, más redonda abajo.
  const gota = B.add(esculpir((x, y, z) => Math.hypot(x, y < 0 ? y : y * 0.72, z) - 1, [0, 0, 0], 2, 12, 9));
  const vidrios = muchas(gota, B.add(new MeshBasicMaterial({ color: noche ? 0xffe9b8 : 0xf7ead0 })), FOCOS.length);
  FOCOS.forEach(([x, y, z], i) => vidrios.setMatrixAt(i, en(x, y, z, 0, 0, 0, 0.056)));
  const brillo = { blending: AdditiveBlending, transparent: true, depthWrite: false } as const;
  const halos = noche && blanda ? muchas(B.add(new PlaneGeometry(2, 2)), B.add(new MeshBasicMaterial({ color: 0xff9a3c, map: blanda, opacity: 0.7, ...brillo })), FOCOS.length) : null;
  if (halos) halos.renderOrder = 4;

  /* ---------------------------------------------------------------- lo que anda por el aire */
  const pocos = (particulas: number): [petalos: number, motas: number] => [Math.round(16 * Math.max(0.4, particulas)), Math.round(70 * Math.max(0.25, particulas))];
  // Pétalos que caen de la buganvilla, dando vueltas, y el polvo que flota en la luz.
  const [NP, NM] = pocos(motor.ajustes.particulas);
  let vuelan = NP, flotan = NM;
  const petalos = muchas(gFlor, apaga(B.add(new MeshBasicMaterial({ color: noche ? 0xff6fb8 : 0xf04aa2, vertexColors: true, side: DoubleSide }))), NP);
  const lugares = new BufferAttribute(new Float32Array(NM * 3), 3).setUsage(DynamicDrawUsage);
  const gM = B.add(new BufferGeometry());
  gM.setAttribute("position", lugares);
  const motas = new Points(gM, B.add(new PointsMaterial({ color: noche ? 0xffc983 : 0xfff6da, size: 3, sizeAttenuation: false, map: blanda, opacity: noche ? 0.7 : 0.85, ...brillo })));
  motas.frustumCulled = false;
  motas.renderOrder = 5;
  grupo.add(motas);
  // Las mariposas: nocturnas alrededor de los focos y, de día, sobre las flores.
  const NB = 5, ala = B.add(new BufferGeometry());
  ala.setAttribute("position", new Float32BufferAttribute([0, 0, -0.35, 1, 0, -0.75, 0.75, 0, 0.1, 0, 0, -0.1, 0.75, 0, 0.1, 0.55, 0, 0.65], 3));
  const alas = muchas(ala, B.add(new MeshBasicMaterial({ color: noche ? 0xffe6bd : 0xffc629, side: DoubleSide })), NB * 2);

  const parte = (x: number): number => x - Math.floor(x), lado = new Matrix4();
  return {
    grupo,
    cielo: cielo.grupo,
    cuadro(t, luz) {
      hora.value = t;
      cielo.titilar(t);
      for (const a of apagables) a.color.copy(a.base).multiplyScalar(0.42 + 0.58 * luz);
      if (halos) {
        FOCOS.forEach(([x, y, z], i) => halos.setMatrixAt(i, en(x, y - 0.01, z + 0.03, 0, 0, 0, 0.4 * (1 + 0.05 * Math.sin(t * (1.3 + hash(i, 291)) + 6.28 * hash(i, 292))) * (0.7 + 0.3 * luz))));
        halos.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < vuelan; i++) {
        const vida = t / (6 + 4 * hash(i, 301)) + hash(i, 302), u = parte(vida), v = Math.floor(vida), alto = 0.7 + 0.3 * hash(i, 305);
        const x = hash(i, 303 + v) > 0.3 ? 1.3 + 3.8 * hash(i, 304 + v) : -3.4 + 1.2 * hash(i, 304 + v);
        petalos.setMatrixAt(i, en(x - 0.9 * u + 0.16 * Math.sin(u * 11 + i), alto + (PISO_Y + 0.03 - alto) * u, 0.5 + u * hash(i, 306) + 0.1 * Math.cos(u * 9 + i), u * 9 + i, u * 6, u * 4, 0.06 * Math.min(1, u * 12, (1 - u) * 12) + 1e-4));
      }
      petalos.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < flotan; i++) {
        const a = 6.28 * hash(i, 311);
        lugares.setXYZ(i, -5 + 10 * hash(i, 312) + 0.3 * Math.sin(t * 0.23 + a), -0.5 + 1.8 * parte(hash(i, 313) + t * 0.012 * (0.5 + hash(i, 314))), 0.4 + 4.5 * hash(i, 315) + 0.25 * Math.cos(t * 0.19 + a));
      }
      lugares.needsUpdate = true;
      for (let i = 0; i < NB; i++) {
        const f: V3 = noche ? (FOCOS[(i * 5 + 4) % FOCOS.length] as V3) : [2.2 + i * 0.6 - (i % 2) * 5.2, 0.95, 0.75];
        const w = t * (noche ? 2.6 : 0.8) + i * 2.1, r = noche ? 0.16 + 0.06 * Math.sin(w * 0.37) : 0.4, bate = 1.05 * Math.sin(t * (noche ? 24 : 11) + i);
        const m = en(f[0] + Math.cos(w) * r, f[1] + 0.09 * Math.sin(w * 1.7 + i), f[2] + 0.06 + Math.sin(w) * r * 0.6, 0.5, -w, 0, noche ? 0.04 : 0.065);
        for (const s of [0, 1]) alas.setMatrixAt(i * 2 + s, lado.makeRotationZ(s ? Math.PI - bate : bate).premultiply(m));
      }
      alas.instanceMatrix.needsUpdate = true;
    },
    aligerar(particulas) {
      const [p, m] = pocos(particulas);
      petalos.count = vuelan = Math.min(vuelan, p);
      gM.setDrawRange(0, (flotan = Math.min(flotan, m)));
    },
    seguir(x, y, z, borde) {
      const g = cielo.grupo;
      g.position.set(x, y, z);
      g.rotation.x = Math.atan2(borde[1] - y, Math.max(0.01, z - borde[2]));
      g.updateMatrixWorld(true);
    },
  };
}
