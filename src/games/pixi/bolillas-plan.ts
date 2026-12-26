import { nombresDelJuego } from "../nombres";
import { COLOR_DEL_VIDRIO } from "./bolillas-colores";
import { decisivo as momentoDecisivo } from "./decisivo";
import { acotar, sembrar } from "./kit/azar";
import { crecer, unir } from "./encuadre";
import type { FinalParaElVideo } from "../para-el-video";
import { planoEntero, planoSobre } from "./kit/director";
import { marcadorPorSalidas } from "./kit/marcador";
import { golpesDePremios } from "./kit/golpes";
import { PRIORIDAD } from "./kit/guion";
import { wavesAround } from "./qualifier";
import type { Caja, Contexto, Kit, LineaGuion, Momentos, Plan, Respuestas, TipoPaso, Zona } from "./kit/tipos";

/**
 * Bolillas: el plan, puro.
 *
 * El juego se llama Bolillas, que es como el Diccionario de americanismos
 * registra en Bolivia el juego de las bolitas de vidrio o de barro. Acá se juega
 * con un círculo de tiza en la tierra (en el código, **la troya**), las canicas
 * de los que juegan adentro y una mano que tira por turnos: la canica que cruza
 * la tiza sale. El resultado ya lo fijó el
 * protocolo: la canica de quien gana es **la última que queda adentro**, y
 * ninguna tirada la saca. El plan solo cuenta esa historia.
 *
 * De la lista y la ronda sale todo: la siembra de las canicas dentro del
 * círculo (espiral sembrada, de a una por persona), la tanda previa cuando no
 * caben todos (`qualifier.ts`), el orden sembrado en que la pegadora saca
 * canicas de a una, la rival de la historia al final, y el **casi** del cierre:
 * la canica que gana saca a la rival, sigue rodando hasta la tiza, titila… y se
 * queda adentro, mientras la rival cruza. Antes de todo, cada canica entra
 * rodando a su lugar (la siembra), con su nombre: así cada uno se busca. Cada
 * tiro trae su geometría completa, punto de largada, impacto,
 * salida de la canica golpeada con su rumbo y su fuerza, y la deflectación del
 * tiro, para que la escena 2D (`bolillas.ts`) y la 3D (`tres/`) animen el mismo
 * plan, y ninguna vuelva a tirar por su cuenta.
 *
 * Sin DOM, sin reloj y sin `Math.random`: la misma ronda cuenta lo mismo en
 * cualquier equipo, y se prueba en Node (`bolillas-plan.test.ts`). Todo va en
 * unidades del círculo: el centro de la tierra es (0,0) y la tiza queda a
 * `CIRCULO_R`; los mapas de pantalla (`mapeoDe`) los traduce a mundo.
 *
 * Además de lo que pasa, el plan declara lo que pide la regla del niño (26 de
 * octubre de 2026): cualquier cuadro, sin leer, dice quiénes siguen adentro,
 * hacia dónde se juega, cuánto falta y qué acaba de pasar.
 */

/** Hasta cuántas canicas caben jugando la troya; con más, hay tanda previa (`qualifier.ts`, como en el sapo). */
export const CANICAS_MAX = 12;
/**
 * Hasta cuántos premios se cuidan todas las canicas que ganan debajo del cartel. Con más, para que entraran todas en esa franja el
 * círculo quedaría chico y con los nombres encimados: se cuida la de quien ganó primero, y el cartel los nombra a todos.
 */
export const A_LA_VISTA = 5;
/**
 * La franja que dejan libre el cartel de los premios y el relator. En una pantalla parada, el relator nombra a varios en tres
 * renglones y sube más que `bottom`: tapaba a la canica de más abajo (22 de diciembre de 2026).
 */
export const franjaDelCierre = (p: Pick<Pant, "w" | "h" | "k" | "top" | "bottom">, cartel?: number): Zona =>
  ({ x0: 0, y0: cartel ?? p.top + (p.bottom - p.top) * 0.4, x1: p.w, y1: p.bottom - (p.w < p.h ? 48 * p.k : 0) });
/** La tiza, desde el centro de la tierra. */
export const CIRCULO_R = 1;
/**
 * El radio de una canica, en unidades del círculo. Era 0,05 hasta el 21 de diciembre de 2026: en un proyector cada canica medía
 * menos que la letra de su nombre, y la sala veía nombres y no canicas.
 */
export const CANICA_R = 0.085;
/** La holgura con que un tramo de tiro pasa junto a una canica que sigue adentro. */
export const MARGEN = 0.02;
/** Desde dónde tira la pegadora: fuera del círculo, a esta distancia del centro. */
export const PEGADORA_DIST = 1.55;
/** Siembra la canica que gana a esta distancia de la tiza: tan cerca que titila. */
const TITILA_R = CIRCULO_R - CANICA_R * 1.1;

/** Los segundos del show: la presentación, las oleadas de la tanda previa y el pulso de los tiros. Publicado para las escenas: es el beat de la intro que ve la sala (S18). */
export const T_INTRO = 3.2;
export const Q_WAVE = 2.8;
/** Lo que se queda la grilla de la tanda previa después de la última oleada, antes de que entren las canicas. */
export const CIERRA_CLAS = 1.1;
/**
 * Lo que dura la entrada de las canicas al círculo después de la tanda previa: cada una entra rodando a su lugar con
 * su nombre (`entradas`), como en la presentación de cuando juegan todos.
 */
const ENTRA_CIRC = 2.6;
const PRIMER_TIRO = 2;
const ENTRE_TIROS = 1.6;
/**
 * El golpe cae `GOLPE_EN` después del casi, y el casi arranca con el último tiro: la canica que gana sigue rodando
 * hasta la tiza apenas saca a la rival. Antes esperaba 2,4 s o más y el contador marcaba 1 entre 5 y 7 s antes del
 * golpe: el momento que tenía que hacer gritar a la sala pasaba sin duda (revisión del 8 de noviembre de 2026).
 */
const GOLPE_EN = 3.4;
/** Lo más que tarda en cruzar la tiza la última que sale, en segundos, sean cuantos sean los premios: así nunca cruza después del golpe. */
const ULTIMA_SALIDA = 3;
/** Cuánto rueda la canica que gana hasta su titileo, en segundos de juego: lo usan `trayectoriaDe`, el arte y el sonido. */
export const RODADO_CASI = 2;
/** El aire de más antes del último turno: deja lugar para que el relator diga "último tiro" antes de que la mano tire. */
const AIRE_ULTIMO = 1.4;
/**
 * Cuánto antes del choque se anuncia la diana con el anillo de rayas (`anuncioDeDiana` en el arte). El último tiro no
 * se anuncia: con dos adentro, el anillo sobre la rival diría quién gana antes de que nadie tire.
 */
export const ANUNCIO_DIANA = 1.2;
/** Cuánto antes de que la mano toque su canica arranca la toma del último turno (`persecucionDe` en el arte). */
export const PERSEC_ENTRA = 0.28;
/** Lo que tarda cada canica en entrar rodando a su lugar desde afuera de la tiza. */
export const RODAR_ENTRA = 0.6;
/** Desde dónde entra cada canica: afuera de la tiza, sobre el radial de su lugar. */
const ENTRA_DESDE = 1.28;
/** La ventana de las entradas cuando juegan todos: dentro de la presentación, y con aire antes de que arranque la troya. */
const ENTRADAS_DESDE = 0.35;
const ENTRADAS_HASTA = T_INTRO - 0.45;
/** El paso más largo entre dos entradas: con dos o tres canicas, una cada tanto, no todas juntas. */
const ENTRADA_PASO_MAX = 0.9;
/**
 * El choque del cierre se juega en cámara lenta (S31): el rodado de mi canica se estira `LENTO_FINAL` y la salida
 * del enemigo `LENTO_SALIDA`, y el casi espera a que el golpe se vea. Todo lo demás queda igual.
 */
export const LENTO_FINAL = 3.5;
export const LENTO_SALIDA = 2.6;

/** Cuántas siembras más prueba el plan, con el azar de la misma ronda, si en la primera dos cuerpos se enciman. */
const SIEMBRAS = 24;

/** Lo que mide la fuerza de una salida, en unidades del círculo por segundo. */
const FUERZA_MIN = 0.9;
const FUERZA_BANDA = 0.5;
/** Lo que rueda mi canica al empujar: ni instantáneo, ni una siesta. */
const RODADA_MIN = 0.16;
const RODADA_MAX = 0.46;
const RODADA_VEL = 1.9;
/** Cuánto se abre la salida alrededor del rumbo del empuje, y cuánto de frente tiene que ir (S21: nunca vuelve). */
const PASO_SALIDA = (5 * Math.PI) / 180;
const ABANICO_SALIDA = 4;
const SALIDA_AL_FRENTE = 0.9;

export interface Pun {
  x: number;
  y: number;
}

/** El tamaño de la pantalla y la franja libre entre la barra de arriba y el relator. */
export interface Pant {
  w: number;
  h: number;
  k: number;
  top: number;
  bottom: number;
}

/**
 * Un turno de la troya (S23): la cadena de tres cuerpos, en unidades del círculo. La mano de quien tira larga de
 * afuera y pega en **su** canica (`choque`); su canica rueda y empuja a la del enemigo (`empuje.donde`), y la del
 * enemigo sale **adelante** sobre la línea del empuje hasta cruzar la tiza (S21). Todo lo que las escenas necesitan
 * para animarlo viene de acá: el reloj y la geometría son del plan.
 */
export interface Tiro {
  /** Quién tira este turno, por su puesto en la lista: rota entre los que siguen adentro (S23). */
  tirador: number;
  /** Su canica, por su asiento: la que la mano empuja y la que nunca sale en este tiro. */
  mio: number;
  /** La persona de la canica que sale, por su puesto en la lista. */
  diana: number;
  /** La canica que sale, por su asiento en `posiciones` y en `canicas`. */
  slot: number;
  /** El segundo del segundo impacto: mi canica golpea a la del enemigo y la manda a cruzar. */
  t: number;
  /** El segundo en que la mano toca mi canica: desde ahí rueda hasta `empuje.hasta`. */
  tMano: number;
  /** Dónde larga la mano: siempre afuera de la tiza. */
  desde: Pun;
  /** Dónde está mi canica cuando la mano la toca: el primer impacto de la cadena. */
  choque: Pun;
  /** El empuje: mi canica rueda en `dir` hasta `hasta` y golpea a la del enemigo, que espera en `donde`. */
  empuje: { dir: Pun; donde: Pun; hasta: Pun; vuelo: number };
  /** El impacto sobre la canica que sale: el mismo punto que `empuje.donde`. */
  impacto: Pun;
  /** La salida del enemigo: sigue adelante sobre la línea del empuje (S21) y cruza la tiza en `tiza`. */
  salida: { dir: Pun; tiza: Pun; fuerza: number; vuelo: number };
  /** La mano después del choque: se corre y se frena. */
  deflexion: { dir: Pun; hasta: Pun };
  /** Dónde queda la mano: el mismo punto que `deflexion.hasta`. */
  mano: { hasta: Pun };
}

/**
 * El casi del cierre: la canica que gana empuja a la rival en el último turno, sigue rodando hasta la tiza, titila y
 * se queda, mientras la rival cruza. Su rodado nunca se cruza con el de la rival.
 */
export interface Casi {
  /** El segundo de juego en que arranca: el del último choque. */
  t: number;
  /** De quién es la canica que titila: la de quien tiró último. Con un premio es quien gana, y con varios, cualquiera de quienes ganan. */
  ganador: number;
  /** Su canica, por su asiento. */
  slot: number;
  /** Dónde estaba cuando la rozan (su lugar de la siembra). */
  desde: Pun;
  /** El rumbo del rodado, en unidades del círculo. */
  dir: Pun;
  /** Dónde titila: casi tocando la tiza, todavía adentro. */
  titila: Pun;
}

/** La tanda previa: los que cruzan en una oleada, cruzados todos en el mismo segundo. */
export interface Oleada {
  t: number;
  /** Los que cruzan, por su puesto en la lista. */
  gente: number[];
}

/** Cómo entra cada canica a su lugar: desde afuera de la tiza, rodando, a esta hora. */
export interface Entrada {
  t: number;
  desde: Pun;
}

export interface Datos {
  n: number;
  /** Quien gana el primer premio: su puesto en la lista. Su canica es la última adentro. */
  ganador: number;
  /** Todos los premios: sus canicas también se quedan adentro hasta el final. */
  ganadores: number[];
  /** La rival de la historia: su canica sale en el último tiro de la troya. */
  rival: number;
  /** La canica de cada asiento: el puesto en la lista de la persona que la lleva. */
  canicas: number[];
  /** La siembra: dónde queda cada canica dentro del círculo, por su asiento. */
  posiciones: Pun[];
  /** La entrada de cada canica a su lugar, por su asiento: de la más adentro a la más afuera, así ninguna cruza a otra. */
  entradas: Entrada[];
  /** Cuándo termina la grilla de la tanda previa (con más de doce): desde ahí entran las canicas. Sin tanda, 0. */
  tGrilla: number;
  /** Qué canica sale detrás de qué: los puestos que saca la pegadora, la rival al final. */
  orden: number[];
  /** La tanda previa, si sobra gente para el círculo: vacío cuando juegan todos. */
  oleadas: Oleada[];
  /** Cuándo arranca la troya: los finalistas tienen sus canicas en el círculo. */
  tTroya: number;
  /** Los tiros de la pegadora, en orden. */
  tiros: Tiro[];
  /** El casi del cierre, sobre la canica que gana. */
  casi: Casi;
  /** El segundo del golpe: con el cartel, la canica que titila gana. */
  duracion: number;
}

/* ------------------------------------------------------------------ mapas */

/** Cómo el círculo cae en el mundo: su centro en pantalla y cuánto mide una unidad del círculo. */
export interface Mapeo {
  cx: number;
  cy: number;
  e: number;
}

/** Cuánto del ancho de la pantalla mide de radio el círculo (S16): el encuadre de cerca que pidió la sala. */
const ENCUADRE_ANCHO = 0.47;
/** Cuánto de la franja libre, en alto: siempre inscripto, con aire, móvil primero. */
const ENCUADRE_ALTO = 0.45;

/** La tierra cabe entera en la franja libre, centrada, y de cerca: el círculo llena la pantalla sin tocarse los bordes (S16). */
export function mapeoDe(p: Pant): Mapeo {
  const zona = p.bottom - p.top;
  return { cx: p.w / 2, cy: (p.top + p.bottom) / 2, e: Math.min(p.w * ENCUADRE_ANCHO, zona * ENCUADRE_ALTO) };
}

/** De unidades del círculo a mundo. */
export const aMundo = (m: Mapeo, q: Pun): Pun => ({ x: m.cx + q.x * m.e, y: m.cy + q.y * m.e });

/** Lo que ocupa el círculo de tiza en el mundo, para la cámara. */
export function cajaDelCirculo(p: Pant): Caja {
  const m = mapeoDe(p);
  return { x: m.cx - m.e, y: m.cy - m.e, w: 2 * m.e, h: 2 * m.e };
}

/** Lo que ocupa una canica (con su nombre al lado) en el mundo, para encuadrarla. */
export function cajaDeCanica(p: Pant, q: Pun): Caja {
  const m = mapeoDe(p);
  const c = aMundo(m, q);
  return { x: c.x - 18 * p.k, y: c.y - 18 * p.k, w: 36 * p.k, h: 36 * p.k };
}

/* ------------------------------------------------------------- geometría */

const modulo = (p: Pun): number => Math.hypot(p.x, p.y);
const restar = (a: Pun, b: Pun): Pun => ({ x: a.x - b.x, y: a.y - b.y });
const sumar = (a: Pun, b: Pun): Pun => ({ x: a.x + b.x, y: a.y + b.y });
const escalar = (v: Pun, k: number): Pun => ({ x: v.x * k, y: v.y * k });
const unitario = (v: Pun): Pun => {
  const m = modulo(v) || 1;
  return escalar(v, 1 / m);
};
/** El rumbo unitario de un vector, para las escenas. */
export const unitarioDe = unitario;
const mover = (p: Pun, dir: Pun, largo: number): Pun => sumar(p, escalar(dir, largo));

/** La distancia de un punto al tramo `a`-`b`. */
function distSeg(p: Pun, a: Pun, b: Pun): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return modulo(restar(p, { x: a.x + f * dx, y: a.y + f * dy }));
}

/** A qué distancia del punto `p` sale un rayo con rumbo `dir` del círculo de radio `r` (el mayor de los dos). */
function cruceDe(p: Pun, dir: Pun, r: number): number {
  const b = p.x * dir.x + p.y * dir.y;
  const resto = b * b - (p.x * p.x + p.y * p.y - r * r);
  const s = Math.sqrt(Math.max(0, resto));
  return Math.max(-b + s, -b - s, -b + Math.abs(s));
}

/** Un rumbo sembrado que barre alrededor de `base` en pasos fijos: 0, +1, -1, +2, -2... */
function barrido(base: number, paso: number, i: number): number {
  return base + (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * paso;
}

/** Ningún punto de `quienes` roza el tramo `a`-`b`, con su holgura. */
const tramoLibre = (a: Pun, b: Pun, quienes: readonly Pun[], h: number): boolean => quienes.every((q) => distSeg(q, a, b) >= h);

const HOLGURA = CANICA_R * 2 + MARGEN;

/**
 * Dónde larga la mano: detrás de mi canica, sobre la línea del empuje (de frente o con un corte de hasta 40 grados),
 * afuera de la tiza y con el tramo libre. Así la canica de la mano empuja a la mía hacia donde va, y después nunca se
 * le cruza: hasta el 13 de diciembre de 2026 la mano llegaba desde el radial de mi canica, y cuando mi canica salía hacia
 * la mano se le metía encima. Gasta un número del azar, siempre.
 */
function largadaDe(impacto: Pun, dirEmpuje: Pun, quieta: readonly Pun[], rng: () => number): Pun {
  const atras = Math.atan2(-dirEmpuje.y, -dirEmpuje.x);
  const lado = rng() < 0.5 ? 1 : -1;
  const distancias = [PEGADORA_DIST, 1.7, 1.85, 2.05];
  for (let i = 0; i <= 16; i++) {
    const a = atras + lado * (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 36);
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    for (const d of distancias) {
      const p = mover(impacto, dir, cruceDe(impacto, dir, d));
      if (quieta.every((q) => distSeg(q, p, impacto) >= HOLGURA)) return p;
    }
  }
  // Sin un tramo libre detrás de mi canica (círculo lleno): el barrido de siempre alrededor del radial del impacto.
  const base = Math.atan2(impacto.y, impacto.x);
  for (let i = 0; i < 48; i++) {
    const a = barrido(base, (2 * Math.PI) / 48, i);
    for (const d of distancias) {
      const p = { x: d * Math.cos(a), y: d * Math.sin(a) };
      if (quieta.every((q) => distSeg(q, p, impacto) >= HOLGURA)) return p;
    }
  }
  return { x: PEGADORA_DIST * Math.cos(base), y: PEGADORA_DIST * Math.sin(base) };
}

/**
 * Por dónde pasan, entre `desde` y `hasta`, las canicas de los tiros anteriores que todavía se ven: saliendo hacia la
 * tiza o apagándose del otro lado (`APAGA_SALIDA`). La canica de la mano las esquiva como a las de adentro.
 */
function salientesEn(previos: readonly Tiro[], desde: number, hasta: number): Pun[] {
  const out: Pun[] = [];
  for (const previo of previos) {
    const a = Math.max(desde, previo.t);
    const b = Math.min(hasta, previo.t + previo.salida.vuelo + APAGA_SALIDA);
    if (a > b) continue;
    const largo = modulo(restar(previo.salida.tiza, previo.empuje.donde));
    for (let i = 0; i <= 8; i++) {
      const tau = a + ((b - a) * i) / 8;
      const f = previo.salida.vuelo > 1e-9 ? Math.min(1, (tau - previo.t) / previo.salida.vuelo) : 1;
      out.push(mover(previo.empuje.donde, previo.salida.dir, f * largo));
    }
  }
  return out;
}

/**
 * El empuje de mi canica: el rumbo hasta la del enemigo, se abre apenas para no rozar a quien sigue adentro, y
 * dónde se frena, a dos radios largos de ella. Devuelve también el aire que deja para elegir quién tira.
 */
function empujeDe(choque: Pun, donde: Pun, quieta: readonly Pun[]): { dir: Pun; hasta: Pun; aire: number } {
  const recto = unitario(restar(donde, choque));
  const base = Math.atan2(recto.y, recto.x);
  let mejor: { dir: Pun; hasta: Pun; aire: number } | null = null;
  for (let i = 0; i <= ABANICO_SALIDA * 2; i++) {
    const lado = i % 2 === 1 ? 1 : -1;
    const a = base + lado * Math.ceil(i / 2) * PASO_SALIDA;
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    if (dir.x * recto.x + dir.y * recto.y < SALIDA_AL_FRENTE) continue;
    const hasta = sumar(donde, escalar(dir, -CANICA_R * 2.2));
    // Mi canica tiene que quedarse adentro, y a dos radios de la del enemigo.
    if (modulo(hasta) + CANICA_R > CIRCULO_R - CANICA_R * 0.05) continue;
    const aire = Math.min(...quieta.map((q) => distSeg(q, choque, hasta)), 9);
    if (!mejor || aire > mejor.aire) mejor = { dir, hasta, aire };
    if (aire >= HOLGURA) break;
  }
  return mejor ?? { dir: recto, hasta: sumar(donde, escalar(recto, -CANICA_R * 2.2)), aire: 0 };
}

/**
 * Quién tira este turno (S23): los turnos rotan alrededor del círculo, y se prefiere a quien tiene el empuje más
 * libre; si nadie lo tiene limpio, el primero de la rotación que al menos no se pisa, y si no el que más aire deja.
 * Nunca tira quien está por salir en el mismo turno.
 */
function elegirTirador(
  asientos: number,
  pueden: readonly number[],
  vivo: readonly Pun[],
  dentro: readonly number[],
  enemigo: number,
  giro: number,
): { s: number; empuje: { dir: Pun; hasta: Pun; aire: number } } {
  let primero: { s: number; empuje: { dir: Pun; hasta: Pun; aire: number } } | null = null;
  let sinPisar: { s: number; empuje: { dir: Pun; hasta: Pun; aire: number } } | null = null;
  let mejor: { s: number; empuje: { dir: Pun; hasta: Pun; aire: number } } | null = null;
  for (let paso = 0; paso < asientos; paso++) {
    const s = (giro + paso) % asientos;
    if (!pueden.includes(s)) continue;
    const quieta = dentro.filter((x) => x !== s && x !== enemigo).map((x) => vivo[x] as Pun);
    const empuje = empujeDe(vivo[s] as Pun, vivo[enemigo] as Pun, quieta);
    const opcion = { s, empuje };
    if (!primero) primero = opcion;
    if (!sinPisar && empuje.aire >= CANICA_R * 2) sinPisar = opcion;
    if (!mejor || empuje.aire > mejor.empuje.aire) mejor = opcion;
    if (empuje.aire >= HOLGURA) return opcion;
  }
  // Sin empuje limpio: el primero de la rotación que al menos no se pisa, para que los turnos sigan rotando. Si nadie
  // puede empujar sin pisar a otra canica, el que más aire deja (antes era el primero de la rotación, y lo sólido podía
  // atravesar lo sólido).
  return sinPisar ?? mejor ?? (primero as { s: number; empuje: { dir: Pun; hasta: Pun; aire: number } });
}

/**
 * La salida de la canica golpeada (S21): sigue **adelante** sobre la línea del empuje, nunca vuelve hacia la
 * mano, y cruza la tiza de ese lado. Se abre apenas para no rozar a quien sigue adentro; si nada queda limpio,
 * va derechito por delante.
 */
function salidaAdelante(donde: Pun, dirEmpuje: Pun, quieta: readonly Pun[]): { dir: Pun; tiza: Pun } {
  const base = Math.atan2(dirEmpuje.y, dirEmpuje.x);
  let mejor: { dir: Pun; tiza: Pun; holgura: number } | null = null;
  for (let i = 0; i <= ABANICO_SALIDA * 2; i++) {
    const lado = i % 2 === 1 ? 1 : -1;
    const a = base + lado * Math.ceil(i / 2) * PASO_SALIDA;
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    if (dir.x * dirEmpuje.x + dir.y * dirEmpuje.y < SALIDA_AL_FRENTE) continue;
    const tiza = mover(donde, dir, cruceDe(donde, dir, CIRCULO_R));
    const holgura = Math.min(...quieta.map((q) => distSeg(q, donde, tiza)), 9);
    if (!mejor || holgura > mejor.holgura) mejor = { dir, tiza, holgura };
    if (holgura >= HOLGURA) break;
  }
  return mejor ?? { dir: { ...dirEmpuje }, tiza: mover(donde, dirEmpuje, cruceDe(donde, dirEmpuje, CIRCULO_R)) };
}

/**
 * Dónde se tocan la canica de la mano y la mía: la de la mano llega por su rumbo de ida y se frena con los dos vidrios
 * pegados, nunca encima. Es la suma de los dos radios que dibuja la escena (`RADIO_MANO` y `RADIO_VIDRIO` en el arte:
 * 0,42 y 0,5 del radio dibujado, que es el doble del radio del plan); `bolillas-arte.test.ts` comprueba que coincidan.
 */
export const CONTACTO_MANO = CANICA_R * 2 * (0.42 + 0.5);
/** Lo que tarda la canica de la mano en correrse después del primer golpe (el arte la apaga al final de ese rato). */
export const DERIVA_MANO = 0.45;
/** Hasta dónde se corre la canica de la mano después del golpe: un paso al costado, no un viaje. */
const DERIVA_LARGO = 0.16;
/** Cuánto antes de tocar mi canica la suelta la mano (`TIRADOR` en el arte, que la toma de acá). */
export const MANO_LARGA = 0.55;
/** Cuánto tarda en apagarse la canica que cruzó la tiza (`SALIDA_VELO` en el arte, que la toma de acá). */
export const APAGA_SALIDA = 0.4;

/**
 * El punto donde la canica de la mano toca a la mía: sobre su rumbo de ida, a los dos radios del centro de la mía. La
 * distancia es la suma de los radios que se dibujan: la del 2D por defecto; el 3D, que dibuja otros, pasa la suya.
 */
export function contactoDe(desde: Pun, choque: Pun, distancia = CONTACTO_MANO): Pun {
  return mover(choque, unitario(restar(choque, desde)), -distancia);
}

/**
 * La deflectación del tiro: la canica de la mano pega en la mía y se corre de costado (y apenas hacia atrás), desde el
 * punto donde se tocaron. Nunca sigue de largo a través de mi canica, que arranca a rodar hacia la del enemigo, ni
 * roza a quien sigue adentro. Sin un costado libre, se frena seca donde tocó. Gasta dos números del azar, siempre.
 */
function deflexionDe(
  de: Pun,
  impacto: Pun,
  quieta: readonly Pun[],
  rng: () => number,
  mia: { hasta: Pun; vuelo: number },
): { dir: Pun; hasta: Pun } {
  const ida = unitario(restar(impacto, de));
  const contacto = mover(impacto, ida, -CONTACTO_MANO);
  const lado = rng() < 0.5 ? 1 : -1;
  const base = Math.atan2(ida.y, ida.x) + lado * (Math.PI / 2 + 0.1 + rng() * 0.35);
  /** Mi canica a `tau` segundos del golpe de la mano, con el mismo andar que le da `trayectoriaDe`. */
  const miaEn = (tau: number): Pun => {
    const f = mia.vuelo > 1e-9 ? Math.min(1, tau / mia.vuelo) : 1;
    const suave = f * f * (3 - 2 * f);
    return { x: impacto.x + (mia.hasta.x - impacto.x) * suave, y: impacto.y + (mia.hasta.y - impacto.y) * suave };
  };
  for (let i = 0; i < 16; i++) {
    const a = barrido(base, Math.PI / 16, i);
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    // De costado o hacia atrás: hacia adelante iría a través de mi canica.
    if (dir.x * ida.x + dir.y * ida.y > 0.2) continue;
    const hasta = mover(contacto, dir, DERIVA_LARGO);
    if (modulo(hasta) > PEGADORA_DIST + 0.6) continue;
    if (!quieta.every((q) => distSeg(q, contacto, hasta) >= HOLGURA)) continue;
    // Y mientras se corre, nunca encima de mi canica, que ya rueda. Sin tolerancia: mi canica palpita con el golpe (un
    // 22 % más grande) y con el 2 % que se perdonaba hasta el 13 de diciembre de 2026 los dos vidrios se encimaban un 12 %.
    let libre = true;
    for (let k = 1; k <= 12 && libre; k++) {
      const tau = (DERIVA_MANO * k) / 12;
      const u = tau / DERIVA_MANO;
      const p = mover(contacto, dir, DERIVA_LARGO * u * u * (3 - 2 * u));
      libre = modulo(restar(p, miaEn(tau))) >= CONTACTO_MANO - 1e-9;
    }
    if (libre) return { dir, hasta };
  }
  // Sin un costado libre: se frena seca donde tocó.
  return { dir: escalar(ida, -1), hasta: contacto };
}

/** El andar del casi: sale rodando con el empuje del choque y se frena al llegar a la tiza (0 y 1 en las puntas). */
export const andarCasi = (u: number): number => {
  const x = acotar(u, 0, 1);
  return 1 - (1 - x) * (1 - x);
};

/**
 * El casi: la canica que gana rueda hacia la tiza, la titila a `TITILA_R`, su tramo no roza a ningún premio y, con la
 * rival saliendo a la vez (`rival`: dónde está a cada hora desde el choque), nunca se le encima. Gasta un número del azar.
 */
function titilaDe(d: Pun, quieta: readonly Pun[], rng: () => number, rival?: { en: (tau: number) => Pun; hasta: number }): { dir: Pun; titila: Pun } {
  const r = modulo(d);
  const base = Math.atan2(d.y, d.x) + (rng() - 0.5) * 0.4;
  const radial = unitario(d);
  /** Lo más cerca que pasan la canica que gana, rodando hacia `titila`, y la rival, saliendo. */
  const conLaRival = (titila: Pun): number => {
    if (!rival) return 9;
    let m = 9;
    for (let k = 0; k <= 48; k++) {
      const tau = (rival.hasta * k) / 48;
      const u = andarCasi(tau / RODADO_CASI);
      const w = { x: d.x + (titila.x - d.x) * u, y: d.y + (titila.y - d.y) * u };
      m = Math.min(m, modulo(restar(w, rival.en(tau))));
    }
    return m;
  };
  /** Sin encimarse con la rival: los dos vidrios dibujados no se tocan (la escena los dibuja con el radio del plan). */
  const SIN_ENCIMAR = CANICA_R * 2 * 1.04;
  let mejor: { dir: Pun; titila: Pun; nota: number } | null = null;
  for (let i = 0; i < 64; i++) {
    const a = barrido(base, Math.PI / 32, i);
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    if (dir.x * radial.x + dir.y * radial.y < 0.1) continue;
    // `cruceDe` ya mide desde `d` hasta la tiza de radio TITILA_R: no se le resta nada (el casi tiene que
    // terminar sobre el aro, no a mitad de camino).
    const titila = mover(d, dir, Math.max(0.01, cruceDe(d, dir, TITILA_R)));
    const h = Math.min(...quieta.map((q) => distSeg(q, d, titila)), 9);
    const cr = conLaRival(titila);
    if (h >= HOLGURA && cr >= SIN_ENCIMAR) return { dir, titila };
    const nota = Math.min(h / HOLGURA, cr / SIN_ENCIMAR);
    if (!mejor || nota > mejor.nota) mejor = { dir, titila, nota };
  }
  return mejor ? { dir: mejor.dir, titila: mejor.titila } : { dir: radial, titila: mover(d, radial, Math.max(0.01, TITILA_R - r)) };
}

/** Mezcla en el lugar con el azar de la ronda (Fisher-Yates). */
function mezclar<T>(xs: T[], rng: () => number): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [xs[i], xs[j]] = [xs[j] as T, xs[i] as T];
  }
  return xs;
}

/** Lo que crece la canica golpeada mientras tiembla (`palpitoDe` en el arte), por lo bajo del 22 %: con eso tampoco pisa la tiza. */
export const PALPITO = 1.22;
/**
 * Hasta dónde llega el centro dibujado de una canica que juega: la tiza menos el vidrio (con su palpito) y un pelo de aire. La
 * que gana titila tocando la tiza por dentro: hasta el 21 de diciembre de 2026 se frenaba un radio antes y no se veía el peligro. Es el `LIMITE_EN_JUEGO` del arte (`bolillas-arte.test.ts` comprueba que coincidan): las tomas y el
 * foco miran donde la canica se dibuja, no donde el plan la deja (la que gana titila un poco más afuera en el plan).
 */
export const LIMITE_DIBUJO = CIRCULO_R - CANICA_R * PALPITO - 0.005;
function adentroDelDibujo(p: Pun): Pun {
  const r = modulo(p);
  if (!(r > LIMITE_DIBUJO)) return p;
  return escalar(p, LIMITE_DIBUJO / r);
}

/** La siembra: espiral sembrada de la ronda, con un aire que ninguna canica pisa. */
function siembra(m: number, rng: () => number): Pun[] {
  const DORADO = 2.39996;
  return Array.from({ length: m }, (_, j) => {
    const r = acotar(0.86 * Math.sqrt((j + 0.5) / m) + (rng() - 0.5) * 0.04, 0.2, CIRCULO_R - CANICA_R * 1.2);
    const a = j * DORADO + (rng() - 0.5) * 0.24;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
}

// ------------------------------------------------------------ la historia

/** Los premios que de verdad son de alguien de la lista, una vez cada uno y en el orden del sorteo. */
export function indicesValidos(personas: number, premios: readonly number[]): number[] {
  return [...new Set(premios.filter((i) => Number.isInteger(i) && i >= 0 && i < personas))];
}

/** Si las canicas con premio entran en el círculo con lugar para una más, la que sale. Es el tope del catálogo y de `state.ts`: once. */
export function cabenEnElCirculo(premios: number): boolean {
  return premios < CANICAS_MAX;
}

export function planBolillas(ctx: Contexto): Plan<Datos> {
  const n = ctx.nombres.length;
  const ganadores = indicesValidos(n, ctx.ganadores);
  const ganador = ganadores[0];
  if (ganador === undefined) throw new RangeError("Bolillas necesita a quien gana");
  if (!cabenEnElCirculo(ganadores.length)) throw new RangeError("Los premios no entran en el círculo");
  // La historia del director de emoción: su arco da el sabor de la cámara y del foco.
  // El plan la pide acá, antes de gastar el azar en otra cosa: así el orden es siempre el mismo.
  const historia = ctx.historia(Math.max(2, n), ganador % Math.max(2, n));
  const ganados = new Set(ganadores);

  /** La rival: un puesto que no gana; si la historia cayó en un premio, el que sigue con el azar de la ronda. */
  let rival = n > 1 ? historia.rival % n : -1;
  if (rival >= 0 && (ganados.has(rival) || rival === ganador)) {
    const otros = mezclar(
      Array.from({ length: n }, (_, i) => i).filter((i) => !ganados.has(i)),
      ctx.rng,
    );
    rival = (otros[0] ?? -1) as number;
  }

  // Los que juegan la troya: los premios, la rival y el resto con el azar de la ronda, hasta caber en el círculo.
  const juegan = new Set<number>(ganadores);
  if (rival >= 0) juegan.add(rival);
  if (n <= CANICAS_MAX) Array.from({ length: n }, (_, i) => i).forEach((i) => juegan.add(i));
  else {
    const otros = mezclar(
      Array.from({ length: n }, (_, i) => i).filter((i) => !juegan.has(i)),
      ctx.rng,
    );
    for (const i of otros) {
      if (juegan.size >= CANICAS_MAX) break;
      juegan.add(i);
    }
  }
  /**
   * Una siembra entera, con un azar: quién se sienta en cada asiento, la tanda previa, el orden de los tiros, cada turno
   * y el casi. La primera vuelta gasta el azar de la ronda en el orden de siempre; si en lo que se dibuja dos cuerpos se
   * enciman (`peorSolapeDe`), el plan arma otra con otro azar de la misma ronda (abajo).
   */
  const armar = (rng: () => number) => {
    // Cada asiento del círculo lleva una canica de una persona, en orden mezclado: a quien gana no lo delata su lugar.
    const canicas = mezclar([...juegan].sort((a, b) => a - b), rng);
    const posiciones = siembra(canicas.length, rng);
    const asientoDe = (i: number): number => canicas.indexOf(i);

    // La tanda previa: los que sobran para el círculo cruzan en oleadas (qualifier.ts), como en el sapo.
    const oleadas: Oleada[] =
      n <= CANICAS_MAX
        ? []
        : (wavesAround(n, [...juegan].sort((a, b) => a - b), rng) as number[][]).map((gente, wi) => ({
            t: T_INTRO + wi * Q_WAVE,
            gente,
          }));

    // La troya: los que saca la pegadora, de a una por tiro, en el orden sembrado; la rival al final, el cierre con la
    // canica que gana titilando sobre la tiza. Los premios no son de la tanda: nunca salen.
    const enJuego = [...new Set(canicas.filter((i) => !ganados.has(i)))];
    const orden = mezclar(enJuego, rng);
    const j = orden.indexOf(rival);
    if (rival >= 0 && j >= 0 && j !== orden.length - 1) {
      const ultima = orden.pop() as number;
      orden[j] = ultima;
      orden.push(rival);
    }

    const tUltimaOleada = oleadas.length ? (oleadas.at(-1) as Oleada).t : T_INTRO - Q_WAVE;
    const tTroya = n <= CANICAS_MAX ? T_INTRO : tUltimaOleada + CIERRA_CLAS + ENTRA_CIRC;
    // La grilla de la tanda previa (con más de doce) se queda hasta acá; después entran las canicas.
    const tGrilla = n <= CANICAS_MAX ? 0 : tUltimaOleada + CIERRA_CLAS;

    // La siembra a la vista: cada canica entra rodando desde afuera de la tiza hasta su lugar, de la más adentro a la más
    // afuera (los asientos de la espiral van de adentro hacia afuera), así ninguna cruza el lugar de otra que ya llegó.
    // Sin azar: el orden y las horas salen de los asientos.
    const entradas: Entrada[] = (() => {
      const [a, b] = n <= CANICAS_MAX ? [ENTRADAS_DESDE, ENTRADAS_HASTA] : [tGrilla + 0.1, tTroya - 0.45];
      const m = posiciones.length;
      const paso = m > 1 ? Math.min(ENTRADA_PASO_MAX, Math.max(0, b - a - RODAR_ENTRA) / (m - 1)) : 0;
      return posiciones.map((pos, j) => ({ t: a + j * paso, desde: escalar(unitario(pos), ENTRA_DESDE) }));
    })();

    // La troya, turno por turno (S23): la mano de quien tira empuja SU canica, y su canica saca a la del enemigo.
    // Las canicas se mueven: cada tirada arranca donde quedó la anterior, y nunca vuelve a su siembra.
    const vivo: Pun[] = posiciones.map((p) => ({ ...p }));
    const dentroDe = (k: number): number[] =>
      canicas
        .map((i, s) => ({ i, s }))
        .filter(({ i }) => !orden.slice(0, k).includes(i))
        .map(({ s }) => s);
    let giro = 0;
    const tiros: Tiro[] = [];
    orden.forEach((quien, k) => {
      const slot = asientoDe(quien);
      const donde = { ...(vivo[slot] as Pun) };
      // El cierre tiene su aire: su rodado se estira y antes el relator dice "último tiro", así que arranca más tarde
      // para no pisar el turno anterior.
      const ultimoTurno = k === orden.length - 1;
      const aire = ultimoTurno ? AIRE_ULTIMO : 0;
      const t = tTroya + PRIMER_TIRO + k * ENTRE_TIROS + aire;
      // Quiénes siguen adentro en este turno, y quiénes pueden tirar: todos menos a quien le toca salir.
      const dentro = dentroDe(k);
      const pueden = dentro.filter((s) => s !== slot);
      const ultimo = ultimoTurno;
      const quietaEmpuje = (mio: number): Pun[] =>
        dentro.filter((s) => s !== mio && s !== slot).map((s) => vivo[s] as Pun);
      // Con un premio, el último turno lo tira quien gana: su canica empuja a la de la rival, y de ahí sale el casi (S23). Con
      // varios se elige como en los demás turnos: hasta el 22 de diciembre de 2026 lo tiraba siempre la del primer premio, y se
      // sabía cinco segundos antes del golpe cuál era.
      const elegido = ultimo && ganados.size === 1
        ? (pueden.includes(asientoDe(ganador)) ? asientoDe(ganador) : (pueden[0] as number))
        : elegirTirador(canicas.length, pueden, vivo, dentro, slot, giro).s;
      giro = (elegido + 1) % canicas.length;
      const mio = elegido;
      const choque = { ...(vivo[mio] as Pun) };
      const emp = empujeDe(choque, donde, quietaEmpuje(mio));
      // El cierre en cámara lenta: el último turno estira su rodado y su salida (S31).
      const lento = ultimo ? LENTO_FINAL : 1;
      const vueloEmpuje = acotar((modulo(restar(emp.hasta, choque)) / RODADA_VEL) * lento, RODADA_MIN * lento, RODADA_MAX * lento);
      const tMano = t - vueloEmpuje;
      // La mano entra desde afuera sin rozar a nadie: ni a quien sigue adentro (mi canica es a la que apunta) ni a las
      // canicas de los tiros anteriores mientras se ven, saliendo o apagándose sobre la tiza. Hasta el 13 de diciembre de
      // 2026 la mano solo esquivaba a las de adentro y pasaba por encima de la que se apagaba.
      const quietaMano = [...dentro.filter((s) => s !== mio).map((s) => vivo[s] as Pun), ...salientesEn(tiros, tMano - MANO_LARGA, tMano + DERIVA_MANO)];
      const desde = largadaDe(choque, emp.dir, quietaMano, rng);
      // La salida sigue adelante sobre la línea del empuje, y tampoco roza a quien sigue adentro (S21).
      const quietaSalida = dentro.filter((s) => s !== mio && s !== slot).map((s) => vivo[s] as Pun);
      const sal = salidaAdelante(donde, emp.dir, quietaSalida);
      const fuerza = FUERZA_MIN + rng() * FUERZA_BANDA;
      const cruza = (modulo(restar(sal.tiza, donde)) / fuerza) * (ultimo ? LENTO_SALIDA : 1);
      const defo = deflexionDe(desde, choque, quietaMano, rng, { hasta: emp.hasta, vuelo: vueloEmpuje });
      vivo[mio] = { ...emp.hasta };
      tiros.push({
        tirador: canicas[mio] as number,
        mio,
        diana: quien,
        slot,
        t,
        tMano,
        desde,
        choque,
        empuje: { dir: emp.dir, donde, hasta: emp.hasta, vuelo: vueloEmpuje },
        impacto: donde,
        salida: { dir: sal.dir, tiza: sal.tiza, fuerza, vuelo: ultimo ? Math.min(ULTIMA_SALIDA, cruza) : cruza },
        deflexion: defo,
        mano: { hasta: { ...defo.hasta } },
      });
    });

    // El casi del cierre: la canica que gana empujó a la rival en el último turno (S23) y sigue rodando hasta la tiza
    // mientras la rival sale. Las dos van hacia la tiza a la vez: una cruza, la otra titila y se queda. El casi arranca
    // con el choque, así el golpe cae poco después de que la rival cruza y la duda dura hasta el final.
    const ultimoTiro = tiros.at(-1);
    const casi: Casi = (() => {
      const slot = ultimoTiro && ganados.size > 1 ? ultimoTiro.mio : asientoDe(ganador);
      const suya = canicas[slot] as number;
      const desde = { ...(vivo[slot] as Pun) };
      const premios = canicas.filter((i) => ganados.has(i) && i !== suya).map((i) => vivo[asientoDe(i)] as Pun);
      // La rival, mientras sale: dónde está a cada hora desde el choque, hasta que se apaga del otro lado de la tiza.
      const enSalida = ultimoTiro
        ? {
            en: (tau: number): Pun => {
              const largo = modulo(restar(ultimoTiro.salida.tiza, ultimoTiro.empuje.donde));
              const f = ultimoTiro.salida.vuelo > 1e-9 ? Math.min(1, tau / ultimoTiro.salida.vuelo) : 1;
              return mover(ultimoTiro.empuje.donde, ultimoTiro.salida.dir, f * largo);
            },
            hasta: Math.max(RODADO_CASI, ultimoTiro.salida.vuelo + 0.5),
          }
        : undefined;
      const r = titilaDe(desde, premios, rng, enSalida);
      return { t: ultimoTiro?.t ?? tTroya + PRIMER_TIRO, ganador: suya, slot, desde, dir: r.dir, titila: r.titila };
    })();
    return { canicas, posiciones, asientoDe, oleadas, orden, tTroya, tGrilla, entradas, tiros, casi, duracion: casi.t + GOLPE_EN };
  };

  // Nada atraviesa nada, en lo que se dibuja. Con varios premios el último turno lo tira siempre quien gana, y en un
  // círculo lleno de canicas de premio su rodado hasta la rival pasaba por encima de otra (revisión del 13 de diciembre
  // de 2026: con 12 personas y 11 premios, 18 de cada 100 rondas). Si la primera siembra encima dos cuerpos, se prueban
  // otras con el azar de la misma ronda (`ctx.azar`, que no gasta el del kit) y queda la primera limpia, o la que menos
  // encima. Sin solapes, el plan es el de siempre.
  let armado = armar(ctx.rng);
  let solape = peorSolapeDe(armado);
  for (let k = 1; solape > SOLAPE_TOLERADO && k <= SIEMBRAS; k++) {
    // `ctx.azar` da un número de 0 a 1: la semilla es de 32 bits (con `| 0` sobre el número de 0 a 1, todas valdrían 0).
    const otro = armar(sembrar(Math.floor(ctx.azar(`bolillas-siembra-${k}`) * 4294967296)));
    const s = peorSolapeDe(otro);
    if (s < solape) {
      armado = otro;
      solape = s;
    }
  }
  const { canicas, posiciones, asientoDe, oleadas, orden, tTroya, tGrilla, entradas, tiros, casi, duracion } = armado;
  /** Cuándo cruza la tiza la canica que sale en cada tiro: ahí baja el contador. */
  const cruzaDe = (t: Tiro): number => t.t + t.salida.vuelo;

  /* ------------------------------------------------------------- el show */

  const varios = ganadores.length > 1;
  const ultimo = tiros.at(-1);
  const anteultimo = tiros.at(-2);
  const datosVista = { posiciones, entradas, tiros, casi, duracion };

  // Lo que dice el relator: pocas palabras, un nombre como mucho y ningún número.
  const guion: LineaGuion[] = [
    { t: 0.3, texto: ctx.txt("intro"), calor: 0.15 },
    { t: 1.1, texto: ctx.txt("canicas"), calor: 0.25 },
  ];
  for (const o of oleadas) {
    guion.push({
      t: o.t,
      texto: ctx.txt("tanda"),
      calor: 0.3,
      prioridad: PRIORIDAD.importante,
      hecho: { tipo: "salio", quien: o.gente[0] },
      hacer: (k) => k.sonido.escalera([7, 9, 11, 12, 14]),
    });
  }
  // Quien salió, por su nombre, y el color que deja en la sal. En el último tiro, ningún nombre: las dos van hacia la tiza.
  const llamados = nombresDelJuego(ctx.nombres);
  const colores = COLOR_DEL_VIDRIO[ctx.idioma];
  const tLineaTroya = tTroya - 1.2;
  // Con tantos premios como personas nadie sale: no hay último tiro ni duda, y el relator no pregunta lo que no puede pasar.
  guion.push({ t: tLineaTroya, texto: ctx.txt(ultimo ? "troya" : "todas"), calor: 0.4, prioridad: PRIORIDAD.importante });
  tiros.forEach((t, k) => {
    guion.push({
      t: t.t,
      texto: k === tiros.length - 1 ? ctx.txt("orilla") : ctx.txt("fuera", llamados[t.diana], colores[t.slot % colores.length], k),
      calor: 0.4 + (0.45 * k) / Math.max(1, tiros.length - 1),
      prioridad: PRIORIDAD.importante,
      hecho: { tipo: "salio", quien: t.diana },
      hacer: (k2) => k2.sonido.salida(),
    });
  });
  // El último turno se anuncia con palabras y no con el anillo: con dos adentro, el anillo sobre la rival diría quién
  // gana antes de que nadie tire. La línea va antes de que la mano tire, y es la que marca, para los auditores, desde
  // dónde se decide. Con dos canicas en el círculo (dos personas) el único tiro es el último, y la línea va apenas
  // termina la presentación, sin esperar a la mano: con ella arranca la toma del último turno (`desdeUltimoTurno`).
  const soloDos = canicas.length === 2;
  const tLineaUltimo = ultimo
    ? Math.min(soloDos ? tLineaTroya + 1.25 : Math.max((anteultimo?.t ?? tLineaTroya) + 1.25, ultimo.tMano - 1.0), ultimo.tMano - 0.35)
    : null;
  if (tLineaUltimo !== null) guion.push({ t: tLineaUltimo, texto: ctx.txt("ultimo"), calor: 0.7, prioridad: PRIORIDAD.importante });
  // El casi se dice cuando la canica que gana ya está llegando a la tiza: el cuerpo lo muestra en ese momento.
  const tLineaCasi = casi.t + 1.6;
  if (ultimo) guion.push({
    t: tLineaCasi,
    texto: ctx.txt("casi"),
    calor: 0.8,
    prioridad: PRIORIDAD.importante,
    hecho: { tipo: "casi", quien: casi.ganador },
    // Del último choque al golpe, casi silencio: un viento bajo y el titileo sobre la tiza.
    hacer: (k) => k.sonido.viento(1.1, 0.2),
  });
  // Cuando la rival ya cruzó: queda una sola canica (o solo las de los premios).
  const tLineaUltima = Math.min(duracion - 0.5, Math.max(ultimo ? cruzaDe(ultimo) : casi.t, tLineaCasi + 1.1));
  guion.push({ t: tLineaUltima, texto: ctx.txt("ultima"), calor: 0.95 });
  // La bulla del círculo, cada segundo y medio, hasta el último choque.
  for (let f = 0.9; f < (ultimo?.t ?? duracion - 0.3); f += 1.5) guion.push({ t: f, hacer: (k) => k.sonido.tono(4 + (Math.floor(f / 1.5) % 2), "fondo") });
  guion.sort((a, b) => a.t - b.t);

  // El único contador, arriba a la izquierda (lo dibuja el kit): baja con las oleadas y con cada canica que cruza la
  // tiza (no con el choque: la que sale tarda en cruzar, y en el cierre la duda dura hasta que cruza), y llega a 1.
  const salidas = [...oleadas.flatMap((o) => o.gente.map(() => o.t)), ...tiros.map(cruzaDe)];
  // Con varios premios se queda en cuántos ganan: con tres canicas en el círculo, un 1 diría que dos de las que ganan salieron.
  const cuenta = marcadorPorSalidas(n, salidas, Infinity);
  const marcador = (t: number): number => Math.max(ganadores.length, cuenta(t));

  // Lo que pasó, para la prueba del niño: empezó, cruzó una oleada, entró la troya, salió una canica,
  // la última llega a la tiza, titila, y con el golpe gana.
  const eventos: { desde: number; tipo: TipoPaso; quien?: number }[] = [
    { desde: 0, tipo: "empezo" },
    ...oleadas.map((o) => ({ desde: o.t, tipo: "salio" as const, quien: o.gente[0] })),
    { desde: tTroya, tipo: "empezo" },
    ...tiros.map((t) => ({ desde: t.t, tipo: "salio" as const, quien: t.diana })),
    ...(ultimo ? [{ desde: tLineaCasi, tipo: "casi" as const, quien: casi.ganador }] : []),
    { desde: duracion, tipo: "gano" as const, quien: ganador },
  ];
  eventos.sort((a, b) => a.desde - b.desde);

  const respuestas = (t: number): Respuestas => {
    const ult = eventos.filter((e) => e.desde <= t).at(-1) ?? (eventos[0] as (typeof eventos)[number]);
    return {
      adelante: { quienes: adentro({ n, oleadas, tiros }, t), lugar: "centro" },
      hacia: "centro",
      progreso: acotar(t / duracion, 0, 1),
      paso: { tipo: ult.tipo, quien: ult.quien, desde: ult.desde },
    };
  };

  /**
   * La caja de las canicas que siguen en el círculo en el último turno: la que tira y la rival mientras la rival se ve, y
   * con varios premios también las otras canicas de premio. Así la toma no depende de quién gana antes del golpe: con un
   * premio son las dos únicas que quedan, y con varios la del primer premio no se separa de las demás. Hasta el 13 de
   * diciembre de 2026 encuadraba solo a la que tira y a la rival: con varios premios señalaba a la del primero y dejaba
   * afuera a las otras justo cuando el relator decía que se quedaban.
   */
  const lasQueQuedan = (k: Kit, tt: number): Caja[] => {
    const p = k.pantalla();
    if (!ultimo) return [cajaDelCirculo(p)];
    const cajas = [cajaDeCanica(p, adentroDelDibujo(trayectoriaDe(datosVista, ultimo.mio, tt).p))];
    if (tt < cruzaDe(ultimo) + 0.4) cajas.push(cajaDeCanica(p, trayectoriaDe(datosVista, ultimo.slot, tt).p));
    for (const i of ganadores) {
      const s = asientoDe(i);
      if (s >= 0 && s !== ultimo.mio) cajas.push(cajaDeCanica(p, adentroDelDibujo(trayectoriaDe(datosVista, s, tt).p)));
    }
    return cajas;
  };

  /**
   * Las canicas de premio, todas juntas y con lugar para sus nombres. Con pocas, el cierre las lleva a la parte de abajo de la
   * pantalla antes del golpe: el cartel de varios premios es alto y les caía encima a las de arriba (22 de diciembre de 2026).
   * Van todas en la misma caja, así que la toma no dice cuál es la del primero.
   */
  const pocosPremios = varios && ganadores.length <= A_LA_VISTA;
  const lasDePremio = (k: Kit, tt: number): Caja => {
    const p = k.pantalla();
    return crecer(unir(ganadores.map((i) => cajaDeCanica(p, adentroDelDibujo(trayectoriaDe(datosVista, asientoDe(i), tt).p)))), 24 * p.k);
  };
  const bajoElCartel = (k: Kit): Zona => franjaDelCierre(k.pantalla(), k.S?.placaBajo?.(ganadores.length));
  /** Desde cuándo se arma el cierre: cuando la canica que gana llega a la tiza. */
  const tCierre = casi.t + RODADO_CASI * 0.75;

  /**
   * Cuándo arranca la toma del último turno: `PERSEC_ENTRA` antes de que la mano pegue. Con dos canicas en el círculo
   * (dos personas), con la línea "¡Último tiro!", que llega apenas termina la presentación: ese tiro es el primero y el
   * último, encuadrar a las dos únicas canicas no dice nada y no hay otra saliendo que quede fuera de cuadro. Hasta el 13
   * de diciembre de 2026 la toma esperaba a la mano, y con dos personas la pantalla quedaba quieta desde que entraba la
   * segunda canica: 4 s del show, con el reloj estirado 2,2 veces (`audit-rigor`). La cámara no se puede acercar antes:
   * el círculo entero es la meta y ya llena la franja libre. Con más canicas espera a la mano, como siempre: la revisión
   * del 13 de diciembre de 2026 vio que, con varios premios, adelantarla señalaba un segundo antes cuál era la del primero.
   */
  const desdeUltimoTurno = !ultimo ? tTroya : soloDos && tLineaUltimo !== null ? tLineaUltimo : ultimo.tMano - PERSEC_ENTRA;

  const momentos: Momentos = {
    // Plano entero mientras cada uno se busca: las canicas entran rodando con su nombre y, con más de doce, la grilla
    // de la tanda previa suma su color por oleadas.
    presentacion: {
      hasta: n <= CANICAS_MAX ? T_INTRO : tGrilla,
      toma: planoEntero((k) => {
        const p = k.pantalla();
        return { x: 0, y: p.top, w: p.w, h: p.bottom - p.top };
      }),
    },
    // Desde que hay juego el círculo entero queda a la vista, y **quieto**: la cámara no persigue cada tiro, porque
    // cuando la toma se corría con cada choque la sala veía moverse a todas las canicas de la escena (S29). El único
    // movimiento de cámara de la troya es el último turno, y después la tensión.
    tomas: [
      { desde: n <= CANICAS_MAX ? T_INTRO : tGrilla, toma: planoSobre((k) => [cajaDelCirculo(k.pantalla())], { margen: 30, zoomMax: 1.35 }) },
      // El último turno: la toma encuadra a las canicas que quedan, la que tira y la rival (y las de premio), para ver el
      // choque. Antes encuadraba solo a la que gana y la delataba antes del golpe (revisión del 8 de noviembre de 2026).
      { desde: desdeUltimoTurno, toma: planoSobre(lasQueQuedan, { margen: 70, zoomMax: 1.7 }) },
    ],
    // La tensión arranca con el choque del último turno: mientras la rival sale, encuadra a las dos; cuando la rival
    // cruzó, la que gana sigue sola rodando a la tiza y titilando, y el show termina con la bolilla en grande (S32). Con
    // varios premios encuadra también a las otras de premio, que se quedan: ninguna se separa antes del golpe.
    tension: {
      desde: ultimo?.t ?? casi.t,
      toma: (k, t) => {
        const plano = planoSobre(lasQueQuedan, { margen: 40, zoomMax: 2.6 })(k, t);
        if (pocosPremios && t >= tCierre) return { ...plano, caja: lasDePremio(k, t), zona: bajoElCartel(k) };
        if (varios || t < tCierre || !("caja" in plano)) return plano;
        // Desde que llega a la tiza, la canica va en la parte de abajo de la pantalla: arriba va a salir el cartel. Con la canica
        // en el medio, el cartel le caía encima y la escena pegaba un salto para destaparla.
        const p = k.pantalla();
        return { ...plano, zona: { x0: 0, y0: p.top + (p.bottom - p.top) * 0.32, x1: p.w, y1: p.bottom } };
      },
    },
    // La meta de este juego es el círculo de tiza: ninguna toma lo suelta mientras se juega, salvo en el último tiro. Desde que la canica que
    // gana llega a la tiza, la meta es ese pedazo de tiza, donde se decide si cruza: así el golpe se puede acercar. El
    // pedazo va alrededor de donde se dibuja la canica (`adentroDelDibujo`), no de donde la deja el plan. Con varios
    // premios la meta sigue siendo el círculo entero: acercarse a la tiza de la del primero diría cuál es antes del golpe. Con
    // pocos premios, en el cierre son las canicas de premio, todas juntas (`lasDePremio`).
    meta: (k, t) => {
      const p = k.pantalla();
      const ahora = Number.isFinite(t) ? (t as number) : 0;
      if (pocosPremios && ahora >= tCierre) return lasDePremio(k, ahora);
      if (varios || !ultimo || ahora < desdeUltimoTurno) return cajaDelCirculo(p);
      const m = mapeoDe(p);
      if (ahora < tCierre) {
        // El último tiro se ve de más cerca: la meta es el pedazo del círculo donde pasa todo, desde las dos canicas hasta los
        // dos puntos de la tiza adonde van. Los dos entran igual, así que no dice cuál se queda.
        const ps = [ultimo.choque, ultimo.empuje.donde, ultimo.salida.tiza, adentroDelDibujo(casi.titila)].map((q) => aMundo(m, q));
        const aire = 0.3 * m.e;
        const xs = ps.map((q) => q.x);
        const ys = ps.map((q) => q.y);
        const caja = { x: Math.min(...xs) - aire, y: Math.min(...ys) - aire, w: Math.max(...xs) - Math.min(...xs) + 2 * aire, h: Math.max(...ys) - Math.min(...ys) + 2 * aire };
        // Nunca más grande que el círculo, que es lo que ya entra entero en la pantalla.
        const cc = cajaDelCirculo(p);
        const x = Math.max(cc.x, caja.x);
        const y = Math.max(cc.y, caja.y);
        return { x, y, w: Math.min(cc.x + cc.w, caja.x + caja.w) - x, h: Math.min(cc.y + cc.h, caja.y + caja.h) - y };
      }
      const c = aMundo(m, adentroDelDibujo(casi.titila));
      const r = 0.22 * m.e;
      // El pedazo de tiza alrededor de la canica, sin salirse de la caja del círculo (que ya entra en la pantalla).
      const cc = cajaDelCirculo(p);
      const x0 = Math.max(cc.x, c.x - r);
      const y0 = Math.max(cc.y, c.y - r);
      const x1 = Math.min(cc.x + cc.w, c.x + r);
      const y1 = Math.min(cc.y + cc.h, c.y + r);
      return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
    },
    // Dónde está la canica que gana en la pantalla (en su titileo de la orilla): el foco se enciende ahí, y el director
    // la protege debajo del cartel. En píxeles de la pantalla, como en todos los juegos: hasta el 13 de diciembre de 2026
    // daba el punto del mundo, y con el golpe acercado la cámara protegía otro lugar y dejaba a quien gana afuera.
    foco: (k) => {
      const p = k.pantalla();
      const t = Number.isFinite(k.t) ? k.t : duracion;
      const c = adentroDelDibujo(trayectoriaDe(datosVista, asientoDe(ganador), t).p);
      const m = mapeoDe(p);
      const w = aMundo(m, c);
      const s = k.cam.toScreen(w.x, w.y, p.w, p.h);
      const z = Math.max(0.3, k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x);
      // El foco se mide sobre la canica, no sobre un cuerpo de persona: con 40 unidades el resplandor del cierre se
      // comía la escena en el teléfono (S32). Acá quien gana es un vidrio chico.
      // Lo rodea con aire: más grande no entra entre el cartel y el relator, y el cartel le quedaba encima.
      return { x: s.x, y: s.y, r: CANICA_R * 1.7 * m.e * z };
    },
    // Con pocos premios, el cartel no tapa a ninguna de las que ganan. Con uno, alcanza con el foco.
    protegido: (k) => (pocosPremios ? { caja: lasDePremio(k, Number.isFinite(k.t) ? k.t : duracion), zona: bajoElCartel(k) } : null),
  };

  const datos: Datos = { n, ganador, ganadores, rival, canicas, posiciones, entradas, tGrilla, orden, oleadas, tTroya, tiros, casi, duracion };

  return {
    duracion,
    arco: historia.arc,
    sentido: "centro",
    marcador,
    quedanAlFinal: ganadores.length,
    // Con varios premios `duracion` es el golpe del último lugar, y el cartel sale con el del primero, con todos los nombres.
    // La pantalla no se pone blanca ni caen papelitos: acá el golpe es el color que se abre en la sal.
    alCoronar: { destello: 0, sinPapelitos: true, ...(varios ? { golpeEn: golpesDePremios(ganadores.length, n).golpeEn, renglonesJuntos: true } : {}) },
    respuestas,
    momentos,
    guion,
    // El momento decisivo: desde que la mano tira el último turno se ve quién empuja a quién. Antes, nada nombra a
    // quien gana: el último tiro no lleva anillo, y la toma de ese turno encuadra a las dos canicas.
    decisivo: ultimo ? momentoDecisivo(ultimo.tMano - PERSEC_ENTRA, ultimo.t) : momentoDecisivo(casi.t),
    // Con la última mano a la vista ya se sabe quién empuja y quién se va.
    seVe: ultimo ? ultimo.tMano : casi.t,
    video: finalDeLasBolillas(datos),
    marcas: { bolillas: `${n}/${canicas.length}` },
    datos,
  };
}

/* --------------------------------------------------- para las escenas */

/** En qué segundo sale del juego la persona `i`: su oleada, su tiro, o `null` si gana (se queda adentro). */
export function salidaDe(d: Pick<Datos, "oleadas" | "tiros">, i: number): number | null {
  for (const o of d.oleadas) if (o.gente.includes(i)) return o.t;
  for (const t of d.tiros) if (t.diana === i) return t.t;
  return null;
}

/** Cuánto antes de tocar su canica la mano todavía no aparece: ni se posa la mira ni se mueve la cámara. */
const SIN_LA_MANO = 1.05;
/** Lo que le falta a la canica de quien tira para tocar a la otra, en la foto del video. */
const A_UN_DEDO = 0.1;

/**
 * Cómo termina, para el video del sorteo: la anteúltima tirada, con la canica a un dedo de la otra. Todas siguen enteras y separadas, y
 * todavía no apareció la última mano, que es la de quien gana. Con una sola tirada, justo antes de que aparezca. Sin tiradas, del casi.
 */
export function finalDeLasBolillas(d: Pick<Datos, "tiros" | "casi">): FinalParaElVideo {
  const ultimo = d.tiros.at(-1), antes = d.tiros.at(-2), hasta = ultimo ? ultimo.tMano - SIN_LA_MANO : d.casi.t - 0.1;
  return { foto: Math.max(0, antes ? Math.min(antes.t - A_UN_DEDO, hasta) : hasta) };
}

/** Quiénes siguen adentro en el segundo `t`, en el orden de la lista. */
export function adentro(d: Pick<Datos, "n" | "oleadas" | "tiros">, t: number): number[] {
  return Array.from({ length: d.n }, (_, i) => i).filter((i) => {
    const s = salidaDe(d, i);
    return s === null || t < s;
  });
}

/**
 * Quiénes llevan su nombre pegado a la canica en el segundo `t`: cada canica desde que entra al círculo hasta que la
 * sacan, toda la troya. Es la regla del niño (el nombre pegado al cuerpo): hasta el 13 de diciembre de 2026 los nombres
 * se veían solo en la presentación y con tres o menos adentro, y un chico no sabía de quién era cada canica (ni nadie,
 * con cuatro premios o más). La que sale lleva su nombre hasta la tiza; ahí la escena lo deja donde cruzó
 * (`nombresQueSalen`). Pura: misma hora, mismos nombres, en la 2D y en la 3D.
 */
export function nombresDe(d: Pick<Datos, "canicas" | "entradas" | "tiros">, t: number): number[] {
  return d.canicas.filter((i, slot) => {
    const en = d.entradas[slot];
    if (en && t < en.t) return false;
    const tiro = d.tiros.find((x) => x.slot === slot);
    return !tiro || t < tiro.t + tiro.salida.vuelo;
  });
}

/** Con qué número pide la escena, a la vista en 3D, el punto de la tiza por donde salió la canica de un asiento. */
export const TIZA_DE = 1000;

/** Cuánto acompaña el nombre a la canica que salió, desde que cruza la tiza: vuelve con ella a la mano de su dueño. */
export const NOMBRE_SALIDA = 1.9;

/** Los nombres que van con su canica de vuelta a la mano en el segundo `t`, con cuánto se ven (de 1 a 0). */
export function nombresQueSalen(d: Pick<Datos, "tiros">, t: number): { persona: number; slot: number; donde: Pun; velo: number }[] {
  const out: { persona: number; slot: number; donde: Pun; velo: number }[] = [];
  for (const tiro of d.tiros) {
    const cruza = tiro.t + tiro.salida.vuelo;
    if (t < cruza || t >= cruza + NOMBRE_SALIDA) continue;
    const edad = t - cruza;
    out.push({ persona: tiro.diana, slot: tiro.slot, donde: tiro.salida.tiza, velo: edad < NOMBRE_SALIDA - 0.4 ? 1 : (NOMBRE_SALIDA - edad) / 0.4 });
  }
  return out;
}

export type EstadoCanica = "dentro" | "vuela" | "afuera" | "titila";

/** Dónde está la canica de un asiento en el segundo `t`, y qué le pasa: para la 2D y la 3D por igual. */
export function trayectoriaDe(
  d: Pick<Datos, "posiciones" | "tiros" | "casi" | "duracion"> & { entradas?: readonly Entrada[] },
  slot: number,
  t: number,
): { p: Pun; estado: EstadoCanica } {
  // La entrada: antes de su hora espera afuera de la tiza (la escena no la dibuja), y rueda hasta su lugar frenándose.
  const en = d.entradas?.[slot];
  const lugar = d.posiciones[slot] ?? { x: 0, y: 0 };
  if (en && t < en.t + RODAR_ENTRA) {
    if (t < en.t) return { p: { ...en.desde }, estado: "afuera" };
    const u = andarCasi((t - en.t) / RODAR_ENTRA);
    return { p: { x: en.desde.x + (lugar.x - en.desde.x) * u, y: en.desde.y + (lugar.y - en.desde.y) * u }, estado: "vuela" };
  }
  // Primero lo que le pasa a la canica: si ya salió, vuela; si le toca salir, espera donde quedó.
  const salida = d.tiros.find((x) => x.slot === slot);
  if (salida && t >= salida.t) {
    const f = salida.salida.vuelo > 1e-9 ? Math.min(1, (t - salida.t) / salida.salida.vuelo) : 1;
    const largo = modulo(restar(salida.salida.tiza, salida.empuje.donde));
    return { p: mover(salida.empuje.donde, salida.salida.dir, f * largo), estado: f >= 1 ? "afuera" : "vuela" };
  }
  // Las canicas se mueven (S23): cada turno en que esta canica empuja la deja en otro lado, y el siguiente arranca
  // de ahí. Antes de su primer empuje está en su lugar de la siembra.
  let p = d.posiciones[slot] ?? { x: 0, y: 0 };
  for (const tiro of d.tiros) {
    if (tiro.mio !== slot) continue;
    if (t < tiro.tMano) break;
    if (t >= tiro.t) {
      p = tiro.empuje.hasta;
      continue;
    }
    const f = tiro.t > tiro.tMano ? (t - tiro.tMano) / (tiro.t - tiro.tMano) : 1;
    const suave = f * f * (3 - 2 * f);
    return {
      p: { x: tiro.choque.x + (tiro.empuje.hasta.x - tiro.choque.x) * suave, y: tiro.choque.y + (tiro.empuje.hasta.y - tiro.choque.y) * suave },
      estado: "vuela",
    };
  }
  if (d.casi.slot === slot && t >= d.casi.t) {
    // Sale rodando con el empuje del choque y se frena al llegar a la tiza (`andarCasi`), en `RODADO_CASI` segundos.
    const u = andarCasi((t - d.casi.t) / RODADO_CASI);
    return { p: { x: d.casi.desde.x + (d.casi.titila.x - d.casi.desde.x) * u, y: d.casi.desde.y + (d.casi.titila.y - d.casi.desde.y) * u }, estado: "titila" };
  }
  return { p, estado: "dentro" };
}

/* ------------------------------------------------ lo que se dibuja, para el plan */

/** Los radios con que la escena dibuja el vidrio y la canica de la mano (`RADIO_VIDRIO` y `RADIO_MANO` en el arte). */
const R_VIDRIO = CANICA_R * 2 * 0.5;
const R_MANO = CANICA_R * 2 * 0.42;
/**
 * Desde cuánto se ve un cuerpo que se apaga: el que se ve menos que esto ya no cuenta como encimado. Lo usan también
 * la medida de `?auditar=fisica` en la escena y la prueba del dibujo.
 */
export const SE_VE = 0.3;
/** El solape que el plan tolera sin el palpito del golpe: con él, lo dibujado queda por debajo del 12 % de audit-fisica. */
export const SOLAPE_TOLERADO = 0.01;

/** Un cuerpo dibujado: dónde, de qué radio, cuánto se ve, y de quién es (el asiento de la canica, o -1 la de la mano). */
export interface CuerpoDibujado {
  p: Pun;
  r: number;
  velo: number;
  quien: number;
}

/**
 * Los cuerpos que se dibujan en el segundo `t`: cada canica (en juego, apretada adentro de la tiza; entrando o saliendo,
 * donde está; antes de entrar o ya apagada, ninguna) y la canica de la mano. Es la misma cuenta que `dibujoDe` y
 * `canicaDeManoDe` del arte, sin la palpitación del golpe: el plan no puede importar el arte, y `bolillas-arte.test.ts`
 * comprueba que coincidan.
 */
export function cuerposDelPlan(
  d: Pick<Datos, "posiciones" | "tiros" | "casi" | "duracion"> & { entradas?: readonly Entrada[] },
  t: number,
): CuerpoDibujado[] {
  const out: CuerpoDibujado[] = [];
  for (let slot = 0; slot < d.posiciones.length; slot++) {
    const tray = trayectoriaDe(d, slot, t);
    const salida = d.tiros.find((x) => x.slot === slot);
    if (salida && t >= salida.t) {
      const cruza = salida.t + salida.salida.vuelo;
      if (t < cruza + APAGA_SALIDA) out.push({ p: tray.p, r: R_VIDRIO, velo: t <= cruza ? 1 : 1 - (t - cruza) / APAGA_SALIDA, quien: slot });
      continue;
    }
    const en = d.entradas?.[slot];
    if (en && t < en.t) continue;
    out.push({ p: en && t < en.t + RODAR_ENTRA ? tray.p : adentroDelDibujo(tray.p), r: R_VIDRIO, velo: 1, quien: slot });
  }
  for (const tiro of d.tiros) {
    const larga = tiro.tMano - MANO_LARGA;
    if (t < larga || t >= tiro.tMano + DERIVA_MANO) continue;
    const contacto = contactoDe(tiro.desde, tiro.choque);
    if (t < tiro.tMano) {
      const u = tiro.tMano > larga ? (t - larga) / (tiro.tMano - larga) : 1;
      out.push({ p: sumar(tiro.desde, escalar(restar(contacto, tiro.desde), u)), r: R_MANO, velo: 1, quien: -1 });
    } else {
      const u = (t - tiro.tMano) / DERIVA_MANO;
      const s = u * u * (3 - 2 * u);
      out.push({ p: sumar(contacto, escalar(restar(tiro.mano.hasta, contacto), s)), r: R_MANO, velo: u < 0.6 ? 1 : Math.max(0, 1 - (u - 0.6) / 0.4), quien: -1 });
    }
    // Una sola mano a la vez, como en el arte: la del primer tiro cuya ventana cubre `t`.
    break;
  }
  return out;
}

/**
 * Lo más que se enciman dos cuerpos que se ven, en fracción de la suma de sus radios, mirando cada `paso` segundos de
 * todo el show. Sin la palpitación del golpe (que agranda un 22 % la canica golpeada mientras tiembla).
 */
export function peorSolapeDe(
  d: Pick<Datos, "posiciones" | "tiros" | "casi" | "duracion"> & { entradas?: readonly Entrada[] },
  paso = 0.04,
): number {
  let peor = 0;
  for (let t = 0; t <= d.duracion + 0.5; t += paso) {
    const cs = cuerposDelPlan(d, t).filter((c) => c.velo >= SE_VE);
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i] as CuerpoDibujado;
        const b = cs[j] as CuerpoDibujado;
        const min = a.r + b.r;
        const solape = (min - modulo(restar(a.p, b.p))) / min;
        if (solape > peor) peor = solape;
      }
    }
  }
  return peor;
}
