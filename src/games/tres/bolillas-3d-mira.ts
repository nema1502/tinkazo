import { CANICA_R, type Datos, type Pun } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { MARCADOR, anchoMarcador, medidasMarcador, reservaDeMarcas, textoMarcador } from "../pixi/kit/marcador";

/**
 * Desde dónde se mira el Salar en Bolillas, dónde se para cada persona y a qué hora se mete el sol. Puro y sin three.js: lo usan la
 * vista, su largada, los nombres de la escena de PixiJS y las pruebas, así todos hacen la misma cuenta.
 *
 * Todo va en unidades del círculo: la tiza queda a 1 del centro, `x` a la derecha, `y` para arriba y `z` hacia quien mira. Un punto
 * del plan (`x`, `y`) es el (`x`, 0, `y`) de acá.
 */
export type P3 = readonly [x: number, y: number, z: number];

export const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const tramo = (t: number, desde: number, dura: number): number => suave((t - desde) / dura);
const grados = (g: number): number => (g * Math.PI) / 180;

/* ------------------------------------------------------------------ la hora */

/** Cuánto después del último choque se mete el sol, y lo que tarda. */
const SOL_SE_METE = 2.2;
const SOL_TARDA = 0.7;

/** Cuándo empieza a meterse el sol: después del último choque, y nunca antes de que cruce la última que sale. */
export function horaDelSol(d: Pick<Datos, "tiros" | "casi" | "duracion">): number {
  const u = d.tiros.at(-1);
  return Math.min(d.duracion - 0.4, Math.max(d.casi.t + SOL_SE_METE, u ? u.t + u.salida.vuelo : 0));
}

/** La hora de cada cuadro: `t` del juego y `tr`, los segundos reales desde el golpe del último lugar (0 antes). */
export interface Hora {
  t: number;
  tr: number;
}

/** Cómo está la luz: `baja` va de 0 (el sol alto de la entrada) a 1 (en el horizonte), `sombra` es la penumbra violeta y `golpe`, la luz del final. */
export function luzDe(d: Pick<Datos, "n" | "tiros" | "casi" | "duracion" | "ganadores">, { t, tr }: Hora): { baja: number; sombra: number; golpe: number } {
  const sol = horaDelSol(d);
  return {
    baja: Math.min(1, Math.max(0, t / Math.max(1, sol))),
    sombra: tramo(t, sol, SOL_TARDA),
    golpe: suave((tr - (golpesDePremios(d.ganadores.length, d.n).en[0] as number)) / 0.6),
  };
}

/* ----------------------------------------------------------------- la gente */

/** Dónde se para alguien: el piso que pisa, hacia dónde mira y cuánto mide. */
export interface Puesto {
  x: number;
  y: number;
  z: number;
  giro: number;
  alto: number;
}

/** Lo alto del bloque de sal donde se sienta quien está jugando, en partes de lo que mide. */
export const BLOQUE = 0.2;
/** A qué distancia del centro está la ronda de quienes juegan en el círculo. */
export const RONDA = 1.66;

/** Quienes juegan en el círculo, en el orden de la lista: el lugar de nadie dice nada. */
export const enRonda = (d: Pick<Datos, "canicas">): number[] => [...d.canicas].sort((a, b) => a - b);

/**
 * El lugar de cada una de las `m` personas que juegan en el círculo: en arco del otro lado, de cara a quien mira. En una pantalla
 * parada, en filas cortas, cada una más arriba y más atrás: así la gente va grande y llena la pantalla de alto, que es lo que sobra.
 */
export function puestosEnRonda(m: number, parada: boolean): Puesto[] {
  if (parada) {
    const { alto, junto, filas } = m <= 2 ? { alto: 1, junto: 0.9, filas: 1 } : m <= 4 ? { alto: 0.88, junto: 0.8, filas: Math.min(2, m - 1) } : m <= 8 ? { alto: 0.8, junto: m <= 6 ? 0.72 : 0.6, filas: 2 } : { alto: 0.68, junto: 0.6, filas: 3 };
    return enFilas(m, filas, { r: 1.38, y: 0, atras: 0.62 * alto, sube: 0.56 * alto, junto, alto });
  }
  const alto = m <= 4 ? 0.8 : m <= 8 ? 0.7 : 0.62, paso = m > 1 ? Math.min(150 / (m - 1), 25) : 0;
  return Array.from({ length: m }, (_, i) => {
    const a = grados((i - (m - 1) / 2) * paso);
    return { x: RONDA * Math.sin(a), y: 0, z: -RONDA * Math.cos(a), giro: -0.62 * a, alto };
  });
}
/**
 * La ronda con el golpe de un solo premio: quienes estaban atrás de quien gana (`suyo`, su puesto) se corren a los costados con su
 * bloque, cada quien del lado en que ya estaba y en su fila. El puesto de quien ganó queda donde estaba.
 */
export function rondaAbierta(ronda: readonly Puesto[], suyo: number, parada: boolean): Puesto[] {
  const out = [...ronda], filas = new Map<number, number[]>();
  ronda.forEach((q, i) => {
    if (i !== suyo) filas.set(q.y, [...(filas.get(q.y) ?? []), i]);
  });
  // Si son impares, una fila deja uno más de un lado y la que sigue, del otro.
  let debe = 0;
  for (const fila of filas.values()) {
    fila.sort((a, b) => (ronda[a] as Puesto).x - (ronda[b] as Puesto).x || a - b);
    const izquierda = fila.length % 2 ? (fila.length + (debe++ % 2 ? -1 : 1)) / 2 : fila.length / 2;
    fila.forEach((i, j) => {
      const q = ronda[i] as Puesto, lado = j < izquierda ? -1 : 1, k = lado < 0 ? izquierda - 1 - j : j - izquierda, son = lado < 0 ? izquierda : fila.length - izquierda;
      // En una pantalla ancha, cada uno un poco más afuera que el de al lado: en la punta del arco, de costado, se tapaban.
      const r = Math.hypot(q.x, q.z) * (parada ? 1 : 1 + 0.045 * k), a = lado * abreEn(parada, r, q.alto, k, son);
      out[i] = { ...q, x: r * Math.sin(a), z: -r * Math.cos(a), giro: -0.62 * a };
    });
  }
  return out;
}
/** A cuántos radianes del medio va el `k` de los `son` de un costado: despeja a quien gana y reparte lo que queda. */
function abreEn(parada: boolean, r: number, alto: number, k: number, son: number): number {
  if (!parada) return grados(31 + k * Math.min(24, 56 / Math.max(1, son - 1)));
  // En una pantalla parada entran dos por costado, hasta el borde. Si hay uno solo, más cerca del borde: al lado de quien gana está su canica.
  const cerca = 0.5 + 0.24 * alto, x = cerca + (son > 1 ? k / (son - 1) : 0.85) * Math.min(0.72 * alto, 1.35 - 0.34 * alto - cerca);
  return Math.asin(Math.min(1, x / r));
}
/** Filas centradas y parejas, de adelante hacia atrás, cada una más arriba que la otra. `junto` es lo que hay entre una persona y la de al lado. */
function enFilas(m: number, filas: number, o: { r: number; y: number; atras: number; sube: number; junto: number; alto: number }): Puesto[] {
  return Array.from({ length: m }, (_, i) => {
    const fila = i % filas, j = Math.floor(i / filas), son = Math.ceil((m - fila) / filas), r = o.r + o.atras * fila;
    const a = Math.asin(Math.max(-1, Math.min(1, ((j - (son - 1) / 2) * o.junto) / r)));
    return { x: r * Math.sin(a), y: o.y + o.sube * fila, z: -r * Math.cos(a), giro: -0.62 * a, alto: o.alto };
  });
}

/** Lo que mide y dónde va el vitral de cada persona de la ronda, en la sal. */
export interface Mancha {
  x: number;
  z: number;
  r: number;
}
/**
 * El vitral de cada una, delante de su dueño. En una pantalla parada, con la gente en filas, delante de la segunda está la primera: van
 * todos en un arco al borde de la tiza, en el mismo orden de izquierda a derecha.
 */
export function vitralesDe(ronda: readonly Puesto[], parada: boolean): Mancha[] {
  if (!parada) {
    return ronda.map((q) => {
      const mide = q.alto / 0.62, l = Math.hypot(q.x, q.z) || 1, a = l - 0.4 * mide;
      return { x: (q.x / l) * a, z: (q.z / l) * a, r: 0.21 * mide };
    });
  }
  const m = ronda.length, paso = grados(m <= 2 ? 40 : Math.min(24, 132 / (m - 1))), lejos = 1.17, orden = ronda.map((q, i) => ({ x: q.x, i })).sort((a, b) => a.x - b.x || a.i - b.i);
  const out: Mancha[] = [];
  orden.forEach(({ i }, k) => {
    const a = (k - (m - 1) / 2) * paso;
    out[i] = { x: lejos * Math.sin(a), z: -lejos * Math.cos(a), r: Math.min(0.17, lejos * Math.sin(paso / 2)) };
  });
  return out;
}

/**
 * El lugar de cada una de las `m` personas de las gradas de sal: atrás de la ronda y a los dos costados, con el medio libre para el
 * sol, y tantas filas como hagan falta. Cada fila va más arriba que la de adelante, así nadie le tapa la cara a nadie.
 */
export function puestosEnGradas(m: number, parada: boolean, sube: number = GRADAS[parada ? "parada" : "ancha"].sube): Puesto[] {
  // Mientras se pasa lista, en una pantalla parada, las mismas filas cortas, y más bajas: adelante todavía no hay nadie.
  if (parada && m <= A_TODAS) return puestosQueMiran(m, parada, 0.36);
  const out: Puesto[] = [], g = GRADAS[parada ? "parada" : "ancha"];
  const alto = m <= 24 ? g.alto : m <= 60 ? g.alto * 0.88 : g.alto * 0.8, junto = alto * 0.6;
  const filas: { r: number; desde: number; hasta: number; caben: number }[] = [];
  let caben = 0;
  while (caben < m) {
    const r = g.r + filas.length * g.paso, desde = g.medio / r, hasta = Math.min(grados(g.abre), Math.asin(Math.min(1, g.ancho / r))), suyos = 2 * Math.max(1, Math.floor((r * (hasta - desde)) / junto));
    filas.push({ r, desde, hasta, caben: suyos });
    caben += suyos;
  }
  // Las filas se llenan parejas y cada una se reparte entera de punta a punta: si no, en la última quedaban dos o tres personas solas.
  let antes = 0;
  filas.forEach(({ r, desde, hasta, caben: suyos }, fila) => {
    antes += suyos;
    const son = Math.round((m * antes) / caben) - out.length;
    for (let i = 0; i < son; i++) {
      // Un costado cada vez, y si son impares, al que le tocó uno menos en la fila anterior.
      const lado = (i + fila) % 2 ? 1 : -1, enSuLado = Math.ceil((son - (i % 2)) / 2), j = Math.floor(i / 2);
      const a = lado * (desde + ((j + 0.5 + 0.18 * (fila % 2 ? 1 : -1)) / enSuLado) * (hasta - desde));
      out.push({ x: r * Math.sin(a), y: g.piso + sube * fila, z: -r * Math.cos(a), giro: -0.7 * a, alto });
    }
  });
  return out;
}
/** Hasta cuántas personas en la lista se encuadra a todas mientras se juega. Con más, a las primeras filas. */
export const A_TODAS = 60;
/**
 * Dónde quedan las `m` que miran cuando las otras doce bajan a jugar: todas juntas, en el medio y pegadas a la ronda, en el orden de la
 * lista. Con huecos entre bloques vacíos parecía que faltaba gente. Con más de sesenta en la lista cada quien se queda en su grada.
 */
export function puestosQueMiran(m: number, parada: boolean, piso = 0): Puesto[] {
  const alto = m <= 12 ? 0.5 : m <= 24 ? 0.44 : 0.38, junto = alto * 0.72, g = GRADAS[parada ? "parada" : "ancha"];
  const caben = Math.floor((parada ? 2.2 : 3.6) / junto), filas = Math.ceil(m / caben);
  return enFilas(m, filas, { r: g.r, y: piso || g.piso, atras: 0.7 * alto, sube: 0.56 * alto, junto, alto });
}
/**
 * Quienes miran, con el golpe de un solo premio: cada fila se parte en el medio y se aprieta hacia los costados, sin salirse de lo que ya
 * ocupaba. Quien ganó salta justo ahí adelante, y a quien quedaba atrás no se lo veía más.
 */
export function mirandoAbiertos(miran: readonly Puesto[]): Puesto[] {
  const out = [...miran], filas = new Map<number, number[]>();
  miran.forEach((q, i) => filas.set(q.y, [...(filas.get(q.y) ?? []), i]));
  let debe = 0;
  for (const fila of filas.values()) {
    fila.sort((a, b) => (miran[a] as Puesto).x - (miran[b] as Puesto).x);
    const q = miran[fila[0] as number] as Puesto, r = Math.hypot(q.x, q.z), izquierda = fila.length % 2 ? (fila.length + (debe++ % 2 ? -1 : 1)) / 2 : fila.length / 2;
    fila.forEach((i, j) => {
      const lado = j < izquierda ? -1 : 1, k = lado < 0 ? izquierda - 1 - j : j - izquierda, son = lado < 0 ? izquierda : fila.length - izquierda;
      const a = lado * Math.asin(Math.min(1, (SE_ABREN + k * Math.min(0.72 * q.alto, (1.85 - SE_ABREN) / Math.max(1, son - 1))) / r));
      out[i] = { ...(miran[i] as Puesto), x: r * Math.sin(a), z: -r * Math.cos(a), giro: -0.62 * a };
    });
  }
  return out;
}
/** A cuánto del medio queda la primera persona de cada lado. */
const SE_ABREN = 0.62;
/** Las gradas: a cuánto del centro empiezan y cuánto se aleja y sube cada fila, el hueco del medio, hasta dónde se abren y cuánto mide la gente. */
const GRADAS = {
  ancha: { r: 2.05, paso: 0.34, piso: 0.36, sube: 0.24, medio: 0.42, abre: 72, ancho: 2.5, alto: 0.42 },
  // Atrás de las tres filas de la ronda.
  parada: { r: 2.72, paso: 0.22, piso: 1.28, sube: 0.17, medio: 0.1, abre: 40, ancho: 1.3, alto: 0.34 },
} as const;
/**
 * Con el golpe de varios premios, si son más de sesenta, las gradas bajan: el cartel que nombra a varios deja poco lugar, y las filas de
 * atrás quedaban detrás de él. Son las mismas filas con los escalones más bajos, así cada quien baja en su lugar y nadie se cruza.
 */
export const bajanConElGolpe = (d: Pick<Datos, "n" | "ganadores">): boolean => d.n > A_TODAS && d.ganadores.length > 1;
/** El lugar de cada persona de la lista en esas gradas, en el mismo orden. */
export const gradasDelGolpe = (n: number, parada: boolean): Puesto[] => puestosEnGradas(n, parada, ESCALON_BAJO);
const ESCALON_BAJO = 0.1;

/** Con más de tres premios en una pantalla parada: cuánto se adelantan los tres primeros, para que entren filas atrás. */
const seAdelantan = (premios: number, parada: boolean): number => (!parada || premios <= 3 ? 0 : premios <= 7 ? 0.6 : 1.05);
/**
 * Delante del círculo, donde caen de un salto quienes ganan: el primero al medio, el segundo a la izquierda y el tercero a la derecha.
 * Del cuarto en adelante, más chicos: a los costados, o en una pantalla parada, en filas atrás y entre los de adelante, como en una foto
 * de equipo. Si se quedaban en su lugar de la ronda, en un celular los tapaba el cartel.
 */
export function puestoDeGanar(lugar: number, premios: number, parada: boolean): Puesto {
  const adelante = 1.42 + seAdelantan(premios, parada);
  if (lugar >= 3) {
    const j = lugar - 3, lado = j % 2 ? 1 : -1;
    if (!parada) return { x: lado * (1.5 + 0.44 * Math.floor(j / 2)), y: 0, z: 1.2 - 0.1 * Math.floor(j / 2), giro: 0, alto: 0.66 };
    const fila = j < 4 ? 0 : 1, son = premios - 7, i = j - 4;
    return { x: fila ? (i - (son - 1) / 2) * 0.6 : lado * (j < 2 ? 0.31 : 0.93), y: 0, z: adelante - (fila ? 1.35 : 0.85), giro: 0, alto: 0.52 };
  }
  const abre = parada ? 0.62 : 0.95;
  const x = lugar === 0 ? 0 : lugar === 1 ? -abre : abre;
  return { x, y: 0, z: lugar === 0 ? adelante : adelante - 0.12, giro: 0, alto: (lugar === 0 ? 1.05 : 0.86) * (parada && premios > 1 ? 0.8 : 1) };
}

/** De un puesto a otro, con un salto de `salta` en el medio. */
export const entre = (a: Puesto, b: Puesto, k: number, salta = 0): Puesto => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k + salta * 4 * k * (1 - k),
  z: a.z + (b.z - a.z) * k,
  giro: a.giro + (b.giro - a.giro) * k,
  alto: a.alto + (b.alto - a.alto) * k,
});
/** Adelante de su bloque, de pie. */
export const dePie = (q: Puesto): Puesto => ({ ...q, x: q.x + 0.2 * q.alto * Math.sin(q.giro), z: q.z + 0.2 * q.alto * Math.cos(q.giro) });
/** Lo que dura el salto de quien gana hasta adelante, en segundos reales. */
export const SALTO = 0.55;
/** Dónde está quien ganó a los `pasa` segundos de su golpe: salta por arriba del círculo y cae adelante. */
export function saltoDeGanar(q: Puesto, lugar: number, premios: number, parada: boolean, pasa: number): Puesto {
  const u = Math.min(1, pasa / SALTO);
  return entre(dePie(q), puestoDeGanar(lugar, premios, parada), u * (2 - u) * 0.5 + suave(u) * 0.5, 0.42);
}

/* ---------------------------------------------------------------- la cámara */

/** Una toma: dónde está la cámara, a qué mira, su lente (el alto que abarca, en radianes) y cuánto se corre la imagen, en píxeles. */
export interface Toma {
  pos: P3;
  mira: P3;
  fov: number;
  cx: number;
  cy: number;
}
export interface Pant {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
  /** Hasta dónde llega el cartel de quien gana (`PixiStage.placaBajo`). Sin él, donde suele llegar. */
  cartel?: number;
}

/** Dónde cae un punto en la pantalla con esa toma, y a qué distancia de la cámara está. */
export function enPantalla(c: Toma, p: Pick<Pant, "w" | "h">, [x, y, z]: P3): { x: number; y: number; fondo: number } {
  const dy = c.mira[1] - c.pos[1], dz = c.mira[2] - c.pos[2], l = Math.hypot(dy, dz) || 1, fy = dy / l, fz = dz / l;
  // La cámara nunca se inclina de costado: su derecha es siempre `x`, y el horizonte sale derecho.
  const rx = x - c.pos[0], ry = y - c.pos[1], rz = z - c.pos[2], fondo = ry * fy + rz * fz, f = p.h / 2 / Math.tan(c.fov / 2) / Math.max(0.05, fondo);
  return { x: p.w / 2 + c.cx + rx * f, y: p.h / 2 + c.cy - (ry * -fz + rz * fy) * f, fondo };
}

export interface Marco {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Dónde queda en la pantalla la cara de alguien parado en ese puesto. */
export function caraEn(c: Toma, p: Pick<Pant, "w" | "h">, q: Puesto): Marco & { fondo: number } {
  const s = enPantalla(c, p, [q.x, q.y + 0.73 * q.alto, q.z]), k = (q.alto * p.h) / 2 / Math.tan(c.fov / 2) / Math.max(0.05, s.fondo);
  return { x0: s.x - 0.26 * k, y0: s.y - 0.27 * k, x1: s.x + 0.26 * k, y1: s.y + 0.27 * k, fondo: s.fondo };
}
/** Cuánto se puede correr la imagen a un costado para despejar una cara, en partes del ancho. */
const SE_CORRE = 0.14;
/**
 * El lugar de las marcas del contador: su ancho, y hasta en cuántos renglones se parten. A lo ancho, solo la esquina, como en los demás
 * juegos: en un renglón llegaban a media pantalla. En una pantalla parada, como siempre.
 */
export const filaDeMarcas = (p: Pick<Pant, "w" | "h">): { ancho: number; filas: number } => (esParada(p) ? { ancho: Infinity, filas: 2 } : { ancho: p.w * 0.27, filas: 4 });
/** Lo que ocupan esas marcas con `n` personas en la lista. */
export function lasMarcas(p: Pick<Pant, "w" | "h" | "k">, n: number): { ancho: number; alto: number } {
  const { ancho, filas } = filaDeMarcas(p);
  return reservaDeMarcas(n, p.k, p.w, ancho, filas);
}
/** Lo que tapa el contador con sus marcas, arriba a la izquierda, con `n` personas en la lista. */
export function delContador(p: Pant, n: number): Marco {
  const x0 = MARCADOR.x * p.k, y0 = p.top + MARCADOR.y * p.k, marcas = lasMarcas(p, n);
  // Con un poco de aire: una cara pegada al contador parece otra marca.
  const aire = 10 * p.k;
  return { x0, y0, x1: aire + x0 + Math.max(marcas.ancho, anchoMarcador(textoMarcador("QUEDAN", n, { de: "DE", cuantos: n }), p.k)), y1: aire + y0 + medidasMarcador(p.k).alto + marcas.alto };
}

/** Las caras que nada puede tapar, lo que las taparía, y si para despejarlas la imagen va apoyada abajo o en el medio. */
interface Libres {
  caras: readonly Puesto[];
  tapa: Marco;
  abajo: boolean;
}
/**
 * La toma más cercana, mirando desde `eleva` grados, con todos los puntos adentro del marco. Con `libres`, además, ninguna de esas caras
 * queda detrás de `tapa`: la imagen se corre a la derecha, y si no alcanza, la cámara se aleja.
 */
export function encuadrar(p: Pick<Pant, "w" | "h">, eleva: number, lente: number, puntos: readonly P3[], marco: Marco, cerca = 0.6, libres: Libres | null = null): Toma {
  const se = Math.sin(grados(eleva)), ce = Math.cos(grados(eleva)), fov = grados(lente);
  const xs = puntos.map((q) => q[0]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, zs = puntos.map((q) => q[2]), mz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const a = (dist: number): Toma => ({ pos: [mx, dist * se, mz + dist * ce], mira: [mx, 0, mz], fov, cx: 0, cy: 0 });
  const caja = (c: Toma): Marco | null => {
    let m: Marco | null = null;
    for (const q of puntos) {
      const s = enPantalla(c, p, q);
      if (s.fondo < 0.2) return null;
      m = m ? { x0: Math.min(m.x0, s.x), y0: Math.min(m.y0, s.y), x1: Math.max(m.x1, s.x), y1: Math.max(m.y1, s.y) } : { x0: s.x, y0: s.y, x1: s.x, y1: s.y };
    }
    return m;
  };
  /** Cuánto se corre la imagen para que entre todo, o null si a esa distancia no entra. */
  const cabe = (c: Toma): { cx: number; cy: number } | null => {
    const m = caja(c);
    if (!m || m.x1 - m.x0 > marco.x1 - marco.x0 || m.y1 - m.y0 > marco.y1 - marco.y0) return null;
    const cx = (marco.x0 + marco.x1 - m.x0 - m.x1) / 2, medio = (marco.y0 + marco.y1 - m.y0 - m.y1) / 2;
    if (!libres) return { cx, cy: medio };
    const { tapa, abajo } = libres, cy = abajo ? marco.y1 - m.y1 : medio;
    const corre = libres.caras.map((q) => caraEn(c, p, q)).reduce((x, q) => (q.y0 + cy < tapa.y1 && q.y1 + cy > tapa.y0 ? Math.max(x, tapa.x1 - q.x0) : x), cx);
    // Corrida un poco se ve bien. Más que eso el círculo queda a un costado, y conviene mirar de más lejos.
    return corre <= Math.min(marco.x1 - m.x1, cx + p.w * SE_CORRE) ? { cx: corre, cy } : null;
  };
  let mal = cerca, bien = 60;
  for (let i = 0; i < 16; i++) {
    const medio = Math.sqrt(mal * bien);
    if (cabe(a(medio))) bien = medio;
    else mal = medio;
  }
  return { ...a(bien), ...cabe(a(bien)) };
}

export function mezclar(a: Toma, b: Toma, k: number): Toma {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const l = (x: number, y: number): number => x + (y - x) * k, v = (x: P3, y: P3): P3 => [l(x[0], y[0]), l(x[1], y[1]), l(x[2], y[2])];
  return { pos: v(a.pos, b.pos), mira: v(a.mira, b.mira), fov: l(a.fov, b.fov), cx: l(a.cx, b.cx), cy: l(a.cy, b.cy) };
}

/** Lo que baja la cámara con el sol: con doce canicas, con ocho y con dos, en grados. Y su lente. */
interface Mirada {
  doce: number;
  ocho: number;
  dos: number;
  lente: number;
}
const MIRADA: Record<"ancha" | "parada" | "acostada", Mirada> = {
  ancha: { doce: 27, ocho: 21, dos: 15, lente: 50 },
  parada: { doce: 40, ocho: 36, dos: 26, lente: 66 },
  acostada: { doce: 34, ocho: 25, dos: 16, lente: 54 },
};
const formaDe = (p: Pick<Pant, "w" | "h">): "ancha" | "parada" | "acostada" => (p.w < p.h ? "parada" : p.h < 520 ? "acostada" : "ancha");
export const esParada = (p: Pick<Pant, "w" | "h">): boolean => p.w < p.h;

/** Desde cuántos grados se mira con `m` canicas en el círculo. */
export function elevacionCon(p: Pick<Pant, "w" | "h">, m: number): number {
  const { doce, ocho, dos } = MIRADA[formaDe(p)];
  if (m >= 8) return ocho + ((doce - ocho) * Math.min(4, m - 8)) / 4;
  return dos + ((ocho - dos) * Math.max(0, m - 2)) / 6;
}

const ARO: readonly P3[] = Array.from({ length: 16 }, (_, i) => [1.06 * Math.cos((i * Math.PI) / 8), 0, 1.06 * Math.sin((i * Math.PI) / 8)]);

/** Las cabezas, con lugar para la canica en alto. */
const cabezas = (ps: readonly Puesto[]): P3[] => ps.flatMap((q): P3[] => [[q.x - 0.27 * q.alto, q.y + q.alto * 1.12, q.z], [q.x + 0.27 * q.alto, q.y + q.alto * 1.12, q.z]]);

/** Lo que cada pantalla deja libre: debajo de la barra y arriba del relator. */
const libre = (p: Pant, arriba = 10): Marco => ({ x0: p.w * 0.03, y0: p.top + arriba * p.k, x1: p.w * 0.97, y1: p.bottom - 6 * p.k });

/** Toda la gente que mira, en la ronda y en las gradas, sin los lugares de quienes ya bajaron a jugar. */
export function genteDe(d: Pick<Datos, "n" | "canicas" | "oleadas">, parada: boolean): Puesto[] {
  const ronda = puestosEnRonda(d.canicas.length, parada);
  if (d.oleadas.length && d.n <= A_TODAS) return [...ronda, ...puestosQueMiran(d.n - d.canicas.length, parada)];
  return d.oleadas.length ? [...ronda, ...puestosEnGradas(d.n, parada).slice(0, A_TODAS).filter((_, i) => !d.canicas.includes(i))] : ronda;
}

/** Desde cuántos grados se mira el golpe como mínimo, cuando hay tantas filas que ni así se despejan todas del cartel. */
const MIRA_DE_ABAJO = 8;
/** En una pantalla parada, hasta cuántas se despejan del contador: con más filas todavía, la ronda se vería desde muy lejos. */
const A_DESPEJAR = 200;
/** La persona de más a la izquierda de cada fila que `genteDe` deja afuera del encuadre: el contador está de ese lado, y despejando a esas se despejan todas. */
function puntasDeFila(d: Pick<Datos, "n" | "oleadas">, parada: boolean): Puesto[] {
  if (!d.oleadas.length || d.n <= A_TODAS) return [];
  const filas = new Map<number, Puesto>();
  for (const q of puestosEnGradas(d.n, parada).slice(0, parada ? A_DESPEJAR : Infinity)) if (q.x < (filas.get(q.y)?.x ?? 0)) filas.set(q.y, q);
  return [...filas.values()];
}

/** Las caras que el contador no puede tapar: las de todos, sentados y también de pie, adelante de su bloque. */
const descubiertas = (p: Pant, gente: readonly Puesto[], n: number, abajo: boolean): Libres => ({
  caras: gente.flatMap((q) => [{ ...q, y: q.y + 0.05 * q.alto }, { ...q, x: q.x + 0.2 * q.alto * Math.sin(q.giro), z: q.z + 0.2 * q.alto * Math.cos(q.giro) }]),
  tapa: delContador(p, n), abajo,
});
/** La toma del círculo entero con toda la gente del otro lado, a cara descubierta, desde `eleva` grados. */
export const tomaDelCirculo = (p: Pant, gente: readonly Puesto[], n: number, eleva: number, abajo: boolean, puntas: readonly Puesto[] = []): Toma =>
  encuadrar(p, eleva, MIRADA[formaDe(p)].lente, [...ARO, ...cabezas(gente)], libre(p), 0.6, descubiertas(p, [...gente, ...puntas], n, abajo));

/** Lo que ocupa de más el relator cuando nombra a varios: un renglón, y en una pantalla parada, dos. */
export const renglonesDeMas = (p: Pant, premios: number): number => (premios < 3 ? 0 : (esParada(p) ? 48 : 56) * p.k);

/** Los puntos donde pasa todo en el último tiro: las canicas que quedan y adónde va cada una. Las dos pesan igual. */
function delUltimo(d: Datos): P3[] {
  const u = d.tiros.at(-1), quedan = d.canicas.map((quien, s) => ({ quien, s })).filter(({ quien, s }) => d.ganadores.includes(quien) && s !== d.casi.slot).map(({ s }) => dondeQueda(d, s));
  const ps: Pun[] = [...(u ? [u.choque, u.empuje.donde, u.salida.tiza] : []), d.casi.titila, ...quedan];
  const aire = 0.24;
  return ps.flatMap(({ x, y }): P3[] => [[x - aire, 0, y - aire], [x + aire, 0, y + aire], [x, 0.3, y]]);
}
/** Dónde queda una canica después de todos sus empujes, sin contar el casi. */
export function dondeQueda(d: Pick<Datos, "posiciones" | "tiros">, slot: number): Pun {
  let p = d.posiciones[slot] ?? { x: 0, y: 0 };
  for (const tiro of d.tiros) if (tiro.mio === slot) p = tiro.empuje.hasta;
  return p;
}

/** Cuándo se acerca la cámara al último tiro: con dos canicas, apenas empieza la troya. */
export function horaDelUltimo(d: Pick<Datos, "tiros" | "tTroya" | "canicas">): number {
  const u = d.tiros.at(-1);
  if (!u) return Infinity;
  return d.canicas.length === 2 ? Math.min(d.tTroya + 0.05, u.tMano - 0.4) : u.tMano - 0.45;
}

/**
 * La cámara en cada segundo. Arranca a ras de la sal, sube a mostrar el círculo, baja con el sol a medida que salen canicas, se
 * acerca al último tiro y, con el golpe, se abre con quienes ganan adelante. Es una función de la hora: no guarda nada.
 */
export function crearMira(d: Datos, p: Pant): (h: Hora) => Toma {
  const m = d.canicas.length, parada = esParada(p), forma = MIRADA[formaDe(p)], ronda = puestosEnRonda(m, parada), enLaRonda = enRonda(d), hayTanda = d.oleadas.length > 0;
  const premios = d.ganadores.length, golpes = golpesDePremios(premios, d.n).en;
  const cruces = d.tiros.map((x) => x.t + x.salida.vuelo);
  /** Con cuántas canicas mira: baja de a poco con cada una que sale. */
  const quedan = (t: number): number => cruces.reduce((q, c, i) => (i === cruces.length - 1 ? q : q - tramo(t, c - 0.1, 1.3)), m);
  const alto = Math.max(1, p.bottom - p.top);
  // A ras de la sal: la ronda contra el sol, con el horizonte por la mitad.
  const ras = hayTanda
    ? encuadrar(p, 9, forma.lente, [...cabezas(puestosEnGradas(Math.min(A_TODAS, d.n), parada)), [-0.9, 0, 0.6], [0.9, 0, 0.6], [0, 0.9, -1.7]], { x0: 0, y0: p.top + alto * 0.48, x1: p.w, y1: p.bottom - 4 * p.k })
    : encuadrar(p, 7, forma.lente, [...cabezas(ronda), [-0.7, 0, 0.35], [0.7, 0, 0.35]], { x0: p.w * 0.06, y0: p.top + alto * 0.34, x1: p.w * 0.94, y1: p.bottom - 6 * p.k });
  const sube = hayTanda ? { desde: d.tGrilla - 0.2, dura: 1.3 } : { desde: 0.45, dura: 1.5 };
  // Las dos canicas del último tiro y toda la gente, que mira hasta el final, con el cielo de arriba libre para el sol.
  const gente = genteDe(d, parada), esquinas = puntasDeFila(d, parada), quedanAlFinal = [...delUltimo(d), ...cabezas(gente)];
  const cercaDe = (eleva: number): Toma => encuadrar(p, eleva, forma.lente, quedanAlFinal, { x0: p.w * 0.03, y0: p.top + alto * 0.22, x1: p.w * 0.97, y1: p.bottom - 10 * p.k }, parada ? 2.6 : 2.2, descubiertas(p, [...gente, ...esquinas], d.n, true));
  const ultimo = cercaDe(forma.dos), sol = cercaDe(Math.max(12, forma.dos - 8));
  const tUltimo = horaDelUltimo(d), tSol = d.casi.t + 0.5;
  // Quienes ganan, adelante y abajo del cartel, con la canica en alto.
  const adelante = Array.from({ length: premios }, (_, i) => puestoDeGanar(i, premios, parada)), brazo = parada && premios > 1 ? 0.5 : 0.42;
  // Hasta acá llega el cartel, con su rebote. Con diez nombres en un celular casi no deja lugar: a la gente le queda siempre un pedazo.
  const piso = p.bottom - 34 * p.k - renglonesDeMas(p, premios), techo = Math.min(p.cartel === undefined ? p.top + alto * (parada ? 0.44 : 0.42) : p.cartel + 18 * p.k, piso - 0.2 * p.h);
  const finalDesde = (eleva: number, aire = 0): Toma => encuadrar(
    p, eleva, forma.lente,
    // Del cuarto en adelante, también su lugar del otro lado: con uno solo en un costado, el primero igual queda en el medio.
    // Y con más aire arriba: son los que quedan más cerca del cartel, que rebota al salir.
    adelante.flatMap((q, i) => (i < 3 ? [{ q, aire: 1.32 }] : [{ q, aire: 1.6 }, { q: { ...q, x: -q.x }, aire: 1.6 }])).flatMap(({ q, aire }): P3[] => [[q.x - brazo * q.alto, 0, q.z + 0.1], [q.x + brazo * q.alto, q.alto * aire, q.z]]),
    { x0: p.w * 0.06, y0: techo + aire * (piso - techo), x1: p.w * 0.94, y1: piso }, 1.6,
  );
  // Con el piso a la vista: el golpe pinta la sal, y desde más abajo no se veía. En una pantalla parada, tres juntos lo tapan: más arriba.
  let eleva = parada ? (premios > 1 ? 33 : 20) : 19, final = finalDesde(eleva);
  // Con gente en las gradas, tan arriba como se pueda sin que las últimas filas queden detrás del cartel: desde arriba suben en la pantalla.
  // También se aleja un poco, así las filas no se tapan entre ellas. Quien ganó sigue midiendo cerca de la mitad de lo que queda libre.
  const enElGolpe = !hayTanda ? [] : bajanConElGolpe(d) ? [...ronda, ...gradasDelGolpe(d.n, parada).slice(0, A_DESPEJAR)] : [...gente, ...puestosEnGradas(d.n, parada).slice(A_TODAS, d.n > A_TODAS ? A_DESPEJAR : 0)];
  // Con muchos nombres en una pantalla baja, el cartel llega más abajo que `techo`.
  const llega = Math.max(techo, (p.cartel ?? 0) + 18 * p.k), seAleja = premios === 1 ? 0.25 : 0.22;
  const tapaElCartel = (c: Toma): boolean => enElGolpe.some((q) => {
    const cara = caraEn(c, p, q);
    return cara.y0 + 0.15 * (cara.y1 - cara.y0) < llega - 18 * p.k && cara.x1 > 0 && cara.x0 < p.w;
  });
  for (let aire = 0; eleva > MIRA_DE_ABAJO && tapaElCartel(final); ) final = finalDesde(--eleva, (aire = Math.min(seAleja, aire + 0.055)));
  // Una toma por cantidad de canicas, y entre una y otra, la mezcla: así la cámara baja sin saltos y no se calcula en cada cuadro.
  // Todas apoyadas igual, en el medio o abajo, lo que deje mirar de más cerca: de una apoyada abajo a otra en el medio, en el camino el
  // contador pasaría por encima de alguien.
  const una = (q: number, abajo: boolean): Toma => tomaDelCirculo(p, gente, d.n, elevacionCon(p, q), abajo, esquinas), lejos = (c: Toma): number => Math.hypot(c.pos[1] - c.mira[1], c.pos[2] - c.mira[2]);
  const puntas = [m, Math.min(m, 6), 2], abajo = puntas.reduce((a, q) => a + lejos(una(q, false)) / lejos(una(q, true)), 0) > puntas.length * 1.01;
  const hechas = new Map<number, Toma>();
  const con = (q: number): Toma => {
    const hecha = hechas.get(q) ?? una(q, abajo);
    hechas.set(q, hecha);
    return hecha;
  };
  return ({ t, tr }) => {
    const q = quedan(t), piso = Math.floor(q), circulo = mezclar(con(piso), con(Math.min(m, piso + 1)), q - piso);
    let c = mezclar(ras, circulo, tramo(t, sube.desde, sube.dura));
    c = mezclar(c, ultimo, tramo(t, tUltimo, 1.1));
    c = mezclar(c, sol, tramo(t, tSol, 2));
    // Se abre con el golpe de quien sube primero, y con un premio, en el acto.
    const primero = golpes[premios - 1] ?? 0;
    if (!(tr > 0 || t >= d.duracion)) return c;
    c = mezclar(c, final, suave((tr - primero) / 0.65));
    // Y sigue el salto de quien gana: el cartel cae en ese mismo momento, y su cara no pasa por detrás ni un cuadro.
    // Del cuarto en adelante ya cayeron todos cuando sale el cartel.
    const baja = adelante.slice(0, 3).reduce((mas, q, lugar) => {
      const pasa = tr - (golpes[lugar] as number), cabeza = pasa > 0 ? saltoDeGanar(ronda[enLaRonda.indexOf(d.ganadores[lugar] as number)] ?? q, lugar, premios, parada, pasa) : null;
      if (!cabeza) return mas;
      const falta = techo - enPantalla(c, p, [cabeza.x, cabeza.y + 1.2 * cabeza.alto, cabeza.z]).y, margen = 12 * p.k;
      return Math.max(mas, suave(pasa / 0.12) * (falta <= -margen ? 0 : falta >= margen ? falta : (falta + margen) ** 2 / (4 * margen)));
    }, 0);
    return baja ? { ...c, cy: c.cy + baja } : c;
  };
}

/** El radio dibujado de una canica: el del plan, para que nada se encime. */
export const R_VIDRIO = CANICA_R;
