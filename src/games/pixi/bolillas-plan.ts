import type { FinalParaElVideo } from "../para-el-video";
import { nombresDelJuego } from "../nombres";
import {
  ALTO_DE_SIEMPRE, BOLILLA_R, PUNTAS, PUNTAS_DE_RAPIDO, RAYA, apoyada, hundida, lugaresEnElHoyo, lugaresEnLaRaya, altoCon, radioCon, radioDelBorde, radioDelHoyo, suave, type Lugar3, type Pun,
} from "./bolillas-tierra";
import { alLadoDelHoyo, altoDe, enElPasto, enLaRaya, type Puesto } from "./bolillas-lugares";
import { decisivo as momentoDecisivo } from "./decisivo";
import { planoEntero, planoSobre } from "./kit/director";
import { acotar, sembrar } from "./kit/azar";
import { golpesDePremios } from "./kit/golpes";
import { PRIORIDAD } from "./kit/guion";
import { marcadorPorSalidas } from "./kit/marcador";
import type { Caja, Contexto, Kit, LineaGuion, Momentos, Plan, Respuestas, TipoPaso, Zona } from "./kit/tipos";

export type { Lugar3, Pun };

/**
 * Bolillas: el plan, puro.
 *
 * Hay un hoyo en la tierra donde entra una sola bolilla (o tantas como premios). De a una, cada persona baja a la raya y tira la suya con el
 * dedo. Si le pega a la que está adentro, la saca y se queda en su lugar. Si no, se va. Gana quien se queda en el hoyo.
 *
 * El resultado ya lo fijó el protocolo: el plan solo lo cuenta. En qué orden se va la gente es una mezcla de la ronda con quien gana al
 * final, y de ahí sale quién tira: si le toca irse a quien está en el hoyo, tira cualquiera de quienes esperan, sorteado entre todos. Si
 * le toca irse a otra persona, tira ella y no entra. Así, después de cada tiro, quien está en el hoyo gana tan seguido como quien espera.
 *
 * Dónde está cada persona quiere decir siempre lo mismo (`Donde`): en el banco, le falta tirar. En la raya, está tirando. Al lado del hoyo,
 * va ganando. En el pasto, ya tiró. Por dónde rueda cada bolilla es una cuenta de dónde sale y dónde para, sin física suelta.
 *
 * Las horas se piensan en segundos de verdad, en el ritmo Normal, y se escriben en segundos del juego: `E` es cuántos de estos hay en uno
 * de verdad. Sin DOM, sin reloj y sin `Math.random`.
 */

/** Cuántas personas tiran de a una. Con más, antes tiran por grupos hasta que quedan estas. */
export const CANICAS_MAX = 12;
/** Hasta cuántos premios se cuidan todas las que ganan debajo del cartel. */
export const A_LA_VISTA = 5;
/** Cuánto antes del golpe cae la bolilla que decide, en segundos de verdad: ese rato se ve entero, sin nada encima. */
export const SIN_NADA_ENCIMA = 0.9;
/** Lo que tarda la bolilla en volver a la mano de su dueño, y en quedar apoyada en el pasto, en segundos de verdad. */
export const VUELVE = 0.34;
/** Lo que tarda alguien en llegar de un lugar a otro, en segundos de verdad. */
export const CAMINA = 0.62;
/** Lo que tarda en caer al hoyo la bolilla de quien gana. */
export const CAE = 0.42;

/** El tamaño de la pantalla y la franja libre entre la barra de arriba y el relator. */
export interface Pant {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
}

/** Cómo termina un tiro. Los cinco de `ERRORES` sacan a quien tiró. `saca`, a quien estaba en el hoyo. */
export type Como = "entra" | "saca" | "corta" | "pasa" | "borde" | "pica" | "refilon" | "vueltas";
export const ERRORES = ["corta", "pasa", "pica", "borde", "refilon"] as const;

/** Un tiro de los de a uno. */
export interface Tiro {
  /** Quién tira, por su puesto en la lista. */
  quien: number;
  /** El ¡TINK!, y cuándo pasa el hecho: entra, saca a la otra o ya se sabe que no. */
  tTira: number;
  t: number;
  como: Como;
  /** Quién se va con este tiro, o -1. */
  seVa: number;
  /** De qué punta de la raya tira. En Rápido hay una más. */
  punta: number;
  /** El de la jugada de muestra: no se va nadie. */
  practica: boolean;
}

/** Un grupo que tira junto, cuando son más de doce: al mismo hoyo, que es más ancho. Quien queda adentro sigue. */
export interface Tanda {
  /** Cuándo bajan a la raya, el ¡TINK! y cuándo se sabe quiénes quedaron adentro. */
  baja: number;
  tTira: number;
  t: number;
  gente: readonly number[];
  siguen: readonly number[];
  seVan: readonly number[];
}

export type Donde = "banco" | "raya" | "hoyo" | "pasto";
/** Desde cuándo está alguien yendo a un lugar, y cuál de los de ahí es el suyo. `de`, entre cuántos se reparte la raya. */
export interface Estancia {
  desde: number;
  donde: Donde;
  cual: number;
  de?: number;
}

/** Un pedazo del camino de una bolilla. Entre uno y otro se queda donde estaba. */
export type Tramo =
  /** Va por la tierra. `frena`: 0 llega con la misma velocidad y 1 llega quieta. */
  | { que: "rueda"; t0: number; t1: number; a: Pun; b: Pun; frena: number; salta?: number }
  | { que: "arco"; t0: number; t1: number; a: Lugar3; b: Lugar3; sube: number }
  | { que: "vuelta"; t0: number; t1: number; r: number; a0: number; a1: number; frena: number }
  | { que: "aLaMano"; t0: number; t1: number; a: Lugar3 }
  | { que: "deLaMano"; t0: number; t1: number; b: Pun };

/** Un momento que merece verse de cerca: quién, a qué hora, si se va o aguanta, y con qué dibujo. */
export interface MomentoCerca {
  t: number;
  quien: number;
  /** Quién más está en eso: a quien le pegan, o quien le tiró. */
  con: number;
  va: "sale" | "aguanta";
  dibujo: Como;
}

export interface Datos {
  n: number;
  /** Segundos del juego por cada segundo de verdad, en el ritmo con que se pensó. */
  E: number;
  ganador: number;
  ganadores: number[];
  /** Quien pierde el último tiro, o -1. */
  rival: number;
  /** Quienes tiran de a uno, en el orden de la lista: el lugar de nadie dice nada. */
  finalistas: number[];
  tandas: Tanda[];
  /** Cuándo se achica el hoyo después de los grupos (0 sin grupos) y cuándo empiezan los tiros de a uno. */
  tAchica: number;
  tTroya: number;
  tiros: Tiro[];
  /** En qué orden se va la gente, sin contar los grupos. */
  orden: number[];
  /** El final: quiénes dan vueltas por el borde, desde cuándo, cuándo se decide, y quién queda afuera. */
  final: { quienes: number[]; t: number; tCae: number; pierde: number; r: number; a0: number; gira: number };
  estancias: Estancia[][];
  caminos: Tramo[][];
  /** Entre dos tiros, sin ninguna bolilla rodando: ahí entra, si se quiere, una escena del lugar. Nunca en el final. */
  huecos: { desde: number; hasta: number }[];
  vinetas: MomentoCerca[];
  duracion: number;
}

const modulo = (p: Pun): number => Math.hypot(p.x, p.y);
const por = (p: Pun, k: number): Pun => ({ x: p.x * k, y: p.y * k });
const mas = (a: Pun, b: Pun): Pun => ({ x: a.x + b.x, y: a.y + b.y });
const haciaEl = (a: Pun, b: Pun): Pun => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};
const girado = (p: Pun, a: number): Pun => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const angulo = (p: Pun): number => Math.atan2(p.y, p.x);
const enAngulo = (a: number, r: number): Pun => ({ x: r * Math.cos(a), y: r * Math.sin(a) });

function mezclar<T>(xs: T[], rng: () => number): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [xs[i], xs[j]] = [xs[j] as T, xs[i] as T];
  }
  return xs;
}
const uno = <T,>(xs: readonly T[], rng: () => number): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))] as T;

/** Los premios que de verdad son de alguien de la lista, una vez cada uno y en el orden del sorteo. */
export function indicesValidos(personas: number, premios: readonly number[]): number[] {
  return [...new Set(premios.filter((i) => Number.isInteger(i) && i >= 0 && i < personas))];
}
/** Si las bolillas con premio entran en el hoyo y queda una más para tirar. Es el tope del catálogo y de `state.ts`: once. */
export const cabenEnElHoyo = (premios: number): boolean => premios < CANICAS_MAX;

/* ------------------------------------------------------------------ las horas */

/** De a cuántas personas tiran los grupos: el tamaño de cada uno, y cuántas entran en el hoyo. */
export function gruposDe(n: number): { son: number[]; entran: number } {
  if (n <= CANICAS_MAX) return { son: [], entran: 0 };
  const cuantos = n <= 24 ? 2 : 3;
  return { son: Array.from({ length: cuantos }, (_, i) => Math.floor(n / cuantos) + (i < n % cuantos ? 1 : 0)), entran: CANICAS_MAX / cuantos };
}
/** Lo que dura el juego hasta el golpe, en segundos del juego. `salen`: cuántas personas se van en los tiros de a uno. */
export function duracionDe(n: number, salen: number): number {
  if (!salen) return 8.6;
  const oleadas = n <= CANICAS_MAX ? 0 : n <= 28 ? 1 : n <= 72 ? 2 : 3;
  return 10 + 1.6 * (salen - 1) + (oleadas ? 0.9 + 2.8 * oleadas : 0);
}
/** Los segundos de verdad que hay hasta el golpe en Normal y en Rápido, y hasta dónde se estira o se acorta un juego (`estiramiento.ts`). */
const NORMAL = 31.5, RAPIDO = 13.5, ESTIRA = 2.2, ACORTA = 0.55;

/** Las horas de todo, en segundos de verdad. */
interface Horas {
  total: number;
  /** El ¡TINK! y el hecho de cada tiro de práctica. */
  muestra: { tira: number; hecho: number }[];
  vuelven: number;
  tandas: { baja: number; tira: number; hecho: number }[];
  achica: number;
  empieza: number;
  entra: { tira: number; hecho: number };
  tiros: { tira: number; hecho: number }[];
  quedan: number;
  ultimo: { tira: number; pega: number };
  cae: number;
}
/** Cuánto rueda una bolilla del ¡TINK! al hecho. */
const RUEDA = 0.5;

/** Con varios premios, las primeras tiran juntas y entran una detrás de otra: cuánto hay entre una y la que sigue. */
const entreLasPrimeras = (premios: number): number => (premios > 1 ? Math.min(0.16, 1.1 / premios) : 0);

function horasDe(n: number, salen: number, premios: number, apurado: boolean): Horas {
  const nominal = duracionDe(n, salen), total = apurado ? Math.max(ACORTA * nominal, Math.min(ESTIRA * nominal, RAPIDO)) : Math.min(ESTIRA * nominal, NORMAL);
  const grupos = gruposDe(n).son.length, normales = Math.max(0, salen - 2);
  // Lo que dura cada pedazo, antes de estirar.
  const muestra = grupos || premios > 3 || !salen || (n < premios + 2 && n !== 2) ? 0 : apurado ? 2.75 : 5, intro = apurado ? 0.7 : grupos ? 2.1 : muestra ? 2.2 : 3;
  const juntas = entreLasPrimeras(premios) * (premios - 1), vuelve = grupos ? (apurado ? 0.7 : 1.2) : 0, entra = apurado ? 0 : (grupos ? 1.6 : 2) + juntas, segundo = salen > 1 ? (apurado ? 0 : grupos ? 1.9 : 2.4) : 0;
  const quedan = apurado ? 0.2 : grupos ? 0.8 : 1.1, ultimo = apurado ? 0.95 : grupos ? 1.9 : 2.3, vueltas = apurado ? 1.15 : grupos ? 2.5 : 3.3;
  const final = quedan + ultimo + vueltas + SIN_NADA_ENCIMA, resto = total - intro - muestra - vuelve - entra - segundo - final;
  // En Rápido no hay lugar para tirar de a uno: los primeros van de a dos o de a tres, y los últimos cuatro, solos.
  const deTanda = grupos ? (apurado ? 1.6 : Math.max(2.3, (resto - 1.12 * normales) / grupos)) : 0, libre = resto - grupos * deTanda;
  const paso = normales ? acotar(libre / normales, 1.1, 2.6) : 0;
  const h: Horas = { total, muestra: [], vuelven: 0, tandas: [], achica: 0, empieza: 0, entra: { tira: 0, hecho: 0 }, tiros: [], quedan: 0, ultimo: { tira: 0, pega: 0 }, cae: 0 };
  let t = intro;
  if (muestra) {
    // La segunda tira cuando la primera ya está parada al lado del hoyo. Y después de sacarla se queda ahí un rato, en su claro de sol: es lo
    // que hay que aprender. En Rápido, todo más junto.
    const una = (hecho: number): { tira: number; hecho: number } => ({ tira: t + hecho - (apurado ? 0.4 : RUEDA), hecho: t + hecho });
    h.muestra = apurado ? [una(0.53), una(1.25)] : [una(1.25), una(2.65)];
    // La bolilla tiene que estar de vuelta en la mano antes de que empiecen de verdad.
    h.vuelven = t + muestra - VUELVE - 0.02;
    t += muestra;
  }
  for (let i = 0; i < grupos; i++) {
    const tira = t + (apurado ? 0.5 : 0.8);
    h.tandas.push({ baja: t, tira, hecho: tira + (apurado ? 0.72 : 1) });
    t += deTanda;
  }
  if (grupos) {
    h.achica = t;
    t += vuelve;
  }
  h.empieza = t;
  if (apurado) {
    // Los que entran primero y los que siguen, en grupitos: 0,3 s entre uno y otro, y 0,9 entre un grupito y el que viene.
    // Con varios premios, las que entran primero van aparte: llenan la raya.
    const aparte = premios > 1 ? 1 : 0, tiros = salen, solos = Math.min(4, Math.max(0, tiros - 1)), juntos = Math.max(0, tiros - solos), lugar = total - final - t - 0.9 * solos - juntas - 0.1;
    const caben = Math.max(Math.ceil(juntos / 3), Math.min(juntos, Math.floor((lugar - 0.3 * juntos) / 0.6)));
    let hecho = t + 0.62;
    if (aparte && juntos) {
      h.entra = { tira: hecho - 0.42, hecho };
      hecho += juntas + 0.9;
    }
    for (let g = 0, van: number = aparte; g < caben; g++) {
      const quedan = Math.max(0, juntos - van), son = Math.ceil(quedan / (caben - g));
      if (!son) continue;
      for (let j = 0; j < son; j++, van++) (van ? h.tiros.push({ tira: hecho + 0.3 * j - 0.42, hecho: hecho + 0.3 * j }) : (h.entra = { tira: hecho - 0.42, hecho }));
      hecho += 0.3 * (son - 1) + 0.9;
    }
    for (let j = 0; j < solos; j++) {
      h.tiros.push({ tira: hecho - 0.42, hecho });
      hecho += 0.9;
    }
    t = Math.max(t + 0.5, hecho - 0.55);
    if (!juntos) h.entra = { tira: t - 0.1, hecho: t + 0.32 };
  } else {
    h.entra = { tira: t + (entra - juntas) * 0.45, hecho: t + (entra - juntas) * 0.45 + RUEDA + 0.1 };
    t += entra;
    if (segundo) {
      h.tiros.push({ tira: t + segundo * 0.4, hecho: t + segundo * 0.4 + 0.7 });
      t += segundo;
    }
    for (let i = 0; i < normales; i++) {
      const hecho = t + Math.max(0.85, 0.56 * paso);
      h.tiros.push({ tira: hecho - RUEDA, hecho });
      t += paso;
    }
  }
  h.quedan = t;
  t += quedan;
  h.ultimo = { tira: t + ultimo - (apurado ? 0.45 : 0.7), pega: t + ultimo };
  h.cae = h.ultimo.pega + vueltas;
  // Lo que sobra o falta se reparte parejo, salvo el rato que se ve sin nada encima.
  const k = (total - SIN_NADA_ENCIMA) / h.cae, x = (v: number): number => v * k, par = (p: { tira: number; hecho: number }) => ({ hecho: x(p.hecho), tira: x(p.hecho) - (p.hecho - p.tira) * Math.min(1, k) });
  return {
    total, muestra: h.muestra.map(par), vuelven: x(h.vuelven), tandas: h.tandas.map((y) => ({ baja: x(y.baja), ...par(y) })), achica: x(h.achica), empieza: x(h.empieza), entra: par(h.entra), tiros: h.tiros.map(par),
    quedan: x(h.quedan), ultimo: { tira: x(h.ultimo.pega) - (h.ultimo.pega - h.ultimo.tira) * Math.min(1, k), pega: x(h.ultimo.pega) }, cae: total - SIN_NADA_ENCIMA,
  };
}

/* ------------------------------------------------------------------ los caminos */

/** Dónde está una bolilla en un tramo de su camino, a la hora `t`. En la mano, null. */
export function enElTramo(x: Tramo, t: number, hoyo: number, r: number): Lugar3 | null {
  const u = acotar((t - x.t0) / Math.max(1e-6, x.t1 - x.t0), 0, 1);
  if (x.que === "aLaMano" || x.que === "deLaMano") return null;
  if (x.que === "rueda") {
    const f = u + x.frena * u * (1 - u), p = { x: x.a.x + (x.b.x - x.a.x) * f, y: x.a.y + (x.b.y - x.a.y) * f };
    return { ...p, h: apoyada(p, hoyo, r) + (x.salta ?? 0) * 4 * u * (1 - u) };
  }
  if (x.que === "arco") return { x: x.a.x + (x.b.x - x.a.x) * u, y: x.a.y + (x.b.y - x.a.y) * u, h: x.a.h + (x.b.h - x.a.h) * u + x.sube * 4 * u * (1 - u) };
  const p = enAngulo(x.a0 + (x.a1 - x.a0) * (1 - (1 - u) ** (1 + x.frena)), x.r);
  return { ...p, h: apoyada(p, hoyo, r) };
}
const seDurmio = (x: Tramo): Lugar3 | null => enElTramo(x, x.t1, 0, BOLILLA_R);

/** Lo que hay en el hoyo mientras se tira: quién está en cada lugar. */
interface Adentro {
  lugares: readonly Pun[];
  quien: number[];
}

/**
 * Las formas en que puede salir un tiro, de la que más se quiere a la que menos: el plan se queda con la primera que no pasa por encima de
 * ninguna otra bolilla. `suya` es el camino de la que se tira y `otra`, el de la que sale, si sale.
 */
interface Tirado {
  suya: Tramo[];
  otra: Tramo[];
  paran: number;
}
function* formasDelTiro(o: { como: Como; tTira: number; t: number; E: number; desde: Pun; adentro: Adentro; lugar: number; cerca: number; lado: 1 | -1; corto?: boolean }): Generator<Tirado> {
  // Si así no hay por dónde, las mismas con la salida más corta: la bolilla queda antes de llegar a los pies de nadie.
  for (const sigue of [1, 0.7, 0.45]) yield* formasConSalida(o, sigue);
}
function* formasConSalida(o: Parameters<typeof formasDelTiro>[0], sigue: number): Generator<Tirado> {
  const { como, tTira, t, E, desde, adentro, lugar } = o, R = BOLILLA_R, s = adentro.lugares.length, dir = haciaEl(desde, { x: 0, y: 0 }), hoyo = radioDelHoyo(s), borde = radioDelBorde(s);
  const suyo = adentro.lugares[lugar] as Pun, abajo = (p: Pun): Lugar3 => ({ ...p, h: hundida() }), labio = (p: Pun): Lugar3 => ({ ...p, h: apoyada(p, hoyo) });
  if (como === "entra") {
    for (const larga of s === 1 ? [0.1] : [0.2, 0.28, 0.36, 0.44]) for (const sube of s === 1 ? [0.012] : [0.03, 0.14, 0.22, 0.32, 0.46, 0.62]) {
      const al = haciaEl(desde, suyo), entra = mas(suyo, por(al, -(hoyo * 1.02 + al.x * suyo.x + al.y * suyo.y))), dura = Math.min(larga * E, 0.9 * (t - tTira));
      yield { suya: [{ que: "rueda", t0: tTira, t1: t - dura, a: desde, b: entra, frena: 0.25 }, { que: "arco", t0: t - dura, t1: t + 0.08 * E, a: labio(entra), b: abajo(suyo), sube }], otra: [], paran: t + 0.1 * E };
    }
    // Con muchas a la vez puede no haber por dónde rodar: esa va por el aire, de la raya al hoyo.
    if (s > 1) for (const tarda of [0, 0.08, 0.16]) for (const sube of [0.3, 0.45, 0.62, 0.8]) yield { suya: [{ que: "arco", t0: tTira + tarda * E, t1: t + 0.08 * E, a: { ...desde, h: R }, b: abajo(suyo), sube }], otra: [], paran: t + 0.1 * E };
    return;
  }
  if (como === "saca" && s === 1) {
    // Rueda hasta que se tocan los dos vidrios, frenan un instante, y se queda con el lugar.
    const alto = R + 0.013 - hundida(), toca = por(dir, -Math.sqrt(4 * R * R - alto * alto) * 1.005);
    for (const lado of [o.lado, -o.lado]) for (const gira of [0.32, 0.6, 0.95]) {
      const va = girado(dir, lado * gira), cae = por(va, 0.3 + 0.16 * sigue);
      yield {
        suya: [{ que: "rueda", t0: tTira, t1: t, a: desde, b: toca, frena: 0 }, { que: "arco", t0: t + 0.05 * E, t1: t + 0.2 * E, a: labio(toca), b: abajo(suyo), sube: 0.02 }],
        otra: [{ que: "arco", t0: t, t1: t + 0.32 * E, a: abajo(suyo), b: { ...cae, h: R }, sube: 0.2 } satisfies Tramo, { que: "rueda", t0: t + 0.32 * E, t1: t + 0.5 * E, a: cae, b: por(va, 0.3 + 0.32 * sigue), frena: 1 } satisfies Tramo].slice(0, o.corto ? 1 : 2), paran: t + (o.corto ? 0.32 : 0.5) * E,
      };
    }
    return;
  }
  if (como === "saca") {
    // Con varias adentro, la que llega salta por arriba de las demás, le cae de costado a la que saca, y la empuja para afuera.
    const afuera = modulo(suyo) > R ? angulo(suyo) : angulo(dir);
    for (const vuela of [0.3, 0.42].map((v) => Math.min(v * E, 0.85 * (t - tTira)))) for (const rebote of [0.09, 0.16]) for (const alza of [0.95, 1.1]) for (const g of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2]) for (const sube of [0.16, 0.26, 0.38]) for (const salto of [0.12, 0.2, 0.3]) {
      const va = enAngulo(afuera + g * o.lado, 1), encima: Lugar3 = { ...mas(suyo, por(va, -2.03 * R * Math.cos(alza))), h: hundida() + 2.03 * R * Math.sin(alza) }, salta = por(dir, -(hoyo + 3 * R));
      const cruza = -(va.x * suyo.x + va.y * suyo.y), largo = cruza + Math.sqrt(Math.max(0, cruza * cruza - modulo(suyo) ** 2 + (hoyo + 0.14 + 0.12 * sigue) ** 2)), cae = mas(suyo, por(va, largo));
      yield {
        suya: [{ que: "rueda", t0: tTira, t1: t - vuela, a: desde, b: salta, frena: 0 }, { que: "arco", t0: t - vuela, t1: t, a: labio(salta), b: encima, sube }, { que: "arco", t0: t, t1: t + 0.32 * E, a: encima, b: abajo(suyo), sube: rebote }],
        otra: [{ que: "arco", t0: t, t1: t + 0.36 * E, a: abajo(suyo), b: { ...cae, h: R }, sube: salto }, ...(o.corto ? [] : [{ que: "rueda", t0: t + 0.36 * E, t1: t + 0.5 * E, a: cae, b: mas(cae, por(va, 0.1)), frena: 1 } satisfies Tramo])], paran: t + (o.corto ? 0.36 : 0.5) * E,
      };
    }
    return;
  }
  // Los errores se van arrimando: los primeros quedan lejos y los últimos, en el borde. `cerca` va de 0 a 1.
  for (const lado of [o.lado, -o.lado]) for (const menos of [0, 0.25, 0.5, 0.8, 1.1]) {
    const lejos = 1 - o.cerca + menos;
    let suya: Tramo[];
    if (como === "corta") suya = [{ que: "rueda", t0: tTira, t1: t + 0.12 * E, a: desde, b: girado(por(dir, -(borde + R * (0.9 + 4.2 * lejos))), lado * 0.12 * menos), frena: 1 }];
    else if (como === "pasa") {
      const junto = por(girado(dir, (lado * Math.PI) / 2), borde + R * (0.12 + 1.5 * lejos)), rumbo = haciaEl(desde, junto);
      suya = [{ que: "rueda", t0: tTira, t1: t, a: desde, b: junto, frena: 0 }, { que: "rueda", t0: t, t1: t + 0.42 * E, a: junto, b: mas(junto, por(rumbo, 0.62 * sigue)), frena: 1 }];
    } else if (como === "pica") {
      const piedra = por(dir, -(borde + 2.9 * R)), rumbo = girado(dir, lado * (0.85 + 0.35 * lejos));
      suya = [{ que: "rueda", t0: tTira, t1: t - 0.06 * E, a: desde, b: piedra, frena: 0 }, { que: "rueda", t0: t - 0.06 * E, t1: t + 0.4 * E, a: piedra, b: mas(piedra, por(rumbo, 0.5 * sigue)), frena: 1, salta: 0.1 }];
    } else if (como === "refilon") {
      // Roza a la de adentro, que tiembla y se queda.
      const toca = enAngulo(angulo(por(dir, -1)) + lado * (0.55 + 0.1 * menos), borde), rumbo = girado(dir, -lado * (1.05 + 0.3 * menos));
      suya = [{ que: "rueda", t0: tTira, t1: t, a: desde, b: toca, frena: 0 }, { que: "rueda", t0: t, t1: t + 0.44 * E, a: toca, b: mas(toca, por(rumbo, 0.42 * sigue)), frena: 1 }];
    } else {
      // Da la vuelta por el borde, y sale.
      const llega = tTira + (t - tTira) * 0.45, a0 = angulo(por(dir, -1)), a1 = a0 + lado * 2 * Math.PI * (0.86 - 0.12 * menos), sale = enAngulo(a1, borde), rumbo = girado(por(sale, 1 / borde), lado * 0.9);
      suya = [{ que: "rueda", t0: tTira, t1: llega, a: desde, b: por(dir, -borde), frena: 0 }, { que: "vuelta", t0: llega, t1: t, r: borde, a0, a1, frena: 0.5 }, { que: "rueda", t0: t, t1: t + 0.34 * E, a: sale, b: mas(sale, por(rumbo, 0.3 * sigue)), frena: 1 }];
    }
    yield { suya, otra: [], paran: Math.max(...suya.map((x) => x.t1)) };
  }
}

/** Dónde está una bolilla a la hora `t` con ese camino, si está en la tierra. */
function enElCamino(xs: readonly Tramo[], t: number, hoyo: number, r: number): Lugar3 | null {
  let k = -1;
  for (let i = 0; i < xs.length; i++) if ((xs[i] as Tramo).t0 <= t) k = i;
  const x = xs[k];
  if (!x || x.que === "aLaMano") return null;
  if (x.que === "deLaMano") return t >= x.t1 ? { ...x.b, h: apoyada(x.b, hoyo, r) } : null;
  return enElTramo(x, t, hoyo, r);
}
/** Los lugares de un camino, de a poco, para compararlo con otros. */
const PASOS = 56;
const fotos = (xs: readonly Tramo[], desde: number, hasta: number, hoyo: number, r: number, pasos = PASOS): (Lugar3 | null)[] => Array.from({ length: pasos + 1 }, (_, i) => enElCamino(xs, desde + ((hasta - desde) * i) / pasos, hoyo, r));
/** Lo más que se enciman dos, en partes de sus dos radios. */
function seEnciman(a: readonly (Lugar3 | null)[], b: readonly (Lugar3 | null)[], r: number): number {
  let cerca = Infinity;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = b[i];
    if (p && q) cerca = Math.min(cerca, (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.h - q.h) ** 2);
  }
  return Math.max(0, 1 - Math.sqrt(cerca) / (2 * r));
}
/** Alguien parado o sentado cerca del hoyo, desde que llega hasta que se va. */
interface Cuerpo extends Pun {
  alto: number;
  llega: number;
  sale: number;
}
/** Lo que ocupan los pies y las piernas de alguien a cada lado, en partes de su alto. */
export const PIES = 0.2;
/** Lo más que se mete una bolilla entre los pies de alguien, en partes de lo que ocupan los dos. */
function seMete(f: readonly (Lugar3 | null)[], pies: readonly Cuerpo[], desde: number, hasta: number): number {
  let peor = 0;
  for (const q of pies) {
    const cabe = BOLILLA_R + PIES * q.alto;
    f.forEach((p, i) => {
      const t = desde + ((hasta - desde) * i) / Math.max(1, f.length - 1);
      if (p && t >= q.llega && t <= q.sale && p.h < 0.5 * q.alto) peor = Math.max(peor, 1 - Math.hypot(p.x - q.x, p.y - q.y) / cabe);
    });
  }
  return peor;
}
/** Cuánto se tolera entre dos vidrios que se tocan. */
const SE_TOCAN = 0.015;
/** La primera forma de `opciones` que no pasa por encima de nadie, o la que menos. */
function laLibre<T>(opciones: Iterable<T>, mide: (x: T) => number): T {
  let mejor: T | undefined, nota = Infinity;
  for (const x of opciones) {
    const v = mide(x);
    if (v < nota) [mejor, nota] = [x, v];
    if (nota <= SE_TOCAN) break;
  }
  return mejor as T;
}

/** De a cuántas tiran a la vez, como mucho, para buscarle a cada una un camino libre: la cuenta crece con el cuadrado y se hace antes de empezar. */
export const CON_CAMINO_LIBRE = 70;
/** Los caminos de un grupo que tira junto: los que siguen quedan adentro del hoyo y los demás, afuera, cada uno en un lugar libre. */
function caminosDeLaTanda(x: Tanda, n: number, E: number, rng: () => number): Map<number, Tramo[]> {
  if (x.gente.length > CON_CAMINO_LIBRE) return caminosDeMuchas(x, n, E);
  // Si en un orden alguna no encuentra por dónde pasar, se prueba con otro. Con cientos, cada vuelta cuesta y van menos.
  let mejor = enUnOrden(x, n, E, rng);
  for (let i = 0; i < (n > 90 ? 2 : n > 60 ? 8 : n > 30 ? 24 : 80) && mejor.pisa > SE_TOCAN; i++) {
    const otra = enUnOrden(x, n, E, rng);
    if (otra.pisa < mejor.pisa) mejor = otra;
  }
  return mejor.caminos;
}
/**
 * Con cientos en un grupo no se busca nada: cada una va derecho a su lugar, por el aire si sale de atrás. Las que quedan afuera se acomodan
 * en ronda, de adentro hacia afuera, y cada quien va al lugar que tiene enfrente. El sitio no manda acá esas listas (`playableGame`).
 */
function caminosDeMuchas(x: Tanda, n: number, E: number): Map<number, Tramo[]> {
  const r = radioCon(n), alto = altoCon(n), entran = gruposDe(n).entran, hoyo = radioDelHoyo(entran, r), borde = radioDelBorde(entran, r), raya = lugaresEnLaRaya(x.gente.length, alto), out = new Map<number, Tramo[]>();
  const lugares = lugaresEnElHoyo(entran, r), afuera: Pun[] = [];
  for (let k = 0; afuera.length < x.seVan.length; k++) {
    const lejos = borde + r * (0.7 + 2.1 * k), son = Math.floor((2 * Math.PI * lejos) / (2.1 * r));
    for (let j = 0; j < son && afuera.length < x.seVan.length; j++) afuera.push(enAngulo((2 * Math.PI * j) / son, lejos));
  }
  const desde = new Map(x.gente.map((i, j) => [i, raya[j] as Pun & { fila: number }])), porAltura = (a: Pun, b: Pun): number => a.y - b.y;
  const llevar = (quienes: readonly number[], van: readonly Pun[], h: (p: Pun) => number): void => {
    const orden = [...quienes].sort((a, b) => porAltura(desde.get(a) as Pun, desde.get(b) as Pun)), suyos = van.slice(0, orden.length).sort(porAltura);
    orden.forEach((i, j) => {
      const de = desde.get(i) as Pun & { fila: number }, b = suyos[j] as Pun;
      out.set(i, [{ que: "arco", t0: x.tTira, t1: x.t, a: { ...de, h: r }, b: { ...b, h: h(b) }, sube: (de.fila ? 1.3 : 0.5) * alto }]);
    });
  };
  llevar(x.siguen, lugares, () => hundida(r));
  llevar(x.seVan, afuera, (p) => apoyada(p, hoyo, r));
  return out;
}
function enUnOrden(x: Tanda, n: number, E: number, rng: () => number): { caminos: Map<number, Tramo[]>; pisa: number } {
  let pisa = 0;
  const r = radioCon(n), alto = altoCon(n), entran = gruposDe(n).entran, lugares = lugaresEnElHoyo(entran, r), hoyo = radioDelHoyo(entran, r), borde = radioDelBorde(entran, r), dura = x.t - x.tTira;
  // Con muchas a la vez son más chicas y se mira con pasos más largos: la cuenta crece con el cuadrado.
  const FINO = x.gente.length > 30 ? 48 : 96;
  const raya = lugaresEnLaRaya(x.gente.length, alto), desde = new Map(x.gente.map((i, j) => [i, raya[j] as Pun & { fila: number }])), out = new Map<number, Tramo[]>(), fin = x.t + 0.3 * E;
  /** Las que todavía no se tiraron, quietas en la raya: nadie les pasa por encima. */
  const quietas = new Map(x.gente.map((i) => [i, fotos([{ que: "rueda", t0: x.tTira - 1, t1: x.tTira, a: desde.get(i) as Pun, b: desde.get(i) as Pun, frena: 0 }], x.tTira, fin, hoyo, r, FINO)]));
  const poner = (i: number, opciones: Iterable<Tramo[]>): void => {
    quietas.delete(i);
    /** Ese lugar ya está ocupado: se sabe sin mirar todo el camino. */
    const ocupado = (c: readonly Tramo[]): boolean => {
      const u = c.at(-1) as Extract<Tramo, { que: "arco" | "rueda" }>;
      return paradas.some((p) => Math.hypot(p.x - u.b.x, p.y - u.b.y) < 1.95 * r);
    };
    const otras = [...quietas.values()].map((f) => f.slice(0, 1 + FINO / 4)), suya = laLibre(opciones, (c) => {
      if (ocupado(c)) return 0.9;
      const f = fotos(c, x.tTira, fin, hoyo, r, FINO);
      let peor = 0;
      for (const y of puestas) if ((peor = Math.max(peor, seEnciman(f, y, r))) > 0.6) return peor;
      const antes = f.slice(0, 1 + FINO / 4);
      for (const y of otras) peor = Math.max(peor, seEnciman(antes, y, r));
      return peor;
    });
    out.set(i, suya);
    const suyas = fotos(suya, x.tTira, fin, hoyo, r, FINO);
    for (const y of puestas) pisa = Math.max(pisa, seEnciman(suyas, y, r));
    paradas.push((suya.at(-1) as Extract<Tramo, { que: "arco" | "rueda" }>).b);
    puestas.push(suyas);
  };
  const paradas: Pun[] = [], puestas: (Lugar3 | null)[][] = [], libres = new Set(lugares.map((_, i) => i)), van = mezclar([...x.siguen], rng);
  // Primero las que entran, bien seguidas: cada una al lugar que quede.
  van.forEach((i, k) => {
    const de = desde.get(i) as Pun & { fila: number };
    let cual = -1;
    const lugarDe = new Map<Tramo[], number>();
    poner(i, (function* () {
      for (let d = 0; d < 40; d++) for (const l of libres) for (const [sube, salto] of [[1.7 * r, 0.16], [3.2 * r, 0.24], [5 * r, 0.24], [7 * r, 0.3]] as const) {
        const suyo = lugares[l] as Pun, dir = haciaEl(de, suyo), sale = x.tTira + 0.07 * dura * (d >> 3), llega = x.t - dura * 0.55 * (1 - (k + 1) / van.length) - (d % 8) * 0.028 * dura + 0.05 * E, labio = mas(suyo, por(dir, -(hoyo + 1.2 * r))), c: Tramo[] = de.fila
          ? [{ que: "arco", t0: sale, t1: llega, a: { ...de, h: r }, b: { ...suyo, h: hundida(r) }, sube: 1.3 * alto }]
          : [{ que: "rueda", t0: sale, t1: llega - salto * E, a: de, b: labio, frena: 0.2 }, { que: "arco", t0: llega - salto * E, t1: llega, a: { ...labio, h: apoyada(labio, hoyo, r) }, b: { ...suyo, h: hundida(r) }, sube }];
        lugarDe.set(c, l);
        yield c;
      }
    })());
    cual = lugarDe.get(out.get(i) as Tramo[]) ?? -1;
    libres.delete(cual);
  });
  // Después las que no: quedan cortas o al costado.
  mezclar([...x.seVan], rng).forEach((i) => {
    const de = desde.get(i) as Pun & { fila: number }, a = angulo(de), gira = rng() < 0.5 ? 1 : -1;
    poner(i, (function* () {
      for (let k = 0; k < 840; k++) {
        const sale = x.tTira + 0.06 * dura * (k % 4), j = k % 21, b = enAngulo(a + gira * (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.14, borde + r * (0.7 + 1.05 * Math.floor(k / 42))), t1 = x.t + (k % 42 < 21 ? 0.02 : 0.2) * E;
        yield de.fila ? [{ que: "arco", t0: sale, t1: t1 - 0.05 * E, a: { ...de, h: r }, b: { ...b, h: apoyada(b, hoyo, r) }, sube: (1.3 + 0.6 * (k % 3)) * alto }] : [{ que: "rueda", t0: sale, t1, a: de, b, frena: 0.9 }];
      }
    })());
  });
  return { caminos: out, pisa };
}

/* ------------------------------------------------------------------ la historia */

/** Un tiro de los de a uno, antes de saber cómo se ve: quién tira, quién se va, si le pegó a la del hoyo, y en qué lugar está. */
interface Turno {
  quien: number;
  seVa: number;
  saca: boolean;
  lugar: number;
}
/**
 * Quién se va y quién tira. El orden en que se van es una mezcla de la ronda con quien gana al final, y de ahí sale quién tira: si le toca
 * irse a quien está en el hoyo, tira cualquiera de quienes esperan. Si le toca a otra persona, tira ella. El último de `orden` se va en el
 * último tiro, que lo tira quien quede en `esperan`.
 */
export function turnosDe(finalistas: readonly number[], ganan: ReadonlySet<number>, rng: () => number): { orden: number[]; primeros: number[]; turnos: Turno[]; esperan: Set<number>; adentro: number[] } {
  const orden = mezclar(finalistas.filter((i) => !ganan.has(i)), rng), primeros = orden.length ? mezclar([...finalistas], rng).slice(0, finalistas.length === 2 ? 0 : ganan.size) : [];
  const esperan = new Set(finalistas.filter((i) => !primeros.includes(i))), adentro = [...primeros];
  const turnos = orden.slice(0, -1).map((seVa): Turno => {
    const lugar = adentro.indexOf(seVa), saca = lugar >= 0, quien = saca ? uno([...esperan], rng) : seVa;
    esperan.delete(quien);
    if (saca) adentro[lugar] = quien;
    return { seVa, quien, saca, lugar };
  });
  return { orden, primeros, turnos, esperan, adentro };
}

export function planBolillas(ctx: Contexto): Plan<Datos> {
  const n = ctx.nombres.length, ganadores = indicesValidos(n, ctx.ganadores), ganador = ganadores[0], M = ganadores.length;
  if (ganador === undefined) throw new RangeError("Bolillas necesita a quien gana");
  if (!cabenEnElHoyo(M)) throw new RangeError("Los premios no entran en el hoyo");
  // La historia del director de emoción da el sabor de la cámara. Se pide primero: así gasta siempre el mismo azar.
  const historia = ctx.historia(Math.max(2, n), ganador), rng = ctx.rng, ganan = new Set(ganadores);
  const deLado = sembrar(Math.floor(ctx.azar("lado") * 4294967296)), deLaMuestra = sembrar(Math.floor(ctx.azar("muestra") * 4294967296)), delTiro = sembrar(Math.floor(ctx.azar("tiro") * 4294967296));
  const todos = Array.from({ length: n }, (_, i) => i);

  /* -------- los grupos: quienes ganan caen en cualquiera, como todos */
  const { son, entran } = gruposDe(n), lista = mezclar([...todos], rng), quedan = new Set(ganadores), grupos: number[][] = [];
  let van = 0;
  for (const k of son) grupos.push(lista.slice(van, (van += k)));
  if (son.length) {
    // Si en un grupo cayeron más premios de los que entran en el hoyo, alguno cambia de lugar con quien no gana.
    for (let vueltas = 0; vueltas < 40; vueltas++) {
      const lleno = grupos.find((g) => g.filter((i) => ganan.has(i)).length > entran), vacio = grupos.find((g) => g.filter((i) => ganan.has(i)).length < Math.min(entran, g.length));
      if (!lleno || !vacio) break;
      const a = lleno.findIndex((i) => ganan.has(i)), b = vacio.findIndex((i) => !ganan.has(i));
      [lleno[a], vacio[b]] = [vacio[b] as number, lleno[a] as number];
    }
    for (const g of grupos) {
      const suyos = g.filter((i) => ganan.has(i)).length;
      for (const i of mezclar(g.filter((i) => !ganan.has(i)), rng).slice(0, Math.min(entran, g.length) - suyos)) quedan.add(i);
    }
  }
  const finalistas = son.length ? todos.filter((i) => quedan.has(i)) : todos;

  /* -------- quién se va y quién tira */
  const { orden, primeros, turnos: deAUno, esperan, adentro } = turnosDe(finalistas, ganan, rng), salen = orden.length;
  const h = horasDe(n, salen, M, ctx.apurado === true), duracion = duracionDe(n, salen), E = duracion / h.total, x = (t: number): number => t * E;
  const tiros: Tiro[] = [], hoyo: Adentro = { lugares: lugaresEnElHoyo(M).sort((a, b) => a.x * Math.cos(RAYA.medio) + a.y * Math.sin(RAYA.medio) - b.x * Math.cos(RAYA.medio) - b.y * Math.sin(RAYA.medio)), quien: [] };
  const estancias: Estancia[][] = todos.map((i) => [{ desde: -Infinity, donde: "banco", cual: i }]), caminos: Tramo[][] = todos.map(() => []);
  const va = (quien: number, desde: number, donde: Donde, cual: number, de?: number): void => void (estancias[quien] as Estancia[]).push({ desde, donde, cual, ...(de ? { de } : {}) });
  const camina = (quien: number, xs: readonly Tramo[]): void => void (caminos[quien] as Tramo[]).push(...xs);
  const alSuelo = (quien: number, donde: Pun, tTira: number): void => {
    // Si recién la levantó de la jugada de muestra, primero la tiene en la mano.
    const t0 = Math.max(tTira - 0.34 * E, (caminos[quien] as Tramo[]).at(-1)?.t1 ?? 0);
    camina(quien, [{ que: "deLaMano", t0, t1: Math.max(t0, tTira - 0.2 * E), b: donde }]);
  };
  /** Se levanta la suya, y si ya terminó, se sienta en el pasto con ella al lado. */
  const recoge = (quien: number, t: number, de: Lugar3): void => camina(quien, [{ que: "aLaMano", t0: t, t1: t + VUELVE * E, a: de }]);
  let sentados = 0;
  const alPasto = (quien: number, t: number): void => va(quien, t, "pasto", sentados++);
  /** Quiénes están parados o sentados cerca del hoyo en ese rato, menos quien tira: por ahí no puede rodar ninguna. En las dos formas de pantalla. */
  const quienesEstan = (menos: number, desde: number, hasta: number): Cuerpo[] => todos.filter((i) => i !== menos).flatMap((i) => (estancias[i] as Estancia[]).flatMap((e, k, xs): Cuerpo[] => {
    const llega = e.desde + 0.3 * E, sale = (xs[k + 1]?.desde ?? Infinity) + 0.15 * E;
    if (e.donde === "banco" || llega > hasta || sale < desde || (e.donde !== "pasto" && e.desde < tAchica)) return [];
    return [false, true].map((parada): Puesto => {
      const alto = altoDe(n, parada, true);
      return e.donde === "hoyo" ? alLadoDelHoyo(e.cual, M, alto) : e.donde === "raya" ? enLaRaya(e.de ? (lugaresEnLaRaya(e.de, alto)[e.cual] as Pun) : (rayas[e.cual] as Pun), alto) : enElPasto(e.cual, Math.max(1, n - M), parada, son.length ? altoCon(n) : alto);
    }).filter((q) => Math.hypot(q.x, q.z) < 1.4).map((q) => ({ x: q.x, y: q.z, alto: q.alto, llega, sale }));
  }));
  /** El tiro, en la forma que no pasa por encima de ninguna otra ni por los pies de nadie: ni de las que están quietas ni de las que todavía ruedan. */
  const tirar = (quien: number, sale: number, o: Omit<Parameters<typeof formasDelTiro>[0], "como">, comos: readonly Como[], viene?: Extract<Tramo, { que: "rueda" }>): Tirado & { como: Como } => {
    const hasta = o.t + 0.5 * E, pies = quienesEstan(quien, o.tTira, hasta), pisa = (f: readonly (Lugar3 | null)[]): number => seMete(f, pies, o.tTira, hasta), hoyoR = radioDelHoyo(M), otras = finalistas.filter((i) => i !== quien && i !== sale).map((i) => fotos(caminos[i] as Tramo[], o.tTira, hasta, hoyoR, BOLILLA_R)).filter((f) => f.some((p) => p));
    // La que sigue ya sale mientras esta termina: el camino de la raya al hoyo queda libre para ella.
    if (viene) otras.push(fotos([viene], o.tTira, hasta, hoyoR, BOLILLA_R).map((p, i) => (o.tTira + ((hasta - o.tTira) * i) / PASOS < viene.t1 ? p : null)));
    return laLibre((function* () { for (const como of comos) for (const x of formasDelTiro({ ...o, como })) yield { ...x, como }; })(), ({ suya, otra }) => {
      const a = fotos(suya, o.tTira, hasta, hoyoR, BOLILLA_R), b = otra.length ? fotos([...(caminos[sale] as Tramo[]), ...otra], o.tTira, hasta, hoyoR, BOLILLA_R) : [];
      return Math.max(0, ...otras.map((f) => Math.max(seEnciman(a, f, BOLILLA_R), b.length ? seEnciman(b, f, BOLILLA_R) : 0)), b.length ? seEnciman(a, b, BOLILLA_R) : 0, pisa(a), pisa(b));
    });
  };
  const finDe = (xs: readonly Tramo[]): Lugar3 => (xs.length ? seDurmio(xs.at(-1) as Tramo) : null) ?? { x: 0, y: 0, h: hundida() };

  const rayas: readonly Pun[] = ctx.apurado ? PUNTAS_DE_RAPIDO : PUNTAS, tAchica = son.length ? x(h.achica) : 0;

  /* -------- los grupos tiran */
  const tandas: Tanda[] = grupos.map((gente, k) => {
    const t = h.tandas[k] as Horas["tandas"][number];
    return { baja: x(t.baja), tTira: x(t.tira), t: x(t.hecho), gente, siguen: gente.filter((i) => quedan.has(i)), seVan: gente.filter((i) => !quedan.has(i)) };
  });
  let esperanAlLado = 0;
  for (const y of tandas) {
    const suyos = caminosDeLaTanda(y, n, E, delTiro), raya = lugaresEnLaRaya(y.gente.length, altoCon(n));
    y.gente.forEach((i, j) => {
      const camino = suyos.get(i) as Tramo[], sigue = quedan.has(i);
      va(i, y.baja, "raya", j, y.gente.length);
      alSuelo(i, raya[j] as Pun, y.tTira);
      camina(i, camino);
      recoge(i, y.t + (sigue ? 0.42 : 0.3) * E, finDe(camino));
      // Quien sigue espera al lado del hoyo mientras tiran los otros grupos, y cuando terminan se juntan las doce adelante, en el banco.
      if (sigue) {
        if (y !== tandas.at(-1)) va(i, y.t + 0.5 * E, "hoyo", esperanAlLado++);
        va(i, Math.max(y.t + 0.5 * E, x(h.achica)), "banco", i);
      } else alPasto(i, y.t + 0.34 * E);
    });
  }

  /* -------- la jugada de muestra: la primera entra, la segunda le pega y la saca. No se va nadie */
  if (h.muestra.length) {
    const hacen = mezclar([...todos], deLaMuestra).slice(0, M + 1), a = h.muestra[0] as Horas["muestra"][number], b = h.muestra[1] as Horas["muestra"][number];
    hacen.forEach((quien, j) => {
      // Con varios premios, todas las de la muestra en la misma fila: cada una tiene su lugar en la raya.
      const ultimo = j === hacen.length - 1, punta = ultimo ? 1 : 0, varios = M > 1, hora = ultimo ? b : a, desde = varios ? (lugaresEnLaRaya(M + 1, ALTO_DE_SIEMPRE)[j] as Pun) : (PUNTAS[punta] as Pun), corre = varios && !ultimo ? j * entreLasPrimeras(M) : 0;
      const tTira = x(hora.tira + corre), t = x(hora.hecho + corre), como: Como = ultimo ? "saca" : "entra", lugar = ultimo ? Math.floor(deLaMuestra() * M) : j;
      const c = tirar(quien, ultimo ? (hacen[lugar] as number) : -1, { tTira, t, E, desde, adentro: hoyo, lugar, cerca: 1, lado: 1, corto: ctx.apurado === true }, [como]);
      tiros.push({ quien, tTira, t, como, seVa: -1, punta, practica: true });
      va(quien, Math.max(0, tTira - 1.05 * E), "raya", varios ? j : punta, varios ? M + 1 : undefined);
      alSuelo(quien, desde, tTira);
      camina(quien, c.suya);
      va(quien, t + 0.12 * E, "hoyo", lugar);
      if (ultimo) {
        // A la primera le sacaron la suya: deja su lugar al lado del hoyo, y la segunda se queda ahí. Recién después vuelve también ella.
        const vuelven = x(h.vuelven), sale = hacen[lugar] as number;
        camina(sale, c.otra);
        recoge(sale, c.paran + 0.02 * E, finDe(c.otra));
        va(sale, t + 0.1 * E, "banco", sale);
        for (const i of hacen) if (i !== sale) {
          recoge(i, vuelven, finDe(caminos[i] as Tramo[]));
          va(i, vuelven + 0.12 * E, "banco", i);
        }
      }
    });
  }

  /* -------- los tiros de verdad */
  const tTroya = x(h.empieza);
  primeros.forEach((quien, j) => {
    const varios = primeros.length > 1, corre = varios ? j * entreLasPrimeras(M) : 0, desde = varios ? (lugaresEnLaRaya(M, M > 7 ? 0.5 : ALTO_DE_SIEMPRE)[j] as Pun) : PUNTAS[0], tTira = x(h.entra.tira + corre), t = x(h.entra.hecho + corre);
    const c = tirar(quien, -1, { tTira, t, E, desde, adentro: hoyo, lugar: j, cerca: 1, lado: 1 }, ["entra"]);
    tiros.push({ quien, tTira, t, como: "entra", seVa: -1, punta: 0, practica: false });
    // Si recién hizo la jugada de muestra, primero vuelve al banco.
    va(quien, Math.max(tTira - (CAMINA + 0.35) * E, ((estancias[quien] as Estancia[]).at(-1) as Estancia).desde + 0.05 * E), "raya", varios ? j : 0, varios ? M : undefined);
    alSuelo(quien, desde, tTira);
    camina(quien, c.suya);
    va(quien, t + 0.12 * E, "hoyo", j);
  });
  // Quienes aguantan son dos errores: el roce a la de adentro y la vuelta por el borde. Se sortea en qué tiro caen, no a quién.
  const errores = deAUno.map((y, k) => (y.saca ? -1 : k)).filter((k) => k >= 0), como: Como[] = deAUno.map(() => "saca");
  /** Cuándo se supo el tiro anterior: antes del primero, el de las que entraron. */
  const antesDe = (k: number): number => (k ? (h.tiros[k - 1] as Horas["tiros"][number]).hecho : primeros.length ? h.entra.hecho + (primeros.length - 1) * entreLasPrimeras(M) : 0);
  const solo = (k: number): boolean => { const suyo = (h.tiros[k] as Horas["tiros"][number]).hecho; return suyo - antesDe(k) > 0.6 && (!h.tiros[k + 1] || (h.tiros[k + 1] as Horas["tiros"][number]).hecho - suyo > 0.6); };
  const aguantan = mezclar(errores.filter(solo), delTiro).slice(0, n >= 8 ? 2 : 1), cuales: Como[] = delTiro() < 0.5 ? ["refilon", "borde"] : ["borde", "refilon"];
  aguantan.forEach((k, i) => (como[k] = cuales[i] as Como));
  /** De qué punta sale cada tiro. Con dos premios en Rápido, el primero va a la que no dejan recién las que llenaron el hoyo. */
  const puntaDe = (k: number): number => (k + (ctx.apurado && M === 2 ? 2 : 1)) % rayas.length;
  /** Cuándo sale. La vuelta por el borde necesita más lugar para verse. */
  const saleEn = (k: number): number => {
    const suya = x((h.tiros[k] as Horas["tiros"][number]).tira), previo = x(antesDe(k));
    return como[k] === "borde" ? Math.max(previo + (ctx.apurado ? 0.12 : 0.5) * E, suya - 0.3 * E) : suya;
  };
  /** El tiro que sigue, de la raya al borde del hoyo. */
  const laQueViene = (k: number): Extract<Tramo, { que: "rueda" }> => {
    const y = h.tiros[k], a = rayas[puntaDe(k)] as Pun, t0 = y ? saleEn(k) : x(h.ultimo.tira), t = x(y ? y.hecho : h.ultimo.pega);
    // Si después da la vuelta o salta por arriba de las otras, al borde llega antes.
    const t1 = como[k] === "borde" ? t0 + 0.45 * (t - t0) : como[k] === "saca" && M > 1 ? t - Math.min(0.3 * E, 0.85 * (t - t0)) : t;
    return { que: "rueda", t0, t1, a, b: por(haciaEl({ x: 0, y: 0 }, a), radioDelBorde(M)), frena: 0 };
  };
  let antes: Como = "saca";
  deAUno.forEach((y, k) => {
    const hora = h.tiros[k] as Horas["tiros"][number], aguanta = aguantan.includes(k), comos: readonly Como[] = y.saca || aguanta ? [como[k] as Como] : mezclar(((["corta", "pasa", "pica"] as Como[]).filter((c) => c !== antes)), delTiro), punta = puntaDe(k), t = x(hora.hecho), tTira = saleEn(k);
    const c = tirar(y.quien, y.saca ? y.seVa : -1, { tTira, t, E, desde: rayas[punta] as Pun, adentro: hoyo, lugar: Math.max(0, y.lugar), cerca: (k + 1) / Math.max(1, deAUno.length), lado: delTiro() < 0.5 ? 1 : -1, corto: ctx.apurado === true }, comos, laQueViene(k + 1));
    antes = c.como;
    tiros.push({ quien: y.quien, tTira, t, como: c.como, seVa: y.seVa, punta, practica: false });
    va(y.quien, Math.max(tTroya, tTira - (CAMINA + (ctx.apurado ? 0.26 : 0.35)) * E), "raya", punta);
    alSuelo(y.quien, rayas[punta] as Pun, tTira);
    camina(y.quien, c.suya);
    if (y.saca) {
      va(y.quien, t + 0.12 * E, "hoyo", y.lugar);
      camina(y.seVa, c.otra);
      recoge(y.seVa, c.paran + 0.02 * E, finDe(c.otra));
      alPasto(y.seVa, t + 0.1 * E);
    } else {
      recoge(y.seVa, c.paran + 0.02 * E, finDe(c.suya));
      alPasto(y.seVa, Math.max(t + 0.3 * E, c.paran - 0.1 * E));
    }
  });

  /* -------- el último: todas saltan al borde y dan vueltas, hasta que una cae */
  const rival = orden.at(-1) ?? -1, tPega = x(h.ultimo.pega), tCae = duracion - SIN_NADA_ENCIMA * E, ultimos = salen ? [...esperan] : mezclar([...todos], rng), puntaU = puntaDe(deAUno.length);
  const dan = adentro.length + ultimos.length, rFinal = Math.max(radioDelBorde(M), (1.04 * BOLILLA_R) / Math.sin(Math.PI / Math.max(2, dan))), gira = (deLado() < 0.5 ? 1 : -1) * (2.1 + 0.8 * deLado()) * 2 * Math.PI;
  const vienen = ultimos.map((quien, j) => ({ quien, desde: ultimos.length === 1 ? (rayas[puntaU] as Pun) : (lugaresEnLaRaya(ultimos.length, ultimos.length > 7 ? 0.5 : ALTO_DE_SIEMPRE)[j] as Pun), j }));
  const a0 = angulo(vienen[0]?.desde ?? PUNTAS[0]), enElBorde: number[] = [];
  if (ultimos.length === 1) {
    // Los de adentro, en el orden en que están alrededor del hoyo, así ninguno se cruza con otro.
    enElBorde.push((vienen[0] as (typeof vienen)[number]).quien, ...adentro.map((quien, l) => ({ quien, a: modulo(hoyo.lugares[l] as Pun) > 1e-6 ? (((angulo(hoyo.lugares[l] as Pun) - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : Math.PI })).sort((p, q) => p.a - q.a).map((q) => q.quien));
  } else enElBorde.push(...vienen.map((y) => y.quien));
  const saltan = tPega + 0.26 * E, lugarEnElBorde = (quien: number): number => a0 + (2 * Math.PI * enElBorde.indexOf(quien)) / Math.max(1, enElBorde.length);
  for (const { quien, desde, j } of vienen) {
    const tTira = x(h.ultimo.tira), a = lugarEnElBorde(quien), junto = ultimos.length > 1;
    va(quien, Math.max(tTroya, tTira - (CAMINA + (salen > 1 ? 0.75 : 0.5)) * E), "raya", junto ? j : puntaU, junto ? ultimos.length : undefined);
    alSuelo(quien, desde, tTira);
    const llega = por(haciaEl({ x: 0, y: 0 }, desde), rFinal);
    const va3 = enAngulo(a, rFinal), otras = vienen.slice(0, j).map((y) => fotos(caminos[y.quien] as Tramo[], tTira, tPega, radioDelHoyo(M), BOLILLA_R));
    // Si tiran varias juntas, las que van del otro lado del hoyo pasan por el aire.
    camina(quien, junto ? laLibre((function* () { for (const tarda of [0, 0.12, 0.2]) for (const sube of [0.02, 0.18, 0.34, 0.5]) yield [{ que: "arco", t0: tTira + tarda * E, t1: tPega, a: { ...desde, h: BOLILLA_R }, b: { ...va3, h: apoyada(va3, radioDelHoyo(M)) }, sube } satisfies Tramo]; })(), (c) => Math.max(0, ...otras.map((f) => seEnciman(fotos(c, tTira, tPega, radioDelHoyo(M), BOLILLA_R), f, BOLILLA_R))))
      : [{ que: "rueda", t0: tTira, t1: tPega, a: desde, b: llega, frena: 0 }]);
    tiros.push({ quien, tTira, t: tPega, como: "vueltas", seVa: -1, punta: puntaU, practica: false });
    va(quien, tPega + 0.1 * E, "hoyo", adentro.length + j);
  }
  adentro.forEach((quien, l) => {
    const de = hoyo.lugares[l] as Pun, a = enAngulo(lugarEnElBorde(quien), rFinal);
    camina(quien, [{ que: "arco", t0: tPega, t1: saltan, a: { ...de, h: hundida() }, b: { ...a, h: apoyada(a, radioDelHoyo(M)) }, sube: modulo(de) < 1e-6 && M > 1 ? 0.34 : 0.1 }]);
  });
  for (const quien of enElBorde) camina(quien, [{ que: "vuelta", t0: saltan, t1: tCae, r: rFinal, a0: lugarEnElBorde(quien), a1: lugarEnElBorde(quien) + gira, frena: 1.3 }]);
  const final: Datos["final"] = { quienes: enElBorde, t: tPega, tCae, pierde: rival, r: rFinal, a0, gira };

  /* -------- lo que se cuenta */
  const tQuedan = x(h.quedan), deVerdad = tiros.filter((y) => !y.practica), conSalida = deVerdad.filter((y) => y.seVa >= 0);
  const movidas = [...tiros.map((y) => ({ de: y.tTira - 0.36 * E, a: y.t + 0.56 * E })), ...tandas.map((y) => ({ de: y.baja, a: y.t + 0.7 * E }))].sort((p, q) => p.de - q.de);
  const huecos: Datos["huecos"] = [];
  movidas.slice(1).forEach((y, i) => {
    const desde = Math.max(...movidas.slice(0, i + 1).map((z) => z.a));
    if (y.de - desde >= 0.2 * E && y.de <= tQuedan) huecos.push({ desde, hasta: y.de });
  });
  const vinetas: MomentoCerca[] = conSalida.flatMap((y, k): MomentoCerca[] => {
    const aguanta = y.como === "refilon" || y.como === "borde";
    if (k !== 0 && k !== conSalida.length - 1 && !aguanta) return [];
    const estaba = y.como === "saca" ? y.seVa : -1;
    return [{ t: y.t, quien: y.quien, con: estaba, va: aguanta ? "aguanta" : "sale", dibujo: y.como }];
  });
  const datos: Datos = { n, E, ganador, ganadores, rival, finalistas, tandas, tAchica, tTroya, tiros, orden, final, estancias, caminos, huecos, vinetas, duracion };

  /* -------- el relator: pocas palabras, un nombre como mucho y ningún número. Depende solo de lo que ya pasó */
  const deTodos = nombresDelJuego(ctx.nombres), llamados = ctx.nombres.map((x, i) => (ctx.nombres.some((y, j) => j !== i && y === x) ? (nombresDelJuego([x])[0] as string) : (deTodos[i] as string))), quedanDe = (quien: number, t: number): boolean => adentroDe(datos, t).some((i) => i !== quien && ctx.nombres[i] === ctx.nombres[quien]);
  const guion: LineaGuion[] = [{ t: 0.25 * E, texto: ctx.txt("intro"), calor: 0.2 }];
  if (h.muestra.length) guion.push({ t: Math.max(0.3 * E, (tiros[0] as Tiro).tTira - 0.5 * E), texto: ctx.txt("practica"), calor: 0.25 });
  tandas.forEach((y, k) => {
    guion.push({ t: y.baja + 0.1 * E, texto: ctx.txt("tanda", k), calor: 0.3 });
    if (y.seVan.length) guion.push({ t: y.t, texto: ctx.txt("siguen", k), calor: 0.4, prioridad: PRIORIDAD.importante, hecho: { tipo: "salio", quien: y.seVan[0] }, hacer: (k2) => k2.sonido.salida() });
  });
  if (tandas.length) guion.push({ t: tAchica + 0.15 * E, texto: ctx.txt("deAUna"), calor: 0.35 });
  if (primeros.length === 1) guion.push({ t: (deVerdad[0] as Tiro).t, texto: ctx.txt("vaGanando", llamados[primeros[0] as number]), calor: 0.4, prioridad: PRIORIDAD.importante });
  else if (primeros.length) guion.push({ t: (deVerdad.at(primeros.length - 1) as Tiro).t, texto: ctx.txt("llenas"), calor: 0.4, prioridad: PRIORIDAD.importante });
  let seguidos = 0;
  conSalida.forEach((y, k) => {
    seguidos = y.como === "saca" ? 0 : seguidos + 1;
    // Después de cuatro tiros sin que cambie quien está en el hoyo se puede decir, siga lo que siga.
    const firme = M === 1 && seguidos === 4, dueno = firme ? duenosDe(datos, y.t + 0.13 * E)[0] : undefined;
    guion.push({
      t: y.t, texto: dueno !== undefined ? ctx.txt("nadieSaca", llamados[dueno]) : ctx.txt(quedanDe(y.seVa, y.t + 0.01) ? "sale" : "chau", llamados[y.seVa]), calor: 0.4 + (0.4 * k) / Math.max(1, conSalida.length), prioridad: PRIORIDAD.importante,
      hecho: { tipo: "salio", quien: y.seVa }, hacer: (k2) => k2.sonido.salida(),
    });
  });
  guion.push({ t: salen ? Math.min(tQuedan, x(h.ultimo.tira) - 0.4 * E) : 0.6 * E, texto: ctx.txt(!salen ? "todas" : M === 1 ? "quedanDos" : "ultimo"), calor: 0.75, prioridad: PRIORIDAD.importante });
  // Desde el último tiro no se dice nada: se mira.
  if (salen) guion.push({ t: x(h.ultimo.pega) - 0.25 * E, texto: "", calor: 0.85 });
  if (salen) guion.push({ t: tCae, hecho: { tipo: "salio", quien: rival } });
  guion.push({ t: tPega + 0.3 * E, hacer: (k) => k.sonido.viento(1.1, 0.2) });
  for (let f = 0.9; f < tPega; f += 1.5) guion.push({ t: f, hacer: (k) => k.sonido.tono(4 + (Math.floor(f / 1.5) % 2), "fondo") });
  guion.sort((a, b) => a.t - b.t);

  // En el último, el número baja cuando la caída ya se vio, no cuando empieza: primero se ve en el hoyo quién gana.
  const salidas = [...tandas.flatMap((y) => y.seVan.map(() => y.t)), ...conSalida.map((y) => y.t), ...(salen ? [tCae + CAE * E] : [])], cuenta = marcadorPorSalidas(n, salidas, Infinity);
  const eventos: { desde: number; tipo: TipoPaso; quien?: number }[] = [
    { desde: 0, tipo: "empezo" as const }, ...tandas.filter((y) => y.seVan.length).map((y) => ({ desde: y.t, tipo: "salio" as const, quien: y.seVan[0] as number })), ...conSalida.map((y) => ({ desde: y.t, tipo: "salio" as const, quien: y.seVa })),
    ...(salen ? [{ desde: tCae, tipo: "salio" as const, quien: rival }] : []), { desde: duracion, tipo: "gano" as const, quien: ganador },
  ].sort((a, b) => a.desde - b.desde);
  const respuestas = (t: number): Respuestas => {
    const ult = eventos.filter((e) => e.desde <= t).at(-1) ?? (eventos[0] as (typeof eventos)[number]);
    return { adelante: { quienes: adentroDe(datos, t), lugar: "centro" }, hacia: "centro", progreso: acotar(t / duracion, 0, 1), paso: { tipo: ult.tipo, quien: ult.quien, desde: ult.desde } };
  };
  const momentos: Momentos = {
    presentacion: { hasta: tTroya, toma: planoEntero((k) => { const p = k.pantalla(); return { x: 0, y: p.top, w: p.w, h: p.bottom - p.top }; }) },
    // El lugar entero queda a la vista y quieto: en 3D la cámara es la suya, y acá alcanza con acercarse al hoyo en el final.
    tomas: [],
    tension: { desde: tPega, toma: planoSobre((k) => [cajaDelHoyo(k.pantalla(), 0.95)], { margen: 40, zoomMax: 1.6 }) },
    meta: (k) => cajaDelHoyo(k.pantalla(), 0.3),
    foco: (k) => {
      const p = k.pantalla(), m = mapeoDe(p), s = k.cam.toScreen(m.cx, m.cy, p.w, p.h);
      return { x: s.x, y: s.y, r: radioDelHoyo(M) * m.e * 1.6 };
    },
    protegido: (k) => (k.S ? { caja: cajaDelHoyo(k.pantalla(), 0.3), zona: franjaDelCierre(k.pantalla(), k.S.placaBajo?.(M)) } : null),
  };
  return {
    duracion, arco: historia.arc, sentido: "centro", marcador: (t) => Math.max(M, cuenta(t)), quedanAlFinal: M, respuestas, momentos, guion,
    // Con el golpe la luz sale del hoyo: ni la pantalla se pone blanca ni caen papelitos.
    alCoronar: { destello: 0, sinPapelitos: true, ...(M > 1 ? { golpeEn: golpesDePremios(M, n).golpeEn, renglonesJuntos: true } : {}) },
    // Una cae y la otra se queda en el borde: ahí ya se ve quién gana.
    decisivo: momentoDecisivo(tCae), ...(salen ? { seVe: tCae } : {}), video: finalDeLasBolillas(datos), marcas: { bolillas: `${n}/${finalistas.length}` }, datos,
  };
}

/* ------------------------------------------------------------------ para las escenas */

/** En qué segundo se va del juego la persona `i`, o `null` si gana. */
export function salidaDe(d: Pick<Datos, "tandas" | "tiros" | "final">, i: number): number | null {
  for (const y of d.tandas) if (y.seVan.includes(i)) return y.t;
  for (const y of d.tiros) if (y.seVa === i) return y.t;
  return d.final.pierde === i ? d.final.tCae : null;
}
/** Desde qué segundo se ve que alguien salió. Quien pierde el último, cuando la otra ya cayó al hoyo: recién ahí pierde el color su nombre. */
export function seVeQueSale(d: Pick<Datos, "tandas" | "tiros" | "final" | "E">, i: number): number | null {
  return d.final.pierde === i ? d.final.tCae + CAE * d.E : salidaDe(d, i);
}
/** Quiénes siguen en juego en el segundo `t`: en el banco, en la raya o al lado del hoyo. */
export const adentroDe = (d: Pick<Datos, "n" | "tandas" | "tiros" | "final">, t: number): number[] =>
  Array.from({ length: d.n }, (_, i) => i).filter((i) => {
    const s = salidaDe(d, i);
    return s === null || t < s;
  });
/** Dónde está alguien en el segundo `t` (yendo, desde `desde`), y dónde estaba antes. */
export function estanciaDe(d: Pick<Datos, "estancias">, quien: number, t: number): { ahora: Estancia; antes: Estancia } {
  const suyas = d.estancias[quien] as Estancia[];
  let k = 0;
  while (k + 1 < suyas.length && (suyas[k + 1] as Estancia).desde <= t) k++;
  return { ahora: suyas[k] as Estancia, antes: suyas[Math.max(0, k - 1)] as Estancia };
}
/** Quiénes están al lado del hoyo en el segundo `t`: van ganando. En la jugada de muestra, nadie. */
export const duenosDe = (d: Pick<Datos, "estancias" | "finalistas" | "tTroya">, t: number): number[] => (t < d.tTroya ? [] : d.finalistas.filter((i) => estanciaDe(d, i, t).ahora.donde === "hoyo"));

/** Cómo termina, para el video del sorteo: con las del último tiro dando vueltas por el borde, antes de que una caiga. */
export const finalDeLasBolillas = (d: Pick<Datos, "final" | "E">): FinalParaElVideo => ({ foto: Math.max(0, d.final.tCae - 0.5 * d.E) });

/** El radio del hoyo en el segundo `t`: más ancho mientras tiran los grupos, y después se achica a la vista. */
export function hoyoEn(d: Pick<Datos, "n" | "tandas" | "tAchica" | "ganadores" | "E">, t: number): number {
  const suyo = radioDelHoyo(Math.max(1, d.ganadores.length));
  if (!d.tandas.length) return suyo;
  const ancho = radioDelHoyo(gruposDe(d.n).entran, radioCon(d.n));
  return ancho + (suyo - ancho) * suave((t - d.tAchica) / (0.7 * d.E));
}
/** El radio de la bolilla de alguien: con más de doce, más chica, y la de quienes siguen crece cuando se achica el hoyo. */
export function radioDe(d: Pick<Datos, "n" | "tAchica" | "E" | "finalistas">, quien: number, t: number): number {
  const chica = radioCon(d.n);
  return d.n <= CANICAS_MAX || !d.finalistas.includes(quien) ? chica : chica + (BOLILLA_R - chica) * suave((t - d.tAchica) / (0.7 * d.E));
}

/** Dónde está una bolilla: en la mano de su dueño, yendo o viniendo de ella, o en la tierra. */
export interface Bolilla {
  donde: "mano" | "aLaMano" | "deLaMano" | "tierra";
  /** El lugar en la tierra (de donde sale, o adonde va). En la mano, null. */
  p: Lugar3 | null;
  /** Cuánto lleva de ese tramo, de 0 a 1, y desde qué segundo está así. */
  u: number;
  desde: number;
  /** Si se mueve. */
  rueda: boolean;
}
export function bolillaDe(d: Datos, quien: number, t: number): Bolilla {
  const suyos = d.caminos[quien] as Tramo[];
  let k = -1;
  for (let i = 0; i < suyos.length; i++) if ((suyos[i] as Tramo).t0 <= t) k = i;
  const x = suyos[k];
  if (!x) return { donde: "mano", p: null, u: 1, desde: 0, rueda: false };
  const u = acotar((t - x.t0) / Math.max(1e-6, x.t1 - x.t0), 0, 1), hoyo = hoyoEn(d, t), r = radioDe(d, quien, t);
  if (x.que === "aLaMano") return u < 1 ? { donde: "aLaMano", p: x.a, u, desde: x.t0, rueda: true } : { donde: "mano", p: null, u: 1, desde: x.t1, rueda: false };
  if (x.que === "deLaMano") {
    const p = { ...x.b, h: apoyada(x.b, hoyo, r) };
    return u < 1 ? { donde: "deLaMano", p, u, desde: x.t0, rueda: true } : { donde: "tierra", p, u: 1, desde: x.t1, rueda: false };
  }
  // Los tramos que siguen a otro arrancan de donde ese terminó: si hay un hueco en el medio, se queda ahí.
  const p = enElTramo(x, t, hoyo, r) as Lugar3, { final } = d, ultimo = k === suyos.length - 1 && t > final.tCae && final.quienes.includes(quien);
  if (!ultimo) return { donde: "tierra", p, u, desde: x.t0, rueda: u < 1 };
  // Se decidió: quien pierde se queda en el borde, y la de quien gana cae al hoyo. Con varios premios, cada una con su golpe.
  const cae = d.ganadores.length === 1 && quien !== final.pierde ? suave((t - final.tCae) / (CAE * d.E)) : 0, sale = quien === final.pierde ? suave((t - final.tCae) / (0.5 * d.E)) : 0;
  const f = 1 - cae + (sale * 1.1 * r) / final.r;
  const q = { x: p.x * f, y: p.y * f };
  return { donde: "tierra", p: { ...q, h: cae ? apoyada(q, hoyo, r) * (1 - cae) + hundida(r) * cae + 0.03 * Math.sin(Math.PI * cae) : apoyada(q, hoyo, r) }, u, desde: final.tCae, rueda: (cae > 0 && cae < 1) || (sale > 0 && sale < 1) };
}
/**
 * Con varios premios, en qué lugar del hoyo cae la de cada quien que gana. Las del borde caen en el mismo orden en que están alrededor, así
 * ninguna se cruza con otra, y si hay un lugar al medio es para la del primer premio, que cae última.
 */
export function dondeCaen(d: Datos): Map<number, Pun> {
  const vuelta = 2 * Math.PI, enVuelta = (a: number): number => ((a % vuelta) + vuelta) % vuelta, { quienes, a0, gira, r } = d.final, lugares = lugaresEnElHoyo(d.ganadores.length), alMedio = lugares.find((p) => modulo(p) < 1e-6);
  const ronda = lugares.filter((p) => p !== alMedio).sort((p, q) => enVuelta(angulo(p)) - enVuelta(angulo(q)));
  const caen = d.ganadores.slice(alMedio ? 1 : 0).map((quien) => ({ quien, a: enVuelta(a0 + gira + (vuelta * quienes.indexOf(quien)) / Math.max(1, quienes.length)) })).sort((p, q) => p.a - q.a);
  const lejos = (corre: number): number => caen.reduce((suma, x, k) => { const p = ronda[(k + corre) % ronda.length] as Pun, de = enAngulo(x.a, r); return suma + (p.x - de.x) ** 2 + (p.y - de.y) ** 2; }, 0);
  const corre = ronda.reduce((mejor, _, k) => (lejos(k) < lejos(mejor) ? k : mejor), 0), out = new Map(caen.map((x, k) => [x.quien, ronda[(k + corre) % ronda.length] as Pun]));
  if (alMedio && d.ganadores[0] !== undefined) out.set(d.ganadores[0], alMedio);
  return out;
}
/** Cuánto tiembla la bolilla de quien está en el hoyo cuando otra le pega de costado y no la saca, de 0 a 1. */
export function temblorDe(d: Pick<Datos, "tiros" | "E">, t: number): number {
  const x = d.tiros.find((y) => y.como === "refilon" && t >= y.t && t < y.t + 0.5 * d.E);
  return x ? 1 - (t - x.t) / (0.5 * d.E) : 0;
}

/** Lo más que se enciman dos bolillas que están en la tierra, en partes de sus dos radios, y a qué hora. */
export function peorEncimada(d: Datos, paso = 0.03, desde = 0, hasta = d.duracion): { cuanto: number; t: number } {
  let peor = { cuanto: 0, t: 0 };
  for (let t = desde; t <= hasta; t += paso) {
    const van = Array.from({ length: d.n }, (_, i) => i).flatMap((i) => {
      const b = bolillaDe(d, i, t);
      return b.donde === "tierra" && b.p ? [{ p: b.p, r: radioDe(d, i, t) }] : [];
    });
    van.forEach((a, i) => van.slice(i + 1).forEach((b) => {
      const cuanto = 1 - Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y, a.p.h - b.p.h) / (a.r + b.r);
      if (cuanto > peor.cuanto) peor = { cuanto, t };
    }));
  }
  return peor;
}

/* ------------------------------------------------------------------ el dibujo plano */

/** Cómo el lugar cae en el dibujo plano: dónde está el hoyo y cuánto mide una unidad. */
export interface Mapeo {
  cx: number;
  cy: number;
  e: number;
}
export function mapeoDe(p: Pant): Mapeo {
  const zona = p.bottom - p.top, parada = p.w < p.h;
  return { cx: p.w * (parada ? 0.5 : 0.46), cy: p.top + zona * 0.56, e: Math.min(p.w * (parada ? 0.4 : 0.24), zona * 0.29) };
}
export const aMundo = (m: Mapeo, q: Pun): Pun => ({ x: m.cx + q.x * m.e, y: m.cy + q.y * m.e });
/** El mismo, encogido lo justo para que entren todos los lugares donde alguien va a estar (`lugares`) con su bolilla de radio `r`: el hoyo no se mueve. */
export function mapeoConTodos(p: Pant, lugares: readonly Pun[], r: number): Mapeo {
  const m = mapeoDe(p), aire = 4 * p.k, cabe = (lado: number, lejos: number): number => (lejos > 1e-6 ? Math.max(1, lado - aire) / lejos : Infinity);
  const mas = (de: (q: Pun) => number): number => lugares.reduce((a, q) => Math.max(a, de(q) + r), 0);
  return { ...m, e: Math.min(m.e, cabe(m.cx, mas((q) => -q.x)), cabe(p.w - m.cx, mas((q) => q.x)), cabe(m.cy - p.top, mas((q) => -q.y)), cabe(p.bottom - m.cy, mas((q) => q.y))) };
}
/** Lo que ocupa el hoyo con lo que tiene alrededor, a `r` del centro. */
export function cajaDelHoyo(p: Pant, r: number): Caja {
  const m = mapeoDe(p);
  return { x: m.cx - r * m.e, y: m.cy - r * m.e, w: 2 * r * m.e, h: 2 * r * m.e };
}
/** La franja que dejan libre el cartel de los premios y el relator. En una pantalla parada, el relator nombra a varios en tres renglones. */
export const franjaDelCierre = (p: Pick<Pant, "w" | "h" | "k" | "top" | "bottom">, cartel?: number): Zona =>
  ({ x0: 0, y0: cartel ?? p.top + (p.bottom - p.top) * 0.4, x1: p.w, y1: p.bottom - (p.w < p.h ? 48 * p.k : 0) });
/** Para quien audita: el kit no lo mira. */
export type KitDeBolillas = Kit;
