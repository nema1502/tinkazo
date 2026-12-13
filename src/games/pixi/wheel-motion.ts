/**
 * Ruleta: cómo gira la rueda, en un módulo puro (sin Pixi ni DOM) para probarlo
 * en Node. No decide nada: el gajo que gana ya está fijado (`landing`, dentro
 * del gajo del ganador) y esto solo dice por dónde pasa la flecha a cada hora.
 *
 * Hasta el 21 de octubre de 2026 la rueda frenaba siempre igual: al empezar el
 * último tramo le quedaban unos seis gajos, y después de trabarse avanzaba uno
 * y medio, o uno justo después de la parada falsa. El auditor de delatores lo
 * medía: ganaba el gajo siguiente al último que nombraba el relator en 166 de
 * 200 semillas, y el nombrado en la parada falsa no ganaba nunca. Ahora sale de
 * la semilla, sin tocar quién gana:
 *
 * - cuánto le falta al empezar el último tramo (`L`, desde `T_CREEP`): un
 *   número cualquiera de gajos dentro de una vuelta entera de nombres, así el
 *   gajo que está bajo la flecha en ese momento no dice nada de cuál gana;
 * - cuánto avanza después de trabarse (`T_HOLD`): la mitad de las veces se
 *   queda en ese gajo, y si no pasa al siguiente o, más raro, al otro;
 * - en la parada falsa, si se queda en el gajo nombrado o se destraba y avanza
 *   uno o dos.
 *
 * Arranca y gira a fondo como siempre; frena, y desde `T_CREEP` se arrastra sin
 * cortes, cada vez más despacio, hasta trabarse del todo en `T_LOCK`. Con la
 * parada falsa se para en `T_HOLD`, queda quieta y después se destraba (o
 * tiembla y se queda). Lo que hace falta para que la flecha caiga justo donde
 * tiene que caer se agrega o se quita mientras gira a fondo, que es cuando no
 * se nota: así los tramos del final recorren exactamente lo que dice la semilla.
 * Antes la curva entera se estiraba o se encogía, y al trabarse en `T_HOLD` la
 * rueda casi paraba y volvía a acelerar para el empujón de la paleta.
 *
 * Desde el issue 424 los tramos se pueden pedir (`tiempos`): los de siempre
 * (`COMPLETO`, en segundos de juego) o los de un giro de lugar, cuando todos los
 * premios van en un solo show (`TIEMPOS_LUGAR` y `TIEMPOS_ULTIMO`, en segundos
 * reales). Los umbrales en gajos por segundo van en el reloj de cada giro. Y con
 * `evitar`, la rueda nunca amaga ni se traba en el gajo de quien ya ganó: lo que
 * avanza después se cuenta en gajos libres de otros (ni tomados ni de quien gana),
 * con las mismas probabilidades de siempre, y pasa por encima de los tomados. Así
 * la probabilidad de quedarse en el gajo trabado no depende de cuáles vecinos
 * están tomados (revisión de la rama, vuelta 1: bajar a cero cuando los dos de
 * al lado estaban tomados hacía ganar al trabado dos de cada tres veces). Si
 * para eso hace falta recorrer más, el último tramo suma vueltas enteras de
 * nombres (el gajo bajo la flecha al empezar el último tramo no cambia),
 * mientras el último tramo aguante lo medido (`aguantaElArrastre`).
 *
 * Si se queda o avanza se decide antes y como sin tomados, con el mismo azar:
 * cuántos están tomados no lo cambia nunca, y adónde avanza tampoco (el libre
 * que pidió el azar). Si avanza y ese libre no entra con el arrastre medido
 * (una racha larga de tomados detrás del trabado), avanza igual, con el
 * arrastre del caso raro (`forzado`): el último tramo suma vueltas enteras
 * hasta la forma de siempre, mientras sumar otra no lo haga arrancar más rápido
 * que a fondo. Si así no alcanza, porque sumar vueltas lo haría arrancar más
 * rápido que a fondo (el extremo, `extremo`), el último tramo va en dos partes
 * que se empalman en la traba (`enDosPartes`): hasta la traba frena apenas, y
 * recorre más antes de trabarse, y desde la traba frena con la forma de siempre
 * o una más suave al final. La forma nunca baja de `Q_MIN`. Hasta la revisión de
 * la rama (vuelta 3) se quedaba por falta de lugar, y con seis tomados seguidos
 * detrás del trabado el trabado ganaba siempre. Hasta la vuelta 5, en el
 * extremo la forma bajaba hasta 0,49 y la rueda frenaba en seco.
 *
 * Con la parada falsa pasa lo mismo después de destrabarse: con quien ya ganó,
 * el avance frena como el último tramo, con la forma de 1 en adelante (`entraElAvance`).
 * La parada se acorta si lo que se ve desde el señuelo lo pide, se quede o
 * avance, sin mover la hora en que el giro termina (`paradaParaLaVista`, y
 * `destraba` para quien cuenta el show). Si desde algún gajo encendido de la
 * rueda la vista no entraría ni con la parada más corta, ese giro no amaga
 * (`sinAmague`, `vistaMasLarga`): lo decide solo lo que ve la sala, igual para
 * todos los ganadores posibles. Sin nadie tomado, la parada falsa es la de
 * siempre, cuadro por cuadro.
 *
 * Lo que no se puede esconder: entre la traba y la parada final el tiempo es
 * fijo, así que la velocidad al trabarse crece con lo que falta recorrer
 * después. Un avance largo se traba más rápido que uno corto, y el que se
 * queda, más despacio que todos, como en el giro de siempre. Esconderlo
 * pediría trabarse en un tomado o mover la hora de la traba.
 *
 * Se acepta como algo propio del final de la ruleta (9 de diciembre de 2026,
 * docs/juegos.md, Varios premios): ya con un premio, trabada rápido el trabado
 * casi nunca gana. El caso forzado se traba más rápido todavía (en el Siguiente
 * premio, con medianas de entre seis y veinte gajos por segundo de juego según
 * la gente y qué está tomado, contra uno a cinco de un avance normal y menos de
 * medio gajo del que se queda: los rangos medidos, y sobre qué giros, están en
 * docs/juegos.md) y deja al relator sin ventana, pero no dice a quién gana más
 * que cualquier avance rápido.
 */
import { COMPLETO, LINEA_TRAS_UN_NOMBRE, NOMBRA_BAJO_DE, lineaTrasElAmague, nombraAlEntrar, type TiemposGiro } from "./wheel-beats";

/** Velocidad a fondo, en gajos por segundo. */
export const W0 = 38.4;
/** Lo mínimo que le falta a la rueda al empezar el último tramo, en gajos. */
export const L_MIN = 5;
/**
 * Lo más que le falta al empezar el último tramo sin nadie tomado: lo que le falta con veinticuatro gajos, para lo que
 * está medido el último tramo.
 */
export const L_TOPE = L_MIN + 24;
/**
 * Con `evitar`, lo que le falta puede crecer para pasar por encima de los tomados: en el caso de siempre, solo mientras
 * el último tramo aguante lo medido (`aguantaElArrastre`: arrancar a menos de 0,75 de la velocidad a fondo y dejar al
 * menos 1,2 s, en el reloj del giro, a menos de 2,5 gajos por segundo para nombrar); en el caso raro, sin arrancar nunca
 * más rápido que a fondo. Hasta la revisión de la rama (vuelta 2) crecía sin techo y el último tramo podía arrancar más
 * rápido que a fondo. Esto es solo un techo de cuentas: lo que puede avanzar después de trabarse (menos de una vuelta de
 * veinticuatro gajos) nunca lo toca.
 */
export const L_LIMITE = 200;
/** El último tramo que se arrastra `C` gajos en `D` segundos con la forma `q`: aguanta lo medido. */
export function aguantaElArrastre(q: number, C: number, D: number): boolean {
  const vc = ((q + 1) * C) / D;
  return vc < 0.75 * W0 && D * Math.min(1, NOMBRA_BAJO_DE / vc) ** (1 / q) >= 1.2;
}
/**
 * En el extremo del caso raro (`enDosPartes`), lo más rápido que va la rueda 0,2 s antes de pararse, en gajos por
 * segundo y en el reloj del giro. Un giro normal va a menos de 1,5; acá se pide menos, para que quede margen.
 */
const FIN_SUAVE = 1.2;
/** La forma del arrastre hasta la parada falsa: la velocidad baja como (1 - x) a esta potencia. */
const Q0 = 1.6;
/** Sin parada falsa, la forma del arrastre va entre estas dos: con 1 baja parejo; con 3,5, frena pronto y se arrastra mucho. */
const Q_MIN = 1;
const Q_MAX = 3.5;
/** En la parada falsa que se queda, la rueda tiembla apenas, sin salir del gajo. */
export const TIEMBLA = 0.06;
/**
 * Con quien ya ganó, después de la parada falsa la rueda se destraba de golpe y frena como el último tramo
 * (`entraElAvance`): la velocidad va como (1 - z)^q - (1 - z)^(q + SUELTA), que sube enseguida y baja con la forma `q`.
 * Más alto, arranca más de golpe.
 */
const SUELTA = 6;
/** Las formas que puede tomar ese avance: de 1 en adelante, de la más pareja a la que más se apoya al final. */
const FORMAS_DEL_AVANCE = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/**
 * Lo más corta que puede quedar la parada falsa con quien ya ganó: que la línea de que se movió salga con el movimiento y
 * a `lineaTrasElAmague` o más de la línea de la parada, que en los giros que nombran al entrar puede salir hasta
 * `LINEA_TRAS_UN_NOMBRE` después de trabarse. Nunca más que la de siempre. Es una hora fija: no dice nada de quién gana.
 * Vuelta 6 de la revisión: con 0,5 s también en los giros de lugar, dejaban de amagar 161 de 2.449 sustos de la cadena.
 */
export function paradaMinima(ti: Readonly<TiemposGiro>): number {
  return Math.min(ti.falsa, (nombraAlEntrar(ti) ? LINEA_TRAS_UN_NOMBRE : 0) + lineaTrasElAmague(ti));
}

/**
 * Con quien ya ganó, lo que se ve desde el señuelo de la parada falsa (el gajo `senuelo`): cuántos gajos hay hasta el más
 * lejano sin apagar que podría ser el del ganador con el señuelo como su primer o segundo gajo libre de otros, contados
 * como los cuenta `libre` (ni apagados ni de la persona de ese gajo). Así cubre siempre el avance de verdad, y como mira
 * solo lo que se ve (qué gajos están apagados y de quién es cada uno), da lo mismo se quede o avance. Un gajo de la misma
 * persona que el señuelo no cuenta como el del ganador: si el señuelo avanza, es de otra persona.
 */
export function vistaDesdeElSenuelo(segs: number, ciclo: number, senuelo: number, apagado: (gajo: number) => boolean): number {
  const persona = (g: number): number => ((g % ciclo) + ciclo) % ciclo;
  let lejos = 0;
  for (let i = 1; i < segs; i++) {
    const g = senuelo + i;
    if (apagado(g) || persona(g) === persona(senuelo)) continue;
    let otros = 0;
    for (let h = 1; h < i && otros <= 1; h++) if (!apagado(senuelo + h) && persona(senuelo + h) !== persona(g)) otros++;
    if (otros <= 1) lejos = i;
  }
  return lejos;
}

/**
 * Con quien ya ganó, lo más lejos que se ve desde cualquier gajo encendido de la rueda, contado como en
 * `vistaDesdeElSenuelo`. Cualquier gajo encendido puede ser el señuelo de algún ganador posible (el suyo, si se queda), y
 * los que avanzan amagan en gajos encendidos, así que esto cubre todos los señuelos de todos los ganadores. Sale solo de
 * lo que ve la sala (qué gajos están apagados y de quién es cada uno): es lo mismo gane quien gane. Cuesta poco: la rueda
 * tiene a lo sumo veinticuatro gajos, también con doscientas personas.
 */
export function vistaMasLarga(segs: number, ciclo: number, apagado: (gajo: number) => boolean): number {
  let lejos = 0;
  for (let s = 0; s < segs; s++) if (!apagado(s)) lejos = Math.max(lejos, vistaDesdeElSenuelo(segs, ciclo, s, apagado));
  return lejos;
}

export interface WheelMotion {
  /** Gajos recorridos desde el arranque hasta la hora `t`. */
  pos(t: number): number;
  /** Gajos por segundo a la hora `t`. */
  speed(t: number): number;
  /** Lo recorrido hasta trabarse del todo: `pos(T_LOCK)`. */
  total: number;
  /** Lo que le falta recorrer al empezar el último tramo (`T_CREEP`). */
  L: number;
  /** Lo que avanza después de `T_HOLD`. */
  despues: number;
  /** Cuántos gajos avanza después de `T_HOLD`: 0 si gana el gajo en que se trabó. */
  gajosDespues: number;
  /** En la parada falsa: si se queda en el gajo nombrado. */
  seQueda: boolean;
  /** Si avanzó por encima de una racha larga de tomados con lo que el arrastre medido no cubría (el caso raro). */
  forzado: boolean;
  /**
   * En el caso raro, si sumar vueltas lo habría hecho arrancar más rápido que a fondo antes de llegar a la forma de
   * siempre (el extremo): el último tramo va en dos partes (`enDosPartes`).
   */
  extremo: boolean;
  /**
   * La forma con que se para: la velocidad baja como (1 - x) a esta potencia hasta pararse. En el extremo, la de la
   * segunda parte, desde la traba. Sin parada falsa, nunca menos de `Q_MIN`.
   */
  forma: number;
  /**
   * Con parada falsa, la hora en que se destraba, en el reloj del giro: la de siempre (`hold + falsa`), o con quien ya
   * ganó, antes si lo que se ve desde el señuelo lo pide (`paradaParaLaVista`), la misma se quede o avance. Sin parada
   * falsa, la de siempre, y no se usa.
   */
  destraba: number;
  /**
   * La forma con que se para del todo: sin parada falsa, `forma`; con parada falsa y sin nadie tomado, 1 (el avance de
   * siempre baja parejo al final); con quien ya ganó, la del avance después de destrabarse, de 1 en adelante.
   */
  formaAlFinal: number;
  /**
   * Con parada falsa y quien ya ganó: si este giro no puede amagar, porque desde algún gajo encendido de la rueda (el
   * señuelo posible de algún ganador posible) el avance después del amague podría correr tanto que no entraría en el
   * frenado de un giro normal ni con la parada más corta (`paradaMinima`, `vistaMasLarga`). Depende solo de qué gajos
   * están apagados y de quién es cada uno: es lo mismo gane quien gane. Quien arma el giro lo vuelve a armar sin parada
   * falsa, con la traba de siempre (`planGiro` en `wheel-lugares.ts`): un amague que después corre quince gajos o más no se
   * lee como susto sino como otro arranque.
   */
  sinAmague: boolean;
}

export interface WheelMotionInput {
  /** Cuántos gajos tiene la rueda. */
  segs: number;
  /** Cada cuántos gajos se repite una persona (o un grupo): una vuelta entera de nombres. */
  ciclo: number;
  /** Dónde está la flecha al arrancar, en gajos. */
  startSeg: number;
  /** Dónde para la flecha, en gajos: dentro del gajo que gana, nunca en su borde. */
  landing: number;
  /** El arco "susto": la parada falsa. */
  falsa: boolean;
  rng: () => number;
  /** Los tramos del giro, en su reloj. Sin pedirlos, los de siempre. */
  tiempos?: Readonly<TiemposGiro>;
  /**
   * Si el gajo `floor(landing) - k` (módulo `segs`) es de quien ya ganó: ahí la rueda no amaga ni se traba, y el
   * avance pasa al otro posible o a cero. Sin esto, el azar se gasta como siempre.
   */
  evitar?: (k: number) => boolean;
  /**
   * Con `evitar`: si el gajo `floor(landing) - k` es otro gajo de quien gana. Tampoco cuenta como gajo libre: la rueda
   * no se traba en un gajo de quien gana para después ir a otro suyo.
   */
  propio?: (k: number) => boolean;
}

/**
 * Lo que avanza después de `T_HOLD`, para que gane el gajo `k` lugares más
 * allá del que está bajo la flecha en ese momento. `u` es dónde cae la flecha
 * dentro del gajo que gana, y la flecha queda en `T_HOLD` entre `s0` y `s1` de
 * su gajo (lejos del borde). Para k = 0, lo que entra antes de `u`.
 */
function avance(k: number, u: number, x: number, s0: number, s1: number): number {
  if (k === 0) return 0.04 + Math.max(0, u - 0.08 - 0.04) * x;
  return k + u - (s0 + (s1 - s0) * x);
}

/** El último tramo en dos partes, en el extremo del caso raro (`enDosPartes`). */
interface DosPartes {
  /** La forma de la segunda parte, desde la traba: al final la velocidad baja como (1 - y) a esta potencia. */
  q: number;
  /** Cuánto se sostiene la segunda parte al arrancar: `q - 1`. Así, al trabarse, frena como si bajara parejo. */
  c: number;
  /** La velocidad al trabarse. */
  vh: number;
  /** La forma de la primera parte y su largo, en segundos: hasta la traba la velocidad baja como (1 - τ/D) a la `p`. */
  p: number;
  D: number;
  /** La velocidad al empezar el último tramo. */
  vc: number;
  /** Lo que recorre hasta trabarse. */
  B: number;
  /** Lo que le falta al empezar el último tramo: lo de hasta la traba más lo de después. */
  L: number;
}

/**
 * El extremo del caso raro: para pasar por encima de una racha larga de tomados hay que recorrer `despues` gajos desde
 * la traba, y llegar con la forma de siempre (con una sola curva desde que empieza el último tramo) pediría sumar vueltas
 * hasta arrancar más rápido que a fondo. Entonces va en dos partes que se empalman en la traba, con la misma velocidad y
 * el mismo frenado:
 *
 * - desde la traba (`Tr` segundos), `vh (1 - y)^q (1 + (q - 1) y)`: al trabarse frena como si bajara parejo, y al final
 *   se apoya con la forma `q`, la menor desde `Q_MIN` que llega a 0,2 s de pararse a `FIN_SUAVE` o menos;
 * - hasta la traba (`Tb` segundos), `vc (1 - τ/D)^p`: frena apenas, así recorre más antes de trabarse. Lo que le falta
 *   (`L`) es el menor de vueltas enteras desde `L0` que deja recorrer hasta la traba más que a velocidad pareja `vh`
 *   (el gajo bajo la flecha al empezar el último tramo no cambia), y `p` sale de lo que tiene que recorrer.
 *
 * Así la forma nunca baja de `Q_MIN` y la rueda nunca frena en seco: lo que no entra en la forma de siempre se recorre
 * antes de la traba, más rápido. En el extremo lo que avanza después de trabarse no depende de `L`.
 *
 * Aceptado el 9 de diciembre de 2026: en un giro de lugar el extremo frena hasta 14,8 contra 15,8 del giro normal que más
 * frena (el mínimo posible es 12,8), y solo pasa en la prueba: fuera de ella el extremo se da en un Siguiente premio.
 */
function enDosPartes(despues: number, L0: number, span: number, Tb: number, Tr: number): DosPartes {
  /** Lo que recorre la segunda parte con la forma `f`, sobre lo que recorrería sin frenar a la velocidad de la traba. */
  const K = (f: number): number => f / (f + 1) - (f - 1) / (f + 2);
  /** La velocidad 0,2 s antes de pararse con la forma `f`. */
  const alFinal = (f: number): number => (despues / (Tr * K(f))) * (0.2 / Tr) ** f * (1 + (f - 1) * (1 - 0.2 / Tr));
  let q = Q_MIN;
  if (alFinal(Q_MIN) > FIN_SUAVE) {
    // Con más forma se para más suave: la menor que alcanza.
    let lo = Q_MIN;
    let hi = Q_MAX;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (alFinal(m) > FIN_SUAVE) lo = m;
      else hi = m;
    }
    q = hi;
  }
  const vh = despues / (Tr * K(q));
  let L = L0;
  while (L - despues <= vh * Tb) L += span;
  const B = L - despues;
  /** Lo que recorre hasta la traba con la forma `p` de la primera parte, empalmada con la segunda. */
  const hasta = (p: number): number => {
    const D = Tb + p * Tr;
    return (vh * (D / (p * Tr)) ** p * D - vh * p * Tr) / (p + 1);
  };
  let lo = 0;
  let hi = 64;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (hasta(m) < B) lo = m;
    else hi = m;
  }
  const p = (lo + hi) / 2;
  const D = Tb + p * Tr;
  return { q, c: q - 1, vh, p, D, vc: vh * (D / (p * Tr)) ** p, B, L };
}

/** Con quien ya ganó, el avance después de la parada falsa: frena con la forma `q`, de 1 en adelante. */
interface Suelta {
  q: number;
  /** Lo que recorre con esa forma, sobre lo que recorrería sin frenar a la velocidad `V` de `V ((1 - z)^q - (1 - z)^(q + SUELTA))`. */
  K: number;
}

/** Lo que recorre la forma `q`, sobre lo que recorrería sin frenar a su velocidad `V`. */
const kDeLaForma = (q: number): number => 1 / (q + 1) - 1 / (q + SUELTA + 1);
/** Lo más que baja (1 - z)^q - (1 - z)^(q + SUELTA) por unidad de z: con q = 1, al final; si no, donde se anula su segunda derivada. */
function gDeLaForma(q: number): number {
  if (q <= 1) return 1;
  const w = ((q * (q - 1)) / ((q + SUELTA) * (q + SUELTA - 1))) ** (1 / SUELTA);
  return (w ** (q - 1) * q * SUELTA) / (q + SUELTA - 1);
}

/**
 * Con quien ya ganó, si un avance de `despues` gajos en `d` segundos, con la forma `q`, llega 0,2 s antes de pararse a
 * `FIN_SUAVE` o menos sin frenar más que un giro normal: el 95 % de lo que frena como mucho el último tramo sin nadie
 * tomado (la forma `Q_MAX` arrancando con `L_TOPE` por recorrer). Hasta el 9 de diciembre de 2026 el avance después de la
 * parada falsa iba como siempre, una joroba en tiempo fijo, y con tomados frenaba en seco (hasta 41,6 gajos por segundo
 * cada segundo en un Siguiente premio y 53,5 en la cadena). Ahora se destraba de golpe y frena como el último tramo: la
 * velocidad va como (1 - z)^q - (1 - z)^(q + SUELTA), desde que se destraba (z = 0) hasta pararse en `T_LOCK` (z = 1).
 */
function entraElAvance(despues: number, d: number, q: number, ti: Readonly<TiemposGiro>): boolean {
  const V = despues / (d * kDeLaForma(q));
  const w = 0.2 / d;
  const freno = (0.95 * Q_MAX * (Q_MAX + 1) * L_TOPE) / (ti.lock - ti.creep) ** 2;
  return V * (w ** q - w ** (q + SUELTA)) <= FIN_SUAVE && (V * gDeLaForma(q)) / d <= freno;
}

/**
 * Con quien ya ganó, cuánto dura la parada falsa: la más larga, de la de siempre a `paradaMinima` de a un 1 %, en la que
 * entra un avance de `vista` gajos (lo más que podría tener que avanzar, visto desde el señuelo) con alguna de las formas.
 * Sale solo de lo que se ve desde el señuelo: se quede o avance, la rueda se destraba a la misma hora (vuelta 6 de la
 * revisión: con la parada acortada solo para el que avanzaba, una rueda todavía quieta insinuaba que se quedaba). `null`
 * si ni con la más corta entra. Si eso pasa con lo que se ve desde algún gajo encendido (`vistaMasLarga`), el giro no
 * amaga (`sinAmague`). Entrar es más difícil cuanto más se ve, así que si entra desde todos, entra desde el señuelo.
 */
function paradaParaLaVista(vista: number, ti: Readonly<TiemposGiro>): number | null {
  const hasta = ti.lock - ti.hold;
  const minima = paradaMinima(ti);
  const PASOS = 70;
  for (let i = 0; i <= PASOS; i++) {
    const pausa = i === PASOS ? minima : ti.falsa - ((ti.falsa - minima) * i) / PASOS;
    if (FORMAS_DEL_AVANCE.some((q) => entraElAvance(vista, hasta - pausa, q, ti))) return pausa;
  }
  return null;
}

export function planWheelMotion(o: WheelMotionInput): WheelMotion {
  const { segs, rng, falsa } = o;
  const ti = o.tiempos ?? COMPLETO;
  /** Si el gajo `k` lugares antes del que gana es de quien ya ganó. Sin `evitar`, ninguno. */
  const tomado = (k: number): boolean => !!o.evitar && k > 0 && o.evitar(k);
  /**
   * Con `evitar`, cuántos gajos hay hasta el `kl`-ésimo gajo libre antes del que gana: ni tomado ni de quien gana. Sin
   * nada tomado es `kl`. Si no hay tantos libres de otros, cero: gana el gajo donde se trabó.
   */
  const libre = (kl: number): number => {
    let j = 0;
    for (let vistos = 0; vistos < kl; ) {
      if (++j >= segs) return 0;
      if (!tomado(j) && !o.propio?.(j)) vistos++;
    }
    return j;
  };
  const ciclo = Math.max(1, Math.round(o.ciclo));
  // Una vuelta entera de nombres, o varias si son pocos: con dos personas, ocho gajos.
  const span = ciclo * Math.ceil(8 / ciclo);
  // Lo mínimo que le falta: el de siempre, o el que piden los tramos, sin pasar nunca de lo que le falta con veinticuatro
  // gajos (L_MIN + 24), que es para lo que está medido el último tramo.
  const lMin = ti.arrastreMinimo === undefined ? L_MIN : Math.max(L_MIN, Math.min(ti.arrastreMinimo, L_TOPE - span));
  // Con `evitar` puede crecer de a vueltas enteras de nombres (`span`), mientras el último tramo aguante lo medido, para
  // que quepa lo que avanza por encima de los tomados: el gajo bajo la flecha al empezar el último tramo es el mismo.
  let L = lMin + span * rng();
  /** Lo que le faltaba antes de sumar vueltas: en el extremo se cuenta desde acá. */
  const L0 = L;
  /** Si avanzó con el arrastre propio del caso raro. */
  let forzado = false;
  /** En el caso raro, si sumar vueltas lo habría hecho arrancar más rápido que a fondo antes de la forma de siempre. */
  let extremo = false;
  /** En el extremo, el último tramo en dos partes. */
  let partes: DosPartes | null = null;
  /** Con parada falsa y quien ya ganó, el avance después de destrabarse. */
  let suelta: Suelta | null = null;
  /** Con parada falsa y quien ya ganó, si este giro no puede amagar. */
  let sinAmague = false;
  /** Cuánto dura la parada falsa: la de siempre, o con quien ya ganó, la que pide lo que se ve desde el señuelo. */
  let pausa = ti.falsa;
  /**
   * Con `evitar`, cuando ya se decidió que avanza: el `kl`-ésimo gajo libre de otros, el que pidió el azar, como sin
   * tomados (si no hay tantos, el último que haya). Entra con lo que le falta, sumando vueltas enteras si hace falta y
   * solo si con eso el último tramo `aguanta` (y lo deja en `L`); si no, igual, con el arrastre propio del caso raro
   * (`forzar`): nunca se queda por falta de lugar, y nunca baja a un libre más cercano. Bajar corría hacia el más cercano
   * la chance que el azar le daba al más lejano, y el trabado ganaba más detrás de una racha larga (0,60 contra 0,51 con
   * 18 personas y seis tomados seguidos, vuelta 3). Cero solo si no queda ningún libre de otros (quien gana es el único
   * que falta, y eso ya lo sabe quien mira). Sin nada tomado, el `kl`-ésimo es `kl` y ya entraba: no cambia nada.
   */
  const elegirLibre = (kl: number, entra: (j: number, l: number) => boolean, aguanta: (j: number, l: number) => boolean, forzar: (j: number) => void): number => {
    let pedido = kl;
    let j = libre(pedido);
    while (!j && pedido > 1) j = libre(--pedido);
    if (!j) return 0;
    let l = L;
    while (!entra(j, l) && l + span <= L_LIMITE) l += span;
    if (entra(j, l) && (l === L || aguanta(j, l))) {
      L = l;
      return j;
    }
    forzado = true;
    forzar(j);
    return j;
  };
  /** Dónde cae la flecha dentro de su gajo, de 0 a 1. */
  const u = ((o.landing % 1) + 1) % 1;
  const Dc = (falsa ? ti.hold : ti.lock) - ti.creep;
  /** Qué fracción del arrastre queda para después de `ti.hold` en el tiempo (sin parada falsa). */
  const resto = 1 - (ti.hold - ti.creep) / (ti.lock - ti.creep);

  let despues: number;
  let seQueda = false;
  let q: number;
  if (falsa) {
    // La parada falsa: se queda en el gajo nombrado, o se destraba y avanza
    // uno o dos. Con quien ya ganó, uno o dos gajos libres de otros (`libre`).
    const r = rng();
    let k = r < 0.35 ? 0 : r < 0.8 || u > 0.75 ? 1 : 2;
    // Con k de dos o más, la flecha amaga después de `u` en su gajo, sin pasar de 0,8 (sin `evitar`, k = 2 solo con u
    // hasta 0,75: el tope no cambia nada).
    const desde = (j: number): number => (j >= 2 ? Math.min(0.8, Math.max(0.15, u + 0.05)) : 0.15);
    // Con quien ya ganó, en gajos libres de otros: lo que se arrastra hasta amagar no baja de lo que bajaba sin tomados
    // (lo mínimo, menos los dos gajos que como mucho avanzaba), y si para eso crece, el arrastre aguanta.
    const qf = ti.formaFalsa ?? Q0;
    if (o.evitar && k > 0) {
      k = elegirLibre(
        k,
        (j, l) => l - (j + u - desde(j)) >= lMin - 2,
        (j, l) => aguantaElArrastre(qf, l - (j + u - 0.85), ti.hold - ti.creep),
        // El caso raro: lo que se arrastra hasta amagar no baja de lo mínimo, aunque el arrastre no aguante lo medido.
        (j) => {
          while (L - (j + u - desde(j)) < lMin - 2 && L + span <= L_LIMITE) L += span;
        },
      );
    }
    seQueda = k === 0;
    despues = seQueda ? TIEMBLA : avance(k, u, rng(), desde(k), 0.85);
    q = ti.formaFalsa ?? Q0;
    // Con quien ya ganó, si este giro puede amagar sale de lo que se ve desde cualquier gajo encendido (`vistaMasLarga`),
    // con la flecha en lo peor de los dos gajos: si desde alguno no entraría ni con la parada más corta, no amaga
    // (`sinAmague`), gane quien gane, y quien lo arma lo vuelve a armar con la traba de siempre (`planGiro`). Si amaga,
    // cuánto dura la parada sale de lo que se ve desde su señuelo (`vistaDesdeElSenuelo`, `paradaParaLaVista`), que la sala
    // ve, se quede o avance. Mirar el avance de verdad dejaría a la vista amagues delante de una racha larga que se quedan
    // siempre, o que se destraban antes solo cuando avanzan (vuelta 6 de la revisión). Y decidir si amaga desde el señuelo
    // de este ganador hacía que, con nueve tomados pegados o más, el giro no amagara nunca con el señuelo justo antes de la
    // racha: un giro sin amague hacía hasta 1,27 veces más probables a los vecinos de la racha, con 24 personas (vuelta 7).
    // El avance de verdad nunca es más largo que el de la vista: con esa parada entra, y frena como el último tramo con la
    // forma más pareja que entra. Con `evitar` pero nadie tomado, la de siempre.
    const hayTomados = Array.from({ length: segs - 1 }, (_, i) => i + 1).some(tomado);
    if (hayTomados) {
      const base = Math.floor(o.landing);
      // Qué gajos están apagados, mirado una vez por gajo (con grupos, mirar un gajo es mirar a toda su gente).
      const apagados = Array.from({ length: segs }, (_, g) => !!o.evitar?.(base - g));
      const apagado = (g: number): boolean => apagados[((g % segs) + segs) % segs] as boolean;
      // Si desde todos los gajos encendidos entra, desde el señuelo de este giro también: lo que se ve nunca es más.
      const parada = paradaParaLaVista(vistaMasLarga(segs, ciclo, apagado) + 0.8 - 0.15, ti) === null ? null : paradaParaLaVista(vistaDesdeElSenuelo(segs, ciclo, base - k, apagado) + 0.8 - 0.15, ti);
      if (parada === null) sinAmague = true;
      else {
        pausa = parada;
        if (!seQueda) {
          const d = ti.lock - ti.hold - parada;
          const f = FORMAS_DEL_AVANCE.find((g) => entraElAvance(despues, d, g, ti)) ?? (FORMAS_DEL_AVANCE[FORMAS_DEL_AVANCE.length - 1] as number);
          suelta = { q: f, K: kDeLaForma(f) };
        }
      }
    }
  } else {
    // Sin parada falsa, la rueda llega a trabarse y se sigue arrastrando: la
    // mitad de las veces se queda en ese gajo, y si no pasa al siguiente o,
    // más raro, al otro. Lo que puede avanzar depende de cuánto le faltaba:
    // con la forma más pareja del arrastre, como mucho un octavo de eso.
    const r = rng();
    const x = rng();
    let k = r < 0.5 ? 0 : r < 0.9 ? 1 : 2;
    while (k > 0 && avance(k, u, 1, 0.12, 0.88) > L * resto ** (Q_MIN + 1)) k--;
    /** Lo que avanza después de trabarse para ganar `j` gajos más allá, con lo que le falta `l`. */
    const tras = (j: number, l: number): number => {
      const tope = l * resto ** (Q_MIN + 1);
      const piso = l * resto ** (Q_MAX + 1);
      return Math.min(tope, Math.max(piso, avance(j, u, x, 0.12, Math.min(0.88, j + u - piso))));
    };
    /** En el caso raro, sin el tope de la forma de siempre: lo que avanza después de trabarse para ganar `j` más allá. */
    const trasRaro = (j: number, l: number): number => {
      const piso = l * resto ** (Q_MAX + 1);
      return Math.max(piso, avance(j, u, x, 0.12, Math.min(0.88, j + u - piso)));
    };
    /** La forma del arrastre que deja `d` para después de `ti.hold`, con lo que le falta `l`. */
    const forma = (l: number, d: number): number => Math.log(l / d) / Math.log(1 / resto) - 1;
    /** La velocidad al empezar el último tramo en el caso raro, para ganar `j` gajos más allá con lo que le falta `l`. */
    const arranqueRaro = (j: number, l: number): number => ((forma(l, trasRaro(j, l)) + 1) * l) / (ti.lock - ti.creep);
    /** Si sumar otra vuelta haría arrancar el último tramo más rápido que a fondo (o pasaría del techo de cuentas). */
    const otraVueltaPasaDeFondo = (j: number): boolean => L + span > L_LIMITE || arranqueRaro(j, L + span) > W0;
    // Con k = 0 y mucho por recorrer, lo mínimo que avanza (el piso) puede dejar la traba en el gajo de antes, y gana el
    // siguiente: es un avance de uno. Si ese gajo es de quien ya ganó, avanza igual, al libre más cercano: así se queda o
    // avanza exactamente como sin tomados.
    const avanzaUno = k === 0 && Math.floor(o.landing) - Math.floor(o.landing - tras(0, L)) >= 1;
    // Con quien ya ganó, se cuenta en gajos libres de otros, con el mismo recorte de antes (que no depende de cuáles están
    // tomados), y el último tramo suma vueltas enteras si hace falta para pasar por encima, mientras aguante lo medido.
    if (o.evitar && (k > 0 || (avanzaUno && tomado(1)))) {
      k = elegirLibre(
        Math.max(1, k),
        (j, l) => avance(j, u, 1, 0.12, 0.88) <= l * resto ** (Q_MIN + 1),
        (j, l) => aguantaElArrastre(forma(l, tras(j, l)), l, ti.lock - ti.creep),
        // El caso raro: vueltas enteras hasta la forma de siempre mientras sumar otra no haga arrancar más rápido que a
        // fondo. Si con eso no alcanza, es el extremo: el último tramo va en dos partes (`enDosPartes`), con la forma de
        // siempre o más desde la traba. Se traba más rápido que un avance normal y sin ventana para nombrar: es la física
        // del final (arriba, y docs/juegos.md), aceptada, no un delator más.
        (j) => {
          while (forma(L, trasRaro(j, L)) < Q_MIN && !otraVueltaPasaDeFondo(j)) L += span;
          extremo = forma(L, trasRaro(j, L)) < Q_MIN;
        },
      );
    }
    despues = forzado ? trasRaro(k, L) : tras(k, L);
    // Si no queda ningún libre aparte de quien gana y lo mínimo que avanza (el piso) deja la traba en el gajo de antes, que
    // es de quien ya ganó: avanza menos y se traba adentro del gajo que gana (vuelta 4: se había perdido este recorte).
    if (k === 0 && tomado(Math.floor(o.landing) - Math.floor(o.landing - despues))) despues = Math.min(despues, u * 0.8);
    // La forma del arrastre que deja justo eso para después de `ti.hold`.
    q = Math.log(L / despues) / Math.log(1 / resto) - 1;
    if (extremo) {
      partes = enDosPartes(despues, L0, span, ti.hold - ti.creep, ti.lock - ti.hold);
      L = partes.L;
      q = partes.q;
    }
  }
  /** Lo que recorre arrastrándose desde `ti.creep`. */
  const C = falsa ? L - despues : L;
  const vc = partes ? partes.vc : ((q + 1) * C) / Dc;
  // El frenado, de `W0` a `vc`, termina con la misma pendiente con que arranca
  // el arrastre: sin quiebre. En dos partes, la de la primera.
  const Db = ti.creep - ti.brake;
  const pendiente = partes ? (partes.p * vc) / partes.D : (q * vc) / Dc;
  const sigma = Math.min(3, pendiente * (Db / (W0 - vc)));
  const h = (x: number): number => (2 - sigma) * x ** 3 + (sigma - 3) * x ** 2 + 1;
  const H = (x: number): number => ((2 - sigma) * x ** 4) / 4 + ((sigma - 3) * x ** 3) / 3 + x;
  const Ds = ti.spin - ti.wind;
  const Df = ti.brake - ti.spin;
  const S_SPIN = (W0 * Ds) / 3.2;
  const S_BRAKE = Db * (vc + (W0 - vc) * H(1));
  // Lo que falta (o sobra) para caer en `landing`, menos de media vuelta, va
  // mientras gira a fondo: una joroba de velocidad que empieza y termina en W0.
  const sinAjuste = S_SPIN + W0 * Df + S_BRAKE + L;
  const falta = o.landing - o.startSeg - sinAjuste;
  const delta = falta - Math.round(falta / segs) * segs;
  const extra = (2 * delta) / Df;

  const S_FULL = S_SPIN + W0 * Df + delta;
  // Cuándo se destraba: a la hora de siempre, o con quien ya ganó, antes si lo que se ve desde el señuelo lo pide.
  const a = ti.hold + pausa;
  const d = ti.lock - a;
  /** Cuánto dura la segunda parte, desde la traba, en el extremo. */
  const Tr = ti.lock - ti.hold;
  const arrastre = (t: number): number => {
    if (!partes) return C * (1 - (1 - Math.min(1, (t - ti.creep) / Dc)) ** (q + 1));
    const { p, D, vc: v0, vh, c, B } = partes;
    if (t <= ti.hold) return ((v0 * D) / (p + 1)) * (1 - (1 - (t - ti.creep) / D) ** (p + 1));
    const y = Math.min(1, (t - ti.hold) / Tr);
    return B + vh * Tr * (((1 + c) * (1 - (1 - y) ** (q + 1))) / (q + 1) - (c * (1 - (1 - y) ** (q + 2))) / (q + 2));
  };
  const pos = (t: number): number => {
    if (t <= ti.wind) return 0;
    if (t < ti.spin) return S_SPIN * ((t - ti.wind) / Ds) ** 3.2;
    if (t < ti.brake) {
      const y = (t - ti.spin) / Df;
      return S_SPIN + W0 * (t - ti.spin) + (extra * Df * (y - Math.sin(2 * Math.PI * y) / (2 * Math.PI))) / 2;
    }
    if (t <= ti.creep) return S_FULL + Db * (vc * ((t - ti.brake) / Db) + (W0 - vc) * H((t - ti.brake) / Db));
    const base = S_FULL + S_BRAKE;
    if (!falsa || t <= ti.hold) return base + arrastre(t);
    // La parada falsa: quieta, y después se destraba (o tiembla).
    if (t <= a) return base + C;
    if (t >= ti.lock) return base + L;
    if (suelta) {
      const { q: f, K } = suelta;
      const w = 1 - (t - a) / d;
      return base + C + despues * (1 - (w ** (f + 1) / (f + 1) - w ** (f + SUELTA + 1) / (f + SUELTA + 1)) / K);
    }
    return base + C + (despues / 2) * (1 - Math.cos((Math.PI * (t - a)) / d));
  };
  const speed = (t: number): number => {
    if (t <= ti.wind) return 0;
    if (t < ti.spin) return W0 * ((t - ti.wind) / Ds) ** 2.2;
    if (t < ti.brake) return W0 + extra * Math.sin((Math.PI * (t - ti.spin)) / Df) ** 2;
    if (t <= ti.creep) return vc + (W0 - vc) * h((t - ti.brake) / Db);
    if (t < ti.creep + Dc) {
      if (!partes) return vc * (1 - (t - ti.creep) / Dc) ** q;
      if (t <= ti.hold) return vc * (1 - (t - ti.creep) / partes.D) ** partes.p;
      const y = (t - ti.hold) / Tr;
      return partes.vh * (1 - y) ** q * (1 + partes.c * y);
    }
    if (!falsa || t <= a || t >= ti.lock) return 0;
    if (suelta) {
      const w = 1 - (t - a) / d;
      return (despues / (d * suelta.K)) * (w ** suelta.q - w ** (suelta.q + SUELTA));
    }
    return ((Math.PI * despues) / (2 * d)) * Math.sin((Math.PI * (t - a)) / d);
  };
  const gajosDespues = Math.floor(o.landing) - Math.floor(o.landing - despues);
  const formaAlFinal = !falsa ? q : suelta ? suelta.q : 1;
  return {
    pos,
    speed,
    total: S_FULL + S_BRAKE + L,
    L,
    despues,
    gajosDespues,
    seQueda,
    forzado,
    extremo,
    forma: q,
    destraba: a,
    formaAlFinal,
    sinAmague,
  };
}
