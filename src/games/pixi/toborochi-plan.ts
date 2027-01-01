import { acotar, hashDe, sembrar } from "./kit/azar";
import type { FinalParaElVideo } from "../para-el-video";
import { decisivo as momentoDecisivo, primeraQueDejaSoloPremiados } from "./decisivo";
import { planoEntero } from "./kit/director";
import { PRIORIDAD } from "./kit/guion";
import { caraDelShow } from "../cara";
import { nombresDelJuego } from "../nombres";
import { PRIORIDAD_SIEMPRE } from "../tres/etiquetas";
import { distanciaDe } from "../tres/toborochi-3d-mapa";
import type { Arc, Caja, Contexto, Kit, LineaGuion, Momentos, Plan, Respuestas, Zona } from "./kit/tipos";
import { GIRO_DEL_FINAL, apartar, cajaDeFlor, cajaDelArbol, conMarcador, disposicion, enElPiso, geoDe, ladoDelContador, puntoDe, radioCon, rondaDe, type Disposicion, type Geo, type Lugar } from "./toborochi-arbol";

/**
 * El Toborochi: el plan, puro.
 *
 * El colibrí busca su flor. Cada persona está sentada en la suya, en la copa de un
 * toborochi. El surazo pasa en ráfagas: una ola de viento dobla **la copa entera**
 * (nunca una flor sola) y, a su paso, suelta a las que la ronda descartó, que bajan
 * colgadas de su flor. Quedan dos; el colibrí va de una a la otra y toma de la que
 * ya era la suya. Con varios premios quedan arriba **todas las que ganan**, y las
 * visita del último lugar al primero. Todo esto es la dramatización de un resultado
 * que llega dado (`ctx.ganadores`): el plan no decide nada, solo lo cuenta.
 *
 * Qué NO puede delatar a quien gana (`docs/juegos/toborochi.md`, "Los delatores"):
 *
 * - la ola dobla toda la copa, igual para todas; las flores que tiemblan fuerte
 *   se sortean entre **todas** las que siguen, también las que van a caer;
 * - ninguna rama se vacía antes de la última ola;
 * - el colibrí visita a las dos; la primera visitada gana la mitad de las veces;
 * - la cámara encuadra el árbol entero, nunca a una sola.
 *
 * Sin DOM, sin reloj y sin `Math.random`: la misma ronda cuenta lo mismo en
 * cualquier equipo, y se prueba en Node (`toborochi-plan.test.ts`).
 */

/* ------------------------------------------------------------------ los tiempos */
/** Se abren las flores. */
export const T_FLORECE = 2.5;
/** Cada tanda de nombres de la brisa, y cuántos nombres entran en una. */
export const T_TANDA = 1.5;
export const POR_TANDA = 8;
/** Hasta cuánta gente hay tandas: con más no entran los nombres. */
export const LISTA_MAX = 64;
/** Lo que dura una ráfaga sin contar las flores que suelta, y lo que suma cada una (hasta `OLA_EXTRA_MAX`). */
export const T_OLA = 2.8;
export const OLA_POR_CAIDA = 0.12;
export const OLA_EXTRA_MAX = 0.8;
/** La calma entre ráfagas. */
export const T_CALMA = 1.0;
/** "Quedan dos": el viento para en seco. */
export const T_QUEDAN = 1.2;
/** El colibrí: entra, se suspende frente a una flor, va a la otra, y al final calla antes de posarse. */
export const T_ENTRADA = 1.1;
export const T_HOVER = 0.95;
export const T_TRASIEGO = 0.5;
export const T_SILENCIO = 0.4;
/** Con varios premios: cada cuánto pasa de una flor a la otra, cuánto se queda en cada una y cuándo toma. Desde ahí esa persona ya festeja. */
export const T_VISITA = 0.7;
export const T_QUEDA = 0.42;
export const T_TOMA = 0.3;
/** Cuánto queda escrito, por lo menos, «¡Gana Ana!» antes de la frase que sigue: con menos no se llega a leer. */
export const T_SE_LEE = 0.65;
/** Hasta cuántos premios tienen cada uno su visita, y hasta cuántos una pasada, flor por flor, que dura `T_PASADA_FLORES` como mucho. */
export const VISITA_CADA_UNA = 3;
export const PASADA_MAX = 10;
export const T_PASADA_FLORES = 2.9;
/** Con más, los que no son de los tres primeros se encienden juntos, este rato después de que el colibrí levanta vuelo. */
export const T_JUNTOS = 0.6;
/** Dentro de una ráfaga: cuándo termina de nublarse y llega la ola, y cuánto tarda en cruzar la copa. */
export const OLA_LLEGA = 0.9;
export const OLA_CRUZA = 1.4;
/**
 * El giro del arco pasa en la última ráfaga, antes de que se suelte ninguna: a esta hora de la ráfaga el relator nombra a
 * la flor, y la ola llega `T_GIRO` más tarde. Así, cuando se la nombra, siguen en el árbol todas las que esa ráfaga se va
 * a llevar: con la ola ya pasando, muchas veces quedaban solo las dos finalistas y la nombrada era una de ellas.
 */
export const GIRO_NOMBRA = 1.5;
export const T_GIRO = 0.65;
/** Desde «quedan dos», las dos finalistas quedan por lo menos a esta distancia, de centro a centro, en radios de flor. */
export const SEPARACION = 3;
/** Lo que tardan en separarse, en segundos de juego. */
export const T_APARTE = 0.5;

/** Cuántas ráfagas hay con `n` personas: 1 con 2, 2 hasta 7, 3 hasta 18, 4 hasta 42, 5 hasta 102 y 6 con más. */
export const olasPara = (n: number): number => (n <= 2 ? 1 : n <= 7 ? 2 : n <= 18 ? 3 : n <= 42 ? 4 : n <= 102 ? 5 : 6);

/**
 * Cuántas flores se lleva cada ráfaga: la mitad en la primera, un poco más del resto en las siguientes y lo que quede
 * en la última (con 18, 8, 5 y 3). Con menos flores que ráfagas, una de práctica que no se lleva a nadie. Siempre suma `f`.
 */
export function repartir(f: number, olas: number): number[] {
  if (f <= 0) return [0];
  if (olas <= 1) return [f];
  if (f < olas) return [0, ...new Array<number>(f).fill(1)];
  const out: number[] = [];
  let resto = f;
  for (let j = 0; j < olas - 1; j++) {
    const take = acotar(Math.round(resto * (0.5 + 0.1 * j)), 1, resto - (olas - 1 - j));
    out.push(take);
    resto -= take;
  }
  out.push(resto);
  return out;
}

export interface Ola {
  j: number;
  t0: number;
  t1: number;
  /** Cuántos segundos después de empezar llega la ola a la copa: `OLA_LLEGA`, o más tarde si antes pasa el giro del arco. */
  llega: number;
  /** Las que suelta, en el orden en que cruza el frente. */
  cae: number[];
  /** Las flores que tiemblan fuerte: entre todas las que siguen, también las que no caen. */
  tiembla: number[];
  /** Una ráfaga de práctica no se lleva a nadie. */
  practica: boolean;
  ultima: boolean;
}

export interface Calma {
  j: number;
  t0: number;
  t1: number;
}

export interface Visita {
  quien: number;
  /** Cuándo llega y se suspende frente a la flor. */
  llega: number;
  /** Cuándo se va a la otra (en la última, cuándo calla el zumbido). */
  sale: number;
  /** De qué lado se suspende: -1 a la izquierda, 1 a la derecha. */
  lado: 1 | -1;
  /** Con varios premios, cuándo toma de esta flor. Infinito si no toma, o si es la última: esa es la del golpe. */
  toma: number;
}

/** Una flor que cuelga de un hilo y aguanta. */
export interface Hilo {
  quien: number;
  t0: number;
  t1: number;
}

/** Una flor que se cae y se engancha más abajo. */
export interface Engancha {
  quien: number;
  t: number;
  /** Cuánto baja, en la copa unitaria. */
  dv: number;
}

export interface Datos {
  n: number;
  ganador: number;
  rival: number;
  /** Quienes ganan, del primer lugar al último. */
  ganan: number[];
  /** Quienes siguen en el árbol hasta el final: la ganadora y la rival o, con varios premios, todas las que ganan. */
  arriba: number[];
  /** Con varios premios, cuándo se enciende cada una. Infinito para el primer lugar, que se enciende con el golpe, y para quien no gana. */
  tPremio: number[];
  arco: Arc;
  /** La tapada: las dos últimas se quedan sin nombre. */
  sinNombres: boolean;
  dis: Disposicion;
  /** El lugar de cada persona en la copa. */
  lugar: Lugar[];
  olas: Ola[];
  calmas: Calma[];
  /** Cuándo se desprende cada flor (infinito si se queda), y por qué. */
  tCae: number[];
  causa: ("" | "viento")[];
  /** Cuánto tarda en llegar al suelo. */
  durCaida: number[];
  /** Quién lleva su nombre en vuelo: las que más se ven, no más de `VUELO_MAX` por ráfaga. */
  vuelo: boolean[];
  hilos: Hilo[];
  engancha: Engancha | null;
  /** Una tanda tras otra, de a ocho. */
  tTandas: [number, number] | null;
  tOla0: number;
  tQuedan0: number;
  tColibri0: number;
  visitas: Visita[];
  /** Cuando el colibrí deja a la ganadora y mete el pico: el golpe de la cámara cae poco después. */
  tPico: number;
  /**
   * De qué lado queda la ganadora respecto de la rival desde «quedan dos» (-1 a la izquierda, 1 a la derecha): el de su
   * lugar en el árbol o, si las dos están casi en la misma vertical, el que sortea la ronda. Nunca sale de quién gana.
   */
  ladoGanador: 1 | -1;
  /** La hora en que calla el zumbido antes de posarse. */
  tCalla: number;
  /** El colibrí lejano de la primera calma. */
  lejos: [number, number] | null;
}

/** La nota larga del final de cada ráfaga: sube con la luz de la panza del árbol. */
const NOTAS_DE_LA_PANZA = [5, 7, 8, 10, 12] as const;

/** Cuántos nombres vuelan con sus flores en una misma ráfaga. */
export const VUELO_MAX = 10;


/**
 * El momento decisivo del Toborochi (`decisivo.ts`), en segundos de juego. Lo primero de:
 *
 * - el colibrí: alterna entre las dos que quedan y su última visita es siempre a la ganadora;
 * - con dos premios o más, la ráfaga que deja en el árbol solo a quienes ganan.
 */
export function decisivoDelToborochi(d: DatosDelFinal, ganadores: readonly number[]): number {
  return momentoDecisivo(d.tColibri0, quedanSoloPremiados(d, ganadores));
}

type DatosDelFinal = { n: number; olas: readonly Pick<Ola, "t0" | "cae">[]; tColibri0: number };

/** Cuándo llega la ráfaga que deja en el árbol solo a quienes ganan, o `Infinity`: desde que empieza, o desde el momento que diga `cuando`. */
function quedanSoloPremiados(d: DatosDelFinal, ganadores: readonly number[], cuando = (o: Pick<Ola, "t0" | "cae">): number => o.t0): number {
  const fuera = new Set<number>();
  const tramos = d.olas.map((o) => {
    for (const q of o.cae) fuera.add(q);
    return { desde: cuando(o), siguen: Array.from({ length: d.n }, (_, i) => i).filter((i) => !fuera.has(i)) };
  });
  return primeraQueDejaSoloPremiados(tramos, new Set(ganadores), d.n);
}

/** El colibrí ya está frente a la primera flor que visita, y la mitad de las veces esa no es la que gana. */
const FRENTE_A_LA_PRIMERA = 1.7;
/** La ráfaga llega a la copa y tiemblan todas. Todavía no se soltó ninguna. */
const TIEMBLAN_TODAS = OLA_LLEGA - 0.1;

/**
 * Cómo termina, para el video del sorteo. Con un premio, el colibrí frente a la primera. Con más quedan en el árbol todas las que ganan:
 * la foto es la última ráfaga, con alguien que no gana todavía arriba, y desde ahí no se escribe ningún nombre. Si ganan todas, justo
 * antes de que se encienda la primera.
 */
export function finalDelToborochi(d: DatosDelFinal & { tPremio: readonly number[] }, ganadores: readonly number[]): FinalParaElVideo {
  const quedan = quedanSoloPremiados(d, ganadores);
  return { foto: quedan < d.tColibri0 ? quedan + TIEMBLAN_TODAS : Math.min(d.tColibri0 + FRENTE_A_LA_PRIMERA, ...d.tPremio.map((t) => t - 0.1)), sinNombres: quedan };
}

/**
 * Dónde se ve el árbol en el golpe: debajo del cartel de siempre, hasta donde estaba el relator, que ahí ya calló, con un premio o con
 * varios. Con la cara nueva
 * del show no hay cartel, y la cámara no se mueve.
 */
function debajoDelCartel(k: Kit, premios: number): Zona {
  const p = k.pantalla(), cartel = caraDelShow() ? 0 : (k.S?.placaBajo?.(premios) ?? 0);
  return { x0: 0, x1: p.w, y0: cartel || 0, y1: cartel ? p.h - 10 * p.k : p.bottom };
}

/**
 * Lo que la cámara encuadra en `zona` para que se vean el árbol entero, las que quedan en él y toda la ronda, con `cuantos` abajo. En el 3D lo de adelante
 * está más cerca de quien mira, así que al alejarse no se achica igual que el árbol: se cuenta con la misma perspectiva.
 */
export function cajaDelFinal(d: Finalistas, g: Geo, cuantos: number, zona: Zona): Caja {
  const D = distanciaDe(g.h), ojo = (g.top + g.bottom) / 2, alto = Math.max(1, g.suelo - ojo), arriba = Math.min(g.top, g.cima);
  const seno = Math.sin(GIRO_DEL_FINAL), coseno = Math.cos(GIRO_DEL_FINAL), abajo = 1.05 * g.r * enElPiso(g, cuantos), R = 1.05 * finalDe(d, g).r;
  // Dónde pisa cada quien en el mundo. Sin nadie abajo, el pie del árbol.
  const pisan = [{ X: 0, Z: 0, radio: g.copa.ancho / 2 }, ...d.arriba.map((i) => ({ X: lugarFinal(d, g, i).x - g.cx, Z: 0, radio: R })), ...rondaDe(g, cuantos).map((l) => {
    const k = alto / Math.max(alto, l.y - ojo);
    return { X: (l.x - g.cx) * k, Z: D * (1 - k), radio: abajo };
  })];
  let z = 1.2, camY = ojo;
  for (; z > 0.4; z -= 0.01) {
    camY = arriba + (g.h / 2 - zona.y0) / z;
    const entra = pisan.map(({ X, Z, radio }) => {
      const lejos = D / z - Z * coseno - X * seno;
      return { lejos, costado: (D * (Math.abs(X * coseno - Z * seno) + radio)) / lejos, pies: g.h / 2 + (D * (g.suelo - camY)) / lejos };
    });
    const pies = Math.max(...entra.map((p) => p.pies)), cerca = Math.min(...entra.map((p) => p.lejos));
    if (Math.max(...entra.map((p) => p.costado)) > (g.w / 2) * 0.985 || pies > zona.y1 - 4 * g.k) continue;
    // Lo que sobra a lo alto se reparte arriba y abajo.
    camY -= ((zona.y1 - 4 * g.k - pies) / 2) * (cerca / D);
    break;
  }
  return { x: g.cx - g.w / 2 / z, w: (zona.x1 - zona.x0) / z, y: camY + (zona.y0 - g.h / 2) / z, h: (zona.y1 - zona.y0) / z };
}

export function planToborochi(ctx: Contexto): Plan<Datos> {
  const n = Math.max(1, ctx.nombres.length);
  const ganador = ctx.ganadores[0] ?? 0;
  // La historia del director de emoción: su arco da el sabor de la cámara y del foco.
  // El plan la pide acá, antes de gastar el azar en otra cosa: así el orden es siempre el mismo.
  const historia = ctx.historia(Math.max(2, n), ganador % Math.max(2, n));
  const arco = historia.arc;
  const azar = (etiqueta: string): number => ctx.azar(`toborochi:${etiqueta}`);
  /** Un generador sembrado por etiqueta: no gasta el `rng` de la ronda. */
  const rnd = (etiqueta: string): (() => number) => sembrar(Math.floor(azar(etiqueta) * 2 ** 31));

  /* ------------------------------------------------------ quiénes se quedan arriba */
  // Con varios premios, todas las que ganan, y la rival es la segunda. Sin ellos, la ganadora y la rival que escribió la historia.
  let rival = ctx.ganadores[1] ?? historia.rival % Math.max(1, n);
  if (n > 1 && rival === ganador) rival = (ganador + 1) % n;
  const ganan = [...new Set([ganador, ...ctx.ganadores])].filter((i) => i >= 0 && i < n);
  const varios = ganan.length > 1;
  const finalistas = varios ? ganan : [...new Set([ganador, rival])];
  const seQuedan = new Set(finalistas);
  const esFinalista = (i: number): boolean => seQuedan.has(i);
  const sinNombres = arco === "tapada";

  /* ---------------------------------------------------------------- el árbol */
  const dis = disposicion(n);
  // Cada persona en una flor: un reparto sembrado de la lista entera, así quien gana puede quedar en cualquier rama.
  const rl = rnd("lugares");
  const perm = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rl() * (i + 1));
    [perm[i], perm[j]] = [perm[j] as number, perm[i] as number];
  }
  const lugar: Lugar[] = perm.map((s) => dis.lugares[s] as Lugar);

  /* ------------------------------------------------------- las ráfagas y sus bajas */
  const pool = Array.from({ length: n }, (_, i) => i).filter((i) => !esFinalista(i));
  let olasN = olasPara(n) + (arco === "duelo" ? 1 : 0);
  const cuentas = repartir(pool.length, olasN);
  olasN = cuentas.length;
  // Quienes sostienen una rama hasta la última ráfaga. Las finalistas nunca caen.
  const guardia = new Array<number>(dis.ramas).fill(0);
  for (const i of pool) guardia[(lugar[i] as Lugar).rama] = (guardia[(lugar[i] as Lugar).rama] as number) + 1;
  for (const i of finalistas) guardia[(lugar[i] as Lugar).rama] = (guardia[(lugar[i] as Lugar).rama] as number) + 1000;
  // Cada rama sin finalistas guarda una flor para la última ráfaga: esa ráfaga tiene que ser lo bastante grande.
  const libres = guardia.filter((g) => g > 0 && g < 1000).length;
  while (olasN > 1 && (cuentas[olasN - 1] as number) < libres) {
    let m = 0;
    for (let j = 1; j < olasN - 1; j++) if ((cuentas[j] as number) > (cuentas[m] as number)) m = j;
    if ((cuentas[m] as number) <= 0) break;
    cuentas[m] = (cuentas[m] as number) - 1;
    cuentas[olasN - 1] = (cuentas[olasN - 1] as number) + 1;
  }

  // Quién cae en cada ráfaga: la lista sembrada, sin vaciar ninguna rama antes de la última.
  const rc = rnd("cola");
  const cola = [...pool];
  for (let i = cola.length - 1; i > 0; i--) {
    const j = Math.floor(rc() * (i + 1));
    [cola[i], cola[j]] = [cola[j] as number, cola[i] as number];
  }
  const sale = new Set<number>();
  const saleDe = (i: number): void => {
    sale.add(i);
    const r = (lugar[i] as Lugar).rama;
    guardia[r] = (guardia[r] as number) - 1;
  };

  const caeEn: number[][] = [];
  for (let j = 0; j < olasN; j++) {
    const ultima = j === olasN - 1;
    const queda = cola.filter((i) => !sale.has(i));
    let toma: number[];
    if (ultima) toma = queda;
    else {
      toma = [];
      for (const i of queda) {
        if (toma.length >= (cuentas[j] as number)) break;
        // No se lleva a la última que le queda a su rama.
        if ((guardia[(lugar[i] as Lugar).rama] as number) <= 1) continue;
        toma.push(i);
        saleDe(i);
      }
      // Si por las ramas no alcanzó, se completa con las que haya: la regla es lo mejor que se pueda, no una trampa.
      for (const i of queda) {
        if (toma.length >= (cuentas[j] as number)) break;
        if (!toma.includes(i)) {
          toma.push(i);
          saleDe(i);
        }
      }
    }
    if (ultima) for (const i of toma) saleDe(i);
    caeEn.push(toma);
  }

  /* ----------------------------------------------------------- los tiempos */
  const nT = n >= 2 && n <= LISTA_MAX ? Math.ceil(n / POR_TANDA) : 0;
  const tTandas: [number, number] | null = nT > 0 ? [T_FLORECE, T_FLORECE + nT * T_TANDA] : null;
  let t = tTandas ? tTandas[1] : T_FLORECE + 0.4;
  const tOla0 = t;
  const olas: Ola[] = [];
  const calmas: Calma[] = [];
  const tCae = new Array<number>(n).fill(Infinity);
  const causa = new Array<"" | "viento">(n).fill("");
  const durCaida = lugar.map((l) => 0.8 + 0.7 * l.v);
  const rt = rnd("tiempos");
  for (let j = 0; j < olasN; j++) {
    const lista = caeEn[j] as number[];
    const ultima = j === olasN - 1;
    // En el susto y en la remontada, la última ola espera a que el relator nombre a la flor del giro.
    const espera = ultima && lista.length > 0 && (arco === "susto" || arco === "remontada") ? T_GIRO : 0;
    const llega = OLA_LLEGA + espera;
    const D = T_OLA + espera + Math.min(OLA_EXTRA_MAX, OLA_POR_CAIDA * lista.length);
    // El frente cruza la copa de izquierda a derecha: cada flor se suelta cuando le llega.
    const ordenada = [...lista].sort((a, b) => (lugar[a] as Lugar).u - (lugar[b] as Lugar).u || a - b);
    ordenada.forEach((i) => {
      const x01 = ((lugar[i] as Lugar).u + 1) / 2;
      tCae[i] = t + llega + OLA_CRUZA * x01 * 0.9 + 0.12 * rt();
      causa[i] = "viento";
    });
    ordenada.sort((a, b) => (tCae[a] as number) - (tCae[b] as number) || a - b);
    // Las que tiemblan fuerte, entre todas las que siguen en la copa en ese momento.
    const vivas = Array.from({ length: n }, (_, i) => i).filter((i) => !(tCae[i] as number < t));
    const barajadas = vivas.map((i) => ({ i, h: hashDe(i * 31 + j, Math.floor(azar(`tiembla:${j}`) * 2 ** 30)) })).sort((a, b) => a.h - b.h || a.i - b.i);
    const cuantas = Math.min(vivas.length, 3 + Math.floor(rt() * 3));
    olas.push({ j, t0: t, t1: t + D, llega, cae: ordenada, tiembla: barajadas.slice(0, cuantas).map((x) => x.i), practica: lista.length === 0, ultima });
    t += D;
    if (!ultima) {
      calmas.push({ j, t0: t, t1: t + T_CALMA });
      t += T_CALMA;
    }
  }
  const tQuedan0 = t;
  t += T_QUEDAN;
  const tColibri0 = t;

  /* ------------------------------------------------------- los giros del arco */
  const rg = rnd("giros");
  const ultimaOla = olas[olas.length - 1] as Ola;
  const hilos: Hilo[] = [];
  let engancha: Engancha | null = null;
  // A quién nombra el relator en una ráfaga: una flor sorteada entre **todas** las que siguen en el árbol en ese instante,
  // las finalistas y las que esa misma ráfaga se va a llevar. Elegida entre las que aguantan, la nombrada llegaba a la final
  // más de lo que le toca y la sala lo aprendía (`audit-delatores`). Si le toca a una que cae, el giro pasa y después cae.
  const nombrarEntre = (cuando: number): number => {
    const siguen = Array.from({ length: n }, (_, i) => i).filter((i) => (tCae[i] as number) > cuando);
    return siguen[Math.floor(rg() * siguen.length)] as number;
  };
  /** La nombrada no cae antes de `t`. */
  const caeDespues = (q: number, o: Ola, t: number): void => {
    if ((tCae[q] as number) >= t) return;
    tCae[q] = t;
    o.cae.sort((x, y) => (tCae[x] as number) - (tCae[y] as number) || x - y);
  };
  const elegida = nombrarEntre(ultimaOla.t0 + GIRO_NOMBRA);
  if (arco === "susto") {
    hilos.push({ quien: elegida, t0: ultimaOla.t0 + GIRO_NOMBRA - 0.1, t1: ultimaOla.t0 + GIRO_NOMBRA + 1 });
    caeDespues(elegida, ultimaOla, ultimaOla.t0 + GIRO_NOMBRA + 1.1);
  }
  if (arco === "remontada") {
    engancha = { quien: elegida, t: ultimaOla.t0 + GIRO_NOMBRA - 0.45, dv: 0.17 };
    caeDespues(elegida, ultimaOla, engancha.t + 0.9);
  }
  // Una flor que cuelga de un hilo en la primera ráfaga: el susto también le pasa a las que no ganan. Se sortea igual,
  // entre todas las que siguen cuando se la nombra, también las que esa ráfaga se lleva.
  if (olas.length >= 2 && arco !== "susto" && rg() < 0.5) {
    const o0 = olas[0] as Ola;
    const quien = nombrarEntre(o0.t0 + 1.6);
    hilos.push({ quien, t0: o0.t0 + 1.5, t1: o0.t0 + 2.5 });
    caeDespues(quien, o0, o0.t0 + 2.6);
  }

  /* ------------------------------------------- las dos finalistas, una a cada lado */
  // Con pocas personas las dos podían quedar una encima de la otra, y el colibrí visitaba sin que se viera a cuál. Desde
  // «quedan dos» se separan (`apartadoEn`): la de la izquierda es la que ya estaba más a la izquierda en el árbol y, si están
  // casi en la misma vertical, la que dice la ronda. Así el lado nunca depende de quién gana.
  const du = (lugar[ganador] as Lugar).u - (lugar[rival] as Lugar).u;
  const ladoGanador: 1 | -1 = ganador === rival ? 1 : Math.abs(du) > 0.02 ? (du > 0 ? 1 : -1) : azar("lado") < 0.5 ? -1 : 1;

  /* --------------------------------------------------------- el colibrí */
  const rv = rnd("colibri");
  // Dos o tres visitas, alternando entre las dos; la última es la ganadora. La primera visitada gana la mitad de las veces.
  // Con varios premios, una a cada quien, del último lugar al primero.
  const u = rv();
  const L = u < 0.5 ? 2 : 3;
  const otra = (q: number): number => (q === ganador ? rival : ganador);
  const secuencia: number[] = [];
  if (!varios) for (let m = L - 1, q = ganador; m >= 0; m--, q = otra(q)) secuencia.unshift(q);
  // El colibrí se suspende del lado de afuera de cada una: la de la izquierda, a su izquierda.
  const ladoDe = (q: number): 1 | -1 => (q === ganador ? ladoGanador : ganan.length <= 2 ? (ladoGanador > 0 ? -1 : 1) : (lugar[q] as Lugar).u > 0 ? 1 : -1);
  const visitas: Visita[] = [];
  const tPremio = new Array<number>(n).fill(Infinity);
  let tv = tColibri0 + T_ENTRADA;
  if (varios) {
    const aLaVista = ganan.length <= VISITA_CADA_UNA ? ganan.length : ganan.length > PASADA_MAX || ganan.length > n / 2 ? VISITA_CADA_UNA : 1;
    const demas = ganan.slice(aLaVista).reverse();
    if (aLaVista > 1) for (const q of demas) tPremio[q] = tColibri0 + T_JUNTOS;
    // De dos a tres, una visita cada quien. De cuatro a diez, una pasada, flor por flor: cada una se enciende cuando él llega.
    const antes = aLaVista > 1 ? ganan.slice(1, aLaVista).reverse() : demas, cada = Math.min(T_VISITA, T_PASADA_FLORES / antes.length);
    for (const q of antes) {
      visitas.push({ quien: q, llega: tv, sale: tv + (cada * T_QUEDA) / T_VISITA, lado: ladoDe(q), toma: tv + (cada * T_TOMA) / T_VISITA });
      tv += cada;
    }
    secuencia.push(ganador);
  }
  secuencia.forEach((q, m) => {
    const ultima = m === secuencia.length - 1;
    visitas.push({ quien: q, llega: tv, sale: tv + T_HOVER, lado: ladoDe(q), toma: Infinity });
    tv += T_HOVER + (ultima ? T_SILENCIO : T_TRASIEGO);
  });
  for (const v of visitas) if (Number.isFinite(v.toma)) tPremio[v.quien] = v.toma;
  const tPico = tv;
  const tCalla = (visitas[visitas.length - 1] as Visita).sale;
  const duracion = tPico;
  const lejos: [number, number] | null = calmas.length > 0 ? [(calmas[0] as Calma).t0 + 0.2, (calmas[0] as Calma).t0 + 1.2] : null;

  // Los nombres en vuelo: de cada ráfaga, hasta diez, las que más se ven (sorteadas, no por quién).
  const vuelo = new Array<boolean>(n).fill(false);
  for (const o of olas) {
    o.cae
      .map((i) => ({ i, h: hashDe(i, 91 + o.j) }))
      .sort((a, b) => a.h - b.h)
      .slice(0, VUELO_MAX)
      .forEach((x) => (vuelo[x.i] = true));
  }

  const datos: Datos = {
    n, ganador, rival, ganan, arriba: finalistas, tPremio, arco, sinNombres, dis, lugar, olas, calmas, tCae, causa, durCaida, vuelo, hilos, engancha, tTandas,
    tOla0, tQuedan0, tColibri0, visitas, tPico, ladoGanador, tCalla, lejos,
  };

  /* --------------------------------------------------------------- el relator */
  // Lo que pasó y se cuenta para la prueba del niño. Un hilo solo cuenta como hecho si nada más pasa a su lado (0,5 s).
  const horasFijas: number[] = [];
  for (const o of olas) if (o.cae[0] !== undefined) horasFijas.push(tCae[o.cae[0]] as number);
  for (const v of visitas) horasFijas.push(v.llega + 0.05);
  const libre = (x: number): boolean => !horasFijas.some((h) => Math.abs(h - x) < 0.5);
  const engancheContado = engancha !== null && libre(engancha.t + 0.45);
  if (engancheContado && engancha) horasFijas.push(engancha.t + 0.45);
  const hilosContados = new Set<Hilo>();
  for (const h of hilos) {
    if (!libre(h.t0 + 0.1)) continue;
    hilosContados.add(h);
    horasFijas.push(h.t0 + 0.1);
  }
  const hiloContado = (h: Hilo): boolean => hilosContados.has(h);
  const cortos = nombresDelJuego(ctx.nombres);
  const corto = (i: number): string => cortos[i] ?? "";
  const guion: LineaGuion[] = [{ t: 0.3, texto: ctx.txt("intro"), calor: 0.15, hacer: (k) => k.sonido.escalera([5, 7, 9, 11, 14], 110) }];
  if (tTandas) {
    // Una frase cada tres segundos mientras llegan los nombres, para que la sala siempre tenga qué leer.
    const frases = ["busquen", "ya", "cada"];
    for (let m = 0; tTandas[0] + m * 2.9 < tTandas[1] - 0.5; m++) guion.push({ t: tTandas[0] + m * 2.9, texto: ctx.txt(frases[m % frases.length] as string), calor: 0.2 });
    for (let i = 0; i < nT; i++) guion.push({ t: tTandas[0] + i * T_TANDA, hacer: (k) => k.sonido.escalera([7 + (i % 3), 8 + (i % 3), 9 + (i % 3)], 70) });
  }
  olas.forEach((o, j) => {
    const calor = 0.3 + 0.35 * (j / Math.max(1, olas.length - 1));
    guion.push({ t: o.t0 + 0.1, texto: ctx.txt(j === 0 ? "sopla" : "soplaOtra"), calor, prioridad: PRIORIDAD.importante, hacer: (k) => k.sonido.viento(o.t1 - o.t0, 0.4 + 0.6 * (j / Math.max(1, olas.length - 1)), j) });
    if (j === 0) guion.push({ t: o.t0 + 1.0, texto: ctx.txt("aguanta"), calor: 0.35 });
    // En el medio de la ráfaga, otra frase: ninguna dura más de tres segundos sin decir nada.
    guion.push({ t: o.t0 + (j === 0 ? 2.3 : 2.0) + (o.llega - OLA_LLEGA), texto: ctx.txt(o.practica ? "nadie" : "ahiVa"), calor: calor + 0.05 });
    // Al aterrizar, un toque suave: hasta tres por ráfaga. Y al final, una nota larga que sube con la luz de la panza del árbol.
    const llegan = o.cae.map((q) => (tCae[q] as number) + (durCaida[q] as number)).sort((a, b) => a - b);
    for (const m of new Set([0, Math.floor(llegan.length / 2), llegan.length - 1])) {
      if (llegan[m] !== undefined) guion.push({ t: llegan[m] as number, hacer: (k) => k.sonido.tono(4, "fondo") });
    }
    if (o.cae.length > 0) guion.push({ t: o.t1 - 0.2, hacer: (k) => k.sonido.tono(NOTAS_DE_LA_PANZA[Math.min(NOTAS_DE_LA_PANZA.length - 1, j)] as number, "evento", { dur: 0.9, vol: 0.04 }) });
    // Las que caen suenan a punteo, hasta seis por ráfaga, de agudo a grave.
    const sonoras = o.cae.filter((_, m) => o.cae.length <= 6 || m % Math.ceil(o.cae.length / 6) === 0).slice(0, 6);
    sonoras.forEach((q, m) => guion.push({ t: tCae[q] as number, hacer: (k) => k.sonido.una(`cae:${q}`, () => k.sonido.tono(16 - m, "evento", { dur: 0.09, vol: 0.06 })) }));
  });
  for (const c of calmas) {
    if (c.j === 0 && lejos) guion.push({ t: c.t0 + 0.35, texto: ctx.txt("asoma"), calor: 0.3 });
    else guion.push({ t: c.t0 + 0.2, texto: ctx.txt("paso"), calor: 0.3 });
  }
  for (const h of hilos) {
    guion.push({ t: h.t0 + 0.1, texto: () => ctx.txt("hilo", corto(h.quien)), nombra: h.quien, calor: 0.55, prioridad: PRIORIDAD.importante, ...(hiloContado(h) ? { hecho: { tipo: "casi" as const, quien: h.quien } } : {}), hacer: (k) => k.sonido.latido() });
  }
  if (engancha) {
    const e = engancha;
    guion.push({ t: e.t + 0.45, texto: () => ctx.txt("engancha", corto(e.quien)), nombra: e.quien, calor: 0.55, prioridad: PRIORIDAD.importante, ...(engancheContado ? { hecho: { tipo: "casi" as const, quien: e.quien } } : {}), hacer: (k) => k.sonido.latido() });
  }
  guion.push({ t: tQuedan0 + 0.05, texto: ctx.txt(varios ? "ganan" : "quedanDos"), calor: 0.6, prioridad: PRIORIDAD.importante, hacer: (k) => k.sonido.tono(10, "evento") });
  guion.push({ t: tColibri0 + 0.1, texto: ctx.txt("colibri"), calor: 0.7, prioridad: PRIORIDAD.importante });
  // El zumbido acompaña cada tramo del vuelo, crece al acercarse y calla antes de posarse.
  guion.push({ t: tColibri0, hacer: (k) => k.sonido.zumbido(T_ENTRADA, 0) });
  /** Con una pasada larga las flores van muy seguidas para que la sala diga cada nombre: queda escrito arriba de cada quien. */
  const entera = (v: Visita): boolean => v.sale - v.llega > T_QUEDA - 1e-9;
  /** Con varios premios, cuándo empieza lo que se dice de la última visita: ya se leyó el nombre de la anterior. */
  const dicenAntes = visitas.filter((v) => Number.isFinite(v.toma) && entera(v)).map((v) => v.toma + 0.02 + T_SE_LEE);
  const seDice = (v: Visita): number => Math.max(v.llega + 0.05, ...dicenAntes);
  // Antes de la primera visita (no después: una línea sobre la última visita delataría a la elegida). Si se va a decir el nombre de
  // cada quien que gana, no: la empujaba y el nombre no se llegaba a leer.
  if (!dicenAntes.length) guion.push({ t: tColibri0 + 0.55, texto: ctx.txt(varios ? "ultimaDos" : "ultima"), calor: 0.8 });
  visitas.forEach((v, m) => {
    const ultima = m === visitas.length - 1;
    guion.push({ t: v.llega, hacer: (k) => k.sonido.zumbido(v.sale - v.llega, 0.6) });
    const sig = visitas[m + 1];
    if (!ultima && sig) guion.push({ t: v.sale, hacer: (k) => k.sonido.zumbido(sig.llega - v.sale, 0.3) });
    const tsip = (k: Kit): boolean => k.sonido.una(`tsip:${m}`, () => k.sonido.tono(18, "evento", { dur: 0.06, vol: 0.04 }));
    const palabra = { calor: Math.min(1, 0.75 + 0.05 * m), prioridad: PRIORIDAD.importante, grito: true, palabra: true } as const;
    if (Number.isFinite(v.toma)) {
      // Toma de esta flor: dos notas que suben. La sala dice que gana, y su nombre le queda puesto arriba.
      guion.push({ t: v.toma, hacer: (k) => {
        k.sonido.tono(12, "evento", { dur: 0.12, vol: 0.05 });
        k.sonido.despues(110, () => k.sonido.tono(15, "evento", { dur: 0.18, vol: 0.05 }));
      } });
      if (entera(v)) guion.push({ t: v.toma + 0.02, texto: () => ctx.txt("gana", corto(v.quien)), ...palabra, hecho: { tipo: "gano", quien: v.quien }, hacer: tsip });
      return;
    }
    const texto = varios ? ctx.txt("primero") : sinNombres ? () => ctx.txt(m % 2 === 0 ? "visitaSin" : "visitaOtra") : () => ctx.txt("visita", corto(v.quien));
    // El rito de decir un nombre es la palabra de la sala: cada visita del colibrí va grande en la escena y en mayúsculas,
    // la de la ganadora igual que las demás, y la caja del relator calla mientras tanto.
    guion.push({ t: seDice(v), texto, ...palabra, hecho: { tipo: "casi", quien: v.quien }, hacer: tsip });
  });
  // La sala nunca espera más de tres segundos sin un sonido: un toque suave cada segundo y medio, también con el viento (que no son osciladores).
  for (let x = 0.9, j = 0; x < tPico - 0.3; x += 1.5, j++) guion.push({ t: x, hacer: (k) => k.sonido.tono(7 + (j % 4), "evento", { dur: 0.08, vol: 0.05 }) });

  /* ------------------------------------------------ el contador y la regla del niño */
  const caidas = tCae.filter((c) => Number.isFinite(c)).sort((a, b) => a - b);
  /** Cuántas siguen en el árbol: baja de a una, cuando se desprende cada flor. Con el golpe quedan las que ganan. */
  const marcador = (x: number): number => (x >= duracion ? ganan.length : Math.max(1, n - caidas.filter((c) => c <= x).length));
  const eventos: { desde: number; tipo: Respuestas["paso"]["tipo"]; quien?: number }[] = [{ desde: 0, tipo: "empezo" }];
  for (const o of olas) {
    const primera = o.cae[0];
    if (primera !== undefined) eventos.push({ desde: tCae[primera] as number, tipo: "salio", quien: primera });
  }
  for (const h of hilos) if (hiloContado(h)) eventos.push({ desde: h.t0 + 0.1, tipo: "casi", quien: h.quien });
  if (engancha && engancheContado) eventos.push({ desde: engancha.t + 0.45, tipo: "casi", quien: engancha.quien });
  for (const v of visitas) {
    if (!Number.isFinite(v.toma)) eventos.push({ desde: seDice(v), tipo: "casi", quien: v.quien });
    else if (entera(v)) eventos.push({ desde: v.toma + 0.02, tipo: "gano", quien: v.quien });
  }
  eventos.push({ desde: duracion, tipo: "gano", quien: ganador });
  eventos.sort((a, b) => a.desde - b.desde);
  const vivosEn = (x: number): number[] => Array.from({ length: n }, (_, i) => i).filter((i) => (tCae[i] as number) > x);
  const respuestas = (x: number): Respuestas => {
    const ult = [...eventos].filter((e) => e.desde <= x).at(-1) ?? (eventos[0] as (typeof eventos)[number]);
    return {
      adelante: { quienes: x >= duracion ? ganan : vivosEn(x), lugar: x >= duracion ? "centro" : "arriba" },
      hacia: "arriba",
      // Lo que falta se siente más cerca del final que del principio: florecer y leer los nombres es empezar. Sube sin pasos y llega a 1 con el golpe.
      progreso: Math.pow(acotar(x / duracion, 0, 1), 1.25),
      paso: { tipo: ult.tipo, quien: ult.quien, desde: ult.desde },
    };
  };

  /* ----------------------------------------------------------------- la cámara */
  const geo = (k: Kit) => geoDe(conMarcador(k.pantalla(), n), n);
  const arbol = (k: Kit): Caja => cajaDelArbol(geo(k));
  /** De la punta de la copa a los pies de la fila de adelante: al final se ven todos, los que siguen y los que bajaron. */
  let hecha: { clave: string; caja: Caja } | null = null;
  const todo = (k: Kit, zona: Zona): Caja => {
    const g = geo(k), clave = [g.w, g.h, g.suelo, zona.y0, zona.y1].join("|");
    if (hecha?.clave !== clave) hecha = { clave, caja: cajaDelFinal(datos, g, n - finalistas.length, zona) };
    return hecha.caja;
  };
  /** Todo lo que hay entre la barra y el relator, o debajo del cartel desde el silencio. */
  const libreEn = (k: Kit, t: number): Zona => {
    const p = k.pantalla();
    return t >= tPico && !caraDelShow() ? debajoDelCartel(k, ganan.length) : { x0: 0, x1: p.w, y0: p.top, y1: p.bottom };
  };
  const momentos: Momentos = {
    // El árbol entero, respirando un 1 %: en celular, la copa arriba y la alfombra abajo.
    presentacion: { hasta: tOla0, toma: planoEntero(arbol) },
    // Desde "quedan dos", el árbol entero, de la alfombra a la copa: lo que se enciende es él, y la cámara nunca se acerca a una sola.
    // En el silencio se aleja lo justo para que el cartel de siempre entre arriba sin taparlo.
    // Tampoco se le va encima de a poco: con ese empuje, a los de las puntas de la ronda los cortaba el borde.
    tension: { desde: tQuedan0, empuje: 0.001, toma: (k, t) => ({ caja: todo(k, libreEn(k, t)), zona: libreEn(k, t), zoomMax: 1.2, respira: 0.01 }) },
    protegido: (k) => ({ caja: todo(k, debajoDelCartel(k, ganan.length)), zona: debajoDelCartel(k, ganan.length) }),
    // La ganadora, entera, debajo del cartel.
    foco: (k) => {
      const g = geo(k);
      const p = k.pantalla();
      const c = lugarFinal(datos, g, ganador), R = finalDe(datos, g).r;
      // Parada en su flor, su medio queda un poco más arriba que la flor.
      const q = k.cam.toScreen(c.x, c.y - R * 0.4, p.w, p.h);
      const z = Math.max(0.3, k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x);
      return { x: q.x, y: q.y, r: R * 1.5 * z };
    },
  };

  return {
    duracion,
    decisivo: decisivoDelToborochi({ n, olas, tColibri0 }, ctx.ganadores),
    // Con varios premios, la primera flor que cae de esa ráfaga, o la primera de la que toma el colibrí.
    seVe: Math.min(duracion, ...tPremio, quedanSoloPremiados({ n, olas, tColibri0 }, ctx.ganadores, (o) => Math.min(...o.cae.map((i) => tCae[i] as number)))),
    video: finalDelToborochi(datos, ctx.ganadores),
    arco,
    sentido: "arriba",
    marcador,
    // El contador no adelanta el final: se apaga cuando llega el colibrí, con dos en el árbol, y ya no vuelve.
    // Si no, marcaba 1 desde que el colibrí mete el pico hasta el cartel.
    marcadorApagado: tColibri0,
    filaDeMarcas: (p) => ladoDelContador(p, n),
    quedanAlFinal: ganan.length,
    // La coronación de la carrera: el cartel dice quién gana y entra con el golpe, y el relator no repite el nombre encima.
    // El silencio sin latidos espera a que se escuche.
    // `sinPenumbra`: la luz del golpe la pone el árbol, que se enciende por dentro. `sinPapelitos`: acá vuela el algodón de los frutos.
    // `sinOndas`: los dos aros cruzaban la cara de las otras del árbol y de la ronda.
    // Con varios, cada quien ya tuvo su golpe en el árbol: el cartel los escribe a todos juntos.
    alCoronar: { sinAnuncio: true, cartelConGolpe: true, sinPenumbra: true, sinOndas: true, destello: 0.2, sinPapelitos: true, ...(varios ? { renglonesJuntos: true } : {}) },
    respuestas,
    momentos,
    guion,
    // `primera`: 1 si el colibrí visita primero a quien gana (la mitad de las veces, lo mira `audit-emocion`).
    marcas: { toborochi: `${n}/${olasN}`, primera: (visitas[0] as Visita).quien === ganador ? "1" : "0" },
    datos,
  };
}

/** El mismo, para el dibujo plano: ahí el árbol no se enciende ni vuela el algodón, y la luz y los papelitos del golpe son los de todos. */
export function planEnPlano(ctx: Contexto): Plan<Datos> {
  const p = planToborochi(ctx), { sinPenumbra: _p, sinOndas: _o, sinPapelitos: _c, destello: _d, ...alCoronar } = p.alCoronar ?? {};
  return { ...p, alCoronar };
}

/* ------------------------------------------------------ lo que la escena le pregunta al plan */

export type FaseToborochi = "florece" | "tandas" | "ola" | "calma" | "quedan" | "colibri";

/** En qué fase está el show en el segundo `t`, con la ráfaga o la calma si toca. */
export function faseDe(d: Datos, t: number): { fase: FaseToborochi; ola: Ola | null; calma: Calma | null } {
  if (t >= d.tColibri0) return { fase: "colibri", ola: null, calma: null };
  if (t >= d.tQuedan0) return { fase: "quedan", ola: null, calma: null };
  for (const o of d.olas) if (t >= o.t0 && t < o.t1) return { fase: "ola", ola: o, calma: null };
  for (const c of d.calmas) if (t >= c.t0 && t < c.t1) return { fase: "calma", ola: null, calma: c };
  if (d.tTandas && t >= d.tTandas[0] && t < d.tTandas[1]) return { fase: "tandas", ola: null, calma: null };
  return { fase: "florece", ola: null, calma: null };
}

const suave = (v: number): number => {
  const x = acotar(v, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * La fuerza del viento de 0 a 1 en el segundo `t`: sube cuando llega la ráfaga, tiene su cresta cuando el frente cruza
 * la copa y se apaga al terminar. Una ráfaga de práctica llega al 60 %. Parar en seco en "quedan dos".
 */
export function vientoEn(d: Datos, t: number): number {
  for (const o of d.olas) {
    if (t < o.t0 || t >= o.t1) continue;
    const u = t - o.t0;
    const D = o.t1 - o.t0;
    const sube = suave(u / OLA_LLEGA) * 0.35;
    const cresta = u > o.llega && u < o.llega + OLA_CRUZA + 0.2 ? Math.sin((Math.PI * (u - o.llega)) / (OLA_CRUZA + 0.2)) : 0;
    const apaga = 1 - suave((u - (D - 0.5)) / 0.5);
    return acotar((sube + 0.65 * cresta) * apaga * (o.practica ? 0.6 : 1), 0, 1);
  }
  return 0;
}

/** Por dónde va el frente del viento al cruzar la copa, de 0 (izquierda) a 1 (derecha); -1 si no hay ráfaga. */
export function frenteEn(d: Datos, t: number): number {
  for (const o of d.olas) {
    if (t < o.t0 || t >= o.t1) continue;
    return acotar((t - o.t0 - o.llega) / OLA_CRUZA, -0.2, 1.2);
  }
  return -1;
}

/** Cuánto está nublado el sur, de 0 a 0,5: se va cerrando de a poco en cada ráfaga y no se aclara del todo hasta el final. */
export function nubladoEn(d: Datos, t: number): number {
  if (t >= d.tQuedan0) return 0.5 * (1 - suave((t - d.tQuedan0) / T_QUEDAN));
  let nube = 0;
  for (const o of d.olas) {
    const sube = suave((t - (o.t0 - 0.3)) / 1.1);
    const baja = o.ultima ? 0 : 0.5 * suave((t - (o.t1 - 0.2)) / 1.0);
    nube = Math.max(nube, (0.25 + 0.25 * ((o.j + 1) / d.olas.length)) * sube * (1 - baja));
  }
  return nube;
}

/** Cuánto cuelga de su hilo la flor `i` en `t`, de 0 a 1 (1 en el medio del tirón). */
export function hiloEn(d: Datos, i: number, t: number): number {
  const h = d.hilos.find((x) => x.quien === i);
  if (!h || t < h.t0 || t >= h.t1) return 0;
  return Math.sin((Math.PI * (t - h.t0)) / (h.t1 - h.t0));
}

/** Cuánto bajó la flor que se engancha más abajo, de 0 a 1 (con un rebote al llegar). */
export function bajaEn(d: Datos, i: number, t: number): number {
  const e = d.engancha;
  if (!e || e.quien !== i || t < e.t) return 0;
  const u = (t - e.t) / 0.5;
  if (u >= 1) return 1 + 0.08 * Math.exp(-(u - 1) * 6) * Math.sin((u - 1) * 24);
  return u * u;
}

/** ¿Tiembla fuerte la flor `i` en `t`? Se sortea entre todas las que siguen. */
export function tiembla(d: Datos, i: number, t: number): number {
  const o = d.olas.find((x) => t >= x.t0 && t < x.t1);
  return o?.tiembla.includes(i) ? vientoEn(d, t) : 0;
}

/** La visita del colibrí en el segundo `t`, o `null` si no hay. */
export function visitaEn(d: Datos, t: number): { visita: Visita; indice: number } | null {
  for (let m = 0; m < d.visitas.length; m++) {
    const v = d.visitas[m] as Visita;
    const fin = d.visitas[m + 1]?.llega ?? d.tPico;
    if (t >= v.llega && t < fin) return { visita: v, indice: m };
  }
  return null;
}

/** Las que siguen en el árbol en el segundo `t`, en el orden de la lista. */
export function enElArbolEn(d: Datos, t: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < d.n; i++) if ((d.tCae[i] as number) > t) out.push(i);
  return out;
}

/** Hasta cuántas de las que quedan llevan su nombre a la vez. */
const NOMBRES_AL_FINAL = 10;

/**
 * A quiénes se nombra desde «quedan dos». Hasta diez, a todas las que quedan, hasta el golpe: el nombre no se apaga cuando el colibrí
 * levanta vuelo. Primero va la de recién, que es la que más lugar tiene. Con más de diez, solo a quienes él ya encontró. En un final
 * tapado con un premio, a ninguna.
 */
export function nombradasAlFinal(d: Pick<Datos, "arriba" | "ganan" | "sinNombres" | "visitas" | "tPico">, t: number): readonly number[] {
  if (d.ganan.length < 2) return d.sinNombres ? [] : d.arriba;
  const van = halladasEn(d, t);
  // Las que esperan van en el orden de la lista: en el de los premios, la del primero se hacía lugar antes que las demás.
  return d.arriba.length > NOMBRES_AL_FINAL ? van : [...van, ...d.arriba.filter((q) => !van.includes(q)).sort((a, b) => a - b)];
}
/** Con varios premios, a quiénes ya encontró el colibrí, desde la de recién. */
export const halladasEn = (d: Pick<Datos, "ganan" | "visitas" | "tPico">, t: number): number[] =>
  d.ganan.length < 2 ? [] : d.visitas.filter((v) => t >= Math.min(v.toma, d.tPico)).map((v) => v.quien).reverse();

/**
 * Las que quedan, en el orden en que el 3D les guarda su muñeco del final: el de la lista, que del primer lugar no dice nada. Con tantas
 * que en un equipo justo no alcanza para todas, primero van las que el colibrí visita.
 */
export function quedanEnOrden(d: Pick<Datos, "arriba" | "visitas">): number[] {
  const enLista = [...d.arriba].sort((a, b) => a - b), visita = new Set(d.visitas.map((v) => v.quien));
  return [...enLista.filter((i) => visita.has(i)), ...enLista.filter((i) => !visita.has(i))];
}

/**
 * De las que se nombran al final, cuántas llevan su nombre pase lo que pase. Hasta seis, todas. Con más, las de recién, y las de antes si
 * no le tapan la cara a nadie. En un celular parado, con tres o más no entran todas corridas: van pegadas a su dueña (`fichasDelFinal`).
 */
export const nombresFijos = (cuantas: number, celular: boolean): number => (celular && cuantas > 2 ? 0 : cuantas <= 6 ? 6 : 5);

/**
 * Cómo va el nombre de cada una al final, en el orden de `nombradasAlFinal`. Las que no se ven siempre van pegadas a su dueña, o no van:
 * corridas quedaban al lado de otra. En un celular parado, arriba de su cabeza y, si ahí no entra, a los pies o sobre las piernas. De las
 * `halladas`, la de recién se lee siempre.
 */
export function fichasDelFinal(cuantasSeNombran: number, cuantas: number, celular: boolean, halladas = 0): { prioridad: number; pegada?: "piernas" | "aca" | "sube" }[] {
  const siempre = nombresFijos(cuantas, celular);
  return Array.from({ length: cuantasSeNombran }, (_, m) => {
    // Entre dos en un celular, los nombres se pisaban y uno bajaba a las piernas, justo donde el colibrí elige: antes sube un escalón.
    if (m < siempre) return { prioridad: PRIORIDAD_SIEMPRE, ...(celular && cuantas === 2 ? { pegada: "sube" as const } : {}) };
    return siempre ? { prioridad: 1000 - m, pegada: "aca" } : { prioridad: m === 0 && halladas > 0 ? PRIORIDAD_SIEMPRE : 1000 - m, pegada: "piernas" };
  });
}

/**
 * Si en un celular parado los nombres del final van con la inicial del apellido, y no con el apellido entero. Es para todas a la vez: con
 * más de seis, siempre, y con menos, si dos que quedaron a la misma altura no entran a lo ancho. `mide` es lo que mide la ficha de cada
 * una y `libre`, el ancho de la pantalla. No depende de quién gana.
 */
export function conInicialAlFinal(d: Finalistas, g: Geo, mide: (i: number) => number, libre: number): boolean {
  if (!g.retrato || d.arriba.length <= 2) return false;
  if (d.arriba.length > 6) return true;
  return d.arriba.some((a, m) => d.arriba.slice(m + 1).some((b) => Math.abs(lugarFinal(d, g, a).y - lugarFinal(d, g, b).y) < 1 && mide(a) + mide(b) > libre));
}

/** Si los nombres esquivan al colibrí. En un celular parado con varias, no: se apagaban cada vez que pasa. */
export const esquivanAlColibri = (cuantas: number, celular: boolean): boolean => !celular || cuantas <= 2;

/** La hora en que la flor `i` llega al suelo, o infinito si no cae. */
export const tPosa = (d: Datos, i: number): number => (d.tCae[i] as number) + (d.durCaida[i] as number);

/** Lo que hace falta del plan para acomodar a las que quedan. */
export interface Finalistas {
  ganador: number;
  rival: number;
  /** Las que se quedan en el árbol. */
  arriba: readonly number[];
  lugar: readonly Lugar[];
  tQuedan0: number;
  ladoGanador: 1 | -1;
}

/** Cómo quedan las del final en esta pantalla: el radio al que crecen, y el lugar de cada una. */
interface Final {
  r: number;
  sitio: Map<number, { x: number; y: number }>;
}
const PARADAS = 0.76;
/** Cuánto lugar a lo ancho necesita cada una para su nombre, en unidades del dibujo. Uno largo pasa un renglón más arriba. */
const NOMBRE_ANCHO = 120;
/** En un celular parado, de a cuántas van en cada fila según cuántas quedan. */
const ZIGZAG: Readonly<Record<number, readonly number[]>> = {
  3: [1, 2], 4: [1, 2, 1], 5: [2, 1, 2], 6: [2, 1, 2, 1], 7: [1, 2, 1, 2, 1], 8: [2, 1, 2, 1, 2], 9: [2, 1, 2, 1, 2, 1], 10: [1, 2, 1, 2, 1, 2, 1],
};
/** Hasta cuántas crecen al final. */
const CRECEN_HASTA = 30;
const finales = new WeakMap<readonly Lugar[], { g: Geo; final: Final }>();

/** Las que quedan crecen y se hacen lugar, todas lo mismo. Sale de los lugares del árbol y de la pantalla, nunca de quién gana. */
export function finalDe(d: Finalistas, g: Geo): Final {
  const guardado = finales.get(d.lugar);
  if (guardado && guardado.g.r === g.r && guardado.g.w === g.w && guardado.g.h === g.h && guardado.g.copa.base === g.copa.base) return guardado.final;
  // Con una multitud arriba no hay lugar para crecer: cada una se queda en su flor.
  const r = d.arriba.length > CRECEN_HASTA ? g.r : radioCon(g, d.arriba.length), hueco = { r }, sitio = new Map<number, { x: number; y: number }>();
  // Enteras debajo del contador y arriba del piso, con lugar para la persona sentada y para cuando se pare a festejar.
  const y0 = g.cima + r * 2.05, y1 = Math.max(y0, g.copa.base + g.r * 0.4 - r * 0.6);
  if (d.arriba.length === 2) {
    const [xi, xd] = separadas(d, g, r), izq = d.ladoGanador < 0 ? d.ganador : d.rival;
    for (const i of d.arriba) sitio.set(i, { x: i === izq ? xi : xd, y: acotar(puntoDe(g, d.lugar[i] as Lugar).y, y0, y1) });
  } else if (g.retrato && ZIGZAG[d.arriba.length]) {
    // En un celular parado entran dos nombres a lo ancho: van en zigzag, y arriba de cada quien queda libre el lugar del suyo.
    const filas = ZIGZAG[d.arriba.length] as readonly number[], alto = (g.copa.base + 0.25 * g.r - g.cima) / filas.length;
    // Lo que miden sale de la fila: arriba de quien se para tiene que entrar su nombre sin tocarle la cara a la fila de encima.
    hueco.r = Math.max(0.06 * g.w, alto / 2.9, Math.min((alto - 42 * g.k) / 1.43, Math.max(Math.min(g.r, alto / 2.35), Math.min(r, (1.2 * alto - 34 * g.k) / 2.35, g.w / 9.2))));
    const en = (i: number): { x: number; y: number } => puntoDe(g, d.lugar[i] as Lugar), orden = [...d.arriba].sort((a, b) => en(a).y - en(b).y || a - b);
    filas.forEach((cuantas, f) => orden.splice(0, cuantas).sort((a, b) => en(a).x - en(b).x || a - b).forEach((i, m) => sitio.set(i, { x: g.w * (cuantas === 1 ? 0.5 : m ? 0.79 : 0.21), y: Math.max(g.cima + hueco.r, g.cima + alto * (f + 1) - 0.55 * hueco.r) })));
  } else if (d.arriba.length <= PASADA_MAX) {
    // Van en filas parejas, con lugar arriba de cada quien para su nombre. A cada una le toca la más cercana. En una pantalla ancha
    // entran hasta cinco en una sola fila, a lo ancho de la copa.
    const k = d.arriba.length, enUna = Math.max(3, Math.min(5, Math.floor((0.94 * g.copa.ancho) / (NOMBRE_ANCHO * g.k))));
    const filas = g.retrato ? Math.ceil(k / (k <= 4 ? 2 : k <= 9 ? 3 : 4)) : Math.ceil(k / enUna), cols = g.retrato ? (k <= 4 ? 2 : k <= 9 ? 3 : 4) : Math.ceil(k / filas);
    const alto = (g.copa.base + 0.25 * g.r - g.cima) / filas, largo = g.retrato ? g.w : (filas > 1 ? 0.78 : 0.94) * g.copa.ancho;
    hueco.r = Math.max(g.retrato ? Math.min(g.r, alto / 1.6) : g.r, Math.min(r, (alto - 34 * g.k) / 2.35, largo / cols / 2.3));
    const en = (i: number): { x: number; y: number } => puntoDe(g, d.lugar[i] as Lugar), orden = [...d.arriba].sort((a, b) => en(a).y - en(b).y || a - b);
    for (let f = 0; f < filas; f++) {
      const fila = orden.slice(f * cols, (f + 1) * cols).sort((a, b) => en(a).x - en(b).x || a - b), corre = fila.length === cols && f % 2 ? 0.08 : 0;
      fila.forEach((i, m) => sitio.set(i, { x: g.cx - largo / 2 + largo * ((m + 0.5) / fila.length) * (1 - corre) + (largo * corre) / 2, y: g.cima + alto * (filas > 1 || g.retrato ? f + 1 : 0.8) - 0.55 * hueco.r }));
    }
  } else {
    const cy = (y0 + y1) / 2, desde = d.arriba.map((i) => puntoDe(g, d.lugar[i] as Lugar)).map((p) => ({ x: p.x - g.cx, y: p.y - cy })), ps = desde.map((p) => ({ ...p }));
    if (r > g.r * 1.02) {
      // Paradas miden más de alto que de ancho: una arriba de la otra necesitan más lugar que una al lado de la otra.
      for (const p of ps) p.y *= PARADAS;
      apartar(ps, Math.max(1, Math.min(g.copa.ancho / 2, g.w / 2 - 1.2 * r)), Math.max(1, ((y1 - y0) / 2) * PARADAS), 2.12 * r);
      for (const p of ps) p.y /= PARADAS;
      sinCruzarse(desde, ps);
    }
    // Si no hubo lugar para tanto, crecen menos, todas lo mismo.
    ps.forEach((a, m) => ps.slice(m + 1).forEach((b) => (hueco.r = Math.max(g.r, Math.min(hueco.r, Math.hypot(a.x - b.x, a.y - b.y) / 1.62)))));
    d.arriba.forEach((i, m) => sitio.set(i, { x: g.cx + (ps[m] as { x: number }).x, y: cy + (ps[m] as { y: number }).y }));
  }
  const final = { r: hueco.r, sitio };
  finales.set(d.lugar, { g, final });
  return final;
}

/** Reparte los lugares de llegada para que al acomodarse nadie cruce el camino de otro: si dos se cruzan, se los cambian entre sí. */
export function sinCruzarse(desde: readonly { x: number; y: number }[], hasta: { x: number; y: number }[]): void {
  type P = { x: number; y: number };
  const largo = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);
  // Dos caminos que se cruzan son siempre más largos que los mismos dos sin cruzar: cada cambio acorta el total, así que termina.
  for (let cambio = true, vuelta = 0; cambio && vuelta < 40; vuelta++) {
    cambio = false;
    for (let a = 0; a < hasta.length; a++) for (let b = a + 1; b < hasta.length; b++) {
      const [da, db, ha, hb] = [desde[a], desde[b], hasta[a], hasta[b]] as [P, P, P, P];
      if (largo(da, hb) + largo(db, ha) >= largo(da, ha) + largo(db, hb) - 1e-6) continue;
      hasta[a] = hb;
      hasta[b] = ha;
      cambio = true;
    }
  }
}

/** Dónde queda al final la flor `i`, que sigue en el árbol. */
export const lugarFinal = (d: Finalistas, g: Geo, i: number): { x: number; y: number } => finalDe(d, g).sitio.get(i) ?? puntoDe(g, d.lugar[i] as Lugar);

/** De 0 a 1, cuánto se acomodaron y crecieron las que quedan, desde «quedan dos». */
export const acomodadasEn = (d: Pick<Finalistas, "tQuedan0">, t: number): number => suave((t - d.tQuedan0) / T_APARTE);

/** La `x` de la de la izquierda y la de la derecha, ya separadas a `SEPARACION` radios y sin salirse de la pantalla: lo que una no puede correrse, se lo corre la otra. */
function separadas(d: Finalistas, g: Geo, r: number): [number, number] {
  const xg = puntoDe(g, d.lugar[d.ganador] as Lugar).x, xr = puntoDe(g, d.lugar[d.rival] as Lugar).x;
  const izq = d.ladoGanador < 0 ? xg : xr, der = d.ladoGanador < 0 ? xr : xg;
  // La distancia que se busca: la de la regla, o lo que la pantalla deja entre sus márgenes; nunca menos de la que ya tienen.
  const borde = Math.max(g.r * 1.3, r * 1.2), D = Math.max(der - izq, Math.min(SEPARACION * r, g.w - 2 * borde));
  if (D <= der - izq && izq >= borde && der <= g.w - borde) return [izq, der];
  // Las dos se corren lo mismo desde su medio; si una se saldría del margen, la otra se corre lo que le falta.
  let L = (izq + der) / 2 - D / 2, R = L + D;
  if (L < borde) {
    R += borde - L;
    L = borde;
  }
  if (R > g.w - borde) {
    L -= R - (g.w - borde);
    R = g.w - borde;
  }
  return [L, R];
}

/** Si `i` es de las que se acomodan en `t`. */
const seAcomoda = (d: Finalistas, i: number, t: number): boolean => t > d.tQuedan0 && d.arriba.length > 1 && d.arriba.includes(i);

/**
 * Cuánto se corre de costado la flor `i` en `t`, en píxeles de la escena. Desde «quedan dos», las que siguen se hacen lugar en
 * `T_APARTE` segundos, y ya acomodadas no se mueven. Las demás flores, nada.
 */
export const apartadoEn = (d: Finalistas, g: Geo, i: number, t: number): number =>
  seAcomoda(d, i, t) ? (lugarFinal(d, g, i).x - puntoDe(g, d.lugar[i] as Lugar).x) * acomodadasEn(d, t) : 0;

/** Lo mismo, a lo alto. */
export const subeEn = (d: Finalistas, g: Geo, i: number, t: number): number =>
  seAcomoda(d, i, t) ? (lugarFinal(d, g, i).y - puntoDe(g, d.lugar[i] as Lugar).y) * acomodadasEn(d, t) : 0;

/** Cuánto crecieron en `t` las que quedan: 1 antes de «quedan dos». Todas lo mismo. */
export const crecenEn = (d: Finalistas, g: Geo, t: number): number => 1 + (finalDe(d, g).r / g.r - 1) * acomodadasEn(d, t);

/** Lo más que crecen con el golpe quienes ganan, y cuántos segundos tardan. */
const FESTEJAN = 1.5;
const T_FESTEJAN = 0.4;
/**
 * Cuánto crecen además con el golpe, `tau` segundos después. En un celular parado con tres premios o más, hasta ahí cada una le guarda
 * a la de abajo el lugar de su nombre. Con el golpe los nombres pasan al cartel y ese lugar es de ellas: crecen hasta casi tocarse,
 * todas lo mismo, porque la cámara se alejó y en la mano se veían diminutas.
 */
export function festejanEn(d: Finalistas, g: Geo, tau: number): number {
  const filas = g.retrato && tau > 0 ? ZIGZAG[d.arriba.length] : undefined;
  if (!filas) return 1;
  const alto = (g.copa.base + 0.25 * g.r - g.cima) / filas.length, R = finalDe(d, g).r;
  // Parada mide 1,85 radios para arriba de su flor. La de más arriba puede asomar de la copa, y ninguna llega a la de su misma columna.
  return 1 + (acotar(Math.min((alto + 0.2 * R) / (1.85 * R), (1.9 * alto) / (2.85 * R), (0.14 * g.w) / R), 1, FESTEJAN) - 1) * suave(tau / T_FESTEJAN);
}

/** La caja de una de las del final para encuadrarla, ya acomodada. */
export function cajaDeFinalista(d: Finalistas, g: Geo, i: number, t: number, margen = 1.5): Caja {
  const c = cajaDeFlor(g, d.lugar[i] as Lugar, margen * crecenEn(d, g, t));
  return { ...c, x: c.x + apartadoEn(d, g, i, t), y: c.y + subeEn(d, g, i, t) };
}

/* -------------------------------------------------------------- la luz del árbol */

/** Hasta dónde se llena la panza con la gente que baja, y hasta dónde llega la luz antes del golpe, en partes del alto del tronco. */
export const LUZ_PANZA = 0.44;
export const LUZ_CUELLO = 0.9;

/**
 * Hasta dónde llega la luz adentro del tronco, de 0 (apagado) a 1 (la boca, donde nace la copa). Se llena con cada persona que
 * aterriza: es el reloj del juego. Con varios premios sube un tramo con cada uno. En el silencio sube con cada latido
 * (`latidos`, de 0 a 1, los que ya sonaron) y con el golpe llega arriba.
 */
export function luzDelArbol(d: Pick<Datos, "n" | "olas" | "tCae" | "durCaida" | "tPremio">, t: number, latidos: number, golpe: boolean): number {
  if (golpe) return 1;
  const o = d.olas[0] as Ola, caen = d.tCae.filter((c) => Number.isFinite(c)).length;
  let panza = caen ? 0 : suave((t - o.t0) / Math.max(0.1, o.t1 - o.t0));
  if (caen) for (let i = 0; i < d.n; i++) if (Number.isFinite(d.tCae[i])) panza += suave((t - (d.tCae[i] as number) - (d.durCaida[i] as number)) / 0.5) / caen;
  let luz = LUZ_PANZA * panza;
  const premios = d.tPremio.filter((x) => Number.isFinite(x));
  if (premios.length) luz += (0.26 * premios.reduce((a, x) => a + suave((t - x) / 0.35), 0)) / premios.length;
  return luz + (LUZ_CUELLO - luz) * acotar(latidos, 0, 1);
}

/** Quién cayó y ya está en el suelo en `t`, en el orden en que llegó. */
export function enElSueloEn(d: Datos, t: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < d.n; i++) if (tPosa(d, i) <= t) out.push(i);
  return out.sort((a, b) => tPosa(d, a) - tPosa(d, b) || a - b);
}
