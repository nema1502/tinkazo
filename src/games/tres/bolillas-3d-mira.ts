import { ALTO_DE_SIEMPRE, PUNTAS, altoCon, lugaresEnLaRaya, suave } from "../pixi/bolillas-tierra";
import { CANICAS_MAX, type Datos, type Estancia } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { MARCADOR, anchoMarcador, medidasMarcador, reservaDeMarcas, textoMarcador } from "../pixi/kit/marcador";

/**
 * Dónde está cada persona en Bolillas, desde dónde se mira y qué hora es. Puro y sin three.js: lo usan la vista, su largada, los nombres de
 * la escena de PixiJS y las pruebas, así todos hacen la misma cuenta.
 *
 * El hoyo es el (0, 0): `x` a la derecha, `y` para arriba y `z` hacia quien mira. Un punto del plan (`x`, `y`) es el (`x`, 0, `y`) de acá.
 *
 * Los cuatro lugares quieren decir lo mismo con cualquier cantidad de gente: el banco, atrás (le falta tirar), la raya, a la izquierda (está
 * tirando), al lado del hoyo (va ganando), y el pasto, a la derecha (ya tiró).
 */
export { suave };
export type P3 = readonly [x: number, y: number, z: number];

/** Desde este número, `pantallaDe` de la vista dice dónde está la cabeza de esa persona de la lista. Antes, dónde está su bolilla. */
export const CABEZA_DE = 3000;

const grados = (g: number): number => (g * Math.PI) / 180;

/* ------------------------------------------------------------------ la hora */

/** La hora de cada cuadro: `t` del juego y `tr`, los segundos reales desde el golpe del último lugar (0 antes). */
export interface Hora {
  t: number;
  tr: number;
}
/** Cómo está la luz: `baja` va de 0 (la media tarde del principio) a 1 (el sol bajo del último tiro), `cerca` cierra la sombra alrededor del hoyo en el final, y `golpe` es la luz que sale de él. */
export function luzDe(d: Pick<Datos, "n" | "tiros" | "final" | "tTroya" | "duracion" | "ganadores" | "E">, { t, tr }: Hora): { baja: number; cerca: number; golpe: number } {
  // Baja un poco con cada tiro: se nota que falta menos.
  const hechos = d.tiros.filter((x) => !x.practica), van = hechos.reduce((a, x) => a + suave((t - x.t) / (0.8 * d.E)), 0);
  return { baja: hechos.length ? van / hechos.length : Math.min(1, t / d.duracion), cerca: suave((t - d.final.t) / (2 * d.E)), golpe: suave((tr - (golpesDePremios(d.ganadores.length, d.n).en[0] as number)) / 0.5) };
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
export const esParada = (p: Pick<Pant, "w" | "h">): boolean => p.w < p.h;
/** Hasta cuántas personas en la lista se encuadra a todas. Con más, a las primeras filas. */
export const A_TODAS = 60;

/** El banco: un tronco caído. Dónde está, cuánto mide de alto el asiento, y desde dónde sube la loma de atrás. */
export const BANCO = { x: 0.46, z: -1.42, alto: 0.15 } as const;
const LOMA = { z: -1.5, hasta: 1.75 } as const;
/** Lo que sube la tierra ahí: atrás del banco hay una loma, y así se ve a quien está más atrás. Después baja al valle, y se ven los cerros y el cielo. */
export const lomaEn = (z: number): number => {
  const u = Math.max(0, LOMA.z - z), pasa = u - LOMA.hasta, sube = (x: number): number => (x < 0.2 ? 1.5 * x * x : x < 0.7 ? 0.06 + 0.6 * (x - 0.2) : 0.36 + 0.24 * (x - 0.7));
  return pasa <= 0 ? sube(u) : sube(LOMA.hasta) + 0.24 * pasa - 0.5 * Math.min(pasa, 3) ** 2 - Math.max(0, pasa - 3) * 2.8;
};
/** En una pantalla parada, dónde queda el medio de la gente: la raya está a la izquierda. */
const CENTRO_PARADA = -0.42;
/** Lo que mide cada quien cuando son pocos: se ven más grandes. En una pantalla parada, donde manda el ancho, más todavía. */
export const altoDe = (n: number, parada = false): number => (n <= 3 ? 0.8 : n <= 5 ? 0.76 : n <= 8 ? 0.71 : ALTO_DE_SIEMPRE) * (parada ? 1.2 : 1);

/** Los lugares del banco para `m` personas que miden `alto`: la primera fila sentada y las otras, de pie atrás. `sentada`, si va en el tronco. */
export function enElBanco(m: number, parada: boolean, alto: number): (Puesto & { sentada: boolean })[] {
  const pocos = m <= CANICAS_MAX, junto = alto * (pocos ? (parada ? 0.68 : 0.84) : 0.6), porFila = pocos ? (parada ? Math.min(4, m <= 3 ? m : m <= 6 ? 3 : 4) : m <= 5 ? m : Math.ceil(m / 2)) : Math.ceil(Math.sqrt(m * (parada ? 1.1 : 2.9)));
  const filas = Math.ceil(m / porFila), fondo = alto * (pocos ? 0.62 : 0.56);
  // Con tres o con cinco, corridos medio lugar: si no, quien va ganando se paraba justo delante de quien está al medio.
  const x0 = parada ? CENTRO_PARADA : BANCO.x - (filas === 1 && m % 2 ? junto / 2 : 0);
  return Array.from({ length: m }, (_, i) => {
    const fila = Math.floor(i / porFila), son = fila === filas - 1 ? m - fila * porFila : porFila, j = i % porFila, z = BANCO.z + (fila ? -0.36 * alto - fila * fondo : 0.12), x = x0 + (j - (son - 1) / 2 + (parada ? (fila % 2 ? 0.25 : -0.25) : son === porFila && fila % 2 ? 0.5 : 0)) * junto;
    return { x, y: lomaEn(z), z, giro: Math.atan2(-x * 0.5, 2.2), alto, sentada: fila === 0 };
  });
}
/** Al lado del hoyo van quienes tienen la suya adentro: `m` lugares, y uno más para quien tira el último. Con uno, cada uno de un lado. */
export function alLadoDelHoyo(cual: number, m: number, alto: number): Puesto {
  if (m <= 1) return cual === 0 ? { x: 0.5, y: 0, z: -0.16, giro: -0.42, alto } : { x: -0.48, y: 0, z: -0.2, giro: 0.42, alto };
  const son = m + 1, chico = alto * (m > 6 ? 0.78 : m > 3 ? 0.88 : 1), junto = 0.62 * chico, abre = grados(son > 6 ? 200 : 160), r = Math.max(0.6 + 0.012 * m, (junto * (son - 1)) / abre), a = grados(son > 6 ? 8 : -8) - (abre * cual) / (son - 1);
  const x = r * Math.cos(a), z = 0.86 * r * Math.sin(a);
  return { x, y: 0, z, giro: Math.atan2(-x, 0.9 - z), alto: chico };
}
/**
 * El pasto, del otro lado del hoyo: el lugar `cual` de `m`, en filas. En una pantalla ancha va a la derecha, y en una parada, adelante, a los dos
 * costados. Ahí quedan de perfil, para que no se les vea solo la espalda.
 */
export function enElPasto(cual: number, m: number, parada: boolean, alto: number): Puesto {
  const pocos = m <= 11, junto = alto * (pocos ? 0.68 : 0.58), fila = alto * (pocos ? 0.72 : 0.56);
  if (parada) {
    // Mitad de cada lado, y en el medio queda libre: por ahí mira la cámara al hoyo en el final.
    const lado = cual % 2 ? 1 : -1, i = Math.floor(cual / 2), cols = pocos ? 1 : Math.max(2, Math.min(5, Math.ceil(Math.sqrt(m / 9)))), j = i % cols, k = Math.floor(i / cols);
    const x = (lado > 0 ? 0.7 : -1.1) + lado * (j + (k % 2 ? 0.3 : 0)) * alto * 0.5, z = (lado > 0 ? 0.6 : 0.86) + k * fila * (pocos ? 0.66 : 0.86) + (j % 2) * fila * 0.43;
    return { x, y: 0, z, giro: -lado * 1.35, alto };
  }
  const cols = pocos ? (m <= 4 ? 2 : 3) : Math.max(3, Math.ceil(Math.sqrt(m / 1.9))), filas = Math.ceil(m / cols);
  // Se llena desde el hoyo hacia afuera, y del medio hacia las puntas.
  const j = cual % cols, k = Math.floor(cual / cols), medio = pocos ? 0.02 : -0.2, renglon = fila * (pocos ? 0.82 : 1);
  const f = (k % 2 ? 1 : -1) * Math.ceil(k / 2) + (filas % 2 ? 0 : 0.5), x = 1.16 + j * junto + (k % 2 ? junto * 0.4 : 0), z = medio + f * renglon;
  return { x, y: lomaEn(z), z, giro: Math.atan2(-x, 1.5 - 0.6 * z), alto };
}
/**
 * En una pantalla parada, quienes ganan caen adelante, justo donde estaba el pasto: los demás se corren atrás, a los dos costados del hoyo, y
 * desde ahí aplauden. `cual`, su lugar en el pasto.
 */
export function atrasEnElPasto(cual: number, m: number, alto: number, premios: number): Puesto {
  const lado = cual % 2 ? 1 : -1, i = Math.floor(cual / 2), cols = m <= 11 ? 2 : Math.min(4, Math.ceil(Math.sqrt(m / 8))), k = Math.floor(i / cols), x = lado * ((premios > 1 ? 0.92 : 0.6) + ((i % cols) + (k % 2 ? 0.4 : 0)) * (premios > 1 ? 0.56 : 0.38) * alto);
  return { x, y: 0, z: 0.42 - k * 0.5 * alto, giro: -lado * 0.5, alto };
}
/** Hasta dónde llega la tierra pisada, por dónde entra el pasto, y dónde va el banco y cuánto mide. */
export interface Claro {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  banco: { x: number; largo: number };
}
export function claroDe(n: number, parada: boolean): Claro {
  const alto = n > CANICAS_MAX ? altoCon(n) : altoDe(n, parada), sentados = enElBanco(n, parada, alto).filter((q) => q.sentada).map((q) => q.x), x0 = Math.min(...sentados), x1 = Math.max(...sentados);
  const banco = { x: (x0 + x1) / 2, largo: x1 - x0 + 0.9 * Math.max(alto, 0.5) };
  return parada ? { x0: -2.3, x1: 1.3, z0: -1.6, z1: 0.92, banco } : { x0: -2.5, x1: 1.02, z0: -1.6, z1: 1.35, banco };
}
/** Dónde se arrodilla quien tira desde `s` (un punto de la raya): atrás de su bolilla, de cara al hoyo. */
export function enLaRaya(s: { x: number; y: number }, alto: number): Puesto {
  const l = Math.hypot(s.x, s.y) || 1, atras = 0.55 * alto;
  return { x: s.x + (s.x / l) * atras, y: 0, z: s.y + (s.y / l) * atras, giro: Math.atan2(-s.x, -s.y), alto };
}
/** Dónde tiene su bolilla quien está sentado en el pasto: brilla en la tierra, al lado. */
export const suLuz = (q: Puesto): P3 => [q.x + 0.33 * q.alto * Math.sin(q.giro) + 0.2 * q.alto * Math.cos(q.giro), q.y, q.z + 0.33 * q.alto * Math.cos(q.giro) - 0.2 * q.alto * Math.sin(q.giro)];

/** El lugar de esa estancia de una persona, y si ahí está sentada. */
export function lugarDe(d: Pick<Datos, "n" | "ganadores" | "finalistas" | "tAchica" | "tandas" | "E">, quien: number, e: Estancia, parada: boolean): Puesto & { sentada: boolean } {
  const grande = altoDe(d.n, parada), M = d.ganadores.length, chico = altoCon(d.n);
  if (e.donde === "banco") {
    // Quienes siguen después de los grupos se juntan adelante, todos en el banco.
    if (d.tandas.length && e.desde >= d.tAchica - 1e-6) return enElBanco(CANICAS_MAX, parada, altoDe(CANICAS_MAX, parada))[d.finalistas.indexOf(quien)] as Puesto & { sentada: boolean };
    return enElBanco(d.n, parada, d.n > CANICAS_MAX ? chico : grande)[e.cual] as Puesto & { sentada: boolean };
  }
  const deTanda = d.tandas.length > 0 && e.desde < d.tAchica, alto = deTanda ? chico : grande;
  if (e.donde === "raya") {
    const m = e.de ?? 0, mide = m > 7 && !deTanda ? 0.5 : alto;
    return { ...enLaRaya(m ? (lugaresEnLaRaya(m, mide)[e.cual] as { x: number; y: number }) : (PUNTAS[e.cual] as { x: number; y: number }), mide), sentada: false };
  }
  if (e.donde === "hoyo") return { ...alLadoDelHoyo(e.cual, M, grande), sentada: false };
  const caben = d.n - M;
  return { ...enElPasto(e.cual, Math.max(1, caben), parada, d.n > CANICAS_MAX ? chico : grande), sentada: true };
}
/** Todos los del pasto, para el encuadre. */
export const elPasto = (n: number, premios: number, parada: boolean): Puesto[] => {
  const m = Math.max(0, n - premios);
  return Array.from({ length: Math.min(m, A_TODAS) }, (_, i) => enElPasto(i, m, parada, n > CANICAS_MAX ? altoCon(n) : altoDe(n, parada)));
};

/** Con más de tres premios en una pantalla parada: cuánto se adelantan los tres primeros, para que entren filas atrás. */
const seAdelantan = (premios: number, parada: boolean): number => (!parada || premios <= 3 ? 0 : premios <= 7 ? 0.6 : 1.05);
/**
 * Delante del hoyo, donde caen de un salto quienes ganan: el primero al medio, el segundo a la izquierda y el tercero a la derecha.
 * Del cuarto en adelante, más chicos: a los costados, o en una pantalla parada, en filas atrás y entre los de adelante, como en una foto
 * de equipo. Si se quedaban en su lugar, en un celular los tapaba el cartel.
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
/** Lo que dura el salto de quien gana hasta adelante, en segundos reales. */
export const SALTO = 0.55;
/** Dónde está quien ganó a los `pasa` segundos de su golpe: salta y cae adelante. */
export function saltoDeGanar(q: Puesto, lugar: number, premios: number, parada: boolean, pasa: number): Puesto {
  const u = Math.min(1, pasa / SALTO);
  return entre(q, puestoDeGanar(lugar, premios, parada), u * (2 - u) * 0.5 + suave(u) * 0.5, 0.42);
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
    // Corrida un poco se ve bien. Más que eso el hoyo queda a un costado, y conviene mirar de más lejos.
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

/** Desde cuántos grados se mira, el lente, y desde cuántos el último tiro. */
const MIRADA = {
  ancha: { eleva: 18, ultimo: 14, lente: 42 },
  parada: { eleva: 37, ultimo: 24, lente: 50 },
  acostada: { eleva: 21, ultimo: 15, lente: 44 },
} as const;
const formaDe = (p: Pick<Pant, "w" | "h">): keyof typeof MIRADA => (p.w < p.h ? "parada" : p.h < 520 ? "acostada" : "ancha");

/** Las cabezas, con lugar para lo que llevan. */
const cabezas = (ps: readonly Puesto[], sobra = 1.1): P3[] => ps.flatMap((q): P3[] => [[q.x - 0.27 * q.alto, q.y + q.alto * sobra, q.z], [q.x + 0.27 * q.alto, q.y + q.alto * sobra, q.z]]);
const pies = (ps: readonly Puesto[]): P3[] => ps.flatMap((q): P3[] => [[q.x - 0.25 * q.alto, q.y, q.z + 0.3 * q.alto], [q.x + 0.25 * q.alto, q.y, q.z + 0.3 * q.alto]]);
/**
 * Lo que cada pantalla deja libre: debajo de la barra y arriba del relator. Arriba de las cabezas queda una franja para el cielo y los
 * cerros, y con más de doce, para los nombres del grupo que tira.
 */
const libre = (p: Pant, n: number): Marco => ({ x0: p.w * 0.02, y0: p.top + (p.bottom - p.top) * cieloDe(p, n), x1: p.w * 0.98, y1: p.bottom - 6 * p.k });
/** Qué parte del alto libre queda para el cielo. */
export const cieloDe = (p: Pick<Pant, "w" | "h">, n: number): number => (n > CANICAS_MAX ? (esParada(p) ? 0.4 : 0.24) : esParada(p) ? 0.17 : 0.13);
/** Lo que ocupa de más el relator cuando nombra a varios: un renglón, y en una pantalla parada, dos. */
export const renglonesDeMas = (p: Pant, premios: number): number => (premios < 3 ? 0 : (esParada(p) ? 48 : 56) * p.k);

/** La toma de toda la ronda: el banco, la raya, el hoyo y el pasto entran siempre, y las caras del banco quedan fuera del contador. */
export function tomaDelLugar(p: Pant, n: number, premios: number, enLista = n): Toma {
  const parada = esParada(p), { eleva, lente } = MIRADA[formaDe(p)], alto = n > CANICAS_MAX ? altoCon(n) : altoDe(n, parada), banco = enElBanco(Math.min(n, A_TODAS), parada, alto);
  const raya = n > CANICAS_MAX ? lugaresEnLaRaya(Math.min(20, Math.ceil(n / (n <= 24 ? 2 : 3))), alto).map((s) => enLaRaya(s, alto)) : PUNTAS.map((s) => enLaRaya(s, alto)), pasto = elPasto(n, premios, parada);
  // Con varios premios, las primeras tiran todas juntas: su fila también entra, y quienes la rodean cuando el hoyo está lleno.
  const mide = premios > 7 ? 0.5 : alto, juntas = premios > 1 && n <= CANICAS_MAX ? lugaresEnLaRaya(premios, mide).map((s) => enLaRaya(s, mide)) : [], duenos = Array.from({ length: Math.max(1, premios) + 1 }, (_, i) => alLadoDelHoyo(i, premios, alto));
  return encuadrar(p, eleva, lente, [...cabezas(banco), ...cabezas([...raya, ...juntas], 0.95), ...pies([...raya, ...juntas]), ...cabezas(pasto, 0.9), ...pies(pasto), ...cabezas(duenos), [-0.3, 0, 0.42], [0.3, 0, 0.42]], libre(p, n), 0.6, { caras: [...banco, ...raya], tapa: delContador(p, enLista), abajo: true });
}

/**
 * La cámara en cada segundo. Baja desde las hojas al empezar, mira el lugar entero mientras se tira, se acerca al hoyo en el último tiro y,
 * con el golpe, se abre con quienes ganan adelante. Es una función de la hora: no guarda nada.
 */
export function crearMira(d: Datos, p: Pant): (h: Hora) => Toma {
  const parada = esParada(p), forma = MIRADA[formaDe(p)], premios = d.ganadores.length, golpes = golpesDePremios(premios, d.n).en, alto = Math.max(1, p.bottom - p.top), E = d.E;
  const todo = tomaDelLugar(p, d.n, premios), doce = d.n > CANICAS_MAX ? tomaDelLugar(p, CANICAS_MAX, premios, d.n) : todo;
  // Al empezar, desde arriba y entre las hojas.
  const l = Math.hypot(todo.pos[1], todo.pos[2] - todo.mira[2]), arriba: Toma = parada ? { ...todo, pos: [todo.pos[0], todo.pos[1] + 0.12 * l, todo.pos[2] - 0.1 * l] } : { ...todo, pos: [todo.pos[0] - 0.4, l * 0.7, todo.mira[2] + l * 0.75], mira: [todo.mira[0] - 0.08, 0.16, todo.mira[2] - 0.1] };
  // El último tiro: el hoyo y sus dueños, uno a cada lado, bien de cerca y desde más abajo.
  const grande = altoDe(d.n, parada), duenos = Array.from({ length: premios + 1 }, (_, i) => alLadoDelHoyo(i, premios, grande)), r = d.final.r + 0.12, borde: P3[] = [[-r, 0, r], [r, 0, r], [0, 0, r + 0.1]];
  const ultimo = encuadrar(p, forma.ultimo, forma.lente, [...cabezas(duenos), ...borde], { x0: p.w * 0.08, y0: p.top + alto * 0.12, x1: p.w * 0.92, y1: p.bottom - alto * 0.04 }, 1.2, { caras: duenos, tapa: delContador(p, d.n), abajo: false });
  const elHoyo = encuadrar(p, forma.ultimo + 9, forma.lente, [...cabezas(duenos, 1.1), ...borde], { x0: p.w * 0.1, y0: p.top + alto * 0.02, x1: p.w * 0.9, y1: p.bottom - alto * 0.03 }, 1, { caras: duenos, tapa: delContador(p, d.n), abajo: false });
  const tUltimo = (d.tiros.find((x) => x.como === "vueltas")?.tTira ?? d.final.t) + 0.1 * E;
  // Quienes ganan, adelante y abajo del cartel.
  const adelante = Array.from({ length: premios }, (_, i) => puestoDeGanar(i, premios, parada)), brazo = parada && premios > 1 ? 0.5 : 0.42;
  const piso = p.bottom - 34 * p.k - renglonesDeMas(p, premios), techo = Math.min(p.cartel === undefined ? p.top + alto * (parada ? 0.44 : 0.42) : p.cartel + 18 * p.k, piso - 0.2 * p.h);
  const final = encuadrar(
    p, parada ? (premios > 1 ? 32 : 22) : 19, forma.lente,
    adelante.flatMap((q, i) => (i < 3 ? [{ q, aire: 1.32 }] : [{ q, aire: 1.6 }, { q: { ...q, x: -q.x }, aire: 1.6 }])).flatMap(({ q, aire }): P3[] => [[q.x - brazo * q.alto, 0, q.z + 0.1], [q.x + brazo * q.alto, q.alto * aire, q.z]]),
    { x0: p.w * 0.06, y0: techo + (premios > 1 ? 0 : 0.12) * (piso - techo), x1: p.w * 0.94, y1: piso }, 1.6,
  );
  /** De dónde salta cada quien que gana: de al lado del hoyo, en el lugar que le tocó. Se mira recién con su golpe. */
  const salen = d.ganadores.slice(0, 3).map((i) => lugarDe(d, i, (d.estancias[i] as Estancia[]).at(-1) as Estancia, parada));
  return ({ t, tr }) => {
    let c = mezclar(arriba, todo, suave(t / (2.4 * E)));
    if (doce !== todo) c = mezclar(c, doce, suave((t - d.tAchica) / (1.1 * E)));
    c = mezclar(c, ultimo, suave((t - tUltimo) / (0.9 * E)));
    c = mezclar(c, elHoyo, suave((t - d.final.t - 0.5 * E) / (2.2 * E)));
    if (!(tr > 0 || t >= d.duracion)) return c;
    const primero = golpes[premios - 1] ?? 0;
    c = mezclar(c, final, suave((tr - primero) / 0.65));
    // Sigue el salto de quien gana: el cartel cae en ese mismo momento, y su cara no pasa por detrás ni un cuadro.
    const baja = adelante.slice(0, 3).reduce((mas, q, lugar) => {
      const pasa = tr - (golpes[lugar] as number), cabeza = pasa > 0 ? saltoDeGanar(salen[lugar] as Puesto, lugar, premios, parada, pasa) : null;
      if (!cabeza) return mas;
      const falta = techo - enPantalla(c, p, [cabeza.x, cabeza.y + 1.2 * cabeza.alto, cabeza.z]).y, margen = 12 * p.k;
      return Math.max(mas, suave(pasa / 0.12) * (falta <= -margen ? 0 : falta >= margen ? falta : (falta + margen) ** 2 / (4 * margen)));
    }, 0);
    return baja ? { ...c, cy: c.cy + baja } : c;
  };
}
