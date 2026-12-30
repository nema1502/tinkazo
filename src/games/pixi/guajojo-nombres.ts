import { amanecerPorPartes, cabezasEn, entradaVacia, type Amanecer, type EnLaPantalla, type Noche } from "../tres/guajojo-3d-mapa";
import { cuantosSeNombran } from "../nombres";
import { aLoAncho, montadas as encima, type Lados } from "./encuadre";
import { llenarEntrada } from "./guajojo-entrada";
import { pasaPor, puntaDe, seCruzan, type Punta } from "./guajojo-fichas";
import { POR_TANDA, T_AMANECER, enPieEn, tandaDeLista, xDe, type Ciclo, type Datos } from "./guajojo-plan";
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
  /** Lo que conviene no tapar, si hay otro lugar, y cuánto pesa taparlo entero. */
  readonly leves?: readonly (readonly [caja: Recuadro, peso: number])[];
  readonly ancho: number;
  /** Lo que tapa la muesca a cada costado. */
  readonly lados?: Lados | undefined;
  /** Hasta dónde se puede subir en la lista del principio y al amanecer, y hasta dónde bajar. */
  readonly techo?: number;
  readonly piso: number;
  /** Los renglones donde pueden ir, de arriba abajo, si son los mismos para todos: con muchos nombres entran más que con cada uno a su altura. */
  readonly renglones?: readonly number[];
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
function dondeMenosTapa(i: number, f: Recuadro, renglones: readonly number[], { caras, vedas, ancho, lados, piso }: Omit<Turno, "vivos">, puestas: readonly Puesto[]): { r: Recuadro; tapa: number } {
  let mejor = { r: f, tapa: Infinity };
  for (const baja of renglones) for (const c of CORRE) {
    if (mejor.tapa === 0 || (baja > 0 && f.y + baja + f.h > piso)) break;
    const r = { ...f, x: aLoAncho(f.x + c * f.w, f.w, ancho, 0, lados), y: f.y + baja };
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
  /** Si va con el nombre y la inicial: con el apellido entero no entraban bien todos. */
  readonly corto?: boolean;
}
/** Lo peor que puede quedar un nombre para que se vea de quién es: ni sobre otra persona ni sobre otro nombre, y no muy lejos de su dueño. */
const CLARO = 3;
/** Hasta cuántos medios renglones sube un nombre de la lista desde la cabeza de su dueño, más si es más alto, y hasta cuántos baja desde sus pies. */
const SUBE = 14, BAJA = 2;
/** Cuánto se corre un nombre de la lista hacia un costado, en lo que mide de ancho: sobre el agua entran dos por renglón. */
const CORRE_LEJOS = [...CORRE, -0.6, 0.6, -0.85, 0.85] as const;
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
/** Los nombres ya en su lugar, si de todos se ve de quién es, y cuánto pesa todo junto: menos es mejor. */
interface Acomodo {
  readonly van: Anotada[];
  readonly claro: boolean;
  readonly pesa: number;
}
/** En una pantalla parada, cuánto antes puede empezar la lista, en segundos, mientras la cámara termina de llegar: así hay tiempo de leer cada nombre. */
const SE_ADELANTA = 1.1;
/** Lo menos que se lee cada nombre de la lista, en segundos. */
const SE_LEE_UNO = 1;
/** Las maneras de repartir a la gente en ratos que se prueban, por cuánto se corre cada fila hacia el costado: queda la que deja los nombres más cerca y menos puntas enredadas. */
const REPARTOS = [0, 1, 2, 3] as const;
/** Una cuenta larga que se hace de a pasos cortos. Hecha de golpe, en un celular flojo el juego se trababa un instante. */
type DeAPasos<T> = Generator<undefined, T, undefined>;
/** Cuánto de cada cuadro se le da a una de esas cuentas, en milisegundos: un cuadro entero son 16, o 33 en un equipo flojo. */
export const POR_CUADRO = 4;
/** Avanza la cuenta lo que entra en un cuadro. Nunca la termina de golpe, aunque falte mucho. */
function unRato(cuenta: DeAPasos<unknown>, reloj: () => number): void {
  const desde = reloj();
  while (!cuenta.next().done && reloj() - desde < POR_CUADRO);
}
function deUnaVez<T>(cuenta: DeAPasos<T>): T {
  for (;;) {
    const paso = cuenta.next();
    if (paso.done) return paso.value;
  }
}
/**
 * Cuánto pesa tapar lo que no se tapa, que una punta le pase por encima, que pase por atrás de otro nombre y que dos puntas se crucen, y hasta con
 * cuántos nombres se los acomoda también de a dos. Al amanecer, con diez premios, la cuenta de a dos tardaba treinta veces más y los nombres no quedaban mejor. Ahí, hasta `pares` vueltas, se sacan
 * dos, si alguna de sus puntas se enreda, y se los vuelve a poner, primero uno y después el otro: cuesta mucho menos, y casi ninguna punta queda cruzada.
 * `lejos`: cuánto pesa de más cada renglón que un nombre se aleja de su dueño después de `CERCA`. `ajena`: que la punta termine sobre otra persona que
 * está adelante y tapa los pies del dueño, porque el nombre parece de ella. `mismo`: que dos puntas terminen en el mismo lugar.
 */
interface Como {
  readonly veda: number;
  readonly pasa: number;
  readonly atras: number;
  readonly cruce: number;
  readonly deADos: number;
  readonly pares: number;
  readonly lejos: number;
  readonly ajena: number;
  readonly mismo: number;
}
/** Hasta cuántos renglones de su dueño se sigue una punta de un vistazo. */
const CERCA = 2.5;
const DE_LA_LISTA: Como = { veda: 60, pasa: 0, atras: 12, cruce: 3, deADos: 4, pares: 0, lejos: 0, ajena: 0, mismo: 0 }, DE_A_RATOS: Como = { veda: 60, pasa: 10, atras: 12, cruce: 8, deADos: 8, pares: 0, lejos: 2, ajena: 0, mismo: 0 }, DEL_ALBA: Como = { veda: 240, pasa: 0, atras: 20, cruce: 24, deADos: 4, pares: 2, lejos: 0, ajena: 60, mismo: 20 };
/** De arriba de la cabeza a los pies de alguien parado. */
const deCuerpoEntero = (x: number, y: number, alto: number): Recuadro => ({ x: x - 0.2 * alto, y, w: 0.4 * alto, h: alto });
/** Si la punta que va a `dueno` termina sobre otra persona que está más adelante, y por eso la tapa. */
const terminaSobre = (va: Punta, dueno: { readonly y: number; readonly alto: number }, otra: Recuadro): boolean =>
  otra.y + otra.h > dueno.y + dueno.alto + 1 && va[2] > otra.x && va[2] < otra.x + otra.w && va[3] > otra.y && va[3] < otra.y + otra.h;
/** Desde cuántos renglones de distancia ya no se confunde adónde terminan dos puntas. */
const NO_SE_CONFUNDEN = 1.3;
/** Cuánto parecen señalar dos puntas a la misma persona, de 0 a 1: 1 si terminan en el mismo lugar. */
const terminanJuntas = (a: Punta, b: Punta, renglon: number): number => {
  const x = a[2] - b[2], y = a[3] - b[3], lejos = NO_SE_CONFUNDEN * renglon, cuanto = x * x + y * y;
  // Casi siempre están lejos: ahí no hace falta la cuenta larga.
  return cuanto < lejos * lejos ? 1 - Math.sqrt(cuanto) / lejos : 0;
};
function* acomodar(quienes: readonly number[], sala: Omit<Turno, "vivos">, { veda, pasa, atras, cruce, deADos, pares, lejos: pesaLejos, ajena, mismo } = DE_LA_LISTA): DeAPasos<Acomodo> {
  const { caras, vedas, ancho, lados, piso, renglon } = sala;
  type Lugar = { readonly r: Recuadro; readonly p: Punta | null; readonly v: number; /** Su punta termina sobre otra persona. */ readonly mal: boolean };
  /** Del cuello a los pies de cada quien. Un nombre puesto ahí parece de esa persona. */
  const cuerpos = caras.map((o, j): Recuadro | null => {
    const f = o && sala.ficha(j), alto = f ? sala.alPie(j) - f.h : 0;
    return f && { x: f.x + f.w / 2 - 0.2 * alto, y: f.y + f.h + 0.54 * alto, w: 0.4 * alto, h: 0.46 * alto };
  });
  // Con miles de personas casi todas duermen y no tienen una cara que cuidar: no se las recorre en cada lugar.
  const vecinos = caras.flatMap((o, j) => (o ? [{ o, j, c: cuerpos[j] ?? null }] : []));
  const enteros = ajena ? vecinos.flatMap(({ j }) => { const f = sala.ficha(j); return f ? [{ j, c: deCuerpoEntero(f.x + f.w / 2, f.y + f.h, sala.alPie(j) - f.h) }] : []; }) : [];
  const suyos: { readonly i: number; readonly f: Recuadro; readonly lugares: readonly Lugar[] }[] = [];
  for (const i of quienes) {
    const f = sala.ficha(i);
    if (!f) continue;
    const dueno = { x: f.x + f.w / 2, y: f.y + f.h, alto: sala.alPie(i) - f.h }, lugares: Lugar[] = [];
    for (const baja of sala.renglones?.map((y) => y - f.y) ?? [...Array.from({ length: Math.ceil((SUBE * f.h) / renglon) + 1 }, (_, k) => -0.55 * k * renglon), ...Array.from({ length: BAJA + 1 }, (_, k) => sala.alPie(i) + 0.55 * k * renglon)]) {
      yield;
      const equis = CORRE_LEJOS.map((c) => aLoAncho(f.x + c * f.w, f.w, ancho, AL_BORDE * renglon, lados)), y = f.y + baja, x0 = Math.min(...equis), x1 = Math.max(...equis) + f.w;
      // Con miles de personas, mirar a todas las que duermen en cada lugar tardaba: importan las que caen en este renglón.
      const cerca = (sala.leves ?? []).filter(([o]) => o.y < y + f.h && o.y + o.h > y && o.x < x1 && o.x + o.w > x0);
      for (const [k, c] of CORRE_LEJOS.entries()) {
        const r = { ...f, x: equis[k]!, y };
        if (r.y < (sala.techo ?? 0) || (baja > 0 && r.y + r.h > piso)) continue;
        const p = puntaDe(r, dueno), largo = Math.hypot(p[2] - p[0], p[3] - p[1]), con = largo > SE_SEPARA * renglon ? p : null;
        const lejos = largo / renglon;
        let v = 0.3 * lejos + 0.06 * lejos * lejos + pesaLejos * Math.max(0, lejos - CERCA) + 0.3 * Math.abs(c);
        for (const { o, j, c: cuerpo } of vecinos) {
          if (j === i) continue;
          // Sus pies están justo detrás de la cabeza de otra persona: desde ahí abajo el nombre señala a esa.
          if (baja > 0 && encima({ x: p[2] - 1, y: p[3] - 1, w: 2, h: 2 }, { x: o.x - 0.25 * o.w, y: o.y - 0.8 * o.h, w: 1.5 * o.w, h: 1.8 * o.h }) > 0) v += 8;
          const roce = encima(r, o) / (o.w * o.h), enSuCuerpo = cuerpo ? encima(r, cuerpo) / (cuerpo.w * cuerpo.h) : 0;
          v += (enSuCuerpo > ROCE ? 4 + 6 * enSuCuerpo : 0) + (roce > ROCE ? 8 + 30 * roce : 0) + (con && pasaPor(con, o) ? 1 : 0);
        }
        const mal = enteros.some(({ j, c: o }) => j !== i && terminaSobre(p, dueno, o));
        if (mal) v += ajena;
        for (const o of vedas) v += veda * (encima(r, o) / (r.w * r.h)) + (pasa && con && pasaPor(con, o) ? pasa : 0);
        for (const [o, peso] of cerca) v += (peso * encima(r, o)) / (o.w * o.h);
        lugares.push({ r, p: con, v, mal });
      }
    }
    // Del que mejor queda solo al peor: en cuanto uno ya no puede ganar, los que siguen tampoco.
    suyos.push({ i, f, lugares: lugares.sort((a, b) => a.v - b.v) });
    yield;
  }
  const aire = ENTRE_DOS * renglon, conAire = (r: Recuadro): Recuadro => ({ x: r.x - aire, y: r.y - aire, w: r.w + 2 * aire, h: r.h + 2 * aire });
  const juntos = (a: Lugar, b: Lugar): number => (encima(conAire(a.r), b.r) > 0 ? 9999 : 0) + (a.p && pasaPor(a.p, b.r) ? atras : 0) + (b.p && pasaPor(b.p, a.r) ? atras : 0) + (a.p && b.p && seCruzan(a.p, b.p) ? cruce : 0) + (mismo && a.p && b.p ? mismo * terminanJuntas(a.p, b.p, renglon) : 0);
  function* intento(orden: typeof suyos): DeAPasos<{ v: number; puestos: Map<number, Lugar> }> {
    const puestos = new Map<number, Lugar>();
    let total = 0;
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      total = 0;
      for (const { i, lugares } of orden) {
        yield;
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
  }
  // Quién se ubica primero cambia lo que les queda a los demás: se prueba desde cada lado y queda el que mejor sale.
  const deLado = [...suyos].sort((a, b) => a.f.x + a.f.w / 2 - b.f.x - b.f.w / 2 || a.i - b.i), deArriba = [...suyos].sort((a, b) => a.f.y - b.f.y || a.i - b.i);
  let mejor: { v: number; puestos: Map<number, Lugar> } | null = null;
  for (const orden of [deLado, [...deLado].reverse(), deArriba, [...deArriba].reverse()]) {
    const este = yield* intento(orden);
    if (!mejor || este.v < mejor.v - 1e-9) mejor = este;
  }
  const { puestos } = mejor!;
  // Con pocos, también de a dos: a veces uno solo no puede mejorar porque el otro ocupa su lugar. Con más tarda y ya quedan bien.
  for (let vuelta = 0, mejora = suyos.length <= deADos; mejora && vuelta < 3; vuelta++) {
    mejora = false;
    for (const [m, a] of suyos.entries()) for (const b of suyos.slice(m + 1)) {
      const otros = suyos.flatMap(({ i }) => (i !== a.i && i !== b.i ? [puestos.get(i)!] : [])), con = (l: Lugar): number => otros.reduce((v, o) => v + juntos(l, o), l.v);
      const a0 = puestos.get(a.i), b0 = puestos.get(b.i), deB = b.lugares[0]?.v ?? 0;
      if (!a0 || !b0) continue;
      let menos = con(a0) + con(b0) + juntos(a0, b0) - 1e-6;
      for (const la of a.lugares) {
        if (la.v + deB >= menos) break;
        yield;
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
  const seEnreda = (i: number, l: Lugar): boolean => l.mal || (l.p !== null && [...puestos].some(([j, o]) => j !== i && (pasaPor(l.p!, o.r) || (o.p !== null && (seCruzan(l.p!, o.p) || (mismo > 0 && terminanJuntas(l.p!, o.p, renglon) > 0.5))))));
  for (let vuelta = 0, mejora = suyos.length > deADos; mejora && vuelta < pares; vuelta++) {
    mejora = false;
    for (const [m, a] of suyos.entries()) for (const b of suyos.slice(m + 1)) {
      const a0 = puestos.get(a.i), b0 = puestos.get(b.i);
      if (!a0 || !b0 || !(seEnreda(a.i, a0) || seEnreda(b.i, b0))) continue;
      const otros = suyos.flatMap(({ i }) => { const l = i !== a.i && i !== b.i && puestos.get(i); return l ? [l] : []; });
      /** Su mejor lugar entre esos, y cuánto pesa. */
      const elige = (lugares: readonly Lugar[], entre: readonly Lugar[]): { l: Lugar; v: number } => {
        let l = lugares[0]!, menos = Infinity;
        for (const c of lugares) {
          let v = c.v;
          if (v >= menos) break;
          for (const o of entre) if (v < menos) v += juntos(c, o);
          if (v < menos) [l, menos] = [c, v];
        }
        return { l, v: menos };
      };
      let menos = elige([a0], otros).v + elige([b0], [...otros, a0]).v - 1e-6;
      for (const [uno, otro] of [[a, b], [b, a]] as const) {
        yield;
        const x = elige(uno.lugares, otros), y = elige(otro.lugares, [...otros, x.l]);
        if (x.v + y.v >= menos) continue;
        [menos, mejora] = [x.v + y.v, true];
        puestos.set(uno.i, x.l).set(otro.i, y.l);
      }
    }
  }
  const pesa = [...puestos].reduce((v, [i, l]) => [...puestos].reduce((w, [j, o]) => (j < i ? w + juntos(l, o) : w), v + l.v), 0);
  const claro = [...puestos].every(([i, l]) => [...puestos].reduce((v, [j, o]) => (j === i ? v : v + juntos(l, o)), l.v) <= CLARO);
  const van = deLado.flatMap(({ i, f }, marca) => {
    const l = puestos.get(i);
    return l ? [{ i, corre: l.r.x - f.x, baja: l.r.y - f.y, x: l.r.x + f.w / 2, y: l.r.y + f.h, punta: l.p !== null, marca }] : [];
  });
  return { van, claro, pesa };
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

/**
 * Cuánto mide la ficha de cada quien, en píxeles, como la dibuja el estadio: un nombre largo va en dos o tres renglones, y su ficha es más alta.
 * `corto`: la que lleva el nombre y la inicial.
 */
export type MideFicha = (i: number, corto?: boolean) => { readonly w: number; readonly h: number };
/** Las fichas de una pantalla no cambian de tamaño: se miden una sola vez. */
const unaVez = (mide: MideFicha): MideFicha => {
  const medidas = new Map<number, ReturnType<MideFicha>>();
  return (i, corto = false) => {
    const cual = corto ? -1 - i : i, m = medidas.get(cual) ?? mide(i, corto);
    medidas.set(cual, m);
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
  /** Lo que tapa la muesca a cada costado: ahí el estadio correría el nombre, sin su borde ni su punta. */
  readonly lados?: Lados;
  /** Lo que va a ocupar el cartel de quienes ganan, que entra con el golpe por delante de los nombres. */
  readonly cartel?: Recuadro;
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
      ancho: p.w, lados: p.lados, piso: p.piso, renglon: UN_RENGLON * p.u, alPie: (i) => (gente[i]?.alto ?? 0) + mide(i).h + 2 * p.u, caras: gente.map((q, i) => q && cajaDeCara(q, siguen.has(i))), vedas: ave ? [cajaDeCabezaDelAve(ave), p.contador] : [p.contador],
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
  /** Lo que se lee a esa hora, o null si no se lee ninguno o todavía no se terminó de armar: acá no se calcula nada. Mientras es null van los de `leToca`. */
  readonly en: (t: number) => RatoDeLista | null;
  /** A quiénes les toca a esa hora, tengan ya su lugar o no: mientras no lo tienen, su nombre va sobre su cabeza. */
  readonly leToca: (t: number) => readonly number[];
  /** Si la lista ya empezó repartida en ratos, a quién le toca en cada uno. Si se gira la pantalla, la que sigue conserva ese reparto. */
  readonly reparto: () => Reparto | null;
  /** Arma un poco de lo que falta. Se llama en cada cuadro. */
  readonly adelanta: (reloj?: () => number) => void;
}
/** Quiénes van en cada rato de la lista, y de qué hora a qué hora. */
export type Reparto = readonly { readonly quienes: readonly number[]; readonly desde: number; readonly hasta: number }[];
const elReloj = (): number => performance.now();
/**
 * Los nombres de la lista del principio, un rato detrás de otro. En una pantalla acostada, cada tanda es un rato. En una parada entran menos a lo ancho:
 * la gente se reparte en más ratos, tantos como entren con un segundo o más para cada nombre. Para eso la lista empieza un poco antes, y nada de lo
 * que pasa después se corre. Ahí van con el nombre y la inicial: con el apellido entero casi ocupaban el ancho, y las puntas pasaban por atrás de
 * otros nombres. Con una sola tanda se parte solo si con todos juntos no se ve de quién es alguno. Cada rato se acomoda una sola vez, así
 * no titila, y con la escena de su mitad: en el primero la cámara todavía está llegando, y no puede depender de cuál fue el primer cuadro que se dibujó.
 *
 * Los ratos salen todos o ninguno. Si la lista ya empezó y no están, porque el equipo es flojo, siguen las tandas de siempre: mezclados, a alguien no le
 * tocaba en ninguno de los dos. Y si ya iba en ratos y cambió la pantalla, sigue con los mismos (`venia`): cada quien en el suyo, con su lugar nuevo.
 */
export function listaDeLaNoche(d: Datos, noche: Noche, medida: MideFicha, p: PantallaDeNombres, venia: Reparto | null = null): ListaDelPrincipio {
  const mide = unaVez(medida), deLaSala = salaDe(d, noche, mide, p), conInicial = salaDe(d, noche, (i) => mide(i, true), p), tandas = Math.max(1, Math.ceil(d.n / POR_TANDA)), dura = (d.tLista1 - d.tLista0) / tandas, hechos: RatoDeLista[] = [];
  const empieza = d.tLista0 - SE_ADELANTA;
  let empezo = venia !== null, ahora = empieza, reparto = venia;
  const sala = (t: number, corto = false): Omit<Turno, "vivos"> => ({ ...(corto ? conInicial : deLaSala)(t), techo: p.techo });
  function* armar(): DeAPasos<void> {
    if (venia) {
      for (const { quienes, desde, hasta } of venia) {
        // Los que ya pasaron no se arman: se llega antes al que se está leyendo.
        if (hasta <= ahora) continue;
        for (const i of quienes) {
          mide(i, true);
          yield;
        }
        const { van } = yield* acomodar(quienes, sala((desde + hasta) / 2, true), DE_A_RATOS);
        hechos.push({ van: van.map((q) => ({ ...q, corto: true })), desde, hasta });
      }
      return;
    }
    for (const i of d.orden) {
      mide(i);
      yield;
    }
    const parada = p.w < p.h;
    if (!parada || tandas === 1) for (let k = 0; k < tandas; k++) {
      const desde = d.tLista0 + k * dura, medio = desde + dura / 2, todos = tandaDeLista(d, medio), { van, claro } = yield* acomodar(todos, sala(medio));
      if (parada && !claro && todos.length > 1) break;
      hechos.push({ van, desde, hasta: desde + dura });
    }
    if (hechos.length || !d.orden.length) return;
    // De atrás para adelante y salteados: en cada rato unos van arriba de la gente y otros a sus pies.
    const ratos = Math.floor((d.tLista1 - empieza) / SE_LEE_UNO + 1e-9), cada = (d.tLista1 - empieza) / ratos, junta = sala(d.tLista0), cabeza = (i: number): number => {
      const f = junta.ficha(i);
      return f ? f.y + f.h : 0;
    };
    for (const i of d.orden) {
      mide(i, true);
      yield;
    }
    const fila = [...d.orden].sort((a, b) => cabeza(a) - cabeza(b) || a - b), alLado = (i: number): number => junta.ficha(i)?.x ?? 0;
    let menos = Infinity;
    for (const salto of REPARTOS) {
      if (salto > ratos) return;
      const enRatos: RatoDeLista[] = [];
      // Quienes están a la misma altura van a ratos distintos. Con salto, además, de costado a costado: así los de un rato quedan lejos entre sí.
      const suRato = new Map(fila.map((i, j) => [i, j % ratos]));
      if (salto) for (let f = 0; f * ratos < fila.length; f++) fila.slice(f * ratos, (f + 1) * ratos).sort((a, b) => alLado(a) - alLado(b) || a - b).forEach((i, m) => suRato.set(i, (m + f * salto) % ratos));
      let pesan = 0;
      for (let k = 0; k < ratos; k++) {
        if (empezo) return;
        const { van, pesa } = yield* acomodar(fila.filter((i) => suRato.get(i) === k), sala(empieza + (k + 0.5) * cada, true), DE_A_RATOS);
        pesan += pesa;
        enRatos.push({ van: van.map((q) => ({ ...q, corto: true })), desde: empieza + k * cada, hasta: k === ratos - 1 ? d.tLista1 : empieza + (k + 1) * cada });
      }
      // El primero queda listo enseguida. Los demás lo mejoran si sobra tiempo: con la lista empezada ya no se cambia nada.
      if (empezo) return;
      if (pesan >= menos) continue;
      menos = pesan;
      hechos.splice(0, hechos.length, ...enRatos);
      reparto = enRatos.map(({ van, desde, hasta }) => ({ quienes: van.map((q) => q.i), desde, hasta }));
    }
  }
  const pasos = armar();
  const en = (t: number): RatoDeLista | null => {
    ahora = t;
    empezo ||= t >= empieza;
    return hechos.find((r) => t >= r.desde && t < r.hasta) ?? null;
  };
  const leToca = (t: number): readonly number[] => (reparto ? reparto.find((r) => t >= r.desde && t < r.hasta)?.quienes ?? [] : tandaDeLista(d, t));
  return { en, leToca, reparto: () => (empezo ? reparto : null), adelanta: (reloj = elReloj) => unRato(pasos, reloj) };
}

/** Con más de cuántos premios los nombres del amanecer van acomodados: apilados llegaban a los ojos del ave. Y a cuántas personas se les lee, como mucho. */
export const POCOS_PREMIOS = 3;
const AL_AMANECER = 10;
/** Cuánto del amanecer se espera por los lugares, en segundos. Es un parpadeo: alcanza cuando se giró la pantalla o se tocó Saltar. */
const SE_ESPERA = 0.25;
/** De los primeros premios, el nombre está siempre desde el golpe, aunque ganen más personas que las que se leen. */
export const PRIMEROS = 3;
/** Dónde queda la pluma de oro de quien la recibió, en lo que mide su dueño y desde su coronilla. */
const cajaDePluma = (q: EnLaPantalla, alto = 0.6): Recuadro => ({ x: q.x - 0.14 * q.alto, y: q.y - alto * q.alto, w: 0.34 * q.alto, h: (alto + 0.12) * q.alto });
/** Cuánto de una pluma o de los ojos del ave puede quedar debajo de un nombre. */
const SOBRA = 0.2;
/** Para quien no tiene un lugar limpio, cuánto pesa taparle los ojos al ave, la cara a alguien que gana o quedar sobre el contador, contra taparle a alguien su pluma. Y que su punta termine sobre otra persona. */
const PESAN_LOS_OJOS = 3, PESA_UNA_CARA = 25, PESA_EL_CONTADOR = 9, PESA_OTRA_PERSONA = 2;
/**
 * Y desde cuántos renglones de punta cada uno más pesa como taparle a alguien su pluma: buscaba el hueco más limpio de toda la pantalla, y en un celular
 * un nombre quedaba solo en el cielo, con una punta de media escena que parecía un poste.
 */
const PUNTA_LARGA = 5.5, PESA_LA_PUNTA = 1;
/** Cuánto pesa quedar donde va a entrar el cartel: para los que se acomodan juntos, y para quien no tiene un lugar limpio. */
const PESA_EL_CARTEL = 5, PESA_EL_CARTEL_SUELTO = 1;
/** Cuánto de un nombre puede tapar el cartel, o rozar el del primer premio, para que se siga leyendo después del golpe. */
const SE_LEE_IGUAL = 0.12;
/**
 * Desde el golpe, hasta cuántos renglones de su dueño busca lugar un nombre que el cartel no dice, y cuántos renglones más lejos vale la pena para que
 * su punta no se enrede. A quien ya se lo leía se le guarda el nombre aunque se enrede, y uno nuevo sale solo si no. Encima de otra persona que gana, ninguno.
 */
const NO_MAS_LEJOS = 5, SI_YA_SE_LEIA = 4, SI_ES_NUEVO = Infinity;
/** Cuánto se corre hacia un costado uno de esos nombres, en lo que mide de ancho. */
const A_LOS_COSTADOS = Array.from({ length: 13 }, (_, k) => (k - 6) / 4);
/** Cuántos renglones sube el que, sin un lugar limpio, queda sobre su cabeza. */
const APENAS_ARRIBA = [0, 0.3, 0.6, 1, 1.4] as const;
/** Cuántos renglones de nombres van arriba de las plumas, como mucho: más arriba quedan lejos de su dueño. */
const ARRIBA_DE_LAS_PLUMAS = 4;
/** Los ojos del ave mientras vuela. */
export const cajaDeOjosDelAve = (q: EnLaPantalla): Recuadro => ({ x: q.x - 0.6 * q.alto, y: q.y + 0.08 * q.alto, w: 1.2 * q.alto, h: 0.54 * q.alto });
/**
 * Dónde va, desde el golpe, el nombre de quien tiene el primer premio: sobre su cabeza en la hoja del medio, o un poco más abajo si ahí llega el
 * cartel, sin taparle la cara. Si el cartel baja más, a sus pies. `w` y `h` son los del nombre más grande que se lee: así el hueco no dice de quién es.
 */
export function sitioDelMedio(q: EnLaPantalla, { w, h }: { readonly w: number; readonly h: number }, p: PantallaDeNombres): Recuadro {
  const cara = cajaDeCara(q, true), x = aLoAncho(q.x - w / 2, w, p.w, 0, p.lados), abajo = p.cartel ? p.cartel.y + p.cartel.h : 0, y = Math.max(q.y - h, Math.min(abajo, cara.y + ROCE * cara.h - h));
  const arriba = { x, y, w, h }, alPie = { ...arriba, y: q.y + q.alto };
  return p.cartel && encima(arriba, p.cartel) > SE_LEE_IGUAL * w * h && alPie.y + h <= p.piso ? alPie : arriba;
}
/** Los nombres de cuando amanece con varios premios. */
export interface NombresDelAmanecer {
  /** Null mientras no se terminó de armar. */
  readonly van: () => readonly Anotada[] | null;
  /** Los que se leen a esa hora del amanecer. Si no estaban a tiempo, null hasta el final: van sobre su cabeza, y ninguno se muda delante de quien lo lee. */
  readonly en: (t: number) => readonly Anotada[] | null;
  /**
   * Los que salen recién con el golpe, porque antes dirían quiénes son: el segundo y el tercer premio, si no estaban entre esos, y del cuarto al décimo
   * los que tengan un lugar limpio cerca. Con tantos premios el cartel nombra solo a tres.
   */
  readonly primeros: () => readonly Anotada[];
  /** Los que el cartel taparía y tampoco nombra: con el golpe van a un lugar limpio cerca de su dueño. */
  readonly mudan: () => readonly Anotada[];
  /** Desde el golpe, el del primer premio: en la hoja del medio, adonde salta. */
  readonly delMedio: () => Anotada | null;
  /** Los que el cartel, o el nombre del primer premio, dejaría a medias y no tienen otro lugar: se van con el golpe. Hasta con diez premios los nombra el cartel. */
  readonly seVan: () => readonly number[];
  /** A quienes no les quedó ningún lugar, ni tapando algo: su nombre va sobre su cabeza, como con pocos premios. */
  readonly faltan: () => readonly number[];
  readonly adelanta: (reloj?: () => number) => void;
}
/**
 * Con más de tres premios, dónde va el nombre de cada quien desde que amanece: ninguno tapa una pluma de oro ni la cara de otra persona que gana, y
 * hasta el golpe tampoco los ojos del ave. El que no entra arriba de la gente va abajo, con su punta. Se eligen una sola vez, para donde va a
 * quedar cada quien, y ahí se quedan: con los lugares fijos en la pantalla ninguno se le acerca a otro. No dicen cuál premio le toca a cada uno.
 * Dejan libre el lugar del nombre que va a la hoja del medio y, si hay otro, el del cartel.
 *
 * Están todos: es justo cuando cada persona busca el suyo. Si con el apellido entero no entran, van todos con la inicial. Y si ni así alcanza, el
 * que falta va donde menos tape.
 */
export function nombresDelAmanecer(d: Datos, noche: Noche, medida: MideFicha, p: PantallaDeNombres): NombresDelAmanecer {
  const mide = unaVez(medida), ganan = [...d.enVela].sort((a, b) => a - b), t = d.tAmanecer0 + T_AMANECER - 0.01;
  let van: Anotada[] | null = null;
  const primeros: Anotada[] = [], mudan: Anotada[] = [];
  const faltan: number[] = [], seVan: number[] = [];
  let delMedio: Anotada | null = null;
  type Ubicada = { readonly q: Anotada; readonly r: Recuadro };
  type Donde = (q: Ubicada, otras: readonly Ubicada[], limpio?: number) => DeAPasos<Ubicada | null>;
  /** Un nombre que todavía no tiene lugar. */
  const suelto = (i: number, marca: number, corto: boolean): Ubicada => ({ q: { i, corre: 0, baja: 0, x: 0, y: 0, punta: true, marca, corto }, r: { x: 0, y: 0, ...mide(i, corto) } });
  const e = entradaVacia(d.n, [], [], d.ciclos.length);
  /** Los que quedan en un lugar limpio, y los que no tienen uno. */
  function* probar({ gente, aves, medio }: Amanecer, corto: boolean): DeAPasos<{ sitio: Recuadro | null; quedan: Ubicada[]; sobran: Ubicada[]; donde: Donde; enSuCabeza: (q: Ubicada, otras: readonly Ubicada[]) => Ubicada | null }> {
    const mideEl = (i: number): ReturnType<MideFicha> => mide(i, corto), van = ganan.slice(0, AL_AMANECER), gana = new Set(ganan), seLeen = new Set(van);
    // Pueden ganar cientos, y medir una ficha es dibujarla: se miden solo las que se leen. De las demás importa dónde está su persona.
    const tamano = (i: number): ReturnType<MideFicha> => (seLeen.has(i) ? mideEl(i) : { w: 0, h: 0 });
    for (const i of van) {
      mideEl(i);
      yield;
    }
    // Con más de diez premios el primero puede no estar entre esos.
    const ganadora = mideEl(d.ganador);
    yield;
    const sitio = medio && sitioDelMedio(medio, { w: Math.max(ganadora.w, ...van.map((i) => mideEl(i).w)), h: Math.max(ganadora.h, ...van.map((i) => mideEl(i).h)) }, p), suSitio = sitio ? [sitio] : [];
    const plumas = ganan.flatMap((i) => { const q = gente[i]; return q ? [cajaDePluma(q)] : []; }), ojos = aves.map(cajaDeOjosDelAve);
    const alto = Math.max(UN_RENGLON * p.u, ...van.map((i) => mideEl(i).h)), paso = alto + (ENTRE_DOS + 0.01) * UN_RENGLON * p.u, encimaDeTodos = Math.min(...plumas.map((o) => o.y)), pies = Math.max(...ganan.map((i) => { const q = gente[i]; return q ? q.y + q.alto : 0; }));
    const renglones = [...Array.from({ length: ARRIBA_DE_LAS_PLUMAS }, (_, k) => encimaDeTodos - (ARRIBA_DE_LAS_PLUMAS - k) * paso), ...Array.from({ length: Math.max(0, Math.floor((p.piso - pies) / paso)) }, (_, k) => pies + paso - alto + k * paso)];
    const sala: Omit<Turno, "vivos"> = {
      ancho: p.w, lados: p.lados, techo: p.techo, piso: p.piso, renglones, renglon: UN_RENGLON * p.u, alPie: (i) => (gente[i]?.alto ?? 0) + tamano(i).h + 2 * p.u,
      // Los ojos van también con las caras: ninguna punta les pasa por encima.
      caras: [...gente.map((q, i) => (q && gana.has(i) ? cajaDeCara(q, true) : null)), ...ojos, ...suSitio], vedas: [...plumas, ...ojos, p.contador, ...suSitio],
      leves: [...gente.flatMap((q, i) => (q && !gana.has(i) ? [[cajaDeCara(q, false), 1.5] as const] : [])), ...(medio ? [[cajaDePluma(medio, 0.85), 10] as const] : []), ...(p.cartel ? [[p.cartel, (PESA_EL_CARTEL * p.cartel.w * p.cartel.h) / (alto * Math.max(1, ...van.map((i) => mideEl(i).w)))] as const] : [])],
      ficha: (i) => {
        const q = gente[i];
        if (!q) return null;
        const { w, h } = tamano(i);
        return { x: q.x - w / 2, y: q.y - h, w, h };
      },
    };
    const { van: acomodados } = yield* acomodar(van, sala, DEL_ALBA);
    // Primero quedan los que menos tapan.
    const cuidadas = [...plumas, ...ojos], tapado = cuidadas.map(() => 0), quedan: Ubicada[] = [], sobran: Ubicada[] = [];
    const tapa = (r: Recuadro): number[] => cuidadas.map((o) => encima(r, o) / (o.w * o.h));
    for (const { q, r, cuanto } of acomodados.map((a) => { const q = corto ? { ...a, corto } : a, { w, h } = mideEl(q.i), r = { x: q.x - w / 2, y: q.y - h, w, h }; return { q, r, cuanto: tapa(r) }; }).sort((a, b) => Math.max(...a.cuanto) - Math.max(...b.cuanto) || a.q.i - b.q.i)) {
      if (encima(r, p.contador) > 0.1 * r.w * r.h || cuanto.some((v, k) => v + tapado[k]! > SOBRA) || quedan.some((o) => encima(o.r, r) > 0)) {
        sobran.push({ q, r });
        continue;
      }
      cuanto.forEach((v, k) => (tapado[k]! += v));
      quedan.push({ q, r });
    }
    // En una pantalla muy baja alguno puede quedar sin ningún renglón: también busca lugar.
    const conRenglon = new Set(acomodados.map((q) => q.i)), libres = van.map((_, k) => k).filter((k) => !acomodados.some((q) => q.marca === k));
    van.filter((i) => !conRenglon.has(i)).forEach((i, k) => sobran.push(suelto(i, libres[k]!, corto)));
    // También las de quienes ganan y no se nombran: con un nombre ajeno encima, parecía el suyo.
    const caras = ganan.flatMap((i) => { const o = gente[i]; return o ? [{ i, c: cajaDeCara(o, true) }] : []; });
    // Desde el golpe, quien tiene el primer premio está en la hoja del medio con su pluma.
    const enElMedio = medio ? [cajaDeCara(medio, true), cajaDePluma(medio, 0.85)] : [], prohibidas = [p.contador, ...suSitio, ...enElMedio, ...(p.cartel ? [p.cartel] : [])];
    /** De arriba de la cabeza a los pies de cada quien que gana: un nombre puesto ahí parece de esa persona, aunque su punta diga otra cosa. */
    const enteros = ganan.flatMap((i) => { const o = i === d.ganador ? medio : gente[i]; return o ? [{ i, c: { x: o.x - 0.25 * o.alto, y: o.y - 0.3 * o.alto, w: 0.5 * o.alto, h: 1.3 * o.alto } }] : []; });
    const parados = ganan.flatMap((i) => { const o = gente[i]; return o ? [{ i, c: deCuerpoEntero(o.x, o.y, o.alto) }] : []; });
    /** Si ahí se lo lee entero y no queda sobre otra persona que gana. */
    const noEsDeOtra = (i: number, c: Recuadro): boolean => prohibidas.every((o) => encima(c, o) === 0) && [...caras, ...enteros].every((o) => o.i === i || encima(c, o.c) <= ROCE * o.c.w * o.c.h);
    /** Si ahí no tapa nada que importe, para un nombre que sale con el golpe: más vale que no salga a que ensucie el final. */
    const esLimpio = (i: number, c: Recuadro): boolean => tapa(c).every((v) => v <= ROCE) && noEsDeOtra(i, c);
    /** El lugar libre donde menos tapa, de toda la pantalla. O con `limpio`, el más cercano donde no tapa nada, si hay: eso es lo que pesa que su punta se enrede. */
    function* donde({ q, r }: Ubicada, otras: readonly Ubicada[], limpio = 0): DeAPasos<Ubicada | null> {
      const g = gente[q.i], f = g ? { x: g.x - r.w / 2, y: g.y - r.h } : null, borde = AL_BORDE * sala.renglon, aire = ENTRE_DOS * sala.renglon;
      let mejor: Recuadro | null = null, menos = Infinity;
      if (!g || !f) return null;
      // Ni la de su dueño: con el nombre encima no se ve quién ganó.
      const suCara = cajaDeCara(g, true);
      const puntas = limpio ? otras.flatMap((o) => { const suyo = gente[o.q.i]; return suyo && o.q.punta ? [puntaDe(o.r, suyo)] : []; }) : [];
      const { izq, der } = p.lados ?? { izq: 0, der: 0 }, ancho = Math.max(0, p.w - izq - der - r.w - 2 * borde), equis = limpio ? A_LOS_COSTADOS.map((k) => aLoAncho(f.x + k * r.w, r.w, p.w, borde, p.lados)) : [0, 0.25, 0.5, 0.75, 1].map((k) => izq + borde + k * ancho);
      for (let y = p.techo; y + r.h <= p.piso; y += 0.25 * sala.renglon) for (const x of equis) {
        const c = { ...r, x, y };
        if (otras.some((o) => encima({ x: c.x - aire, y: c.y - aire, w: c.w + 2 * aire, h: c.h + 2 * aire }, o.r) > 0)) continue;
        yield;
        if (limpio) {
          const va = puntaDe(c, g), lejos = Math.hypot(va[2] - va[0], va[3] - va[1]) / sala.renglon;
          if (lejos >= Math.min(menos, NO_MAS_LEJOS) || !esLimpio(q.i, c) || encima(c, suCara) > ROCE * suCara.w * suCara.h) continue;
          const enredos = otras.filter((o) => pasaPor(va, o.r)).length + puntas.filter((o) => pasaPor(o, c) || seCruzan(o, va)).length + (parados.some((o) => o.i !== q.i && terminaSobre(va, g, o.c)) ? 1 : 0), v = lejos + (enredos && enredos * limpio);
          if (v < menos) [menos, mejor] = [v, c];
          continue;
        }
        const va = puntaDe(c, g), pasada = Math.max(0, Math.hypot(va[2] - va[0], va[3] - va[1]) / sala.renglon - PUNTA_LARGA);
        const v = PESA_LA_PUNTA * pasada + tapa(c).reduce((s, x, j) => s + x * (j < plumas.length ? 1 : PESAN_LOS_OJOS), 0) + caras.reduce((s, o) => s + (PESA_UNA_CARA * encima(c, o.c)) / (o.c.w * o.c.h), 0) + (PESA_EL_CONTADOR * (encima(c, p.contador) + (sitio ? encima(c, sitio) : 0)) + PESA_EL_CARTEL_SUELTO * (p.cartel ? encima(c, p.cartel) : 0)) / (c.w * c.h) + (0.05 * Math.hypot(c.x - f.x, c.y - f.y)) / sala.renglon + (parados.some((o) => o.i !== q.i && terminaSobre(va, g, o.c)) ? PESA_OTRA_PERSONA : 0);
        if (v < menos) [menos, mejor] = [v, c];
      }
      return mejor && { r: mejor, q: { ...q, corre: mejor.x - f.x, baja: mejor.y - f.y, x: mejor.x + mejor.w / 2, y: mejor.y + mejor.h, punta: true } };
    }
    /** Pegado a su cabeza o apenas más arriba, si ahí se lee y no parece de otra persona. Puede tapar una pluma, y va donde menos la tape. */
    const enSuCabeza = ({ q, r }: Ubicada, otras: readonly Ubicada[]): Ubicada | null => {
      const g = gente[q.i], borde = AL_BORDE * sala.renglon, suPluma = ganan.filter((i) => gente[i]).indexOf(q.i);
      let mejor: Ubicada | null = null, menos = Infinity;
      if (g) for (const sube of APENAS_ARRIBA) for (const corre of CORRE) {
        const f = { x: g.x - r.w / 2, y: g.y - r.h }, c = { ...r, x: aLoAncho(f.x + corre * r.w, r.w, p.w, borde, p.lados), y: f.y - sube * sala.renglon }, tapan = tapa(c);
        const v = sube + Math.abs(corre) + 9 * tapan.reduce((s, x, k) => s + (k < plumas.length && k !== suPluma ? x : 0), 0);
        if (v >= menos || c.y < p.techo || c.y + c.h > p.piso || otras.some((o) => encima(c, o.r) > 0) || !noEsDeOtra(q.i, c) || tapan.slice(plumas.length).some((x) => x > SOBRA)) continue;
        [menos, mejor] = [v, { r: c, q: { ...q, corre: c.x - f.x, baja: c.y - f.y, x: c.x + c.w / 2, y: c.y + c.h, punta: seSepara(puntaDe(c, g), p.u) } }];
      }
      return mejor;
    };
    return { sitio, quedan, sobran, donde, enSuCabeza };
  }
  function* armar(): DeAPasos<void> {
    llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
    yield;
    const escena = yield* amanecerPorPartes(e, noche, p.w, p.h);
    let mejor = yield* probar(escena, false);
    // Quien gana se busca por su apellido. La inicial queda para cuando con el apellido alguien no tiene lugar.
    if (mejor.sobran.length) {
      const cortos = yield* probar(escena, true);
      if (cortos.sobran.length < mejor.sobran.length) mejor = cortos;
    }
    for (const q of mejor.sobran) {
      const va = yield* mejor.donde(q, mejor.quedan);
      if (va) mejor.quedan.push(va);
      else faltan.push(q.q.i);
    }
    const leidas = new Set(ganan.slice(0, AL_AMANECER)), todos = [...mejor.quedan], corto = todos[0]?.q.corto ?? false;
    for (const i of d.enVela.slice(1, PRIMEROS)) if (!leidas.has(i)) {
      const va = yield* mejor.donde(suelto(i, todos.length, corto), todos);
      if (!va) continue;
      todos.push(va);
      primeros.push(va.q);
    }
    const { sitio } = mejor;
    if (sitio) delMedio = { i: d.ganador, corre: 0, baja: 0, x: sitio.x + sitio.w / 2, y: sitio.y + sitio.h, punta: false, marca: todos.find(({ q }) => q.i === d.ganador)?.q.marca ?? todos.length, corto };
    for (const { q, r } of todos) if (q.i !== d.ganador && [p.cartel, sitio].some((o) => o && encima(r, o) > SE_LEE_IGUAL * r.w * r.h)) seVan.push(q.i);
    van = mejor.quedan.map(({ q }) => q);
    // Con más de diez premios el cartel nombra solo a tres. Los demás buscan un lugar limpio: primero los que el cartel taparía, y después, por su premio,
    // los que hasta el golpe no se leían. Los lugares del amanecer ya sirven: esto se termina mientras se los lee.
    const dichos = new Set(d.enVela.slice(0, cuantosSeNombran(d.enVela.length))), sinDecir = d.enVela.slice(0, AL_AMANECER).filter((i) => !dichos.has(i) && !todos.some(({ q }) => q.i === i));
    for (const [i, enredarse] of [...seVan.filter((j) => !dichos.has(j)).map((j) => [j, SI_YA_SE_LEIA] as const), ...sinDecir.map((j) => [j, SI_ES_NUEVO] as const)]) {
      const suyo = todos.findIndex(({ q }) => q.i === i), otras = todos.filter((_, j) => j !== suyo), este = todos[suyo] ?? suelto(i, todos.length, corto);
      // El cartel no lo dice: si no hay un lugar limpio cerca, sobre su cabeza.
      const va = (yield* mejor.donde(este, otras, enredarse)) ?? mejor.enSuCabeza(este, otras);
      yield;
      if (!va) continue;
      if (suyo < 0) {
        todos.push(va);
        primeros.push(va.q);
      } else {
        todos[suyo] = va;
        mudan.push(va.q);
        seVan.splice(seVan.indexOf(i), 1);
      }
    }
  }
  const pasos = armar();
  let amanecio: number | null = null, tarde = false;
  const en = (t: number): readonly Anotada[] | null => {
    amanecio ??= t;
    if (!van && t - amanecio > SE_ESPERA) tarde = true;
    return tarde ? null : van;
  };
  return { van: () => van, en, primeros: () => (van ? primeros : []), mudan: () => (van ? mudan : []), delMedio: () => (van ? delMedio : null), seVan: () => (van ? seVan : []), faltan: () => (van ? faltan : []), adelanta: (reloj = elReloj) => { if (!tarde) unRato(pasos, reloj); } };
}

/** El nombre de quien se acaba de dormir: su ficha, y la punta que va hasta esa persona. */
export interface DeQuienSale {
  readonly caja: Recuadro;
  readonly va: Punta;
}
/** Lo que sobresale la zeta de esa ficha, en lo que mide de alto: hacia arriba y hacia la derecha. */
const ZETA = { arriba: 0.42, lado: 0.2 } as const;
/**
 * Si un nombre del amanecer, o su punta, tapa el de quien se acaba de dormir. Es la salida que decide todo y todavía se está leyendo: el otro espera a
 * que se vaya, y recién ahí sale en su lugar.
 */
export const tapaAQuienSale = (caja: Recuadro, va: Punta | null, salen: readonly DeQuienSale[]): boolean =>
  salen.some(({ caja: o, va: suya }) => {
    const ficha = { x: o.x, y: o.y - ZETA.arriba * o.h, w: o.w + ZETA.lado * o.h, h: (1 + ZETA.arriba) * o.h };
    return encima(caja, ficha) > 0 || (va !== null && pasaPor(va, ficha)) || pasaPor(suya, caja);
  });

/**
 * De quiénes se ve el nombre al amanecer, en el orden en que se ponen. Mientras se busca su lugar (`van` es null, al tocar Saltar o si se giró la
 * pantalla) son los de siempre, sobre su cabeza: nunca quedan sin nombre. `primeros` son, desde el golpe, quienes tienen los primeros premios, que
 * están siempre. El primero de todos va a la hoja del medio: el suyo se pone último, donde no pise a otro. `faltan` son los que no tienen un lugar
 * propio: van sobre su cabeza.
 */
export const quienesAlAmanecer = (siempre: readonly number[], van: readonly Anotada[] | null, primeros: readonly number[], faltan: readonly number[] = []): number[] =>
  van ? [...new Set([...van.map((q) => q.i), ...faltan, ...primeros])].filter((i) => i !== primeros[0]).concat(primeros.slice(0, 1)) : [...siempre];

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
