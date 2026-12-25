import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, type Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  Quaternion, RepeatWrapping, type Scene, SRGBColorSpace, SphereGeometry, Vector3,
} from "three";
import { hash } from "../tres/ids";
import { TEJIDOS, type Cajas, type Guarda } from "./carrera-3d-altiplano";
import { juntar, vestir, type RigLlama } from "./carrera-3d-llama";
import { puntoDeLaCinta, queLaToca, type Hocico, type MomentoDeLaCinta } from "./carrera-cinta";
import type { TemaCarrera } from "./carrera-luz";

/**
 * La fiesta del pueblo, a la que van todas las llamas: el arco forrado en aguayos, con su plata y sus pompones, la cinta que lo cierra, el camino marcado
 * con cal y la iglesia de adobe.
 *
 * Nada mira quién gana. A la cinta la estira el hocico que la toca, sea de quien sea, y se corta con el golpe: todo es función de la hora.
 */

type RGB = readonly [number, number, number];
const luz = (h: number): RGB => {
  const c = new Color(h);
  return [c.r, c.g, c.b];
};
const por = (q: RGB, k: number): RGB => [q[0] * k, q[1] * k, q[2] * k];
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;

/* ------------------------------------------------------------------------------------------------ el arco */

/** Un poste de 1 de radio y 1 de alto, forrado en tejidos: cada vuelta de otro color. */
function geoPosteForrado(): BufferGeometry {
  const partes: BufferGeometry[] = [], N = 15;
  for (let i = 0; i < N; i++) {
    const franja = i % 3 === 1 ? luz(0xfff3df) : luz(TEJIDOS[(i * 2) % TEJIDOS.length] as number);
    partes.push(vestir(new CylinderGeometry(1, 1, 1 / N, 8, 1, i > 0 && i < N - 1).translate(0, (i + 0.5) / N - 0.5, 0), franja));
  }
  return juntar(partes);
}

/** La tela del travesaño: aguayos cosidos uno al lado del otro, con sus franjas y sus rombos. */
function telaDelArco(b: Guarda, aguayos: number): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const l = document.createElement("canvas"), A = 128;
  l.width = A * 4;
  l.height = 64;
  const c = l.getContext("2d");
  if (!c) return null;
  const fondos = ["#d81e6e", "#12806f", "#6c3fd0", "#e2611a"];
  for (let i = 0; i < 4; i++) {
    const x = i * A;
    c.fillStyle = fondos[i] as string;
    c.fillRect(x, 0, A, 64);
    for (const [y, h, q] of [[0, 5, "#1b1522"], [5, 4, "#fff3df"], [12, 5, "#ff9a4a"], [47, 5, "#4db8e8"], [55, 4, "#fff3df"], [59, 5, "#1b1522"]] as const) {
      c.fillStyle = q;
      c.fillRect(x, y, A, h);
    }
    for (let k = 0; k < 4; k++) {
      const xm = x + 16 + k * 32;
      c.fillStyle = "#fff3df";
      c.beginPath();
      c.moveTo(xm, 21);
      c.lineTo(xm + 11, 32);
      c.lineTo(xm, 43);
      c.lineTo(xm - 11, 32);
      c.fill();
      c.fillStyle = "#1b1522";
      c.fillRect(xm - 3, 29, 6, 6);
    }
    c.fillStyle = "#1b1522";
    c.fillRect(x + A - 2, 0, 3, 64);
  }
  const t = b.add(new CanvasTexture(l));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.repeat.x = Math.max(1, Math.round(aguayos)) / 4;
  t.anisotropy = 4;
  return t;
}

/** Un plato de plata repujada, visto por sus dos caras desde +x y -x. */
function geoPlato(chica: boolean): BufferGeometry {
  const claro: RGB = [0.94, 0.97, 1.02], medio: RGB = [0.62, 0.67, 0.75];
  if (chica) return vestir(new CylinderGeometry(0.36, 0.36, 0.4, 8, 1).rotateZ(Math.PI / 2), claro);
  return juntar([
    vestir(new CylinderGeometry(0.36, 0.36, 0.38, 18, 1).rotateZ(Math.PI / 2), medio),
    vestir(new CylinderGeometry(0.3, 0.3, 0.42, 18, 1).rotateZ(Math.PI / 2), claro, { caras: 0.1, semilla: 5 }),
    vestir(new CylinderGeometry(0.15, 0.15, 0.46, 12, 1).rotateZ(Math.PI / 2), medio),
    vestir(new CylinderGeometry(0.09, 0.09, 0.5, 10, 1).rotateZ(Math.PI / 2), claro),
  ]);
}

export interface ArcoDeFiesta {
  postes: Mesh[];
  /** Los materiales de los postes: en el cruce se apagan un poco para no tapar el cuerpo que cruza. */
  materiales: MeshLambertMaterial[];
  /** Los del travesaño y sus adornos: de costado se los ve de punta y quedarían delante de quien ganó, así que con la pantalla acostada se apagan igual. */
  deArriba: { opacity: number }[];
  viga: Mesh;
  /** Lleva la plata y los pompones adonde quedó el travesaño: entre qué postes, a qué altura, y cuánto se angosta la pista. */
  adornar(zA: number, zB: number, y: number, k: number): void;
}

/** Lo que mide el travesaño de alto. */
export const ALTO_VIGA = 1.1;

/** Los dos postes y el travesaño, con sus adornos. Dónde va cada cosa lo dice la toma (`ponerArco`, `carrera-3d.ts`). `chica`: para la largada de la portada, donde se lo ve de lejos. */
export function armarArco(fijo: Group, b: Guarda, x: number, largo: number, chica = false): ArcoDeFiesta {
  const geoPoste = b.add(geoPosteForrado()), materiales: MeshLambertMaterial[] = [];
  const postes = [0, 1].map(() => {
    const m = b.add(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1 })), p = new Mesh(geoPoste, m);
    p.userData.que = "poste de la meta";
    materiales.push(m);
    fijo.add(p);
    return p;
  });
  const tela = telaDelArco(b, largo / 2.6), deLaViga = b.add(new MeshLambertMaterial({ ...(tela ? { map: tela } : { color: 0xd81e6e }), transparent: true })), viga = new Mesh(b.add(new BoxGeometry(0.3, ALTO_VIGA, largo)), deLaViga);
  viga.userData.que = "viga";
  fijo.add(viga);
  const PLATOS = Math.max(4, Math.round(largo / 2.6)), POMPONES = Math.max(8, Math.round(largo / (chica ? 2.2 : 1.1))) * 2;
  const material = b.add(new MeshLambertMaterial({ vertexColors: true, transparent: true })), platos = new InstancedMesh(b.add(geoPlato(chica)), material, PLATOS);
  const pompones = new InstancedMesh(b.add(vestir(new IcosahedronGeometry(1, chica ? 0 : 1), [1, 1, 1], { rulos: 0.12, caras: 0.22, semilla: 9 })), material, POMPONES + 2), c = new Color();
  for (let i = 0; i < POMPONES + 2; i++) pompones.setColorAt(i, c.setHex(TEJIDOS[(i * 3) % TEJIDOS.length] as number));
  for (const m of [platos, pompones]) {
    m.frustumCulled = false;
    b.add(m);
    fijo.add(m);
  }
  platos.userData.que = "platos del arco";
  pompones.userData.que = "pompón del arco";
  let clave = "";
  const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), e = new Vector3();
  return {
    postes, materiales, deArriba: [deLaViga, material], viga,
    adornar(zA, zB, y, k) {
      const nueva = `${zA}|${zB}|${y}|${k}`;
      if (nueva === clave) return;
      clave = nueva;
      const en = (f: number): number => mezcla(zA, zB, f);
      for (let i = 0; i < PLATOS; i++) platos.setMatrixAt(i, m.compose(p.set(x, y, en((i + 0.5) / PLATOS)), q, e.set(1, 1, 1 / k)));
      for (let i = 0; i < POMPONES; i++) {
        const r = 0.17 + 0.04 * hash(i, 301), arriba = i % 2 === 0;
        pompones.setMatrixAt(i, m.compose(p.set(x, y + (arriba ? ALTO_VIGA / 2 + 0.05 : -ALTO_VIGA / 2 + r - 0.1), en((Math.floor(i / 2) + 0.5) / (POMPONES / 2))), q, e.set(r, r, r / k)));
      }
      // Uno más grande encima de cada poste.
      for (const [i, z] of [zA, zB].entries()) pompones.setMatrixAt(POMPONES + i, m.compose(p.set(x, y + ALTO_VIGA / 2 + 0.16, z), q, e.set(0.27, 0.27, 0.27 / k)));
      platos.instanceMatrix.needsUpdate = pompones.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ----------------------------------------------------------------------------------------------- la cinta */

export interface Cinta3D {
  cuadro(e: MomentoDeLaCinta, x: number): void;
  readonly mallas: readonly Mesh[];
}

/** En cuántos tramos va, y cuánto mide de ancho. */
const TRAMOS = 24, MITAD = TRAMOS / 2, ANCHO = 0.3;

export function crearCinta(escena: Scene, b: Guarda, chica = false): Cinta3D {
  // Cada tramo es de un color de lana, sin compartir vértices: así la raya entre uno y otro es nítida.
  const pos = new Float32Array(TRAMOS * 6 * 3), col = new Float32Array(TRAMOS * 6 * 3), lana = [0xf0388f, 0xfff3df, 0x12a594, 0xfff3df, 0xff7a1a, 0xfff3df].map(luz);
  for (let i = 0; i < TRAMOS; i++) for (let j = 0; j < 6; j++) col.set(lana[(i < MITAD ? i : TRAMOS - 1 - i) % lana.length] as RGB, (i * 6 + j) * 3);
  const geo = b.add(new BufferGeometry()), p = new Float32BufferAttribute(pos, 3).setUsage(DynamicDrawUsage);
  geo.setAttribute("position", p);
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(Array.from({ length: TRAMOS * 6 }, () => [0.75, 0.6, 0.3]).flat(), 3));
  const cinta = new Mesh(geo, b.add(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
  const BORLAS = chica ? 0 : 18, borlas = new InstancedMesh(b.add(juntar([
    vestir(new SphereGeometry(0.085, 6, 5), [1, 1, 1]), vestir(new ConeGeometry(0.1, 0.24, 6, 1).translate(0, -0.17, 0), [0.82, 0.82, 0.82], { caras: 0.15 }),
  ])), b.add(new MeshLambertMaterial({ vertexColors: true })), BORLAS), c = new Color();
  for (let i = 0; i < BORLAS; i++) borlas.setColorAt(i, c.setHex(TEJIDOS[(i * 2) % TEJIDOS.length] as number));
  borlas.instanceMatrix.setUsage(DynamicDrawUsage);
  for (const m of [cinta, borlas]) {
    m.frustumCulled = false;
    m.userData.aparte = true;
    escena.add(m);
  }
  cinta.userData.que = "cinta";
  borlas.userData.que = "borlas de la cinta";
  b.add(borlas);
  const a: Hocico = { x: 0, y: 0, z: 0 }, d: Hocico = { x: 0, y: 0, z: 0 }, m = new Matrix4(), q = new Quaternion(), v = new Vector3(), uno = new Vector3(1, 1, 1);
  /** De dónde a dónde va cada tramo, del poste a la punta: más cortos cerca de la punta, donde se dobla. */
  const corte = (i: number): number => 1 - (1 - i / MITAD) ** 1.9;
  return {
    mallas: [cinta, borlas],
    cuadro(e, x) {
      const toca = queLaToca(x, e.hocicos);
      for (let lado = 0; lado < 2; lado++) for (let i = 0; i < MITAD; i++) {
        puntoDeLaCinta(x, e, toca, lado as 0 | 1, corte(i), a);
        puntoDeLaCinta(x, e, toca, lado as 0 | 1, corte(i + 1), d);
        // Va un poco volcada: de costado y de frente se ve una cinta y no un hilo.
        const w = ANCHO / 2, o = (lado * MITAD + i) * 6, poner = (k: number, h: Hocico, s: number): void => void p.setXYZ(o + k, h.x + 0.55 * w * s, h.y + 0.85 * w * s, h.z);
        poner(0, a, 1), poner(1, a, -1), poner(2, d, 1), poner(3, d, 1), poner(4, a, -1), poner(5, d, -1);
      }
      p.needsUpdate = true;
      const medio = toca?.z ?? (e.zA + e.zB) / 2;
      for (let i = 0; i < BORLAS; i++) {
        const z = mezcla(e.zA, e.zB, (i + 0.5) / BORLAS), lado = z < medio ? 0 : 1, poste = lado ? e.zB : e.zA;
        puntoDeLaCinta(x, e, toca, lado, c01((z - poste) / (medio - poste || 1)), a);
        borlas.setMatrixAt(i, m.compose(v.set(a.x - 0.08, a.y - (a.y > 0.4 ? 0.2 : 0), a.z), q, uno));
      }
      borlas.instanceMatrix.needsUpdate = true;
    },
  };
}

/** La punta del hocico, en las medidas de la cabeza (`RigLlama.cabeza`). */
const PUNTA = new Vector3(17.8, 2.2, 0);
/** Dónde está en el mundo la punta del hocico de una llama, con su cuello como va en este cuadro. */
export const hocicoDe = (r: Pick<RigLlama, "cabeza">, sale: Vector3): Vector3 => sale.copy(PUNTA).applyMatrix4(r.cabeza.matrixWorld);

/* ----------------------------------------------------------------------------------------- el camino y el pueblo */

/** Una raya de cal echada a mano a lo largo del camino: tramos desparejos, cada uno un poco corrido. */
export function rayaDeCal(cajas: Cajas, color: number, x0: number, x1: number, z: number, semilla: number): void {
  for (let x = x0, i = 0; x < x1 - 0.2; i++) {
    const largo = Math.min(x1 - x, 1.6 + 1.9 * hash(i, 311 + semilla)), w = 0.085 + 0.05 * hash(i, 317 + semilla), corre = 0.09 * (hash(i, 323 + semilla) - 0.5), cual = new Color(color).multiplyScalar(0.9 + 0.12 * hash(i, 331 + semilla));
    cajas.caja(cual.getHex(), x, x + largo, 0, 0.05, z + corre - w, z + corre + w);
    x += largo + (hash(i, 337 + semilla) > 0.7 ? 0.22 : 0.02);
  }
}
/** Una raya de cal de lado a lado del camino: la de la largada y la de la fiesta. */
export function calDeLadoALado(cajas: Cajas, color: number, x: number, grueso: number, z0: number, z1: number, semilla: number): void {
  for (let z = z0, i = 0; z < z1; i++) {
    const largo = Math.min(z1 - z, 0.5 + 0.7 * hash(i, 341 + semilla)), corre = 0.05 * (hash(i, 347 + semilla) - 0.5), cual = new Color(color).multiplyScalar(0.92 + 0.1 * hash(i, 349 + semilla));
    cajas.caja(cual.getHex(), x + corre, x + corre + grueso, 0, 0.06, z, z + largo);
    z += largo;
  }
}

const PUEBLO: Record<TemaCarrera, { adobe: number; cal: number; techo: number; adentro: RGB }> = {
  oscuro: { adobe: 0xb06f4c, cal: 0xf0d9c6, techo: 0x9a4a36, adentro: [2.4, 1.35, 0.5] },
  claro: { adobe: 0xcd9468, cal: 0xfff6e8, techo: 0xb4573c, adentro: [0.15, 0.11, 0.12] },
};

/** La iglesia de adobe del pueblo: la nave con su techo de teja, la torre con su campana y la cruz. Mira a +z y mide 7 de alto. */
function geoIglesia(tema: TemaCarrera): BufferGeometry {
  const P = PUEBLO[tema], adobe = luz(P.adobe), cal = luz(P.cal), teja = luz(P.techo), partes: BufferGeometry[] = [];
  const caja = (w: number, h: number, l: number, x: number, y: number, z: number, q: RGB): void => void partes.push(vestir(new BoxGeometry(w, h, l).translate(x, y + h / 2, z), (_x, yy) => por(q, 0.86 + 0.16 * c01((yy - y) / h))));
  // La nave, de costado al camino, y su techo a dos aguas.
  caja(5.6, 2.7, 3, -1, 0, 0, adobe);
  const X0 = -4.1, X1 = 1.9, Y0 = 2.6, Y1 = 4.1, Z = 1.8, techo = new BufferGeometry();
  techo.setAttribute("position", new Float32BufferAttribute([
    X0, Y0, Z, X1, Y0, Z, X1, Y1, 0, X0, Y0, Z, X1, Y1, 0, X0, Y1, 0,
    X1, Y0, -Z, X0, Y0, -Z, X0, Y1, 0, X1, Y0, -Z, X0, Y1, 0, X1, Y1, 0,
    X0, Y0, -Z, X0, Y0, Z, X0, Y1, 0, X1, Y0, Z, X1, Y0, -Z, X1, Y1, 0,
  ], 3));
  techo.setAttribute("uv", new Float32BufferAttribute(new Float32Array(36), 2));
  partes.push(vestir(techo, (_x, y) => por(teja, y > 3 ? 1.08 : 0.82), { caras: 0.07 }));
  // Las ventanitas de la nave, encaladas.
  for (const x of [-3, -1.2, 0.5]) {
    caja(0.8, 1, 0.1, x, 1.05, 1.5, cal);
    partes.push(vestir(new BoxGeometry(0.46, 0.66, 0.12).translate(x, 1.55, 1.52), P.adentro));
  }
  // La torre: el cuerpo, la puerta, el campanario abierto a los cuatro lados, su techo y la cruz.
  caja(2.2, 3.7, 2.2, 3, 0, 0.6, adobe);
  caja(2.5, 0.28, 2.5, 3, 3.7, 0.6, cal);
  for (const [dx, dz] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]] as const) caja(0.42, 1.25, 0.42, 3 + dx, 3.98, 0.6 + dz, cal);
  caja(2.3, 0.22, 2.3, 3, 5.23, 0.6, cal);
  partes.push(vestir(new ConeGeometry(1.75, 1.2, 4, 1).rotateY(Math.PI / 4).translate(3, 6.05, 0.6), teja, { caras: 0.08 }));
  partes.push(vestir(new CylinderGeometry(0.2, 0.46, 0.62, 9, 1).translate(3, 4.75, 0.6), [0.5, 0.32, 0.14]));
  caja(0.1, 0.8, 0.1, 3, 6.6, 0.6, cal);
  caja(0.46, 0.1, 0.1, 3, 7.05, 0.6, cal);
  caja(1.15, 2, 0.12, 3, 0, 1.72, cal);
  partes.push(vestir(new BoxGeometry(0.74, 1.6, 0.14).translate(3, 0.8, 1.74), [0.2, 0.1, 0.06]));
  return juntar(partes);
}

/** La iglesia, atrás de donde se junta la gente. */
export function armarIglesia(fijo: Group, b: Guarda, tema: TemaCarrera, x: number, y: number, z: number): void {
  const m = new Mesh(b.add(geoIglesia(tema)), b.add(new MeshLambertMaterial({ vertexColors: true })));
  m.position.set(x, y - 0.12, z);
  m.rotation.y = 0.16;
  m.userData.que = "iglesia";
  m.userData.aparte = true;
  fijo.add(m);
}
