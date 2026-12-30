import type { Vista } from "../pixi/encuadre";
import { MARCADOR, medidasMarcador } from "../pixi/kit/marcador";

/**
 * La forma de la carrera en la pantalla, pura: dónde va el grupo, las filas y
 * los carriles. Sin Pixi ni DOM, para probarla en Node con cualquier pantalla.
 *
 * - **El grupo** es una flecha que apunta a la derecha: el primero va adelante
 *   (`dx` 0), el resto se escalona hacia atrás, en filas (en el celular, una
 *   fila por llama o dos). `slot(puesto)` dice dónde va quien va en ese puesto:
 *   cambiar de puesto es cambiar de lugar, así que **x es el puesto**.
 * - **El nombre** va arriba de la llama (proyector) o a su izquierda (celular),
 *   siempre pegado al cuerpo.
 * - **Los carriles** de la final son ocho filas parejas.
 *
 * Medidas en píxeles de pantalla con la cámara en 1 (el mundo se dibuja a la
 * escala de la pantalla, sin otra unidad).
 */

/** Alto del dibujo de la llama (de los pies a la punta de las orejas) y largo (de la cola al hocico), en unidades del dibujo. */
export const LLAMA_ALTO = 92;
export const LLAMA_LARGO = 66;
/** Dónde cae la cola respecto de la cadera (negativo, a la izquierda) y el hocico (positivo). */
export const LLAMA_COLA = -26;
export const LLAMA_HOCICO = 40;
/** Cuánto mide la borla del líder, en unidades del dibujo. */
export const BORLA_RADIO = 15;

/**
 * Echarse dura medio segundo (patas plegadas, cuerpo abajo, gris y polvo) y el
 * cuerpo ya lo muestra a los 0,3 s de la línea del relator: regla 5 de la
 * regla del niño. `plegada(s)` es cuánto va echada a los `s` segundos de
 * empezar (0 de pie, 1 echada).
 */
export const ECHADA_DUR = 0.5;
export const plegada = (s: number): number => Math.max(0, Math.min(1, s / ECHADA_DUR));

export interface Pantalla {
  w: number;
  h: number;
  /** La unidad `u()` del estadio. */
  u: number;
  retrato: boolean;
  /** Debajo de la barra de arriba. */
  top: number;
  /** Encima del relator: hasta donde llega el juego. */
  bottom: number;
}

export interface Hud {
  /** La cinta del camino, arriba, y el radio de la cara que la recorre. */
  cinta: { x0: number; x1: number; y: number; h: number; cara: number };
  /** Hasta dónde llega la parte alta (marcador y cinta): debajo empieza la pista. */
  bajo: number;
}

/** Cuánto ocupa el marcador del kit ("QUEDAN 30"), en unidades `u`. */
const ANCHO_MARCADOR = 215;

export function hudDe(p: Pantalla): Hud {
  const k = p.u;
  const marc = medidasMarcador(k);
  // Fina y pegada arriba, al lado del marcador, para que se vea la montaña. Lo que se le reserva a la parte alta sigue siendo lo de una cinta entera: de ahí
  // sale por dónde corre cada una, y eso no se mueve.
  const entera = Math.max(32, 0.055 * p.h), h = entera / 3, cara = entera * 0.46;
  const cinta = { x0: (22 + ANCHO_MARCADOR) * k, x1: p.w - (p.retrato ? 12 : 22) * k, y: p.top + 6 * k + cara - h / 2, h, cara };
  return { cinta, bajo: p.retrato ? p.top + 18 * k + marc.alto + entera : p.top + 10 * k + Math.max(marc.alto, entera) };
}

/** Cuánto sobresale por arriba del primer renglón el fondo del cartel de nombres, en unidades `u` (`disponerCartel`). */
export const FONDO_CARTEL = 18;
/** Cuánto baja la sombra del marcador por debajo de su caja, en unidades `u` (`marcador-vista.ts`). */
const SOMBRA_MARCADOR = 5;

/** Hasta dónde baja el marcador QUEDAN con su sombra. La cinta del camino, al lado, llega un poco menos. */
export const bajoDelMarcador = (p: Pantalla): number => p.top + (MARCADOR.y + SOMBRA_MARCADOR) * p.u + medidasMarcador(p.u).alto;

/**
 * Dónde empieza el primer renglón del cartel de nombres (el de las tandas, a la izquierda, y el del corral), de modo
 * que su fondo quede **debajo** del marcador QUEDAN con su sombra y un poco de aire. Se mide del rectángulo del
 * marcador y no de `bajo`: la sombra baja más que la caja y la cinta, y el fondo sale 18 u por encima del texto.
 */
export function arribaDelCartel(p: Pantalla): number {
  const k = p.u;
  return Math.max(hudDe(p).bajo + 10 * k, bajoDelMarcador(p) + (3 + FONDO_CARTEL) * k);
}

export interface Forma {
  /** El nombre va arriba de la cabeza (proyector) o a la izquierda de la llama (celular). */
  arriba: boolean;
  filas: number;
  /** Cuántas filas entran en la pantalla como mucho, con el nombre y el aire de cada fila. */
  filasMax: number;
  columnas: number;
  /** Alto de cada fila y de la llama (sin el nombre), y cuánto hay que escalar el dibujo. */
  altoFila: number;
  alto: number;
  esc: number;
  largo: number;
  /** Lo que ocupa cada columna y cuánto se corre cada puesto hacia atrás dentro de ella. */
  ancho: number;
  escalon: number;
  y0: number;
  y1: number;
  /** Alto del nombre (con aire). */
  altoNombre: number;
  /** Dónde va quien va en el puesto `puesto` (0 es el primero): hacia atrás del frente y en qué fila. */
  slot(puesto: number): { dx: number; fila: number };
  /** Dónde pisa la llama de la fila `fila` (y de los pies). */
  yPie(fila: number): number;
  /** El largo del grupo, del frente a la última, sin el nombre. */
  profundidad: number;
  /** En qué x de la pantalla va el frente del grupo. */
  ancla: number;
}

/** Las filas de un puesto: el primero en el medio y los demás alternando arriba y abajo, así el grupo es una flecha. */
export function ordenDeFilas(filas: number): number[] {
  const medio = Math.floor((filas - 1) / 2);
  const out: number[] = [medio];
  for (let d = 1; out.length < filas; d++) {
    if (medio - d >= 0) out.push(medio - d);
    if (out.length < filas && medio + d < filas) out.push(medio + d);
  }
  return out;
}

export function formaDe(p: Pantalla, vivos: number, nombrePx: number, nombreW: number, op?: { filasMin?: number }): Forma {
  const k = p.u;
  const hud = hudDe(p);
  const y0 = hud.bajo + 8 * k;
  const y1 = Math.max(y0 + 60, p.bottom - 4 * k);
  const banda = y1 - y0;
  const arriba = !p.retrato;
  const altoNombre = nombrePx * 1.32;
  const m = Math.max(1, vivos);
  /** Las medidas con `columnas` por `filas`, y si el grupo entra en el plano sin salirse por atrás. */
  const armar = (columnas: number, filas: number) => {
    const altoFila = banda / filas;
    const alto = arriba ? Math.max(30 * k, Math.min(altoFila - altoNombre - 2 * k, 0.17 * p.h)) : Math.max(22 * k, Math.min(altoFila * 0.94, 0.12 * p.h));
    const esc = alto / LLAMA_ALTO;
    const largo = LLAMA_LARGO * esc;
    const ancho = arriba ? Math.max(nombreW + 22 * k, largo + 26 * k) : largo + nombreW + 14 * k;
    const sobra = arriba ? nombreW / 2 + largo / 2 : nombreW + largo;
    // Lo que el grupo puede ocupar hacia atrás del frente: el frente va a 0,8 del ancho como mucho.
    const libre = 0.77 * p.w - sobra;
    const base = (columnas - 1) * ancho;
    // El escalón no suma más que lo que sobra: con muchas filas (celular) la flecha se aplana en vez de irse de la pantalla.
    const escalon = Math.max(1.5 * k, Math.min(ancho * 0.12, filas > 1 ? (libre - base) / (filas - 1) : ancho * 0.12));
    return { altoFila, alto, esc, largo, ancho, sobra, base, escalon, cabe: base + (filas - 1) * 1.5 * k <= libre };
  };
  let filas: number;
  let columnas: number;
  let filasMax: number;
  if (arriba) {
    const rMax = Math.max(2, Math.floor(banda / (altoNombre + 44 * k)));
    filasMax = rMax;
    filas = Math.min(rMax, m, Math.max(3, Math.round(Math.sqrt(m * 1.7))));
    // Un mínimo de filas pedido: sube las filas hasta ahí, sin pasar nunca de las que entran en la pantalla.
    if (op?.filasMin !== undefined) filas = Math.min(rMax, Math.max(filas, op.filasMin));
    columnas = Math.ceil(m / filas);
    while (columnas > 1 && !armar(columnas, filas).cabe && (op?.filasMin === undefined || filas < rMax)) {
      filas++;
      columnas = Math.ceil(m / filas);
    }
  } else {
    const rMax = Math.max(2, Math.floor(banda / (altoNombre * 1.05)));
    filasMax = rMax;
    const colMin = nombreW + 36 * k + 8 * k;
    const cMax = Math.max(1, Math.floor((p.w * 0.94) / colMin));
    if (op?.filasMin !== undefined) {
      // Con un mínimo de filas, las columnas salen de esas filas (sin pasar de las que entran) y se achican solo si el grupo no cabe.
      columnas = Math.min(cMax, Math.max(1, Math.ceil(m / Math.min(rMax, Math.max(1, op.filasMin)))));
      filas = Math.ceil(m / columnas);
      while (columnas > 1 && !armar(columnas, filas).cabe) {
        columnas--;
        filas = Math.ceil(m / columnas);
      }
    } else {
      columnas = Math.min(cMax, Math.max(1, Math.ceil(m / rMax)));
      filas = Math.ceil(m / columnas);
      while (columnas > 1 && !armar(columnas, filas).cabe) {
        columnas--;
        filas = Math.ceil(m / columnas);
      }
    }
  }
  const f = armar(columnas, filas);
  const orden = ordenDeFilas(filas);
  const profundidad = f.base + (filas - 1) * f.escalon;
  const ancla = Math.max(0.5 * p.w, Math.min(0.8 * p.w, profundidad + f.sobra + 0.03 * p.w));
  return {
    arriba, filas, filasMax, columnas, altoFila: f.altoFila, alto: f.alto, esc: f.esc, largo: f.largo, ancho: f.ancho, escalon: f.escalon, y0, y1, altoNombre, profundidad, ancla,
    slot(puesto) {
      const col = Math.floor(puesto / filas);
      const r = puesto % filas;
      return { dx: col * f.ancho + r * f.escalon, fila: orden[r] ?? 0 };
    },
    yPie: (fila) => y0 + (fila + 1) * f.altoFila - 2 * k,
  };
}

export interface Carriles {
  arriba: boolean;
  n: number;
  altoFila: number;
  alto: number;
  esc: number;
  largo: number;
  y0: number;
  y1: number;
  altoNombre: number;
  yPie(carril: number): number;
}

/** Los carriles de la final: `n` filas parejas, de arriba a abajo.
 *
 * Con 2 a 5 finalistas (issue 106) la banda se **comprime alrededor del centro**: en vez de repartir toda la pista
 * entre los carriles, cada uno mide lo que la llama pide (su alto de siempre, con el mismo tope documentado, más el
 * nombre y el aire; en retrato, su 94 %), y la banda queda centrada en el lugar de siempre. Donde el tope de alto
 * ya manda (n <= 3 en el proyector, 2 a 5 en el celular parado), la banda se achica y la cámara de la recta, que
 * encuadra `cajaCarriles`, se acerca sola; el 3D recibe la misma banda comprimida por `geometria3D()` (`carY0`,
 * `carY1`), así la pista no queda vacía. La llama no cambia de tamaño nunca: `alto` sale de la misma fórmula de
 * siempre sobre la banda entera. Con 6 carriles o más el resultado es idéntico al de antes.
 */
export function carrilesDe(p: Pantalla, n: number, nombrePx: number): Carriles {
  const k = p.u;
  const hud = hudDe(p);
  const y0Llena = hud.bajo + 8 * k;
  const y1Llena = Math.max(y0Llena + 60, p.bottom - 4 * k);
  const altoNombre = nombrePx * 1.32;
  const arriba = !p.retrato && (y1Llena - y0Llena) / Math.max(1, n) >= altoNombre + 40 * k;
  const altoFilaLlena = (y1Llena - y0Llena) / Math.max(1, n);
  const alto = arriba ? Math.max(30 * k, Math.min(altoFilaLlena - altoNombre - 2 * k, 0.17 * p.h)) : Math.max(22 * k, Math.min(altoFilaLlena * 0.94, 0.12 * p.h));
  const esc = alto / LLAMA_ALTO;
  let y0 = y0Llena;
  let y1 = y1Llena;
  let altoFila = altoFilaLlena;
  if (n >= 2 && n <= 5) {
    const pedido = arriba ? alto + altoNombre + 2 * k : alto / 0.94;
    const banda = Math.min(y1Llena - y0Llena, pedido * n);
    const centro = (y0Llena + y1Llena) / 2;
    y0 = centro - banda / 2;
    y1 = centro + banda / 2;
    altoFila = banda / n;
  }
  return { arriba, n, altoFila, alto, esc, largo: LLAMA_LARGO * esc, y0, y1, altoNombre, yPie: (c) => y0 + (c + 1) * altoFila - 2 * k };
}

/** El aire que deja la última de la fila hasta el borde izquierdo en la largada, en fracción del ancho: la perspectiva la corre para afuera. */
const AIRE_ULTIMA = 0.17;
/**
 * La cámara de la largada, que tiene que mostrar a cada persona con su llama. Sin tarjeta arriba (acostada) mira el corral a `camX`; si la fila es tan
 * larga que la última (`atras`) queda afuera, se corre y se aleja lo justo. En un celular parado la tarjeta ocupa el cielo hasta `yTop`: el corral baja
 * y se achica para quedar entero debajo, no menos de 0,6.
 */
export function vistaDelCorral(P: Pantalla, forma: Pick<Forma, "y0" | "y1">, o: { camX: number; atras: number; yTop: number | null }): { x: number; y: number; z: number } {
  if (o.yTop === null) {
    const falta = Math.max(0, o.camX - (o.atras + (0.5 - AIRE_ULTIMA) * P.w)), z = Math.max(0.86, 1 - (0.9 * falta) / P.w);
    return { x: falta ? Math.min(o.camX, o.atras + ((0.5 - AIRE_ULTIMA) * P.w) / z) : o.camX, y: P.h / 2, z };
  }
  const z = Math.max(0.6, Math.min(1, (P.bottom - o.yTop) / (forma.y1 - forma.y0 + 20 * P.u)));
  return { x: o.camX, y: forma.y0 - 14 * P.u - (o.yTop - P.h / 2) / z, z };
}

/** Cuánto tarda la cámara en llegar de la vista del corral a la pista, en segundos, y qué tan seco sigue a donde le piden (`tomaGrupo` y `Camera`). */
export const LLEGA_A_LA_PISTA = 2.2, RITMO_DEL_GRUPO = 6;
/**
 * Por dónde pasa la cámara del grupo desde que larga: sale de `desde` y va detrás de lo que le piden (`pide`, a los `s` segundos) como la del estadio.
 * Una vista cada `cada` segundos, la primera es `desde`.
 */
export function vistasAlLargar(desde: Vista, pide: (s: number) => Vista, hasta = LLEGA_A_LA_PISTA, cada = 0.2): (Vista & { s: number })[] {
  const PASOS = 6, arrima = 1 - Math.exp((-RITMO_DEL_GRUPO * cada) / PASOS), van = [{ s: 0, x: desde.x, y: desde.y, z: desde.z }];
  let { x, y, z } = desde;
  for (let i = 1; i <= Math.round(hasta / cada); i++) {
    for (let j = 1; j <= PASOS; j++) {
      const a = pide((i - 1 + j / PASOS) * cada);
      x += (a.x - x) * arrima;
      y += (a.y - y) * arrima;
      z += (a.z - z) * arrima;
    }
    van.push({ s: i * cada, x, y, z });
  }
  return van;
}
