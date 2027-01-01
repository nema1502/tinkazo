import type { Pose, Postura } from "../gente/poses";
import { hash } from "../ids";
import type { Grada } from "./tribuna";

/** En qué orden se dibujan quienes festejan: después del mundo y de la luz de atrás (`ATRAS`, en `cosas.ts`). */
export const ADELANTE = 21;

/**
 * Los pasos de la fiesta, sin dibujar nada: dónde está cada quien, qué hace y desde dónde mira la cámara a los `tau` segundos del
 * golpe. Todo es función de la hora. Se mide en las unidades del muñeco (56 de alto), con el cero en el medio de la tarima y la
 * cámara hacia +z.
 */

/** Los momentos de quien ganó, en segundos desde el golpe. El oro y el premio, cuando los tiene la escena en cuadritos (`MOMENTOS`). */
export const PASOS = { corre: 0.04, salta: 0.6, cae: 0.92, oro: 0.94, ataja: 1.3, alza: 1.36, baila: 1.62 } as const;
/** Con el peso del premio cede, lo sube de un salto y cae con las rodillas flojas: cuándo es cada cosa, en segundos desde que lo ataja. */
const CEDE = 0.2, SALTA = [0.16, 0.54] as const, CAE = [0.52, 0.76] as const;
/** Lo que mide alguien, y el lente de la cámara de la fiesta. */
export const ALTO_DE_ALGUIEN = 56, FOV = (30 * Math.PI) / 180;
/** Cada cuánto salta y gira a un lado y al otro, desde la primera vez, y cuánto le lleva. Nunca da la espalda: es cuando le sacan la foto. */
const VUELTA = { desde: 4.2, cada: 7.5, dura: 0.9 } as const;
/** Cuánto gira a cada lado, en radianes. Hacia el de lo que levanta, menos: con el brazo largo le pasaba por delante del costado de la cabeza. */
const GIRA = [1.1, 0.66] as const;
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
  oro: boolean;
  /** Cuánto le falta caer al premio, de 1 a 0, y cuánto gira. Con cero ya lo tiene. */
  premio: number;
  vuelta: number;
  /** Lo que cede con el peso al recibirlo: 1 abajo del todo y, al subirlo, un poco menos de cero. */
  peso: number;
}

/**
 * Quien ganó: corre desde `de`, salta a su podio en `a`, se pone de oro, ataja su premio y baila. `tarde`, cuánto después que el primero (`tardaEnSubir`).
 * Con `de.salta` hay algo en el medio: va de un solo salto, así de alto, y le pasa por arriba. `lado`, de cuál levanta lo suyo: 1 a la
 * derecha de la pantalla y -1 a la izquierda.
 */
export function pasoDeQuienGana(tau: number, de: Lugar & { readonly giro: number; readonly salta?: number | undefined }, a: Lugar, tarde = 0, lado = 1): Paso {
  const t = tau - tarde, hacia = Math.atan2(a.x - de.x, a.z - de.z), lejos = Math.hypot(a.x - de.x, a.z - de.z);
  const oro = t >= PASOS.oro, premio = 1 - va(t, PASOS.oro - 0.24, PASOS.ataja), vuelta = premio * 9;
  // Corre hasta el borde y salta desde ahí: el salto cubre siempre lo mismo.
  const borde = lejos > 1 ? Math.max(0, 1 - 40 / lejos) : 0, corre = borde * va(t, PASOS.corre, PASOS.salta), en = (k: number): { x: number; z: number } => ({ x: entre(de.x, a.x, k), z: entre(de.z, a.z, k) });
  if (de.salta && t < PASOS.cae) {
    const u = va(t, PASOS.corre, PASOS.cae), k = suave(u);
    return { ...en(k), y: entre(de.y, a.y, k) + de.salta * 4 * u * (1 - u), giro: entre(de.giro, 0, k), pose: "festeja", desde: "alienta", k: va(u, 0, 0.2), oro, premio, vuelta, peso: 0 };
  }
  if (t < PASOS.salta) return { ...en(corre), y: de.y, giro: lejos > 1 ? entre(de.giro, hacia, suave(va(t, 0, 0.16))) : de.giro, pose: lejos > 1 ? "corre" : "alienta", desde: "alienta", k: va(t, 0, 0.14), oro, premio, vuelta, peso: 0 };
  if (t < PASOS.cae) {
    const k = va(t, PASOS.salta, PASOS.cae), alto = 26 + Math.max(0, a.y - de.y) * 0.4;
    return { ...en(entre(borde, 1, k)), y: entre(de.y, a.y, k) + alto * 4 * k * (1 - k), giro: entre(hacia, 0, suave(k)), pose: "festeja", desde: "corre", k: va(k, 0, 0.4), oro, premio, vuelta, peso: 0 };
  }
  // La mano ya está arriba cuando llega: cede con el peso, lo sube del todo y baila. Cada tanto salta y se muestra a los dos lados.
  const m = t - PASOS.ataja, onda = (a: number, b: number): number => Math.sin(Math.PI * va(m, a, b)), sube = va(m, SALTA[0], SALTA[1]), peso = onda(0, CEDE) - 0.5 * onda(SALTA[0], SALTA[1]) + 0.7 * onda(CAE[0], CAE[1]);
  const entra = suave(va(m, CAE[0], CAE[1] + 0.2)), s = t - PASOS.baila, ciclo = s < VUELTA.desde ? -1 : (s - VUELTA.desde + tarde * 3) % VUELTA.cada, gira = ciclo >= 0 && ciclo < VUELTA.dura ? ciclo / VUELTA.dura : 0;
  return {
    x: a.x, z: a.z, oro, premio, vuelta, peso, pose: "gana", desde: "festeja", k: va(t, PASOS.cae, PASOS.cae + 0.2),
    y: a.y + entra * 2.6 * Math.abs(Math.sin(s * 5.6)) * (gira ? 0 : 1) + SALTITO * 4 * (gira * (1 - gira) + sube * (1 - sube)),
    giro: entra * 0.2 * Math.sin(s * 1.9) + GIRA[gira > 0.5 === lado > 0 ? 1 : 0] * Math.sin(Math.PI * 2 * gira) * Math.sin(Math.PI * gira),
  };
}

/** Cada cuánto llega uno al podio, en segundos. */
const CADA = 0.35;
/**
 * Cuánto después del golpe sale para el podio quien ganó el lugar `i` (desde cero) de `n`: primero los premios más chicos y al final el 1,
 * que es el mayor. Con más de tres, los demás van juntos y después el 3, el 2 y el 1. La fiesta dura lo mismo.
 */
export const tardaEnSubir = (i: number, n: number): number => Math.max(0, Math.min(n, 4) - 1 - i) * CADA;

/** Los altos del podio, del primer lugar al último, y cuánto se separan. */
const ALTOS = [20, 13, 9, 6] as const;
/** Lo que ocupa alguien con el premio de un lado y el puño del otro: más juntos, se los metería el de al lado. */
export const SEPARA = 62;
/** Con pocos y a lo ancho hay más lugar para cada uno: su nombre entra más grande. */
export const separaDe = (n: number, retrato: boolean): number => (retrato || n > 3 ? SEPARA : 68);
/**
 * Cuánto más alta es cada fila que la de adelante: su cara asoma por encima del premio más grande de los de adelante. Lo justo: en un
 * celular la cámara se iba tan lejos que quienes ganaron quedaban chicos. `HASTA`, lo más alto que queda alguien: con más, la cámara
 * llega a ver dónde termina el piso de algunos juegos. Con seis filas, cada una sube un poco menos.
 */
const SUBE = 44, HASTA = 226;
/**
 * Cuántos van en cada fila: los que entran en esa pantalla, repartidos parejo. Con cinco en un celular son tres y dos, y no cuatro y una
 * persona sola atrás.
 */
export const porFilaDe = (n: number, retrato: boolean): number => Math.ceil(n / Math.ceil(n / (retrato ? 4 : 8)));
export interface Podio extends Lugar {
  readonly ancho: number;
}
/**
 * El podio de `n` personas: la primera al medio y más alta, y las demás a un lado y al otro. Con más de una fila, las primeras van en la
 * de atrás, que es la más alta, y ahí va un número impar si las otras tienen lugar: así el 1 queda justo al medio. `porFila`, cuántas entran a lo ancho, y
 * `separa`, cuánto lugar tiene cada una. Quien gana solo y `sinTarima` pisa el piso de ese mundo.
 */
export function podiosDe(n: number, porFila = 8, separa: number = SEPARA, sinTarima = false): Podio[] {
  if (n <= 1) return [{ x: 0, y: sinTarima ? 0 : 11, z: 0, ancho: 62 }];
  const filas = Math.ceil(n / porFila), impar = porFila - 1 + (porFila % 2), atras = filas === 1 ? n : n - impar > (filas - 1) * porFila ? porFila : impar;
  const sube = Math.min(SUBE, (HASTA - ALTOS[0]) / Math.max(1, filas - 1));
  return Array.from({ length: n }, (_, i) => {
    // Contando desde la de atrás, cuál es la suya y qué lugar tiene en ella.
    const j = i - atras, detras = j < 0, r = detras ? 0 : 1 + Math.floor(j / porFila), f = filas - 1 - r, enFila = detras ? atras : Math.min(porFila, n - atras - (r - 1) * porFila), c = detras ? i : j % porFila;
    // Del medio hacia afuera: 0, 1 a la izquierda, 2 a la derecha. Con un número par, el medio queda entre los dos primeros.
    const lado = c === 0 ? 0 : (c % 2 ? -1 : 1) * Math.ceil(c / 2), corre = enFila % 2 ? 0 : 0.5;
    return { x: (lado + corre) * separa, y: (ALTOS[Math.min(i, ALTOS.length - 1)] ?? 6) + f * sube, z: -f * 46, ancho: 43 };
  });
}

/** El escalón donde se paran las filas de atrás: sin él, sus tarimas quedaban en el aire. En violeta, que oscuro parecía un cajón. La tarima más alta apoya encima, y las demás se hunden un poco, como en el piso. */
export function escalonesDe(podios: readonly Podio[]): Grada[] {
  return [...new Set(podios.map((p) => p.z))].filter((z) => z < 0).sort((a, b) => b - a).map((z) => {
    const suyos = podios.filter((p) => p.z === z), xs = suyos.map((p) => p.x), y = Math.max(...suyos.map((p) => p.y)) - 20;
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, ancho: Math.max(...xs) - Math.min(...xs) + 50, y, z, fondo: 46, grosor: y, tinta: 0x6a4fc4 };
  });
}

/** Qué hace alguien de la fiesta. Cada uno cambia de gesto a su tiempo, y nunca todos a la vez. */
const GESTOS: readonly Pose[] = ["festeja", "aplaude", "festeja", "alienta", "saluda", "aplaude"];
export function gestoDe(i: number, tau: number): { pose: Pose; desde: Pose; k: number } {
  const dura = 2.3 + 1.9 * hash(i, 71), t = Math.max(0, tau) + dura * hash(i, 72), n = Math.floor(t / dura), cual = (q: number): Pose => GESTOS[Math.floor(hash(i * 31 + q, 73) * GESTOS.length) % GESTOS.length] as Pose;
  return { pose: cual(n), desde: n > 0 ? cual(n - 1) : "corre", k: tope(((t / dura) % 1) * dura / 0.35) };
}

/** Festejar con alguien pegado al lado: las manos que van en alto suben más cerca de la cabeza propia, y no llegan a la cara de nadie. */
export function brazosCerrados(s: Postura): void {
  const junta = (b: Postura["brazos"][number]): Postura["brazos"][number] => {
    const [x, y, z] = b.mano, k = suave(tope((y - 26) / 8)), d = b.dedos;
    return k > 0 ? { ...b, mano: [entre(x, Math.min(x, 15.6 + 0.35 * (x - 20)), k), y - 2.5 * k, z + 4 * k], ...(d ? { dedos: [entre(d[0], 0.15 * d[0], k), d[1], d[2]] as const } : {}) } : b;
  }, [a, b] = s.brazos;
  s.brazos = [junta(a), junta(b)];
}

/** Desde dónde llega corriendo alguien de la fila de adelante, y por dónde va. */
export function llegada(i: number, l: Lugar & { giro: number }, tau: number): { x: number; z: number; giro: number; corre: number } {
  const sale = 0.28 * hash(i, 76), k = va(tau, sale - 0.2, sale + 0.95), falta = 1 - k * (2 - k), lado = Math.sign(l.x) || 1, x = l.x + lado * 150 * falta, z = l.z - 40 * falta;
  const corre = 1 - va(tau, sale + 0.72, sale + 0.95), hacia = Math.atan2(-lado * 150, 40);
  return { x, z, giro: entre(l.giro, hacia, corre), corre };
}

/**
 * Alguien que el juego ya tenía en su escena, camino a su lugar en las gradas: sale de donde estaba con el golpe, corre y sube de un
 * salto. `arranca`, cuánto pasó de lo que hacía a correr. A la misma hora, lo mismo.
 */
export function aLasGradas(i: number, de: Lugar & { readonly giro: number; readonly tam: number }, a: Lugar & { readonly giro: number; readonly talla: number }, tau: number): { x: number; y: number; z: number; giro: number; tam: number; corre: number; arranca: number } {
  const sale = 0.1 + 0.2 * hash(i, 76), llega = sale + 0.8, k = va(tau, sale, llega), s = suave(k), hacia = Math.atan2(a.x - de.x, a.z - de.z), corre = tau <= sale || tau >= llega ? 0 : 1;
  // Sube antes de llegar: las gradas se levantan mientras viene, y de abajo le entraban en las piernas.
  const alza = 20, gira = suave(Math.min(1, k * 6)) * suave(Math.min(1, (1 - k) * 4));
  return {
    x: entre(de.x, a.x, s), y: entre(de.y, a.y, suave(va(k, 0, 0.55))) + alza * 4 * s * (1 - s), z: entre(de.z, a.z, s),
    giro: entre(entre(de.giro, a.giro, s), hacia, 0.8 * gira), tam: entre(de.tam, a.talla, s), corre, arranca: va(tau, sale, sale + 0.14),
  };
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

/**
 * Cuándo empieza a bajar la pancarta de una marca y cuándo ya está plantada (`pancarta-lugar.ts`), en segundos desde que sale quien ganó el
 * primer lugar. Primero la persona: la tela llega atrás de ella cuando salta a la tarima, y ya está quieta cuando levanta su premio.
 */
export const SE_PLANTA = { sale: 0.48, llega: 0.84, quieta: 1.25 } as const;
