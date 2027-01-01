import { disposicionDeMarcas, medidasMarcador } from "./kit/marcador";
import { montadas as pisa, type Caja, type Zona } from "./encuadre";

/**
 * Cómo sale alguien de un juego de plaza (el trompo, la piñata y el sapo), en tres tiempos que se entienden sin leer y sin sonido:
 *
 * 1. **A quién le toca.** Un haz de luz cae sobre esa persona, su nombre se agranda con su cara y los demás nombres bajan un poco.
 * 2. **Qué le pasa.** El hecho del juego: el trompo que vuela a su mano, el dulce que ataja, la ranita que cae al agua.
 * 3. **Ya no juega.** Su nombre pierde el color, una de las luces del contador, la suya, vuela hasta ella y se vuelve su farolito, y la persona queda en
 *    penumbra. El farolito sigue prendido hasta el final.
 *
 * El contador es la misma cuenta que la plaza: cada luz que se va de arriba es un farolito más entre la gente. Puro, sin Pixi ni DOM. No sabe
 * quién gana: recibe quién sale y a qué hora, que es lo que el juego ya decidió.
 */

/** Alguien que sale: su puesto en la lista, la hora del hecho que lo saca y cuánto después tiene lo suyo en las manos (o su ranita, en el agua). En un casi, cuánto después se ve que se queda. */
export interface Sale {
  quien: number;
  at: number;
  llega: number;
  /** Casi: le toca igual que a los demás, y al final se queda. Hasta el hecho no hay forma de saberlo. */
  casi?: boolean;
  /** Sale sin que nadie lo anuncie: solo se prende su farolito, sin luz, sin nombre grande y sin que nada vuele hasta ahí. */
  callada?: boolean;
  /** Sale sin que se sepa si perdió: hay premios que salen antes del final. Ni pierde el color ni tiene apagón, y su farolito es blanco, igual para todas: dice que ya volvió, no que perdió. */
  neutra?: boolean;
  /** Con otra salida pegada, su luz y su ficha entran más tarde y se van antes (`apurar`): cuánto antes del hecho y cuánto después. Sin decirlo, lo de siempre. */
  antes?: number;
  fin?: number;
}

/** Los tiempos de una salida, en segundos de juego. */
export const TIEMPOS = {
  /** Cuánto antes del hecho cae la luz. */
  avisa: 0.7,
  /** Cuánto sigue la ficha grande cuando ya tiene lo suyo. */
  sigue: 0.25,
  /** Cuándo sale la luz del contador, desde el hecho: llega con lo suyo. */
  parte: 0.05,
  /** Cuánto dura el apagón que se cierra sobre la persona cuando llega. */
  estalla: 0.5,
  /** En un casi, cuánto dura el alivio: la ficha en verde. */
  alivio: 0.6,
  /** Con otra salida pegada, cuánto antes del hecho cae la luz, y lo menos que sigue la ficha después. */
  apurada: { antes: 0.35, fin: 0.45 },
} as const;

/** Cuánto se oscurece quien ya salió, de 0 a 1: se le sigue viendo la cara y se nota de lejos que ya no juega. */
export const EN_PENUMBRA = 0.75;
/** Cómo queda el nombre de quien ya salió: el papel de su ficha pierde el color. En la grande y en las chicas, así un nombre blanco es siempre de alguien que sigue. */
export const NOMBRE_SIN_COLOR = 0xb9b5c6;
/** Cuánto se ven los nombres de quienes siguen mientras a otra persona le toca. Apenas menos: el suspenso es quién queda, y un nombre apagado se confunde con el de alguien que ya salió. */
export const LOS_DEMAS = 0.88;

const c01 = (x: number): number => Math.max(0, Math.min(1, x));
const suave = (x: number): number => { const k = c01(x); return k * k * (3 - 2 * k); };
/** Llega pasándose un poco y vuelve. */
const salta = (x: number): number => { const k = c01(x) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };

/** Lo que se ve de la salida de alguien `x` segundos después de su hecho (negativo: todavía le toca). */
export interface Momento {
  /** Cuánto del haz de luz. */
  luz: number;
  /** El tamaño de su ficha grande, de 0 a 1 y un poco más con el golpe. */
  ficha: number;
  /** Por dónde va el apagón, de 0 a 1, o -1 si no hay. */
  estalla: number;
  /** Por dónde va su luz desde el contador, de 0 a 1, o -1 si no viaja. */
  viaja: number;
  /** El tamaño de su farolito. */
  farol: number;
}

/** Hasta cuándo dura lo de alguien, desde su hecho. */
export const terminaDe = (s: Pick<Sale, "llega" | "casi" | "fin">): number => s.fin ?? s.llega + (s.casi ? TIEMPOS.alivio : TIEMPOS.sigue);
/** Cuánto tarda la ficha grande en irse hacia donde se prende el farolito. */
export const SE_VA = 0.2;
const avisaDe = (s: Pick<Sale, "antes">): number => s.antes ?? TIEMPOS.avisa;

export function momentoDe(x: number, s: Pick<Sale, "llega" | "casi" | "callada" | "neutra" | "antes" | "fin">): Momento {
  const T = TIEMPOS, avisa = avisaDe(s), fin = terminaDe(s), y = x - s.llega, salto = (u: number): number => (u > 0 && u < 0.3 ? Math.sin((Math.PI * u) / 0.3) : 0), seCuenta = !s.casi && !s.callada;
  // Salta con el hecho y, si se salvó, otra vez cuando se ve que se queda.
  const golpe = Math.max(salto(x), s.casi ? salto(y) : 0);
  return {
    luz: s.callada || x >= fin ? 0 : suave((x + avisa) / 0.22) * (1 - suave((x - fin + 0.3) / 0.3)),
    ficha: s.callada || x < -avisa || x >= fin ? 0 : salta((x + avisa) / 0.26) * (1 - suave((x - fin + 0.2) / 0.2)) * (1 + 0.16 * golpe),
    estalla: seCuenta && !s.neutra && y >= 0 && y < T.estalla ? y / T.estalla : -1,
    viaja: seCuenta && x >= T.parte && y < 0 ? (x - T.parte) / (s.llega - T.parte) : -1,
    farol: s.casi || y < 0 ? 0 : salta(y / 0.3),
  };
}

/** Desde cuántas personas que quedan por salir le toca su nombre grande a cada una, aunque salgan seguidas. */
export const LAS_ULTIMAS = 8;
/**
 * Las mismas salidas, con las que van pegadas más cortas: así entran todas en las `tope` fichas que hay a la vez, y nadie sale sin que se lea su nombre. Si van
 * tan seguidas que ni así se leería, quedan como estaban, y elige `conFicha`.
 */
export function apurar(salen: readonly Sale[], tope: number): Sale[] {
  const { antes, fin } = TIEMPOS.apurada, out = salen.map((s) => ({ ...s })), orden = out.filter((s) => !s.callada).sort((a, b) => a.at - b.at || a.quien - b.quien);
  orden.forEach((s, i) => {
    const otra = orden[i + tope], hueco = otra ? otra.at - s.at : Infinity;
    if (!otra || s.casi || hueco >= terminaDe(s) + TIEMPOS.avisa + AIRE || hueco < antes + fin + AIRE) return;
    otra.antes = antes;
    s.fin = Math.min(terminaDe(s), hueco - antes - AIRE);
  });
  return out;
}
/** Lo que queda libre entre una ficha que se va y la que entra en su lugar: el golpe de verdad puede caer un poco después de lo planeado. */
const AIRE = 0.05;

/**
 * Quiénes llevan la ficha grande: a lo sumo `tope` a la vez. Salen de la lista entera, así una ficha no aparece y desaparece según el cuadro.
 * Primero una por cada grupo que sale junto, empezando por las últimas, que son las que más se miran: así ningún grupo se va sin que se lea de quién es. Después,
 * las demás que entren. A las que no entran les cae igual su luz (`conHaz`), les llega la del contador, y llevan su farolito. `aire` es lo que tiene que pasar entre una ficha
 * y otra que no son del mismo grupo: dos nombres grandes que entran casi a la vez no los lee nadie.
 */
export function conFicha(salen: readonly Sale[], tope: number, aire = 0.3): Set<number> {
  const orden = salen.filter((s) => !s.callada).sort((a, b) => a.at - b.at || a.quien - b.quien), van: Sale[] = [];
  const entra = (s: Sale): boolean => !van.some((o) => s.at !== o.at && Math.abs(s.at - o.at) < aire) && alMismoTiempo(s, van) < tope;
  const primeras = orden.filter((s, i) => i === 0 || (orden[i - 1] as Sale).at !== s.at), ultimas = primeras.slice(-LAS_ULTIMAS);
  for (const s of new Set([...ultimas, ...primeras, ...orden])) if (entra(s)) van.push(s);
  // En el orden en que salen: así se sabe cuál ficha hace falta primero.
  return new Set(van.sort((a, b) => a.at - b.at || a.quien - b.quien).map((s) => s.quien));
}
/** Cuántas de `van`, como mucho, tienen su ficha en un mismo momento mientras `s` también. */
function alMismoTiempo(s: Sale, van: readonly Sale[]): number {
  const desde = (o: Sale): number => o.at - avisaDe(o), hasta = (o: Sale): number => o.at + terminaDe(o), se = van.filter((o) => desde(s) < hasta(o) && desde(o) < hasta(s));
  return Math.max(...[desde(s), ...se.map((o) => Math.max(desde(s), desde(o)))].map((t) => se.filter((o) => desde(o) <= t && t < hasta(o)).length));
}

/** La luz de quien sale sin nombre grande: más corta, sobre el hecho mismo. */
const seApaga = (s: Pick<Sale, "llega">): number => Math.min(s.llega, TIEMPOS.apurada.fin);
export const luzCorta = (x: number, s: Pick<Sale, "llega" | "callada">): number => (s.callada || x >= seApaga(s) ? 0 : suave((x + TIEMPOS.apurada.antes) / 0.2) * (1 - suave((x - seApaga(s) + 0.2) / 0.2)));
/** Hasta cuántas luces sin nombre a la vez señalan a alguien. Con más, alumbran a la mitad de la gente y no señalan a nadie. */
const HACES = 4;
/** A quiénes les cae la luz aunque su nombre grande no haya entrado: a todas, salvo cuando salen muchas juntas. */
export function conHaz(salen: readonly Sale[], conSuFicha: ReadonlySet<number>): Set<number> {
  const sin = salen.filter((s) => !s.callada && !s.casi && !conSuFicha.has(s.quien));
  const desde = (s: Sale): number => s.at - TIEMPOS.apurada.antes, hasta = (s: Sale): number => s.at + seApaga(s), orden = [...sin].sort((a, b) => desde(a) - desde(b)), terminan = sin.map(hasta).sort((a, b) => a - b);
  // Las horas en que se prende alguna, y cuántas hay prendidas ahí. De una pasada: con miles de personas, comparar a cada una con todas trababa el juego.
  const horas: { t: number; hay: number }[] = [], primera = new Map<Sale, number>();
  let ya = 0;
  orden.forEach((s, i) => {
    const t = desde(s);
    if (horas.at(-1)?.t !== t) horas.push({ t, hay: 0 });
    while (ya < terminan.length && (terminan[ya] as number) <= t) ya++;
    (horas.at(-1) as { hay: number }).hay = i + 1 - ya;
    primera.set(s, horas.length - 1);
  });
  return new Set(sin.filter((s) => {
    // Se corta apenas hay de más: nunca se miran más horas que las luces que entran.
    for (let j = primera.get(s) as number; j < horas.length && (horas[j] as { t: number }).t < hasta(s); j++) if ((horas[j] as { hay: number }).hay > HACES) return false;
    return true;
  }).map((s) => s.quien));
}

/**
 * A quién miran los demás, y cuánto: solo a quien tiene la luz y su nombre grande, que es a quien señala la pantalla. De quienes salen juntos, a una sola.
 * Van en el orden en que se planeó que salgan: quien mira pasa de una a la que sigue, y la que recién tiene la luz manda.
 */
export function aQuienMiran(t: number, salen: readonly Sale[], conFicha: ReadonlySet<number>): { id: number; cuanto: number }[] {
  const orden = [...conFicha], van = salen.filter((s) => conFicha.has(s.quien)).map((s) => ({ s, id: s.quien, cuanto: momentoDe(t - s.at, s).luz })).filter((x) => x.cuanto > 0)
    .sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id) || a.s.at - b.s.at);
  return van.filter((x, i) => van[i + 1]?.s.at !== x.s.at).map(({ id, cuanto }) => ({ id, cuanto }));
}

/** Lo más que crece el contador cuando late: su lugar se cuenta siempre con este tamaño. */
export const LATE = 1.17;
/** Cuánto se agranda el contador: late con cada hecho, y con muchos juntos no crece más. */
export function latido(t: number, horas: readonly number[]): number {
  let k = 0;
  for (const h of horas) {
    const x = t - h;
    if (x >= 0 && x < 0.36) k = Math.max(k, x < 0.08 ? x / 0.08 : 1 - suave((x - 0.08) / 0.28));
  }
  return 1 + (LATE - 1) * k;
}

/** El camino de la luz, del contador a la persona: sube un poco y cae. */
export function enViaje(u: number, de: { x: number; y: number }, a: { x: number; y: number }): { x: number; y: number } {
  const k = c01(u) ** 1.35, lejos = Math.hypot(a.x - de.x, a.y - de.y);
  // De costado y no para arriba: el contador ya está contra el borde.
  return { x: de.x + (a.x - de.x) * k + 0.18 * lejos * Math.sin(Math.PI * k), y: de.y + (a.y - de.y) * k };
}

/**
 * Dónde está la luz número `i` (desde 0) de la fila de marcas, contado desde la esquina del contador. Sin fila (demasiadas personas), sale de abajo de
 * la caja del número, que mide `ancho`: encima taparía cuántas quedan, que ahí es la única cuenta.
 */
export function luzDelContador(i: number, o: { total: number; k: number; w: number; ancho: number; anchoMax?: number | undefined; filasMax?: number | undefined }): { x: number; y: number; d: number } {
  const m = medidasMarcador(o.k), d = disposicionDeMarcas(o.total, o.k, o.w, o.anchoMax, o.filasMax);
  if (!d) return { x: o.ancho / 2, y: (m.alto * (1 + LATE)) / 2 + (LUZ_QUE_VIAJA * m.fuente * 0.8) / 2, d: m.fuente * 0.8 };
  const j = Math.max(0, Math.min(o.total - 1, i));
  return { x: d.pad + d.paso / 2 + (j % d.cols) * d.paso, y: m.alto + 8 * Math.max(0.01, o.k) + d.pad + d.paso / 2 + Math.floor(j / d.cols) * d.paso, d: d.d };
}

/** Cuántas veces el tamaño de su marca mide la luz que viaja, cuando sale. */
export const LUZ_QUE_VIAJA = 2.6;

/** Una persona en la pantalla: el medio, lo de arriba de su cabeza, sus pies y lo ancho. */
export interface EnLaPantalla {
  x: number;
  arriba: number;
  pie: number;
  ancho: number;
}

/** Desde qué peso algo no se tapa nunca: el contador. Si no hay otro lugar, la ficha no se ve. */
export const INTOCABLE = 20;
export { pisa };

/**
 * Cuánto se ve el nombre de alguien que ocupa `c` mientras a otras personas les toca. `luz` es cuánto está prendida la que más. Solo se apaga del todo el
 * que quedaría debajo de una ficha grande. Cuando quedan pocas (`pocas`), los de quienes siguen no bajan nada.
 */
export function seVeElNombre(c: Caja, grandes: Iterable<Caja>, luz: number, pocas = false): number {
  for (const g of grandes) if (pisa(c, g) > 0.02 * c.w * c.h) return 1 - luz;
  return pocas ? 1 : 1 - (1 - LOS_DEMAS) * luz;
}
/** Cuánto está prendida la luz que más, entre las personas que tienen ficha grande ahora. */
export const laLuzQueMas = (t: number, salen: readonly Sale[], grandes: ReadonlyMap<number, unknown>): number =>
  salen.reduce((k, s) => (grandes.has(s.quien) ? Math.max(k, momentoDe(t - s.at, s).luz) : k), 0);
/** Hasta cuántas son pocas: ahí el nombre de quienes siguen se lee siempre entero. */
export const POCAS = 4;

/** El peso de otra ficha grande: no se tapan entre ellas. */
export const DE_OTRA = 9;

/**
 * Dónde va la ficha grande de alguien, que mide `w` por `h`: encima de su cabeza y, si ahí tapa algo que importa, a un costado, a sus pies o un
 * escalón más allá, donde no pise la de quien sale con ella. Siempre entera adentro de la `zona`. `cuida` son las cajas que no conviene
 * tapar y cuánto pesa cada una. `fijo` es el puesto que ya tenía: lo conserva aunque algo se mueva atrás, porque un nombre que salta de
 * lugar no se lee. Solo lo cambia por no tapar el contador.
 */
export function lugarDeLaFicha(p: EnLaPantalla, w: number, h: number, zona: Zona, cuida: readonly (Caja & { peso: number })[], aire: number, fijo?: number): Caja & { puesto: number } {
  const medio = (p.arriba + p.pie) / 2, escalon = h + 0.4 * aire;
  // Lo más alto de lo que hay encima de esa persona (la gente de atrás, la piñata): por ahí arriba no tapa a nadie.
  const techo = Math.min(p.arriba, ...cuida.filter((o) => o.peso < DE_OTRA && o.x < p.x + w / 2 && o.x + o.w > p.x - w / 2 && o.y < p.pie).map((o) => o.y));
  let mejor = { x: 0, y: 0, w, h, puesto: 0 }, costo = Infinity;
  ([
    [p.x - w / 2, p.arriba - h - aire], [p.x + p.ancho / 2 + aire, medio - h], [p.x - p.ancho / 2 - aire - w, medio - h],
    [p.x - w / 2, p.arriba - h - aire - escalon], [p.x - w / 2, p.pie + aire], [p.x - w / 2, p.pie + aire + escalon],
    [p.x - w / 2, techo - h - aire], [p.x - w / 2, techo - h - aire - escalon], [p.x - w / 2, p.pie + aire + 2 * escalon],
  ] as const).forEach(([x0, y0], puesto) => {
    const x = Math.max(zona.x0, Math.min(Math.max(zona.x0, zona.x1 - w), x0)), y = Math.max(zona.y0, Math.min(Math.max(zona.y0, zona.y1 - h), y0)), c = { x, y, w, h, puesto };
    let suyo = (puesto === fijo ? -50 : 0.12 * puesto) + (0.8 * Math.hypot(x - x0, y - y0)) / h + (3 * pisa(c, { x: p.x - p.ancho / 2, y: p.arriba, w: p.ancho, h: p.pie - p.arriba })) / (w * h);
    for (const o of cuida) suyo += (o.peso * pisa(c, o)) / Math.max(1, Math.min(w * h, o.w * o.h)) + (o.peso >= INTOCABLE && pisa(c, o) > 0.03 * w * h ? 100 : 0);
    if (suyo < costo) {
      costo = suyo;
      mejor = c;
    }
  });
  return mejor;
}

/** La cara de alguien, contra todo su cuerpo: un muñeco es casi la mitad cabeza. */
export function caraDe(p: EnLaPantalla): Caja {
  const alto = p.pie - p.arriba;
  return { x: p.x - 0.27 * alto, y: p.arriba, w: 0.54 * alto, h: 0.5 * alto };
}
/** Las caras de quienes siguen, entre `n` personas: lo que ningún farolito tapa. A quien le toca sigue hasta que tiene lo suyo. */
export function carasDeQuienesSiguen(n: number, t: number, salen: readonly Sale[], donde: (i: number) => EnLaPantalla | null): Caja[] {
  const fuera = new Set(salen.filter((s) => !s.casi && t >= s.at + s.llega).map((s) => s.quien)), out: Caja[] = [];
  for (let i = 0; i < n; i++) {
    const p = fuera.has(i) ? null : donde(i);
    if (p) out.push(caraDe(p));
  }
  return out;
}

/** Los puestos que no dependen de lo que hay alrededor: se sabe dónde caen sin mirar a nadie más. */
const SIN_TECHO = new Set([0, 1, 2, 3, 4, 5, 8]);
/**
 * El lugar de la ficha que ya tiene su puesto, sin volver a mirar todo lo que hay alrededor: es el mismo que da `lugarDeLaFicha`. Nada si todavía no
 * tiene puesto, si depende de lo que hay encima o si taparía el contador: ahí se busca de nuevo.
 */
export function sigueEnSuLugar(p: EnLaPantalla, w: number, h: number, zona: Zona, contador: Caja & { peso: number }, aire: number, puesto: number | undefined): (Caja & { puesto: number }) | null {
  if (puesto === undefined || !SIN_TECHO.has(puesto)) return null;
  const c = lugarDeLaFicha(p, w, h, zona, [contador], aire, puesto);
  return c.puesto === puesto ? c : null;
}

/**
 * Con la cámara en marcha dos fichas que entraron separadas se pueden arrimar. La que llegó después se corre lo justo, para el lado en que está.
 */
export function despegar<T extends Caja>(c: T, otras: readonly Caja[], zona: Zona): T {
  let y = c.y;
  for (const o of otras) {
    if (pisa({ ...c, y }, o) <= 0) continue;
    const abajo = o.y + o.h, arriba = o.y - c.h;
    y = (y + c.h / 2 >= o.y + o.h / 2 ? abajo + c.h <= zona.y1 : arriba < zona.y0) ? abajo : arriba;
  }
  return { ...c, y };
}

/**
 * Dónde cuelga un farolito de radio `r` del hilo que baja hasta (x, cuelga), para no tapar lo que está `libre` (las caras de quienes siguen, la piñata,
 * quien gana). Se corre a un costado, sin alejarse de su persona más que su propio ancho. Si ni así entra, se achica: queda más pegado a su persona. Y si
 * igual tapa algo, se apaga de a poco.
 *
 * `tenia` es el lado para el que ya estaba corrido, y lo conserva hasta que nada lo pise: si lo eligiera en cada cuadro, con una cara justo abajo saltaría de un
 * lado al otro cada vez que esa persona se mueve. `lado` es el de ahora, o 0 si no hizo falta correrlo.
 */
export function lugarDelFarol(x: number, cuelga: number, r: number, libre: readonly Caja[], tenia = 0): { x: number; alfa: number; mide: number; lado: number } {
  const entero = correrse(x, cuelga - r, r, libre, tenia), mide = FAROL_CHICO + (1 - FAROL_CHICO) * entero.alfa;
  return entero.alfa >= 1 ? { ...entero, mide: 1 } : { ...correrse(x, cuelga - r * mide, r * mide, libre, entero.lado), mide, lado: entero.lado };
}
/** Hasta cuánto se achica un farolito donde hay poco lugar. */
export const FAROL_CHICO = 0.5;
function correrse(x: number, y: number, r: number, libre: readonly Caja[], tenia: number): { x: number; alfa: number; lado: number } {
  const cerca = (px: number, b: Caja): number => Math.max(b.x - px, px - b.x - b.w, b.y - y, y - b.y - b.h);
  // Para el lado del que más lo pisa, y todos para el mismo. Sin armar listas: se llama por cada farolito en cada cuadro.
  let mas = 0, lado = 0, corre = 0;
  for (const b of libre) {
    const falta = r - cerca(x, b);
    if (falta <= mas) continue;
    mas = falta;
    lado = x < b.x + b.w / 2 ? -1 : 1;
  }
  if (lado && tenia) lado = tenia;
  for (const b of libre) {
    const falta = r - cerca(x, b);
    // Si lo que lo pisa le llega recién de arriba o de abajo, se corre de a poco: nunca de un salto.
    if (falta > 0) corre = Math.max(corre, Math.min(Math.abs((lado < 0 ? b.x - r : b.x + b.w + r) - x), falta * 1.5, 2 * r));
  }
  let alfa = 1;
  for (const b of libre) alfa = Math.min(alfa, Math.max(0, (cerca(x + lado * corre, b) - 0.2 * r) / (0.8 * r)));
  return { x: x + lado * corre, alfa, lado };
}
