import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, type Material, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, SphereGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "../tres/ids";

/**
 * Las llamas de la carrera en 3D: lanudas, con el lomo tapado por su aguayo, el collar de borlas y los pompones en las orejas con que se
 * adorna a las llamas en el altiplano.
 *
 * Todas las llamas se dibujan juntas: cada parte del cuerpo es una sola malla con una copia por llama, así sesenta cuestan casi los mismos
 * dibujos que una. Cada llama guarda sus articulaciones en grupos sin dibujo (`RigLlama`): quien la anima las mueve como siempre y
 * `volcar` pasa cada una a la placa.
 *
 * Mira a +x, con los pies en y = 0, y se mide en unidades del dibujo (`LLAMA_ALTO`). La cadera está a 30 y la suela a 32,2 de la cadera: con
 * esa medida se apoyan en el piso (`largadas/carrera.ts`).
 */

interface Guarda {
  add<T extends { dispose(): void }>(x: T): T;
}

type RGB = readonly [number, number, number];
type Tinte = RGB | ((x: number, y: number, z: number) => RGB);

const mezcla = (a: number, b: number, k: number): number => a + (b - a) * Math.max(0, Math.min(1, k));
const gris = (v: number): RGB => [v, v, v];

/** Un color de la paleta, en la luz de la escena. */
function luzDe(hex: number): RGB {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

/** Los rulos de la lana: suben y bajan la superficie de a poco, siempre igual en el mismo punto. */
const rulo = (x: number, y: number, z: number): number =>
  Math.sin(x * 0.62 + 1.3) * Math.sin(y * 0.71 + 0.4) * Math.sin(z * 0.66 + 2.1) + 0.5 * Math.sin(x * 1.31 + y * 0.9) * Math.sin(z * 1.27 - y * 0.6);

/**
 * Una pieza lista para juntarse con otras: cada triángulo suelto, con su cara plana y su color. `rulos` es cuánto se mueve la superficie y
 * `caras`, cuánto cambia el tono de una cara a la de al lado.
 */
export function vestir(geo: BufferGeometry, tinte: Tinte, o: { rulos?: number; caras?: number; semilla?: number; blando?: boolean } = {}): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const p = g.getAttribute("position"), col = new Float32Array(p.count * 3), r = o.rulos ?? 0;
  if (r) for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + r * rulo(x, y, z);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  for (let i = 0; i < p.count; i += 3) {
    const f = 1 + (o.caras ?? 0) * (hash(i / 3, 911 + (o.semilla ?? 0)) - 0.5) * 2;
    for (let j = i; j < i + 3; j++) {
      const c = typeof tinte === "function" ? tinte(p.getX(j), p.getY(j), p.getZ(j)) : tinte;
      col.set([c[0] * f, c[1] * f, c[2] * f], j * 3);
    }
  }
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setAttribute("suelta", new Float32BufferAttribute(new Float32Array(p.count), 1));
  g.computeVertexNormals();
  if (o.rulos || o.blando) ablandar(g);
  return g;
}

/** La lana no tiene filos: cada cara mira un poco hacia donde miran sus vecinas. */
function ablandar(g: BufferGeometry): void {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), suma = new Map<string, Vector3>(), v = new Vector3();
  const donde = (i: number): string => [p.getX(i), p.getY(i), p.getZ(i)].map((q) => q.toFixed(2)).join();
  for (let i = 0; i < p.count; i++) {
    const k = donde(i), s = suma.get(k) ?? new Vector3();
    suma.set(k, s.add(v.fromBufferAttribute(n, i)));
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(suma.get(donde(i)) as Vector3).normalize().multiplyScalar(1.9).add(new Vector3().fromBufferAttribute(n, i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

export function juntar(partes: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(partes);
  for (const p of partes) p.dispose();
  return g;
}

/** Una bola de lana: un cuerpo de muchas caras estirado, con sus rulos. */
function lana(detalle: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, tinte: Tinte, semilla: number, rulos = 0.09): BufferGeometry {
  const g = new IcosahedronGeometry(1, detalle);
  const p = g.getAttribute("position");
  // Los rulos se miden sobre el cuerpo ya estirado: así son parejos en una pieza larga y en una corta.
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) * rx, b = p.getY(i) * ry, c = p.getZ(i) * rz, k = 1 + rulos * rulo(a + semilla, b, c);
    p.setXYZ(i, x + a * k, y + b * k, z + c * k);
  }
  return vestir(g, tinte, { caras: 0.075, semilla, blando: true });
}

/** Un mechón: una punta de tres caras que cae desde la lana. */
function mechon(x: number, y: number, z: number, dx: number, dy: number, dz: number, ancho: number, tinte: Tinte, semilla: number): BufferGeometry {
  const largo = Math.hypot(dx, dy, dz) || 1, g = new ConeGeometry(ancho, largo, 3, 1, true);
  g.translate(0, largo / 2, 0);
  const o = new Object3D();
  o.position.set(x, y, z);
  o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / largo, dy / largo, dz / largo));
  o.updateMatrix();
  g.applyMatrix4(o.matrix);
  const lista = vestir(g, tinte, { caras: 0.08, semilla }), p = lista.getAttribute("position"), suelta = lista.getAttribute("suelta");
  // La raíz está agarrada a la lana y la punta se mueve con el aire (`crearTropilla`).
  for (let i = 0; i < p.count; i++) suelta.setX(i, Math.min(1, Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) / largo));
  return lista;
}

/** Un tubo que cambia de grosor a lo largo de una curva: el cuello, una pata, una oreja. */
function tubo(puntos: readonly (readonly [x: number, y: number, z: number, radio: number])[], lados: number, anillos: number, tinte: Tinte, o: { rulos?: number; caras?: number; semilla?: number; chato?: number } = {}): BufferGeometry {
  const curva = new CatmullRomCurve3(puntos.map(([x, y, z]) => new Vector3(x, y, z)));
  const v: number[] = [], idx: number[] = [], c = new Vector3(), t = new Vector3(), n = new Vector3(), b = new Vector3();
  for (let i = 0; i <= anillos; i++) {
    const k = i / anillos, q = k * (puntos.length - 1), j = Math.min(puntos.length - 2, Math.floor(q));
    const r = mezcla(puntos[j]?.[3] ?? 1, puntos[j + 1]?.[3] ?? 1, q - j);
    curva.getPoint(k, c);
    curva.getTangent(k, t);
    b.set(0, 0, 1);
    n.crossVectors(b, t).normalize();
    for (let a = 0; a < lados; a++) {
      const g = (a / lados) * Math.PI * 2 + (i % 2 ? Math.PI / lados : 0), x = c.x + n.x * Math.cos(g) * r, y = c.y + n.y * Math.cos(g) * r, z = c.z + Math.sin(g) * r * (o.chato ?? 1);
      const f = 1 + (o.rulos ?? 0) * rulo(x * 1.2, y * 1.2, z * 1.2);
      v.push(c.x + (x - c.x) * f, c.y + (y - c.y) * f, c.z + (z - c.z) * f);
      if (i < anillos) {
        const d = (a + 1) % lados, A = i * lados + a, B = i * lados + d, C = A + lados, D = B + lados;
        if (i % 2) idx.push(A, C, D, A, D, B);
        else idx.push(A, C, B, B, C, D);
      }
    }
  }
  // Las dos tapas.
  const abajo = v.length / 3;
  curva.getPoint(0, c);
  v.push(c.x, c.y, c.z);
  curva.getPoint(1, c);
  v.push(c.x, c.y, c.z);
  for (let a = 0; a < lados; a++) {
    const d = (a + 1) % lados;
    idx.push(abajo, a, d, abajo + 1, anillos * lados + d, anillos * lados + a);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  return vestir(g, tinte, o);
}

/* ------------------------------------------------------------------------------------------- las partes */

/** La lana, más oscura abajo, donde no le llega la luz, y más clara en el lomo. */
const pelo = (y0: number, y1: number): Tinte => (_x, y) => gris(mezcla(0.74, 1.1, (y - y0) / (y1 - y0)));

function geoCuerpo(detalle: number): BufferGeometry {
  const t = pelo(23, 48);
  const partes = [
    lana(detalle, -1, 37, 0, 24, 13, 11.8, t, 1),
    lana(detalle > 1 ? detalle - 1 : 1, 13.5, 38.5, 0, 11.5, 12.6, 11, t, 5),
    lana(detalle > 1 ? detalle - 1 : 1, -15.5, 38, 0, 11, 12.4, 11.4, t, 9),
  ];
  // Los mechones que cuelgan de la panza, del pecho y de las ancas.
  const N = detalle > 1 ? 34 : 16;
  for (let i = 0; i < N; i++) {
    const lado = i % 2 ? 1 : -1, k = (Math.floor(i / 2) + 0.5) / (N / 2), x = mezcla(-23, 21, k), e = Math.sqrt(Math.max(0, 1 - ((x + 1) / 25) ** 2));
    const z = lado * (6.2 + 4.2 * e) * (0.9 + 0.2 * hash(i, 31));
    partes.push(mechon(x, 31 - 4.4 * e, z, (hash(i, 32) - 0.62) * 4, -(5 + 3.4 * hash(i, 33)), lado * 1.4, 2.7, gris(0.76 + 0.16 * hash(i, 34)), i));
  }
  for (let i = 0; i < 9; i++) partes.push(mechon(20.5, 35 + 1.2 * hash(i, 41), (i - 4) * 2, 4.6, -7 - 2 * hash(i, 42), 0, 2.6, gris(0.86 + 0.1 * hash(i, 43)), 60 + i));
  return juntar(partes);
}

/** Dónde se dobla la cabeza, desde donde nace el cuello. */
const NUCA = { x: 4, y: 34 };

/** El cuello, desde donde nace (16, 42). */
const geoCuello = (): BufferGeometry => tubo([[-2.5, -7, 0, 10.4], [-0.5, 2, 0, 9], [0.8, 12, 0, 7.4], [1.8, 22, 0, 6.6], [3, 31, 0, 6.4], [4.6, 37, 0, 5.6]], 9, 10, (_x, y) => gris(mezcla(0.86, 1.08, (y + 6) / 34)), { rulos: 0.1, caras: 0.06, semilla: 3 });

/** La cabeza, desde la nuca. La cara va más oscura que la lana, como en una llama de verdad. */
function geoCabeza(detalle: number): BufferGeometry {
  const cara = (x: number): RGB => {
    const k = mezcla(1.04, 0.34, (x - 10) / 6.5);
    return [k, k * 0.95, k * 0.9];
  };
  const hocico: Tinte = (x, y) => (x > 19.6 && y > 35 ? [0.03, 0.026, 0.03] : cara(x));
  const partes = [
    // El cráneo y el hocico, que se afina hacia adelante.
    lana(2, 6.4, 38.6, 0, 9.2, 7.4, 6.6, (x) => cara(x), 21, 0.03),
    vestir(new SphereGeometry(1, 10, 7).scale(6.6, 4.3, 4.2).translate(15.2, 36.2, 0), hocico, { caras: 0.04, semilla: 23 }),
    vestir(new SphereGeometry(1, 8, 5).scale(4.6, 1.7, 3.3).translate(14.6, 33.1, 0), (x) => cara(x + 1), { semilla: 24 }),
    // Los ojos, grandes y negros, con su brillo.
    ...[1, -1].flatMap((z) => [
      vestir(new SphereGeometry(1, 9, 7).scale(2.25, 2.55, 1.5).translate(10.4, 40.6, z * 5.5), [0.006, 0.005, 0.008]),
      vestir(new SphereGeometry(1, 6, 5).scale(0.72, 0.78, 0.5).translate(11.2, 41.6, z * 6.75), gris(9)),
      // El párpado: una ceja de lana encima del ojo.
      vestir(new SphereGeometry(1, 7, 4).scale(3.1, 1.1, 1.5).rotateZ(-0.16).translate(10, 43.1, z * 5), gris(0.86)),
    ]),
  ];
  // El copete.
  const N = detalle > 1 ? 11 : 6;
  for (let i = 0; i < N; i++) partes.push(mechon(1.5 + 5.6 * hash(i, 51), 43.6 + 1.2 * hash(i, 52), (hash(i, 53) - 0.5) * 7, 3.4 + 3.4 * hash(i, 54), 3.4 - 4 * hash(i, 55), (hash(i, 56) - 0.5) * 3.4, 2.5, gris(0.95 + 0.16 * hash(i, 57)), 80 + i));
  return juntar(partes).translate(-NUCA.x, -NUCA.y, 0);
}

/** De la cadera a la rodilla: la pierna lanuda que se afina. */
function geoMuslo(): BufferGeometry {
  const partes = [tubo([[0.4, 3, 0, 5.6], [0.2, -5, 0, 4.7], [0, -12, 0, 3.5], [0, -16.6, 0, 3]], 7, 5, (_x, y) => gris(mezcla(0.62, 0.86, (y + 16) / 18)), { rulos: 0.08, caras: 0.07, semilla: 6 })];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    partes.push(mechon(Math.cos(a) * 3, -11, Math.sin(a) * 2.8, Math.cos(a) * 1.6, -4.4, Math.sin(a) * 1.6, 2, gris(0.7), 120 + i));
  }
  return juntar(partes);
}

/** De la rodilla al piso: la caña fina y la pezuña partida en dos. La suela queda a 17,2 de la rodilla. */
function geoCana(): BufferGeometry {
  const pezuna: RGB = [0.05, 0.042, 0.045];
  return juntar([
    tubo([[0, 0.6, 0, 3.1], [0, -7, 0, 2.45], [0, -13, 0, 2.7]], 6, 4, (_x, y) => gris(mezcla(0.5, 0.74, (y + 13) / 13)), { caras: 0.05, semilla: 7 }),
    ...[1, -1].map((z) => vestir(new CylinderGeometry(1.35, 2.05, 4.4, 5, 1).scale(1.55, 1, 0.85).translate(0.9, -15, z * 1.45), pezuna)),
  ]);
}

function geoCola(): BufferGeometry {
  const t = pelo(-6, 6), partes = [lana(1, -2.5, 0.5, 0, 6, 5.4, 5, t, 14), lana(1, -7, -3, 0, 5, 5.6, 4.4, t, 17)];
  for (let i = 0; i < 6; i++) partes.push(mechon(-6 - 2 * hash(i, 61), -5, (i - 2.5) * 1.3, -2.4, -6 - 2 * hash(i, 62), 0, 2.2, gris(0.72 + 0.1 * hash(i, 63)), 140 + i));
  return juntar(partes);
}

/** Una oreja: larga, un poco curva hacia adentro, con el hueco rosado. Nace en su origen. */
function geoOreja(): BufferGeometry {
  return juntar([
    tubo([[0, -1.5, 0, 1.9], [-0.6, 3.5, 0, 2.9], [-0.7, 8, 0, 2.2], [0.8, 12.4, 0, 0.5]], 5, 5, gris(0.98), { caras: 0.05, chato: 0.7, semilla: 8 }),
    tubo([[1.4, 1, 0, 0.8], [1.5, 4.4, 0, 1.5], [1.2, 8.4, 0, 0.8]], 4, 2, [0.62, 0.27, 0.27], { chato: 0.8 }),
  ]);
}

const FUCSIA = luzDe(0xf0388f), VERDE = luzDe(0x1fae7c), NARANJA = luzDe(0xff7a2a), CREMA = luzDe(0xfff3df), MORADO = luzDe(0x7a4ce0), TINTA = luzDe(0x1b1522), CELESTE = luzDe(0x4db8e8);

/** Una borla de lana: el nudo y sus hilos. */
function borla(x: number, y: number, z: number, r: number, color: RGB, nudo: RGB, semilla: number): BufferGeometry[] {
  return [
    vestir(new SphereGeometry(r * 0.5, 6, 4).translate(x, y, z), nudo),
    vestir(new ConeGeometry(r, r * 2.6, 7, 1).translate(x, y - r * 1.5, z), (_x, yy) => {
      const k = mezcla(0.7, 1.15, (y - yy) / (r * 2.8));
      return [color[0] * k, color[1] * k, color[2] * k];
    }, { caras: 0.12, semilla }),
  ];
}

/** El collar tejido, con sus borlas de colores. */
function geoCollar(): BufferGeometry {
  const partes: BufferGeometry[] = [];
  const banda = (y: number, r: number, alto: number, c: RGB): void => {
    const g = new CylinderGeometry(r, r * 1.03, alto, 12, 1, true).rotateZ(-0.1).translate(0.1 + y * 0.1, y, 0);
    partes.push(vestir(g, c, { caras: 0.05 }));
  };
  banda(5.6, 9.1, 1.2, CREMA);
  banda(3.4, 9.6, 3.2, FUCSIA);
  banda(1.2, 9.9, 1.2, VERDE);
  const colores = [NARANJA, FUCSIA, CELESTE, FUCSIA, NARANJA, VERDE, MORADO];
  colores.forEach((c, i) => {
    const a = (i - 3) * 0.52;
    partes.push(...borla(Math.cos(a) * 10.2 - 0.2, 0.4, Math.sin(a) * 10.2, 1.75, c, CREMA, i));
  });
  return juntar(partes);
}

/** El pompón de la oreja, atado cerca de la punta. */
const geoPompon = (): BufferGeometry => juntar([
  vestir(new IcosahedronGeometry(2.5, 1).translate(-1.6, 7.6, 0), FUCSIA, { rulos: 0.08, caras: 0.2, semilla: 2 }),
  ...borla(-2.4, 5.4, 0.4, 1.25, FUCSIA, CREMA, 5),
]);

/**
 * La walqa: el collar de lana de colores con su cencerro que se le cuelga a la llama que abre la fiesta. Un cordón grueso y suelto, más ancho que el
 * cuello, con el cero donde se apoya en la lana: cae hacia adelante, donde va el cencerro.
 */
function geoWalqa(): BufferGeometry {
  const partes: BufferGeometry[] = [], RX = 11.6, RZ = 11, colores = [FUCSIA, NARANJA, VERDE, CELESTE, MORADO, CREMA], N = 22;
  const cae = (a: number): number => -2.6 * Math.cos(a);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    partes.push(vestir(new IcosahedronGeometry(2.35, 1).translate(Math.cos(a) * RX, cae(a), Math.sin(a) * RZ), colores[i % colores.length] as RGB, { rulos: 0.09, caras: 0.2, semilla: 70 + i }));
  }
  // Las borlas largas del pecho, a los dos lados del cencerro.
  for (const [i, a] of [-1.15, -0.72, 0.72, 1.15].entries()) partes.push(...borla(Math.cos(a) * (RX + 0.8), cae(a) - 1.2, Math.sin(a) * (RZ + 0.8), 2.3, colores[i % 3 + 1] as RGB, CREMA, 90 + i));
  // El cencerro, de metal dorado: es de quien ganó.
  const oro: Tinte = (_x, y) => (y > -5.2 ? [1.25, 0.72, 0.07] : [0.95, 0.46, 0.03]);
  partes.push(vestir(new CylinderGeometry(1.7, 3.3, 5.4, 10, 1).translate(RX + 1.6, -7.4, 0), oro));
  partes.push(vestir(new SphereGeometry(1.15, 7, 5).translate(RX + 1.6, -10.4, 0), TINTA));
  return juntar(partes);
}

/** La cinta de la llegada, atada en la cabeza de quien ganó como una vincha: la banda, el nudo y sus dos puntas, en las unidades de los muñecos y desde el centro de la cabeza. */
function geoVincha(): BufferGeometry {
  const partes: BufferGeometry[] = [], R = 11.1, banda = (y: number, alto: number, r: number, c: RGB): void => {
    partes.push(vestir(new CylinderGeometry(r, r * 1.015, alto, 26, 1, true).translate(0, y, 0), c, { caras: 0.05 }));
  };
  banda(8.2, 0.9, R, CREMA);
  banda(6.5, 2.6, R + 0.12, FUCSIA);
  banda(4.8, 0.9, R + 0.2, CREMA);
  // El nudo, al costado, con las dos puntas que caen.
  partes.push(vestir(new IcosahedronGeometry(2, 1).translate(R * 0.86, 6.4, R * 0.62), FUCSIA, { rulos: 0.08, caras: 0.16, semilla: 4 }));
  for (const [dx, dz, i] of [[3.4, 0.6, 0], [0.8, 3.2, 1]] as const) {
    const punta = new PlaneGeometry(2.7, 9, 1, 4), p = punta.getAttribute("position");
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) + 0.5 * Math.sin(p.getY(k) * 0.7 + i), p.getY(k), 0.6 * Math.cos(p.getY(k) * 0.6 + i));
    for (const l of [0, Math.PI]) partes.push(vestir(punta.clone().rotateY(l).rotateZ(l ? -0.25 : 0.25).rotateY(-0.6).translate(R * 0.86 + dx, 1.8, R * 0.62 + dz), (_x, y) => (y < -1.2 ? CREMA : FUCSIA), { caras: 0.06 }));
    punta.dispose();
  }
  return juntar(partes);
}

/**
 * El aguayo: la tela que cae a los dos lados del lomo, un poco más grande que la lana. `v` va de un borde al otro y `u` a lo largo.
 */
function geoAguayo(): BufferGeometry {
  const X0 = -17.5, X1 = 8.5, NX = 8, corte: (readonly [number, number])[] = [];
  const RY = 14.9, RZ = 13.5, Y = 37;
  for (let i = 0; i <= 14; i++) {
    const a = mezcla(-1.62, 1.62, i / 14);
    corte.push([Math.sin(a) * RZ, Y + Math.cos(a) * RY]);
  }
  corte.unshift([-RZ - 0.5, Y - 6.5]);
  corte.push([RZ + 0.5, Y - 6.5]);
  let largo = 0;
  const donde = corte.map(([z, y], i) => (largo += i ? Math.hypot(z - (corte[i - 1]?.[0] ?? 0), y - (corte[i - 1]?.[1] ?? 0)) : 0));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], N = corte.length;
  for (let i = 0; i <= NX; i++) {
    const u = i / NX;
    corte.forEach(([z, y], j) => {
      const v = (donde[j] ?? 0) / largo, borde = Math.abs(v - 0.5) * 2;
      // Los pliegues, que se abren hacia el borde.
      const ola = 0.55 * borde * borde * Math.sin(u * 15 + (z > 0 ? 0 : 1.7));
      pos.push(mezcla(X0, X1, u) - 1.2 * borde * (0.5 - u), y - 0.8 * Math.abs(u - 0.5) * borde, z + Math.sign(z) * ola);
      uv.push(u, v);
      if (i < NX && j < N - 1) idx.push(i * N + j, i * N + j + 1, (i + 1) * N + j, (i + 1) * N + j, i * N + j + 1, (i + 1) * N + j + 1);
    });
  }
  // Los flecos de los dos bordes.
  for (const v of [0, 1]) for (let i = 0; i < 15; i++) {
    const u = (i + 0.5) / 15, x = mezcla(X0, X1, u) - 1.2 * (0.5 - u), z = (v ? 1 : -1) * (RZ + 0.5), y = Y - 6.2 - 0.8 * Math.abs(u - 0.5), k = pos.length / 3;
    pos.push(x - 0.75, y, z, x + 0.75, y, z, x + 0.2 * (hash(i, 71) - 0.5), y - 3.2, z * 1.02);
    uv.push(u, v, u, v, u, v);
    idx.push(...(v ? [k, k + 2, k + 1] : [k, k + 1, k + 2]));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** El tejido: transparente donde va el color de cada llama (la pampa) y, encima, las franjas con sus dibujos. */
function telaDelAguayo(b: Guarda): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const l = document.createElement("canvas");
  l.width = 256;
  l.height = 256;
  const c = l.getContext("2d");
  if (!c) return null;
  const raya = (y: number, alto: number, color: string): void => {
    c.fillStyle = color;
    c.fillRect(0, y, 256, alto);
    c.fillRect(0, 256 - y - alto, 256, alto);
  };
  // De afuera hacia el lomo: las franjas del borde, la labor y las rayas finas. La pampa queda del color de cada una.
  raya(0, 6, "#1b1522");
  raya(6, 7, "#f0388f");
  raya(13, 4, "#fff3df");
  raya(17, 9, "#1fae7c");
  raya(26, 3, "#1b1522");
  raya(29, 21, "#fff3df");
  raya(50, 3, "#1b1522");
  raya(53, 7, "#ff7a2a");
  raya(60, 3, "#fff3df");
  raya(92, 3, "#fff3df");
  raya(95, 5, "#1b1522");
  raya(100, 3, "#fff3df");
  // La labor: rombos y ganchos en la franja clara.
  for (let i = 0; i < 8; i++) for (const y of [39.5, 256 - 39.5]) {
    const x = 16 + i * 32;
    c.fillStyle = i % 2 ? "#7a4ce0" : "#d81e6e";
    c.beginPath();
    c.moveTo(x, y - 9);
    c.lineTo(x + 12, y);
    c.lineTo(x, y + 9);
    c.lineTo(x - 12, y);
    c.fill();
    c.fillStyle = "#fff3df";
    c.fillRect(x - 3, y - 3, 6, 6);
    c.fillStyle = "#1b1522";
    c.fillRect(x + 14, y - 5, 4, 10);
  }
  // Los hilos: apenas más oscuros, para que se vea tela y no un plástico.
  c.fillStyle = "rgba(20,10,25,0.13)";
  for (let y = 0; y < 256; y += 4) c.fillRect(0, y, 256, 1.6);
  const t = b.add(new CanvasTexture(l));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  // A lo largo se repite: uno tendido es más largo que el del lomo.
  t.wrapS = RepeatWrapping;
  return t;
}

/**
 * El material del aguayo: donde el tejido es transparente se ve el color de cada copia y, donde no, el hilo de siempre. `vertice` cambia lo que hace la
 * placa con cada punto.
 */
export function materialDelAguayo(b: Guarda, tela: CanvasTexture | null, vertice?: (codigo: string) => string): MeshLambertMaterial {
  const mat = b.add(new MeshLambertMaterial({ map: tela, side: DoubleSide }));
  if (tela || vertice) mat.onBeforeCompile = (sh) => {
    if (vertice) sh.vertexShader = vertice(sh.vertexShader);
    if (tela) sh.fragmentShader = sh.fragmentShader
      .replace("#include <map_fragment>", "vec4 hilo = texture2D( map, vMapUv );")
      .replace("#include <color_fragment>", "diffuseColor.rgb = mix( diffuseColor.rgb * vColor.rgb, hilo.rgb, hilo.a );");
  };
  // La placa reusa un programa entre materiales con el mismo texto de `onBeforeCompile`, y el de los dos aguayos dice lo mismo: sin su clave, el tendido usaba el del lomo y no se desenrollaba.
  mat.customProgramCacheKey = () => `${mat.onBeforeCompile}${vertice ?? ""}`;
  return mat;
}

/** Una mancha blanda: la sombra de quien no tiene una de verdad. */
export function manchaBlanda(b: Guarda, lado = 64): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const l = document.createElement("canvas");
  l.width = l.height = lado;
  const c = l.getContext("2d");
  if (!c) return null;
  const m = lado / 2, g = c.createRadialGradient(m, m, 0, m, m, m);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.72)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, lado, lado);
  return b.add(new CanvasTexture(l));
}

/** Cada pieza de una llama. Son siempre las mismas: se hacen una vez por página y cada escena se lleva su copia. */
const FORMAS = {
  cuerpoSimple: () => geoCuerpo(1), cuerpo: () => geoCuerpo(2), cabezaSimple: () => geoCabeza(1), cabeza: () => geoCabeza(2), cuello: geoCuello, muslo: geoMuslo, cana: geoCana, cola: geoCola,
  aguayo: geoAguayo, collar: geoCollar, oreja: geoOreja, pompon: geoPompon, walqa: geoWalqa, vincha: geoVincha,
} satisfies Record<string, () => BufferGeometry>;
type Forma = keyof typeof FORMAS;
const HECHAS = new Map<Forma, BufferGeometry>();
export function forma(cual: Forma): BufferGeometry {
  let g = HECHAS.get(cual);
  if (!g) HECHAS.set(cual, (g = FORMAS[cual]()));
  return g.clone();
}
/** Hace las piezas que todavía no están, de a una por vuelta: para hacerlas antes de que hagan falta. */
export function* hacerLlamas(): Generator<void> {
  for (const cual of Object.keys(FORMAS) as Forma[]) if (!HECHAS.has(cual)) {
    HECHAS.set(cual, FORMAS[cual]());
    yield;
  }
}

/* ------------------------------------------------------------------------------------------- la tropilla */

/** Las articulaciones y los colores de una llama. Sus grupos no dibujan nada. */
export interface RigLlama {
  raiz: Group;
  cuerpo: Group;
  cuello: Group;
  /** La cabeza, que cuelga del cuello, y el lugar del gorro, con las medidas del cuello. */
  cabeza: Group;
  gorro: Group;
  orejas: readonly [Group, Group];
  cola: Group;
  patas: readonly { cadera: Group; rodilla: Group }[];
  /** El color de la lana, y el de sus patas de atrás. */
  pelaje: { color: Color };
  pelajeLejos: { color: Color };
  /** El color del aguayo. No se dibuja con él: es de donde se copia (la marca de quien va adelante lo puede encender). */
  mantaMat: MeshLambertMaterial;
  mantaBase: Color;
  /** Dónde cuelga la walqa: suelta en la lana del cuello, así que no gira entera con él. */
  walqa: Group;
  /** La lleva puesta: ganó. La pieza existe para todas desde el principio y nadie la ve hasta que se enciende la primera. */
  conWalqa?: boolean;
  /** Su aguayo ya no está en el lomo: lo tendió quien la montaba. */
  sinAguayo?: boolean;
}

/** El gorro de la Navidad: la forma, el borde con su pompón y sus materiales. */
export interface GorroLlama {
  forma: BufferGeometry;
  lana: Material;
  borde: BufferGeometry;
  crema: Material;
}

/** De dónde viene el sol, en el piso: hacia ahí no, hacia el otro lado se estira la sombra. */
export interface SombraLlama {
  dx: number;
  dz: number;
  /** Cuánto se estira, en altos de la llama. */
  largo: number;
  fuerza: number;
}

export interface Tropilla {
  /** Lo que cuelga de la escena. */
  readonly grupo: Group;
  /** El tejido del aguayo, para los que se tienden en el piso. */
  readonly tela: CanvasTexture | null;
  crear(color: { pelaje: number; manta: number }): RigLlama;
  /** Pasa todas las llamas a la placa, como quedaron en este cuadro. */
  volcar(rigs: readonly RigLlama[]): void;
  /** Mientras dura `pintar` están solo estas llamas, sin su sombra. Después vuelven todas las del último cuadro. */
  sola(rigs: readonly RigLlama[], pintar: () => void): void;
  /** La hora del juego, para la lana que se mueve con el aire. */
  hora(t: number): void;
  /** Con la sombra de verdad prendida, la mancha queda solo donde pisa. */
  sombraDeVerdad(on: boolean): void;
  /** Un cuerpo de menos caras, para el equipo justo. */
  liviana(on: boolean): void;
  destruir(): void;
}

type De = (r: RigLlama, i: number) => { m: Object3D; color?: Color } | null;
interface Parte {
  geo: BufferGeometry;
  mat: Material;
  copias: number;
  de: De;
  proyecta: boolean;
  /** Cada copia tiene su color. */
  tine?: boolean;
  /** Cómo se llama, para encontrarla en la escena. */
  que?: string;
  /** Se dibuja solo si alguna la lleva. */
  hay?(r: RigLlama): boolean;
  malla?: InstancedMesh;
  orden?: number;
}

export function crearTropilla(b: Guarda, sol: SombraLlama, gorro: GorroLlama | null, liviana = false): Tropilla {
  const grupo = new Group();
  const matLana = b.add(new MeshLambertMaterial({ vertexColors: true })), aire = { value: 0 };
  // La lana suelta (los mechones de la panza, del pecho y del copete) se mueve con el viento y con el paso: la llama que avanza pasa por otra ola.
  matLana.onBeforeCompile = (sh) => {
    sh.uniforms.uTiempo = aire;
    sh.vertexShader = sh.vertexShader.replace("void main() {", "attribute float suelta;\nuniform float uTiempo;\nvoid main() {").replace("#include <begin_vertex>", `vec3 transformed = vec3(position);
#ifdef USE_INSTANCING
float ola = uTiempo * 5.0 + position.x * 0.3 + instanceMatrix[3].x * 2.4 + instanceMatrix[3].z;
transformed += suelta * vec3(-0.9 + 1.1 * sin(ola), 0.35 * sin(ola * 1.7), 0.8 * sin(ola * 0.8 + position.z));
#endif`);
  };
  const matAdorno = b.add(new MeshLambertMaterial({ vertexColors: true }));
  const tela = telaDelAguayo(b), matAguayo = materialDelAguayo(b, tela);
  // El cuerpo y la cabeza, con menos caras y con todas: cada uno recién si hace falta.
  const hechos: (readonly [BufferGeometry, BufferGeometry] | undefined)[] = [];
  const cuerpoYCabeza = (simple: boolean): readonly [BufferGeometry, BufferGeometry] => (hechos[simple ? 0 : 1] ??= [b.add(forma(simple ? "cuerpoSimple" : "cuerpo")), b.add(forma(simple ? "cabezaSimple" : "cabeza"))]);
  const [cuerpoYa, cabezaYa] = cuerpoYCabeza(liviana);
  const mancha = manchaBlanda(b), geoSombra = b.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const matSombra = b.add(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: sol.fuerza, depthWrite: false, ...(mancha ? { map: mancha } : {}) }));
  // El negro se come la textura: con el mapa como transparencia queda la mancha y nada más.
  if (mancha) matSombra.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "diffuseColor.a *= texture2D( map, vMapUv ).a;");
  };
  const lugarSombra = new Object3D();
  let corta = false;
  const giroSombra = Math.atan2(-sol.dz, sol.dx);

  const colorAguayo = new Color(), nada = new Object3D(), CERO = new Vector3();
  /** Lo que no se ve se queda en su lugar, sin tamaño. */
  const sinVerse = (m: Object3D): Object3D => {
    nada.matrixWorld.copy(m.matrixWorld).scale(CERO);
    return nada;
  };
  const partes: Parte[] = [
    { geo: cuerpoYa, mat: matLana, copias: 1, proyecta: true, de: (r) => ({ m: r.cuerpo, color: r.pelaje.color }) },
    { geo: cabezaYa, mat: matLana, copias: 1, proyecta: true, que: "cabeza", de: (r) => ({ m: r.cabeza, color: r.pelaje.color }) },
    { geo: b.add(forma("cuello")), mat: matLana, copias: 1, proyecta: true, que: "cuello", de: (r) => ({ m: r.cuello, color: r.pelaje.color }) },
    { geo: b.add(forma("muslo")), mat: matLana, copias: 4, proyecta: true, de: (r, i) => ({ m: r.patas[i]!.cadera, color: i < 2 ? r.pelajeLejos.color : r.pelaje.color }) },
    { geo: b.add(forma("cana")), mat: matLana, copias: 4, proyecta: true, de: (r, i) => ({ m: r.patas[i]!.rodilla, color: i < 2 ? r.pelajeLejos.color : r.pelaje.color }) },
    { geo: b.add(forma("cola")), mat: matLana, copias: 1, proyecta: true, de: (r) => ({ m: r.cola, color: r.pelaje.color }) },
    { geo: b.add(forma("aguayo")), mat: matAguayo, copias: 1, proyecta: true, tine: true, de: (r) => ({ m: r.sinAguayo ? sinVerse(r.cuerpo) : r.cuerpo, color: colorAguayo.copy(r.mantaMat.color).add(r.mantaMat.emissive) }) },
    { geo: b.add(forma("collar")), mat: matAdorno, copias: 1, proyecta: false, de: (r) => ({ m: r.cuello }) },
    { geo: b.add(forma("walqa")), mat: matAdorno, copias: 1, proyecta: true, que: "walqa", hay: (r) => !!r.conWalqa, de: (r) => ({ m: r.conWalqa ? r.walqa : sinVerse(r.walqa) }) },
    ...(gorro ? [
      { geo: gorro.forma, mat: gorro.lana, copias: 1, proyecta: true, de: (r: RigLlama) => ({ m: r.gorro }) },
      { geo: gorro.borde, mat: gorro.crema, copias: 1, proyecta: false, de: (r: RigLlama) => ({ m: r.gorro }) },
    ] : [
      { geo: b.add(forma("oreja")), mat: matLana, copias: 2, proyecta: true, de: (r: RigLlama, i: number) => ({ m: r.orejas[i as 0 | 1], color: r.pelaje.color }) },
      { geo: b.add(forma("pompon")), mat: matAdorno, copias: 2, proyecta: false, de: (r: RigLlama, i: number) => ({ m: r.orejas[i as 0 | 1] }) },
    ]),
    {
      geo: geoSombra, mat: matSombra, copias: 1, proyecta: false, orden: 1,
      de: (r) => {
        const e = r.raiz.scale.x, p = r.raiz.position, largo = corta ? 0 : sol.largo * 92 * 0.5;
        lugarSombra.position.set(p.x + (sol.dx * largo * 0.62) * e, 0.115, p.z + (sol.dz * largo * 0.62) * e);
        lugarSombra.rotation.y = giroSombra;
        lugarSombra.scale.set((31 + largo * 0.72) * e, 1, (corta ? 17 : 21) * e);
        lugarSombra.updateMatrixWorld(true);
        return { m: lugarSombra };
      },
    },
  ];
  let caben = 0;
  const armar = (n: number): void => {
    caben = n;
    for (const p of partes) {
      if (p.malla) {
        grupo.remove(p.malla);
        p.malla.dispose();
      }
      const m = new InstancedMesh(p.geo, p.mat, n * p.copias);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = p.proyecta;
      m.renderOrder = p.orden ?? 0;
      // El color de cada copia existe desde el principio: el aguayo lo lee siempre, también antes de la primera llama.
      if (p.tine) m.setColorAt(0, colorAguayo.setHex(0xffffff));
      // De quién es cada copia: así el auditor de choques junta las partes de una misma llama. La sombra no es un cuerpo.
      if (p.mat !== matSombra) {
        m.userData.figura = "llama";
        if (p.que) m.userData.que = p.que;
        m.userData.de = (i: number) => Math.floor(i / p.copias);
      }
      p.malla = m;
      grupo.add(m);
    }
  };
  armar(16);
  let ultimas: readonly RigLlama[] = [];

  const tropilla: Tropilla = {
    grupo, tela,
    crear(color) {
      const raiz = new Group(), cuerpo = new Group(), cuello = new Group(), cola = new Group(), cabeza = new Group(), sombrero = new Group(), walqa = new Group();
      raiz.add(cuerpo);
      cola.position.set(-24, 41, 0);
      cuello.position.set(16, 42, 0);
      const orejas = [new Group(), new Group()] as const;
      cabeza.position.set(NUCA.x, NUCA.y, 0);
      sombrero.position.set(-NUCA.x, -NUCA.y, 0);
      orejas[0].position.set(2.6 - NUCA.x, 43.6 - NUCA.y, 3.5);
      orejas[1].position.set(2.6 - NUCA.x, 43.6 - NUCA.y, -3.5);
      cabeza.add(...orejas, sombrero);
      walqa.position.set(1.4, 13.5, 0);
      cuello.add(cabeza, walqa);
      cuerpo.add(cola, cuello);
      const patas = ([[-13, -6.2], [14, -6.2], [-16, 6.2], [11, 6.2]] as const).map(([x, z]) => {
        const cadera = new Group(), rodilla = new Group();
        cadera.position.set(x, 30, z);
        rodilla.position.set(0, -15, 0);
        cadera.add(rodilla);
        cuerpo.add(cadera);
        return { cadera, rodilla };
      });
      const lana = new Color(color.pelaje);
      const mantaMat = new MeshLambertMaterial({ color: color.manta, emissive: 0x000000 });
      return { raiz, cuerpo, cuello, cabeza, walqa, gorro: sombrero, orejas, cola, patas, pelaje: { color: lana }, pelajeLejos: { color: lana.clone().multiplyScalar(0.72) }, mantaMat, mantaBase: new Color(color.manta) };
    },
    volcar(rigs) {
      ultimas = rigs;
      if (rigs.length > caben) armar(Math.max(rigs.length, caben * 2));
      for (const p of partes) {
        const m = p.malla;
        if (!m) continue;
        let k = 0, tine = false;
        for (const r of rigs) for (let i = 0; i < p.copias; i++, k++) {
          const d = p.de(r, i);
          if (!d) continue;
          m.setMatrixAt(k, d.m.matrixWorld);
          if (d.color) {
            tine = true;
            m.setColorAt(k, d.color);
          }
        }
        m.count = p.hay && !rigs.some(p.hay) ? 0 : k;
        m.instanceMatrix.needsUpdate = true;
        if (tine && m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    },
    sola(rigs, pintar) {
      const todas = ultimas, sombra = partes.find((p) => p.mat === matSombra)?.malla;
      tropilla.volcar(rigs);
      if (sombra) sombra.count = 0;
      try {
        pintar();
      } finally {
        tropilla.volcar(todas);
      }
    },
    hora: (t) => void (aire.value = t),
    sombraDeVerdad(on) {
      corta = on;
      matSombra.opacity = on ? sol.fuerza * 0.7 : sol.fuerza;
    },
    liviana(on) {
      [partes[0]!.geo, partes[1]!.geo] = cuerpoYCabeza(on);
      for (const p of partes.slice(0, 2)) if (p.malla) p.malla.geometry = p.geo;
    },
    destruir() {
      for (const p of partes) p.malla?.dispose();
    },
  };
  return tropilla;
}
