import type { Momento } from "./llama";
import { posturaObstaculo } from "./llama-obstaculos";

/**
 * Cómo se mueve la llama de la carrera en 3D: la marcha, echarse, los sustos, el salto de la valla y el festejo. Recibe cómo va y devuelve los
 * ángulos de su esqueleto (`carrera-3d-llama.ts`).
 *
 * No decide nada: dónde está cada llama en cada momento sale del plan, y esto solo dice cómo se ve mientras va de un lugar a otro. Es pura, sin
 * azar ni reloj: lo que parece azar (cuándo sacude una oreja, hacia dónde mira cuando está quieta) sale de la semilla de cada una y de la hora.
 *
 * Lo que toma de las llamas de verdad (Pfau y otros, 2011, la marcha de la alpaca medida en 3D; Cartmill, Lemelin y Schmitt, 2002, los pares
 * laterales; Muybridge, 1887):
 *
 * - **Andadura.** Al paso y al trote van juntas las dos patas del mismo lado, la trasera apenas antes. Al apurar pasa a un galope: las traseras
 *   empujan casi juntas, las delanteras caen una detrás de otra y hay un momento con las cuatro en el aire.
 * - **El pie no patina.** La pezuña apoyada queda quieta en el suelo y el cuerpo pasa por encima: el paso se cuenta por la distancia recorrida.
 * - **El cuello compensa.** Va en contra del cuerpo, y la cabeza queda nivelada. Las orejas y la cola llegan tarde.
 * - **Echarse.** Frena, dobla primero las delanteras y después baja la grupa.
 * - **Contenta.** La que gana salta con las cuatro patas a la vez, tiesas y con la cabeza alta.
 *
 * Todo en el plano de costado, con y hacia arriba y x hacia adelante, en unidades del dibujo. Un ángulo positivo gira en contra de las agujas:
 * la pata va hacia adelante, el cuerpo levanta la nariz y el cuello se echa para atrás.
 */

export interface PataEsq {
  /** Dónde está la cadera (o el hombro) con la llama quieta. */
  x: number;
  y: number;
  delantera: boolean;
  /** 0: el lado que mira a la cámara; 1: el de atrás. */
  lado: 0 | 1;
}
export interface Esqueleto {
  patas: readonly PataEsq[];
  /** De la cadera a la rodilla y de la rodilla a la suela. */
  muslo: number;
  canilla: number;
}

/** El esqueleto de la llama lanuda (`crearTropilla`), con las patas en el orden en que las tiene. */
export const ESQUELETO: Esqueleto = {
  patas: [{ x: -13, y: 30, delantera: false, lado: 1 }, { x: 14, y: 30, delantera: true, lado: 1 }, { x: -16, y: 30, delantera: false, lado: 0 }, { x: 11, y: 30, delantera: true, lado: 0 }],
  muslo: 15,
  canilla: 17.2,
};
/** La altura de la cadera: la vara con que se mide la velocidad, en alturas de cadera por segundo. */
export const CADERA = 30;

/** Cómo va la llama en este instante (`Odometro`). */
export interface Andar {
  /** Cuántos ciclos de paso lleva: en cada uno, cada pata da un paso. */
  fase: number;
  /** A qué velocidad se la ve ir, en unidades del dibujo por segundo, quitada la cámara lenta. */
  v: number;
  /** Cuánto avanza el cuerpo en un ciclo. */
  zancada: number;
  /** Cuánto se apura, de 0 a 1: en la recta se corre al galope también en la pantalla angosta, donde el camino mide pocos cuerpos. */
  apura: number;
  /** Hacia dónde dobla: cuánto se corre de costado por lo que avanza. Positivo, hacia la cámara. */
  vira: number;
}
/** Parada. */
export const QUIETA: Andar = { fase: 0, v: 0, zancada: 6, apura: 0, vira: 0 };

/** Cuánto gira la llama hacia donde se corre, en radianes: poco, para que su cuerpo siga adentro de su lugar. */
export const GIRO_MAX = 0.12;

export interface Extra {
  /** Al echarse: en cuántos segundos frena. */
  frena?: number;
}

export interface Postura {
  /** Cuánto se corre el cuerpo y cuánto cabecea, alrededor del suelo debajo de su centro. */
  cuerpoX: number;
  cuerpoY: number;
  cuerpoRot: number;
  /** El muslo respecto del cuerpo y la canilla respecto del muslo. */
  cadera: number[];
  rodilla: number[];
  /** Dónde queda cada pezuña, en el suelo de la llama, y cuánto lleva apoyada (de 0 a 1, o -1 si está en el aire). */
  cascoX: number[];
  cascoY: number[];
  apoyo: number[];
  cuello: number;
  /** El giro del cuello hacia el costado: quien escupe mira a su vecina. */
  cuelloGiro: number;
  cabeza: number;
  orejas: [number, number];
  cola: number;
  /** De 0, de pie, a 1, echada del todo. */
  plegada: number;
}
export const nuevaPostura = (): Postura => ({
  cuerpoX: 0, cuerpoY: 0, cuerpoRot: 0, cadera: [0, 0, 0, 0], rodilla: [0, 0, 0, 0], cascoX: [0, 0, 0, 0], cascoY: [0, 0, 0, 0], apoyo: [-1, -1, -1, -1],
  cuello: 0, cuelloGiro: 0, cabeza: 0, orejas: [0, 0], cola: 0, plegada: 0,
});

/* ------------------------------------------------------------------------------------------------ las cuentas */

const TAU = Math.PI * 2;
const c01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const suave = (x: number): number => {
  const k = c01(x);
  return k * k * (3 - 2 * k);
};
const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;
const resto = (x: number): number => x - Math.floor(x);
const hash = (a: number, b: number): number => {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
/** Un vaivén sin compás entre -1 y 1: hacia dónde mira la que está quieta. */
function ruido(x: number, s: number): number {
  const i = Math.floor(x);
  return mezcla(hash(i, s) * 2 - 1, hash(i + 1, s) * 2 - 1, suave(x - i));
}
/** El sacudón corto de una oreja, de vez en cuando. */
function sacudon(t: number, s: number): number {
  const x = t / 1.35 + (s % 97) * 0.37, i = Math.floor(x), u = x - i;
  return u < 0.22 && hash(i, s) < 0.3 ? Math.sin((Math.PI * u) / 0.22) : 0;
}

/* ------------------------------------------------------------------------------------------------ el odómetro */

/** Ciclos por segundo a esa velocidad, en alturas de cadera por segundo. Más rápida que en una llama suelta: corren, y en pasos cortos. */
export const cadencia = (vh: number): number => Math.min(3.7, 1.9 + 0.2 * vh);
/** Cuánto avanza en un ciclo a esa velocidad. Cada llama tiene su paso, un poco más largo o más corto. */
export const zancadaDe = (v: number, semilla = 0.5): number => Math.max(6, Math.abs(v) / (cadencia(Math.abs(v) / CADERA) * (1 + 0.1 * (semilla - 0.5))));

/** Dónde está una llama en un instante, tal como la pone la escena. */
export interface Muestra {
  x: number;
  /** Lo que se corre de costado, en la misma medida que `x`. */
  y: number;
  /** Cuánto mide en el mundo una unidad del dibujo. */
  esc: number;
  /** La velocidad del reloj de la recta respecto de la pareja: 1, y menos en la llegada frenada. */
  ritmo: number;
  apura: number;
  visible: boolean;
}

const NO_SE_VE: Muestra = { x: 0, y: 0, esc: 1, ritmo: 1, apura: 0, visible: false };

/**
 * Cuántos pasos lleva una llama, contados sobre una grilla fija de tiempo: el resultado es función de la hora, y no depende de cuántos cuadros
 * se dibujaron ni de si se saltó. Entre dos puntos de la grilla la fase sigue a la x de verdad, así el pie apoyado no se mueve del suelo.
 */
export class Odometro {
  private readonly m: Muestra[] = [];
  /** La fase al comienzo de cada celda, y la zancada y la velocidad de cada una. */
  private readonly fases: number[];
  private readonly zs: number[] = [];
  private readonly vs: number[] = [];

  private readonly muestra: (t: number) => Muestra;
  private readonly semilla: number;
  private readonly dt: number;
  private readonly desde: number;

  /** `desde`: hasta esa hora no se la ve. Una llama que no se ve no camina, así que de ahí para atrás no se pregunta nada y todo da lo mismo. */
  constructor(muestra: (t: number) => Muestra, semilla = 0.5, dt = 0.1, desde = 0) {
    this.muestra = muestra;
    this.semilla = semilla;
    this.dt = dt;
    this.desde = desde;
    // Cada una empieza en otro punto del paso: un grupo entero con las patas iguales parece un desfile.
    this.fases = [semilla * 7];
  }

  private llenar(k: number): void {
    while (this.m.length <= k + 1) this.m.push(this.m.length * this.dt < this.desde ? NO_SE_VE : this.muestra(this.m.length * this.dt));
    while (this.zs.length <= k) {
      const i = this.zs.length, a = this.m[i] as Muestra, b = this.m[i + 1] as Muestra, avanza = a.visible && b.visible ? (b.x - a.x) / Math.max(1e-6, (a.esc + b.esc) / 2) : 0;
      const v = Math.abs(avanza) / this.dt / Math.max(0.05, (a.ritmo + b.ritmo) / 2), z = zancadaDe(v, this.semilla);
      this.vs.push(v);
      this.zs.push(z);
      this.fases.push((this.fases[i] as number) + avanza / z);
    }
  }

  /** Cómo va en `t`. `ahora` es la muestra que la escena ya tiene de este cuadro. */
  en(t: number, ahora?: Muestra): Andar {
    const tt = Math.max(0, t), k = Math.floor(tt / this.dt);
    this.llenar(k + 1);
    const m = ahora ?? this.muestra(tt), antes = this.m[k] as Muestra, z = this.zs[k] as number;
    const fase = (this.fases[k] as number) + (m.visible && antes.visible ? (m.x - antes.x) / Math.max(1e-6, m.esc) / z : 0);
    // La velocidad va del centro de una celda al de la siguiente: cambia sin saltos.
    const c = tt / this.dt - 0.5, j = Math.max(0, Math.floor(c));
    const costado = (i: number): number => {
      const a = this.m[i] as Muestra, b = this.m[i + 1] as Muestra;
      return a.visible && b.visible ? (b.y - a.y) / Math.max(Math.abs(b.x - a.x), this.dt * CADERA * b.esc) : 0;
    };
    return { fase, v: c < 0 ? (this.vs[0] as number) : mezcla(this.vs[j] as number, this.vs[j + 1] as number, c - j), zancada: z, apura: m.apura, vira: c < 0 ? 0 : mezcla(costado(j), costado(j + 1), c - j) };
  }
}

/* --------------------------------------------------------------------------------------------- las patas */

/** Los ángulos de dos tramos con la rodilla en el medio que llevan la pezuña de la cadera `h` a `f`, o lo más cerca que llegue. */
export function dosTramos(hx: number, hy: number, fx: number, fy: number, L1: number, L2: number, rodillaAdelante: boolean): { a: number; r: number; fx: number; fy: number } {
  let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy);
  if (d < 1e-6) [dx, dy, d] = [0, -1e-6, 1e-6];
  const k = Math.max(Math.abs(L1 - L2) + 1e-3, Math.min(L1 + L2 - 1e-4, d)) / d;
  dx *= k;
  dy *= k;
  d *= k;
  const abre = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))), a = Math.atan2(dx, -dy) + (rodillaAdelante ? abre : -abre);
  const b = Math.atan2(dx - L1 * Math.sin(a), -(dy + L1 * Math.cos(a)));
  return { a, r: b - a, fx: hx + dx, fy: hy + dy };
}

/** En qué parte del ciclo apoya cada pata, trasera y delantera de cada lado: al paso, en andadura y al galope. */
const APOYA = { tras0: [0, 0, 0.1], del0: [0.25, 0.07, 0.5], tras1: [0.5, 0.5, 0], del1: [0.75, 0.57, 0.4] } as const;
function desfase(p: PataEsq, w: number, g: number): number {
  const [paso, andadura, galope] = APOYA[`${p.delantera ? "del" : "tras"}${p.lado}`];
  return mezcla(mezcla(paso, andadura, w), galope, g);
}
/** La parte del ciclo con las cuatro en el aire al galope: ahí el cuerpo va más alto. */
const VUELO = 0.93;

/** El valor de una curva por llaves. */
function llaves(ps: readonly number[], vs: readonly number[], p: number): number {
  for (let i = 1; i < ps.length; i++) if (p <= (ps[i] as number)) return mezcla(vs[i - 1] as number, vs[i] as number, suave((p - (ps[i - 1] as number)) / ((ps[i] as number) - (ps[i - 1] as number))));
  return vs[vs.length - 1] as number;
}
/** El salto de la valla, de que despega a que toca: el cabeceo y las pezuñas desde la cadera, en largos de pata. */
const EN_EL_AIRE = [0, 0.2, 0.5, 0.8, 1];
const SALTO = {
  rot: [0.16, 0.1, -0.02, -0.14, -0.08], delX: [-0.02, -0.1, -0.12, 0.24, 0.18], delY: [-0.6, -0.42, -0.42, -0.74, -0.9],
  trasX: [-0.4, -0.18, 0.02, -0.02, -0.06], trasY: [-0.9, -0.6, -0.46, -0.55, -0.72],
};

/* ------------------------------------------------------------------------------------------------ el festejo */

/** Cuánto dura cada brinco del festejo, en segundos, y qué parte está en el suelo tomando impulso. */
export const BRINCO = 0.45;
const EMPUJA = 0.3;
/** Hasta cuándo salta quien gana: cada brinco llega a menos. */
export const FESTEJA = 3;
/** El brinco del festejo a los `s` segundos: qué tan alto va (de 0 a 1, contra lo más alto de ese brinco) y cuánto se agacha antes de salir. */
export function brincoEn(s: number): { sube: number; agacha: number } {
  if (s < 0 || s >= FESTEJA) return { sube: 0, agacha: 0 };
  const u = resto(s / BRINCO);
  return u < EMPUJA ? { sube: 0, agacha: Math.sin((Math.PI * u) / EMPUJA) } : { sube: Math.sin((Math.PI * (u - EMPUJA)) / (1 - EMPUJA)), agacha: 0 };
}

/* ------------------------------------------------------------------------------------------------ la postura */

/**
 * La postura de la llama: la marcha según cómo va y, encima, lo que le está pasando. `t` es la hora del show y `semilla`, un número suyo entre 0 y
 * 1. Escribe en `out`, para no crear nada en cada cuadro. El festejo lleva en `p` los segundos desde el golpe.
 */
export function postura(a: Andar, m: Momento, t: number, semilla: number, out: Postura = nuevaPostura(), extra: Extra = {}, esq: Esqueleto = ESQUELETO): Postura {
  const { muslo: L1, canilla: L2, patas } = esq, L = L1 + L2, alto = CADERA, sem = Math.floor(semilla * 1e6), vh = Math.abs(a.v) / CADERA;
  // Cuánto se mueve, cuánto va en andadura y cuánto al galope.
  const mov = suave(vh / 0.45), w = suave((vh - 0.35) / 0.6), g = Math.max(suave((vh - 3.8) / 2), a.apura * suave((vh - 0.6) / 0.6)), fase = a.fase, zan = a.zancada;
  // Cuánto sube el cuerpo y cuánto cabecea: con eso, cuánto se agacha para que la pata llegue al suelo en las puntas del paso.
  const vaiven = mov * mezcla(mezcla(0.012, 0.05, w), 0.085, g) * L, cabeceo = mov * g * 0.1, agacha = Math.min(0, mezcla(0.93, 0.9, g) * L - alto - vaiven - cabeceo * 14);
  // La parte del ciclo que cada pata está apoyada baja con la velocidad. Si el paso no entra en el largo de la pata, vuela más.
  let beta = mezcla(mezcla(0.66, 0.5, w), 0.33, g);
  const hMax = (alto + agacha + vaiven + cabeceo * 14) / L, pisa = 2 * (Math.sqrt(Math.max(0.01, 0.97 - hMax * hMax)) - 0.06) * L;
  if (beta * zan > pisa) beta = pisa / zan;
  const S = beta * zan, dos = Math.cos(2 * TAU * (fase - beta / 2)), una = Math.cos(TAU * (fase - VUELO));

  /* El cuerpo sube y baja dos veces por ciclo en la andadura, una por cada par de patas, y una sola al galope. */
  let bob = agacha + vaiven * mezcla(-dos, una, g) + (1 - mov) * 0.012 * L * Math.sin((TAU * t) / 3.1 + semilla * TAU);
  let rot = cabeceo * Math.cos(TAU * (fase - 0.17));

  let cuello = mov * (-0.05 * w - 0.13 * g + 0.05 * (1 - g) * dos) - 1.25 * rot + (1 - mov) * 0.13 * ruido(t * 0.32 + semilla * 50, sem);
  let cabeza = (1 - mov) * 0.1 * ruido(t * 0.45 + 7 + semilla * 50, sem + 1), cuelloGiro = (1 - mov) * 0.28 * ruido(t * 0.27 + semilla * 90, sem + 2);
  const oreja = (tarde: number, s: number): number => 0.05 + mov * (0.42 * g + 0.1 * Math.sin(2 * TAU * fase - tarde)) + 0.5 * sacudon(t + tarde, s);
  let o0 = oreja(2.2, sem), o1 = oreja(2.7, sem + 9);
  let cola = -0.1 - 0.4 * g * mov + 0.24 * mov * Math.sin(2 * TAU * fase - 1.6) + (1 - mov) * 0.25 * sacudon(t * 0.7, sem + 5);
  let plegada = 0;

  /* Lo que le pasa. Cada pata puede tomar una pose propia, mezclada con la marcha: la pezuña en el suelo (`abs`) o desde su cadera, en largos de pata. */
  const peso = [0, 0, 0, 0], px = [0, 0, 0, 0], py = [0, 0, 0, 0], desdeCadera = [false, false, false, false];
  const pata = (delantera: boolean, x: number, y: number, cadera: boolean, k: number, solo?: 0 | 1): void => patas.forEach((q, i) => {
    if (q.delantera !== delantera || (solo !== undefined && q.lado !== solo) || k <= 0) return;
    [peso[i], px[i], py[i], desdeCadera[i]] = [k, x, y, cadera];
  });
  const kind = m?.kind, p = m ? m.p : 0;
  if (kind === "echada") {
    const s = p * 0.5, T = Math.max(0.5, extra.frena ?? 1.2), frena = suave(s / 0.16) * (1 - suave((s - 0.5 * T) / (0.4 * T)));
    // Frena caminando, cada vez más despacio. Después se arrodilla, y recién al final baja la grupa.
    const kd = suave((s - 0.3 * T) / (0.5 * T)), kt = suave((s - 0.62 * T) / (0.55 * T)), k = Math.max(kd, kt);
    const hd = alto * (1 - 0.7 * kd), ht = alto * (1 - 0.7 * kt), inclina = Math.atan2(hd - ht, 27), pk = suave(k / 0.2);
    bob = mezcla(bob, (hd + ht) / 2 - alto, pk) - 0.05 * L * frena + (k >= 1 ? 0.008 * L * Math.sin((TAU * t) / 2.8 + semilla * TAU) : 0);
    rot = mezcla(rot, inclina, pk) + 0.13 * frena;
    // El cuello baja con el pecho, no del todo: si quedara derecho, se le vendría encima a quien la monta.
    cuello = mezcla(cuello, 0.05 - 0.35 * inclina, pk) + 0.05 * frena;
    cabeza = mezcla(cabeza, 0.12 * Math.sin((TAU * t) / 5.6 + semilla * TAU) - 0.1, kt);
    cuelloGiro *= 1 - pk;
    o0 = mezcla(o0, 0.35, pk);
    o1 = mezcla(o1, 0.4, pk);
    cola = mezcla(cola, 0.05, pk);
    plegada = (kd + kt) / 2;
    // El carpo y el corvejón al suelo, plegados debajo del cuerpo.
    pata(true, -0.12, 0.06, false, kd);
    pata(false, 0.12, 0.06, false, kt);
  } else if (kind === "plantada" || kind === "piedra") {
    // Clava las delanteras adelante y levanta la cabeza. Con la piedra, además, tiembla cada vez menos.
    const k = kind === "piedra" ? suave(p / 0.08) * (1 - suave((p - 0.55) / 0.3)) : suave(p / 0.1) * (1 - suave((p - 0.85) / 0.15)), tiembla = kind === "piedra" ? Math.sin(p * 38) * (1 - p) : 0;
    rot += k * (0.12 + 0.06 * tiembla);
    bob -= k * 0.06 * L;
    cuello += k * (0.28 + 0.12 * tiembla);
    cabeza -= k * 0.1;
    o0 -= k * 0.35;
    o1 -= k * 0.35;
    cola -= k * 0.3;
    pata(true, 0.34, 0, false, k);
    pata(false, 0.06, 0, false, k);
  } else if (kind === "tropiezo") {
    // Una delantera se engancha: el pecho cae, la cabeza baja, y se recupera sin dejar de correr.
    const k = Math.sin(Math.PI * Math.min(1, p * 1.4));
    rot -= 0.3 * k;
    bob -= 0.12 * L * k;
    cuello -= 0.24 * k;
    o0 -= 0.25 * k;
    o1 -= 0.2 * k;
    pata(true, -0.25, -0.55, true, suave(p / 0.1) * (1 - suave((p - 0.3) / 0.25)), 0);
  } else if (kind === "salto" || kind === "malsalto") {
    // Recoge las cuatro y cae con las delanteras. El salto malo recoge menos, y las traseras quedan colgando.
    const mala = kind === "malsalto", q = c01(p), k = suave(q / 0.14) * suave((1 - q) / 0.1), r = llaves(EN_EL_AIRE, SALTO.rot, q);
    rot = mezcla(rot, mala ? mezcla(r, -0.3, suave((q - 0.55) / 0.45)) : r, k);
    cuello = mezcla(cuello, 0.1 - 0.6 * rot, k) - (mala ? 0.25 * suave((q - 0.55) / 0.3) * k : 0);
    bob = mezcla(bob, 0, k);
    o0 = mezcla(o0, 0.5, k);
    o1 = mezcla(o1, 0.55, k);
    cola = mezcla(cola, -0.5, k);
    const recoge = mala ? 0.5 : 1;
    pata(true, llaves(EN_EL_AIRE, SALTO.delX, q) * recoge, mezcla(-0.9, llaves(EN_EL_AIRE, SALTO.delY, q), recoge), true, k);
    pata(false, mala ? mezcla(-0.4, -0.3, q) : llaves(EN_EL_AIRE, SALTO.trasX, q), mala ? mezcla(-0.9, -0.82, q) : llaves(EN_EL_AIRE, SALTO.trasY, q), true, k);
  } else if (kind === "festejo" || kind === "brinco") {
    // Un brinco suelto (el de la que espera la largada) va de 0 a 1 y es todo en el aire.
    const suelto = kind === "brinco", { sube, agacha: baja } = suelto ? { sube: Math.sin(Math.PI * c01(p)), agacha: 0 } : brincoEn(p);
    const k = suelto ? suave(sube / 0.3) : suave(p / 0.12) * (1 - suave((p - FESTEJA) / 0.4)), aire = suave(sube / 0.25);
    cuello = mezcla(cuello, 0.2 + 0.05 * Math.sin(TAU * p * 1.1), k);
    cabeza = mezcla(cabeza, -0.1, k);
    cuelloGiro = 0.2 * Math.sin(TAU * p * 0.6) * k;
    o0 = mezcla(o0, -0.2, k);
    o1 = mezcla(o1, -0.12, k);
    cola = mezcla(cola, -0.6 + 0.25 * Math.sin(TAU * p * 3), k);
    bob += k * L * (0.05 * aire - 0.16 * baja);
    rot = mezcla(rot, 0.1 * sube + 0.03 * baja, k);
    // En el suelo, las cuatro juntas empujando. En el aire, tiesas y un poco abiertas.
    const cuelga = aire * ((alto + bob) / L - 0.96);
    pata(true, mezcla(0.03, 0.12, aire), cuelga, false, k);
    pata(false, mezcla(-0.03, -0.12, aire), cuelga, false, k);
  } else if (kind === "escupida") {
    cuello += 0.35 * Math.sin(Math.PI * p);
  } else {
    // El viento, la escupida, el trote al corral: el cuerpo y el cuello, sin dejar de caminar.
    const o = posturaObstaculo(m);
    if (o) {
      rot -= 0.7 * o.lean;
      cuello -= o.cuelloRot;
      cuelloGiro = o.cuelloGiro ?? 0;
      if (kind === "ventarron") o0 = o1 = 0.8;
      if (kind === "escupido") o0 = o1 = 0.55;
    }
  }

  /* Las patas: dónde va cada pezuña y los ángulos que la llevan ahí. */
  const co = Math.cos(rot), se = Math.sin(rot);
  out.cuerpoX = alto * se;
  out.cuerpoY = bob + alto * (1 - co);
  out.cuerpoRot = rot;
  patas.forEach((q, i) => {
    const hx = q.x * co, hy = q.x * se + alto + bob, lp = resto(fase - desfase(q, w, g)), neutro = q.x + (q.delantera ? 0.05 : -0.03) * L;
    let fx: number, fy = 0;
    if (lp < beta) {
      // Apoyada: queda quieta en el suelo y el cuerpo pasa por encima.
      fx = neutro + S / 2 - (lp / beta) * S;
      out.apoyo[i] = lp / beta;
    } else {
      // En el aire: sale para atrás, vuelve adelante en un arco y baja al suelo sin un tirón.
      const u = (lp - beta) / (1 - beta), u2 = u * u, u3 = u2 * u, tira = -0.6 * S * ((1 - beta) / beta);
      fx = neutro + (2 * u3 - 3 * u2 + 1) * (-S / 2) + (u3 - 2 * u2 + u) * tira + (3 * u2 - 2 * u3) * (S / 2) + (u3 - u2) * tira;
      const sube = q.delantera ? mezcla(mezcla(0.14, 0.27, w), 0.4, g) : mezcla(mezcla(0.1, 0.21, w), 0.33, g);
      fy = sube * L * mov * Math.sin(Math.PI * u ** 0.85);
      out.apoyo[i] = -1;
    }
    const k = peso[i] as number;
    if (k > 0) {
      fx = mezcla(fx, hx + (px[i] as number) * L, k);
      fy = mezcla(fy, (desdeCadera[i] ? hy : 0) + (py[i] as number) * L, k);
      if (k > 0.5) out.apoyo[i] = -1;
    }
    const s = dosTramos(hx, hy, fx, fy, L1, L2, q.delantera);
    out.cadera[i] = s.a - rot;
    out.rodilla[i] = s.r;
    out.cascoX[i] = s.fx;
    out.cascoY[i] = s.fy;
  });
  out.cuello = cuello;
  out.cuelloGiro = cuelloGiro;
  // La cabeza queda casi nivelada: compensa lo que giran el cuerpo y el cuello.
  out.cabeza = cabeza - 0.85 * (cuello + rot);
  [out.orejas[0], out.orejas[1]] = [o0, o1];
  out.cola = cola;
  out.plegada = plegada;
  return out;
}
