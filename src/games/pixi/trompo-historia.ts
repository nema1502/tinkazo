/**
 * La historia del trompo: cada quien tira el suyo, se queda con la piola en la mano y no quiere que deje de bailar. Si lo sacan o se
 * queda sin cuerda, lo pesca con la piola, se lo guarda contra el pecho y hace girar la piola arriba de su cabeza, como una cinta. El
 * último sube girando a la palma de su dueño, y las cintas suben a su alrededor.
 *
 * Acá está lo que es pura cuenta: dónde se para cada persona, por dónde vuelve un trompo y a qué hora sube cada quien que gana. Sin
 * Pixi, sin three.js y sin azar. No decide nada: quién sale, cuándo y quién gana lo dice `trompo.ts`. Todo va en radios del ruedo,
 * con el centro en 0 y `z` hacia quien mira, y en segundos del juego.
 */
import { LAS_ULTIMAS } from "./salida";

export interface Lugar {
  x: number;
  z: number;
}

/** Hasta cuántas personas se paran grandes, y cuántas entran como mucho. */
export const GRANDES = 14, CABEN = 60;
/** Lo que mide de alto una persona. */
export const altoDePersona = (n: number): number => (n <= GRANDES ? 0.4 : 0.3);
/** El radio de un trompo guardado en la mano. */
export const radioEnMano = (n: number): number => 0.13 * altoDePersona(n);

const grados = (g: number): number => (g * Math.PI) / 180;
const enRonda = (a: number, r: number): Lugar => ({ x: Math.cos(a) * r, z: Math.sin(a) * r });
/** El puesto `i` contado desde el medio: 0, 1, -1, 2, -2. */
const desdeElMedio = (i: number): number => (i % 2 ? 1 : -1) * Math.ceil(i / 2);

/** Las filas de una pantalla parada, hacia el fondo. */
const FILAS: readonly (readonly number[])[] = [[0, -0.5, 0.5, -1, 1], [-0.25, 0.25, -0.75, 0.75], [0, -0.5, 0.5, -1, 1]];

/** El lugar de alguien, y a qué altura pisa: con mucha gente hay gradas. */
export interface Sitio extends Lugar {
  y: number;
}

/**
 * Las filas cuando son muchos: en arco, o derechas en una pantalla parada. Cada una es una grada más alta que la de adelante, lo justo
 * para que se le vea la cara a todos por arriba de quien está adelante, y más corta en las puntas, para que a nadie lo corte el borde.
 */
export interface Fila {
  /** Cuán lejos del medio está, y a qué altura. */
  r: number;
  y: number;
  /** Cuántos entran, y cuánto se separan: en radianes, o en radios del ruedo si la fila es derecha. */
  entran: number;
  paso: number;
  /** De qué tamaño son ahí, contra las demás personas. Sin decirlo, 1. */
  tam?: number;
}
/** La fila `f` contada desde adelante, con todos los que le entran. Desde la `chica`, todo mide `tam`: la gente, y lo que se separa. */
function filaLlena(f: number, parada: boolean, tam = 1, chica = f): Fila {
  const g = chica + (f - chica) * tam, r = 1.6 + 0.32 * g, medio = Math.min(grados(80), Math.asin(Math.min(1, 1.68 / r)));
  return { r, y: g * (parada ? 0.1 : 0.15), entran: parada ? Math.floor((8 - (f % 2)) / tam) : Math.floor((2 * medio * r) / (0.3 * tam)), paso: (parada ? 0.33 : 0.3 / r) * tam };
}
export function filasDe(n: number, parada: boolean): Fila[] {
  if (n <= 8 || (n <= GRANDES && parada)) return [];
  // De nueve a catorce, dos filas intercaladas: la de atrás, en una grada.
  if (n <= GRANDES) return [{ r: 1.6, y: 0, entran: Math.floor(n / 2), paso: grados(22.8) }, { r: 1.95, y: 0.14, entran: Math.ceil(n / 2), paso: grados(22.8) }];
  const son = Math.min(n, CABEN), filas: Fila[] = [];
  let caben = 0;
  for (let f = 0; caben < son; f++) caben += filas[filas.push(filaLlena(f, parada)) - 1]?.entran ?? son;
  // Se llenan parejas, cada una según lo que le entra: si no, en la última quedaba una persona sola.
  let lugares = 0, van = 0;
  return filas.map((f) => {
    const antes = van;
    lugares += f.entran;
    van = Math.round((son * lugares) / caben);
    return { ...f, entran: van - antes };
  });
}

/**
 * Dónde se para la persona `i` de `n`, en el orden de la lista. Con pocos, desde el medio; con muchos, por filas. Todos atrás del
 * ruedo, de cara a quien mira. El lugar sale de la lista y de nada más.
 */
export function sitioDe(i: number, n: number, parada: boolean): Sitio {
  if (n <= GRANDES) {
    if (parada) {
      let k = i, f = 0;
      while (k >= (FILAS[f] as readonly number[]).length) k -= (FILAS[f++] as readonly number[]).length;
      return { x: (FILAS[f] as readonly number[])[k] as number, y: 0, z: -(1.6 + 0.45 * f) };
    }
    const puesto = desdeElMedio(i);
    if (n <= 8) return { ...enRonda(grados(-90 + (puesto + (n % 2 ? 0 : -0.5)) * Math.min(28, 160 / Math.max(1, n - 1))), 1.6), y: 0 };
    const atras = Math.abs(puesto) % 2 === 0;
    return { ...enRonda(grados(-90 + (puesto + (n % 2 ? 0 : -0.5)) * 11.4), atras ? 1.95 : 1.6), y: atras ? 0.14 : 0 };
  }
  const filas = filasDe(n, parada);
  let k = i, f = 0;
  while (f < filas.length - 1 && k >= (filas[f] as Fila).entran) k -= (filas[f++] as Fila).entran;
  const { r, y, entran, paso } = filas[f] as Fila;
  // Las filas de la misma cantidad se corren media persona: nadie queda justo atrás de otro.
  const corre = (k - (entran - 1) / 2 + (!parada && f % 2 ? 0.5 : 0)) * paso;
  return parada ? { x: corre, y, z: -r } : { ...enRonda(-Math.PI / 2 + corre, r), y };
}

/** Con más de estos en el final, cada quien se queda en su lugar. Con más de catorce en la ronda son más chicos, y caben más. */
export const EN_LA_TIZA = { pocos: 8, muchos: 11 } as const;
export const entranEnLaTiza = (n: number): number => (n > GRANDES ? EN_LA_TIZA.muchos : EN_LA_TIZA.pocos);
/** El borde de la tiza, donde se paran quienes llegan al final. */
const TIZA = 1.12;

/** Dónde se paran quienes llegan al final: en la tiza, repartidos, en el mismo orden de izquierda a derecha en que ya estaban. */
export function lugaresDelFinal(finalistas: readonly number[], donde: (id: number) => Lugar, entran: number = EN_LA_TIZA.pocos): Map<number, Lugar> {
  const m = finalistas.length, salida = new Map<number, Lugar>();
  if (m < 2 || m > entran) return salida;
  const paso = Math.min(48, 150 / (m - 1));
  [...finalistas].sort((a, b) => donde(a).x - donde(b).x || a - b).forEach((id, i) => salida.set(id, enRonda(grados(-90 + (i - (m - 1) / 2) * paso), TIZA)));
  return salida;
}

/** Lo que tarda el salto hasta la tiza, y lo alto que pasa por encima de los demás. */
export const SALTA = 0.5, SALTO = 0.62;
/** El salto de un lugar a otro, `h` segundos después de empezar. */
export function salto(de: Lugar & { y?: number }, a: Lugar, h: number, tarda = SALTA, alto = SALTO): Lugar & { y: number } {
  const s = Math.max(0, Math.min(1, h / tarda)), e = s * s * (3 - 2 * s);
  return { x: de.x * (1 - e) + a.x * e, z: de.z * (1 - e) + a.z * e, y: (de.y ?? 0) * (1 - e) + 4 * alto * s * (1 - s) };
}

/* ============================================================================ con más gente de la que entra */

/** Quiénes se paran alrededor del ruedo: los primeros `enLaRonda`, desde el principio, y los que siguen, recién para el final o con el cartel. */
export interface QuienesSon {
  quienes: number[];
  enLaRonda: number;
}
/**
 * Con más de sesenta no entran todos: van los primeros de la lista, llegue quien llegue al final. Quien llega sin estar ahí entra de un
 * salto cuando empieza el final, a la misma hora en que los demás saltan a la tiza. Antes de eso nada dice quiénes son.
 *
 * Con más premios que lugar en el ruedo, los `premiados` que no llegan bailando y no estaban entran con el cartel, cuando ya se sabe
 * (`filasDeMas`). Cuántos lugares se les guardan sale de cuántos premios hay, y no de quiénes son. Si son más que esos lugares, entran igual.
 */
export function rondaDe(n: number, finalistas: readonly number[], premiados: readonly number[] = []): QuienesSon {
  const llegan = new Set(finalistas), suman = premiados.filter((id) => !llegan.has(id)).slice(0, CON_EL_CARTEL), enLaRonda = n <= CABEN ? n : CABEN - llegan.size - Math.min(SE_SUMAN, suman.length);
  return { quienes: [...Array.from({ length: enLaRonda }, (_, i) => i), ...[...llegan, ...suman].filter((id) => id >= enLaRonda)].sort((a, b) => a - b), enLaRonda };
}
/** A cuántos se les guarda lugar para el cartel: con once en el final, en la ronda siguen quedando treinta desde el principio. */
export const SE_SUMAN = 19;
/** Y cuántos entran con el cartel como mucho: con los demás, son los que un aparato puede dibujar. */
export const CON_EL_CARTEL = 140;
/** El muro del fondo: la última fila queda adelante. */
const HASTA_EL_MURO = 3.85;

/**
 * Las filas de los `m` que entran con el cartel: siguen para atrás a las de la ronda, y cada una se llena pareja. Si no entran todos
 * adelante del muro, son más chicos, lo justo para que entren.
 */
export function filasDeMas(m: number, enLaRonda: number, parada: boolean): Fila[] {
  const antes = filasDe(enLaRonda, parada).length;
  for (let tam = 1; ; tam -= 0.04) {
    const filas: Fila[] = [];
    let caben = 0;
    for (let f = antes; caben < m; f++) caben += filas[filas.push(filaLlena(f, parada, tam, antes)) - 1]?.entran ?? m;
    if (tam < 0.3 || (filas.at(-1)?.r ?? 0) <= HASTA_EL_MURO) return filas.map((f, i) => ({ ...f, tam, entran: Math.floor((m + i) / filas.length) }));
  }
}
/** El lugar del `j` de esos `m`, ya arriba de su grada, y su tamaño contra las demás personas. */
export function sitioDeMas(j: number, m: number, enLaRonda: number, parada: boolean): Sitio & { tam: number } {
  let k = j;
  for (const { r, y, entran, paso, tam = 1 } of filasDeMas(m, enLaRonda, parada)) {
    if (k < entran) {
      const corre = (k - (entran - 1) / 2) * paso;
      return parada ? { x: corre, y, z: -r, tam } : { ...enRonda(-Math.PI / 2 + corre, r), y, tam };
    }
    k -= entran;
  }
  return { x: 0, y: 0, z: -1.6, tam: 1 };
}
/** Desde cuán abajo sale esa grada, para que la última fila arranque escondida atrás de la ronda. */
export const saleDe = (m: number, enLaRonda: number, parada: boolean): number => Math.max(1.1, (filasDeMas(m, enLaRonda, parada).at(-1)?.y ?? 0) - (filasDe(enLaRonda, parada).at(-1)?.y ?? 0) + 0.52);
/** Lo que tarda en subir esa grada, con su gente, desde abajo de la tierra y atrás de todos. Y cuánto le falta a los `golpe` segundos del cartel. */
export const ASOMAN = 0.35;
export function leFaltaSubir(golpe: number, desde = 1.1): number {
  const s = Math.max(0, Math.min(1, golpe / ASOMAN));
  return desde * (1 - s) ** 3;
}

/** Lo alto que salta quien entra de afuera: por encima de todas las gradas. */
export const SALTO_DE_AFUERA = 1.35;
/** De dónde sale quien entra de afuera, el `j` de `m`: de atrás de la última grada, que lo esconde. */
export function llegaDesde(j: number, m: number, enLaRonda: number, parada: boolean): Sitio {
  const ultima = filasDe(enLaRonda, parada).at(-1) ?? { r: 1.6, y: 0 };
  return { x: ((j + 0.5) / m - 0.5) * 1.9, y: ultima.y - 0.3, z: -(ultima.r + 0.5) };
}
/** El lugar de la persona `id`: en la ronda o, si es de las `finalistas` y entra de afuera, de dónde sale. */
export function sitioDeEntrada(id: number, finalistas: readonly number[], enLaRonda: number, parada: boolean): Sitio {
  if (id < enLaRonda) return sitioDe(id, enLaRonda, parada);
  const deAfuera = finalistas.filter((x) => x >= enLaRonda).sort((a, b) => a - b);
  return llegaDesde(Math.max(0, deAfuera.indexOf(id)), Math.max(1, deAfuera.length), enLaRonda, parada);
}

/** De dónde y con qué velocidad salió un trompo, como lo anotó la física. `vz` es hacia arriba. */
export interface Salida {
  x: number;
  y: number;
  vx: number;
  vy: number;
  vz: number;
  /** Lo sacaron del ruedo. Si no, se quedó sin cuerda: cabecea en su lugar. */
  sacado: boolean;
}

/** Hasta dónde y hasta cuándo vuela suelto uno que sacaron, lo que cabecea uno sin cuerda y lo que tarda la piola en traerlo. */
const LEJOS = 1.1, SUELTO = 0.22;
export const CABECEA = 0.45, VUELVE = 0.55;
/** Por dónde pasa la piola con el trompo, a mitad de camino: por arriba de todos. */
const ALTO_DE_VUELTA = 1.05;
/** El roce de la física, por segundo: en el aire y en el piso. */
const EN_EL_AIRE = 0.722, EN_EL_PISO = 7.4, CAE = 3.5;

export interface Vuelo {
  x: number;
  y: number;
  z: number;
  /** De 1, del tamaño del ruedo, a 0, del tamaño de la mano. */
  tam: number;
  /** Cuánto falta para que lo enganche la piola (negativo) o cuánto lleva enganchado, de 0 a 1. */
  piola: number;
}

/** Cuándo lo engancha la piola, en segundos desde que salió. */
export function cuandoLoEngancha(o: Salida): number {
  if (!o.sacado) return CABECEA;
  for (let t = 0; t < SUELTO; t += 0.005) {
    const f = (1 - Math.exp(-EN_EL_AIRE * t)) / EN_EL_AIRE;
    if (Math.hypot(o.x + o.vx * f, o.y + o.vy * f) >= LEJOS) return t;
  }
  return SUELTO;
}

/** Por dónde va un trompo `h` segundos después de salir. `mano` es dónde lo espera su dueño, y `tarda`, lo que demora la piola. */
export function vuelo(o: Salida, h: number, mano: { x: number; y: number; z: number }, tarda = VUELVE): Vuelo {
  const engancha = cuandoLoEngancha(o), roce = o.sacado ? EN_EL_AIRE : EN_EL_PISO;
  const suelto = (t: number): { x: number; y: number; z: number } => {
    const f = (1 - Math.exp(-roce * t)) / roce;
    return { x: o.x + o.vx * f, z: o.y + o.vy * f, y: o.sacado ? Math.max(0, o.vz * t - CAE * t * t) : 0 };
  };
  if (h <= engancha) return { ...suelto(Math.max(0, h)), tam: 1, piola: h - engancha };
  const a = suelto(engancha), s = Math.min(1, (h - engancha) / tarda), e = s * s * (3 - 2 * s), sube = Math.max(ALTO_DE_VUELTA, mano.y + 0.78) - (a.y + mano.y) / 2;
  // El tirón: donde lo engancha todavía empuja un poco para afuera.
  const lejos = Math.hypot(a.x, a.z) || 1, tiron = o.sacado ? 0.03 * Math.sin(Math.PI * Math.min(1, s * 3)) : 0;
  // Llega por arriba: cuando ya está sobre su dueño, baja. Así no pasa por adentro de quien está al lado.
  const q = Math.min(1, s / 0.86), va = q * q * (3 - 2 * q);
  return {
    x: a.x + (mano.x - a.x) * va + (a.x / lejos) * tiron, z: a.z + (mano.z - a.z) * va + (a.z / lejos) * tiron,
    y: a.y + (mano.y - a.y) * e + 4 * sube * s * (1 - s), tam: 1 - e, piola: s,
  };
}

/** Lo que tarda un trompo de la mano al ruedo. */
export const TIRO = 0.5;
/** El tiro, `falta` segundos antes de caer: sale de la mano, pasa por arriba y cae en su lugar. */
export function tiro(falta: number, mano: { x: number; y: number; z: number }, cae: Lugar): Vuelo {
  const s = Math.max(0, Math.min(1, 1 - falta / TIRO));
  return { x: mano.x * (1 - s) + cae.x * s, z: mano.z * (1 - s) + cae.z * s, y: mano.y * (1 - s) + 4 * 0.62 * s * (1 - s), tam: Math.min(1, s * 1.6), piola: s };
}

/* ============================================================================ los que ganan */

/** ¿El juego termina con varios bailando? Con dos premios o más. Si ganan todas las personas que juegan, terminan todas. */
export const terminaConVarios = (premios: number, personas: number): boolean => premios >= 2 && premios <= personas;
/** El radio de un trompo de la física, en una lista de `n`, y hasta dónde llega el ruedo. */
export const radioDeTrompo = (n: number): number => Math.max(0.035, Math.min(0.13, Math.sqrt(0.3 / Math.max(2, n))));
const RUEDO = 0.9;
/**
 * De los que ganan, los que llegan al final bailando: por orden de premio, los que entran en la ronda del ruedo con una persona más.
 * Con más premios que lugar, los otros vuelven antes a la mano, como cualquiera, y su nombre va en el cartel. Si ganan todas las
 * personas y entran, llegan todas y no hay nadie de más.
 */
export function losQueLlegan(premiados: readonly number[], n: number): number[] {
  const rn = radioDeTrompo(n);
  let m = Math.min(premiados.length + 1, n, n > CABEN ? EN_LA_TIZA.muchos : Infinity);
  while (m > 3 && rn / Math.sin(Math.PI / m) > RUEDO - rn - 0.03) m--;
  return premiados.slice(0, m >= n ? n : m - 1);
}
/** Dónde se para para el golpe quien gana el primer premio: adentro del ruedo, al medio y adelante de todos. */
export const AL_FRENTE: Lugar = { x: 0, z: -0.12 };
/** Cuánto antes de que suba su trompo sale hacia ahí, y lo que tarda el salto. */
export const SALE_ANTES = 0.15, AL_MEDIO = 0.26, SALTO_AL_FRENTE = 0.24;
/** Cuánto después de que sale le hacen lugar los demás del final, y lo que tardan. */
export const LE_ABREN = { desde: 0.2, tarda: 0.3 } as const;
/** Por dónde va quien le hace lugar, `h` segundos después de empezar. Quien viene de su fila salta más alto, y las de atrás esperan a las de adelante. */
export function haceLugar(de: Lugar & { y: number }, a: Lugar, h: number, parada: boolean): Lugar & { y: number } {
  const lejos = parada ? -de.z : Math.hypot(de.x, de.z);
  return Math.hypot(de.x, de.z) < 1.3 ? salto(de, a, h, LE_ABREN.tarda, 0.1) : salto(de, a, h - 0.12 * Math.max(0, Math.round((lejos - 1.6) / 0.4)), 0.24, 0.5);
}
/** Desde cuántos grados del medio deja de tapar a alguien de la tiza quien se para al frente. */
const A_SU_LADO = 13;
/**
 * En una pantalla parada, a los costados de quien va al frente y del medio hacia afuera, para una persona de 0,4: así entran todos en la
 * toma. Uno adelante y otro atrás, y el de más afuera siempre adelante, como venían de la tiza: nadie le pasa por delante a nadie.
 */
const ADELANTE = -0.43, ATRAS = -0.88, AL_FONDO = -1.36;
const DE_CADA_LADO: readonly (readonly Lugar[])[] = [
  [], [{ x: 0.32, z: ADELANTE }], [{ x: 0.32, z: ATRAS }, { x: 0.52, z: ADELANTE }], [{ x: 0.32, z: ADELANTE }, { x: 0.52, z: ATRAS }, { x: 0.7, z: ADELANTE }],
  [{ x: 0.32, z: ATRAS }, { x: 0.5, z: ADELANTE }, { x: 0.7, z: ATRAS }, { x: 0.86, z: ADELANTE }],
  [{ x: 0.32, z: ATRAS }, { x: 0.5, z: ADELANTE }, { x: 0.7, z: AL_FONDO }, { x: 0.76, z: ATRAS }, { x: 0.86, z: ADELANTE }],
];
/** Cuánto se acerca la cámara en una pantalla parada, con esos de cada lado: lo que deja a todos adentro. */
const ACERCA = [3.8, 3.4, 2.45, 1.85, 1.5, 1.5] as const;
/** Cuánto se acerca la cámara a quien va al frente. `llegan` son los que ganan y llegan bailando, `n`, los de la lista, y `cartel`, si ya está puesto. */
export const acercaAlPrimero = (parada: boolean, llegan: number, n: number, cartel: boolean): number =>
  (!parada ? (cartel ? 1.24 : 1.8) : (llegan < 2 ? undefined : ACERCA[Math.ceil(llegan / 2)]) ?? ACERCA[0]) * (n > GRANDES ? 1.25 : 1);
/**
 * Dónde queda el resto del final cuando `primero` ya salió al frente: a sus dos costados, y nadie atrás de él. En el mismo orden de
 * izquierda a derecha, así nadie se cruza. `donde` es dónde está cada quien. Vacío si son más de los que entran en la tiza.
 */
export function leAbrenPaso(finalistas: readonly number[], primero: number, donde: (id: number) => Lugar, alto: number, parada: boolean): Map<number, Lugar> {
  const m = finalistas.length, tiza = lugaresDelFinal(finalistas, donde, EN_LA_TIZA.muchos), salida = new Map<number, Lugar>();
  if (m < 3 || !tiza.size) return salida;
  const otros = [...tiza.keys()].filter((id) => id !== primero), medio = m % 2 ? (m - 1) / 2 : otros.filter((id) => (tiza.get(id) as Lugar).x < 0).length;
  const paso = Math.min(48, 150 / (m - 1)), desde = m % 2 ? paso : Math.max(paso / 2, A_SU_LADO), abre = m > 3 ? (((m - 1) / 2) * paso - desde) / (Math.floor(m / 2) - 1) : 0;
  otros.forEach((id, i) => {
    const lado = i < medio ? -1 : 1, j = lado < 0 ? medio - 1 - i : i - medio, son = lado < 0 ? medio : otros.length - medio, q = alto / 0.4, l = DE_CADA_LADO[son]?.[j];
    salida.set(id, parada && l ? { x: lado * l.x * q, z: AL_FRENTE.z + l.z * q } : enRonda(grados(-90 + lado * (desde + j * abre)), TIZA));
  });
  return salida;
}

/** Lo que tarda en subir a la palma, y cuánto antes del cartel empieza a subir quien gana el primer premio. */
export const SUBE = 0.2, SUBE_ANTES = 0.3;
/** Lo que se le suma al final para que cada premio tenga su golpe. Lo que se ahorra son las salidas de quienes ganan. */
export const paraLosGolpes = (premios: number): number => Math.min(0.8, 0.32 * (premios - 1));

/** ¿Entra en la toma del final quien ganó el premio `i` de los que llegan bailando? Hasta diez, todos. Con más, los tres primeros. */
export const entraEnLaToma = (i: number, llegan: number): boolean => i < 3 || llegan <= 10;
/**
 * Quiénes llevan su nombre en el final con varios premios: cada quien desde que su trompo está en la palma, si entra en la toma. El
 * primero no: su nombre es el cartel. `suben` es la hora de cada uno, en el orden de los premios.
 */
export const conNombreEnElFinal = (llegan: readonly number[], suben: readonly number[], t: number): number[] =>
  llegan.filter((_, i) => i > 0 && entraEnLaToma(i, llegan.length) && t >= (suben[i] ?? Infinity) + SUBE * 0.6);

/**
 * Cuánto antes del cartel sube a la palma el trompo de cada quien que gana, en el orden de los premios. Con dos o tres, de a uno, del
 * último lugar al primero. Hasta diez, en una ola. Con más, o si gana más de la mitad, los demás juntos y después los tres primeros.
 */
export function cuandoSuben(premios: number, personas: number): number[] {
  const extra = paraLosGolpes(premios), juntos = premios > 3 && (premios > 10 || premios * 2 > personas);
  return Array.from({ length: premios }, (_, i) => SUBE_ANTES + (juntos ? (i < 3 ? 0.32 * i : extra) : premios > 1 ? (extra * i) / (premios - 1) : 0));
}

/** Lo que pasa entre una salida y la otra cuando quedan pocos: lo que hace falta para que se lea el nombre de cada uno, de a dos en un celular. */
const DE_A_UNO = 0.46;
/**
 * A qué hora sale el número `i` de `m`, si el primero puede salir desde `desde` y todos salen en `dura` segundos. Al principio salen muchos juntos, y los últimos
 * de a uno, parejos. El último sale siempre a la misma hora: el mano a mano no se mueve.
 */
export function horaDeSalir(i: number, m: number, desde: number, dura: number): number {
  const ultimo = desde + dura * (m / (m + 1)) ** 0.8, antes = Math.max(0, m - LAS_ULTIMAS);
  if (!antes) return desde + ((ultimo - desde) * (i + 1)) / m;
  const corte = ultimo - (LAS_ULTIMAS - 1) * Math.min(DE_A_UNO, (ultimo - desde) / (LAS_ULTIMAS + 1));
  return i < antes ? desde + (corte - desde) * ((i + 1) / (antes + 1)) ** 0.8 : corte + ((ultimo - corte) * (i - antes)) / (LAS_ULTIMAS - 1);
}
