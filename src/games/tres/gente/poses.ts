/**
 * El esqueleto y las poses. Cada pose es una función de la hora y de la persona, sin nada guardado: el mismo segundo se ve siempre
 * igual, y dos personas nunca se mueven a la vez.
 *
 * De los brazos se dice dónde va la mano, y el codo sale solo. Si no llega, el brazo se estira un poco, hasta `LARGO` y nada más: con más
 * se ve como un palito.
 */
import { Matrix4, Vector3 } from "three";
import { HUESO, HUESOS } from "./cosas";
import { rodear, type Cabezal } from "./esquiva";
import { LADOS, suave, tope, unidad, type P3 } from "./malla";
import { CODO, HOMBRO, INGLE, MUNECA, RODILLA, RUEDO } from "./cuerpo";

/** Todas las poses. `gana` es la de quien ganó, con el premio en alto en una mano. */
export const POSES = ["quieto", "saluda", "festeja", "aplaude", "alienta", "senala", "sostiene", "sentado", "monta", "lamenta", "corre", "junta", "tira", "pega", "gana", "bosteza", "cabecea", "duerme", "ataja", "espia", "cuelga"] as const;
export type Pose = (typeof POSES)[number];
/** En qué parte del gesto de `tira` se abre la mano: ahí sale volando lo que llevaba. */
export const SUELTA = 0.5;
/** En qué parte del gesto de `pega` llega el golpe. */
export const GOLPE = 0.5;
/** En qué parte del gesto de `ataja` lo tiene en las manos. */
export const ATRAPA = 0.5;
/** Cuánto dura, en segundos, un gesto de una sola vez cuando nadie dice por dónde va. */
const GESTO = 1.5;

/** Cuánto llega a estirarse un brazo, en veces lo que mide colgando: lo que se estira el de quien festeja. */
export const LARGO = 1.7;

/** Un brazo: dónde va la muñeca, hacia dónde sale el codo, y hacia dónde miran los dedos y la palma. Todo como si fuera el de +x. */
interface Brazo {
  mano: P3;
  codo: P3;
  dedos?: P3;
  palma?: P3;
  /** Qué parte de su largo usa: con menos de 1 el codo sale hacia afuera, para no pasar por la cabeza. */
  tira?: number;
  /** Cuánto se queda la mano en su lugar, de 0 a 1, cuando el brazo rodea la cabeza: la que toca la cara o agarra algo entre dos. */
  fija?: number;
  /** Se estira lo que haga falta: solo quien cuelga de algo. */
  libre?: boolean;
}
/** Algo ancho que se lleva entre las dos manos: su medio ancho donde se agarra, y cuánto cuelga más abajo. */
export interface Abrazo {
  readonly medio: number;
  readonly baja: number;
}
/** Una pierna: hacia dónde va el muslo y hacia dónde, de la rodilla para abajo. También como si fuera la de +x. */
type Pierna = readonly [muslo: P3, canilla: P3];
export interface Postura {
  /** El salto, y cuánto se estira o se aplasta el cuerpo entero contra el piso. */
  y: number;
  estira: number;
  /** Los giros en radianes: el cuerpo desde los pies, el pecho y la cabeza. */
  cuerpo: P3;
  pecho: P3;
  cabeza: P3;
  /** El brazo de +x y el de -x. */
  brazos: readonly [Brazo, Brazo];
  piernas: readonly [Pierna, Pierna];
  respira: number;
  /** 0 los suyos, 1 cerrados y 2 los de fiesta. */
  ojos: 0 | 1 | 2;
  /** 0 la suya, 1 la sonrisa amplia, 2 la de fiesta, 3 la triste, 4 la redonda de un bostezo y 5 la chica. */
  boca: 0 | 1 | 2 | 3 | 4 | 5;
  /** Cuánto cierra cada mano, de 0 a 1. */
  puno: readonly [number, number];
  /** Cuánto lleva en alto, con una sola mano, lo que tiene en las manos: 1 con la del primer brazo, -1 con la del segundo. */
  alza: number;
  apunta?: boolean;
}

const sen = Math.sin;
const QUIETO: Brazo = { mano: [10.6, 13.7, 1.4], codo: [0.5, 0, -1] };
/** Hacia dónde van los dedos y la palma de una mano que cuelga. */
const RECTO = 0.985, DEDOS: P3 = [0.1, -1, 0.05], PALMA: P3 = [-1, 0, 0];
const PARADA: Pierna = [[0, -1, 0], [0, -1, 0]];

/** Lo que baja la pelvis para que el pie que está más abajo apoye en el piso, con las rodillas dobladas como estén. */
function apoya(piernas: readonly [Pierna, Pierna]): number {
  const pies = piernas.map(([muslo, canilla]) => {
    const [, my] = unidad([...muslo]), [, cy, cz] = unidad([...canilla]);
    // La planta gira con la canilla: abajo queda el talón o la punta.
    return INGLE[1] + (INGLE[1] - RODILLA[1]) * my + RODILLA[1] * cy + Math.min(6.7 * cz, -3.7 * cz);
  });
  return -Math.min(...pies);
}
/** Pasa por unos valores, uno por cada momento de un gesto, sin frenar en seco. */
function pasa(k: number, ...momentos: readonly (readonly [cuando: number, valor: number])[]): number {
  let v = momentos[0]![1];
  for (let i = 1; i < momentos.length; i++) v += (momentos[i]![1] - momentos[i - 1]![1]) * suave(momentos[i - 1]![0], momentos[i]![0], k);
  return v;
}

/** Para una foto de alguien quieto o que saluda: a quien justo pestañea lo deja con los ojos abiertos, o su retrato quedaría dormido para siempre. */
export const sinPestanear = (p: Postura): void => void (p.ojos = 0);

/**
 * La postura de alguien en la hora `t`, en segundos. `s` es suyo, de 0 a 1, y `ladea` cuánto inclina la cabeza por costumbre. Con
 * `avance`, de 0 a 1, `tira` y `pega` se hacen una sola vez. Sin decirlo, se repiten. `ala`, de 0 a 1, es cuánto sobresale lo que
 * lleva en la cabeza: los brazos que suben lo esquivan. Con `abraza`, `sostiene` abre las manos lo que mide esa cosa.
 */
export function postura(pose: Pose, t: number, s: number, ladea = 0, avance?: number, ala = 0, abraza?: Abrazo): Postura {
  const f = s * 40, respira = sen(t * 1.9 + f), parpadeo = 2.6 + 2.2 * s, cierra = (t + f) % parpadeo < 0.14;
  const p: Postura = {
    y: 0, estira: 1, respira, cuerpo: [0, 0, 0.018 * sen(t * 0.8 + f)], pecho: [0, 0.04 * sen(t * 0.6 + f), 0],
    cabeza: [0.03 * sen(t * 0.9 + f * 2), 0.07 * sen(t * 0.53 + f), ladea + 0.03 * sen(t * 0.7 + f)],
    brazos: [{ ...QUIETO, mano: [10.6, 13.7 + 0.2 * respira, 1.4] }, { ...QUIETO, mano: [10.6, 13.7 + 0.2 * respira, 1.4 + 0.3 * sen(t + f)] }],
    piernas: [PARADA, PARADA], ojos: cierra ? 1 : 0, boca: 0, puno: [0, 0], alza: 0,
  };
  if (pose === "saluda") {
    const w = sen(t * 8 + f);
    p.brazos = [{ mano: [19.6 + 1.4 * w, 35.6 - 0.5 * Math.abs(w), 6.5], codo: [0.6, -1, -0.2], dedos: [0.16 + 0.42 * w, 1, 0.05], palma: [0, 0, 1] }, p.brazos[1]];
    p.boca = 1;
    p.cabeza = [-0.04, 0.05, -0.1 + 0.03 * w];
    p.cuerpo = [0, 0, -0.03 + 0.012 * w];
    p.estira = 1 + 0.008 * sen(t * 16 + f * 2);
  } else if (pose === "festeja" || pose === "gana") {
    const fase = (t * (pose === "gana" ? 1.1 : 1.55) + f) % 1, aire = pose === "gana" ? 0 : Math.max(0, sen(fase * Math.PI * 1.35)), pisa = pose === "gana" ? 0.5 + 0.5 * sen(t * 6 + f) : suave(0.74, 0.9, fase) * suave(1, 0.9, fase);
    p.y = 6.5 * aire;
    p.estira = 1 + 0.05 * aire - 0.09 * pisa * (pose === "gana" ? 0.25 : 1);
    p.ojos = 2;
    p.boca = 2;
    if (pose === "gana") {
      // El premio en alto con una mano, al costado de la cabeza, como un trofeo, y el otro puño arriba. Con el peso de ese lado, el cuerpo se
      // inclina para el otro. A quien lleva un ala ancha el premio le pasa por adelante.
      const w = sen(t * 3 + f), h = 0.5 + 0.5 * sen(t * 6 + f);
      p.alza = 1;
      p.brazos = [
        { mano: [23.6 - 0.8 * ala, 40.2 + 0.7 * h, 4 + 5 * ala], tira: 0.97, codo: [1, -0.7, -0.2], dedos: [0.75, 0.62, 0.2], palma: [-0.6, 0.78, 0] },
        { mano: [19.8 + 2 * ala, 38.6 + 1.6 * h, 3.4], tira: 0.93, codo: [1, -0.5, -0.2], dedos: [0.1, 1, 0.1], palma: [-0.2, 0, 1] },
      ];
      p.puno = [0.25, 1];
      p.cabeza = [-0.07, 0.08 + 0.04 * w, 0.07];
      p.cuerpo = [0, 0, 0.055 + 0.02 * w];
      p.piernas = [[[0.16, -1, 0.05], [0.12, -1, 0]], [[0.16, -1, -0.05], [0.12, -1, 0]]];
    } else {
      const w = sen(t * 11 + f), alto = 40.5 - 3 * ala + 2.2 * aire;
      p.brazos = [{ mano: [21.4 + 2 * ala + 0.7 * w, alto, 2], tira: 0.93, codo: [1, -0.4, -0.2], dedos: [0.35 + 0.15 * w, 1, 0], palma: [0, 0, 1] }, { mano: [21.4 + 2 * ala - 0.7 * w, alto + 0.6 * w, 2], tira: 0.93, codo: [1, -0.4, -0.2], dedos: [0.35 - 0.15 * w, 1, 0], palma: [0, 0, 1] }];
      p.cabeza = [-0.1, 0.05 * w, ladea + 0.08 * sen(t * 4.9 + f)];
      p.piernas = [[[0.24 * aire, -1, 0.5 * aire], [0.1 * aire, -1, -0.35 * aire]], [[0.26 * aire, -1, -0.1 * aire], [0.1 * aire, -1, -0.8 * aire]]];
    }
  } else if (pose === "aplaude") {
    const abre = 0.5 + 0.5 * sen(t * 13 + f), b: Brazo = { mano: [3 + 3 * abre, 22 + 0.7 * abre, 13 - 0.8 * abre], codo: [1, -0.55, -0.2], dedos: [-0.35 + 0.6 * abre, 0.85, 0.5], palma: [-1, 0, 0.15 * abre] };
    p.brazos = [b, b];
    p.boca = 1;
    p.estira = 1 + 0.012 * sen(t * 13 + f);
    p.cabeza = [0.02, 0.06 * sen(t * 1.3 + f), ladea + 0.05 * sen(t * 2.1 + f)];
  } else if (pose === "senala") {
    p.brazos = [{ mano: [17.2, 33 + 0.4 * sen(t * 3 + f), 7.6], codo: [0.4, -1, 0], dedos: [0.78, 0.5, 0.42], palma: [0.3, -1, 0.2] }, { mano: [11.4, 15.4, 2.6], codo: [1, 0.1, -0.7], dedos: [-0.75, -0.55, 0.35], palma: [-0.7, 0, -0.7] }];
    p.apunta = true;
    p.boca = 1;
    p.cabeza = [-0.1, 0.34, -0.06];
    p.pecho = [0, 0.16, -0.03];
  } else if (pose === "sostiene") {
    const b: Brazo = { mano: [abraza ? abraza.medio + 3.8 : 5.4, (abraza ? 13.4 : 17.4) + 0.3 * respira, 11.4], codo: [1, -0.6, -0.4], dedos: [-0.55, 0.35, 0.75], palma: [-0.55, 0.85, 0] };
    p.brazos = [b, b];
    p.boca = 1;
    p.cabeza = [0.13, 0.05 * sen(t * 0.7 + f), ladea * 0.6];
  } else if (pose === "sentado") {
    const b: Brazo = { mano: [6.6, 14.8, 8.2], codo: [1, -0.1, -0.8], dedos: [-0.3, -0.5, 0.85], palma: [-0.1, -0.9, -0.3] }, w = 0.16 * sen(t * 2.4 + f);
    p.brazos = [b, b];
    p.piernas = [[[0.12, -0.12, 1], [0, -1, 0.12 + w]], [[0.12, -0.12, 1], [0, -1, 0.12 - w]]];
    p.pecho = [0.02, 0.05 * sen(t * 0.6 + f), 0];
  } else if (pose === "monta") {
    const paso = sen(t * 9 + f), b: Brazo = { mano: [3.4, 19.6 + 0.5 * paso, 11.6], codo: [1, -0.2, -0.3], dedos: [-0.35, 0.1, 0.9], palma: [-0.4, -0.9, 0] };
    p.brazos = [b, b];
    p.y = 0.9 * Math.abs(paso);
    // Las piernas van abiertas y apoyadas en el lomo, que es más ancho que quien monta: colgando se le metían adentro.
    p.piernas = [[[1, -0.14, 0.5], [0.8, -0.56, 0.34 + 0.1 * paso]], [[1, -0.14, 0.5], [0.8, -0.56, 0.34 - 0.1 * paso]]];
    p.pecho = [0.07 + 0.03 * paso, 0, 0];
    p.cabeza = [-0.06 - 0.03 * paso, 0.06 * sen(t + f), ladea * 0.6];
    p.ojos = p.boca = 2;
    p.puno = [0.8, 0.8];
  } else if (pose === "alienta") {
    // Un puño que sube y baja. No es un festejo: todavía no ganó nadie.
    const w = sen(t * 7 + f), otra = sen(t * 3.5 + f);
    p.brazos = [{ mano: [18.4 + 2 * ala, 36 + 3.4 * w, 5], tira: 0.93, codo: [1, -0.5, -0.2], dedos: [0.1, 1, 0.1], palma: [-0.2, 0, 1] }, { mano: [8.8, 21.4 - 0.8 * w, 9.4], codo: [1, -0.5, -0.5], dedos: [-0.4, 0.8, 0.45], palma: [-0.8, -0.2, 0.3] }];
    p.puno = [1, 1];
    p.boca = 2;
    p.y = 0.8 * Math.max(0, w);
    p.estira = 1 + 0.012 * w;
    p.cuerpo = [0, 0, 0.03 * otra];
    p.cabeza = [-0.07 + 0.03 * w, 0.05 * otra, ladea + 0.04 * otra];
  } else if (pose === "lamenta") {
    // Las dos manos en la cara y un no despacio.
    const no = sen(t * 2.6 + f), b: Brazo = { mano: [11.2, 33.6, 13], fija: 1, tira: 0.78, codo: [0.35, -1, 0.75], dedos: [-0.1, 1, -0.12], palma: [-0.72, 0, -0.7] };
    p.brazos = [b, b];
    p.ojos = 1;
    p.boca = 3;
    p.cabeza = [0.1, 0.07 * no, 0.05 * no];
    p.pecho = [0.06, 0.06 * no, 0];
  } else if (pose === "corre") {
    const w = t * 10.5 + f, pata = (l: number): Pierna => { const a = 0.95 * sen(w) * l, atras = Math.max(0, -Math.cos(w) * l); return [[0, -1, a], [0, -1, 0.35 * Math.min(0, a) - 1.25 * atras]]; }, va = 0.5 * sen(w);
    p.piernas = [pata(1), pata(-1)];
    p.y = apoya(p.piernas) + 1.5 * Math.abs(Math.cos(w));
    p.brazos = [-1, 1].map((l): Brazo => ({ mano: [10.4, 20.5 + 3 * Math.max(0, va * l) * 2, 3 + 13 * va * l], codo: [0.6, -0.2, -1], dedos: [-0.35, 0.35, 1], palma: [-1, 0, -0.2] })) as unknown as Postura["brazos"];
    p.puno = [0.9, 0.9];
    p.pecho = [0.13, 0.22 * va, 0];
    p.cabeza = [-0.12, -0.12 * va, ladea * 0.5 + 0.03 * sen(w)];
    p.boca = 1;
  } else if (pose === "junta") {
    // Agachado, con las dos manos cerca del piso, juntando.
    const w = sen(t * 6 + f), b = (l: number): Brazo => ({ mano: [8.4 - 1.6 * w * l, 9.4 + 1.5 * Math.max(0, w * l), 14.6 + 1.6 * w * l], codo: [1, 0.2, 0], dedos: [-0.35, -0.75, 0.7], palma: [-0.75, -0.3, -0.5] });
    p.piernas = [[[0.62, -0.32, 0.72], [0.12, -1, -0.5]], [[0.62, -0.32, 0.72], [0.12, -1, -0.5]]];
    p.y = apoya(p.piernas);
    p.pecho = [0.34, 0.1 * w, 0];
    p.cabeza = [-0.12, 0.1 * sen(t * 2.3 + f), ladea * 0.5];
    p.brazos = [b(1), b(-1)];
    p.puno = [0.35 + 0.35 * w, 0.35 - 0.35 * w];
    p.boca = 1;
  } else if (pose === "tira") {
    // Lleva la mano atrás, la trae y la abre adelante.
    const k = avance ?? (t / GESTO + s) % 1, alza = pasa(k, [0, 0], [0.3, 1], [0.5, 2], [0.68, 3], [1, 0]), en = (...v: [number, number, number, number]): number => v[Math.floor(alza) % 4]! + (v[Math.floor(alza + 1) % 4]! - v[Math.floor(alza) % 4]!) * (alza % 1);
    p.brazos = [{ mano: k > 0.68 ? [pasa(k, [0.68, 9.4], [1, 10.4]), pasa(k, [0.68, 23], [1, 21.5]), pasa(k, [0.68, 16.4], [1, 10.4])] : [en(10.4, 17, 15, 9.4), en(21.5, 32, 34.5, 23), en(10.4, -7.5, 14, 16.4)], codo: [1, -0.4, -0.7], dedos: [0, pasa(k, [0, 0.35], [0.3, 1], [0.5, 0.5], [0.68, -0.25], [1, 0.35]), pasa(k, [0, 0.9], [0.3, -0.2], [0.5, 1], [1, 0.9])], palma: [-0.5, -0.8, 0.2] }, { mano: [12.8, 19.6, pasa(k, [0, 3], [0.3, 10], [0.55, -2], [1, 3])], codo: [1, 0, -0.6], dedos: [0.3, -0.6, 0.6], palma: [-0.3, -1, 0] }];
    p.puno = [pasa(k, [0, 0.9], [SUELTA - 0.04, 0.9], [SUELTA + 0.03, 0], [0.8, 0], [1, 0.9]), 0];
    p.pecho = [pasa(k, [0, 0.03], [0.3, -0.12], [0.6, 0.24], [1, 0.03]), pasa(k, [0, 0], [0.3, -0.5], [0.58, 0.32], [1, 0]), 0];
    p.cabeza = [0, pasa(k, [0, 0], [0.3, 0.42], [0.58, -0.26], [1, 0]), ladea * 0.4];
    p.boca = 1;
  } else if (pose === "pega") {
    // Las dos manos en el palo, que viene de un costado y barre hacia adelante sin pasar por la cabeza. El palo sigue al pulgar.
    const k = avance ?? (t / GESTO + s) % 1, por = (...v: [number, number, number, number]): number => pasa(k, [0, v[0]], [0.28, v[1]], [GOLPE, v[2]], [0.7, v[3]], [1, v[0]]);
    const palo = unidad([por(0.45, 1, 0.12, -0.75), por(0.75, 0.6, 0.38, 0.3), por(0.6, -0.35, 1, 0.6)]), puno: P3 = [por(8, 11.4, 5.4, 1.5), por(23.5, 27, 25.5, 24.5), por(11.6, 8.4, 14, 12.6)];
    const agarra = (baja: number, hacia: P3): Brazo => ({ mano: [puno[0] - baja * palo[0], puno[1] - baja * palo[1], puno[2] - baja * palo[2]], fija: 1, codo: [1, -0.8, -0.3], dedos: hacia, palma: [hacia[1] * palo[2] - hacia[2] * palo[1], hacia[2] * palo[0] - hacia[0] * palo[2], hacia[0] * palo[1] - hacia[1] * palo[0]] });
    const uno = agarra(0, [-0.75, 0.1, 0.65]), otro = agarra(3.8, [0.75, 0.1, 0.65]), alOtro = ([x, y, z]: P3): P3 => [-x, y, z];
    // El segundo brazo se dice como si fuera el de +x, así que todo lo suyo va dado vuelta.
    p.brazos = [uno, { mano: alOtro([otro.mano[0] - 3.4, otro.mano[1], otro.mano[2] - 2]), fija: 1, codo: [1, -0.8, -0.3], dedos: [-0.75, 0.1, 0.65], palma: [-0.2, -0.9, 0.2] }];
    p.puno = [1, 1];
    p.pecho = [pasa(k, [0, 0], [0.28, -0.1], [GOLPE, 0.2], [1, 0]), pasa(k, [0, 0], [0.28, -0.3], [GOLPE, 0.25], [1, 0]), 0];
    p.cabeza = [0, -0.6 * p.pecho[1], ladea * 0.4];
    p.boca = 1;
  } else if (pose === "bosteza") {
    // Se tapa con una mano y estira la otra. Sola, cada cinco segundos.
    const k = avance ?? Math.min(1, ((t / 5 + s) % 1) * 1.7), q = pasa(k, [0, 0], [0.3, 1], [0.72, 1], [1, 0]), tiembla = 0.4 * sen(t * 17 + f);
    if (q > 0) return entrePosturas(p, {
      ...p, estira: 1.035, ojos: 1, boca: 4, puno: [0, 0.85], pecho: [-0.1, 0.05, 0], cabeza: [-0.17, 0, 0.09],
      brazos: [{ mano: [9.6, 29.4, 16.8], fija: 1, codo: [1, -0.8, 0], dedos: [-0.62, 0.8, 0], palma: [0, 0, -1] }, { mano: [22.6, 41 + tiembla, -2], tira: 0.95, codo: [1, -0.3, -0.4], dedos: [0.35, 1, 0], palma: [0, 0, 1] }],
    }, q);
  } else if (pose === "cabecea") {
    // La cabeza se cae de a poco y vuelve de golpe.
    const x = (t / 3.6 + s) % 1, cae = x < 0.8 ? (x / 0.8) ** 1.7 : pasa(x, [0.8, 1], [0.87, -0.12], [1, 0]);
    p.cabeza = [0.06 + 0.3 * cae, 0.04, 0.42 * cae * (s < 0.5 ? 1 : -1)];
    p.pecho = [0.03 + 0.07 * cae, 0, 0];
    p.ojos = cae > 0.3 ? 1 : 0;
    p.boca = 5;
  } else if (pose === "duerme") {
    // De costado y hecho un ovillo. La cabeza se levanta un poco, para que el gorro no se hunda.
    const hondo = sen(t * 1.15 + f), pata: Pierna = [[0.02, -0.42, 0.9], [0, -0.55, -0.83]];
    p.cuerpo = [0, 0, 0.09 - Math.PI / 2];
    p.y = 11.6;
    p.respira = 2.2 * hondo;
    p.piernas = [pata, [[-0.04, -0.62, 0.78], [0, -0.7, -0.7]]];
    p.pecho = [0.12, 0, 0.05];
    p.cabeza = [0.1 + 0.012 * hondo, 0, 0.16 + 0.42 * ala];
    p.brazos = [{ mano: [11.4, 29, 13.6], codo: [0.6, -1, 0.3], dedos: [-0.5, 0.85, -0.1], palma: [-0.75, -0.3, -0.5] }, { mano: [-7.4, 28, 15.4], codo: [1, -0.7, 0.2], dedos: [0.2, 1, -0.1], palma: [-0.8, 0, -0.6] }];
    p.ojos = 1;
    p.boca = 5;
  } else if (pose === "ataja") {
    // Se estira, lo agarra en el aire y se lo lleva al pecho.
    const k = avance ?? (t / GESTO + s) % 1, sube = pasa(k, [0, 0], [0.4, 1], [0.53, 1], [0.84, 0]), al = (a: number, b: number): number => a + (b - a) * sube, b: Brazo = { mano: [pasa(k, [0, 6], [0.4, 9], [ATRAPA, 6], [1, 5]), al(20.4, 40), al(11.6, 16 + 2 * ala)], tira: 0.9, codo: [1, -0.25, 0.4], dedos: [al(-0.5, -0.12), al(0.5, 1), al(0.7, 0.15)], palma: [-1, al(0.4, 0), 0.1] };
    p.brazos = [b, b];
    p.puno = [pasa(k, [0.42, 0], [ATRAPA, 0.4]), pasa(k, [0.42, 0], [ATRAPA, 0.4])];
    p.y = 7 * pasa(k, [0.26, 0], [0.46, 1], [0.68, 0]);
    p.estira = 1 - 0.07 * pasa(k, [0.1, 0], [0.24, 1], [0.32, 0]) + 0.05 * sube - 0.05 * pasa(k, [0.66, 0], [0.74, 1], [0.86, 0]);
    p.cabeza = [0.08 - 0.3 * sube, 0, ladea * 0.5];
    p.ojos = k > ATRAPA ? 2 : 0;
    p.boca = k > ATRAPA ? 2 : 5;
  } else if (pose === "espia") {
    // Con dos dedos, delante de un ojo. Los dos ojos van cerrados: el que mira queda detrás de lo que sostiene.
    p.brazos = [{ mano: [10.4, 39 + 0.3 * respira, 16.6], fija: 1, codo: [1, -0.9, -0.1], dedos: [-0.62, 0.78, 0.05], palma: [-0.6, -0.45, -0.65] }, { mano: [11.6, 16, 1], codo: [1, 0.1, -0.7], dedos: [-0.75, -0.55, 0.35], palma: [-0.7, 0, -0.7] }];
    p.puno = [0.42, 0];
    p.ojos = p.boca = 1;
    p.cabeza = [-0.16, 0.05 * sen(t * 0.7 + f), -0.09];
    p.pecho = [-0.05, 0, 0];
  } else if (pose === "cuelga") {
    // Agarrado de algo que baja del cielo, con el cuerpo y las piernas que se hamacan atrás.
    const w = sen(t * 2.2 + f), va = sen(t * 2.2 + f - 0.9), b = (y: number): Brazo => ({ mano: [2.2, y, 9.5 + 6.5 * ala], fija: 1, libre: true, tira: 0.68 - 0.1 * ala, codo: [1, 0, 0.2 + 0.5 * ala], dedos: [-0.35, 0.9, 0.2], palma: [-0.8, -0.3, -0.4] });
    p.brazos = [b(64.4), b(60.8)];
    p.puno = [1, 1];
    p.cuerpo = [0.05 * va, 0, 0.09 * w];
    p.piernas = [1, -1].map((l): Pierna => [[0.1, -1, 0.3 + 0.18 * va * l], [0.05, -1, -0.3 + 0.24 * va * l]]) as unknown as Postura["piernas"];
    p.cabeza = [0.02, 0.08 * va, -0.1 * w];
    p.boca = 1;
  }
  return p;
}

const PIVOTES: Readonly<Record<number, P3>> = { [HUESO.cadera]: [0, 12, 0], [HUESO.torso]: [0, 14, 0], [HUESO.cabeza]: [0, 31, 0], [HUESO.pelo]: [0, 41, -2], [HUESO.cuelga]: [0, 27, 5] };
/** A qué altura se doblan los dedos. */
const NUDILLOS = 9.3;
const A = Array.from({ length: HUESOS }, () => new Matrix4()), giro = new Matrix4(), ida = new Matrix4(), alaCabeza = new Matrix4();
const v = (p: P3 = [0, 0, 0]): Vector3 => new Vector3(...p);

/** Un hueso gira alrededor de su pivote y sigue a su padre. */
function ata(hueso: number, padre: Matrix4, pivote: P3, corre: P3 = [0, 0, 0]): void {
  // Una sola multiplicación por hueso: esto corre veintiocho veces por persona en cada cuadro.
  const g = giro.elements, [x, y, z] = pivote;
  giro.setPosition(x + corre[0] - g[0]! * x - g[4]! * y - g[8]! * z, y + corre[1] - g[1]! * x - g[5]! * y - g[9]! * z, z + corre[2] - g[2]! * x - g[6]! * y - g[10]! * z);
  A[hueso]!.multiplyMatrices(padre, giro);
}
const enGrados = ([x, y, z]: P3): Matrix4 => giro.makeRotationX(x).premultiply(ida.makeRotationY(y)).premultiply(ida.makeRotationZ(z));
/** Los ejes de un tramo que en reposo cuelga hacia abajo: ahora va hacia `hacia`, y `x` dice cómo está girado. */
function ejes(hacia: Vector3, x: Vector3, largo = 1): void {
  const Y = hacia.clone().normalize().negate(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize();
  giro.makeBasis(X, Y.clone().multiplyScalar(largo), X.clone().cross(Y));
}

/** Un brazo, del hombro a la mano. Devuelve cuánto se tiene que recoger el pelo que cuelga de ese lado. */
function brazo(b: Brazo, l: 1 | -1, cabezal?: Cabezal): number {
  const h = l > 0 ? 0 : 3, esp = ([x, y, z]: P3): P3 => [x * l, y, z], S = v(esp(HOMBRO)), W = v(esp(b.mano)), dedos = v(esp(b.dedos ?? DEDOS));
  // El hombro acompaña a la mano que sube.
  const alza = 1.6 * suave(24, 44, b.mano[1]);
  S.y += alza;
  const d = W.clone().sub(S), total = HOMBRO[1] - MUNECA[1], tira = b.tira ?? RECTO;
  // La mano llega hasta donde da el brazo.
  if (!b.libre && d.length() > total * tira * LARGO) W.copy(S).add(d.setLength(total * tira * LARGO));
  const lejos = d.length() || 1, k = Math.max(1, lejos / (total * tira)), a = (HOMBRO[1] - CODO[1]) * k, c = (CODO[1] - MUNECA[1]) * k;
  d.divideScalar(lejos);
  const guia = v(esp(b.codo)), polo = guia.addScaledVector(d, -guia.dot(d)).normalize(), cerca = (a * a - c * c + lejos * lejos) / (2 * lejos);
  const E = S.clone().addScaledVector(d, cerca).addScaledVector(polo, Math.sqrt(Math.max(0, a * a - cerca * cerca))), x = d.clone().cross(polo);
  const recoge = cabezal ? rodear(cabezal, S, E, W, dedos.normalize(), alaCabeza, b.fija ?? 0) : 0, alCodo = E.clone().sub(S), alPuno = W.clone().sub(E);
  // Cada tramo se escribe directo en el espacio del pecho: así ninguno arrastra el estiramiento del anterior.
  const pecho = A[HUESO.torso]!;
  ejes(alCodo, x, alCodo.length() / (HOMBRO[1] - CODO[1]));
  ata(HUESO.brazo + h, pecho, esp(HOMBRO), [0, alza, 0]);
  const pone = (hueso: number, pivote: P3, donde: Vector3): void => ata(hueso, pecho, pivote, [donde.x - pivote[0], donde.y - pivote[1], donde.z - pivote[2]]);
  ejes(alPuno, x, alPuno.length() / (CODO[1] - MUNECA[1]));
  pone(HUESO.codo + h, esp(CODO), E);
  ejes(dedos, v(esp(b.palma ?? PALMA)).multiplyScalar(-l));
  pone(HUESO.mano + h, esp(MUNECA), W);
  return recoge;
}

function pierna([muslo, canilla]: Pierna, l: 1 | -1): void {
  const h = l > 0 ? 0 : 2, esp = ([x, y, z]: P3): P3 => [x * l, y, z], cadera = A[HUESO.cadera]!, x = v([1, 0, 0]);
  const rodilla = v(esp(muslo)).normalize().multiplyScalar(INGLE[1] - RODILLA[1]);
  ejes(rodilla, x);
  ata(HUESO.pierna + h, cadera, esp(INGLE));
  ejes(v(esp(canilla)), x);
  ata(HUESO.pie + h, cadera, esp(RODILLA), [rodilla.x, rodilla.y + INGLE[1] - RODILLA[1], rodilla.z]);
}

/**
 * Cuánto sube el ruedo de una pollera para que las piernas y los zapatos queden adentro: al sentarse, al correr y al montar se junta en
 * la falda. Mira la rodilla, la punta y el talón de cada pierna, y los sube solo cuando se acercan al ruedo.
 */
function vuelo(y: number, piernas: Postura["piernas"]): number {
  let alto = tope(0.2 * y, 0, 1.2);
  for (const [muslo, canilla] of piernas) {
    const m = unidad([...muslo]), c = unidad([...canilla]), largo = INGLE[1] - RODILLA[1], x = INGLE[0] + largo * m[0], y = INGLE[1] + largo * m[1], z = largo * m[2];
    for (const [baja, sale] of [[0, 3], [3.4, 6], [3, -3.4], [0, -3]] as const) {
      const X = x + baja * c[0], Y = y + baja * c[1] + sale * c[2], Z = z + baja * c[2] - sale * c[1], cerca = Math.hypot((Math.abs(X) + 2.6) / RUEDO[1], Z / RUEDO[2]);
      alto = Math.max(alto, (Y + 1 - RUEDO[0]) * suave(0.72, 0.95, cerca));
    }
  }
  return tope(alto, 0, 4.6);
}

/** Con pollera no se abre tanto la pierna: de una muy abierta, como al montar, la canilla cae derecha y queda debajo de la tela. */
function enLaPollera([muslo, canilla]: Pierna): Pierna {
  const k = suave(0.81, 0.87, unidad([...muslo])[0]), a = (de: number, x: number): number => de + (x - de) * k;
  return [[muslo[0], a(muslo[1], -0.42), a(muslo[2], 0.62)], [a(canilla[0], 0.16), a(canilla[1], -1), a(canilla[2], canilla[2] - 0.46)]];
}

/** Lo que lleva puesto y cambia cómo se mueve: cuánto ocupan su cabeza y su pelo, y si va con pollera. */
export interface Puesto {
  readonly cabezal?: Cabezal;
  readonly pollera?: boolean;
}

/**
 * Escribe los huesos de una postura en `salida`, desde `desde`: tres filas de cuatro números por hueso. Quien mira hacia el otro lado (`espejo`) hace todo con la otra mano. Los juegos de ojos y de boca que no van se escriben en
 * cero, y así no se dibujan: `cara` dice en qué hueso está cada uno.
 */
export function ponerHuesos(p: Postura, espejo: boolean, cara: { readonly ojos: readonly number[]; readonly bocas: readonly number[] }, salida: Float32Array, desde: number, { cabezal, pollera }: Puesto = {}): void {
  const piernas = pollera ? ([enLaPollera(p.piernas[0]), enLaPollera(p.piernas[1])] as const) : p.piernas;
  const ancho = 1 / Math.sqrt(p.estira);
  A[HUESO.raiz]!.makeTranslation(0, p.y, 0).multiply(enGrados(p.cuerpo)).multiply(ida.makeScale(ancho, p.estira, ancho));
  giro.identity();
  ata(HUESO.cadera, A[HUESO.raiz]!, PIVOTES[HUESO.cadera]!);
  enGrados(p.pecho).multiply(ida.makeScale(1 + 0.012 * p.respira, 1 + 0.006 * p.respira, 1 + 0.02 * p.respira));
  ata(HUESO.torso, A[HUESO.cadera]!, PIVOTES[HUESO.torso]!);
  enGrados(p.cabeza);
  ata(HUESO.cabeza, A[HUESO.torso]!, PIVOTES[HUESO.cabeza]!, [0, 0.25 * p.respira, 0]);
  alaCabeza.copy(giro).invert();
  const [uno, otro] = [brazo(p.brazos[0], 1, cabezal), brazo(p.brazos[1], -1, cabezal)];
  // Lo que cuelga se queda un poco atrás de lo que se mueve, y se recoge del lado del hombro que sube.
  enGrados([p.cabeza[0] * -0.5 + p.y * 0.012, 0, p.cabeza[2] * -0.6 - tope(p.cuerpo[2], -0.3, 0.3)]).multiply(ida.set(1, 0, 0, 0, (uno - otro) / 27, 1 - (uno + otro) / 31, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
  // Con una mano en la cara, además, queda detrás del brazo.
  ata(HUESO.pelo, A[HUESO.cabeza]!, PIVOTES[HUESO.pelo]!, [0, 0, -2.6 * Math.max(...p.brazos.map((b) => b.fija ?? 0))]);
  if (pollera) {
    giro.makeTranslation(0, 0, 0);
    ata(HUESO.cuelga, A[HUESO.cadera]!, PIVOTES[HUESO.cadera]!, [0, vuelo(p.y, piernas), 0]);
  } else {
    enGrados([-p.pecho[0] - p.y * 0.02, 0, tope(-p.cuerpo[2] * 1.5, -0.3, 0.3)]);
    ata(HUESO.cuelga, A[HUESO.torso]!, PIVOTES[HUESO.cuelga]!);
  }
  pierna(piernas[0], 1);
  pierna(piernas[1], -1);
  A[HUESO.dedo]!.copy(A[HUESO.mano]!);
  LADOS.forEach((l, k) => {
    giro.makeRotationZ(-2.05 * l * p.puno[k]!);
    ata(HUESO.dedos + k, A[HUESO.mano + 3 * k]!, [MUNECA[0] * l, NUDILLOS, 0]);
  });
  for (let i = HUESO.ojos; i <= HUESO.bocaChica; i++) A[i]!.copy(A[HUESO.cabeza]!);
  const visible = (i: number): boolean => (i === HUESO.dedo ? !!p.apunta : i === HUESO.mano || i === HUESO.dedos ? !p.apunta : i < HUESO.ojos || i > HUESO.bocaChica || i === cara.ojos[p.ojos] || i === cara.bocas[p.boca]);
  for (let i = 0; i < HUESOS; i++) {
    const m = A[i]!.elements, d = desde + i * 12, k = visible(i) ? 1 : 0;
    // En el espejo cambia de signo lo que cruza de x a otro eje.
    for (let f = 0; f < 3; f++) for (let c = 0; c < 4; c++) salida[d + f * 4 + c] = m[c * 4 + f]! * (espejo && !f !== !c ? -k : k);
  }
}

/** La misma postura con lo de cada mano en la otra. */
export function conLaOtra(p: Postura): Postura {
  const { brazos: [a, b], puno: [c, d], cuerpo: [x, y, z], cabeza: [i, j, l] } = p;
  return { ...p, brazos: [b, a], puno: [d, c], cuerpo: [x, -y, -z], cabeza: [i, -j, -l], alza: -p.alza };
}

/** Una postura a mitad de camino entre dos: `k` va de 0 a 1. La cara cambia a la mitad. */
export function entrePosturas(a: Postura, b: Postura, k: number): Postura {
  const e = suave(0, 1, tope(k)), mezcla = (x: unknown, y: unknown): unknown => (typeof x === "number" && typeof y === "number" ? x + (y - x) * e : Array.isArray(x) && Array.isArray(y) ? x.map((q, i) => mezcla(q, y[i])) : (e < 0.5 ? x : y));
  const brazo = (i: 0 | 1): Brazo => {
    const [p, q] = [a.brazos[i], b.brazos[i]], de = unidad([...(p.dedos ?? DEDOS)]), dedos = mezcla(de, unidad([...(q.dedos ?? DEDOS)])) as P3;
    // Una mano que se da vuelta pasa por adelante, y no por adentro de sí misma.
    dedos[2] += 2.4 * e * (1 - e) * (1 - (q.dedos ?? DEDOS).reduce((s, x, k) => s + x * de[k]!, 0));
    return { mano: mezcla(p.mano, q.mano) as P3, codo: mezcla(p.codo, q.codo) as P3, dedos, palma: mezcla(p.palma ?? PALMA, q.palma ?? PALMA) as P3, tira: mezcla(p.tira ?? RECTO, q.tira ?? RECTO) as number, fija: mezcla(p.fija ?? 0, q.fija ?? 0) as number, libre: p.libre || q.libre };
  };
  const cara = e < 0.5 ? a : b;
  return {
    ...cara, y: mezcla(a.y, b.y) as number, estira: mezcla(a.estira, b.estira) as number, respira: mezcla(a.respira, b.respira) as number, alza: mezcla(a.alza, b.alza) as number, cuerpo: mezcla(a.cuerpo, b.cuerpo) as P3, pecho: mezcla(a.pecho, b.pecho) as P3,
    cabeza: mezcla(a.cabeza, b.cabeza) as P3, brazos: [brazo(0), brazo(1)], piernas: mezcla(a.piernas, b.piernas) as Postura["piernas"], puno: mezcla(a.puno, b.puno) as Postura["puno"],
  };
}
