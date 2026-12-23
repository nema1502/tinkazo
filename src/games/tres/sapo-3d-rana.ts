import { BufferGeometry, Color, Euler, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type Material } from "three";
import type { Basura } from "./motor";
import { bulto, esculpir, Fusion, fundir, inflar, Lustres, palo, ruido, tubo, type Sdf, type Tema, type V3 } from "./sapo-3d-luz";
import { forma } from "./sapo-3d-moldes";

/**
 * El sapo de la mesa: de bronce macizo, con la pátina verde de los años y el dorado que asoma donde lo pulieron miles de argollas
 * (la frente, los labios, los nudillos). Está esculpido con cuentas, no con piezas pegadas: el cuerpo, la cabeza y las ancas se
 * funden sin costuras. La boca está siempre un poco abierta, como la de los sapos de verdad, porque ahí es donde se apunta.
 *
 * Mide en unidades de `fr`, el radio que le da la mesa, y su cuerpo entra en `alturaRana` (la cuenta con la que las argollas le pasan
 * por encima). Lo que se mueve (la boca, los ojos, la garganta) lo manda el cuadro.
 */

export interface PoseRana {
  /** Cuánto abre la boca, de 0 a 1. */
  boca: number;
  /** El ojo: 1 abierto, 0,15 parpadeando. */
  ojo: number;
  garganta: number;
  /** Cuánta luz le sale de la boca, de 0 a 1: canta con la lluvia. */
  luz?: number;
}

export interface Rana {
  grupo: Group;
  poner(p: PoseRana): void;
  /** La luz del mundo: 1 es la de siempre. */
  apagar(luz: number): void;
}

const VERDE = 0x5cc25a;
const VERDE_CLARO = 0xa6e87c;
const VERDE_OSC = 0x35924a;
const ORO = 0xffc356;
const PANZA = 0xe9d58c;

/** Dónde están los ojos: arriba de la cabeza y mirando a quien mira, un poco hacia arriba porque la cámara está más alta. */
const OJO: V3 = [0.45, 1.13, 0.02];
const OJO_R = 0.29;
const MIRADA = new Vector3(0, 0.5, 0.87).normalize();

/** El cuerpo entero, de los ojos a las ancas. */
const cuerpo: Sdf = fundir(0.16,
  fundir(0.24, bulto(0, 0.5, -0.32, 0.84, 0.5, 0.74), bulto(0, 0.785, 0.0, 0.78, 0.34, 0.555)),
  bulto(-0.76, 0.33, -0.4, 0.33, 0.35, 0.5), bulto(0.76, 0.33, -0.4, 0.33, 0.35, 0.5),
  bulto(-0.45, 1.06, -0.06, 0.31, 0.29, 0.32), bulto(0.45, 1.06, -0.06, 0.31, 0.29, 0.32),
);
/** Las verrugas del lomo: bultitos que se funden con el cuerpo. */
const VERRUGAS: readonly V3[] = [[0, 0.98, -0.62], [-0.26, 1.0, -0.5], [0.26, 1.0, -0.5], [-0.46, 0.86, -0.72], [0.46, 0.86, -0.72], [-0.14, 0.88, -0.85], [0.16, 0.88, -0.86], [0, 1.12, -0.18], [-0.68, 0.66, -0.62], [0.68, 0.66, -0.62]];
const conVerrugas: Sdf = fundir(0.05, cuerpo, ...VERRUGAS.map(([x, y, z], i) => bulto(x, y, z, 0.075 + 0.02 * (i % 3), 0.06, 0.075 + 0.02 * (i % 3))));

const espejo = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];

/** Dónde queda el labio: la boca ancha, con las comisuras para arriba, pegada a la curva del hocico. */
const enLabio = (a: number, abre: number): V3 => {
  const x = Math.cos(a) * 0.56, y = Math.sin(a);
  return [x, 0.7 + 0.26 * x * x + y * (0.115 + 0.15 * abre) * (y < 0 ? 1.15 : 0.6), 0.575 - 0.42 * x * x + (y < 0 ? 0.02 + 0.05 * abre : 0)];
};

/** Un disco que llena la boca por adentro del labio: lo oscuro. */
function geoBoca(abre: number, N = 30): BufferGeometry {
  // Abierta, un poco más adelante: la curva del hocico no la atraviesa.
  const pos: number[] = [0, 0.7 - 0.02 * abre, 0.6 + 0.07 * abre], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const [x, y, z] = enLabio((i / N) * Math.PI * 2, abre);
    pos.push(x, y, z + 0.045 * abre);
  }
  for (let i = 1; i <= N; i++) idx.push(0, i, i + 1);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const labio = (abre: number): BufferGeometry => {
  const P: V3[] = Array.from({ length: 21 }, (_, i) => enLabio((i / 20) * Math.PI * 2, abre));
  return tubo(P, () => 0.058, 8, 40, false);
};

/** Lo que no se mueve de la rana, en unidades de su radio: el cuerpo y las cuatro patas con sus dedos. */
export const piezasDeRana = (fina: boolean): BufferGeometry[] => porHacerDeLaRana(fina).map((hace) => hace());

/** Las mismas, todavía sin esculpir: cada una se hace una sola vez por visita, y se pueden ir haciendo de a una. */
export function porHacerDeLaRana(fina: boolean): (() => BufferGeometry)[] {
  const G = fina ? [52, 36] as const : [30, 20] as const, g = fina ? [20, 14] as const : [10, 9] as const;
  const piezas: (() => BufferGeometry)[] = [], una = (hace: () => BufferGeometry): void => {
    const clave = `rana ${fina} ${piezas.length}`;
    piezas.push(() => forma(clave, hace));
  };
  una(() => esculpir(conVerrugas, [0, 0.58, -0.2], 1.7, G[0], G[1]));
  for (const s of [-1, 1]) {
    // El brazo, del hombro a la mano, y la mano abierta con sus tres dedos de punta redonda.
    una(() => tubo([espejo([0.5, 0.52, 0.18], s), espejo([0.72, 0.36, 0.34], s), espejo([0.64, 0.09, 0.52], s)], (u) => 0.17 - 0.075 * u, fina ? 12 : 8, 8));
    const mano: V3 = espejo([0.64, 0.085, 0.56], s), dedo = (x: number, z: number): Sdf => palo(mano, [mano[0] + x * s, 0.05, mano[2] + z], 0.075, 0.066);
    una(() => esculpir(fundir(0.05, bulto(...mano, 0.13, 0.085, 0.12), dedo(-0.2, 0.17), dedo(0.02, 0.27), dedo(0.22, 0.15)), mano, 0.6, g[0] + 10, g[1]));
    // La pata de atrás, que asoma por el costado del anca.
    const pata: V3 = espejo([0.98, 0.085, -0.02], s), dp = (x: number, z: number): Sdf => palo(pata, [pata[0] + x * s, 0.05, pata[2] + z], 0.08, 0.07);
    una(() => esculpir(fundir(0.05, bulto(...pata, 0.16, 0.085, 0.24), dp(-0.06, 0.34), dp(0.13, 0.3), dp(0.27, 0.16)), pata, 0.7, g[0] + 10, g[1]));
  }
  return piezas;
}

export function armarRana(b: Basura, mat: Lustres, tinta: Material, tema: Tema, fr: number, fina: boolean): Rana {
  const grupo = new Group(), f = new Fusion(tema), oro = new Color(ORO), osc = new Color(VERDE_OSC), claro = new Color(VERDE_CLARO), panza = new Color(PANZA);
  /** El color del bronce en un punto: verde de pátina, más oscuro en los pliegues, y dorado donde más se toca. */
  const patina = (p: Vector3, n: Vector3, s: Color): void => {
    const mancha = ruido(p.x * 3.1 + 10, (p.y + p.z) * 3.1 + 10, 21), fino = ruido(p.x * 9 + 5, (p.y - p.z) * 9 + 25, 22);
    s.setHex(VERDE).lerp(osc, Math.min(1, Math.max(0, (0.42 - p.y) * 1.3 + (mancha - 0.62) * 1.6))).lerp(claro, Math.max(0, n.y) * 0.4 * mancha);
    let pulido = Math.max(0, n.y - 0.35) * Math.max(0, p.y - 0.78) * 2.1 + Math.max(0, fino - 0.66) * 1.3;
    for (const v of VERRUGAS) pulido += 0.75 * Math.exp(-(((p.x - v[0]) ** 2 + (p.y - v[1] - 0.05) ** 2 + (p.z - v[2]) ** 2) / 0.006));
    s.lerp(oro, Math.min(0.92, pulido));
    // La panza y la papada, más claras.
    s.lerp(panza, Math.min(0.9, Math.max(0, n.z - 0.2) * Math.max(0, 0.62 - p.y) * 4 * Math.max(0, 1 - Math.abs(p.x) * 1.5)));
  };
  const piezas = (): BufferGeometry[] => piezasDeRana(fina);
  const cuerpo = (): BufferGeometry => {
    for (const p of piezas()) f.sumar(p, { luz: false, color: patina });
    // El aro dorado de cada ojo y las narinas.
    for (const s of [-1, 1]) {
      const e = espejo(OJO, s), q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), MIRADA);
      const aro: V3[] = Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2, v = new Vector3(Math.cos(a) * 0.268, Math.sin(a) * 0.268, 0.1).applyQuaternion(q);
        return [e[0] + v.x, e[1] + v.y, e[2] + v.z];
      });
      f.sumar(tubo(aro, () => 0.042, 7, 26, false), { luz: false, color: ORO });
      f.sumar(new SphereGeometry(0.036, 8, 6).translate(s * 0.13, 0.965, 0.505), { luz: false, color: 0x12301a });
    }
    return f.geometria();
  };
  const contornos = (): BufferGeometry => {
    const todos = new Fusion(tema);
    for (const p of piezas()) todos.sumar(inflar(p, 0.034), { luz: false, color: 0 });
    return todos.geometria();
  };
  const metal = mat.de("metal", 0xffffff, { vertices: true, propio: "rana" });
  const malla = (geo: BufferGeometry, m: Material): Mesh => {
    const x = new Mesh(b.add(geo), m);
    grupo.add(x);
    return x;
  };
  malla(forma(`rana ${tema} ${fina}`, cuerpo), metal);
  malla(forma(`rana contorno ${fina}`, contornos), tinta);

  // La garganta, que late.
  const papada = new Group();
  papada.position.set(0, 0.42, 0.3);
  grupo.add(papada);
  const crema = mat.de("metal", PANZA, { propio: "papada" });
  const bolsa = new Mesh(b.add(forma("rana papada", () => esculpir(bulto(0, 0, 0, 0.5, 0.25, 0.27), [0, 0, 0], 0.8, 24, 16))), crema);
  papada.add(bolsa);

  // Los ojos: el globo, el iris, la pupila y el brillo van juntos y miran a la sala; el párpado baja al pestañear.
  const marfil = mat.de("esmalte", 0xfff6dc, { propio: "ojo" }), parpadoMat = mat.de("metal", VERDE, { propio: "parpado" });
  const globo = b.add(new SphereGeometry(OJO_R, 24, 16)), media = b.add(new SphereGeometry(OJO_R * 1.05, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2));
  const casquete = (r: number, ang: number): SphereGeometry => b.add(new SphereGeometry(r, 24, 6, 0, Math.PI * 2, 0, ang).rotateX(Math.PI / 2));
  const iris = casquete(OJO_R * 1.012, 0.72), pupila = casquete(OJO_R * 1.024, 0.5), brillo = casquete(OJO_R * 1.036, 0.15);
  const ambar = mat.de("esmalte", 0xe8a21c, { propio: "iris" }), negra = mat.de("esmalte", 0x17121c, { propio: "pupila" }), blanca = mat.de("esmalte", 0xffffff, { propio: "destello" });
  // Los dos van en la misma malla: seis dibujos y no doce.
  const pares = (geo: BufferGeometry, m: Material, cuantos = 2): InstancedMesh => {
    const x = new InstancedMesh(geo, m, cuantos);
    x.frustumCulled = false;
    b.add({ dispose: () => x.dispose() });
    grupo.add(x);
    return x;
  };
  const globos = pares(globo, marfil), irises = pares(iris, ambar), pupilas = pares(pupila, negra), destellos = pares(brillo, blanca, 4), parpados = pares(media, parpadoMat);
  const ojos = [-1, 1].map((s) => new Matrix4().compose(new Vector3(...espejo(OJO, s)), new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), MIRADA), new Vector3(1, 1, 1)));
  const giro = new Matrix4(), m4 = new Matrix4();
  ojos.forEach((ojo, i) => {
    const mira = new Matrix4().makeRotationY(i ? -0.1 : 0.1).premultiply(ojo);
    globos.setMatrixAt(i, ojo);
    irises.setMatrixAt(i, mira);
    pupilas.setMatrixAt(i, mira);
    ([[-0.3, -0.34, 1], [0.26, 0.24, 0.995]] as const).forEach(([x, y, k], j) => {
      destellos.setMatrixAt(i * 2 + j, m4.makeRotationFromEuler(new Euler(y, x, 0)).scale(new Vector3(k, k, k)).premultiply(mira));
    });
  });

  // La boca: el labio pulido y lo oscuro de adentro, con dos posturas entre las que se mueve cada punto.
  const hondo = b.add(geoBoca(0)), hondoAbierto = b.add(geoBoca(1)), filo = b.add(labio(0)), filoAbierto = b.add(labio(1));
  const oscura = new Color(0x120a14), encendida = new Color(0xffb347), adentro = b.add(new MeshBasicMaterial({ color: oscura, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const noche = malla(hondo, adentro);
  const bronce = mat.de("metal", ORO, { propio: "labio" });
  const canto = malla(filo, bronce);
  const lengua = malla(forma("rana lengua", () => esculpir(bulto(0, 0, 0, 0.27, 0.07, 0.1), [0, 0, 0], 0.5, 20, 12)), mat.de("esmalte", 0xe0707a, { propio: "lengua" }));
  lengua.position.set(0, 0.6, 0.57);
  const cierre = [hondo, filo].map((q) => Float32Array.from(q.getAttribute("position").array as Float32Array));
  const abierto = [hondoAbierto, filoAbierto].map((q) => q.getAttribute("position").array as Float32Array);
  let antes = -1;
  const moverBoca = (a: number): void => {
    if (Math.abs(a - antes) < 1e-3) return;
    antes = a;
    [noche.geometry, canto.geometry].forEach((q, i) => {
      const p = q.getAttribute("position"), x = p.array as Float32Array, de = cierre[i] as Float32Array, hasta = abierto[i] as Float32Array;
      for (let k = 0; k < x.length; k++) x[k] = (de[k] as number) + ((hasta[k] as number) - (de[k] as number)) * a;
      p.needsUpdate = true;
    });
  };

  grupo.scale.setScalar(fr);
  const todos = [metal, crema, marfil, parpadoMat, ambar, negra, blanca, bronce, lengua.material as typeof metal].map((m) => ({ m, base: m.color.clone() }));
  return {
    grupo,
    poner(p) {
      const a = Math.min(1, Math.max(0, p.boca));
      moverBoca(a);
      lengua.visible = a > 0.3;
      lengua.scale.set(1, 0.6 + 1.1 * a, 1);
      lengua.position.y = 0.66 - 0.13 * a;
      adentro.color.copy(oscura).lerp(encendida, Math.min(1, Math.max(0, p.luz ?? 0)));
      papada.scale.setScalar(p.garganta);
      const cierra = Math.min(1, Math.max(0, (1 - p.ojo) / 0.85));
      // Abierto, el párpado queda echado atrás; al pestañear baja y tapa la pupila.
      giro.makeRotationX(-0.95 + 2.15 * cierra);
      ojos.forEach((ojo, i) => parpados.setMatrixAt(i, m4.multiplyMatrices(ojo, giro)));
      parpados.instanceMatrix.needsUpdate = true;
      destellos.visible = p.ojo > 0.5;
    },
    apagar(luz) {
      for (const x of todos) x.m.color.copy(x.base).multiplyScalar(luz);
    },
  };
}
