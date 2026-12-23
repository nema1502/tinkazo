import { ATRAPA, type Pose } from "../gente/poses";
import { hash } from "../ids";

/**
 * Los pasos de la fiesta, sin dibujar nada: dónde está cada quien, qué hace y desde dónde mira la cámara a los `tau` segundos del
 * golpe. Todo es función de la hora. Se mide en las unidades del muñeco (56 de alto), con el cero en el medio de la tarima y la
 * cámara hacia +z.
 */

/** Los momentos de quien ganó, en segundos desde el golpe. El oro y el premio, cuando los tiene la escena en cuadritos (`MOMENTOS`). */
export const PASOS = { corre: 0.04, salta: 0.6, cae: 0.92, oro: 0.94, ataja: 1.3, alza: 1.36, baila: 1.62 } as const;
/** Cuánto dura el gesto de atajar, y cuándo empieza, para tenerlo justo en `ataja`. */
const GESTO = 0.74, EMPIEZA = PASOS.ataja - GESTO * ATRAPA;
/** En qué parte de ese gesto ya lo tiene y todavía no lo bajó al pecho. */
const ARRIBA = 0.55;
/** Lo que mide alguien, y el lente de la cámara de la fiesta. */
export const ALTO_DE_ALGUIEN = 56, FOV = (30 * Math.PI) / 180;
/** Cada cuánto salta y gira a un lado y al otro, desde la primera vez, y cuánto le lleva. Nunca da la espalda: es cuando le sacan la foto. */
const VUELTA = { desde: 4.2, cada: 7.5, dura: 0.9 } as const;
/** Cuánto sube en ese salto: con el premio en alto sigue entrando en la pantalla. */
const SALTITO = 7;

const tope = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x));
const va = (t: number, a: number, b: number): number => tope((t - a) / (b - a));
export const suave = (x: number): number => x * x * (3 - 2 * x);
const entre = (a: number, b: number, k: number): number => a + (b - a) * k;

export interface Lugar {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface Paso extends Lugar {
  giro: number;
  pose: Pose;
  desde?: Pose;
  k?: number;
  avance?: number;
  oro: boolean;
  /** Cuánto le falta caer al premio, de 1 a 0, y cuánto gira. Con cero ya lo tiene. */
  premio: number;
  vuelta: number;
}

/** Quien ganó: corre desde `de`, salta a su podio en `a`, se pone de oro, ataja su premio y baila. `tarde`, cuánto después que el primero. */
export function pasoDeQuienGana(tau: number, de: Lugar & { readonly giro: number }, a: Lugar, tarde = 0): Paso {
  const t = tau - tarde, hacia = Math.atan2(a.x - de.x, a.z - de.z), lejos = Math.hypot(a.x - de.x, a.z - de.z);
  const oro = t >= PASOS.oro, premio = 1 - va(t, PASOS.oro - 0.24, PASOS.ataja), vuelta = premio * 9;
  // Corre hasta el borde y salta desde ahí: el salto cubre siempre lo mismo.
  const borde = lejos > 1 ? Math.max(0, 1 - 40 / lejos) : 0, corre = borde * va(t, PASOS.corre, PASOS.salta), en = (k: number): { x: number; z: number } => ({ x: entre(de.x, a.x, k), z: entre(de.z, a.z, k) });
  if (t < PASOS.salta) return { ...en(corre), y: de.y, giro: lejos > 1 ? entre(de.giro, hacia, suave(va(t, 0, 0.16))) : de.giro, pose: lejos > 1 ? "corre" : "alienta", desde: "alienta", k: va(t, 0, 0.14), oro, premio, vuelta };
  if (t < PASOS.cae) {
    const k = va(t, PASOS.salta, PASOS.cae), alto = 26 + Math.max(0, a.y - de.y) * 0.4;
    return { ...en(entre(borde, 1, k)), y: entre(de.y, a.y, k) + alto * 4 * k * (1 - k), giro: entre(hacia, 0, suave(k)), pose: "festeja", desde: "corre", k: va(k, 0, 0.4), oro, premio, vuelta };
  }
  const base = { x: a.x, y: a.y, z: a.z, giro: 0, oro, premio, vuelta };
  if (t < PASOS.alza) return { ...base, pose: "ataja", desde: "festeja", k: va(t, PASOS.cae, PASOS.cae + 0.14), avance: tope((t - EMPIEZA) / GESTO, 0.12, ARRIBA) };
  // Lo levanta y baila: se hamaca, y cada tanto salta y se muestra a los dos lados, con el premio arriba.
  const entra = suave(va(t, PASOS.alza, PASOS.baila)), s = t - PASOS.baila, ciclo = s < VUELTA.desde ? -1 : (s - VUELTA.desde + tarde * 3) % VUELTA.cada, gira = ciclo >= 0 && ciclo < VUELTA.dura ? ciclo / VUELTA.dura : 0;
  return {
    // De los brazos con que lo atajó a los de levantarlo, sin bajarlo nunca: no le tapa la cara.
    ...base, ...(entra < 1 ? { pose: "ataja", desde: "gana", k: 1 - entra, avance: ARRIBA } as const : { pose: "gana" } as const),
    y: a.y + entra * 2.6 * Math.abs(Math.sin(s * 5.6)) * (gira ? 0 : 1) + SALTITO * 4 * gira * (1 - gira),
    giro: entra * 0.2 * Math.sin(s * 1.9) + 1.1 * Math.sin(Math.PI * 2 * gira) * Math.sin(Math.PI * gira),
  };
}

/** Los altos del podio, del primer lugar al último, y cuánto se separan. */
const ALTOS = [20, 13, 9, 6] as const;
export const SEPARA = 47;
/** Con pocos y a lo ancho hay más lugar para cada uno: su nombre entra más grande. */
export const separaDe = (n: number, retrato: boolean): number => (retrato || n > 6 ? SEPARA : n > 3 ? 56 : 68);
export interface Podio extends Lugar {
  readonly ancho: number;
}
/**
 * El podio de `n` personas: la primera al medio y más alta, y las demás a un lado y al otro. `porFila`, cuántas entran a lo ancho, y
 * `separa`, cuánto lugar tiene cada una. Quien gana solo y `sinTarima` pisa el piso de ese mundo.
 */
export function podiosDe(n: number, porFila = 8, separa: number = SEPARA, sinTarima = false): Podio[] {
  if (n <= 1) return [{ x: 0, y: sinTarima ? 0 : 11, z: 0, ancho: 62 }];
  return Array.from({ length: n }, (_, i) => {
    const f = Math.floor(i / porFila), enFila = Math.min(porFila, n - f * porFila), c = i % porFila;
    // Del medio hacia afuera: 0, 1 a la izquierda, 2 a la derecha. Con un número par, el medio queda entre los dos primeros.
    const lado = c === 0 ? 0 : (c % 2 ? -1 : 1) * Math.ceil(c / 2), corre = enFila % 2 ? 0 : 0.5;
    return { x: (lado + corre) * separa, y: (ALTOS[Math.min(i, ALTOS.length - 1)] ?? 6) + f * 34, z: -f * 46, ancho: 43 };
  });
}

/** Qué hace alguien de la fiesta. Cada uno cambia de gesto a su tiempo, y nunca todos a la vez. */
const GESTOS: readonly Pose[] = ["festeja", "aplaude", "festeja", "alienta", "saluda", "aplaude"];
export function gestoDe(i: number, tau: number): { pose: Pose; desde: Pose; k: number } {
  const dura = 2.3 + 1.9 * hash(i, 71), t = Math.max(0, tau) + dura * hash(i, 72), n = Math.floor(t / dura), cual = (q: number): Pose => GESTOS[Math.floor(hash(i * 31 + q, 73) * GESTOS.length) % GESTOS.length] as Pose;
  return { pose: cual(n), desde: n > 0 ? cual(n - 1) : "corre", k: tope(((t / dura) % 1) * dura / 0.35) };
}

/** Desde dónde llega corriendo alguien de la fila de adelante, y por dónde va. */
export function llegada(i: number, l: Lugar & { giro: number }, tau: number): { x: number; z: number; giro: number; corre: number } {
  const sale = 0.28 * hash(i, 76), k = va(tau, sale - 0.2, sale + 0.95), falta = 1 - k * (2 - k), lado = Math.sign(l.x) || 1, x = l.x + lado * 150 * falta, z = l.z - 40 * falta;
  const corre = 1 - va(tau, sale + 0.72, sale + 0.95), hacia = Math.atan2(-lado * 150, 40);
  return { x, z, giro: entre(l.giro, hacia, corre), corre };
}

export interface Toma {
  /** Hacia dónde mira, desde la tarima, y desde dónde, en unidades. */
  readonly mira: Lugar;
  readonly pos: Lugar;
  readonly fov: number;
  /** Cuánto se corre la imagen, en píxeles, para que el podio quede en su lugar libre. */
  readonly corre: readonly [x: number, y: number];
}
/** Cuánto se ve por debajo del piso de la tarima, para que su canto entre entero. */
export const BAJO = 11;
/**
 * La cámara de la fiesta. Lo que mide `alto` por `ancho` (el podio, con el premio arriba) entra en el lugar que dejan la placa y los
 * botones, y no se deforma: la imagen se corre, y la cámara sigue derecha.
 */
export function tomaDe(tau: number, en: { W: number; H: number; libre: { x: number; y: number; w: number; h: number } }, cosa: { ancho: number; alto: number }, op: { elevacion: number; vuelta: number }): Toma {
  const fov = FOV, { W, H, libre } = en, porAlto = (cosa.alto * H) / (libre.h * 0.97), porAncho = (cosa.ancho * H) / (libre.w * 0.97), ve = Math.max(porAlto, porAncho);
  // Entra un poco más de lejos y se acerca, y después respira.
  const lejos = (ve / (2 * Math.tan(fov / 2))) * (1 + 0.1 * (1 - suave(va(tau, 0.3, 2.4))) + 0.02 * Math.sin(tau * 0.31));
  const giro = op.vuelta * Math.sin(Math.max(0, tau - 1.4) * 0.24), el = op.elevacion + 0.03 * Math.sin(Math.max(0, tau - 1.4) * 0.19), y = cosa.alto / 2 - BAJO;
  return {
    fov, mira: { x: 0, y, z: 0 },
    pos: { x: Math.sin(giro) * Math.cos(el) * lejos, y: y + Math.sin(el) * lejos, z: Math.cos(giro) * Math.cos(el) * lejos },
    corre: [libre.x + libre.w / 2 - W / 2, libre.y + libre.h / 2 - H / 2],
  };
}
/** Lo de su historia, si lo tenía en una mano: de 0, en la mano, a 1, a sus pies. Cuando cae el premio ya tiene las dos libres. */
export const dejaLoSuyo = (t: number): number => va(t, PASOS.cae, PASOS.ataja - 0.08);
/** De 0 a 1 pasándose un poco, como algo que brota. */
const brota = (x: number): number => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
/**
 * La tarima sube del piso con el golpe. Las gradas esperan a que la cámara del juego, que puede estar justo ahí, haya salido, y con
 * ellas la gente aparece creciendo, cada uno a su tiempo.
 */
export const subeLaTarima = (tau: number): number => brota(va(tau, 0.02, 0.4));
export const subenLasGradas = (tau: number): number => brota(va(tau, 0.32, 0.64));
export const aparece = (tau: number, i: number): number => brota(va(tau, 0.36 + 0.24 * hash(i, 86), 0.6 + 0.24 * hash(i, 86)));
/** Quien ganó, si no estaba en la escena del juego: con el golpe. */
export const llegaQuienGana = (tau: number): number => brota(va(tau, 0, 0.18));
/** Cuánto llegó la cámara desde donde la tenía el juego, de 0 a 1. */
export const viaje = (tau: number): number => suave(va(tau, 0.06, 1.02));
/** Cuánto acompaña la cámara a quien salta, de 0 a 1: nada en el golpe, que la imagen es la del juego, y todo antes del salto. */
export const alcanza = (tau: number): number => suave(va(tau, 0.06, 0.5));
/** Cuánta luz de más tiene el mundo: sube con el golpe y se queda. */
export const luzDe = (tau: number): number => 1 + 0.14 * suave(va(tau, 0, 0.8)) + 0.4 * Math.max(0, 1 - Math.abs(tau - PASOS.oro) / 0.22);
