import { cabezasEn, entradaVacia, type EnLaPantalla, type Noche } from "../tres/guajojo-3d-mapa";
import { montadas as encima } from "./encuadre";
import { llenarEntrada } from "./guajojo-entrada";
import { pasaPor, puntaDe, seCruzan, type Punta } from "./guajojo-fichas";
import { POR_TANDA, enPieEn, tandaDeLista, xDe, type Ciclo, type Datos } from "./guajojo-plan";
import { SE_LEE, callanTras, horaSinSalidas, salidaEn, sinSalidas } from "./guajojo-salida";

/**
 * Qué nombres se muestran mientras se juega, para que a cada persona se le lea el suyo y ninguno le tape la cara a otra. Puro: se
 * prueba en Node.
 *
 * Al llegar cada quien ya leyó el suyo, de a ocho. Durante la noche las fichas se turnan entre quienes siguen en vela, y una ficha es
 * más ancha que dos personas: con mucha gente en el agua, la de adelante taparía la cara de quien está atrás. Por eso en cada turno
 * salen los que tienen dónde ponerse, primero quien hace más que no ve el suyo. Y mientras a alguien no le haya tocado, uno de esos
 * sale igual, donde menos tape.
 *
 * Quién sigue en cada turno sale del plan y de la forma de la pantalla: el mismo sorteo muestra los mismos nombres en cualquier
 * aparato de esa forma, aunque un cuadro llegue tarde o se cambie el tamaño en el medio.
 */
export interface Recuadro {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/**
 * Si los nombres se apartan de la cara del ave. Mientras está en su rama, sí. Desde que amanece va volando y pasa por toda la pantalla: el
 * nombre de quien quedó en vela se queda sobre su cabeza, o sobre su pluma, y nada lo empuja lejos.
 */
export const elAveSeTapa = (fase: string, coronado: boolean): boolean => !coronado && fase !== "amanecer";
/** El nombre de una persona, y cuánto va corrido desde arriba de su cabeza, en píxeles: hacia un costado, y hacia abajo. */
export interface Puesta {
  readonly i: number;
  readonly corre: number;
  readonly baja: number;
}
/** Cómo está la escena cuando empieza un turno. Las caras, en el orden de las personas: null si no se ve. */
export interface Turno {
  readonly vivos: readonly number[];
  readonly caras: readonly (Recuadro | null)[];
  /** La ficha de alguien justo arriba de su cabeza. */
  readonly ficha: (i: number) => Recuadro | null;
  /** Cuánto hay que bajarla para que quede a sus pies. */
  readonly alPie: (i: number) => number;
  /** Lo que mide de alto un nombre de un solo renglón. */
  readonly renglon: number;
  /** Lo que ningún nombre tapa: el ave y el contador. */
  readonly vedas: readonly Recuadro[];
  readonly ancho: number;
  /** Hasta dónde se puede bajar. */
  readonly piso: number;
}

/** Lo que dura un turno, en segundos. */
export const DURA_TURNO = 0.9;
/** Con mucha gente, un poco menos: así, con los ratos en que se callan, a tantas personas como antes les toca ver el suyo. */
const CON_MUCHOS = 0.75;
/** Cuánto de una cara puede rozar una ficha. */
const ROCE = 0.15;
/** Cuánto se puede correr una ficha hacia un costado, en lo que mide de ancho: siempre queda pegada a su dueño. */
const CORRE = [0, -0.2, 0.2, -0.38, 0.38] as const;

interface Puesto {
  readonly i: number;
  readonly r: Recuadro;
  readonly f: Recuadro;
}
/** De estos renglones, el lugar donde la ficha de `i` menos tapa: el primero donde no tapa a nadie, si hay. */
function dondeMenosTapa(i: number, f: Recuadro, renglones: readonly number[], { caras, vedas, ancho, piso }: Omit<Turno, "vivos">, puestas: readonly Puesto[]): { r: Recuadro; tapa: number } {
  let mejor = { r: f, tapa: Infinity };
  for (const baja of renglones) for (const c of CORRE) {
    if (mejor.tapa === 0 || (baja > 0 && f.y + baja + f.h > piso)) break;
    const r = { ...f, x: Math.max(0, Math.min(ancho - f.w, f.x + c * f.w)), y: f.y + baja };
    let tapa = 0;
    caras.forEach((o, j) => {
      const roce = o && j !== i ? encima(r, o) / (o.w * o.h) : 0;
      if (roce > ROCE) tapa += roce;
    });
    for (const v of vedas) tapa += 9 * (encima(r, v) / (r.w * r.h));
    for (const p of puestas) if (encima(r, p.r) > 0) tapa += 99;
    if (tapa < mejor.tapa - 1e-9) mejor = { r, tapa };
  }
  return mejor;
}
/** El nombre de alguien en la lista del principio. */
export interface Anotada extends Puesta {
  /** Su lugar en la pantalla, el medio y lo de abajo. Ahí se queda aunque la cámara siga llegando: quieto se lee mejor, y ninguno se le acerca a otro. */
  readonly x: number;
  readonly y: number;
  /** Si no quedó pegado a su cabeza: lleva una punta que va hasta ella. */
  readonly punta: boolean;
  /** Cuál de los colores de la tanda le toca a su punta y al aro de su hoja. Van de izquierda a derecha, así los iguales quedan lejos. */
  readonly marca: number;
}
/** Lo peor que puede quedar un nombre para que se vea de quién es: ni sobre otra persona ni sobre otro nombre, y no muy lejos de su dueño. */
const CLARO = 3;
/** Hasta cuántos medios renglones sube un nombre de la lista, más si es más alto, y cuánto se corre: sobre el agua entran dos por renglón. */
const SUBE = 14, CORRE_LEJOS = [...CORRE, -0.6, 0.6, -0.85, 0.85] as const;
/** Desde cuánto se separa de su cabeza, en renglones, lleva su punta. */
const SE_SEPARA = 0.3;
/** Lo que mide de alto un nombre de un solo renglón, en la unidad de las letras. */
const UN_RENGLON = 42;
/** Si un nombre quedó separado de su cabeza: en una pantalla con esa unidad, esa punta hace falta. */
export const seSepara = ([x0, y0, x1, y1]: Punta, u: number): boolean => Math.hypot(x1 - x0, y1 - y0) > SE_SEPARA * UN_RENGLON * u;
/** El aire entre dos nombres, en renglones: ahí van sus bordes de color. */
const ENTRE_DOS = 0.14;
/** El aire que deja el estadio entre una ficha y el borde de la pantalla, en renglones. */
const AL_BORDE = 0.19;
/**
 * Los nombres de una tanda de la lista del principio: salen todos, ninguno queda sobre la cara de otra persona, y se sabe de quién es cada uno. El que
 * no entra arriba de su cabeza ni a sus pies va lo más cerca que puede, con una punta derecha hasta ella. Las puntas pasan por atrás de otro nombre y
 * se cruzan lo menos posible. Se ubican juntos: a cada uno se lo vuelve a acomodar sabiendo dónde quedaron los demás.
 */
export function nombresDeLaTanda(quienes: readonly number[], sala: Omit<Turno, "vivos">): Anotada[] {
  return deUnaVez(acomodar(quienes, sala)).van;
}
/** Los nombres ya en su lugar, y si de todos se ve de quién es. */
interface Acomodo {
  readonly van: Anotada[];
  readonly claro: boolean;
}
/** Si la primera tanda va en dos ratos, cuánto antes empieza, en segundos, mientras la cámara termina de llegar: así hay tiempo de leer cada nombre. */
const SE_ADELANTA = 0.8;
/** Una cuenta larga que se hace de a pasos cortos, uno por cuadro: hecha de golpe, en un celular flojo el juego se trababa un instante. */
type DeAPasos<T> = Generator<undefined, T, undefined>;
function deUnaVez<T>(cuenta: DeAPasos<T>): T {
  for (;;) {
    const paso = cuenta.next();
    if (paso.done) return paso.value;
  }
}
function* acomodar(quienes: readonly number[], sala: Omit<Turno, "vivos">): DeAPasos<Acomodo> {
  const { caras, vedas, ancho, piso, renglon } = sala;
  type Lugar = { readonly r: Recuadro; readonly p: Punta | null; readonly v: number };
  /** Del cuello a los pies de cada quien. Un nombre puesto ahí parece de esa persona. */
  const cuerpos = caras.map((o, j): Recuadro | null => {
    const f = o && sala.ficha(j), alto = f ? sala.alPie(j) - f.h : 0;
    return f && { x: f.x + f.w / 2 - 0.2 * alto, y: f.y + f.h + 0.54 * alto, w: 0.4 * alto, h: 0.46 * alto };
  });
  const suyos: { readonly i: number; readonly f: Recuadro; readonly lugares: readonly Lugar[] }[] = [];
  for (const i of quienes) {
    const f = sala.ficha(i);
    if (!f) continue;
    const dueno = { x: f.x + f.w / 2, y: f.y + f.h, alto: sala.alPie(i) - f.h }, lugares: Lugar[] = [];
    for (const baja of [...Array.from({ length: Math.ceil((SUBE * f.h) / renglon) + 1 }, (_, k) => -0.55 * k * renglon), ...[0, 0.55, 1.1].map((k) => sala.alPie(i) + k * renglon)]) for (const c of CORRE_LEJOS) {
      const r = { ...f, x: Math.max(AL_BORDE * renglon, Math.min(ancho - f.w - AL_BORDE * renglon, f.x + c * f.w)), y: f.y + baja };
      if (r.y < 0 || (baja > 0 && r.y + r.h > piso)) continue;
      const p = puntaDe(r, dueno), largo = Math.hypot(p[2] - p[0], p[3] - p[1]), con = largo > SE_SEPARA * renglon ? p : null;
      const lejos = largo / renglon;
      let v = 0.3 * lejos + 0.06 * lejos * lejos + 0.3 * Math.abs(c);
      caras.forEach((o, j) => {
        if (!o || j === i) return;
        // Sus pies están justo detrás de la cabeza de otra persona: desde ahí abajo el nombre señala a esa.
        if (baja > 0 && encima({ x: p[2] - 1, y: p[3] - 1, w: 2, h: 2 }, { x: o.x - 0.25 * o.w, y: o.y - 0.8 * o.h, w: 1.5 * o.w, h: 1.8 * o.h }) > 0) v += 8;
        const roce = encima(r, o) / (o.w * o.h), c = cuerpos[j], enSuCuerpo = c ? encima(r, c) / (c.w * c.h) : 0;
        v += (enSuCuerpo > ROCE ? 4 + 6 * enSuCuerpo : 0) + (roce > ROCE ? 8 + 30 * roce : 0) + (con && pasaPor(con, o) ? 1 : 0);
      });
      for (const o of vedas) v += 60 * (encima(r, o) / (r.w * r.h));
      lugares.push({ r, p: con, v });
    }
    // Del que mejor queda solo al peor: en cuanto uno ya no puede ganar, los que siguen tampoco.
    suyos.push({ i, f, lugares: lugares.sort((a, b) => a.v - b.v) });
    yield;
  }
  const aire = ENTRE_DOS * renglon, conAire = (r: Recuadro): Recuadro => ({ x: r.x - aire, y: r.y - aire, w: r.w + 2 * aire, h: r.h + 2 * aire });
  const juntos = (a: Lugar, b: Lugar): number => (encima(conAire(a.r), b.r) > 0 ? 99 : 0) + (a.p && pasaPor(a.p, b.r) ? 12 : 0) + (b.p && pasaPor(b.p, a.r) ? 12 : 0) + (a.p && b.p && seCruzan(a.p, b.p) ? 3 : 0);
  const intento = (orden: typeof suyos): { v: number; puestos: Map<number, Lugar> } => {
    const puestos = new Map<number, Lugar>();
    let total = 0;
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      total = 0;
      for (const { i, lugares } of orden) {
        let menos = Infinity;
        for (const l of lugares) {
          let v = l.v;
          if (v >= menos) break;
          for (const [j, o] of puestos) if (j !== i && v < menos) v += juntos(l, o);
          if (v < menos) {
            menos = v;
            puestos.set(i, l);
          }
        }
        total += menos;
      }
    }
    return { v: total, puestos };
  };
  // Quién se ubica primero cambia lo que les queda a los demás: se prueba desde cada lado y queda el que mejor sale.
  const deLado = [...suyos].sort((a, b) => a.f.x + a.f.w / 2 - b.f.x - b.f.w / 2 || a.i - b.i), deArriba = [...suyos].sort((a, b) => a.f.y - b.f.y || a.i - b.i);
  let mejor: ReturnType<typeof intento> | null = null;
  for (const orden of [deLado, [...deLado].reverse(), deArriba, [...deArriba].reverse()]) {
    const este = intento(orden);
    if (!mejor || este.v < mejor.v - 1e-9) mejor = este;
    yield;
  }
  const { puestos } = mejor!;
  // Con pocos, también de a dos: a veces uno solo no puede mejorar porque el otro ocupa su lugar. Con más tarda y ya quedan bien.
  for (let vuelta = 0, mejora = suyos.length <= 4; mejora && vuelta < 3; vuelta++) {
    mejora = false;
    for (const [m, a] of suyos.entries()) for (const b of suyos.slice(m + 1)) {
      yield;
      const otros = suyos.flatMap(({ i }) => (i !== a.i && i !== b.i ? [puestos.get(i)!] : [])), con = (l: Lugar): number => otros.reduce((v, o) => v + juntos(l, o), l.v);
      const a0 = puestos.get(a.i), b0 = puestos.get(b.i), deB = b.lugares[0]?.v ?? 0;
      if (!a0 || !b0) continue;
      let menos = con(a0) + con(b0) + juntos(a0, b0) - 1e-6;
      for (const la of a.lugares) {
        if (la.v + deB >= menos) break;
        const va = con(la);
        if (va + deB < menos) for (const lb of b.lugares) {
          if (va + lb.v >= menos) break;
          const v = va + con(lb) + juntos(la, lb);
          if (v >= menos) continue;
          [menos, mejora] = [v, true];
          puestos.set(a.i, la).set(b.i, lb);
        }
      }
    }
  }
  const claro = [...puestos].every(([i, l]) => [...puestos].reduce((v, [j, o]) => (j === i ? v : v + juntos(l, o)), l.v) <= CLARO);
  const van = deLado.flatMap(({ i, f }, marca) => {
    const l = puestos.get(i);
    return l ? [{ i, corre: l.r.x - f.x, baja: l.r.y - f.y, x: l.r.x + f.w / 2, y: l.r.y + f.h, punta: l.p !== null, marca }] : [];
  });
  return { van, claro };
}

/**
 * De `orden`, hasta `tope` nombres. De quienes todavía no vieron el suyo (`faltan`), uno sale siempre: el que menos tapa. Los demás
 * salen si no tapan a nadie.
 */
export function nombresDelTurno(orden: readonly number[], faltan: readonly number[], tope: number, sala: Omit<Turno, "vivos">): Puesta[] {
  const puestas: Puesto[] = [], { ficha } = sala;
  // Primero arriba de la cabeza. Si ahí tapa a quien está atrás, a los pies: adelante suele haber agua.
  const lugar = (i: number, f: Recuadro): { r: Recuadro; tapa: number } => dondeMenosTapa(i, f, [0, sala.alPie(i)], sala, puestas);
  let fija: { i: number; f: Recuadro; r: Recuadro; tapa: number } | null = null;
  for (const i of faltan) {
    const f = ficha(i), l = f && lugar(i, f);
    if (f && l && (!fija || l.tapa < fija.tapa - 1e-9)) fija = { i, f, ...l };
  }
  if (fija) puestas.push(fija);
  for (const i of orden) {
    if (puestas.length >= tope) break;
    const f = i === fija?.i ? null : ficha(i), l = f && lugar(i, f);
    if (f && l?.tapa === 0) puestas.push({ i, f, r: l.r });
  }
  return puestas.map(({ i, r, f }) => ({ i, corre: r.x - f.x, baja: r.y - f.y }));
}

/** Los turnos de una noche, desde el primero: cada uno depende solo de los anteriores, y no de cuáles se llegaron a dibujar. */
export class TurnosDeNombres {
  private readonly hechos: Puesta[][] = [];
  private readonly ultimaVez = new Map<number, number>();
  constructor(private readonly primero: number, private readonly tope: number, private readonly ver: (turno: number) => Turno) {}
  en(turno: number): readonly Puesta[] {
    for (let k = this.hechos.length; k <= turno - this.primero; k++) {
      const v = this.ver(this.primero + k), hace = (i: number): number => this.ultimaVez.get(i) ?? -1, orden = [...v.vivos].sort((a, b) => hace(a) - hace(b) || a - b);
      const van = nombresDelTurno(orden, orden.filter((i) => hace(i) < 0), this.tope, v);
      for (const p of van) this.ultimaVez.set(p.i, k);
      this.hechos.push(van);
    }
    return this.hechos[Math.max(0, turno - this.primero)] ?? [];
  }
}

/**
 * Los nombres de la noche cuando no se mira a quién tapa cada uno: con mucha gente, o en el dibujo de respaldo. Hasta `tope` por turno,
 * primero quien hace más que no ve el suyo. El turno corre solo mientras se leen: si alguien sale en el medio, sigue después. Con el turno
 * por el lugar en la fila, que cambia con cada salida, a muchos les tocaba dos veces y a otros ninguna.
 */
export function turnosDeMuchos(d: Datos, tope: number): (t: number) => readonly number[] {
  const empieza = (d.ciclos[0] as Ciclo).t0, lee = callanTras(d.n), dura = lee < SE_LEE ? CON_MUCHOS : DURA_TURNO, hechos: number[][] = [], ultimaVez = new Map<number, number>();
  return (t) => {
    const cual = Math.max(0, Math.floor((sinSalidas(d, t, lee) - empieza) / dura + 1e-9));
    for (let k = hechos.length; k <= cual; k++) {
      const hace = (i: number): number => ultimaVez.get(i) ?? -1;
      const van = enPieEn(d, horaSinSalidas(d, empieza + k * dura, lee)).sort((a, b) => hace(a) - hace(b) || a - b).slice(0, tope);
      for (const i of van) ultimaVez.set(i, k);
      hechos.push(van);
    }
    return hechos[cual]!;
  };
}

/** Cuánto mide la ficha de cada quien, en píxeles, como la dibuja el estadio: un nombre largo va en dos o tres renglones, y su ficha es más alta. */
export type MideFicha = (i: number) => { readonly w: number; readonly h: number };
/** Las fichas de una pantalla no cambian de tamaño: se miden una sola vez. */
const unaVez = (mide: MideFicha): MideFicha => {
  const medidas = new Map<number, ReturnType<MideFicha>>();
  return (i) => {
    const m = medidas.get(i) ?? mide(i);
    medidas.set(i, m);
    return m;
  };
};
/** La pantalla donde van: su tamaño, la unidad de las letras, y el lugar del contador. */
export interface PantallaDeNombres {
  readonly w: number;
  readonly h: number;
  readonly u: number;
  readonly tope: number;
  /** Desde dónde se puede: más arriba están los botones. */
  readonly techo: number;
  /** Hasta dónde llega lo que no tapa la barra de abajo. */
  readonly piso: number;
  readonly contador: Recuadro;
}
/** La cabeza del ave en la pantalla: ahí no va ningún nombre ni ninguna palabra. */
export const cajaDeCabezaDelAve = (q: EnLaPantalla): Recuadro => ({ x: q.x - q.alto * 0.78, y: q.y, w: q.alto * 1.56, h: q.alto });
/** Dónde cae la cara de una persona: arriba si está parada, y más abajo si duerme. */
export const cajaDeCara = (q: EnLaPantalla, enVela: boolean): Recuadro =>
  enVela ? { x: q.x - 0.2 * q.alto, y: q.y + 0.2 * q.alto, w: 0.4 * q.alto, h: 0.34 * q.alto } : { x: q.x - 0.3 * q.alto, y: q.y + 0.35 * q.alto, w: 0.6 * q.alto, h: 0.5 * q.alto };

/** Cómo se ve la gente a una hora en esta pantalla, con cada quien en la hoja donde lo puso el 3D. */
function salaDe(d: Datos, noche: Noche, mide: MideFicha, p: PantallaDeNombres): (t: number) => Omit<Turno, "vivos"> {
  const e = entradaVacia(d.n, [], [], d.ciclos.length);
  return (t) => {
    const siguen = new Set(enPieEn(d, t));
    llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
    const { gente, ave } = cabezasEn(e, noche, p.w, p.h);
    return {
      ancho: p.w, piso: p.piso, renglon: UN_RENGLON * p.u, alPie: (i) => (gente[i]?.alto ?? 0) + mide(i).h + 2 * p.u, caras: gente.map((q, i) => q && cajaDeCara(q, siguen.has(i))), vedas: ave ? [cajaDeCabezaDelAve(ave), p.contador] : [p.contador],
      ficha: (i) => {
        const q = gente[i];
        if (!q) return null;
        const { w, h } = mide(i);
        return { x: q.x - w / 2, y: q.y - h, w, h };
      },
    };
  };
}

/** Lo que se lee ahora de la lista del principio, y de qué hora a qué hora. */
export interface RatoDeLista {
  readonly van: readonly Anotada[];
  readonly desde: number;
  readonly hasta: number;
}
/** La lista del principio: qué nombres se leen a cada hora, y cómo se la va armando antes de que haga falta. */
export interface ListaDelPrincipio {
  readonly en: (t: number) => RatoDeLista | null;
  /** Un paso corto de lo que falta armar. Se llama en cada cuadro. */
  readonly adelanta: () => void;
}
/**
 * Los nombres de la lista del principio, tanda por tanda. Si con todos juntos no se ve de quién es alguno, en una pantalla parada la tanda se parte en
 * dos ratos. La primera se adelanta un poco para que cada nombre se llegue a leer, y nada de lo que pasa después se corre. Cada rato se acomoda una sola vez, así no titila, y con la escena de su mitad: en el primero la cámara todavía
 * está llegando, y no puede depender de cuál fue el primer cuadro que se dibujó.
 */
export function listaDeLaNoche(d: Datos, noche: Noche, medida: MideFicha, p: PantallaDeNombres): ListaDelPrincipio {
  const mide = unaVez(medida), deLaSala = salaDe(d, noche, mide, p), tandas = Math.max(1, Math.ceil(d.n / POR_TANDA)), dura = (d.tLista1 - d.tLista0) / tandas, hechas: RatoDeLista[][] = [];
  const sala = (t: number): Omit<Turno, "vivos"> => {
    const esta = deLaSala(t);
    return { ...esta, vedas: [...esta.vedas, { x: 0, y: 0, w: p.w, h: p.techo }] };
  };
  function* armar(): DeAPasos<void> {
    for (const [k, i] of d.orden.entries()) {
      mide(i);
      if (k % 3 === 2) yield;
    }
    for (let k = 0; k < tandas; k++) {
      const desde = d.tLista0 + k * dura, medio = desde + dura / 2, todos = tandaDeLista(d, medio), junta = sala(medio), juntos = yield* acomodar(todos, junta);
      if (juntos.claro || p.w >= p.h || todos.length < 2) {
        hechas.push([{ van: juntos.van, desde, hasta: desde + dura }]);
        continue;
      }
      // Uno sí y uno no, de atrás para adelante: en cada rato unos van arriba de la gente y otros a sus pies.
      const cabeza = (i: number): number => {
        const f = junta.ficha(i);
        return f ? f.y + f.h : 0;
      };
      todos.sort((a, b) => cabeza(a) - cabeza(b) || a - b);
      const ratos: RatoDeLista[] = [], empieza = desde - (k ? 0 : SE_ADELANTA), cada = (desde + dura - empieza) / 2;
      for (const mitad of [0, 1]) {
        const { van } = yield* acomodar(todos.filter((_, j) => j % 2 === mitad), sala(empieza + (mitad + 0.5) * cada));
        ratos.push({ van, desde: empieza + mitad * cada, hasta: empieza + (mitad + 1) * cada });
      }
      hechas.push(ratos);
    }
  }
  const pasos = armar();
  return {
    en: (t) => {
      if (t < d.tLista0 - SE_ADELANTA || t >= d.tLista1) return null;
      const cual = Math.min(tandas - 1, Math.max(0, Math.floor((t - d.tLista0) / dura)));
      while (!hechas[cual] && !pasos.next().done);
      const ratos = hechas[cual] ?? [], rato = ratos.at(-1), antes = ratos[0];
      return rato && t >= rato.desde ? rato : antes && t >= antes.desde ? antes : null;
    },
    adelanta: () => void pasos.next(),
  };
}

/** Los turnos de esta noche en esta pantalla. */
export function turnosDeLaNoche(d: Datos, noche: Noche, mide: MideFicha, p: PantallaDeNombres): TurnosDeNombres {
  const sala = salaDe(d, noche, unaVez(mide), p);
  return new TurnosDeNombres(Math.floor((d.ciclos[0] as Ciclo).t0 / DURA_TURNO), p.tope, (turno) => {
    const t = turno * DURA_TURNO, siguen = new Set(enPieEn(d, t));
    // Mientras alguien se duerme se lee su nombre y ninguno más: ese turno no le toca a nadie, si no se llegaría a leer medio segundo.
    const seLee = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].filter((u) => !salidaEn(d, t + u)).length / 10, vivos = seLee >= 0.5 ? [...siguen] : [];
    return { vivos, ...sala(t) };
  });
}
