import { acotar, hashDe } from "./kit/azar";
import { MARCADOR, MARCAS_MAX, disposicionDeMarcas, medidasMarcador, reservaDeMarcas } from "./kit/marcador";
import type { Caja } from "./kit/tipos";
import { distanciaDe } from "../tres/toborochi-3d-mapa";

/**
 * El árbol del Toborochi, puro: dónde está cada flor y dónde cae.
 *
 * Dos capas. La primera es **unitaria** y no sabe de pantallas: de cuánta gente hay
 * sale cuántas ramas tiene la copa y el lugar de cada flor en una copa de 1 de
 * ancho por 1 de alto (`disposicion`). La segunda baja eso a una pantalla
 * (`geoDe`): el tronco, la copa, el tamaño de la flor, la alfombra donde cae y
 * la rejilla donde se leen los nombres de las que cayeron. Se prueba en Node a
 * 390, 720 y 1080 de ancho (`toborochi-arbol.test.ts`).
 *
 * Nada de acá decide quién gana ni usa `Math.random`: las posiciones salen de la
 * cantidad de gente y de `hashDe`.
 */

/** El tamaño de la pantalla y la franja libre entre la barra de arriba y el relator. */
export interface Pant {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
  /** Lo que ocupa el contador debajo de la barra, en píxeles: la copa empieza debajo. Sin decirlo, nada (`conMarcador`). */
  marcador?: number;
  /** Qué parte del ancho ocupa la copa. Sin decirlo, todo el que hay (`conMarcador`). */
  angosta?: number;
}

/**
 * La pantalla del show: en un celular parado el contador y su fila de marcas van de lado a lado, y sin esto tapaban las flores de
 * arriba. En las demás el medio de la barra está libre: la copa sube un poco, y todos se ven más grandes. En una casi cuadrada, donde
 * las marcas no entran al lado o el rótulo taparía una cara, la copa se angosta y baja lo justo.
 */
export const conMarcador = (p: Pant, n: number): Pant => pantallaCon(p, n).p;
const parada = (p: Pant): boolean => p.h > p.w * 1.1;
/** Hasta dónde se angosta la copa. Si ni así entra el contador, empieza debajo de ellas, como en un celular parado. */
const LO_MAS_ANGOSTA = 0.7, PASOS = 6;
interface ConSuContador { p: Pant; lado: { ancho: number; filas: number } | null }
/** La cámara la pide en cada cuadro: con la misma pantalla no se busca de nuevo. */
const conContador = new Map<string, ConSuContador>();
function pantallaCon(p: Pant, n: number): ConSuContador {
  const clave = [n, p.w, p.h, p.k, p.top, p.bottom].join("|"), guardada = conContador.get(clave);
  if (guardada) return guardada;
  if (conContador.size > 8) conContador.clear();
  const nueva = buscarPantalla(p, n);
  conContador.set(clave, nueva);
  return nueva;
}
/** Dónde termina el rótulo del contador, a la derecha y hacia abajo, en unidades de la pantalla. */
const ROTULO = { x: 250, y: 62 } as const;
/** El rótulo no le tapa la cara a nadie de la copa. */
const rotuloLibre = (p: Pant, g: Geo): boolean => g.sitios.every((s) => s.x - 0.3 * g.r >= ROTULO.x * p.k || s.y - 0.7 * g.r >= p.top + ROTULO.y * p.k);
/** Cuánto baja la copa en cada intento, en unidades de la pantalla, desde lo más alto que puede. */
const BAJA = [0, 20, 40, 60, 80] as const;
/** Hasta cuánta gente se busca la mejor. Con más cada una es chica y armar la copa cuesta: si el rótulo tapa a alguien, empieza debajo. */
const SE_BUSCA = 40;
function buscarPantalla({ w, h, k, top, bottom }: Pant, n: number): ConSuContador {
  const p: Pant = { w, h, k, top, bottom }, alta = -Math.min(28 * k, top * 0.4), abajo: Pant = { ...p, marcador: ROTULO.y * k + reservaDeMarcas(n, k, w).alto };
  if (parada(p)) return { p: abajo, lado: null };
  /** Con esa copa se ven las caras, el contador y sus marcas. Si no, null. */
  const sirve = (q: Pant): ConSuContador | null => {
    const g = geoDe(q, n), lado = n > MARCAS_MAX ? null : huecoAlCostado(q, g, n);
    return (n > MARCAS_MAX || lado) && rotuloLibre(q, g) ? { p: q, lado } : null;
  };
  const deSiempre = sirve({ ...p, marcador: alta });
  if (deSiempre || n > SE_BUSCA) return deSiempre ?? { p: abajo, lado: null };
  // De todas las que sirven, la que hace a la gente más grande.
  const otras: Pant[] = [];
  for (const baja of BAJA) for (let m = 0; m <= PASOS; m++) otras.push({ ...p, marcador: Math.min(abajo.marcador as number, alta + baja * k), angosta: 1 - ((1 - LO_MAS_ANGOSTA) * m) / PASOS });
  const grande = new Map(otras.map((q) => [q, medidasDe(q, n).r]));
  for (const q of otras.sort((a, b) => (grande.get(b) as number) - (grande.get(a) as number))) {
    const bien = sirve(q);
    if (bien) return bien;
  }
  return { p: abajo, lado: null };
}

/** Una flor en la copa unitaria: `u` de -1 a 1 (izquierda a derecha), `v` de 0 (pie de la copa) a 1 (arriba). */
export interface Lugar {
  u: number;
  v: number;
  rama: number;
  /** Qué lugar es, de 0 a `n - 1`: con esto `puntoDe` lo encuentra ya separado de sus vecinas (`Geo.sitios`). */
  i?: number;
}

export interface Disposicion {
  /** Cuántas ramas tiene la copa. */
  ramas: number;
  lugares: Lugar[];
  /** Por rama: hacia dónde sale (ángulo desde la vertical, en radianes) y hasta dónde llega (distancia al pie, unitaria). */
  ramaAng: number[];
  ramaLargo: number[];
}

/** Cinco flores por rama, como mucho ocho ramas y nunca menos de dos: con 30, seis ramas de cinco. */
export const ramasPara = (n: number): number => acotar(Math.ceil(n / 5), 2, 8);

/** El pie de las ramas, en la copa unitaria: un poco por debajo de la flor más baja. */
const ORIGEN_V = -0.04;
/** El óvalo de la copa en la unidad: centro, y cuánto sale para cada lado. */
const COPA = { cv: 0.53, rv: 0.45, ru: 0.95 } as const;

/**
 * Las `n` flores repartidas en el óvalo de la copa como las semillas de un girasol (separación pareja sin amontonar)
 * y las ramas por sectores: se ordena por ángulo desde el pie y se corta en tantos grupos como ramas, así una rama
 * es un abanico de flores vecinas y ninguna cruza a otra.
 */
export function disposicion(n: number): Disposicion {
  const total = Math.max(1, Math.floor(n));
  const ramas = Math.min(ramasPara(total), total);
  const raw = Array.from({ length: total }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / total);
    const a = k * 2.399963229728653;
    // Un temblor chico: la copa no es una rejilla.
    const j = 0.045 / Math.sqrt(total);
    return { u: COPA.ru * r * Math.cos(a) + (hashDe(k, 11) - 0.5) * j * 2, v: COPA.cv + COPA.rv * r * Math.sin(a) + (hashDe(k, 12) - 0.5) * j * 2 };
  });
  const ang = (p: { u: number; v: number }): number => Math.atan2(p.u, p.v - ORIGEN_V);
  const orden = raw.map((_, i) => i).sort((a, b) => ang(raw[a] as { u: number; v: number }) - ang(raw[b] as { u: number; v: number }) || a - b);
  const lugares: Lugar[] = new Array(total);
  const grupos: number[][] = Array.from({ length: ramas }, () => []);
  orden.forEach((i, pos) => {
    const g = Math.min(ramas - 1, Math.floor((pos * ramas) / total));
    (grupos[g] as number[]).push(i);
    lugares[i] = { ...(raw[i] as { u: number; v: number }), rama: g, i };
  });
  const ramaAng = grupos.map((g) => g.reduce((s, i) => s + ang(raw[i] as { u: number; v: number }), 0) / Math.max(1, g.length));
  const ramaLargo = grupos.map((g, r) => {
    // Hasta la flor que más lejos llega siguiendo el rumbo de la rama, sin pasarse.
    const a = ramaAng[r] as number;
    const dir = { u: Math.sin(a), v: Math.cos(a) };
    return Math.max(0.25, ...g.map((i) => ((raw[i] as { u: number }).u * dir.u + ((raw[i] as { v: number }).v - ORIGEN_V) * dir.v) * 0.97));
  });
  return { ramas, lugares, ramaAng, ramaLargo };
}

/** Cuántas flores tiene cada rama. */
export const poblacionDeRamas = (d: Disposicion): number[] => {
  const c = new Array<number>(d.ramas).fill(0);
  for (const l of d.lugares) c[l.rama] = (c[l.rama] as number) + 1;
  return c;
};

/* --------------------------------------------------------------- la pantalla */

export interface Rejilla {
  cols: number;
  rows: number;
  cap: number;
  /** El ancho y el alto de cada casilla. */
  colW: number;
  rowH: number;
  /** La esquina de arriba a la izquierda de la rejilla. */
  x: number;
  y: number;
}

export interface Geo {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
  retrato: boolean;
  /** Dónde empieza la alfombra (la línea del suelo). */
  suelo: number;
  alfombra: Caja;
  /** El centro del tronco, el pie y la cima (donde nacen las ramas). */
  cx: number;
  troncoBase: number;
  troncoCima: number;
  troncoAncho: number;
  /** La copa: y del pie (v = 0), ancho y alto en píxeles. */
  copa: { base: number; ancho: number; alto: number };
  /** El radio de una flor, en píxeles. */
  r: number;
  /** El techo de la copa: debajo de la barra y del contador. */
  cima: number;
  /** Dónde va la flor de cada lugar en esta pantalla, separada de sus vecinas (`separar`). */
  sitios: readonly { x: number; y: number }[];
}

/**
 * Las flores de la copa, corridas lo justo para que ninguna le tape la cara a otra. El óvalo de la unidad se estira a lo ancho al
 * bajar a la pantalla, y ahí las de arriba y las de abajo quedaban casi encimadas. Se empujan entre vecinas, sin salir del óvalo.
 * Sale solo de la cantidad de gente y de la pantalla, y se guarda: la cámara pide el árbol en cada cuadro.
 */
const separadas = new Map<string, { x: number; y: number }[]>();
function separar(n: number, cx: number, base: number, ancho: number, alto: number, r: number): { x: number; y: number }[] {
  const clave = [n, cx, base, ancho, alto, r].map((v) => v.toFixed(2)).join("|");
  const guardada = separadas.get(clave);
  if (guardada) return guardada;
  const rx = (COPA.ru * ancho) / 2, ry = COPA.rv * alto, cy = base - COPA.cv * alto;
  const ps = disposicion(n).lugares.map((l) => ({ x: (l.u * ancho) / 2, y: base - l.v * alto - cy }));
  apartar(ps, rx, ry, 2.06 * r);
  const listas = ps.map((p) => ({ x: cx + p.x, y: cy + p.y }));
  if (separadas.size > 8) separadas.clear();
  separadas.set(clave, listas);
  return listas;
}

/** Empuja a los puntos de un óvalo centrado en el cero hasta que haya `aire` entre vecinos, sin que ninguno salga de él. */
export function apartar(ps: { x: number; y: number }[], rx: number, ry: number, aire: number): void {
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    for (let a = 0; a < ps.length; a++) {
      for (let b = a + 1; b < ps.length; b++) {
        const A = ps[a] as { x: number; y: number }, B = ps[b] as { x: number; y: number };
        const dx = B.x - A.x, dy = B.y - A.y;
        if (Math.abs(dx) >= aire || Math.abs(dy) >= aire) continue;
        const d = Math.hypot(dx, dy);
        if (d >= aire) continue;
        const k = d > 1e-6 ? ((aire - d) / d) * 0.32 : 0, sx = d > 1e-6 ? dx * k : aire * 0.3, sy = dy * k;
        A.x -= sx; A.y -= sy; B.x += sx; B.y += sy;
      }
    }
    for (const p of ps) {
      const f = Math.hypot(p.x / rx, p.y / ry);
      if (f > 1) {
        p.x /= f;
        p.y /= f;
      }
    }
  }
}

/** Las medidas de la copa y de cada flor, sin sentar a nadie todavía: es lo barato de `geoDe`. */
function medidasDe(p: Pant, n: number): { suelo: number; alfombraH: number; cima: number; troncoH: number; base: number; alto: number; ancho: number; r: number } {
  const retrato = parada(p);
  const zona = Math.max(80, p.bottom - p.top);
  const alfombraH = zona * (retrato ? 0.2 : 0.22);
  const suelo = p.bottom - alfombraH;
  const cima = p.top + (p.marcador ?? 0);
  const arbolH = suelo - cima;
  // El tronco de botella: alto, y la panza mide menos de la mitad de lo que se ve de alto.
  const troncoH = arbolH * (retrato ? 0.36 : 0.4);
  const base = suelo - troncoH;
  // El radio de la flor depende del tamaño de la copa y la copa se achica para que entre la flor de más arriba y la de más
  // al costado: dos vueltas bastan.
  const medidas = (r0: number): { alto: number; ancho: number; r: number } => {
    const alto = Math.max(40, (base - cima - 4 * p.k - r0) / 0.99);
    const ancho = Math.max(60, Math.min((p.w * 0.96 * (p.angosta ?? 1) - 2 * r0) / 0.96, alto * 3.1));
    const area = (Math.PI / 4) * ancho * alto * COPA.ru * COPA.rv * 4 * 0.8;
    const pack = Math.sqrt(area / (Math.PI * Math.max(1, n)));
    return { alto, ancho, r: acotar(pack * 0.82, 5 * p.k, Math.min(110 * p.k, (base - cima) * 0.22)) };
  };
  return { suelo, alfombraH, cima, troncoH, base, ...medidas(medidas(medidas(0).r).r) };
}

/** La copa y el tronco, en el rato libre entre la barra y el relator, y la alfombra debajo. `n` es la gente que hay. */
export function geoDe(p: Pant, n: number): Geo {
  const { suelo, alfombraH, cima, troncoH, base, alto, ancho, r } = medidasDe(p, n);
  return {
    w: p.w,
    h: p.h,
    k: p.k,
    top: p.top,
    bottom: p.bottom,
    retrato: parada(p),
    suelo,
    alfombra: { x: 0, y: suelo, w: p.w, h: alfombraH },
    cx: p.w / 2,
    troncoBase: suelo + 4 * p.k,
    troncoCima: base,
    troncoAncho: Math.min(p.w * 0.2, troncoH * 0.42),
    copa: { base, ancho, alto },
    r,
    cima,
    sitios: separar(n, p.w / 2, base, ancho, alto, r),
  };
}

/** En cuántas filas van las marcas del contador al lado de la copa, y hasta cuántas si con esas no entran: en una pantalla casi cuadrada el hueco es angosto. */
const FILAS_DE_MARCAS: readonly [number, number] = [5, 16];

/**
 * Cuánto lugar hay al lado izquierdo de la copa para las marcas del contador: hasta la primera flor. En una sola fila, con 24
 * personas les pasaban por delante de la cara. Si en ese hueco no entran, null: van como siempre, que se tienen que ver igual. En un
 * celular parado la copa ya empieza debajo del contador, y no hace falta.
 */
export const ladoDelContador = (p: Pant, n: number): { ancho: number; filas: number } | null => pantallaCon(p, n).lado;

function huecoAlCostado(p: Pant, g: Geo, n: number): { ancho: number; filas: number } | null {
  const ancho = Math.max(0, Math.min(...g.sitios.map((s) => s.x)) - g.r * 0.8 - 30 * p.k);
  for (let filas = FILAS_DE_MARCAS[0]; filas <= FILAS_DE_MARCAS[1]; filas++) if (disposicionDeMarcas(n, p.k, p.w, ancho, filas)) return { ancho, filas };
  return null;
}

/**
 * Dónde va el contador en la pantalla: su caja, con `ancho` de texto, y debajo la de las marcas. Son dos y no una que las abrace: el
 * rótulo es ancho y bajo, y la columna de marcas, angosta y alta. Una sola les sacaba el lugar a los nombres de media copa.
 */
export function cajasDelContador(p: Pant, n: number, ancho: number): Caja[] {
  const lado = ladoDelContador(p, n), m = reservaDeMarcas(n, p.k, p.w, lado?.ancho, lado?.filas), x = MARCADOR.x * p.k, y = p.top + MARCADOR.y * p.k, alto = medidasMarcador(p.k).alto;
  const caja: Caja = { x: 0, y: p.top - 4 * p.k, w: x + ancho, h: y + alto + 8 * p.k - (p.top - 4 * p.k) };
  return m.alto > 0 ? [caja, { x: 0, y: caja.y + caja.h, w: x + m.ancho, h: m.alto - 8 * p.k + (parada(p) ? 20 * p.k : 0) }] : [caja];
}

/** Esa caja hecha de caras (`cajaDeCabeza`), que es lo que el reparto de nombres sabe esquivar: tantas como haga falta, sin salirse. */
export function enCaras(c: Caja): { x: number; y: number; alto: number }[] {
  const alto = Math.min(c.w / 0.56, c.h / 0.32), cols = Math.ceil(c.w / (0.56 * alto) - 1e-6), filas = Math.ceil(c.h / (0.32 * alto) - 1e-6);
  return Array.from({ length: cols * filas }, (_, i) => ({ x: c.x + (((i % cols) + 0.5) * c.w) / cols, y: c.y + (Math.floor(i / cols) * c.h) / filas + 0.02 * alto, alto }));
}

/** El punto de la pantalla de un lugar de la copa: el de su flor si es de una persona (`i`), o el de la copa unitaria. */
export const puntoDe = (g: Geo, l: { u: number; v: number; i?: number }): { x: number; y: number } => {
  const s = l.i === undefined ? undefined : g.sitios[l.i];
  return s ? { x: s.x, y: s.y } : { x: g.cx + l.u * (g.copa.ancho / 2), y: g.copa.base - l.v * g.copa.alto };
};

/** La caja de una flor con su nombre pegado arriba, para encuadrarla. */
export const cajaDeFlor = (g: Geo, l: { u: number; v: number; i?: number }, margen = 1.5): Caja => {
  const q = puntoDe(g, l);
  const m = g.r * margen;
  return { x: q.x - m, y: q.y - m, w: 2 * m, h: 2 * m };
};

/** La caja de la copa entera, con el tronco: lo que se ve en la presentación. */
export const cajaDelArbol = (g: Geo): Caja => ({ x: g.cx - g.copa.ancho / 2 - g.r, y: g.top, w: g.copa.ancho + 2 * g.r, h: g.bottom - g.top });

/** Una flor nunca pasa de esta parte del ancho de la pantalla (su radio), aunque queden dos. */
const RADIO_MAX = 0.13;

const radioSolas = (g: Geo, cuantas: number): number => Math.min(g.w * RADIO_MAX, geoDe({ w: g.w, h: g.h, k: g.k, top: g.top, bottom: g.bottom, marcador: g.cima - g.top }, Math.max(2, cuantas)).r);
/** Cuánto mide el radio de la flor cuando quedan `cuantas` en el árbol: como si el árbol fuera de ellas solas. Nunca menos que antes. */
export const radioCon = (g: Geo, cuantas: number): number => Math.max(g.r, radioSolas(g, cuantas));

/* ------------------------------------------------------------ la ronda al pie del árbol */

/** Lo que mide en el piso quien ya bajó, contra lo que medía en la copa: lo más y lo menos. */
const EN_EL_PISO = 0.82;
const EN_EL_PISO_MIN = 0.42;
/** Cuánto baja cada fila respecto de la de atrás, en altos de persona: con menos, las flores de adelante le tapan la cara. */
const ENTRE_FILAS = 0.5;

/** Cuánto gira la cámara alrededor del árbol al final, en radianes: siempre lo mismo y para el mismo lado (`azimutEn`, `tres/toborochi-3d-mapa.ts`). */
export const GIRO_DEL_FINAL = 0.045;

/** Un lugar de la ronda: dónde pisa, en píxeles de la pantalla, y en qué fila está (0 es la de atrás). */
export interface LugarEnLaRonda {
  x: number;
  y: number;
  fila: number;
}

/**
 * La ronda de quienes bajaron: un lugar para cada persona alrededor del árbol, en filas de atrás para adelante y del medio para los
 * costados, con el tronco siempre a la vista. Las filas se curvan hacia atrás en las puntas y van corridas medio lugar una de otra,
 * para que entre dos cabezas de adelante asome la de atrás. Si no entran así, todos se achican lo mismo: a nadie le tapan la cara.
 * Sale de cuánta gente baja y de la pantalla, nunca de quién es.
 */
export const rondaDe = (g: Geo, cuantos: number): LugarEnLaRonda[] => pisoDe(g, cuantos).lugares;
/** Cuánto mide cada quien en esa ronda, contra lo que medía en la copa. */
export const enElPiso = (g: Geo, cuantos: number): number => pisoDe(g, cuantos).escala;

/**
 * A quiénes de la ronda el nombre les va a los pies y no arriba de la cabeza. En una sola fila, a uno sí y a uno no, de izquierda a
 * derecha: así cada nombre tiene el doble de lugar. En varias, a la de adelante, que abajo tiene solo pasto.
 */
export function nombresALosPies(ronda: readonly (LugarEnLaRonda | null)[]): boolean[] {
  const ultima = Math.max(0, ...ronda.map((l) => l?.fila ?? 0));
  const enFila = ultima ? [] : ronda.flatMap((l, i) => (l ? [{ i, x: l.x }] : [])).sort((a, b) => a.x - b.x || a.i - b.i).map((q) => q.i);
  return ronda.map((l, i) => l !== null && (ultima ? l.fila === ultima : enFila.indexOf(i) % 2 === 1));
}

interface Piso {
  escala: number;
  lugares: LugarEnLaRonda[];
}
/** La cámara la pide en cada cuadro, y también cada persona que baja: con el mismo árbol no se busca de nuevo. */
const pisos = new Map<string, Piso>(), delArbol = new WeakMap<Geo, { cuantos: number; piso: Piso }>();
function pisoDe(g: Geo, cuantos: number): Piso {
  const suyo = delArbol.get(g);
  if (suyo?.cuantos === cuantos) return suyo.piso;
  const piso = buscarPiso(g, cuantos);
  delArbol.set(g, { cuantos, piso });
  return piso;
}
function buscarPiso(g: Geo, cuantos: number): Piso {
  const clave = [cuantos, g.w, g.h, g.cima, g.suelo, g.r, g.top, g.bottom, g.troncoAncho, g.alfombra.h].map((v) => v.toFixed(2)).join("|"), guardado = pisos.get(clave);
  if (guardado) return guardado;
  const piso = armarPiso(g, cuantos);
  if (pisos.size > 8) pisos.clear();
  pisos.set(clave, piso);
  return piso;
}
/** Con más gente que esta al pie del árbol no se busca lugar para que se vea cada cara. */
const SE_MIRAN = 60;
/** Qué parte de una cara puede quedar tapada: primero se busca lugar para lo menos, y si no hay, para un poco más. */
const TAPADA = [0.2, 0.3, 0.45] as const;
/** Alguien de la ronda como se lo ve en la pantalla: dónde pisa, el radio de su flor y qué tan cerca está de quien mira. */
export interface DeFrente {
  x: number;
  y: number;
  r: number;
  cerca: number;
}
/**
 * Qué parte de su cara le tapan a quien peor se ve en la ronda, de 0 a 1. Cada quien, contado en ese radio desde sus pies: la cara, entre 0,95 y 1,75; la cabeza, un círculo a 1,35; y la flor de sombrero, un óvalo
 * a 2,05. En cuanto alguien pasa de `tope` deja de mirar.
 */
export function caraMasTapada(ronda: readonly DeFrente[], tope = 1): number {
  const N = 5;
  let peor = 0;
  for (let i = 0; i < ronda.length; i++) {
    const a = ronda[i] as DeFrente, ra = a.r, tapan: number[] = [];
    for (let j = 0; j < ronda.length; j++) {
      const b = ronda[j] as DeFrente;
      if (b.cerca > a.cerca + 1e-6 && Math.abs(b.x - a.x) < 0.45 * ra + 0.9 * b.r) tapan.push(j);
    }
    let tapados = 0;
    for (let p = 0; tapan.length && p < N * N; p++) {
      const x = a.x + (((p % N) + 0.5) / N - 0.5) * 0.84 * ra, y = a.y - (0.95 + (0.8 * (Math.floor(p / N) + 0.5)) / N) * ra;
      if (tapan.some((j) => {
        const b = ronda[j] as DeFrente, rb = b.r, dx = Math.abs(x - b.x);
        return Math.hypot(dx, (b.y - 2.05 * rb - y) / 0.8) < 0.85 * rb || Math.hypot(dx, b.y - 1.35 * rb - y) < 0.55 * rb || (dx < 0.36 * rb && y > b.y - 1.35 * rb && y < b.y);
      })) tapados++;
    }
    peor = Math.max(peor, tapados / (N * N));
    if (peor > tope) return peor;
  }
  return peor;
}

function armarPiso(g: Geo, cuantos: number): Piso {
  if (cuantos <= 0) return { escala: EN_EL_PISO, lugares: [] };
  const ojo = (g.top + g.bottom) / 2, alto = Math.max(1, g.suelo - ojo);
  /** Cuánto se agranda en la pantalla lo que pisa en `y`, que está más cerca de quien mira. */
  const cerca = (y: number): number => Math.max(1, (y - ojo) / alto);
  const enFila = (y: number, corre: number, hueco: number, junta: number, escala: number, adelante: number): number[] => {
    // Todas las filas llevan el paso de la de adelante: si cada una tuviera el suyo, en las puntas dejarían de ir intercaladas.
    const k = cerca(y), sep = 1.72 * g.r * escala * junta * cerca(adelante), desde = hueco + sep * (0.5 + corre), hasta = g.w / 2 - 0.9 * g.r * escala * k;
    const xs: number[] = [];
    for (let x = desde; x <= hasta + 1e-6; x += sep) xs.push(-x, x);
    return xs;
  };
  const hueco = g.troncoAncho * 0.62;
  const conFilas = (M: number, junta: number, escala: number): { y: number; xs: number[] }[] => Array.from({ length: M }, (_, j) => {
    const en = (i: number): number => g.suelo + g.alfombra.h * (M === 1 ? 0.5 : 0.18 + (M === 2 ? 0.64 : 0.76) * (i / (M - 1)));
    return { y: en(j), xs: enFila(en(j), j % 2 ? 0.5 : 0, hueco, junta, escala, en(M - 1)) };
  });
  const entran = (fs: readonly { xs: number[] }[]): boolean => fs.reduce((a, f) => a + f.xs.length, 0) >= cuantos;
  let filas: { y: number; xs: number[] }[] = [], escala = EN_EL_PISO + 0.04;
  while (!entran(filas) && escala > EN_EL_PISO_MIN + 1e-9) {
    escala -= 0.04;
    for (let M = 1; M <= 14 && !entran(filas); M++) {
      const van = conFilas(M, 1, escala), ultima = van[M - 1] as { y: number }, junto = (g.alfombra.h * (M === 2 ? 0.64 : 0.76)) / Math.max(1, M - 1);
      if (M > 1 && junto < ENTRE_FILAS * 2 * g.r * escala * cerca(ultima.y)) break;
      filas = van;
    }
  }
  // Con una multitud en una pantalla muy chica, además se juntan.
  for (const junta of [0.85, 0.7, 0.55, 0.42]) for (let M = 1; M <= 9 && !entran(filas); M++) filas = conFilas(M, junta, escala);
  const enLugares = (fs: readonly { y: number; xs: number[] }[]): LugarEnLaRonda[] => fs.flatMap(({ y, xs }, fila) => xs.map((x) => {
    const q = Math.min(1, Math.abs(x) / (g.w * 0.5));
    return { x: g.cx + x, y: y - g.alfombra.h * 0.13 * q * q, fila };
  }));
  // Eso es lo más grande que entran. Si así alguien le tapa la cara a otro, se prueba más separados, en más o menos filas y, si hace
  // falta, más chicos. Con una multitud no hay lugar que alcance: van como entran.
  const enUna = enLugares(filas).slice(0, cuantos);
  // Al final la cámara gira alrededor del árbol y se acerca o se aleja un poco, más alta o más baja, según cuánta gente haya que
  // encuadrar (`cajaDelFinal`). Quien asomaba entre dos quedaba detrás de uno: se mira de todas esas maneras.
  const D = distanciaDe(g.h), pisoCon = (z: number): number => Math.max(0.5 * alto, g.suelo - Math.min(g.top, g.cima) - (g.h / 2 - g.top) / z);
  const desde = [{ giro: 0, z: 1, piso: alto }, ...[1.04, 0.98, 0.92].map((z) => ({ giro: GIRO_DEL_FINAL, z, piso: pisoCon(z) + 0.06 * alto }))].map(({ giro, z, piso }) => (l: LugarEnLaRonda, e: number): DeFrente => {
    const k = cerca(l.y), X = (l.x - g.cx) / k, Z = D * (1 - 1 / k), aca = D / (D / z - Z * Math.cos(giro) - X * Math.sin(giro));
    return { x: (X * Math.cos(giro) - Z * Math.sin(giro)) * aca, y: piso * aca, r: g.r * e * aca, cerca: aca };
  });
  const tapa = (ls: readonly LugarEnLaRonda[], e: number, tope: number): number => {
    let peor = 0;
    for (const ve of desde) if (peor <= tope) peor = Math.max(peor, caraMasTapada(ls.map((l) => ve(l, e)), tope));
    return peor;
  };
  if (cuantos <= SE_MIRAN && tapa(enUna, escala, TAPADA[0]) > TAPADA[0]) {
    for (const tope of TAPADA) for (let e = escala; e > EN_EL_PISO_MIN - 1e-9; e -= 0.04) for (let M = 1; M <= 7; M++) for (let junta = 1; junta <= 2.4; junta += 0.1) {
      const van = conFilas(M, junta, e);
      if (!entran(van)) break;
      const lugares = enLugares(van).slice(0, cuantos);
      if (tapa(lugares, e, tope) <= tope) return { escala: e, lugares };
    }
  }
  const lugares = enLugares(filas);
  // Si ni así entraran todos, los que faltan comparten la fila de atrás: nadie se queda sin su lugar.
  const total = lugares.length;
  while (lugares.length < cuantos) lugares.push({ ...(lugares[lugares.length % Math.max(1, total)] as LugarEnLaRonda) });
  return { escala, lugares: lugares.slice(0, cuantos) };
}

/** Cuántos píxeles mide una unidad del dibujo del colibrí: siempre lo mismo, el que tiene al lado de las dos últimas flores. */
export const tamanoDelAve = (g: Geo): number => Math.min(40 * g.k, (g.w - g.troncoAncho) / 12, Math.max(9 * g.k, radioSolas(g, 2) * 0.46));

/**
 * La rama seca donde espera el colibrí: siempre la misma, a la derecha del tronco y debajo de la copa. No mira a nadie en
 * particular. `s` es cuántos píxeles mide una unidad del dibujo del pájaro cuando está posado.
 */
export function ramitaDe(g: Geo): { x: number; y: number; s: number } {
  const troncoH = g.suelo - g.copa.base, s = tamanoDelAve(g);
  return { x: g.cx + g.troncoAncho * 0.5 + 3.4 * s, y: g.copa.base + troncoH * 0.4, s };
}

/**
 * La cara de una persona en la pantalla, que ningún nombre tapa, según qué hace: quien ya ganó está parada con los brazos en alto,
 * así que su figura es más alta y su cara la misma, y quien baja la tiene debajo de su flor y de sus brazos.
 */
export function caraDe(q: { x: number; y: number; alto: number }, hace: "quieta" | "baja" | "gano"): { x: number; y: number; alto: number } {
  const [desde, alto] = hace === "gano" ? [0.16, 0.6] : hace === "baja" ? [0.44, 0.6] : [0.12, 1.1];
  return { x: q.x, y: q.y + desde * q.alto, alto: alto * q.alto };
}

/**
 * De quiénes se cuida la cara: de todas hasta 64 personas, y con más, de las que llevan nombre. Las del final no se cuentan: su cara
 * está justo debajo de su nombre y esa ya la cuida el reparto. Contada dos veces, el nombre se iba para arriba.
 */
export function carasACuidar(n: number, conNombre: readonly number[], finales: boolean): number[] {
  const todas = n <= 64 ? Array.from({ length: n }, (_, i) => i) : [...conNombre];
  return finales ? todas.filter((i) => !conNombre.includes(i)) : todas;
}

/**
 * La rejilla de la alfombra, donde se leen los nombres de las que cayeron: tantas casillas como entran en la franja
 * del suelo con el chip más ancho (`chipW`) y el más alto (`chipH`). Siempre hay al menos una.
 */
export function rejillaDe(g: Geo, chipW: number, chipH: number): Rejilla {
  const aire = 4 * g.k;
  const colW = Math.max(40, chipW + aire);
  const rowH = Math.max(20, chipH + aire);
  const anchoUtil = g.w * 0.96;
  // Los nombres van en la parte de arriba de la alfombra y las flores tendidas debajo.
  const altoUtil = g.alfombra.h * 0.62 - 6 * g.k;
  const cols = Math.max(1, Math.floor(anchoUtil / colW));
  const rows = Math.max(1, Math.floor(altoUtil / rowH));
  return { cols, rows, cap: cols * rows, colW, rowH, x: (g.w - cols * colW) / 2, y: g.alfombra.y + 6 * g.k };
}

/** El centro de la casilla `s` (0 es la de arriba a la izquierda, por filas). */
export const casilla = (r: Rejilla, s: number): { x: number; y: number } => ({
  x: r.x + (s % r.cols) * r.colW + r.colW / 2,
  y: r.y + Math.floor(s / r.cols) * r.rowH + r.rowH / 2,
});

/** El ancho de un texto a `px` de letra, a ojo: para elegir el nivel del nombre antes de medirlo de verdad. */
export const anchoAprox = (texto: string, px: number): number => [...texto].length * px * 0.58;
