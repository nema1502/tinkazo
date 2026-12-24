import { RAYOS, type Rayo } from "../tres/guajojo-3d-mapa";
import { finalDelGuajojo, miradaDe, type Ciclo, type Datos, type Tambaleo } from "./guajojo-plan";
import { PRIORIDAD } from "./kit/guion";
import type { Contexto, LineaGuion, Plan } from "./kit/tipos";

/**
 * Cómo se cuenta que a alguien se le apagó la vela, en tres tiempos que se entienden sin leer y sin sonido:
 *
 * 1. a quién le toca: la mirada pasa por todas las hojas, encuentra a quien se está durmiendo y se clava ahí, con un rayo para cada quien.
 *    Primero se asusta, y después se le van cerrando los ojos con la luz encima;
 * 2. qué le pasa: el ave abre las alas y con un aletazo manda el soplo por el rayo, que llega justo cuando el plan apaga esa vela;
 * 3. ya no juega: se desploma en su hoja, y desde ahí duerme hasta que amanece.
 *
 * No decide nada ni mueve la hora de nada: quién se duerme, cuándo y cuánto dura cada silencio salen del plan. Acá solo se apura la
 * pasada de la mirada, para que al final quede un rato clavada en quien sale, y no en la punta vacía de la laguna. En el último
 * silencio la mirada se clava igual en cada quien que queda, hasta el soplo: nada dice antes de tiempo quién gana. Puro: se prueba en Node.
 */

/** Cuánto antes de que se apague la primera vela la mirada deja de pasar y se clava, en segundos. */
export const CLAVA = 0.7;
/** Lo que tarda el soplo en bajar por el rayo. */
export const SOPLO = 0.26;
/** Cuánto tarda en clavarse, y cuánto queda iluminado quien se durmió. */
const LLEGA = 0.22, QUEDA = 0.45;
/** Cuánto después de empezar a clavarse la mirada se le pasa el susto y se le empiezan a cerrar los ojos, y lo que tarda. */
const ASUSTA = 0.26, SE_LE_PASA = 0.18;
/** Cuánto después de empezar a clavarse la mirada aparece el nombre: antes, la luz todavía pasaba por otra persona. */
const SE_NOMBRA = 0.16;

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};

const silencioEn = (d: Pick<Datos, "ciclos">, t: number): Ciclo | null => d.ciclos.find((c) => t >= c.tSil0 && t < c.t1 + 0.6) ?? null;

/**
 * Lo menos que la mirada anda en una pasada, en segundos: con el susto en el medio y poca gente quedaba medio segundo para cruzar toda la
 * laguna. Lo que falta se saca de antes: sale apenas empieza a abrir los ojos (`ABRE` después de que calla), y no de lo que se detiene.
 */
const ANDA = 0.9, ABRE = 0.15;

/** Un pedazo de la pasada: de qué hora a qué hora va en el plan, y de cuándo a cuándo se ve. */
interface Pedazo { h0: number; h1: number; v0: number; v1: number }
const pasadas = new WeakMap<Ciclo, readonly Pedazo[]>();
/**
 * La pasada de un silencio en el que sale gente termina antes a la vista que en el plan. Lo que se apura es la luz cuando se mueve: donde
 * se detiene en alguien (el susto) dura lo mismo, porque ese rato es el mejor suspenso del juego.
 */
function pasada(c: Ciclo): readonly Pedazo[] {
  let van = pasadas.get(c);
  if (!van) {
    const m = c.ultimo || !c.victimas.length ? [] : c.mirada, detenida = (q: Ciclo["mirada"][number]): boolean => q.x0 === q.x1;
    const parada = m.filter(detenida).reduce((a, q) => a + q.t1 - q.t0, 0), anda = m.reduce((a, q) => a + q.t1 - q.t0, 0) - parada;
    const llega = c.tCrac0 - CLAVA - parada;
    let v = Math.max(c.tSil0 + ABRE, Math.min(m[0]?.t0 ?? 0, llega - ANDA));
    const apura = m.length ? (llega - v) / anda : 1;
    van = m.map((q) => {
      const v0 = v;
      v += (q.t1 - q.t0) * (detenida(q) ? 1 : apura);
      return { h0: q.t0, h1: q.t1, v0, v1: v };
    });
    pasadas.set(c, van);
  }
  return van;
}

/** A qué hora del plan corresponde la mirada que se ve en `t`: la pasada va más rápido y termina antes. En lo demás es la misma. */
export function horaDeLaMirada(d: Pick<Datos, "ciclos">, t: number): number {
  const c = silencioEn(d, t), van = c ? pasada(c) : [];
  if (!c || !van.length || t <= van[0]!.v0 || t >= c.t1) return t;
  for (const q of van) if (t < q.v1) return q.h0 + ((t - q.v0) * (q.h1 - q.h0)) / (q.v1 - q.v0);
  return Math.max(t, van[van.length - 1]!.h1);
}
/** Cuándo se ve lo que la mirada hace en la hora `h` del plan: lo contrario de `horaDeLaMirada`. */
export function cuandoSeVe(c: Ciclo, h: number): number {
  for (const q of pasada(c)) if (h >= q.h0 && h < q.h1) return q.v0 + ((h - q.h0) * (q.v1 - q.v0)) / (q.h1 - q.h0);
  return h;
}

/** Dónde se ve la mirada y cuánto abre los ojos el ave. */
export function miradaALaVista(d: Datos, t: number): { x: number; abierto: number } | null {
  const real = miradaDe(d, t), m = real && miradaDe(d, horaDeLaMirada(d, t));
  return real && { x: (m ?? real).x, abierto: real.abierto };
}

/** Se detuvo en alguien que después aguanta: el susto, y cada quien en el último silencio. */
const seDetiene = (c: Ciclo, e: Tambaleo): boolean => !e.cae && (c.ultimo || (c.mirada.length > 1 && c.destacado?.quien === e.quien));
/** Desde cuándo y hasta cuándo se ve cabecear. Quien aguanta cabecea lo que dice el plan, aunque la mirada haya llegado antes. */
const desdeDe = (c: Ciclo, e: Tambaleo): number => cuandoSeVe(c, e.t0);
const hastaDe = (c: Ciclo, e: Tambaleo): number => (e.cae ? e.t1 : desdeDe(c, e) + e.t1 - e.t0);
/** Los cabeceos de la persona `i` en ese silencio. */
const suyos = (d: Datos, c: Ciclo, i: number): readonly Tambaleo[] => (d.tamb[i]?.length ? d.tamb[i]!.filter((e) => e.t0 >= c.tSil0 && e.t0 < c.t1) : NINGUNO);
const NINGUNO: readonly Tambaleo[] = [];
/** Desde cuándo está clavada la mirada en quien sale en ese silencio. */
const seClava = (d: Datos, c: Ciclo, i: number): number => (c.ultimo ? (suyos(d, c, i).find((e) => e.cae)?.t0 ?? c.tCrac0) : c.tCrac0 - CLAVA);

/**
 * Cuánto tiene la mirada clavada encima alguien, de 0 a 1. Hasta el soplo es igual para quien se duerme y para quien aguanta. A quien se
 * durmió lo sigue iluminando un momento, para que se vea quién fue.
 */
export function clavadaEn(d: Datos, i: number, t: number): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  let k = 0;
  if (d.cicloDe[i] === c.c) k = suave((t - seClava(d, c, i)) / LLEGA) * (1 - suave((t - d.sienta[i]! - QUEDA) / 0.5));
  for (const e of suyos(d, c, i)) if (seDetiene(c, e)) k = Math.max(k, suave((t - desdeDe(c, e)) / LLEGA) * (1 - suave((t - hastaDe(c, e)) / 0.3)));
  return k;
}

/** El susto, de 0 a 1: apenas se le clava la mirada abre los ojos, y enseguida se le pasa. Es el mismo para quien se duerme y para quien aguanta. */
export function sustoEn(d: Datos, i: number, t: number): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  const uno = (desde: number): number => suave((t - desde) / LLEGA) * (1 - suave((t - desde - ASUSTA) / SE_LE_PASA));
  let k = d.cicloDe[i] === c.c ? uno(seClava(d, c, i)) : 0;
  for (const e of suyos(d, c, i)) if (seDetiene(c, e)) k = Math.max(k, uno(desdeDe(c, e)));
  return k;
}

/** Cuánto dura el alivio de quien aguantó, y lo que tarda en irse. */
const ALIVIA = 0.6, SE_VA = 0.3;
/**
 * El alivio, de 0 a 1: la mirada suelta a quien aguantó, y suspira. Empieza justo cuando la suelta, sea quien sea: también a quien después
 * se duerme, si la mirada pasó una vez y siguió de largo.
 */
export function alivioEn(d: Datos, i: number, t: number): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  let k = 0;
  for (const e of suyos(d, c, i)) if (seDetiene(c, e) && t > hastaDe(c, e)) k = Math.max(k, suave((t - hastaDe(c, e)) / 0.15) * (1 - suave((t - hastaDe(c, e) - ALIVIA) / SE_VA)));
  return k * (1 - sustoEn(d, i, t));
}

/**
 * Cuánto cabecea a la vista: empieza cuando la alcanza la mirada. Si se le clava, primero se asusta, y después, con la luz encima, se le
 * cierran los ojos: ahí la sala pregunta si aguanta. Dura lo que dice el plan, en segundos de verdad.
 */
export function cabeceaALaVista(d: Datos, i: number, t: number): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  let k = 0;
  for (const e of suyos(d, c, i)) k = Math.max(k, suave((t - desdeDe(c, e)) / 0.18) * (1 - suave((t - hastaDe(c, e)) / 0.4)));
  return k * (1 - sustoEn(d, i, t));
}

/**
 * Lo que se mueve en el dibujo de respaldo: el cabeceo, y un poco más en quien se está por dormir. En el último silencio no: ahí decía
 * quién gana.
 */
export function bamboleoEn(d: Datos, i: number, t: number): number {
  const c = d.ciclos[d.cicloDe[i] as number], ts = d.sienta[i] as number, k = cabeceaALaVista(d, i, t);
  return c && !c.ultimo && t >= c.tSil0 && t < ts ? Math.max(k, 0.35 + 0.4 * suave((t - c.tSil0) / Math.max(0.1, ts - c.tSil0))) : k;
}

/** De una lista en orden, `van` repartidos de una punta a la otra. Los de una cuenta más chica están siempre entre los de la más grande. */
const repartidos = (n: number, van: number): number[] => (van >= n ? Array.from({ length: n }, (_, j) => j) : van === 1 ? [0] : Array.from({ length: van }, (_, k) => Math.round((k * (n - 1)) / (van - 1))));
/**
 * A quiénes se destaca de los que salen en un silencio: con más gente que rayos no alcanza para todos. Los nombres se eligen entre quienes
 * tienen su rayo, así la luz y el nombre son siempre de la misma persona.
 */
export function destacadosDe(c: Pick<Ciclo, "victimas">, van = RAYOS): number[] {
  const conRayo = repartidos(c.victimas.length, RAYOS);
  return repartidos(conRayo.length, Math.max(1, Math.min(van, RAYOS))).map((k) => c.victimas[conRayo[k]!]!);
}

/** Cuántos rayos van a la vez, como mucho, en el último silencio cuando ganan muchas personas. */
const A_LA_VEZ = 4;
const conSuRayo = new WeakMap<Ciclo, ReadonlySet<Tambaleo>>();
/**
 * En quiénes que aguantan se clava un rayo. Con muchos premios el último silencio pasa por todas las personas en unos segundos, y un rayo
 * para cada una eran decenas de fogonazos: le toca a una de cada tantas, elegidas de antemano por el lugar en la fila, así ninguno se
 * prende de golpe cuando otro le deja el lugar. A las demás se les ilumina la hoja igual.
 */
function leTocaRayo(c: Ciclo): ReadonlySet<Tambaleo> {
  let van = conSuRayo.get(c);
  if (!van) {
    const paran = c.tambaleos.filter((e) => seDetiene(c, e)), aLaVez = Math.max(0, ...paran.map((e) => paran.filter((o) => desdeDe(c, o) <= desdeDe(c, e) && hastaDe(c, o) + 0.3 > desdeDe(c, e)).length));
    const cada = Math.max(1, Math.ceil(aLaVez / A_LA_VEZ));
    van = new Set(paran.filter((_, j) => j % cada === 0));
    conSuRayo.set(c, van);
  }
  return van;
}

/**
 * Los rayos clavados en `t`, en `en`. Devuelve cuántos hay: 0 mientras la mirada pasa. Donde se detiene en alguien que aguanta también
 * hay uno, igual al de quien se duerme hasta el soplo: si no, en el último silencio el rayo decía quién gana. El de quien se durmió sigue
 * en la cuenta, ya apagado, hasta que el ave cierra los ojos: la mirada se queda ahí y no vuelve a pasear.
 */
export function rayosEn(d: Datos, t: number, en: Rayo[]): number {
  const c = silencioEn(d, t);
  if (!c || t >= c.t1) return 0;
  const salen = destacadosDe(c), lugar = en.length - salen.length, tocan = leTocaRayo(c);
  // De a muchas en el último silencio, un rayo por persona y no dos: también a quien se duerme, así son todos iguales.
  const muchas = c.ultimo && d.enVela.length > 1;
  let hay = 0;
  for (const e of c.tambaleos) {
    if (hay >= lugar || !tocan.has(e)) continue;
    const desde = desdeDe(c, e), luz = 1 - suave((t - hastaDe(c, e)) / 0.3);
    if (t < desde || luz <= 0) continue;
    const r = en[hay++]!;
    r.i = e.quien;
    r.va = suave((t - desde) / LLEGA);
    r.luz = luz;
    r.tiene = r.va * luz;
    r.soplo = -1;
    r.dos = !muchas;
  }
  for (const i of salen) {
    const cae = d.sienta[i]!, desde = seClava(d, c, i);
    if (t < desde) continue;
    const r = en[hay++]!, s = (t - (cae - SOPLO)) / SOPLO;
    r.i = i;
    r.va = r.tiene = suave((t - desde) / LLEGA);
    r.luz = 1 - suave((t - cae - 0.1) / 0.4);
    r.soplo = s > 0 && s < 1.6 ? s : -1;
    r.dos = salen.length === 1 && !muchas;
  }
  return hay;
}
/** Cuánto sigue paseando la mirada, de 0 a 1, con esos rayos: lo que alumbran las dos luces anchas de los ojos. Nunca salta. */
export function paseaCon(rayos: readonly Rayo[], hay: number): number {
  let tiene = 0;
  for (let k = 0; k < hay; k++) tiene = Math.max(tiene, rayos[k]!.tiene);
  return 1 - tiene;
}

/** Las alas: cuánto las abre, de 0 a 1, y el aletazo, de -1 atrás a 1 adelante. */
export function alasEn(d: Datos, t: number): { abre: number; bate: number } {
  const c = silencioEn(d, t);
  if (!c || !c.victimas.length) return CERRADAS;
  // En el último silencio termina de cerrarlas antes de que amanezca: ahí el ave ya sale volando.
  const sale = c.tCae[0]! - SOPLO, cierra = 1 - (c.ultimo ? suave((t - (c.t1 - 0.5)) / 0.45) : suave((t - (c.t1 - 0.3)) / 0.5));
  // En el último silencio las tiene a medio abrir desde el principio, mire a quien mire, y termina de abrirlas recién para soplar.
  const abre = c.ultimo ? 0.45 * suave((t - c.tSil0 - 0.4) / 0.6) + 0.55 * suave((t - sale + 0.36) / 0.3) : suave((t - (c.tCrac0 - CLAVA)) / 0.3);
  const atras = suave((t - sale + 0.34) / 0.26), pega = suave((t - sale + 0.05) / 0.16), vuelve = suave((t - sale - 0.2) / 0.4);
  return { abre: abre * cierra, bate: (2 * pega - atras) * (1 - vuelve) };
}
const CERRADAS = { abre: 0, bate: 0 } as const;

/** Cuánto se lee el nombre de quien salió después de dormirse, en segundos. */
export const SE_LEE = 1.3;
/**
 * El silencio del que se está contando quién sale: desde que la mirada se clava hasta que ya se leyeron sus nombres. En ese rato no se
 * lee ningún otro: el nombre de quien sigue, encima, se tomaba por el de quien se dormía. El último silencio va aparte.
 */
export const salidaEn = (d: Pick<Datos, "ciclos">, t: number, lee = SE_LEE): Ciclo | null =>
  d.ciclos.find((c) => !c.ultimo && c.victimas.length > 0 && t >= c.tCrac0 - CLAVA && t < Math.max(...c.tCae) + lee) ?? null;
/**
 * Cuánto después de que se apaga la última vela vuelven los nombres de quienes siguen. Con mucha gente, enseguida, y esquivando los que
 * todavía se leen: si no, a varios se les pasaba la noche sin ver el suyo.
 */
export const callanTras = (n: number): number => (n > 24 ? 0.3 : SE_LEE);

/** Cuántos segundos de la noche hasta `t` no fueron de una salida: los nombres de quienes siguen se turnan solo en esos, y a nadie se le pasa el suyo. */
export function sinSalidas(d: Pick<Datos, "ciclos">, t: number, lee = SE_LEE): number {
  let hay = t;
  for (const c of d.ciclos) if (!c.ultimo && c.victimas.length) {
    const desde = c.tCrac0 - CLAVA;
    if (t > desde) hay -= Math.min(t, Math.max(...c.tCae) + lee) - desde;
  }
  return hay;
}

/** A qué hora de la noche pasaron `v` segundos sin salidas: lo contrario de `sinSalidas`. Si cae justo donde empieza una, es la hora en que termina. */
export function horaSinSalidas(d: Pick<Datos, "ciclos">, v: number, lee = SE_LEE): number {
  let t = v;
  for (const c of d.ciclos) if (!c.ultimo && c.victimas.length && t > c.tCrac0 - CLAVA - 1e-6) t += Math.max(...c.tCae) + lee - c.tCrac0 + CLAVA;
  return t;
}

/**
 * De quiénes se dice el nombre en este momento: desde que se les clava la mirada. En el último silencio, recién cuando se duermen. Si son
 * muchos, `van`, que tienen su rayo: siempre los mismos, y no otros nombres a medida que se van esos.
 */
export function nombradosEn(d: Pick<Datos, "sienta">, c: Ciclo, t: number, dura: number, van = RAYOS): number[] {
  return destacadosDe(c, van).filter((i) => t >= (c.ultimo ? d.sienta[i]! : c.tCrac0 - CLAVA + SE_NOMBRA) && t < d.sienta[i]! + dura);
}

/** De quiénes de los que salen se lee el nombre en este momento: pocos, y siempre de quienes tienen su rayo. */
export function quienesSalen(d: Datos, t: number, retrato: boolean): number[] {
  // El de la última persona que se duerme se sigue leyendo mientras empieza a amanecer: es la salida que decide todo.
  const ultimo = d.ciclos[d.ciclos.length - 1] as Ciclo, sale = salidaEn(d, t) ?? (t >= ultimo.tSil0 ? ultimo : null);
  return sale ? nombradosEn(d, sale, t, SE_LEE, retrato ? 3 : 5) : [];
}

/** Cuándo dice el relator que alguien aguanta: con la luz encima de esa persona, y no a la hora en que el plan pensaba que pasaba. */
function cuandoSeCuenta(c: Ciclo): number {
  const q = c.destacado!, e = c.tambaleos.find((x) => x.quien === q.quien && !x.cae), seVe = cuandoSeVe(c, q.t);
  return e && !c.ultimo && seDetiene(c, e) ? cuandoSeVe(c, e.t0) + LLEGA : seVe;
}
/** Lo menos que se lee la frase de quien aguanta antes de que la cambie la de quien sale. Si no llega, no se dice: suena igual. */
const SE_ALCANZA_A_LEER = 0.65;
/** Lo que se lee la frase de a quién mira antes de que la cambie la de quien se durmió: es la que explica todo a quien juega por primera vez. */
const SE_LEE_LA_MIRADA = 1;
/**
 * A quién mira ahora, en cada silencio en el que sale gente: apenas deja de pasear y se clava. En el último no, que ahí nada dice en quién
 * se va a quedar.
 */
function aQuienMira(d: Datos, ctx: Pick<Contexto, "txt">): LineaGuion[] {
  return d.ciclos.flatMap((c) => {
    if (c.ultimo || !c.victimas.length) return [];
    // Sin nombrar a nadie: quien sale sigue en vela, y eso delataría que no gana (`audit-delatores.mjs`). Quién es lo dice su ficha.
    const texto = ctx.txt(c.victimas.length > 1 ? "seLesCierran" : "seLeCierran");
    return [{ t: c.tCrac0 - CLAVA, texto, calor: 0.3 + 0.5 * (c.c / Math.max(1, d.ciclos.length - 1)), prioridad: PRIORIDAD.importante }];
  });
}

/**
 * El plan contado a la hora en que se ve: la frase de quien aguanta con la luz encima de esa persona, y la de a quién mira cuando se le
 * clava. La de quien se durmió espera unas décimas, para que esa se lea, y el soplo suena a su hora. Las cuentas del plan no cambian: se
 * corre la frase con su sonido, lo que el juego dice que está pasando, y los ratos que el video saltea porque se detiene en alguien que gana.
 *
 * `seVeLaMirada`: si el dibujo tiene su rayo. Sin rayo, decir que se le cierran los ojos no señala a nadie, y no se dice.
 */
export function conLaFraseALaVista(p: Plan<Datos>, ctx: Pick<Contexto, "txt">, seVeLaMirada = true): Plan<Datos> {
  const d = p.datos, mira = aQuienMira(d, ctx);
  const casis = d.ciclos.flatMap((c) => (c.destacado && cuandoSeCuenta(c) !== c.destacado.t && p.guion.some((l) => l.hecho?.tipo === "casi" && l.t === c.destacado!.t) ? [{ plan: c.destacado.t, seVe: cuandoSeCuenta(c), quien: c.destacado.quien }] : []));
  const guion = p.guion.flatMap((l): LineaGuion[] => {
    if (l.hecho?.tipo === "salio") {
      const c = d.ciclos.find((x) => !x.ultimo && x.tCae[0] === l.t), t = c ? Math.max(l.t, c.tCrac0 - CLAVA + SE_LEE_LA_MIRADA) : l.t;
      if (t === l.t || !l.hacer) return [{ ...l, t }];
      const { hacer, ...dice } = l;
      return [{ t: l.t, hacer }, { ...dice, t }];
    }
    if (l.hecho?.tipo !== "casi") return [l];
    const q = casis.find((x) => x.plan === l.t), t = q ? q.seVe : l.t;
    // Si enseguida se dice de quién es el turno, quedaba medio segundo de "aguanta" debajo de quien se duerme.
    if (!mira.some((x) => x.t >= t && x.t - t < SE_ALCANZA_A_LEER)) return [{ ...l, t }];
    const { texto: _, ...sinTexto } = l;
    return [{ ...sinTexto, t }];
  });
  return {
    ...p,
    video: finalDelGuajojo(d, d.ganadores, { cuando: cuandoSeVe, clava: CLAVA }),
    guion: [...guion, ...(seVeLaMirada ? mira : [])].map((l, j) => ({ l, j })).sort((a, b) => a.l.t - b.l.t || a.j - b.j).map((q) => q.l),
    respuestas: (t) => {
      const r = p.respuestas(t), q = casis.find((x) => t >= x.seVe && (t < x.plan || (r.paso.desde === x.plan && r.paso.tipo !== "salio")));
      return q ? { ...r, paso: t - q.seVe > 3 ? { tipo: "nada", quien: undefined, desde: q.seVe } : { tipo: "casi", quien: q.quien, desde: q.seVe } } : r;
    },
  };
}
