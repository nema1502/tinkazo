/**
 * El prendedor tejido de quien verificó su cuenta. No es parte de la persona: no está en su clave, en su paleta ni en su ropa. Es una
 * cosa aparte que el estudio de retratos le cuelga del pecho cuando se lo piden (`estudio.ts`), y nadie más. Por eso ningún juego puede
 * mostrarlo y a nadie le cambia la figura. Baja aparte, recién con el primer pedido.
 *
 * Nunca es dorado: el dorado es de quien ganó. Va siempre a la izquierda de quien lo lleva, y se apoya sobre lo que tenga puesto.
 */
import { Matrix4, Vector3, type MeshLambertMaterial } from "three";
import { HUESO } from "./cosas";
import { TRONCO } from "./cuerpo";
import type { Gente } from "./gente";
import { alFrente, bulto, girada, parejo, TAU, torno, tubo, Taller, type Forma } from "./malla";
import type { Encima } from "./estudio";
import { crearCosa, type Cosa } from "./utileria";
import { FILA } from "./vinilo";

/** Los colores, en el orden en que los nombra `moldear`. El fieltro oscuro y la vuelta en lana cruda lo separan de cualquier tela, también de una turquesa. */
export const COLORES = { fieltro: 0x06483f, orilla: 0x0a7f75, campo: 0x17c3b2, fondo: 0x0fa596, cruda: 0xfff4e0, rosa: 0xff4fa8, naranja: 0xff8b3d } as const;
const [FIELTRO, ORILLA, CAMPO, FONDO, CRUDA, ROSA, NARANJA] = [0, 1, 2, 3, 4, 5, 6] as const;
/** Lo que mide de radio, en las unidades del muñeco. */
export const RADIO = 4.75;
/** Dónde va su centro en el pecho. */
export const LUGAR = [3.2, 22.2] as const;

/** La llama, punto por punto: en lana cruda y con su manta rosa. */
const LLAMA = ["........#", "......###", ".......##", ".......#.", "#......#.", "########.", ".#mmm###.", ".#mmm###.", ".#######.", ".#.#.#.#.", ".#.#.#.#."];
/** Un punto del tejido, y cuántos entran de lado a lado. */
const PUNTO = (2 * RADIO) / 18.1, MEDIO = 8;

/** Qué tan levantado está el tejido a esa distancia del centro: el medio queda un poco más alto. */
const lomo = (r: number): number => 0.8 + 0.45 * (1 - (r / RADIO) ** 2);
/** La misma forma, corrida. */
const en = (f: Forma, x: number, y: number, z: number): Forma => (u, v) => {
  const p = f(u, v);
  return [x + p[0], y + p[1], z + p[2]];
};

/** Lo moldea con el cero en su centro, por la cara que se apoya, y mirando hacia +z. */
export function moldear(t: Taller): void {
  // El fieltro de atrás, que asoma alrededor del tejido.
  t.tinta = FIELTRO;
  t.superficie(girada(torno([[0, 0.02, 0.02], [0, RADIO - 0.4, RADIO - 0.4], [0.3, RADIO, RADIO], [0.66, RADIO - 0.25, RADIO - 0.25], [0.7, RADIO - 0.6, RADIO - 0.6]]), 0, 90), 48, 12);
  // La tela donde se teje, que se ve entre punto y punto.
  t.tinta = ORILLA;
  t.superficie(girada(torno(parejo(5).map((k) => [lomo((1 - k) * RADIO) - 0.1, (1 - k) * (RADIO - 0.5) + 0.02, (1 - k) * (RADIO - 0.5) + 0.02])), 0, 90), 40, 6);
  // Cada punto son dos granos de lana que se juntan abajo. Son cientos: se moldean una vez y se copian.
  const granos = [1, -1].map((l) => {
    const g = new Taller(0);
    g.superficie(en(girada(bulto([0, 0, 0], [0.25, 0.6, 0.34]), 2, -23 * l), 0.26 * l, 0, 0), 6, 4);
    return g;
  });
  for (let y = 0; y <= 2 * MEDIO; y++) for (let x = 0; x <= 2 * MEDIO; x++) {
    const X = x - MEDIO, Y = MEDIO - y, r = Math.hypot(X, Y), llama = LLAMA[y - 3]?.[x - 4], z = lomo(r * PUNTO);
    if (r > 8.55) continue;
    t.tinta = llama === "#" ? CRUDA : llama === "m" ? ROSA : r > 7.45 ? ORILLA : r > 6.35 ? ((x + y) % 2 ? CRUDA : FONDO) : CAMPO;
    for (const { pos, nor, idx } of granos) {
      const base = t.pos.length / 3;
      for (let k = 0; k < pos.length; k += 3) t.vertice([(X + pos[k]!) * PUNTO, (Y + pos[k + 1]!) * PUNTO, z + pos[k + 2]! * PUNTO], [nor[k]!, nor[k + 1]!, nor[k + 2]!]);
      for (const k of idx) t.idx.push(base + k);
    }
  }
  // Las tres borlas, la del medio más larga.
  for (const [x, tinta, largo] of [[-1.62, ROSA, 1.2], [1.62, NARANJA, 1.2], [0, CAMPO, 1.45]] as const) {
    const y = -Math.sqrt(RADIO ** 2 - x * x) + 0.1;
    t.tinta = FIELTRO;
    t.superficie(tubo([[x, y + 0.2, 0.4, 0.13], [x, y - 0.5, 0.4, 0.13]], 1, 0.05), 5, 2);
    t.tinta = tinta;
    t.superficie(bulto([x, y - 0.55, 0.42], [0.36, 0.34, 0.36]), 10, 6);
    // Los hilos: una faldita con pliegues.
    const falda = torno([[-largo, 0.02, 0.02], [-largo, 0.5, 0.42], [-0.3, 0.33, 0.33], [0, 0.2, 0.2]]);
    t.superficie(en((u, v) => {
      const p = falda(u, v), k = 1 + 0.13 * Math.cos(8 * TAU * u);
      return [p[0] * k, p[1], p[2] * k];
    }, x, y - 0.7, 0.42), 32, 6);
  }
}

/** Cada cuánto se mira si algo de la ropa sobresale, y hasta dónde: también debajo de las borlas. */
const PASO = 0.4, ALCANCE = RADIO + 3;
/** Lo que tapa: el redondel, y las borlas que le cuelgan. */
const tapa = (x: number, y: number): boolean => Math.hypot(x, y) <= RADIO || (y < 0 && y > -ALCANCE && Math.abs(x) <= 2.3);
/** Las manos pasan por delante: a ellas no se les pone encima. */
const DELANTE: readonly number[] = [HUESO.codo, HUESO.mano, HUESO.codo + 3, HUESO.mano + 3, HUESO.dedo, HUESO.dedos, HUESO.dedos + 1];

/** Un hueso de alguien ya posado, con su lugar en la escena. */
const hueso = (datos: Float32Array, i: number, h: number): Matrix4 => {
  const o = (i * FILA + h * 3) * 4, d = (k: number): number => datos[o + k] ?? 0;
  return new Matrix4().set(d(0), d(1), d(2), d(3), d(4), d(5), d(6), d(7), d(8), d(9), d(10), d(11), 0, 0, 0, 1);
};

/**
 * Cuánto hay que separarlo del pecho para que nada de lo que lleva puesto lo atraviese: la bufanda, un poncho, una correa o el pelo.
 * `sitio` es dónde iría pegado al cuerpo. Se mide con la persona ya posada.
 */
export function loQueSobresale(g: Gente, i: number, sitio: Matrix4): number {
  const { attributes: a, index, drawRange } = g.malla.geometry, { datos } = (g.malla.material as MeshLambertMaterial).userData as { datos: Float32Array };
  const vuelta = sitio.clone().invert(), huesos = new Map<number, Matrix4>(), P = new Vector3(), Q = new Vector3();
  const lleva = (h: number): Matrix4 => {
    let m = huesos.get(h);
    if (!m) huesos.set(h, (m = hueso(datos, i, h).premultiply(vuelta)));
    return m;
  };
  /** Un punto de su ropa, visto desde el prendedor. */
  const punto = (v: number): readonly [number, number, number] => {
    const k = a.hueso!.getZ(v) / 255;
    P.fromBufferAttribute(a.position as never, v);
    Q.copy(P).applyMatrix4(lleva(a.hueso!.getY(v)));
    P.applyMatrix4(lleva(a.hueso!.getX(v))).lerp(Q, k);
    return [P.x, P.y, P.z];
  };
  let alto = 0;
  for (let q = 0; q < drawRange.count; q += 3) {
    const v = index!.getX(q);
    if (a.quien!.getX(v) !== i || DELANTE.includes(a.hueso!.getX(v))) continue;
    const [A, B, C] = [punto(v), punto(index!.getX(q + 1)), punto(index!.getX(q + 2))];
    if (Math.max(A[2], B[2], C[2]) <= alto) continue;
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    // De canto no tapa nada.
    if (Math.abs(area) < 1e-6) continue;
    // Las puntas de la tela son sus esquinas. Lo del medio se mira de a pasos.
    for (const [x, y, z] of [A, B, C]) if (z > alto && tapa(x, y)) alto = z;
    const desde = (e: 0 | 1): number => Math.ceil(Math.max(-ALCANCE, Math.min(A[e], B[e], C[e])) / PASO), hasta = (e: 0 | 1): number => Math.floor(Math.min(ALCANCE, Math.max(A[e], B[e], C[e])) / PASO);
    for (let m = desde(1); m <= hasta(1); m++) for (let n = desde(0); n <= hasta(0); n++) {
      const x = n * PASO, y = m * PASO;
      if (!tapa(x, y)) continue;
      const b = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, c = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
      if (b >= 0 && c >= 0 && b + c <= 1) alto = Math.max(alto, A[2] + b * (B[2] - A[2]) + c * (C[2] - A[2]));
    }
  }
  return alto;
}

/** Hacia dónde mira el pecho donde va: el promedio de todo lo que tapa. */
const pecho = (lado: number): Matrix4 => {
  const [x, y] = LUGAR, d = 2.6, z = alFrente(TRONCO, x, y), dx = (alFrente(TRONCO, x + d, y) - alFrente(TRONCO, x - d, y)) / (2 * d), dy = (alFrente(TRONCO, x, y + d) - alFrente(TRONCO, x, y - d)) / (2 * d);
  const n = new Vector3(-dx, -dy, 1).normalize(), der = new Vector3(1, 0, dx).normalize(), sube = new Vector3().crossVectors(n, der);
  // Dado vuelta es su reflejo entero: también la llama.
  return new Matrix4().makeScale(lado, 1, 1).multiply(new Matrix4().makeBasis(der, sube, n).setPosition(x, y, z));
};

/**
 * Se lo pone a alguien ya posado, después de `fin`. Con `alReves`, para una imagen que se va a mostrar dada vuelta: va del otro lado y con
 * la llama al revés, y ahí se ve derecho. Se suelta aparte: no es de la sala.
 */
export function ponerPrendedor(g: Gente, i: number, alReves = false): Cosa {
  const { datos } = (g.malla.material as MeshLambertMaterial).userData as { datos: Float32Array }, sitio = hueso(datos, i, HUESO.torso).multiply(pecho(alReves ? -1 : 1));
  const cosa = crearCosa(Object.values(COLORES), moldear), { malla } = cosa;
  malla.matrixAutoUpdate = false;
  // Se hunde apenas, como prendido a la tela.
  malla.matrix.copy(sitio).multiply(new Matrix4().makeTranslation(0, 0, loQueSobresale(g, i, sitio) - 0.15));
  g.malla.add(malla);
  return cosa;
}

/** El prendedor, para pedirlo encima de un retrato (`estudio.ts`). */
export const prendedor = (alReves = false): Encima => ({ llave: alReves ? "prendedor-al-reves" : "prendedor", poner: (g, i) => ponerPrendedor(g, i, alReves) });
