/**
 * La gente de Tinkazo en 3D: un juguete de vinilo de cuerpo entero para cualquier nombre, el mismo personaje que tiene en la lista.
 *
 *   const sala = crearGente(claves, { distancia: (i) => (i < 20 ? "cerca" : "lejos") });
 *   escena.add(sala.malla);
 *   sala.poner(i, x, 0, z, giro, escala);          // dónde está cada uno
 *   posar(sala, "alienta", t, i, { mira: [0, 30, 0] });   // qué hace, con la hora del juego
 *   sala.sostener(i, vela);                       // lo que lleva en las manos lo sigue solo
 *   sala.fin();                                   // una vez por cuadro, al final
 *
 * Sean uno o doscientos, es una sola malla y una sola llamada de dibujo. El muñeco mira hacia +z, pisa en y = 0 y mide `ALTO` de los
 * pies a la coronilla, sin el gorro. Todo sale de la clave y de la hora: ni azar ni nada que se arrastre de un cuadro al otro. En
 * `README.md` están los ejemplos, los costos y qué hace la gente en cada juego.
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3, type Camera, type Mesh, type Object3D } from "three";
import type { Clave } from "../../../personajes/clave";
import { semilla } from "../../../personajes/semilla";
import { elegirMuneco, leFalta, nuevas, traerLasDe, type Muneco, type Vestuario } from "./a-medida";
import { CENTRO, conSusLentes, craneo, gestos, moldearCabeza } from "./cabeza";
import { paleta } from "./colores";
import { HUESO, HUESOS, TINTA } from "./cosas";
import { medirCabeza, type Cabezal } from "./esquiva";
import { suave, Taller, tope, type Nivel, type P3 } from "./malla";
import { moldearPelo } from "./pelos";
import { conLaOtra, entrePosturas, ponerHuesos, postura, type Abrazo, type Pose, type Postura, type Puesto } from "./poses";
import { moldearCuerpo } from "./ropa";
import { crearVinilo, FILA, LUZ, vestir, type Tramo } from "./vinilo";

export { ATRAPA, GOLPE, POSES, SUELTA, type Pose } from "./poses";
export { crearResplandor, girar } from "./vinilo";

/** De los pies a la coronilla, en las unidades del muñeco. */
export const ALTO = 56;
/** A qué altura queda el asiento de alguien sentado o montado, contada desde donde pisaría. */
export const ASIENTO = 8.4;

/**
 * Con cuánto detalle se moldea alguien: unos 8.700 triángulos de cerca, 1.500 de lejos y 900 de muy lejos. Alguien hecho a medida lleva
 * más: hasta 26.000, 2.100 y 1.300 (`a-medida.test.ts`).
 */
export type Distancia = "cerca" | "lejos" | "muylejos";
const NIVELES: Readonly<Record<Distancia, Nivel>> = { cerca: 0, lejos: 1, muylejos: 2 }, TODOS = Object.values(NIVELES);
/**
 * Dónde va algo que alguien lleva: entre las dos manos, en la mano hábil (la que saluda, señala, tira y pega), en la otra, o en la
 * cabeza, con el cero en su centro.
 */
export type Agarre = "manos" | "habil" | "otra" | "cabeza";

/** Una pieza lista para copiar: posición, normal con su sombra propia, huesos con su color, y triángulos. */
interface Molde {
  readonly pos: Float32Array;
  readonly norma: Int8Array;
  readonly hueso: Uint8Array;
  readonly idx: Uint32Array;
}

/** Alguien con un detalle: de qué punto a qué punto está en la geometría, y con qué piezas va. */
interface Version {
  tramo: Tramo;
  readonly piezas: readonly Molde[];
}

/** La sombra que un cuerpo se hace a sí mismo donde la luz del cielo no llega: debajo de la cabeza, entre las piernas, bajo el pelo. */
function luzPropia([x, y, z]: P3, nx: number, ny: number, hueso: number): number {
  const lado = nx * Math.sign(x);
  if (hueso === HUESO.cabeza) return z > 2 ? 1 - 0.3 * suave(CENTRO + 4, CENTRO + 9, y) * suave(15, 11, Math.hypot(x, z)) : 1;
  if (hueso >= HUESO.ojos && hueso <= HUESO.bocaFiesta) return 1;
  if (hueso === HUESO.pelo) return 1 - 0.55 * tope(-lado) - 0.25 * suave(34, 26, y);
  if (hueso >= HUESO.pierna) return hueso > HUESO.pierna + 3 ? 1 : (1 - 0.4 * suave(6, 11, y)) * (1 - 0.35 * tope(-lado));
  if (hueso >= HUESO.brazo) return 1 - 0.3 * tope(-lado) * suave(12, 20, y);
  return (1 - 0.55 * suave(21, 29, y) * tope(0.35 + ny)) * (1 - 0.25 * tope(lado) * suave(27, 22, y)) * (1 - 0.4 * suave(12, 9.6, y));
}

/** Lo ya moldeado, para no hacerlo dos veces. Son pocas piezas: la ropa, la cara y el pelo se repiten de una persona a otra. */
const MOLDES = new Map<string, Molde>();
/** Los que hacen falta solo para medir una cabeza. Se sueltan apenas se arma la sala: si nadie los dibuja, no tienen por qué quedar. */
const PARA_MEDIR = new Map<string, Molde>();
/** Cuántas salas hay, y cuántos pidieron guardar los moldes. Cuando se va el último, los moldes también. */
let salas = 0;
/** Guarda los moldes aunque no haya ninguna sala: entre que se preparan y que empieza el juego, o mientras una sala se vuelve a armar. Devuelve cómo soltarlos. */
export function guardarMoldes(): () => void {
  let mios = true;
  salas++;
  return () => {
    if (mios && !--salas) olvidar();
    mios = false;
  };
}
const olvidar = (): void => {
  MOLDES.clear();
  CABEZALES.clear();
  PARA_MEDIR.clear();
};
export const moldesGuardados = (): number => MOLDES.size;
const LLAVE = (llave: string, nivel: Nivel): string => `${nivel}|${llave}`;
function molde(llave: string, nivel: Nivel, donde: Map<string, Molde>, hace: (t: Taller) => void): Molde {
  const k = LLAVE(llave, nivel);
  let m = MOLDES.get(k) ?? donde.get(k);
  if (!m) {
    const t = new Taller(nivel);
    hace(t);
    const norma = new Int8Array((t.pos.length / 3) * 4);
    for (let i = 0; i < t.pos.length / 3; i++) {
      const p = t.pos.slice(3 * i, 3 * i + 3) as P3, n = t.nor.slice(3 * i, 3 * i + 3) as P3;
      norma.set([...n, luzPropia(p, n[0], n[1], t.dat[4 * i]!)].map((x) => x * 127), 4 * i);
    }
    m = { pos: new Float32Array(t.pos), norma, hueso: new Uint8Array(t.dat), idx: new Uint32Array(t.idx) };
    donde.set(k, m);
  }
  return m;
}

/** Con qué empieza la llave de lo que lleva alguien con formas que bajan aparte: pueden llegar después, y los moldes de antes no sirven. */
const ESPERA = "espera|";
const suyo = (p: Muneco): string => (leFalta(p) ? ESPERA : p.hecho || p.nuevo ? "suyo|" : "");
type PiezaDe = readonly [llave: string, hace: (t: Taller) => void];
/** La cabeza y el pelo de alguien, sin moldear todavía: con qué llave se guarda cada pieza y cómo se hace. */
function piezasDeCabeza(p: Muneco, despierta = false): PiezaDe[] {
  const orejas = /nada|atado/.test(p.suelto) && !/melena|ondas|cortina|auri/.test(p.pelo), de = suyo(p);
  const enLaCabeza = (hace: (t: Taller) => void) => (t: Taller): void => { t.cero = [0, CENTRO, 0]; hace(t); };
  return [
    [`${de}cara|${p.cabeza}|${p.cara}|${orejas}|${p.suma}|${despierta}`, enLaCabeza((t) => moldearCabeza(t, craneo(p.cabeza), p.cara, orejas, p.suma, despierta))],
    [`${de}pelo|${p.cabeza}|${p.pelo}|${p.suelto}`, enLaCabeza((t) => moldearPelo(t, craneo(p.cabeza), p.pelo, p.suelto))],
  ];
}
/** Las tres piezas de alguien, sin moldear todavía: el cuerpo vestido, la cabeza y el pelo. Se moldean una vez, y las comparte quien lleve lo mismo. */
const piezas = (p: Muneco, despierta = false): PiezaDe[] => [
  [`${suyo(p)}${p.cuerpo}|${p.detalle}|${p.suma.includes("cadenita")}|${p.pies}`, (t) => moldearCuerpo(t, p.cuerpo, p.detalle, p.suma, p.pies)],
  ...piezasDeCabeza(p, despierta),
];
const moldesDe = (van: readonly PiezaDe[], nivel: Nivel, donde = MOLDES): Molde[] => van.map(([llave, hace]) => molde(llave, nivel, donde, hace));

/** Lo que lleva puesto alguien y cambia cómo se mueve. Se mide siempre sobre la versión de lejos, así nadie se mueve distinto al acercarse. */
const CABEZALES = new Map<string, Cabezal>();
/** De quién se mide la cabeza. De una cara, lo único que ocupa lugar son los lentes, y la barba de quien la eligió. La llave dice todo lo que se mide: así nadie se mueve distinto según quién esté antes en la lista. */
const paraMedir = (p: Muneco): readonly [q: Muneco, llave: string] => {
  const q = p.hecho || p.nuevo ? p : { ...p, cara: conSusLentes(p.cara), suma: "" };
  return [q, `${suyo(q)}${q.cabeza}|${q.cara}|${q.pelo}|${q.suelto}|${q.suma}`];
};
function puesto(p: Muneco): Puesto {
  const [q, k] = paraMedir(p);
  let cabezal = CABEZALES.get(k);
  if (!cabezal) CABEZALES.set(k, (cabezal = medirCabeza(moldesDe(piezasDeCabeza(q), 1, PARA_MEDIR))));
  return { cabezal, pollera: p.cuerpo.endsWith("vestido") };
}

const munecos = (claves: readonly Clave[], vestuario?: Vestuario): Muneco[] => claves.map((c) => elegirMuneco(c, vestuario));
/**
 * Moldea a esta gente de a una pieza por vuelta, y mide lo que llevan en la cabeza, para repartir el trabajo en ratos libres antes de que haga falta: es
 * casi todo lo que cuesta `crearGente`. Lo que ya estaba no gasta una vuelta. Sin una sala viva hace falta `guardarMoldes`. Las formas que bajan aparte
 * se piden al empezar, y esa gente va al final.
 */
export function* moldear(claves: readonly Clave[], distancia: Distancia, vestuario?: Vestuario): Generator<void> {
  const quienes = munecos(claves, vestuario);
  void traerLasDe(quienes);
  for (const p of quienes.sort((a, b) => +leFalta(a) - +leFalta(b))) for (const hace of faltan([p], NIVELES[distancia])) {
    hace();
    yield;
  }
  PARA_MEDIR.clear();
}

/** Si ya está todo lo de esta gente: con eso `crearGente` no moldea nada. */
export const yaMoldeada = (claves: readonly Clave[], distancia: Distancia, vestuario?: Vestuario): boolean =>
  munecos(claves, vestuario).every((p) => piezas(p).every(([llave]) => MOLDES.has(LLAVE(llave, NIVELES[distancia]))));

/**
 * Lo que falta moldear de esta gente, de a una pieza, y las cabezas que falta medir: para hacerlo de a poco y no todo en un cuadro. Con cien
 * personas, medirlas es lo que más tarda de `crearGente`. Va con `guardarMoldes`.
 */
export const piezasQueFaltan = (claves: readonly Clave[], distancia: Distancia, vestuario?: Vestuario): (() => void)[] => faltan(munecos(claves, vestuario), NIVELES[distancia]);
function faltan(quienes: readonly Muneco[], nivel: Nivel): (() => void)[] {
  const van = new Map<string, () => void>();
  for (const p of quienes) {
    for (const [llave, hace] of piezas(p)) if (!MOLDES.has(LLAVE(llave, nivel))) van.set(llave, () => void molde(llave, nivel, MOLDES, hace));
    const [, k] = paraMedir(p);
    if (!CABEZALES.has(k)) van.set(k, () => puesto(p));
  }
  return [...van.values()];
}

export interface OpcionesDeGente {
  /** Con cuánto detalle va cada uno. Sin decirlo, todos de cerca. */
  readonly distancia?: Distancia | ((i: number) => Distancia);
  /**
   * Deja cambiar la versión de cada uno en el medio, con `acercar`. Con `true`, la que falta se arma recién cuando se pide. Con una lista, solo
   * esas, y están desde el principio: pasar de una a otra no arma nada.
   */
  readonly cambia?: boolean | readonly Distancia[];
  /** Quien tiene los ojos riéndose los lleva abiertos hasta que festeja: para el juego donde cerrarlos quiere decir algo. */
  readonly despiertos?: boolean;
  /** Con qué ropa van todos, si el juego los viste. Sin decirlo, cada quien con la suya. */
  readonly vestuario?: Vestuario | undefined;
}
/** Cómo se hace una pose. Todo es de quien llama: la función no se acuerda de nada. */
export interface ComoPosa {
  /** De qué pose viene, y `k`, de 0 a 1, cuánto le falta para llegar. */
  readonly desde?: Pose;
  readonly k?: number;
  /** Hacia dónde mira, en el mundo de la malla: gira la cabeza y un poco el pecho. A lo que tiene atrás no se da vuelta. */
  readonly mira?: readonly [x: number, y: number, z: number];
  /** Cuánto sigue a eso con la cabeza, de 0 a 1. Sin decirlo, del todo. */
  readonly atento?: number;
  /** Por dónde va, de 0 a 1, un gesto de una sola vez (`tira` y `pega`). Sin decirlo, el gesto se repite. */
  readonly avance?: number;
  /** Hace con los brazos y la cara lo de otra pose: montado, festeja o se despide. */
  readonly arriba?: Pose;
  /** El último retoque de un juego sobre la pose ya armada, como bostezar sin soltar la vela. */
  readonly arregla?: (p: Postura) => void;
  /** De qué lado levanta el premio quien `gana`: 1, hacia +x. Sin decirlo, con su mano de siempre. */
  readonly lado?: 1 | -1;
  /** Con qué cara lo hace, si no es la de esa pose. */
  readonly animo?: "contento" | "fiesta" | "triste";
}
export interface Gente {
  /** Lo que se agrega a la escena. */
  readonly malla: Mesh<BufferGeometry>;
  readonly cuantos: number;
  /** Dónde está cada uno, hacia dónde mira (en radianes) y a qué tamaño. `y` es el piso. */
  poner(i: number, x: number, y: number, z: number, giro?: number, escala?: number): void;
  /** Lo mismo, para quien está sentado o montado: `y` es la altura del asiento o del lomo. */
  sentar(i: number, x: number, y: number, z: number, giro?: number, escala?: number): void;
  /** Lo mismo, para quien va montado en algo que se inclina: `lomo` dice dónde está el asiento, hacia dónde mira (+z) y a qué tamaño. En cero, no se ve. */
  montar(i: number, lomo: Matrix4): void;
  /** Deja a uno solo a la vista, para dibujarlo aparte. Devuelve cómo volver a mostrar a todos. */
  soloA(i: number | readonly number[]): () => void;
  /** Dónde empiezan los triángulos de cada uno en la malla, y al final dónde terminan todos. Con esto la viñeta dibuja a una sola persona sin volver a subir nada. */
  readonly tramos: readonly number[];
  /** Lleva a alguien a una postura. La usa `posar`. */
  acomodar(i: number, pose: Pose, t: number, como: ComoPosa): void;
  /** Pinta a alguien de dorado, o lo devuelve a sus colores. Solo para quien ganó, y recién con el golpe. */
  ganar(i: number, si?: boolean): void;
  /** Le pone algo en las manos, o en la cabeza, y desde ahí lo sigue solo. El cero de la cosa es por donde se agarra. */
  sostener(i: number, cosa: Object3D, donde?: Agarre): void;
  /** Deja de seguir a esa cosa, que se queda donde está: así sale volando una argolla. */
  soltar(cosa: Object3D): void;
  /** Dónde y cómo queda lo que lleva, en el mundo de la malla. Para muchas cosas iguales: `velas.setMatrixAt(i, sala.agarre(i, "manos", m))`. */
  agarre(i: number, donde: Agarre, salida?: Matrix4): Matrix4;
  /** La luz de su vela, de 0 a 1, en su cara, su ropa y sus manos. No cuesta una luz de verdad. Sin `punto`, sale de arriba de sus manos. */
  alumbrar(i: number, fuerza: number, punto?: readonly [x: number, y: number, z: number]): void;
  /** Lo deja en penumbra, de 0 a 1. Sirve para quien ya quedó afuera. */
  oscurecer(i: number, cuanto: number): void;
  /** Cambia el detalle de alguien. Solo con `cambia`. */
  acercar(i: number, distancia: Distancia): void;
  /** Elige el detalle de todos por lo que miden en la pantalla, de `alto` píxeles. Solo con `cambia`. */
  segun(camara: Camera, alto: number): void;
  /** Sube los cambios a la placa. Una vez por cuadro, después de poner y posar a todos. */
  fin(): void;
  /** Suelta todo lo que ocupa. `dispose` es lo mismo, para la bolsa de basura del motor. */
  destruir(): void;
  dispose(): void;
}

/** Cuánto sobresale lo que llevan en la cabeza, o su pelo, de 0 a 1. */
const ALA: Readonly<Record<string, number>> = { sombrero: 1, auriculares: 0.7, boina: 0.7, chulo: 0.6, "chulo de frio": 0.6, "chulo de su ropa": 0.6, trenzas: 0.6, lana: 0.4, gorra: 0.3, reves: 0.3, vincha: 0.2, alto: 0.6, jopo: 0.5, puntas: 0.6, rulos: 0.3, revuelto: 0.8, "gorra visera": 0.3, "gorra stellar": 0.3, "rulos cortos": 0.1 };
/** Desde cuántos píxeles de alto alcanza cada versión, y cuánto se tolera antes de cambiar, para que nadie titile en el límite. */
const SALTA = [150, 62] as const, HOLGURA = 0.12;
const AGARRES: Readonly<Record<Agarre, readonly [hueso: number, x: number, y: number]>> = { manos: [HUESO.mano, 0, 0], habil: [HUESO.mano, 6.7, 9.4], otra: [HUESO.mano + 3, -6.7, 9.4], cabeza: [HUESO.cabeza, 0, CENTRO] };
/** El palo que alguien agarra sale por el pulgar, y los dedos apuntan hacia +z. */
const DE_MANO = new Matrix4().makeRotationX(Math.PI / 2);
const M = new Matrix4(), P = new Vector3(), Q = new Vector3();

export function crearGente(claves: readonly Clave[], { distancia = "cerca", cambia, despiertos, vestuario }: OpcionesDeGente = {}): Gente {
  const n = claves.length, quien = munecos(claves, vestuario), niveles = claves.map((_, i): Nivel => NIVELES[typeof distancia === "string" ? distancia : distancia(i)]);
  /** Las versiones que están desde el principio, y las que se pueden pedir. */
  const guarda = typeof cambia === "object" ? cambia.map((d) => NIVELES[d]) : [], puede = new Set<Nivel>(cambia === true ? TODOS : guarda);
  // De cada uno, las versiones que ya hicieron falta: dónde empiezan sus puntos y con qué piezas va.
  const versiones = quien.map((): (Version | null)[] => [null, null, null]), nueva = (i: number, v: Nivel): Version => ({ tramo: [0, 0], piezas: moldesDe(piezas(quien[i]!, despiertos), v) });
  /** Quiénes cambiaron desde el último `fin`. A quien sigue igual no se le vuelve a hacer ninguna cuenta. */
  const cambiaron = new Uint8Array(n).fill(1);
  const geo = new BufferGeometry(), vinilo = crearVinilo(n), datos = vinilo.datos;
  let idx = new Uint32Array(0), indice = new BufferAttribute(idx, 1), puestos: Puesto[] = [];
  /** Dónde empiezan los triángulos de cada uno, y al final dónde terminan todos. */
  const tramos: number[] = [];
  /** Pone en la geometría los puntos de todas las versiones que hay. Los de un mismo detalle van seguidos: si se mueven sin la placa, suben de una vez. */
  const juntar = (): void => {
    let V = 0, I = 0;
    for (const nivel of TODOS) for (const suyas of versiones) {
      const v = suyas[nivel];
      if (!v) continue;
      const desde = V;
      for (const m of v.piezas) V += m.pos.length / 3;
      v.tramo = [desde, V];
    }
    for (const suyas of versiones) I += Math.max(...suyas.map((v) => v?.piezas.reduce((s, m) => s + m.idx.length, 0) ?? 0));
    const pos = new Float32Array(V * 3), norma = new Int8Array(V * 4), hueso = new Uint8Array(V * 4), dueno = new Float32Array(V);
    versiones.forEach((suyas, i) => {
      const espejo = quien[i]!.lado === "derecha";
      for (const version of suyas) {
        let v = version?.tramo[0] ?? 0;
        for (const m of version?.piezas ?? []) {
          pos.set(m.pos, v * 3);
          norma.set(m.norma, v * 4);
          hueso.set(m.hueso, v * 4);
          const hasta = v + m.pos.length / 3;
          dueno.fill(i, v, hasta);
          for (; v < hasta; v++) if (espejo) {
            pos[3 * v]! *= -1;
            norma[4 * v]! *= -1;
          }
        }
      }
    });
    // Lo que había en la placa se suelta: los puntos nuevos son otros.
    if (indice.count) geo.dispose();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("norma", new BufferAttribute(norma, 4, true));
    geo.setAttribute("hueso", new BufferAttribute(hueso, 4));
    geo.setAttribute("quien", new BufferAttribute(dueno, 1));
    geo.setIndex((indice = new BufferAttribute((idx = new Uint32Array(I)), 1)));
  };
  /** Los triángulos de cada uno en la versión que le toca, uno atrás del otro. En el espejo se recorren al revés, para que sigan mirando hacia afuera. */
  const armar = (falta = false): void => {
    let q = 0;
    niveles.forEach((suya, i) => {
      for (const v of [suya, ...guarda]) {
        if (versiones[i]![v]) continue;
        versiones[i]![v] = nueva(i, v);
        falta = true;
      }
    });
    if (falta) juntar();
    versiones.forEach((suyas, i) => {
      const espejo = quien[i]!.lado === "derecha", version = suyas[niveles[i]!]!;
      let v = version.tramo[0];
      tramos[i] = q;
      for (const m of version.piezas) {
        for (let k = 0; k < m.idx.length; k++) idx[q++] = v + m.idx[espejo && k % 3 ? k + (k % 3 === 1 ? 1 : -1) : k]!;
        v += m.pos.length / 3;
      }
    });
    geo.setDrawRange(0, (tramos[n] = q));
    geo.index!.needsUpdate = true;
  };
  /** Viste a todos: al empezar, y otra vez si llegan las formas que bajan aparte. */
  const vestirlos = (): void => {
    // Ya con las formas propias, las de reemplazo no se vuelven a pedir.
    if (!quien.some(leFalta)) for (const m of [MOLDES, CABEZALES]) for (const k of m.keys()) if (k.includes(ESPERA)) m.delete(k);
    // Las versiones que alguien ya tenía se hacen otra vez: si estaban preparadas para bajar el detalle, lo siguen estando.
    versiones.forEach((suyas, i) => suyas.forEach((v, k) => v && (suyas[k] = nueva(i, k as Nivel))));
    armar(true);
    puestos = quien.map(puesto);
    PARA_MEDIR.clear();
  };
  vestirlos();
  const { malla, mover } = vestir(geo, vinilo, (todos) => versiones.flatMap((suyas, i) => (todos || cambiaron[i] ? [suyas[niveles[i]!]!.tramo] : [])));
  malla.castShadow = malla.receiveShadow = true;
  /** Los logos cosidos en la ropa: solo si alguien lleva uno. */
  let logos = nuevas()?.coserLogos(quien, malla);

  const caras = quien.map((p, i) => gestos(p.cara, niveles[i] === 0, despiertos)), color = new Color(), modo = claves.map((c) => (semilla(`paso ${c}`) % 997) / 997);
  const lugares = claves.map(() => new Matrix4()), tamanos = claves.map(() => 1), huesos = new Float32Array(n * HUESOS * 12), brasas = claves.map((): { fuerza: number; punto?: P3 | undefined } => ({ fuerza: 0 }));
  const llevan = new Map<Object3D, readonly [i: number, donde: Agarre]>(), abrazos: (Abrazo | undefined)[] = [], alzan = claves.map(() => 0);
  const pinta = (i: number, gana: boolean): void => {
    cambiaron[i] = 1;
    paleta(claves[i]!, quien[i]!, gana).forEach((c, k) => {
      const o = (i * FILA + HUESOS * 3 + k) * 4;
      color.setHex(c).toArray(datos, o);
      datos[o + 3] = +(gana && k !== TINTA.tinta && k !== TINTA.blanco);
    });
  };
  /** Un hueso de alguien, todavía sin su lugar en el mundo. */
  const elHueso = (i: number, h: number, m: Matrix4): Matrix4 => {
    m.identity();
    for (let k = 0; k < 12; k++) m.elements[(k % 4) * 4 + (k >> 2)] = huesos[(i * HUESOS + h) * 12 + k]!;
    return m;
  };
  /** Un hueso que no se muestra está todo en cero. */
  const escondido = (o: number): boolean => !huesos[o] && !huesos[o + 1] && !huesos[o + 2];
  // Quien señala cambia su mano por una que apunta, y está en el mismo lugar.
  const laMano = (i: number, h: number): number => (h === HUESO.mano && escondido((i * HUESOS + h) * 12) ? HUESO.dedo : h);
  let cambio = false, vive = true;
  const g: Gente = {
    malla, cuantos: n, tramos,
    poner(i, x, y, z, giro = 0, tam = 1) {
      lugares[i]!.makeRotationY(giro).scale(P.set(tam, tam, tam)).setPosition(x, y, z);
      tamanos[i] = tam;
      cambiaron[i] = 1;
    },
    sentar: (i, x, y, z, giro, tam = 1) => g.poner(i, x, y - ASIENTO * tam, z, giro, tam),
    montar(i, lomo) {
      lugares[i]!.copy(lomo).multiply(M.makeTranslation(0, -ASIENTO, 0));
      tamanos[i] = Math.max(1e-3, Math.hypot(lomo.elements[0]!, lomo.elements[1]!, lomo.elements[2]!));
      cambiaron[i] = 1;
    },
    soloA(uno) {
      const antes = lugares.map((l) => l.clone()), dibujar = (): void => {
        cambiaron.fill(1);
        g.fin();
      };
      lugares.forEach((l, i) => void ((typeof uno === "number" ? i === uno : uno.includes(i)) || l.makeScale(0, 0, 0)));
      dibujar();
      return () => {
        lugares.forEach((l, i) => void l.copy(antes[i]!));
        dibujar();
      };
    },
    acomodar(i, pose, t, { desde, k = 1, mira, atento = 1, avance, arriba, animo, lado, arregla }) {
      const p = quien[i]!, ladea = p.pose === "ladeada" ? 0.1 : p.pose === "atenta" ? -0.07 : 0, espejo = p.lado === "derecha", ala = ALA[p.pelo] ?? 0;
      const en = (cual: Pose, va?: number): Postura => {
        const s = postura(cual, t, modo[i]!, ladea, va, ala, abrazos[i]);
        if (cual === "gana" && p.festejo) nuevas()?.festejar(s, p.festejo, t + modo[i]!);
        return s.alza && lado === (espejo ? 1 : -1) ? conLaOtra(s) : s;
      };
      let suya = en(pose, avance);
      if (desde && k < 1) suya = entrePosturas(en(desde), suya, k);
      if (arriba) {
        const de = en(arriba);
        for (const k of ["brazos", "cabeza", "ojos", "boca", "puno", "alza"] as const) suya[k] = de[k] as never;
      }
      // El poncho es ancho: quien duerme con uno puesto queda un poco más arriba.
      if (pose === "duerme" && p.cuerpo === "poncho") suya.y += 3.4;
      if (animo) suya.boca = ({ contento: 1, fiesta: 2, triste: 3 } as const)[animo];
      if (mira) {
        P.set(...mira).applyMatrix4(M.copy(lugares[i]!).invert());
        P.y -= CENTRO + suya.y;
        mirar(suya, espejo ? -P.x : P.x, P.y, P.z, atento);
      }
      arregla?.(suya);
      alzan[i] = suya.alza;
      cambiaron[i] = 1;
      ponerHuesos(suya, espejo, caras[i]!, huesos, i * HUESOS * 12, puestos[i]);
    },
    ganar: (i, si = true) => pinta(i, si),
    agarre(i, donde, salida = new Matrix4()) {
      const [h, x, y] = AGARRES[donde], signo = quien[i]!.lado === "derecha" ? -1 : 1;
      if (donde === "manos") {
        // Entre las dos, o en la palma de la que lo levanta: derecho y mirando hacia donde mira la persona.
        P.set(0, 0, 0);
        for (const k of [0, 3]) P.addScaledVector(Q.set((k ? -8.8 : 8.8) * signo, 9, 0).applyMatrix4(elHueso(i, laMano(i, HUESO.mano + k), M)), 0.5 + (k ? -0.5 : 0.5) * alzan[i]!);
        return salida.makeTranslation(P.x, P.y, P.z).premultiply(lugares[i]!);
      }
      elHueso(i, laMano(i, h), salida).multiply(M.makeTranslation(x * signo, y, 0));
      if (donde !== "cabeza") salida.multiply(DE_MANO);
      return salida.premultiply(lugares[i]!);
    },
    sostener(i, cosa, donde = "manos") {
      llevan.set(cosa, [i, donde]);
      if (donde === "manos") abrazos[i] = cosa.userData.abraza as Abrazo | undefined;
      cosa.matrixAutoUpdate = false;
      malla.add(cosa);
    },
    soltar(cosa) {
      const suyo = llevan.get(cosa);
      if (!suyo) return;
      llevan.delete(cosa);
      if (suyo[1] === "manos") abrazos[suyo[0]] = undefined;
      cosa.matrix.decompose(cosa.position, cosa.quaternion, cosa.scale);
      cosa.matrixAutoUpdate = true;
    },
    alumbrar(i, fuerza, punto) {
      brasas[i] = { fuerza, punto: punto && [...punto] };
      cambiaron[i] = 1;
    },
    oscurecer(i, cuanto) {
      datos[(i * FILA + LUZ + 1) * 4] = tope(cuanto);
      cambiaron[i] = 1;
    },
    acercar(i, d) {
      const v = NIVELES[d];
      if (v === niveles[i] || (!puede.has(v) && !versiones[i]![v])) return;
      niveles[i] = v;
      caras[i] = gestos(quien[i]!.cara, v === 0, despiertos);
      cambio = true;
      cambiaron[i] = 1;
    },
    segun(camara, alto) {
      const de = camara.projectionMatrix.elements[5]! * alto * 0.5;
      camara.updateMatrixWorld();
      for (let i = 0; i < n; i++) {
        P.setFromMatrixPosition(lugares[i]!).applyMatrix4(malla.matrixWorld).applyMatrix4(camara.matrixWorldInverse);
        const px = (de * ALTO * tamanos[i]!) / Math.max(1e-3, -P.z), ahora = niveles[i]!, corte = (k: 0 | 1): number => SALTA[k] * (ahora > k ? 1 + HOLGURA : 1 - HOLGURA);
        g.acercar(i, P.z >= 0 ? "muylejos" : px > corte(0) ? "cerca" : px > corte(1) ? "lejos" : "muylejos");
      }
    },
    fin() {
      if (cambio) armar();
      cambio = false;
      for (let i = 0; i < n; i++) {
        if (!cambiaron[i]) continue;
        const L = lugares[i]!.elements, deHuesos = i * HUESOS * 12, enDatos = i * FILA * 4;
        for (let h = 0; h < HUESOS * 12; h += 4) {
          // Una fila de un hueso, multiplicada por el lugar de la persona.
          const f = (h / 4) % 3, o = deHuesos + h - f * 4, d = enDatos + h, a = L[f]!, b = L[4 + f]!, c = L[8 + f]!;
          for (let k = 0; k < 4; k++) datos[d + k] = a * huesos[o + k]! + b * huesos[o + 4 + k]! + c * huesos[o + 8 + k]!;
          if (!escondido(o)) datos[d + 3]! += L[12 + f]!;
        }
        const { fuerza, punto } = brasas[i]!, e = tamanos[i]!, luz = enDatos + LUZ * 4;
        if (punto) datos.set(punto, luz);
        else if (fuerza) {
          // Primero el lugar de sus manos, que se calcula sobre el mismo vector.
          g.agarre(i, "manos", M);
          P.set(0, 12, 1).applyMatrix4(M).toArray(datos, luz);
        }
        datos[luz + 3] = 3.4 * fuerza;
        datos[luz + 5] = 0.006 / (e * e);
        datos[luz + 6] = 0.25;
      }
      llevan.forEach(([i, donde], cosa) => {
        g.agarre(i, donde, cosa.matrix);
        cosa.matrixWorldNeedsUpdate = true;
      });
      logos?.mover((i, h, m) => (niveles[i]! > 1 ? null : elHueso(i, h, m).premultiply(lugares[i]!)), (i) => datos[(i * FILA + LUZ + 1) * 4]!);
      vinilo.textura.needsUpdate = true;
      mover();
      cambiaron.fill(0);
    },
    destruir() {
      if (!vive) return;
      vive = false;
      malla.removeFromParent();
      geo.dispose();
      vinilo.textura.dispose();
      for (const m of new Set([malla.material, vinilo.material, vinilo.sombra].flat())) m.dispose();
      llevan.clear();
      logos?.soltar();
      if (!--salas) olvidar();
    },
    dispose: () => g.destruir(),
  };
  salas++;
  for (let i = 0; i < n; i++) {
    pinta(i, false);
    g.acomodar(i, "quieto", 0, {});
  }
  g.fin();
  // Si la placa ya no pudo con el vinilo, la malla quedó copiada y no se cambia.
  void traerLasDe(quien).then((si) => {
    if (!si || !vive || malla.material !== vinilo.material) return;
    vestirlos();
    logos ??= nuevas()?.coserLogos(quien, malla);
    g.fin();
  });
  return g;
}

/** Gira la cabeza, y un poco el pecho, hacia un punto que está en `x, y, z` contado desde su cabeza. */
function mirar(p: Postura, x: number, y: number, z: number, atento: number): void {
  const giro = Math.atan2(x, z), vuelve = atento * suave(Math.PI, 2.1, Math.abs(giro)), suyo = 1 - 0.6 * atento, a = tope(giro, -1.25, 1.25) * vuelve, sube = tope(-Math.atan2(y, Math.hypot(x, z)), -0.55, 0.45) * vuelve;
  p.pecho[1] += 0.3 * a;
  p.cabeza[0] = suyo * p.cabeza[0] + sube;
  p.cabeza[1] = suyo * p.cabeza[1] + 0.7 * a;
}

/** Pone a alguien en una pose, en la hora `t`, en segundos. La misma pose a la misma hora se ve siempre igual. */
export const posar = (g: Gente, pose: Pose, t: number, i = 0, como: ComoPosa = {}): void => g.acomodar(i, pose, t, como);
