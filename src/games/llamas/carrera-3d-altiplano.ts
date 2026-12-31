import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, type Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, type Material, Object3D, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "../tres/ids";
import { escala3D, ZC, type Geometria3D } from "./carrera-3d-mapa";
import { ruido } from "./carrera-3d-telon";
import { luzDe, type TemaCarrera } from "./carrera-luz";

/**
 * El altiplano de la carrera en 3D: la pampa con su paja brava que se mece, la pista de tierra bordeada de piedras blancas, el corral de
 * pirca, las casas de adobe y la soga con banderines. Lo que se ve más allá del borde del campo es el telón (`carrera-3d-telon.ts`).
 *
 * No decide nada: los tramos, los postes, la salida y la meta salen de `Geometria3D`, en el lugar de siempre. Lo que parece azar sale de un
 * hash del lugar. Todo lo que se repite va en un solo dibujo, y lo que se mece lo mueve la placa de video con la hora del juego.
 */

export interface Guarda {
  add<T extends { dispose(): void }>(x: T): T;
}

type RGB = [number, number, number];
const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => c01(v) * c01(v) * (3 - 2 * c01(v));

interface Suelos {
  /** De qué color es cada tramo. La recta es la de la luz de siempre: ahí se midió que cada lana se separa del piso. */
  tramo: Readonly<Record<string, number>>;
  pampa: readonly [seca: number, verde: number];
  paja: readonly number[];
  tola: number;
  piedra: number;
  piedrita: number;
  cal: number;
  adobe: number;
  techo: number;
  ventana: RGB;
}

const SUELOS: Record<TemaCarrera, Suelos> = {
  oscuro: {
    tramo: { corral: 0xa8754a, cuesta: 0xb39c4c, barro: 0x7a5136, piedras: 0x9b8577, viento: 0xc29a62 },
    pampa: [0xc79a52, 0x94924a], paja: [0xe8b75e, 0xf3ca78, 0xcf9a4a, 0xb9a453], tola: 0x5f6b3c, piedra: 0x9a8189, piedrita: 0xc9b2a6, cal: 0xf2e2d4,
    adobe: 0xb06f4c, techo: 0xb98f4e, ventana: [2.6, 1.5, 0.55],
  },
  claro: {
    tramo: { corral: 0xcfa26b, cuesta: 0xb1ae5c, barro: 0x97704b, piedras: 0xb3a797, viento: 0xdcc48e },
    pampa: [0xdcbd72, 0xb0b264], paja: [0xe9c96f, 0xf4dd92, 0xcfae58, 0xb7b562], tola: 0x7c8a4c, piedra: 0xa79f97, piedrita: 0xcfc6ba, cal: 0xffffff,
    adobe: 0xcd9468, techo: 0xd0ab63, ventana: [0.16, 0.13, 0.14],
  },
};

/** Los colores de los tejidos, para los banderines y las franjas. Sin amarillo, que es de quien gana. */
export const TEJIDOS = [0xf0388f, 0x12a594, 0xff7a1a, 0x6c4ce0, 0xfff3df, 0x2fae7c, 0xd8334a] as const;

/** Un color en la luz de la escena. */
const rgb = (h: number): RGB => {
  const c = new Color(h);
  return [c.r, c.g, c.b];
};
const por = (q: RGB, k: number): RGB => [q[0] * k, q[1] * k, q[2] * k];

/** Lo que recibe una cara que mira al cielo, con la luz del tema: con esto el pasto, que va sin luces, queda del tono del piso. */
function luzDeArriba(tema: TemaCarrera): RGB {
  const L = luzDe(tema), cielo = new Color(L.hemi.cielo), sol = new Color(L.luzSol.color), [x, y, z] = L.luzSol.desde, alto = y / Math.hypot(x, y, z);
  const de = (k: "r" | "g" | "b"): number => (cielo[k] * L.hemi.fuerza + sol[k] * L.luzSol.fuerza * alto) / Math.PI;
  return [de("r"), de("g"), de("b")];
}

/** Pinta cada vértice y deja la geometría sin nada más: lista para juntarse con otras. */
function pintar(geo: BufferGeometry, tinte: RGB | ((x: number, y: number, z: number, i: number) => RGB)): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute("uv");
  const p = g.getAttribute("position"), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.set(typeof tinte === "function" ? tinte(p.getX(i), p.getY(i), p.getZ(i), i) : tinte, i * 3);
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function juntar(partes: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(partes);
  for (const p of partes) p.dispose();
  return g;
}

/* ------------------------------------------------------------------------------------------ lo que se mece */

/** Hace que un material se meza con el viento: lo que está más lejos de y = 0 se mueve más. `reloj` es la hora del juego. */
function mecer(m: Material, reloj: { value: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTiempo = reloj;
    const cabeza = /* glsl */ `uniform float uTiempo;
void main() {`;
    const cuerpo = /* glsl */ `vec3 transformed = vec3(position);
float altura = position.y * position.y;
vec2 donde = instanceMatrix[3].xz;
float ola = sin(uTiempo * 1.7 - donde.x * 0.21 + donde.y * 0.33) + 0.4 * sin(uTiempo * 3.9 + donde.x * 1.3);
transformed.x += altura * (0.08 + 0.15 * ola);
transformed.z += altura * 0.07 * ola;`;
    sh.vertexShader = sh.vertexShader.replace("void main() {", cabeza).replace("#include <begin_vertex>", cuerpo);
  };
}

/** Una mata de paja brava: hojas duras y finas que salen del mismo pie y se abren. Mide 1 de alto desde `pie` y no pasa de `radio` de su centro. `grueso` es la mitad del ancho de una hoja. */
export function geoPaja(hojas: number, radio: number, pie = 0, grueso = 0.075): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  for (let i = 0; i < hojas; i++) {
    const a = (i / hojas) * Math.PI * 2 + hash(i, 201) * 0.8, abre = radio * (0.25 + 0.75 * hash(i, 202)), alto = i ? 0.62 + 0.38 * hash(i, 203) : 1, w = grueso * (1 + 0.4 * hash(i, 204));
    const cx = Math.cos(a), cz = Math.sin(a), bx = cx * radio * 0.24, bz = cz * radio * 0.24;
    const mx = cx * abre * 0.55, mz = cz * abre * 0.55, my = pie + alto * 0.62, tono = 0.86 + 0.28 * hash(i, 205), v = w * 0.6;
    // El pie ancho, el codo y la punta, que cae hacia afuera.
    pos.push(bx - cz * w, pie, bz + cx * w, bx + cz * w, pie, bz - cx * w, mx + cz * v, my, mz - cx * v);
    pos.push(bx - cz * w, pie, bz + cx * w, mx + cz * v, my, mz - cx * v, mx - cz * v, my, mz + cx * v);
    pos.push(mx - cz * v, my, mz + cx * v, mx + cz * v, my, mz - cx * v, cx * abre, pie + alto, cz * abre);
    const abajo = 0.42 * tono, medio = 0.86 * tono, punta = 1.18 * tono;
    for (const t of [abajo, abajo, medio, abajo, medio, medio, medio, medio, punta]) col.push(t, t, t);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** Una roca gastada: no pasa de 1 de su centro para ningún lado, así su huella es la que mide el auditor de sólidos. */
export function geoRoca(detalle = 1): BufferGeometry {
  const g = new IcosahedronGeometry(1, detalle), p = g.getAttribute("position"), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Mellada, salvo la cima y los cuatro costados, que llegan justo a 1.
    const borde = Math.max(Math.abs(v.x), v.y, Math.abs(v.z));
    v.multiplyScalar(mezcla(0.8 + 0.2 * ruido(v.x * 1.7 + 4, v.y * 1.5 + v.z * 1.9 + 7, 61), 1, suave((borde - 0.86) / 0.14)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return pintar(g, (_x, y, _z, i) => {
    const t = mezcla(0.72, 1.12, c01(y)) * (0.93 + 0.14 * hash(Math.floor(i / 3), 62));
    return [t, t, t * 0.98];
  });
}

/* --------------------------------------------------------------------------------------------- las cajas */

/** Todas las cajas de la escena (las maderas, los andenes, la línea de la meta), cada una con su color, en un solo dibujo. */
export class Cajas {
  private readonly lista: { m: Matrix4; c: Color }[] = [];
  caja(c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
    this.poner(c, new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), new Vector3(Math.max(0.01, x1 - x0), Math.max(0.01, y1 - y0), Math.max(0.01, z1 - z0)));
  }
  /** Una vara de un punto a otro. */
  vara(c: number, a: Vector3, b: Vector3, grosor: number): void {
    this.poner(c, a.clone().add(b).multiplyScalar(0.5), new Vector3(a.distanceTo(b), grosor, grosor), new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), b.clone().sub(a).normalize()));
  }
  private poner(c: number, p: Vector3, e: Vector3, q = new Quaternion()): void {
    this.lista.push({ m: new Matrix4().compose(p, q, e), c: new Color(c) });
  }
  armar(fijo: Group, b: Guarda, material?: Material): InstancedMesh | null {
    if (!this.lista.length) return null;
    const im = new InstancedMesh(b.add(new BoxGeometry(1, 1, 1)), material ?? b.add(new MeshLambertMaterial({ color: 0xffffff })), this.lista.length);
    this.lista.forEach(({ m, c }, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, c);
    });
    im.frustumCulled = false;
    b.add(im);
    fijo.add(im);
    return im;
  }
}

/* --------------------------------------------------------------------------------------------- el campo */

/** El grano de la tierra: casi blanco, con motas y piedritas, para multiplicar el color del piso. */
function texturaDeTierra(b: Guarda): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const L = 256, l = document.createElement("canvas");
  l.width = l.height = L;
  const c = l.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#e9e6e2";
  c.fillRect(0, 0, L, L);
  const mota = (i: number, r: number, color: string, chato = 1): void => {
    const x = hash(i, 71) * L, y = hash(i, 72) * L;
    c.fillStyle = color;
    // Se repite en los bordes: la textura sigue de una baldosa a la otra sin corte.
    for (const dx of [-L, 0, L]) for (const dy of [-L, 0, L]) {
      if (x + dx < -r || x + dx > L + r || y + dy < -r || y + dy > L + r) continue;
      c.beginPath();
      c.ellipse(x + dx, y + dy, r, r * chato, hash(i, 73) * 3, 0, 7);
      c.fill();
    }
  };
  for (let i = 0; i < 46; i++) mota(i, 14 + 26 * hash(i, 74), i % 2 ? "rgba(255,252,246,0.16)" : "rgba(120,96,80,0.08)", 0.6);
  for (let i = 100; i < 560; i++) mota(i, 0.7 + 1.5 * hash(i, 75), i % 3 ? "rgba(90,66,52,0.30)" : "rgba(255,250,240,0.55)");
  for (let i = 600; i < 660; i++) {
    const r = 1.8 + 2.4 * hash(i, 76);
    mota(i, r * 1.25, "rgba(70,48,40,0.34)", 0.7);
    mota(i, r, "rgba(250,240,228,0.75)", 0.62);
  }
  const t = b.add(new CanvasTexture(l));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export interface Campo3D {
  /** Dónde termina el campo por atrás, a la altura de `x`, y por los costados: ahí se apoya el telón. */
  borde(x: number): number;
  xMin: number;
  xMax: number;
  /** A qué altura está el campo en un lugar de atrás de la pista. */
  altura(x: number, z: number): number;
  /** Lo que se dibuja de menos en un equipo justo: de 0 a 1. */
  densidad(k: number): void;
}

export interface OpcionesCampo {
  tema: TemaCarrera;
  /** El borde de atrás de la pista y el de adelante de lo que se ve, en unidades del mundo. */
  zTop: number;
  zBot: number;
  /** De dónde a dónde van los andenes de al lado de la pista, y cuánto campo necesita cada uno detrás de ella. */
  andenes: readonly { x0: number; x1: number; fondo: number }[];
  /** Los lugares de adelante donde se sienta gente: ahí no crece nada. */
  ocupado?(x: number, z: number): boolean;
  /** La hora del juego, para lo que se mece. */
  reloj: { value: number };
  /** Un campo chico, para la largada de la portada: sin lo que queda lejos y con piedras de menos caras. */
  chico?: boolean;
  /** Lo que ocupa el letrero de la largada en el borde de atrás: por ahí no pasa la soga (`tramosDeLaSoga`). */
  huecoDeLaSoga?: HuecoDeLaSoga | null;
}

/** Cuánto campo queda detrás de la pista antes de que se caiga el terreno. */
export const FONDO_DEL_CAMPO = 7;

/** Cuánto campo sigue atrás del corral y delante de la meta en el campo chico, en píxeles del dibujo. */
const AIRE_CHICO = { atras: 420, adelante: 0 };

export function armarCampo(fijo: Group, b: Guarda, g: Geometria3D, o: OpcionesCampo): Campo3D {
  const S = SUELOS[o.tema], luz = luzDe(o.tema), u = g.u, s = escala3D(u), X = (px: number): number => px * s, Z = (py: number): number => py * s * ZC;
  const { zTop, zBot, andenes } = o;
  const aire = o.chico ? AIRE_CHICO : { atras: 900, adelante: 1500 }, xMin = X(g.F0 - g.corral - aire.atras * u), xMax = X(g.metaX + aire.adelante * u), zPista = Math.max(Z(g.y1 + 34 * u), Z(g.bordePista.abajo));
  const borde = (x: number): number => {
    let fondo: number = FONDO_DEL_CAMPO;
    for (const a of andenes) fondo = Math.max(fondo, mezcla(FONDO_DEL_CAMPO, Math.max(FONDO_DEL_CAMPO, a.fondo), suave((x - a.x0 + 14) / 12) * suave((a.x1 + 14 - x) / 12)));
    return zTop - fondo - 1.3 * (ruido(x * 0.11, 3, 81) - 0.5);
  };
  /** Las lomitas de atrás: nada en la pista, y hasta medio metro en el borde. */
  const altura = (x: number, z: number): number => {
    const k = c01((zTop - 0.9 - z) / Math.max(0.1, zTop - 0.9 - borde(x)));
    return 0.55 * suave(k) * ruido(x * 0.16, z * 0.12, 85);
  };

  /* ---- el suelo: una sola malla, con el color de cada tramo mezclado en su borde ---- */
  const pampa = [new Color(S.pampa[0]), new Color(S.pampa[1])] as const;
  const zonas = g.zonas.map((z) => ({ a: X(z.desde), b: X(z.hasta), color: new Color(S.tramo[z.tipo] ?? luz.terreno[z.tipo]) }));
  const enPista = (x: number, z: number, c: Color): void => {
    // El borde entre dos tramos no es una raya: la tierra de uno entra en la del otro.
    const xx = x + 2.4 * (ruido(x * 0.45, z * 0.5, 83) - 0.5);
    const i = Math.max(0, zonas.findIndex((q) => xx >= q.a && xx < q.b)), q = zonas[i], antes = zonas[i - 1], despues = zonas[i + 1];
    if (!q) return;
    c.copy(q.color);
    if (antes && xx - q.a < 0.8) c.lerp(antes.color, 0.5 * (1 - (xx - q.a) / 0.8));
    if (despues && q.b - xx < 0.8) c.lerp(despues.color, 0.5 * (1 - (q.b - xx) / 0.8));
  };
  const NX = Math.max(8, Math.min(320, Math.ceil((xMax - xMin) / 1.5)));
  const filas: ((x: number) => number)[] = [(x) => borde(x) - 9, (x) => borde(x) - 2.6, borde, (x) => mezcla(borde(x), zTop, 0.35), (x) => mezcla(borde(x), zTop, 0.68), () => zTop - 0.9, () => zTop + 0.1];
  const enMedio = Math.max(3, Math.round((zPista - zTop) / 1.5));
  for (let i = 1; i <= enMedio; i++) filas.push(() => mezcla(zTop + 0.1, zPista, i / enMedio));
  for (const k of [0.05, 0.14, 0.28, 0.5, 0.75, 1]) filas.push(() => mezcla(zPista, zBot, k));
  const pos: number[] = [], col: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [], c = new Color(), cp = new Color(), N = filas.length;
  for (let i = 0; i <= NX; i++) for (let j = 0; j < N; j++) {
    const x = mezcla(xMin, xMax, i / NX), z = (filas[j] as (x: number) => number)(x);
    // El campo cae detrás del borde: más allá es el telón.
    const y = altura(x, Math.max(z, borde(x))) - (j === 0 ? 9 : j === 1 ? 1.4 : 0);
    cp.copy(pampa[0]).lerp(pampa[1], suave((ruido(x * 0.09, z * 0.13, 86) - 0.3) * 1.7)).multiplyScalar(0.86 + 0.28 * ruido(x * 0.5, z * 0.6, 87));
    enPista(x, z, c);
    c.multiplyScalar(0.9 + 0.2 * ruido(x * 0.42, z * 0.55, 88)).lerp(cp, Math.max(suave((zTop + 0.5 - z) / 1.1), suave((z - zPista - 0.1) / 1.4)));
    pos.push(x, y, z);
    nor.push(0, 1, 0);
    col.push(c.r, c.g, c.b);
    uv.push(x / 6.6, z / 6.6);
    if (i < NX && j < N - 1) idx.push(i * N + j, i * N + j + 1, (i + 1) * N + j, (i + 1) * N + j, i * N + j + 1, (i + 1) * N + j + 1);
  }
  const geo = b.add(new BufferGeometry());
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const tierra = texturaDeTierra(b), suelo = new Mesh(geo, b.add(new MeshLambertMaterial({ vertexColors: true, ...(tierra ? { map: tierra } : {}) })));
  suelo.frustumCulled = false;
  suelo.receiveShadow = true;
  suelo.userData.aparte = true;
  fijo.add(suelo);

  /* ---- lo que se esparce ---- */
  interface Lugar { x: number; y?: number; z: number; r: number; color?: Color }
  const d = new Object3D(), raleables: { im: InstancedMesh; n: number }[] = [], alSol = luzDeArriba(o.tema);
  const sembrar = (geoS: BufferGeometry, mat: Material, lugares: readonly Lugar[], poner: (r: number, i: number) => void, ralea = false): InstancedMesh | null => {
    if (!lugares.length) return null;
    const im = new InstancedMesh(geoS, mat, lugares.length);
    lugares.forEach((l, i) => {
      d.position.set(l.x, l.y ?? 0, l.z);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(1);
      poner(l.r, i);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      if (l.color) im.setColorAt(i, l.color);
    });
    im.frustumCulled = false;
    b.add(im);
    fijo.add(im);
    if (ralea) raleables.push({ im, n: lugares.length });
    return im;
  };
  const enAndenes = (x: number, z: number): boolean => andenes.some((a) => x > a.x0 - 1.4 && x < a.x1 + 1.4 && z < zTop - 0.8) || (o.ocupado?.(x, z) ?? false);
  const variar = (base: number, k: number) => (i: number): Color => new Color(base).multiplyScalar(1 - k / 2 + k * hash(i, 97));

  // La paja brava: tupida detrás de la pista y en el borde del campo, y suelta adelante.
  const matPaja = b.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  mecer(matPaja, o.reloj);
  const pajas = S.paja.map((h) => {
    const q = rgb(h);
    return new Color(q[0] * alSol[0], q[1] * alSol[1], q[2] * alSol[2]);
  });
  {
    const lugares: Lugar[] = [], cuantas = Math.min(2600, Math.round((xMax - xMin) * 7));
    for (let i = 0; i < cuantas; i++) {
      const x = mezcla(xMin, xMax, hash(i, 91)), modo = i % 10, zb = borde(x);
      // De cada diez, tres en el filo del campo, cinco repartidas atrás y dos adelante.
      const z = modo < 3 ? zb + 0.9 * hash(i, 92) : modo < 8 ? mezcla(zb, zTop - 0.8, Math.pow(hash(i, 92), 0.8)) : mezcla(zPista + 1, Math.min(zBot, zPista + 20), hash(i, 92));
      if (enAndenes(x, z) || (modo >= 3 && ruido(x * 0.2, z * 0.3, 93) < 0.34)) continue;
      lugares.push({ x, y: altura(x, z) - 0.03, z, r: hash(i, 94), color: pajas[Math.floor(hash(i, 95) * pajas.length)] as Color });
    }
    sembrar(b.add(geoPaja(11, 0.8)), matPaja, lugares, (r, i) => {
      const a = 0.5 + 0.7 * r;
      d.rotation.y = r * 40 + i;
      d.scale.set(a * 0.95, a, a * 0.95);
    }, true);
  }
  // Las matas y las rocas de la pista, una por cada una de la lista: su huella y su alto son los que mide el auditor de sólidos. La roca va con el
  // centro en el piso, así asoma justo su alto, y la mata, con su pie. No se mecen: se quedan en su huella.
  const deLista = (tipo: "roca" | "mata" | "piedrita", geoL: BufferGeometry, mat: Material, tinte: (i: number) => Color): void => {
    const items = g.rocas.filter((r) => r.tipo === tipo);
    const im = sembrar(geoL, mat, items.map((r, i) => ({ x: X(r.x), y: tipo === "mata" ? X(r.alto) / 2 : 0, z: Z(r.y), r: r.giro, color: tinte(i) })), (giro, i) => {
      const r = items[i];
      d.rotation.set(0, giro, 0);
      if (r) d.scale.set(X(r.a), X(r.alto), X(r.b) * ZC);
    });
    if (im) im.userData.tipo = tipo;
  };
  const matPiedra = b.add(new MeshLambertMaterial({ vertexColors: true })), roca = b.add(geoRoca(o.chico ? 0 : 1));
  deLista("mata", b.add(geoPaja(17, 0.95, -0.5, 0.17)), b.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })), (i) => pajas[i % pajas.length] as Color);
  deLista("roca", roca, matPiedra, variar(S.piedra, 0.24));
  deLista("piedrita", roca, matPiedra, variar(S.piedrita, 0.12));

  // En la cuesta, el pasto corto que se pisa, con alguna florcita.
  {
    const lugares: Lugar[] = [], flores = [0xf6d9e6, 0xe9b6ff, 0xfff3df].map((h) => new Color(h));
    for (const [k, q] of g.zonas.entries()) if (q.tipo === "cuesta") {
      const a = X(q.desde) + 1.4, largo = Math.max(0, X(q.hasta) - 0.4 - a), n = Math.min(900, Math.round(largo * (zPista - zTop) * 0.7));
      for (let i = 0; i < n; i++) {
        const x = a + largo * hash(i, 105 + k), z = mezcla(zTop + 0.5, zPista, hash(i, 106 + k)), r = hash(i, 107);
        if (ruido(x * 0.3, z * 0.35, 108) > 0.42) lugares.push({ x, y: -0.01, z, r, color: i % 13 ? pajas[i % pajas.length] as Color : flores[i % 3] as Color });
      }
    }
    sembrar(b.add(geoPaja(7, 1.1, 0, 0.16)), matPaja, lugares, (r) => {
      d.rotation.y = r * 50;
      d.scale.set(0.2 + 0.14 * r, 0.16 + 0.12 * r, 0.2 + 0.14 * r);
    }, true);
  }
  // Las piedras encaladas que marcan el borde de la pista.
  {
    const lugares: Lugar[] = [], cal = variar(S.cal, 0.16);
    for (let x = xMin, i = 0; x < xMax; i++) {
      x += 0.85 + 0.5 * hash(i, 101);
      lugares.push({ x, z: zTop - 0.12 + 0.16 * hash(i, 102), r: hash(i, 103), color: cal(i) });
    }
    sembrar(roca, matPiedra, lugares, (r) => {
      d.rotation.y = r * 30;
      d.scale.set(0.24 + 0.16 * r, 0.2 + 0.12 * r, 0.22 + 0.1 * r);
    });
  }
  // La t'ola, el arbusto bajo del altiplano, y alguna piedra suelta.
  {
    const lugares: Lugar[] = [], verde = variar(S.tola, 0.4), suelta = variar(S.piedra, 0.2), n = Math.round((xMax - xMin) * 0.5);
    for (let i = 0; i < n; i++) {
      const x = mezcla(xMin, xMax, hash(i, 111)), z = i % 4 ? mezcla(borde(x), zTop - 3.6, hash(i, 112)) : mezcla(zPista + 3, zPista + 18, hash(i, 112));
      if (!enAndenes(x, z)) lugares.push({ x, y: altura(x, z), z, r: hash(i, 113), color: i % 3 ? verde(i) : suelta(i) });
    }
    sembrar(roca, matPiedra, lugares, (r) => {
      d.rotation.y = r * 20;
      d.scale.set(0.5 + 0.7 * r, 0.32 + 0.42 * r, 0.45 + 0.6 * r);
    }, true);
  }
  // Las casas de adobe con techo de paja, al fondo del campo.
  if (!o.chico) {
    const lugares: Lugar[] = [];
    for (let x = xMin + 14, i = 0; x < xMax - 10; i++, x += 30 + 22 * hash(i, 121)) {
      if (andenes.some((a) => x > a.x0 - 7 && x < a.x1 + 7)) continue;
      const z = borde(x) + 1.9;
      lugares.push({ x, y: altura(x, z) - 0.14, z, r: hash(i, 122) });
    }
    sembrar(b.add(geoCasa(S.adobe, S.techo, S.ventana)), b.add(new MeshLambertMaterial({ vertexColors: true })), lugares, (r) => {
      d.rotation.y = (r - 0.5) * 0.7;
      d.scale.set(1 + 0.25 * r, 1, 1);
    });
  }

  return {
    borde, xMin, xMax, altura,
    densidad(k) {
      for (const { im, n } of raleables) im.count = Math.max(1, Math.round(n * c01(k)));
    },
  };
}

/** Una casa de adobe: las paredes, la puerta, una ventana y el techo de paja a dos aguas. */
function geoCasa(adobe: number, techo: number, ventana: RGB): BufferGeometry {
  const a = rgb(adobe), t = rgb(techo);
  const caja = (w: number, h: number, x: number, y: number, z: number, q: RGB): BufferGeometry => pintar(new BoxGeometry(w, h, 0.08).translate(x, y, z), q);
  const aguas = new BufferGeometry();
  const X = 2.05, Y0 = 1.58, Y1 = 2.75, Z = 1.45;
  aguas.setAttribute("position", new Float32BufferAttribute([
    -X, Y0, Z, X, Y0, Z, X, Y1, 0, -X, Y0, Z, X, Y1, 0, -X, Y1, 0,
    X, Y0, -Z, -X, Y0, -Z, -X, Y1, 0, X, Y0, -Z, -X, Y1, 0, X, Y1, 0,
    X, Y0, Z, X, Y0, -Z, X, Y1, 0, -X, Y0, -Z, -X, Y0, Z, -X, Y1, 0,
  ], 3));
  return juntar([
    pintar(new BoxGeometry(3.6, 1.7, 2.2).translate(0, 0.85, 0), (_x, y) => por(a, y < 0.4 ? 0.82 : 1.05)),
    pintar(aguas, (_x, y, _z, i) => por(t, (y > 2 ? 1.12 : 0.8) * (0.95 + 0.1 * hash(i, 131)))),
    caja(0.72, 1.15, -0.75, 0.58, 1.12, por(a, 0.32)), caja(0.62, 0.52, 0.85, 1.02, 1.12, ventana), caja(0.78, 0.08, 0.85, 0.72, 1.14, por(a, 1.5)),
  ]);
}

/* ------------------------------------------------------------------------------------- la soga y la pirca */

/** De dónde a dónde va el letrero de la largada. Con `pegado`, del otro lado la soga sale de al lado de su poste. */
export interface HuecoDeLaSoga { de: number; a: number; pegado?: boolean }
/**
 * Los postes de la soga, partidos donde está el letrero de la largada: colgaba delante de sus letras. Los de antes quedan, y del otro lado sigue
 * enseguida: con un poste cada quinto de pantalla, en un celular el fondo de la largada quedaba pelado.
 */
export function tramosDeLaSoga(xs: readonly number[], hueco?: HuecoDeLaSoga | null): number[][] {
  if (!hueco) return [[...xs]];
  const antes = xs.filter((x) => x < hueco.de), despues = xs.filter((x) => x > hueco.a), [uno, dos] = despues;
  if (hueco.pegado && uno !== undefined && dos !== undefined && uno - hueco.a > 0.3 * (dos - uno)) despues.unshift(hueco.a);
  return [antes, despues].filter((t) => t.length > 1);
}
/** Los postes del borde de atrás, con la soga y sus banderines de tejido entre uno y otro, menos en el `hueco`. En la recta van cada vez más juntos: ya se llega. */
export function armarBanderines(fijo: Group, b: Guarda, g: Geometria3D, z: number, reloj: { value: number }, hueco?: HuecoDeLaSoga | null): void {
  const s = escala3D(g.u), u = g.u, paso = g.pasoPostes, xs: number[] = [];
  for (let x = g.F0 + (Math.max(0, Math.floor((g.F0 - 400 * u) / paso)) + 0.5) * paso; x < g.metaX - 40 * u; x += paso * (1 - 0.6 * c01((x - g.Xs) / Math.max(1, g.metaX - g.Xs)))) xs.push(x * s);
  const tramos = tramosDeLaSoga(xs, hueco), van = tramos.flat();
  if (!van.length) return;
  const ALTO = 2.6, d = new Object3D();
  const postes = new InstancedMesh(b.add(pintar(new CylinderGeometry(0.075, 0.11, ALTO, 6, 1).translate(0, ALTO / 2, 0), (_x, y) => (y > 1.5 ? [0.36, 0.2, 0.11] : [0.24, 0.13, 0.08]))), b.add(new MeshLambertMaterial({ vertexColors: true })), van.length);
  postes.userData.que = "postes de la soga";
  van.forEach((x, i) => {
    d.position.set(x, 0, z);
    d.updateMatrix();
    postes.setMatrixAt(i, d.matrix);
  });
  // La soga cuelga entre poste y poste. Los banderines van en ella, de a uno.
  const sogas = new Cajas(), lugares: { x: number; y: number }[] = [];
  const cuelga = (k: number, largo: number): number => ALTO - 0.12 - Math.min(0.55, 0.06 * largo) * 4 * k * (1 - k);
  for (const tramo of tramos) tramo.forEach((xa, i) => {
    const xb = tramo[i + 1];
    if (xb === undefined) return;
    const largo = xb - xa, varas = 6, n = Math.max(2, Math.round(largo / 0.78)), punto = (k: number): Vector3 => new Vector3(mezcla(xa, xb, k), cuelga(k, largo), z);
    for (let k = 0; k < varas; k++) sogas.vara(0xe9dcc6, punto(k / varas), punto((k + 1) / varas), 0.045);
    for (let k = 0; k < n; k++) lugares.push({ x: mezcla(xa, xb, (k + 0.5) / n), y: cuelga((k + 0.5) / n, largo) });
  });
  // Un triángulo con su franja clara arriba.
  const tela = new BufferGeometry(), w = 0.31, h = 0.74, f = 0.2, v = w * (1 - f);
  tela.setAttribute("position", new Float32BufferAttribute([-w, 0, 0, -v, -h * f, 0, w, 0, 0, w, 0, 0, -v, -h * f, 0, v, -h * f, 0, -v, -h * f, 0, 0, -h, 0, v, -h * f, 0], 3));
  tela.setAttribute("color", new Float32BufferAttribute([...Array<number>(18).fill(1.5), 0.94, 0.94, 0.94, 0.8, 0.8, 0.8, 1.04, 1.04, 1.04], 3));
  const mat = b.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  mecer(mat, reloj);
  const im = new InstancedMesh(b.add(tela), mat, Math.max(1, lugares.length)), c = new Color();
  lugares.forEach((l, i) => {
    d.position.set(l.x, l.y, z + 0.03);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, c.setHex(TEJIDOS[i % TEJIDOS.length] as number).multiplyScalar(0.86));
  });
  im.count = lugares.length;
  im.userData.que = "lo que cuelga de la soga";
  for (const m of [postes, im]) {
    m.frustumCulled = false;
    b.add(m);
    fijo.add(m);
  }
  sogas.armar(fijo, b);
}

/** Un muro de pirca, piedra sobre piedra, de `x0` a `x1`. No pasa de `ancho` para cada lado de `z`. */
export function armarPirca(fijo: Group, b: Guarda, tema: TemaCarrera, x0: number, x1: number, z: number, alto: number, ancho: number, chico = false, piedra = SUELOS[tema].piedra): void {
  const d = new Object3D(), lista: Matrix4[] = [], filas = Math.max(1, Math.round(alto / 0.37)), h = alto / filas;
  for (let f = 0; f < filas; f++) for (let x = x0 + 0.3 * (f % 2), i = 0; x < x1; i++) {
    const w = 0.3 + 0.16 * hash(i, 151 + f);
    d.position.set(x + w, h * (f + 0.5), z);
    d.rotation.set(0, (hash(i, 157 + f) - 0.5) * 0.3, (hash(i, 161 + f) - 0.5) * 0.16);
    d.scale.set(w * 1.08, h * 0.66, ancho * (0.82 + 0.18 * hash(i, 163 + f)));
    d.updateMatrix();
    lista.push(d.matrix.clone());
    x += w * 1.9;
  }
  if (!lista.length) return;
  const im = new InstancedMesh(b.add(geoRoca(chico ? 0 : 1)), b.add(new MeshLambertMaterial({ vertexColors: true })), lista.length), base = new Color(piedra), c = new Color();
  lista.forEach((m, i) => {
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.copy(base).multiplyScalar(0.8 + 0.42 * hash(i, 167)));
  });
  im.frustumCulled = false;
  b.add(im);
  fijo.add(im);
}

/** Los charcos del lodo: el borde oscuro y mojado, y el agua, que refleja el cielo. */
export function armarCharcos(fijo: Group, b: Guarda, lugares: readonly { x: number; z: number; r: number }[], barro: number, agua: number): void {
  if (!lugares.length) return;
  const N = 24, forma = (k: number): BufferGeometry => {
    const pos: number[] = [];
    const p = (i: number): [number, number] => {
      const a = (i / N) * Math.PI * 2, r = k * (0.76 + 0.24 * ruido(4 + 1.6 * Math.cos(a), 4 + 1.6 * Math.sin(a), 171));
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    for (let i = 0; i < N; i++) {
      const [xa, za] = p(i), [xb, zb] = p(i + 1);
      pos.push(0, 0, 0, xb, 0, zb, xa, 0, za);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    return g;
  };
  const d = new Object3D();
  for (const [k, y, color] of [[1, 0.03, barro], [0.72, 0.05, agua]] as const) {
    const im = new InstancedMesh(b.add(forma(k)), b.add(new MeshBasicMaterial({ color })), lugares.length);
    lugares.forEach((l, i) => {
      d.position.set(l.x, y, l.z);
      d.rotation.y = 0.4 * (l.r - 0.5);
      d.scale.set(0.9 + l.r * 1.3, 1, 0.45 + l.r * 0.55);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    im.frustumCulled = false;
    b.add(im);
    fijo.add(im);
  }
}
