import { LEGIBLE } from "./letra";
import { CanvasSource, Container, Graphics, Texture } from "pixi.js";
import { drawAvatar } from "../../avatar";
import { clave } from "../../personajes/clave";
import { colorDePersona } from "../../personajes/color";
import { T, getLang, t } from "../../i18n";
import { auditaCon, paceFactor, setGameLength, type Beacon } from "../../state";
import { beep, beepFor, fanfare, hum, note, wind } from "../../sound";
import { enOrden, writeStory } from "../drama";
import { WINNER_HOLD, clamp, ease, winnersLabel } from "../overlay";
import { nombresDelJuego } from "../nombres";
import { dentro, montadas as pisa, unir, type Caja, type Zona } from "./encuadre";
import { caraDeQuien, nombresDeQuienesGanan, ponerNombres } from "./nombres-de-quienes-ganan";
import { exponerNino } from "./nino";
import { LATE, LOS_DEMAS, NOMBRE_SIN_COLOR, POCAS, TIEMPOS, aQuienMiran, apurar, carasDeQuienesSiguen, conFicha, conHaz, laLuzQueMas, latido, luzDelContador, type EnLaPantalla, type Sale } from "./salida";
import { crearSalidas } from "./salida-vista";
import { lugarDe } from "./kit/respuestas";
import { pintarMarcas } from "./kit/marcador-vista";
import { FORMA_TROMPO, respuestasTrompo, type PlanDelTrompo } from "./trompo-nino";
import { AL_FRENTE, CABECEA, SALE_ANTES, SUBE, VUELVE, acercaAlPrimero, conNombreEnElFinal, cuandoLoEngancha, cuandoSuben, entraEnLaToma, entranEnLaTiza, horaDeSalir, losQueLlegan, lugaresDelFinal, paraLosGolpes, radioDeTrompo, rondaDe, sitioDeEntrada, terminaConVarios, type Lugar, type Salida } from "./trompo-historia";
import { caraDelShow, conMundo } from "../cara";
import { conPersonas } from "../cara-de-respaldo";
import { medidasContador, CREAM, INK, MONO, YELLOW, contorno, hash, mountPixi, type PixiStage } from "./stage";
import { cajaDelContador, letraDelContador, textoDelContador } from "../placas";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { decisivo as momentoDecisivo } from "./decisivo";
import type { Montaje3D, Vista3D } from "../tres/tipos";
import type { EntradaTrompo, ImpactoEntrada, PolvoEntrada, TrompoEntrada } from "../tres/trompo-3d";

/**
 * Trompo.
 *
 * El juego de patio de media Latinoamérica: un círculo de tiza en el suelo,
 * cada participante tira su trompo adentro y bailan. Después empiezan los
 * choques, los trompos se sacan del ruedo o se quedan sin cuerda y se caen,
 * hasta que quedan dos en un mano a mano. Gana el último que sigue bailando.
 *
 * **La historia** (`trompo-historia.ts`): cada quien tira su trompo y se queda con la piola en la mano. A quien le sacan el suyo, o
 * se le acaba la cuerda, lo pesca con la piola y le vuelve al puño, prendido. El último sube girando a la palma de su dueño. Con dos
 * premios o más llegan al final quienes ganan y una persona más, bailan en ronda, y suben a la palma del último premio al primero. Si
 * ganan todas las personas que juegan, no hay nadie de más: ninguna se cae.
 *
 * Nada de esto decide nada: el orden en que salen está sembrado con la ronda
 * y la ganadora va primera en esa lista, así que nunca la sacan. La rival del
 * director de emoción es la que llega al mano a mano, la que la sala cree que
 * gana. Los arcos se ven así:
 *
 * - **susto**: en el mano a mano uno de los dos cabecea fuerte, casi se cae y
 *   se endereza. Cuál de los dos, sorteado: la mitad de las veces el que gana.
 * - **remontada**: a mitad de los choques a uno le pegan, lo mandan contra la
 *   tiza y vuelve. Se sortea entre los que siguen bailando un buen rato (el
 *   que gana, la rival y los que salen más tarde).
 * - **duelo**: un choque más en el mano a mano.
 * - **tapada**: baila callada contra el borde y la cámara nunca la busca.
 *
 * **Los choques son de verdad.** Hasta el 29 de septiembre de 2026 el que
 * salía volaba solo, con chispas en la mitad del camino entre dos trompos que a
 * veces ni se tocaban. Ahora cada golpe tiene un trompo que lo da: lo acecha,
 * se echa atrás, embiste, y el golpe pasa cuando los dos se tocan. La física
 * del contacto es la de dos masas con rebote, y el giro desvía el golpe de
 * costado, como pasa con dos trompos de verdad. Encima de eso va lo que hace
 * que un golpe se sienta en una sala: la parada de un instante, el destello, la
 * estrella, la onda en el piso, las chispas que salen de costado, el que sale
 * volando y rebota, el polvo, la estela y, en el último choque del mano a mano,
 * la cámara lenta. `scripts/audit-choques.mjs` comprueba cada toque.
 *
 * Las posiciones viven en el disco unidad del ruedo, así que cambiar el
 * tamaño de la pantalla no cambia la física. El suelo se ve en perspectiva:
 * el ruedo es una elipse.
 */

const DT = 1 / 120;
const T_THROW = 2.2;
const T_FIGHT = 4.6;
const SQUASH = 0.55;
/** El radio de la tiza, en el disco del ruedo. */
const LIM = 0.9;

/*
 * Un golpe, en segundos de juego antes del contacto: el que pega se elige a
 * los 0,8 y acecha, a los 0,34 se echa atrás para tomar impulso y a los 0,24
 * embiste. Si algo se cruza y no llega a tocar en 0,3 s de margen, el golpe se
 * da igual y queda anotado como forzado, para que el auditor lo cuente.
 */
const PLAN = 0.8;
const WIND = 0.34;
const DASH = 0.24;
const GRACE = 0.3;
/** Lo más lento que embiste, en radios del ruedo por segundo. */
const DASH_MIN = 2.4;
/** En el mano a mano los dos se echan atrás a los 0,3 s y embisten a los 0,18. */
const D_WIND = 0.3;
const D_DASH = 0.18;
/** La parada del golpe, el cuadro congelado del animé, en segundos de juego. */
const STOP_KICK = 0.055;
const STOP_CLASH = 0.08;
const STOP_LAST = 0.11;
/** La cámara lenta del último choque: al 30% durante 0,6 s. */
const SLOW = 0.3;
const SLOW_DUR = 0.6;
/** La vista 3D dice dónde está el trompo `id` con `pantallaDe(id)`, y la cara de su persona con `pantallaDe(PERSONA - id)`. */
const PERSONA = -1;
/** Lo más que tarda un trompo en volver a la mano: así las fichas grandes que se eligen de antemano entran de verdad. Y cuándo se ve que el que casi sale se queda. */
const EN_LA_MANO = CABECEA + VUELVE, SE_QUEDA = 0.45;
/** Lo que cabecea el que se quedó sin cuerda antes de acostarse. */
const WOBBLE_T = CABECEA;
/** La gravedad del que sale volando, en radios del ruedo por segundo al cuadrado. */
const G = 7;
/** Lo que pesa el que embiste contra uno quieto. */
const M_HIT = 1.6;

type Phase = "throw" | "dance" | "fight" | "duel" | "crown" | "dead";
type OutKind = "kick" | "fall";
/** `kick` lo saca del ruedo, `glance` le pega de refilón y se cae, `spent` se queda sin cuerda solo, `edge` es la remontada. */
type HitKind = "kick" | "glance" | "spent" | "edge";

interface Top {
  idx: number;
  x: number; y: number; vx: number; vy: number;
  ph: number; rate: number; wob: number; wobPh: number; tilt: number;
  land: number; alive: boolean; out: number; kind: OutKind; fallDir: number;
  /** El que sale volando: altura, giro en el aire, piques y cuándo tocó el piso. */
  z: number; vz: number; rot: number; spin: number; bounces: number; groundAt: number;
  /** El último golpe que dio o recibió, en la hora de los efectos, y cuánto se inclina al embestir. */
  hitAt: number; hitPow: number; lean: number;
  /** Cuándo se prendió en blanco: solo en los golpes, no en los roces. */
  flashAt: number;
  /** Cuándo cabeceó en su casi del mano a mano (en la hora del juego): se inclina y la cámara lo mira. */
  casiAt: number;
  /** Las últimas posiciones para la estela, de a tres: x, y, altura. */
  trail: number[];
  gone: boolean;
  /** De dónde y con qué velocidad salió: el vuelo de vuelta a la mano sale de acá (`trompo-historia.ts`), no de la física. */
  sale: Salida | null;
  /** De qué lado del trompo va su nombre. */
  lado: number;
  /** Si al salir lleva su nombre un rato: así cada uno ve cuándo se va el suyo. */
  tagOut?: boolean;
  view?: Container; glint?: Graphics; marks?: Graphics; flash?: Graphics; chip?: Container; outChip?: Container;
}
interface Hit { at: number; victim: number; kind: HitKind; stop: number; done: boolean }
interface Charge { hit: Hit; hitter: Top; victim: Top; aimX: number; aimY: number }
/** Un golpe para dibujar. `tier`: 0 un roce, 1 un golpe, 2 un golpe con parada, 3 un choque del mano a mano. */
interface Impact { x: number; y: number; at: number; pow: number; nx: number; ny: number; seed: number; tier: 0 | 1 | 2 | 3 }
interface Dust { x: number; y: number; at: number; pow: number; seed: number }
/** Lo que anota cada golpe para `scripts/audit-choques.mjs`. */
interface Choque {
  t: number; tipo: "saca" | "roza" | "borde" | "duelo"; victim: number; hitter: number;
  gap: number; vrel: number; dvV: number; dvH: number; forced: boolean; tier: number; stop: number;
}

function lighten(c: number, f: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const m = (v: number): number => Math.round(v + (255 - v) * f);
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

/**
 * `tres`: la vista en 3D (src/games/tres/README.md), que se ve por defecto en los equipos que pueden (`?motor=3d` solo la
 * fuerza). Si está, el lienzo queda transparente y debajo se
 * dibuja el ruedo y los trompos; todo lo que decide el juego sigue acá, y los nombres, el relator, el cartel y el
 * foco siguen siendo de PixiJS. Sin `tres`, el trompo es el de siempre.
 */
export async function trompoPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tres?: Montaje3D<EntradaTrompo>): Promise<void> {
  const winnerIdx = winners[0] ?? 0;
  let skipFn = (): void => {};
  const st = await mountPixi(beacon, done, () => skipFn(), { transparente: !!tres });
  if (!st) {
    done();
    return;
  }
  const S: PixiStage = st;
  const { rng, cam } = S;
  // El 3D, si hay y arranca: apaga el fondo, el suelo y los trompos del 2D (en `build`) y dibuja debajo.
  let v3: Vista3D<EntradaTrompo> | null = null;
  v3 = enchufar3D(S, tres, volverA2D);
  /** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): el patio, la tiza y los trompos del 2D vuelven en el mismo show. */
  function volverA2D(): void {
    v3 = null;
    S.bg.visible = true;
    build();
  }
  const n = names.length;
  /** Cómo se llama cada uno en las fichas y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const cortos = nombresDelJuego(names);
  const story = writeStory(rng, Math.max(2, n), winnerIdx % Math.max(2, n));
  S.mark("arco", story.arc);
  /** Con dos premios o más el juego termina con todos los que ganan bailando: llegan al final ellos y una persona más. */
  const varios = terminaConVarios(winners.length, n), premiados = new Set(varios ? winners : [winnerIdx]);
  /** De los que ganan, los que llegan al final bailando: con más premios que lugar en el ruedo, los primeros. */
  const llegan = varios ? losQueLlegan(winners, n) : [winnerIdx], gana = new Set(llegan);
  /** Ganan y llegan todas las personas que juegan (los premios que faltaban, o el mismo premio para todas): nadie se cae, y bailan hasta el cartel. */
  const todosGanan = varios && gana.size >= n;
  // Ahí no hay una persona de más: el lugar de la rival en los choques es el de quien gana el último premio. Si ganan todas y no
  // entran en el ruedo, la persona de más es una de las que ganan: vuelve a la mano, y se pone de oro con el cartel.
  const rivalIdx = todosGanan ? llegan[llegan.length - 1] as number
    : varios && premiados.has(story.rival)
    ? ((libres) => libres[Math.floor(hash(story.rival, 77) * libres.length)] as number)(names.map((_, i) => i).filter((i) => !(premiados.size < n ? premiados : gana).has(i)))
    : n >= 2 ? (story.rival === winnerIdx ? (winnerIdx + 1) % n : story.rival % n) : winnerIdx;
  const finIdx = todosGanan ? [...llegan] : varios ? [...llegan, rivalIdx] : [winnerIdx, rivalIdx], M = finIdx.length;

  // El orden de salida: la ganadora primera, la rival segunda, el resto sembrado.
  const rest = names.map((_, i) => i).filter((i) => !finIdx.includes(i));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j] as number, rest[i] as number];
  }
  const rank = n >= 2 ? [...finIdx, ...rest] : [winnerIdx];
  // Con dos no hay baile ni amagues: el mano a mano arranca cuando los trompos
  // ya están en el ruedo, y tiene más aire entre choques para que cada casi se lea.
  const fight0 = n === 2 ? T_THROW : T_FIGHT;
  const fightDur = n === 2 ? 0 : clamp(2.6 + Math.max(0, n - M) * 0.32, 2.6, 7.8);
  const T_DUEL = fight0 + fightDur;
  const clashes = n === 2
    ? (story.arc === "duelo" ? [2.5, 4.9, 7.3, 9.7] : [2.5, 4.9, 7.3])
    : (story.arc === "duelo" ? [0.7, 1.7, 2.7, 3.7] : [0.8, 1.9, 3.0]);
  const duelDur = (clashes.at(-1) as number) + 1.6 + (varios ? paraLosGolpes(llegan.length) : 0);
  const T_CROWN = T_DUEL + duelDur;
  const duo = n >= 2 && rivalIdx !== winnerIdx;
  /** Después del último choque cabecean todos los que llegaron al final, igual quien gana que quien no. A los `T_SABE` se acuesta uno. */
  const T_CABECEAN = T_DUEL + (clashes.at(-1) as number) + 0.7, T_SABE = T_CABECEAN + WOBBLE_T;
  /** Cuándo sube a la palma el trompo de cada quien que gana, en el orden de los premios. */
  const subeEn = cuandoSuben(llegan.length, n).map((antes) => T_CROWN - antes);

  // Los trompos, tirados desde el borde de abajo hacia adentro del ruedo.
  const rn = radioDeTrompo(n);
  // Lo más rápido que embiste uno: nunca más de un radio por paso, para que
  // ningún golpe atraviese al otro sin tocarlo.
  const VMAX = Math.min(8, rn * 108);
  const tops: Top[] = names.map((_, i) => {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 0.72;
    return {
      idx: i, x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0,
      ph: rng() * 7, rate: 18 + rng() * 8, wob: 0.03 + rng() * 0.03, wobPh: rng() * 7, tilt: 0,
      land: 0.2 + (i / Math.max(1, n)) * (T_THROW - 0.6), alive: true, out: -1, kind: "fall", fallDir: rng() < 0.5 ? -1 : 1,
      z: 0, vz: 0, rot: 0, spin: 0, bounces: 0, groundAt: -1, hitAt: -9, hitPow: 0, lean: 0, flashAt: -9, casiAt: -9, trail: [], gone: false, sale: null, lado: 0,
    };
  });
  const byIdx = new Map(tops.map((q) => [q.idx, q]));
  const win = byIdx.get(winnerIdx) as Top;
  const riv = byIdx.get(rivalIdx) as Top;
  /** Los que llegan al final. Con varios premios bailan en ronda: juntos se tocan todos a `RC` del centro, y se abren hasta `RA`. */
  const fin = finIdx.map((i) => byIdx.get(i) as Top);
  const RC = rn / Math.sin(Math.PI / M), RA = Math.min(RC + 1.5 * rn, LIM - rn - 0.03);
  /** El lugar de cada uno en esa ronda, en radianes, y cuánto lleva girado. */
  const puesto = new Map<Top, number>();
  let giraRonda = 0;
  // En la tapada la ganadora baila contra el borde, pero no siempre en el mismo
  // lugar: si siempre estuviera ahí, la sala lo aprendería.
  const angTapa = story.arc === "tapada" ? rng() * Math.PI * 2 : 0;
  const tapaX = Math.cos(angTapa) * 0.74, tapaY = Math.sin(angTapa) * 0.74;
  if (story.arc === "tapada") {
    win.x = tapaX;
    win.y = tapaY;
  }
  // El casi del mano a mano: en cada embestida menos la última, cabecea uno de
  // los dos, al azar. Por eso nadie sabe quién va a caer hasta el último choque.
  const casiDe: (Top | null)[] = clashes.map((_, i) => (duo && i < clashes.length - 1 ? (varios ? (fin[Math.floor(rng() * M)] as Top) : rng() < 0.5 ? win : riv) : null));
  // El cabeceo del susto, también al azar entre los dos. Hasta el 21 de octubre
  // era siempre el que gana, y "¡Cabecea el de X!" lo anunciaba en todos los
  // sustos, siete segundos antes del cartel (auditor de delatores: 56 de 56).
  const sustoTop: Top | null = story.arc === "susto" && duo ? (varios ? (fin[Math.floor(rng() * M)] as Top) : rng() < 0.5 ? win : riv) : null;

  // Los golpes, sembrados: primero salen muchos, al final de a uno.
  const victims = rank.slice(M).reverse();
  const hits: Hit[] = [];
  const outAt = new Map<number, number>();
  // Lo que la parada y la cámara lenta le suman al juego, para que la duración
  // elegida en el selector se siga cumpliendo.
  let extra = 0;
  let lastBig = -9;
  const T_EDGE = fight0 + fightDur * 0.45;
  // La tiza de la remontada es parte de la gresca: con dos, el mano a mano no la tiene.
  const edgeHit = story.arc === "remontada" && duo && n > 2;
  /** Cuándo sale el `i`-ésimo de la lista: primero muchos, al final de a uno. */
  const salidaDe = (i: number): number => horaDeSalir(i, victims.length, fight0 + 0.3, fightDur - 0.7);
  // A quién mandan contra la tiza: uno de los que todavía van a bailar un rato,
  // sorteado (el que gana, la rival y los que salen más tarde). Hasta el 21 de
  // octubre era siempre el que gana, y "¡X casi se sale!" lo anunciaba
  // dieciocho segundos antes del cartel (auditor de delatores: 51 de 51). Si le
  // toca a uno que iba a salir enseguida, cambia su turno con el último que
  // sale antes del mano a mano: el que roza la tiza y vuelve tiene que seguir
  // en el ruedo cuando la sala ya lo vio volver.
  let edgeIdx = winnerIdx;
  if (edgeHit) {
    const pool = [winnerIdx, rivalIdx, ...victims.filter((_, i) => salidaDe(i) >= T_EDGE + 0.9)];
    edgeIdx = pool[Math.floor(rng() * pool.length)] ?? winnerIdx;
    const i = victims.indexOf(edgeIdx), j = victims.length - 1;
    if (i >= 0 && i < j && salidaDe(i) < T_EDGE + 1.6) [victims[i], victims[j]] = [victims[j] as number, victims[i] as number];
  }
  victims.forEach((v, i) => {
    const at = salidaDe(i);
    const h = hash(v, 11);
    // Los dos últimos antes del mano a mano salen siempre sacados: es lo que la sala espera ver.
    const kind: HitKind = i >= victims.length - 2 || h < 0.5 ? "kick" : h < 0.8 ? "glance" : "spent";
    // La parada solo cuando quedan pocos y con aire entre una y otra: en la
    // gresca del principio, frenar en cada golpe sería tartamudear.
    let stop = 0;
    if (kind === "kick" && n - i <= 12 && at - lastBig >= 0.5 && !(edgeHit && Math.abs(at - T_EDGE) < 0.5)) {
      stop = STOP_KICK;
      lastBig = at;
      extra += stop;
    }
    hits.push({ at, victim: v, kind, stop, done: false });
    outAt.set(v, at);
  });
  if (edgeHit) {
    hits.push({ at: T_EDGE, victim: edgeIdx, kind: "edge", stop: STOP_KICK, done: false });
    extra += STOP_KICK;
  }
  const edgeTop = byIdx.get(edgeIdx) as Top;
  hits.sort((a, b) => a.at - b.at);
  if (duo) extra += STOP_CLASH * (clashes.length - 1) + STOP_LAST + SLOW_DUR * (1 - SLOW);
  setGameLength(T_CROWN + extra, WINNER_HOLD);

  let phase: Phase = "throw";
  // Dos relojes: el del juego, que se congela en la parada y va lento en la
  // cámara lenta, y el de los efectos, que nunca para. La estrella del golpe
  // tiene que aparecer justo mientras todo lo demás está quieto.
  let tAll = 0, tFx = 0, acc = 0, tHold = 0, landed = 0, saidUpTo = -1, steps = 0;
  // El momento decisivo (`decisivo.ts`): el amague del último choque del mano a mano. Antes, en cada embestida cabecea
  // uno de los dos al azar, y los otros premios salen sembrados con todos: nada nombra a nadie que gane.
  S.decisivoEn(() => tAll, momentoDecisivo(duo ? T_DUEL + (clashes.at(-1) as number) - D_WIND : T_CROWN));
  // En el mano a mano, cuando uno se acuesta. Con varios premios, el primero que sube a una palma.
  S.coronaEn?.(() => Math.min(T_CROWN, duo ? T_SABE : T_CROWN, ...subeEn));
  let lastTick = -9, lastOutSaid = -9, lastBoom = -9, lastSpark = -9, edgeAt = -9;
  let stop = 0, slowUntil = -1, flashAt = -9, flashPow = 0;
  let clashIdx = 0, clashHits = 0;
  let wobbleSaid = false, recoverSaid = false, fewSaid = false, crowned = false;
  /** Cuándo se endereza el que acaba de cabecear en su casi (-1: nadie). */
  let recoverAt = -1;
  /** Las notas de los trompos que se cansan: cuándo suena cada una, en segundos desde que empiezan a cabecear. */
  const APAGA = [0, 0.07, 0.16, 0.27, 0.4];
  let apagado = 0, cabecean = false, sedita = false, subieron = 0, humTick = -1;
  const impacts: Impact[] = [];
  const dusts: Dust[] = [];
  const hitterOf = new Map<Top, Charge>();
  const victimOf = new Map<Top, Charge>();
  let focus: { x: number; y: number; top: Top | null; until: number; zoom: number } | null = null;
  const alive = (): Top[] => tops.filter((q) => q.alive);

  // El relator con turno: una línea nueva espera si otra recién apareció, y
  // de las que esperan queda la más importante. Los golpes pasan en el
  // contacto, no en el guion, así que un "¡sacaron a fulano!" podía caer un
  // cuadro antes que "¡quedan los mejores!", y la sala leía dos cosas a la vez.
  let sayAt = -9;
  let pending: { msg: string; heat: number } | null = null;
  function say(msg: string, heat = 0): void {
    if (tFx - sayAt >= 0.35) {
      S.say(msg, heat);
      sayAt = tFx;
      pending = null;
    } else if (!pending || heat >= pending.heat) pending = { msg, heat };
  }
  /** Que lo pescó se dice cuando la piola lo engancha, no en el golpe: hasta ahí nadie pescó nada. */
  let pesca: { v: Top; msg: string; heat: number } | null = null;
  function decirPesca(): void {
    if (!pesca || (phase !== "duel" && phase !== "crown" && pesca.v.sale && pesca.v.out < cuandoLoEngancha(pesca.v.sale))) return;
    // Si ya empezó el mano a mano, esa línea llega tarde.
    if (phase === "fight" || phase === "dance") say(pesca.msg, pesca.heat);
    pesca = null;
  }
  function sayPending(): void {
    if (pending && tFx - sayAt >= 0.35) {
      S.say(pending.msg, pending.heat);
      sayAt = tFx;
      pending = null;
    }
  }

  /** El emblema de alguien sobre el color de su ropa, su piola y su trompo. Con la cara nueva va su persona, que ya los lleva. */
  const emblemas = new Map<string, Texture>();
  function suColor(nombre: string): Texture | null {
    if (!v3 || caraDelShow() || conPersonas()) return null;
    let tx = emblemas.get(nombre);
    if (!tx) {
      const lado = 128, celda = 18, lienzo = document.createElement("canvas"), cx = lienzo.getContext("2d");
      if (!cx) return null;
      lienzo.width = lienzo.height = lado;
      cx.fillRect(0, 0, lado, lado);
      drawAvatar(cx, nombre, (lado - 7 * celda) / 2, (lado - 7 * celda) / 2, 7 * celda);
      // Las celdas en tinta quedan, y todo lo demás va de su color.
      const color = colorDePersona(clave(nombre)), puntos = cx.getImageData(0, 0, lado, lado), d = puntos.data, tono = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
      const borde = (lado - 7 * celda) / 2;
      for (let i = 0; i < d.length; i += 4) {
        const x = (i / 4) % lado, y = Math.floor(i / 4 / lado), afuera = x < borde || y < borde || x >= lado - borde || y >= lado - borde;
        if (afuera || (d[i] as number) + (d[i + 1] as number) + (d[i + 2] as number) > 150) tono.forEach((v, k) => (d[i + k] = v));
      }
      cx.putImageData(puntos, 0, 0);
      tx = new Texture({ source: new CanvasSource({ resource: lienzo, autoGenerateMipmaps: true, scaleMode: "linear" }) });
      emblemas.set(nombre, tx);
    }
    return tx;
  }
  S.onCleanup(() => emblemas.forEach((tx) => tx.destroy(true)));

  /** Cuándo salió cada uno y cuándo se dio cada choque del mano a mano, en la hora del juego: lo lee la prueba del niño (`?auditar=nino`). */
  const salioEn = new Map<number, number>();
  /**
   * Quiénes salen, para contarlo en tres tiempos (`salida.ts`). Mientras no pasó, la hora que planeó el juego, y nunca antes de ahora: el golpe
   * se da cuando se tocan. A quien casi se sale le toca igual que a los demás. Con más premios que lugar en el final, alguien con premio sale antes: ahí
   * todas las salidas se ven igual y ninguna dice si perdió (`neutra`), porque la que se viera distinta contaría quién gana. Que el trompo ya volvió sí se ve: una luz
   * del contador, y un farolito blanco igual para todas.
   */
  const neutra = victims.some((v) => premiados.has(v));
  const planeados: Sale[] = [...victims.map((v) => ({ quien: v, at: outAt.get(v) as number, llega: EN_LA_MANO, ...(neutra ? { neutra } : {}) })), ...(edgeHit ? [{ quien: edgeIdx, at: T_EDGE, llega: SE_QUEDA, casi: true }] : [])];
  // Al final salen de a una y seguidas: cada una se apura lo justo para que entre su nombre.
  const turnos = { parada: apurar(planeados, 2), ancha: apurar(planeados, 3) }, turnosDeAhora = (): Sale[] => (S.portrait() ? turnos.parada : turnos.ancha);
  const salenAhora = (): Sale[] => {
    const out: Sale[] = [];
    for (const s of turnosDeAhora()) {
      const q = byIdx.get(s.quien) as Top, fue = s.casi ? (edgeAt >= 0 ? edgeAt : undefined) : salioEn.get(s.quien), at = fue ?? Math.max(s.at, tAll + 0.001);
      if (tAll < at - TIEMPOS.avisa || (fue === undefined && phase === "duel")) continue;
      out.push({ ...s, at, llega: !s.casi && q.sale ? cuandoLoEngancha(q.sale) + VUELVE : s.llega });
    }
    // Con el cartel ya se sabe quién ganó: el farolito les queda, ahora de su color, solo a quienes no tienen premio.
    if (neutra && phase === "crown") return [...victims, ...(duo && !todosGanan ? [rivalIdx] : [])].filter((v) => !premiados.has(v)).map((quien) => ({ quien, at: Math.min(T_CROWN, salioEn.get(quien) ?? T_CROWN), llega: 0.3, callada: true }));
    // Quien queda sin premio en el final no se señala: tiene su farolito cuando su trompo ya volvió, y manda quien gana.
    if (duo && !todosGanan && !premiados.has(rivalIdx) && tAll >= T_SABE) out.push({ quien: rivalIdx, at: T_SABE, llega: VUELVE, callada: true });
    return out.sort((a, b) => a.at - b.at || a.quien - b.quien);
  };
  const choqueEn: number[] = [];

  // `?auditar=choques` deja anotado cada golpe para el auditor de choques.
  const log = auditaCon("choques")
    ? {
      n, rn, winner: winnerIdx, rival: rivalIdx, arc: story.arc, clashes: clashes.length,
      planned: [...victims, ...(duo && !todosGanan ? [rivalIdx] : [])],
      plan: hits.filter((h) => h.kind !== "edge").map((h) => ({ idx: h.victim, at: h.at, kind: h.kind })),
      windows: { wind: WIND, grace: GRACE },
      events: [] as Choque[],
      outs: [] as { idx: number; t: number; tipo: OutKind }[],
      afuera: [] as { idx: number; r: number }[],
      stops: [] as { t: number; dur: number }[],
      maxOverlap: 0, slow: 0, aliveAtCrown: [] as number[], done: false,
      ...(varios ? { ganan: [...llegan] } : {}),
    }
    : null;
  if (log) (window as unknown as { __choques: typeof log }).__choques = log;

  /* ---------------------------------------------------------------- sonido */
  /** El golpe en tres capas: el chasquido de la madera, el cuerpo y, si es grande, el retumbe. */
  function boom(pow: number, seed: number, big: boolean): void {
    if (!big && tFx - lastBoom < 0.1) return;
    lastBoom = tFx;
    const v = seed % 3;
    beep(note(14 + v), 0.05, "square", big ? 0.055 : 0.034 + v * 0.004);
    beep(note(big ? (seed % 2) * 2 : 5 + (seed % 2)), big ? 0.24 : 0.12, "sine", big ? 0.085 : 0.042 + 0.006 * pow);
    // El cuerpo del golpe grande, una octava arriba y con armónicos: el seno
    // solo, a 131 y 165 Hz, lo pierde el parlante de un proyector.
    if (big) beep(note(5 + (seed % 2) * 2), 0.18, "triangle", 0.05);
    if (big) setTimeout(() => beep(note(10 + v), 0.18, "triangle", 0.045), 40);
  }
  /** La piola que lo engancha y, cuando le llega a la mano a su dueño, una nota: la ronda arma una melodía que sube. */
  let lastPiola = -9, atajados = 0;
  const enganchados = new Set<Top>(), guardados = new Set<Top>();
  function piolas(): void {
    for (const q of tops) {
      // En el final, silencio: el que queda sin premio vuelve a su mano sin sonar.
      if (!q.sale || q === riv || guardados.has(q)) continue;
      const engancha = cuandoLoEngancha(q.sale);
      if (!enganchados.has(q) && q.out >= engancha) {
        enganchados.add(q);
        if (tFx - lastPiola >= 0.15) {
          lastPiola = tFx;
          wind(0.25, 0.05, 500, 1600, q.idx);
        }
      }
      if (q.out >= engancha + VUELVE) {
        guardados.add(q);
        beep(note(5 + (atajados++ % 10)), 0.12, "triangle", 0.045);
      }
    }
  }
  function puff(x: number, y: number, pow: number, seed: number): void {
    dusts.push({ x, y, at: tFx, pow, seed });
    if (dusts.length > 60) dusts.shift();
  }

  /* ---------------------------------------------------------------- física */
  /** Desde qué lado pega: desde el centro hacia afuera, para que el golpe saque. */
  function aimFor(v: Top, h: Top): { x: number; y: number } {
    const r0 = Math.hypot(v.x, v.y);
    if (r0 > 0.12) return { x: v.x / r0, y: v.y / r0 };
    const dx = v.x - h.x, dy = v.y - h.y, d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  /** El que pega: el más cerca que esté libre y que no esté por salir él mismo. */
  function pickHitter(v: Top): Top | null {
    let best: Top | null = null;
    let bd = Infinity;
    const rv = Math.hypot(v.x, v.y);
    for (const q of tops) {
      if (!q.alive || q === v || tAll < q.land || hitterOf.has(q) || victimOf.has(q)) continue;
      if ((outAt.get(q.idx) ?? Infinity) < tAll + PLAN + 0.4) continue;
      // La ganadora no pega en la tapada (la cámara la buscaría), ni el que van a
      // mandar contra la tiza en la remontada (le pegan a él).
      if ((q === win && story.arc === "tapada") || (edgeHit && q === edgeTop)) continue;
      // Que venga desde adentro cuenta, y la ganadora pega un poco menos que el resto:
      // si sacara a todos, la sala aprendería a mirarla.
      const score = Math.hypot(q.x - v.x, q.y - v.y) + Math.max(0, Math.hypot(q.x, q.y) - rv) * 0.6 + (q === win || (varios && fin.includes(q)) ? 0.3 : 0);
      if (score < bd) {
        bd = score;
        best = q;
      }
    }
    return best;
  }

  /** Guía al que pega: acecha, se echa atrás y embiste. */
  function steerHitter(c: Charge, q: Top, dt: number): void {
    const v = c.victim;
    const tHit = c.hit.at;
    const dx = v.x - q.x, dy = v.y - q.y, d = Math.hypot(dx, dy) || 1;
    if (tAll < tHit - WIND) {
      // Acecha: se acomoda del lado de adentro, a unos radios de distancia.
      const hover = Math.max(rn * 4.5, 0.22);
      const ex = v.x - c.aimX * hover - q.x, ey = v.y - c.aimY * hover - q.y, e = Math.hypot(ex, ey);
      const sp = clamp(e * 3, 0, 2.2);
      const k = 1 - Math.exp(-7 * dt);
      q.vx += ((e ? (ex / e) * sp : 0) - q.vx) * k;
      q.vy += ((e ? (ey / e) * sp : 0) - q.vy) * k;
      q.lean *= 1 - k;
      return;
    }
    if (tAll < tHit - DASH) {
      // Se echa atrás, como quien toma impulso.
      const k = 1 - Math.exp(-18 * dt);
      q.vx += (-(dx / d) * 0.6 - q.vx) * k;
      q.vy += (-(dy / d) * 0.6 - q.vy) * k;
      q.lean += (-(dx / d) * 0.28 - q.lean) * k;
      return;
    }
    // Embiste: apunta a un punto ya adentro del contacto, así el toque es
    // seguro, y llega a la hora del golpe o antes. De refilón entra torcido,
    // a unos 30 grados. Nunca embiste despacio: un golpe lento no es un golpe.
    const gl = c.hit.kind === "glance" ? 0.5 : 0;
    const ax = c.aimX * Math.cos(gl) - c.aimY * Math.sin(gl), ay = c.aimY * Math.cos(gl) + c.aimX * Math.sin(gl);
    const ex = v.x - ax * rn * 1.85 - q.x, ey = v.y - ay * rn * 1.85 - q.y;
    const e = Math.hypot(ex, ey) || 1e-6;
    const left = Math.max(DT * 2, tHit - tAll);
    const sp = Math.min(VMAX, Math.max(e / left, DASH_MIN));
    q.vx = (ex / e) * sp + v.vx;
    q.vy = (ey / e) * sp + v.vy;
    q.lean += ((dx / d) * 0.22 - q.lean) * (1 - Math.exp(-20 * dt));
  }

  /** El mano a mano: se miden dando vueltas, se echan atrás y embisten a la hora de cada choque. */
  function steerDuel(q: Top, dt: number): void {
    const o = q === win ? riv : win;
    const mx = (q.x + o.x) / 2, my = (q.y + o.y) / 2;
    let dx = o.x - q.x, dy = o.y - q.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const next = clashIdx < clashes.length ? T_DUEL + (clashes[clashIdx] as number) : Infinity;
    if (tAll >= next - D_WIND && tAll < next - D_DASH) {
      const k = 1 - Math.exp(-16 * dt);
      q.vx += (-dx * 0.7 - q.vx) * k;
      q.vy += (-dy * 0.7 - q.vy) * k;
      q.lean += (-dx * 0.3 - q.lean) * k;
      return;
    }
    if (tAll >= next - D_DASH) {
      const left = Math.max(DT * 2, next - tAll);
      let wx = (mx - dx * rn * 0.95 - q.x) / left, wy = (my - dy * rn * 0.95 - q.y) / left;
      const w = Math.hypot(wx, wy);
      if (w > VMAX) {
        wx *= VMAX / w;
        wy *= VMAX / w;
      }
      q.vx = wx;
      q.vy = wy;
      q.lean += (dx * 0.25 - q.lean) * (1 - Math.exp(-20 * dt));
      return;
    }
    // Se miden: vueltas uno alrededor del otro, y la pareja se corre hacia el centro.
    const want = Math.max(rn * 5, 0.34) / 2;
    const tang = clashIdx >= clashes.length ? 0.25 : 0.6;
    const ux = -dx, uy = -dy;
    const dvx = -uy * tang + ux * (want - d / 2) * 4 - mx * 0.5;
    const dvy = ux * tang + uy * (want - d / 2) * 4 - my * 0.5;
    const k = 1 - Math.exp(-5 * dt);
    q.vx += (dvx - q.vx) * k;
    q.vy += (dvy - q.vy) * k;
    q.lean *= 1 - k;
  }

  /** El final con varios que ganan: bailan en ronda, se echan atrás y van todos juntos al centro a la hora de cada choque. */
  function steerRonda(q: Top, dt: number): void {
    const next = clashIdx < clashes.length ? T_DUEL + (clashes[clashIdx] as number) : Infinity;
    const a = (puesto.get(q) as number) + giraRonda, ux = Math.cos(a), uy = Math.sin(a);
    if (tAll >= next - D_WIND && tAll < next - D_DASH) {
      const k = 1 - Math.exp(-16 * dt);
      q.vx += (ux * 0.7 - q.vx) * k;
      q.vy += (uy * 0.7 - q.vy) * k;
      q.lean += (ux * 0.3 - q.lean) * k;
      return;
    }
    if (tAll >= next - D_DASH) {
      const left = Math.max(DT * 2, next - tAll);
      const wx = (ux * RC * 0.96 - q.x) / left, wy = (uy * RC * 0.96 - q.y) / left, tope = Math.min(1, VMAX / (Math.hypot(wx, wy) || 1));
      q.vx = wx * tope;
      q.vy = wy * tope;
      q.lean += (-ux * 0.25 - q.lean) * (1 - Math.exp(-20 * dt));
      return;
    }
    const k = 1 - Math.exp(-9 * dt);
    q.vx += (clamp((ux * RA - q.x) * 6, -4, 4) - uy * 0.6 * RA - q.vx) * k;
    q.vy += (clamp((uy * RA - q.y) * 6, -4, 4) + ux * 0.6 * RA - q.vy) * k;
    q.lean *= 1 - k;
  }

  /** El lugar de cada uno en la ronda del final: el más parecido a donde ya estaba, en el mismo orden alrededor del centro. */
  function armarRonda(): void {
    const l = [...fin].sort((p, q) => Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x)), paso = (Math.PI * 2) / M;
    const suma = (f: (x: number) => number): number => l.reduce((s, p, i) => s + f(Math.atan2(p.y, p.x) - i * paso), 0);
    giraRonda = Math.atan2(suma(Math.sin), suma(Math.cos));
    l.forEach((q, i) => puesto.set(q, i * paso));
  }

  /** Lo saca del ruedo. `quiet`: sin relato, para no pisar otra línea del relator. */
  function knockOut(v: Top, kind: OutKind, quiet = false): void {
    if (!v.alive) return;
    v.alive = false;
    v.out = 0;
    v.kind = kind;
    v.groundAt = -1;
    v.sale = { x: v.x, y: v.y, vx: v.vx, vy: v.vy, vz: v.vz, sacado: kind === "kick" };
    salioEn.set(v.idx, tAll);
    // Si estaba por pegarle a otro, ese golpe queda sin dueño y se vuelve a elegir quién lo da.
    const own = hitterOf.get(v);
    if (own) {
      hitterOf.delete(v);
      victimOf.delete(own.victim);
    }
    log?.outs.push({ idx: v.idx, t: tAll, tipo: kind });
    const left = alive().length;
    // Con su nombre encima mientras sale, salvo en la gresca de una sala
    // grande: de 7 a 14 s salían nueve trompos sin que nadie supiera de quién.
    v.tagOut = !quiet && left <= 40;
    // Se nombran desde que quedan doce (o siempre, en una sala chica), con aire entre uno y otro.
    // Con más premios que lugar en el final, quien tiene uno puede salir antes: ahí no se nombra a nadie, porque callar a uno solo lo delataría.
    if (!quiet && !neutra && tAll - lastOutSaid > 1.2 && (left <= 12 || hits.length <= 16)) {
      lastOutSaid = tAll;
      pesca = { v, msg: T[getLang()].cTroOut(cortos[v.idx] ?? ""), heat: 0.45 + 0.2 * (1 - left / n) };
    }
  }

  /** El golpe guionado, cuando el que pega toca de verdad al otro (o, forzado, cuando se le acabó el margen). */
  function impact(c: Charge, forced: boolean): void {
    const h = c.hitter, v = c.victim, hit = c.hit;
    hitterOf.delete(h);
    victimOf.delete(v);
    hit.done = true;
    let nx = v.x - h.x, ny = v.y - h.y;
    const d = Math.hypot(nx, ny);
    if (d > 1e-6) {
      nx /= d;
      ny /= d;
    } else {
      nx = c.aimX;
      ny = c.aimY;
    }
    const pen = rn * 2 - d;
    if (pen > 0) {
      h.x -= nx * pen * 0.4;
      h.y -= ny * pen * 0.4;
      v.x += nx * pen * 0.6;
      v.y += ny * pen * 0.6;
    }
    // Dos masas con rebote: el que embiste pesa más, así que el otro sale
    // disparado y él sigue un poco, frenado. Si al golpeado lo venía empujando
    // otro, el golpe se suma a lo que ya traía: nunca lo frena.
    const hn = h.vx * nx + h.vy * ny, vn = v.vx * nx + v.vy * ny;
    const vrel = Math.max(0.8, hn - vn);
    const j = ((1 + 0.9) * vrel) / (1 / M_HIT + 1);
    const hb = [h.vx, h.vy] as const, vb = [v.vx, v.vy] as const;
    h.vx -= (nx * j) / M_HIT;
    h.vy -= (ny * j) / M_HIT;
    const lift = Math.max(vn, hn) + j - vn;
    v.vx += nx * lift;
    v.vy += ny * lift;
    const pow = clamp(j / 5, 0.35, 1);
    let tipo: Choque["tipo"] = "saca";
    if (hit.kind === "kick" || hit.kind === "edge") {
      // El giro desvía el golpe hacia afuera, y la fuerza alcanza para llegar a
      // la tiza: cruzarla si lo sacan, rozarla si es la remontada.
      const r0 = Math.hypot(v.x, v.y) || 1;
      let ox = nx + (v.x / r0) * 0.9, oy = ny + (v.y / r0) * 0.9;
      const o = Math.hypot(ox, oy) || 1;
      ox /= o;
      oy /= o;
      const edge = hit.kind === "edge";
      const lim = edge ? 0.97 - rn : LIM;
      const pu = v.x * ox + v.y * oy;
      const s = -pu + Math.sqrt(Math.max(0, pu * pu - (r0 * r0 - lim * lim)));
      // Lo que recorre con el roce del piso: 0,177 por unidad de velocidad
      // afuera, 0,325 adentro, donde el roce es menor.
      const need = edge ? (s + 0.04) / 0.325 : (s + 0.3) / 0.177;
      // Y que salga hacia donde lo empujaron, más rápido de lo que ya iba.
      const along = Math.max(0.1, ox * nx + oy * ny);
      const sp = clamp(Math.max(Math.hypot(v.vx, v.vy), need, (vn + 0.3) / along), 1.2, 12);
      v.vx = ox * sp;
      v.vy = oy * sp;
      if (edge) {
        tipo = "borde";
        edgeAt = tAll;
        say(T[getLang()].cTroEdge(cortos[v.idx] ?? ""), 0.7);
      } else {
        v.vz = 1.2 + pow * 0.9;
        v.spin = (hash(v.idx, 21) < 0.5 ? -1 : 1) * (9 + sp * 1.2);
        v.rot = v.tilt;
        knockOut(v, "kick");
      }
    } else {
      // De refilón: no sale, pero queda cabeceando y se acuesta.
      tipo = "roza";
      const tvx = v.vx - nx * (vn + lift), tvy = v.vy - ny * (vn + lift);
      const keep = vn + lift * 0.6;
      v.vx = nx * keep + tvx * 0.5;
      v.vy = ny * keep + tvy * 0.5;
      knockOut(v, "fall");
    }
    const big = hit.stop > 0;
    h.hitAt = v.hitAt = h.flashAt = v.flashAt = tFx;
    h.hitPow = v.hitPow = pow;
    impacts.push({ x: h.x + nx * rn, y: h.y + ny * rn, at: tFx, pow, nx, ny, seed: (hit.victim * 7 + 3) & 4095, tier: big ? 2 : 1 });
    if (big) {
      stop = Math.max(stop, hit.stop);
      log?.stops.push({ t: tFx, dur: hit.stop });
    }
    boom(pow, hit.victim, big);
    cam.punch(0.02 + 0.04 * pow * (big ? 1.4 : 1)).shake((3 + 7 * pow) * (big ? 1.3 : 1) * S.u());
    // La cámara se mete en los golpes grandes, o en todos cuando quedan pocos,
    // y sigue al que sacan hasta la tiza. En la tapada nunca a la ganadora.
    const hides = story.arc === "tapada" && (v === win || h === win);
    const busy = focus && tFx < focus.until - 0.25;
    if (!hides && !busy && (big || alive().length <= 20 || hit.kind === "edge")) {
      focus = { x: h.x + nx * rn, y: h.y + ny * rn, top: hit.kind === "glance" ? null : v, until: tFx + (hit.kind === "edge" ? 0.7 : 0.5), zoom: big ? 1.6 : 1.4 };
    }
    log?.events.push({
      t: tAll, tipo, victim: v.idx, hitter: h.idx, gap: d / (rn * 2), vrel,
      dvV: (v.vx - vb[0]) * nx + (v.vy - vb[1]) * ny,
      dvH: (h.vx - hb[0]) * nx + (h.vy - hb[1]) * ny,
      forced, tier: big ? 2 : 1, stop: big ? hit.stop : 0,
    });
  }

  /** Un choque del mano a mano, cuando los dos se tocan. */
  function clash(forced: boolean): void {
    const last = clashIdx === clashes.length - 1;
    choqueEn.push(tAll);
    clashIdx++;
    clashHits++;
    const casi = casiDe[clashIdx - 1] ?? null;
    let nx = riv.x - win.x, ny = riv.y - win.y;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d;
    ny /= d;
    const pen = rn * 2 - d;
    if (pen > 0) {
      win.x -= (nx * pen) / 2;
      win.y -= (ny * pen) / 2;
      riv.x += (nx * pen) / 2;
      riv.y += (ny * pen) / 2;
    }
    // Masas iguales y rebote entero, un poco más fuerte para que se vea en la
    // sala, y el giro los manda de costado: después de chocar dan la vuelta.
    const vrel = Math.max(1.2, (win.vx - riv.vx) * nx + (win.vy - riv.vy) * ny);
    const wb = [win.vx, win.vy] as const, rb = [riv.vx, riv.vy] as const;
    const push = vrel * 1.1, s = 0.35 * vrel, tx = -ny, ty = nx;
    win.vx -= nx * push + tx * s;
    win.vy -= ny * push + ty * s;
    riv.vx += nx * push + tx * s;
    riv.vy += ny * push + ty * s;
    const pow = last ? 1 : 0.85;
    win.hitAt = riv.hitAt = win.flashAt = riv.flashAt = tFx;
    win.hitPow = riv.hitPow = pow;
    // Los dos se cansan igual: si cabeceara más uno solo, se lo vería perder antes de tiempo.
    riv.wob += 0.025;
    win.wob += 0.025;
    // El casi de esta embestida: cabecea el que le toca y después se endereza. En
    // la tapada no se nombra a la ganadora: la línea es la misma para los dos.
    if (casi) {
      casi.casiAt = tAll;
      recoverAt = tAll + 1.2;
      say(story.arc === "tapada" ? t("cTroWobbleAny") : T[getLang()].cTroWobble(cortos[casi.idx] ?? ""), 0.85);
    }
    impacts.push({ x: win.x + nx * rn, y: win.y + ny * rn, at: tFx, pow, nx, ny, seed: 400 + clashHits * 13, tier: 3 });
    flashAt = tFx;
    flashPow = last ? 0.34 : 0.24;
    const dur = last ? STOP_LAST : STOP_CLASH;
    stop = Math.max(stop, dur);
    log?.stops.push({ t: tFx, dur });
    if (last) {
      // La cámara lenta arranca cuando termina la parada.
      slowUntil = tFx + dur + SLOW_DUR;
      if (log) log.slow = SLOW_DUR;
    }
    boom(pow, 400 + clashHits, true);
    cam.punch(last ? 0.12 : 0.08).shake((last ? 16 : 11) * S.u());
    if (clashHits === 1) say(t("cTroClash"), 0.75);
    log?.events.push({
      t: tAll, tipo: "duelo", victim: riv.idx, hitter: win.idx, gap: d / (rn * 2), vrel,
      dvV: (riv.vx - rb[0]) * nx + (riv.vy - rb[1]) * ny,
      dvH: (win.vx - wb[0]) * nx + (win.vy - wb[1]) * ny,
      forced, tier: 3, stop: dur,
    });
  }

  /** Un choque de la ronda del final: se tocan todos con sus vecinos y salen para afuera por igual. */
  function clashDeTodos(forced: boolean): void {
    const last = clashIdx === clashes.length - 1, pow = last ? 1 : 0.85;
    choqueEn.push(tAll);
    clashIdx++;
    clashHits++;
    const enRonda = [...fin].sort((p, q) => (puesto.get(p) as number) - (puesto.get(q) as number)), hueco = (p: Top, q: Top): number => Math.hypot(q.x - p.x, q.y - p.y) / (rn * 2);
    const gap = Math.min(...enRonda.map((p, i) => hueco(p, enRonda[(i + 1) % M] as Top)));
    // Para el auditor: con qué velocidad iban al centro la que no gana y su vecino, y cuánto los devuelve el choque hacia afuera.
    const vecino = enRonda[(enRonda.indexOf(riv) + 1) % M] as Top, haciaAfuera = (q: Top): number => { const a = (puesto.get(q) as number) + giraRonda; return q.vx * Math.cos(a) + q.vy * Math.sin(a); }, iban = [haciaAfuera(riv), haciaAfuera(vecino)] as const;
    for (const q of fin) {
      const a = (puesto.get(q) as number) + giraRonda, ux = Math.cos(a), uy = Math.sin(a), v = Math.max(1.2, -(q.vx * ux + q.vy * uy)), d = Math.max(RC, Math.hypot(q.x, q.y));
      q.x = ux * d;
      q.y = uy * d;
      q.vx = ux * v * 0.6 - uy * 0.35 * v;
      q.vy = uy * v * 0.6 + ux * 0.35 * v;
      q.hitAt = q.flashAt = tFx;
      q.hitPow = pow;
    }
    const casi = casiDe[clashIdx - 1] ?? null;
    if (casi) {
      casi.casiAt = tAll;
      recoverAt = tAll + 1.2;
      say(story.arc === "tapada" ? t("cTroWobbleAny") : T[getLang()].cTroWobble(cortos[casi.idx] ?? ""), 0.85);
    }
    // Las chispas, entre cada uno y su vecino. La estrella grande, una sola, en el medio.
    impacts.push({ x: 0, y: 0, at: tFx, pow, nx: 1, ny: 0, seed: 400 + clashHits * 13, tier: 3 });
    enRonda.forEach((p, i) => {
      const q = enRonda[(i + 1) % M] as Top, a = (puesto.get(p) as number) + giraRonda;
      impacts.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, at: tFx, pow: 0.5, nx: Math.cos(a), ny: Math.sin(a), seed: 700 + clashHits * 13 + i, tier: 0 });
    });
    flashAt = tFx;
    flashPow = last ? 0.34 : 0.24;
    const dur = last ? STOP_LAST : STOP_CLASH;
    stop = Math.max(stop, dur);
    log?.stops.push({ t: tFx, dur });
    if (last) {
      slowUntil = tFx + dur + SLOW_DUR;
      if (log) log.slow = SLOW_DUR;
    }
    boom(pow, 400 + clashHits, true);
    cam.punch(last ? 0.12 : 0.08).shake((last ? 16 : 11) * S.u());
    if (clashHits === 1) say(t("cTroClash"), 0.75);
    log?.events.push({ t: tAll, tipo: "duelo", victim: riv.idx, hitter: vecino.idx, gap, vrel: -(iban[0] + iban[1]) / 2,
      dvV: haciaAfuera(riv) - iban[0], dvH: iban[1] - haciaAfuera(vecino), forced, tier: 3, stop: dur });
  }

  /** Un roce que no está en el guion: rebote con el giro, y si fue fuerte, chispas y un toque. */
  function touch(p: Top, q: Top, dx: number, dy: number, d: number): void {
    const min = rn * 2;
    const ux = d ? dx / d : 1, uy = d ? dy / d : 0;
    // El que embiste pesa más: se abre paso entre los que se le cruzan.
    const dash = (x: Top): boolean => {
      const c = hitterOf.get(x);
      return !!c && tAll >= c.hit.at - DASH;
    };
    const mp = dash(p) ? 3 : 1, mq = dash(q) ? 3 : 1;
    const pen = min - d;
    p.x -= ux * pen * (mq / (mp + mq));
    p.y -= uy * pen * (mq / (mp + mq));
    q.x += ux * pen * (mp / (mp + mq));
    q.y += uy * pen * (mp / (mp + mq));
    const rel = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy;
    if (rel >= 0) return;
    // Rebote con pérdida, y el roce de dos giros que los desvía de costado.
    const j = (-(1 + 0.75) * rel) / (1 / mp + 1 / mq);
    const tx = -uy, ty = ux, s = 0.22 * -rel;
    p.vx -= (ux * j) / mp + tx * s;
    p.vy -= (uy * j) / mp + ty * s;
    q.vx += (ux * j) / mq + tx * s;
    q.vy += (uy * j) / mq + ty * s;
    // Un roce leve ya suena; las chispas quedan para los fuertes.
    if (-rel > 0.12 && tAll - lastTick > 0.35) {
      lastTick = tAll;
      beep(note(8 + ((p.idx + q.idx) % 4)), 0.045, "triangle", 0.03);
    }
    if (-rel > 0.35 && tFx - lastSpark > 0.05) {
      lastSpark = tFx;
      const pow = clamp(-rel / 2.5, 0.12, 0.6);
      p.hitAt = q.hitAt = tFx;
      p.hitPow = q.hitPow = pow * 0.6;
      impacts.push({ x: p.x + ux * rn, y: p.y + uy * rn, at: tFx, pow, nx: ux, ny: uy, seed: (p.idx * 31 + q.idx) & 4095, tier: 0 });
    }
  }

  /**
   * Los contactos. Tres pasadas por paso, como un solver de física de juego:
   * separar un par empuja a uno contra un tercero, y una sola pasada dejaba
   * trompos encimados hasta un tercio del diámetro en un ruedo lleno. La
   * primera pasada resuelve golpes y rebotes; las otras dos, solo posiciones.
   */
  function collide(list: Top[]): void {
    const min = rn * 2;
    let act = list.filter((q) => tAll >= q.land).sort((a, b) => a.x - b.x || a.idx - b.idx);
    firstPass(act, min);
    // En un ruedo lleno hacen falta más pasadas: 200 trompos chicos se empujan en cadena.
    for (let pass = 0, passes = n > 40 ? 4 : 2; pass < passes; pass++) {
      act = act.filter((q) => q.alive).sort((a, b) => a.x - b.x || a.idx - b.idx);
      for (let i = 0; i < act.length; i++) {
        const p = act[i] as Top;
        for (let j = i + 1; j < act.length; j++) {
          const q = act[j] as Top;
          if (q.x - p.x >= min) break;
          const dx = q.x - p.x, dy = q.y - p.y;
          if (Math.abs(dy) >= min) continue;
          const d = Math.hypot(dx, dy);
          if (d >= min || d === 0) continue;
          const push = (min - d) / 2, ux = dx / d, uy = dy / d;
          p.x -= ux * push;
          p.y -= uy * push;
          q.x += ux * push;
          q.y += uy * push;
        }
      }
    }
    // Para el auditor: cuánto quedan encimados después de separarlos.
    if (log) {
      for (let i = 0; i < act.length; i++) {
        const p = act[i] as Top;
        for (let j = i + 1; j < act.length; j++) {
          const q = act[j] as Top;
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < min) log.maxOverlap = Math.max(log.maxOverlap, (min - d) / min);
        }
      }
    }
  }

  function firstPass(act: Top[], min: number): void {
    for (let i = 0; i < act.length; i++) {
      const p = act[i] as Top;
      for (let j = i + 1; j < act.length; j++) {
        const q = act[j] as Top;
        if (q.x - p.x >= min) break;
        if (!p.alive || !q.alive) continue;
        const dx = q.x - p.x, dy = q.y - p.y;
        if (Math.abs(dy) >= min) continue;
        const d = Math.hypot(dx, dy);
        if (d >= min) continue;
        // ¿Es el golpe del guion? Solo cuenta desde que se echa atrás: antes es un roce.
        const cp = hitterOf.get(p), cq = hitterOf.get(q);
        const c = cp && cp.victim === q ? cp : cq && cq.victim === p ? cq : null;
        if (c && tAll >= c.hit.at - WIND) {
          impact(c, false);
          continue;
        }
        if (varios) {
          if (phase === "duel" && clashIdx < clashes.length && tAll >= T_DUEL + (clashes[clashIdx] as number) - D_WIND && fin.includes(p) && fin.includes(q)) {
            clashDeTodos(false);
            continue;
          }
        } else if (duo && phase === "duel" && clashIdx < clashes.length && ((p === win && q === riv) || (p === riv && q === win))
          && tAll >= T_DUEL + (clashes[clashIdx] as number) - D_WIND) {
          clash(false);
          continue;
        }
        touch(p, q, dx, dy, d);
      }
    }
  }

  function step(dt: number): void {
    const list = alive();
    if (varios && phase === "duel") {
      if (!puesto.size) armarRonda();
      giraRonda += 0.6 * dt;
    }
    for (const q of list) {
      if (tAll < q.land) continue;
      const c = hitterOf.get(q);
      if (c) steerHitter(c, q, dt);
      else if (duo && phase === "duel" && fin.includes(q)) {
        // Cabecean todos igual: ninguno sigue dando vueltas cuando el otro ya no.
        if (tAll >= T_CABECEAN) {
          q.vx *= 0.94;
          q.vy *= 0.94;
          q.lean *= 0.9;
        } else if (varios) steerRonda(q, dt);
        else steerDuel(q, dt);
      }
      else {
        // Deambula con un seno propio, y un poco hacia el centro.
        q.vx += (Math.sin(tAll * 1.3 + q.wobPh) * 0.5 - q.x * 0.35) * dt;
        q.vy += (Math.cos(tAll * 1.1 + q.ph) * 0.5 - q.y * 0.35) * dt;
        if (story.arc === "tapada" && q === win && phase !== "duel") {
          q.vx += (tapaX - q.x) * 1.2 * dt;
          q.vy += (tapaY - q.y) * 1.2 * dt;
        }
        // Al que están por golpear se le va la pierna: frena, y el golpe lo agarra quieto.
        const damp = victimOf.has(q) && q !== win ? 0.955 : 0.975;
        q.vx *= damp;
        q.vy *= damp;
        q.lean *= 0.9;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
    collide(list);
    // La tiza: nadie sale sin que lo saquen. Rebota solo lo que iba hacia afuera.
    for (const q of list) {
      if (!q.alive) continue;
      const d = Math.hypot(q.x, q.y);
      const lim = (edgeHit && q === edgeTop ? 0.97 : LIM) - rn;
      if (d > lim) {
        const ux = q.x / d, uy = q.y / d;
        q.x = ux * lim;
        q.y = uy * lim;
        const vr = q.vx * ux + q.vy * uy;
        if (vr > 0) {
          q.vx -= ux * vr * 1.5;
          q.vy -= uy * vr * 1.5;
        }
      }
    }
    // Los que salieron: el sacado vuela, pica y se acuesta; el que se quedó
    // sin cuerda sigue un poco con lo que traía, cabecea y se acuesta.
    for (const q of tops) {
      if (q.alive) continue;
      q.out += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.kind === "kick") {
        const air = q.z > 0 || q.vz > 0;
        const f = air ? 0.994 : 0.955;
        q.vx *= f;
        q.vy *= f;
        q.rot += q.spin * dt;
        q.spin *= air ? 0.995 : 0.9;
        if (air) {
          q.vz -= G * dt;
          q.z += q.vz * dt;
          if (q.z <= 0) {
            q.z = 0;
            if (q.bounces < 2 && q.vz < -0.6) {
              q.vz = -q.vz * 0.38;
              q.bounces++;
              if (!v3) puff(q.x, q.y, 0.6, q.idx * 3 + q.bounces);
            } else {
              // Queda acostado del lado al que venía girando.
              q.vz = 0;
              q.rot = Math.atan2(Math.sin(q.rot), Math.cos(q.rot));
              q.fallDir = q.rot >= 0 ? 1 : -1;
              q.groundAt = q.out;
              if (!v3) puff(q.x, q.y, 0.9, q.idx * 3 + 7);
            }
          }
        }
      } else {
        q.vx *= 0.94;
        q.vy *= 0.94;
        if (!v3 && q.out >= WOBBLE_T && q.out - dt < WOBBLE_T) puff(q.x, q.y, 0.7, q.idx * 5);
      }
    }
    // La estela: dos muestras por cuadro de sesenta, las seis últimas.
    if ((steps++ & 1) === 0) {
      for (const q of tops) {
        const flying = !q.alive && q.kind === "kick" && q.groundAt < 0;
        if ((q.alive || flying) && tAll >= q.land && Math.hypot(q.vx, q.vy) > 1.3) {
          q.trail.push(q.x, q.y, q.z);
          if (q.trail.length > 18) q.trail.splice(0, 3);
        } else if (q.trail.length) q.trail.splice(0, 3);
      }
    }
  }

  function crown(): void {
    if (crowned) return;
    crowned = true;
    if (log) log.aliveAtCrown = alive().map((q) => q.idx);
    // El cartel de arriba ya dice "GANA" y el nombre: la caja de abajo lo
    // cuenta con el trompo, sin repetirlo (con "¡GANA X!" debajo de "GANA X",
    // la pantalla decía dos veces lo mismo; revisión visual, 21 de octubre de 2026).
    say(T[getLang()].cTroWin(winnersLabel(names, winners), winners.length > 1), 1);
    // El golpe de la cámara cae con el cartel: un acercamiento firme sobre el ganador que vuelve suave (docs/motores.md).
    S.mark("golpe", cam.golpe(0.25, 0.6, 1.1).toFixed(3));
    cam.shake(12 * S.u());
  }

  let acordePendiente = true;
  function sonarCorona(): void {
    if (!acordePendiente) return;
    acordePendiente = false;
    beep(note(0), 0.7, "sine", 0.09);
    // La octava de arriba, con armónicos: la que reconstruye el grave en un parlante chico.
    beep(note(5), 0.6, "sawtooth", 0.04);
    fanfare();
    setTimeout(() => beep(note(17), 0.12, "triangle", 0.045), 520);
  }
  skipFn = (): void => {
    if (phase === "crown" || phase === "dead") return;
    for (const q of tops) if (!gana.has(q.idx) && q.alive) {
      q.alive = false;
      q.out = 2;
      q.kind = "fall";
    }
    hitterOf.clear();
    victimOf.clear();
    stop = 0;
    slowUntil = -1;
    tAll = T_CROWN;
    phase = "crown";
    crown();
  };

  function script(): void {
    const cues: [number, () => void][] = [
      [0.05, () => say(t("cTroThrow"), 0.1)],
      [T_THROW - 0.3, () => say(T[getLang()].cTroCount(n), 0.2)],
    ];
    // Con dos no hay baile ni gresca: el mano a mano arranca con su propia línea.
    if (n > 2) cues.push([T_THROW + 1.0, () => S.palabra.decir(t("cTroDance"), tAll, 0.3)], [T_FIGHT, () => say(t("cTroFight"), 0.45)]);
    for (let i = saidUpTo + 1; i < cues.length; i++) {
      const cue = cues[i] as [number, () => void];
      if (tAll < cue[0]) break;
      saidUpTo = i;
      cue[1]();
    }
    // Los tiros: cada trompo que cae al ruedo suena y levanta un poco de tierra.
    while (landed < tops.length && tAll >= (tops[landed] as Top).land) {
      const q = tops[landed] as Top;
      if (landed < 24) beep(note(4 + (landed % 5)), 0.05, "triangle", 0.03);
      if (n <= 60) puff(q.x, q.y, 0.45, landed * 7 + 1);
      landed++;
    }
    if (phase === "dance" || phase === "fight") {
      for (const h of hits) {
        if (h.done || tAll < h.at - PLAN) continue;
        const v = byIdx.get(h.victim) as Top;
        if (h.kind === "spent") {
          // Se queda sin cuerda solo: cabecea y se acuesta.
          if (tAll >= h.at) {
            h.done = true;
            knockOut(v, "fall");
            cam.punch(0.02);
          }
          continue;
        }
        const c = victimOf.get(v);
        if (!c) {
          if (tAll < h.at - WIND) {
            const hitter = pickHitter(v);
            if (hitter) {
              const aim = aimFor(v, hitter);
              const cc: Charge = { hit: h, hitter, victim: v, aimX: aim.x, aimY: aim.y };
              hitterOf.set(hitter, cc);
              victimOf.set(v, cc);
            }
          } else if (tAll >= h.at) {
            // Nadie llegó a tiempo: se queda sin cuerda (la ganadora, en cambio, sigue bailando).
            h.done = true;
            if (h.kind !== "edge") knockOut(v, "fall");
          }
        } else if (tAll >= h.at + GRACE) impact(c, true);
      }
    }
    if (phase === "fight") {
      if (!fewSaid && !varios && alive().length <= 4 && n > 4) {
        fewSaid = true;
        say(t("cTroFew"), 0.6);
      }
      // Con dos o tres, amagues: se acercan, se rozan y suena.
      if (n <= 3 && Math.floor((tAll - fight0) / 1.1) > Math.floor((tAll - fight0 - DT) / 1.1)) {
        const a = win, b = riv;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        a.vx += (dx / d) * 0.5; a.vy += (dy / d) * 0.5;
        b.vx -= (dx / d) * 0.5; b.vy -= (dy / d) * 0.5;
        beep(note(9 + (Math.floor(tAll) % 3)), 0.06, "triangle", 0.035);
      }
    }
    if (phase === "duel" && duo) {
      const td = tAll - T_DUEL;
      if (recoverAt >= 0 && tAll >= recoverAt) {
        recoverAt = -1;
        say(t("cTroRecover"), 0.9);
        beep(note(12), 0.12, "triangle", 0.05);
      }
      // Si algo los separó y no llegaron a tocarse, el choque se da igual y queda anotado.
      if (clashIdx < clashes.length && td >= (clashes[clashIdx] as number) + GRACE) (varios ? clashDeTodos : clash)(true);
      if (sustoTop && !wobbleSaid && td >= duelDur * 0.5) {
        wobbleSaid = true;
        say(T[getLang()].cTroWobble(cortos[sustoTop.idx] ?? ""), 0.85);
        beep(note(1), 0.12, "square", 0.05);
      }
      if (sustoTop && wobbleSaid && !recoverSaid && td >= duelDur * 0.5 + 0.9) {
        recoverSaid = true;
        say(t("cTroRecover"), 0.9);
        beep(note(12), 0.12, "triangle", 0.05);
      }
      // Después del último choque a la rival se le acaba la cuerda, pero cabecean todos los que quedan, igual: la línea, las notas y
      // lo que se ve son los mismos para todos. Quién era se sabe recién a los `T_SABE`, cuando uno se va a la mano y el otro se endereza.
      if (!cabecean && riv.alive && tAll >= T_CABECEAN) {
        cabecean = true;
        if (!todosGanan) knockOut(riv, "fall", true);
        say(T[getLang()].cTroBoth(M > 2), 0.95);
      }
      // Notas que bajan mientras cabecean. En la hora del juego, para que caigan con lo que se ve en cualquier duración.
      if (cabecean) {
        const hace = todosGanan ? tAll - T_CABECEAN : riv.out;
        while (apagado < APAGA.length && hace >= (APAGA[apagado] as number)) {
          const d = [9, 7, 5, 3, 1][apagado] as number;
          if (hace - (APAGA[apagado] as number) < 0.15) beep(note(d), 0.08 + 0.03 * apagado, "triangle", 0.05);
          apagado++;
        }
        // Sedita: el que sigue baila tan suave que parece quieto. Una nota finita y, desde ahí, silencio hasta el cartel.
        if (!sedita && tAll >= T_SABE) {
          sedita = true;
          // Ya no cabecea nadie: esa línea se va, y queda el silencio de antes del cartel.
          pending = null;
          S.say("", 0.95);
          if (tAll < T_SABE + 0.15) hum(note(12), 0.25, 0.02, 0.04);
        }
        // Con dos o tres premios, cada quien se nombra cuando su trompo sube. El primero, con el cartel.
        if (varios && winners.length <= 3) {
          for (let i = winners.length - 1; i > 0; i--) {
            if (subieron >= winners.length - i || tAll < (subeEn[i] as number) + SUBE) continue;
            subieron = winners.length - i;
            say(T[getLang()].cWheelPremio(i + 1, cortos[winners[i] as number] ?? ""), 0.95);
            beep(note(12 - 2 * i), 0.3, "triangle", 0.05);
            beep(note(7 - 2 * i), 0.4, "triangle", 0.035);
          }
        }
      }
    }
  }
  /* ---------------------------------------------------------------- escena */
  let ground!: Graphics;
  let chalk!: Graphics;
  let dustG!: Graphics;
  let shadows!: Graphics;
  let trailG!: Graphics;
  let topsLayer!: Container;
  let fxG!: Graphics;
  let linesG!: Graphics;
  let flashG!: Graphics;
  let chips!: Container;
  /** Los nombres de quienes ganan, con el cartel puesto: su capa, los hilos, la ficha de cada persona y dónde quedó cada premio. */
  let ganan!: { capa: Container; hilos: Graphics; fichas: (Container | undefined)[]; antes: (number | undefined)[] };
  let counter!: ReturnType<PixiStage["text"]>;
  let counterBox!: Graphics;
  let counterMarcas!: Graphics;
  /** El contador con su fila de marcas: lo que los nombres no pueden tapar. */
  let counterRoot!: Container;
  /** La caja con el número, que es lo que late: la fila de marcas se queda quieta, para poder contarla, y nunca se sale de la pantalla. */
  let cifra!: Container;
  let duelText!: ReturnType<PixiStage["text"]>;
  /** Cómo sale cada quien: la luz de a quién le toca, su ficha grande y su farolito (`salida-vista.ts`). */
  const salidas = crearSalidas(S, { nombre: (i) => cortos[i] ?? "", entero: (i) => names[i] ?? "", color: (i) => Number.parseInt(colorDePersona(clave(names[i])).slice(1), 16), cara: (i) => suColor(names[i] ?? "") });
  /** Dónde se ve a alguien: a su persona o, sin el 3D, donde quedó su trompo. */
  const personaEnPantalla = (i: number): EnLaPantalla | null => {
    if (v3) {
      const c = v3.pantallaDe(PERSONA - i);
      return c ? { x: c.x, arriba: c.y, pie: c.y + 1.74 * c.alto, ancho: c.alto * 1.05 } : null;
    }
    // Las mismas personas que se ven en el 3D: con doscientas o con dos mil, un farolito por cabeza no se distingue y traba el juego.
    return i < enLaRonda || finIdx.includes(i) ? trompoEnPantalla(i) : null;
  };
  const trompoEnPantalla = (i: number): EnLaPantalla | null => {
    const q = byIdx.get(i);
    if (!q) return null;
    if (v3) {
      const c = v3.pantallaDe(i);
      return c ? { x: c.x, arriba: c.y, pie: c.y + c.alto, ancho: c.alto * 0.9 } : null;
    }
    const w = toWorld(q.x, q.y), mide = rn * R() * 1.55, a = cam.toScreen(w.x - mide / 2, w.y - mide, S.sw(), S.sh()), b = cam.toScreen(w.x + mide / 2, w.y, S.sw(), S.sh());
    return { x: (a.x + b.x) / 2, arriba: a.y, pie: b.y, ancho: b.x - a.x };
  };

  const R = (): number => Math.min(S.sh() * 0.52, S.sw() * 0.34);
  const center = (): { x: number; y: number } => ({ x: S.sw() / 2, y: S.sh() * 0.54 });
  const toWorld = (x: number, y: number): { x: number; y: number } => {
    const c = center(), r = R();
    return { x: c.x + x * r, y: c.y + y * r * SQUASH };
  };

  function makeTop(q: Top): Container {
    const c = new Container();
    const col = S.color(q.idx);
    const body = new Graphics()
      // La púa.
      .poly([-0.07, -0.2, 0.07, -0.2, 0, 0]).fill(0x9aa1ad).stroke({ width: 0.04, color: INK })
      // El cuerpo, cónico, con la mitad derecha en sombra para que tenga volumen.
      .poly([-0.5, -0.92, 0.5, -0.92, 0.16, -0.22, -0.16, -0.22]).fill(col)
      .poly([0.08, -0.92, 0.5, -0.92, 0.16, -0.22, 0.04, -0.22]).fill({ color: 0x000000, alpha: 0.22 })
      .poly([-0.5, -0.92, 0.5, -0.92, 0.16, -0.22, -0.16, -0.22]).stroke({ width: 0.06, color: INK, join: "round" })
      // La franja de la cuerda.
      .poly([-0.42, -0.72, 0.42, -0.72, 0.35, -0.6, -0.35, -0.6]).fill(lighten(col, 0.55))
      // La tapa, que se ve desde arriba.
      .ellipse(0, -0.92, 0.5, 0.17).fill(lighten(col, 0.3)).stroke({ width: 0.06, color: INK })
      // La cabeza.
      .ellipse(0, -1.02, 0.1, 0.08).fill(INK);
    const marks = new Graphics();
    const glint = new Graphics().ellipse(0, 0, 0.09, 0.05).fill({ color: 0xffffff, alpha: 0.85 });
    glint.y = -0.94;
    // El destello del golpe: la misma silueta en blanco, que se prende un instante.
    const flash = new Graphics()
      .poly([-0.07, -0.2, 0.07, -0.2, 0, 0]).fill(0xffffff)
      .poly([-0.5, -0.92, 0.5, -0.92, 0.16, -0.22, -0.16, -0.22]).fill(0xffffff)
      .ellipse(0, -0.92, 0.5, 0.17).fill(0xffffff);
    flash.alpha = 0;
    c.addChild(body, marks, glint, flash);
    q.glint = glint;
    q.marks = marks;
    q.flash = flash;
    return c;
  }

  function build(): void {
    const k = S.u();
    const W = S.sw(), H = S.sh();
    for (const c of [S.bg, S.scene, S.hud]) c.removeChildren().forEach((x) => x.destroy({ children: true }));
    // El patio: tierra apisonada, con piedritas sembradas.
    const earth = S.dark ? 0x3a2a1f : 0xe2c29a;
    S.bg.addChild(new Graphics().rect(0, 0, W, H).fill(earth));
    ground = new Graphics();
    chalk = new Graphics();
    dustG = new Graphics();
    shadows = new Graphics();
    trailG = new Graphics();
    topsLayer = new Container();
    topsLayer.sortableChildren = true;
    fxG = new Graphics();
    S.scene.addChild(ground, chalk, dustG, shadows, trailG, topsLayer, fxG);
    if (v3) {
      S.bg.visible = false;
      for (const c of [ground, chalk, dustG, shadows, trailG, topsLayer, fxG]) c.visible = false;
    }
    for (const q of tops) {
      q.view?.destroy({ children: true });
      q.view = makeTop(q);
      topsLayer.addChild(q.view);
      q.chip?.destroy({ children: true });
      q.chip = undefined;
      q.outChip?.destroy({ children: true });
      q.outChip = undefined;
    }
    // Las piedritas y la rayuela dibujada con tiza en una esquina.
    const pebble = S.dark ? 0x5b4636 : 0xc9a47a;
    for (let i = 0; i < 90; i++) {
      const px = (hash(i, 1) - 0.1) * W * 1.2, py = (hash(i, 2) - 0.1) * H * 1.2;
      ground.ellipse(px, py, (2 + hash(i, 3) * 4) * k, (1.5 + hash(i, 4) * 2.5) * k).fill({ color: pebble, alpha: 0.7 });
    }
    const chalkCol = S.dark ? 0xf1ece2 : 0xffffff;
    const hx = W * 0.07, hy = H * 0.62, hs = 34 * k;
    const cells: [number, number][] = [[0, 3], [0, 2], [-0.5, 1], [0.5, 1], [0, 0], [-0.5, -1], [0.5, -1], [0, -2]];
    cells.forEach(([cx, cy], i) => {
      ground.rect(hx + cx * hs, hy - cy * hs * 0.6, hs, hs * 0.6).stroke({ width: 2.5 * k, color: chalkCol, alpha: 0.55 });
      // Con contorno: tiza blanca sobre la tierra clara no llega a 4,5 a 1.
      // El borde es del color de la tierra del tema oscuro, para que siga
      // pareciendo tiza en el piso y no una calcomanía.
      const num = S.text(String(i + 1), { fontFamily: MONO, fontSize: 13 * k, fontWeight: "700", fill: chalkCol, stroke: contorno(13 * k, 0x3a2a1f) });
      num.alpha = 0.5;
      num.anchor.set(0.5);
      num.position.set(hx + cx * hs + hs / 2, hy - cy * hs * 0.6 + hs * 0.3);
      if (v3) num.visible = false;
      S.scene.addChildAt(num, 1);
    });
    // Las líneas de velocidad y el destello van debajo de la interfaz, que siempre se lee.
    linesG = new Graphics();
    flashG = new Graphics().rect(0, 0, W, H).fill(0xffffff);
    flashG.alpha = 0;
    S.hud.addChild(linesG, flashG);
    // El contador.
    counterBox = new Graphics();
    counter = S.text("", { fontFamily: letraDelContador(), fontSize: medidasContador(k).fuente, fontWeight: "700", fill: S.dark ? CREAM : INK });
    counter.anchor.set(0.5);
    counterMarcas = new Graphics();
    counterRoot = new Container();
    cifra = new Container();
    cifra.addChild(counterBox, counter);
    counterRoot.addChild(cifra, counterMarcas);
    counterRoot.position.set(22 * k, S.top() + 10 * k);
    S.hud.addChild(counterRoot);
    chips = new Container();
    S.hud.addChild(chips);
    ganan?.capa.destroy({ children: true });
    const capaDeQuienesGanan = S.deQuienesGanan.addChild(new Container());
    ganan = { capa: capaDeQuienesGanan, hilos: capaDeQuienesGanan.addChild(new Graphics()), fichas: [], antes: [] };
    // Con el 3D el rótulo va suelto sobre la tierra del patio, que no es ni clara ni oscura: letra crema con contorno de tinta (4,5 a 1 en los dos temas).
    const duelSize = Math.max(18, LEGIBLE.sec) * k;
    duelText = S.text("", tres
      ? { fontFamily: MONO, fontSize: duelSize, fontWeight: "700", fill: CREAM, stroke: contorno(duelSize) }
      : { fontFamily: MONO, fontSize: duelSize, fontWeight: "700", fill: S.dark ? CREAM : INK });
    duelText.anchor.set(1, 1);
    duelText.alpha = 0.9;
    duelText.position.set(W - 22 * k, H - S.bottom() - 18 * k);
    S.hud.addChild(duelText);
  }
  build();
  // Con poco destello: el blanco entero borraba a quien ganó con su trompo en la palma, que es lo que hay que ver.
  const crownUI = S.crown(names, winners, false, (i) => suColor(names[i] ?? ""), { destello: 0.25, renglonesJuntos: varios });
  S.onResize(build);
  {
    const c = center();
    cam.cut(c.x, c.y, 1.25);
  }

  /** La cámara: el ruedo al tirar, los golpes de cerca, el que sacan hasta la tiza, el mano a mano pegado, la ganadora. */
  /** Los que llegaron al final, cada uno de su nombre (encima, a la altura de la cabeza) a la púa. */
  function cajaDuelo(): Caja {
    const size = rn * R() * 1.55;
    return unir(fin.map((q) => {
      const w = toWorld(q.x, q.y);
      return { x: w.x - size * 0.6, y: w.y - size * 1.1, w: size * 1.2, h: size * 1.25 };
    }));
  }

  /**
   * Quiénes se paran alrededor del ruedo, en el orden de la lista. Todos o, si son más de los que entran, los primeros, llegue quien
   * llegue. Quien llega al final sin estar ahí entra de un salto cuando empieza el mano a mano, y antes de eso no está en ningún lado.
   */
  const { quienes, enLaRonda } = rondaDe(n, finIdx, varios ? winners : []);
  /** Quiénes llevan la ficha grande: salen de quienes están alrededor del ruedo desde el principio. A quien no se ve no hay cómo señalarlo. */
  const seVen = (de: readonly Sale[]): Sale[] => de.filter((s) => s.quien < enLaRonda), enGrande = { parada: conFicha(seVen(turnos.parada), 2), ancha: conFicha(seVen(turnos.ancha), 3) }, conSuFicha = (): Set<number> => (S.portrait() ? enGrande.parada : enGrande.ancha);
  const enHaz = { parada: conHaz(seVen(turnos.parada), enGrande.parada), ancha: conHaz(seVen(turnos.ancha), enGrande.ancha) };
  const enSuLugar = (id: number): Lugar => sitioDeEntrada(id, finIdx, enLaRonda, S.sw() < S.sh());
  /** Dónde está parada en el final la persona `id`: en la tiza, o en su lugar si son muchos. */
  const enLaTiza = (id: number): Lugar => lugaresDelFinal(finIdx, enSuLugar, entranEnLaTiza(quienes.length)).get(id) ?? enSuLugar(id);

  /** El trompo que gana entero, de la púa a lo más alto del cuerpo, en el mundo. */
  function cajaGanador(): Caja {
    const w = toWorld(win.x, win.y);
    const r = rn * R();
    return { x: w.x - r * 1.1, y: w.y - r * 2.2, w: r * 2.2, h: r * 2.4 };
  }

  /** Con la corona: debajo de donde sale el cartel y encima del relator. */
  function zonaGanador(): Zona {
    const k = S.u();
    return { x0: 8 * k, y0: S.placaBajo(winners.length) + 8 * k, x1: S.sw() - 8 * k, y1: S.sh() - S.bottom() - 8 * k };
  }

  /**
   * Dónde tienen que quedar: entre la barra de arriba y el relator, con lugar
   * arriba para medio nombre, que va centrado a la altura de la cabeza. El alto
   * es el del chip a la escala del mano a mano (`grande` en `draw`): 1,7 en
   * escritorio, 1 en el celular.
   */
  function zonaDuelo(): Zona {
    const k = S.u();
    const q = win.chip ?? riv.chip;
    const chip = (q ? q.height / (q.scale.y || 1) : 36 * k) * (S.portrait() ? 1 : 1.7);
    return { x0: 16 * k, y0: S.top() + chip / 2 + 8 * k, x1: S.sw() - 16 * k, y1: S.sh() - S.bottom() - 8 * k };
  }

  /**
   * El primer plano del mano a mano sobre uno de los dos (el que cabecea en su
   * casi, o el del susto): tan cerca como se pidió, pero con los dos trompos y
   * sus nombres adentro. Se corre lo justo hacia el otro y, si no alcanza, se
   * aleja lo justo. En escritorio, con 2,4 sobre el que cabeceaba, el otro
   * quedaba cortado detrás de la barra de arriba y sin su nombre (evaluación de
   * la subida 2, hallazgo 9). La caja es la de los dos, sea quien sea el que
   * cabecea: no dice quién gana.
   */
  function primerPlano(p: { x: number; y: number }, zoom: number): void {
    const v = dentro(cajaDuelo(), zonaDuelo(), { x: p.x, y: p.y - 30 * S.u(), z: zoom }, S.sw(), S.sh());
    cam.lookAt(v.x, v.y, v.z, 4);
  }

  /**
   * La toma del 3D sobre unos trompos: tan cerca como se pide, pero con todos enteros. El de más adelante queda arriba del relator y los
   * de los costados, adentro. Con la perspectiva el de adelante se ve más grande y más abajo que en el dibujo plano, y por eso no
   * alcanza con la guardia de la cámara. `hacia` corre la mira un poco a un lado.
   */
  function enCuadro(cuales: readonly Top[], quiere: number, ritmo: number, hacia: { x: number; y: number } | null = null): void {
    const xs = cuales.map((q) => q.x), x0 = Math.min(...xs), x1 = Math.max(...xs), medio = (x0 + x1) / 2, adelante = Math.max(...cuales.map((q) => q.y));
    const x = hacia ? medio + (hacia.x - medio) * 0.35 : medio, lado = Math.max(x1 - x, x - x0) + rn + 0.06;
    const p = toWorld(x, Math.max(-0.35, adelante - 0.24 - (hacia ? (adelante - hacia.y) * 0.1 : 0)));
    cam.lookAt(p.x, p.y, Math.max(0.94, Math.min(quiere, 1.12 / lado)), ritmo);
  }

  /** Cuándo la cámara se va con quien gana el primer premio. */
  const T_FRENTE = (subeEn[0] as number) - SALE_ANTES;
  /**
   * El final en 3D: con varios premios, primero entran todos los que ganan, cada quien en su lugar. Después la cámara va con quien ganó
   * el primero, que salta al medio, y baja hasta su pecho: queda adelante de todos, con el cielo y las cintas arriba.
   */
  function tomaFinal(): void {
    const parada = S.portrait();
    if (tAll >= T_FRENTE) {
      // Con el cartel de siempre, que va arriba, se aleja lo justo para que quien ganó y su trompo entren enteros debajo.
      const p = toWorld(AL_FRENTE.x, AL_FRENTE.z);
      return void cam.lookAt(p.x, p.y, acercaAlPrimero(parada, llegan.length, n, crowned && !caraDelShow()), 12);
    }
    const suben = llegan.filter((_, i) => entraEnLaToma(i, llegan.length)), sitios = suben.map(enLaTiza);
    const xs = [...sitios.map((p) => p.x), ...suben.map((id) => (byIdx.get(id) as Top).x)], x0 = Math.min(...xs), x1 = Math.max(...xs), z = Math.min(...sitios.map((p) => p.z)), atras = -0.3;
    // Lo más cerca que entran todos a lo ancho, contando que los de los costados están más adelante.
    const lejos = (x1 - x0 + 0.8) / (0.849 * (S.sw() / S.sh())), cabe = (parada ? 6.25 : 2.31) / Math.max(0.3, lejos + Math.max(...sitios.map((p) => p.z)) - z + atras);
    const p = toWorld((x0 + x1) / 2, z - atras);
    cam.lookAt(p.x, p.y, Math.max(0.58, Math.min(parada ? 1.5 : 1.1, cabe)), 8);
  }

  function direct(): void {
    const c = center();
    // Mientras pelean los dos, ninguna toma los corta ni les saca el nombre:
    // ni el viaje de la cámara entre una toma y otra, ni un golpe o un sacudón
    // (ver `proteger` en camera.ts). Son los dos, así que no dice quién gana.
    // Con la corona, el trompo que gana entero debajo del cartel con cualquier acercamiento (el golpe lo dejaba con la
    // mitad de arriba tapada por el cartel); antes, ni el del mano a mano. Recién desde la corona: antes sería delatarlo.
    // Con el 3D quien gana es una persona con su trompo en la palma, y la toma la arma `tomaFinal`.
    cam.proteger(crowned ? (v3 ? null : cajaGanador()) : phase === "duel" && duo && !v3 ? cajaDuelo() : null, crowned ? zonaGanador() : zonaDuelo());
    const fz = focus && tFx < focus.until ? focus : null;
    const look = (f: NonNullable<typeof focus>): void => {
      // Al sacado lo sigue hasta la tiza y no más allá: afuera del ruedo la
      // cámara mostraba un trompo solo con polvo, y "¡Quedan los mejores!"
      // salía sobre uno que volaba, sin los dos que importan.
      const pr = f.top ? Math.hypot(f.top.x, f.top.y) : 0;
      const s = pr > LIM ? LIM / pr : 1;
      const p = f.top ? toWorld(f.top.x * s, f.top.y * s) : toWorld(f.x, f.y);
      const up = f.top ? f.top.z * R() * s : 0;
      const zoom = f.zoom - (f.zoom - Math.min(f.zoom, 1.25)) * clamp((pr - LIM) / 0.15, 0, 1);
      cam.lookAt(p.x, p.y - up - 20 * S.u(), zoom, 5);
    };
    if (v3 && phase === "fight") {
      // Entran todos los que siguen y, atrás, su gente. En cada golpe se arrima un poco hacia ahí: el golpe y la ronda, los dos.
      const viene = [...hitterOf.values()].filter((h) => h.hit.stop > 0 && tAll >= h.hit.at - WIND - 0.3 && !(story.arc === "tapada" && (h.hitter === win || h.victim === win))).sort((a, b) => a.hit.at - b.hit.at)[0];
      const donde = edgeHit && tAll < edgeAt + 0.8 ? edgeTop : viene ? { x: (viene.hitter.x + viene.victim.x) / 2, y: (viene.hitter.y + viene.victim.y) / 2 } : fz ? (fz.top?.alive ? fz.top : { x: (fz.x - c.x) / R(), y: (fz.y - c.y) / (R() * SQUASH) }) : null;
      enCuadro(alive(), donde ? (S.portrait() ? 1.15 : 1.3) : 1.02 + 0.2 * (1 - alive().length / n), donde ? 5 : 2.5, donde);
    } else if (phase === "throw") cam.lookAt(c.x, c.y, 1.25 - 0.2 * ease.inOutCubic(clamp(tAll / T_THROW, 0, 1)), 2);
    else if (phase === "dance") {
      if (fz) look(fz);
      else cam.lookAt(c.x + Math.sin(tAll * 0.5) * 12 * S.u(), c.y, 1.08, 1.5, 0.012 * Math.sin(tAll * 0.7));
    } else if (phase === "fight") {
      // El golpe grande que viene: la cámara llega antes que el golpe, mientras
      // el que pega toma impulso, y el golpe cae en el cuadro. Llegar después
      // es mostrar un trompo que ya se va.
      let next: Charge | null = null;
      for (const ch of hitterOf.values()) {
        if (ch.hit.stop <= 0 || tAll < ch.hit.at - WIND - 0.3) continue;
        if (story.arc === "tapada" && (ch.hitter === win || ch.victim === win)) continue;
        if (!next || ch.hit.at < next.hit.at) next = ch;
      }
      if (edgeHit && tAll < edgeAt + 0.8) {
        const w = toWorld(edgeTop.x, edgeTop.y);
        cam.lookAt(w.x, w.y, 1.7, 5);
      } else if (next) {
        const a = toWorld(next.hitter.x, next.hitter.y), b = toWorld(next.victim.x, next.victim.y);
        cam.lookAt((a.x + b.x) / 2, (a.y + b.y) / 2 - 24 * S.u(), 1.55, 7);
      } else if (fz) look(fz);
      else cam.lookAt(c.x, c.y, 1.0 + 0.3 * (1 - alive().length / n), 2);
    } else if (v3 && duo && tAll >= T_SABE) tomaFinal();
    else if (v3 && phase === "duel") {
      const next = clashIdx < clashes.length ? T_DUEL + (clashes[clashIdx] as number) : Infinity, parado = S.portrait();
      const cabecea = varios || story.arc === "tapada" ? undefined : fin.find((q) => (tAll - q.casiAt >= 0 && tAll - q.casiAt < 1) || (q === sustoTop && wobbleSaid && !recoverSaid));
      const quiere = tFx < slowUntil ? 1.95 : cabecea ? 1.75 : tAll >= next - D_WIND ? 1.7 : 1.5;
      enCuadro(fin, M > 5 ? quiere - 0.25 : parado ? quiere + 0.1 : quiere, tAll - T_DUEL < 0.6 ? 12 : cabecea ? 4 : 5, cabecea ?? null);
    }
    else if (phase === "duel") {
      const a = toWorld(win.x, win.y), b = toWorld(riv.x, riv.y);
      const wob = sustoTop && wobbleSaid && !recoverSaid ? toWorld(sustoTop.x, sustoTop.y) : null;
      const slow = tFx < slowUntil;
      const next = clashIdx < clashes.length ? T_DUEL + (clashes[clashIdx] as number) : Infinity;
      // Antes de cada choque la cámara se cierra un poco: la sala sabe que viene.
      const tense = tAll >= next - D_WIND;
      // Al empezar el mano a mano, un corte rápido a los dos: la cámara venía
      // siguiendo al último que salió volando, y el "¡mano a mano!" se decía
      // sobre una pantalla vacía (lo encontró la revisión visual).
      const recien = tAll - T_DUEL < 0.6;
      // La cámara va al que cabecea en su casi. En la tapada no va a ninguno de
      // los dos: nunca busca a la ganadora, y si fuera solo a la rival, la sala
      // aprendería que al que mira la cámara le toca perder.
      const cabecea = story.arc === "tapada" ? undefined : [win, riv].find((q) => tAll - q.casiAt >= 0 && tAll - q.casiAt < 1);
      // En un celular la pantalla es angosta: el zoom se achica hasta que los dos
      // entren enteros (con dos en el ruedo, uno quedaba cortado contra el borde).
      const pareja = Math.hypot(b.x - a.x, b.y - a.y);
      const cabe = S.portrait() ? clamp((S.sw() * 0.8 - 60 * S.u()) / Math.max(1, pareja), 1.2, 9) : 9;
      if (cabecea) primerPlano(toWorld(cabecea.x, cabecea.y), Math.min(2.4, S.portrait() ? 1.8 : 9));
      else if (wob) primerPlano(wob, Math.min(2.4, cabe));
      else cam.lookAt((a.x + b.x) / 2, (a.y + b.y) / 2 - 20 * S.u(), Math.min(slow ? 2.5 : tense ? 2.2 : 2.0, cabe), recien ? 9 : slow ? 6 : 3);
    } else {
      const a = toWorld(win.x, win.y);
      const z = 1.5;
      // Con varios premios el cartel tiene más renglones: el trompo baja para
      // salir entero debajo.
      cam.lookAt(a.x, a.y - (S.sh() * (winners.length > 1 ? 0.21 : 0.12)) / z, z, 1.6);
    }
  }

  /** Las caras de la gente, en la pantalla: ningún nombre va encima. */
  function carasALaVista(): Caja[] {
    if (!v3) return [];
    return quienes.flatMap((id) => {
      const c = v3?.pantallaDe(PERSONA - id);
      return c ? [{ x: c.x - c.alto * 0.55, y: c.y, w: c.alto * 1.1, h: c.alto }] : [];
    });
  }

  function draw(): void {
    const k = S.u();
    const c = center(), r = R();
    // La tiza del ruedo, apenas temblada, y la cruz del medio (con el 3D, la dibuja él).
    if (!v3) {
      chalk.clear();
      const chalkCol = S.dark ? 0xf1ece2 : 0xffffff;
      const pts: number[] = [];
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const j = 1 + (hash(i % 64, 5) - 0.5) * 0.02;
        pts.push(c.x + Math.cos(a) * r * LIM * j, c.y + Math.sin(a) * r * LIM * SQUASH * j);
      }
      // Adentro del ruedo la tierra está barrida: un poco más clara.
      chalk.ellipse(c.x, c.y, r * LIM, r * LIM * SQUASH).fill({ color: 0xffffff, alpha: S.dark ? 0.05 : 0.14 });
      chalk.poly(pts).stroke({ width: 5 * k, color: chalkCol, alpha: 0.85 });
      chalk.moveTo(c.x - 10 * k, c.y - 6 * k).lineTo(c.x + 10 * k, c.y + 6 * k).moveTo(c.x + 10 * k, c.y - 6 * k).lineTo(c.x - 10 * k, c.y + 6 * k).stroke({ width: 3 * k, color: chalkCol, alpha: 0.6 });
    }

    const size = rn * r * 1.55;
    shadows.clear();
    dustG.clear();
    trailG.clear();
    fxG.clear();

    // El polvo, en el piso.
    const dustCol = S.dark ? 0x9a846c : 0xb08e68;
    for (const p of v3 ? [] : dusts) {
      const a = tFx - p.at;
      if (a < 0 || a > 0.7) continue;
      const w = toWorld(p.x, p.y);
      const f = a / 0.7;
      for (let i = 0; i < 5; i++) {
        const ang = hash(p.seed, i) * Math.PI * 2;
        const dd = size * (0.25 + 0.55 * ease.outCubic(f)) * (0.6 + 0.4 * p.pow);
        dustG.circle(w.x + Math.cos(ang) * dd, w.y + Math.sin(ang) * dd * SQUASH - size * 0.1 * f, size * (0.12 + 0.16 * f) * (0.7 + 0.5 * hash(p.seed, i + 5)))
          .fill({ color: dustCol, alpha: 0.42 * (1 - f) * (0.5 + 0.5 * p.pow) });
      }
    }

    // La estela: el que va rápido deja imágenes de sí mismo atrás, como en el animé.
    let ghosts = 0;
    for (const q of tops) {
      const m = q.trail.length / 3;
      if (v3 || !m || q.gone) continue;
      const col = S.color(q.idx);
      for (let i = 0; i < m && ghosts < 160; i++, ghosts++) {
        const a = (i + 1) / (m + 1);
        const w = toWorld(q.trail[i * 3] as number, q.trail[i * 3 + 1] as number);
        const z = (q.trail[i * 3 + 2] as number) * r;
        trailG.ellipse(w.x, w.y - size * 0.55 - z, size * 0.45 * (0.6 + 0.4 * a), size * 0.38 * (0.6 + 0.4 * a)).fill({ color: col, alpha: 0.24 * a });
      }
    }

    // Los trompos, ordenados por profundidad: el de más abajo va adelante.
    for (const q of tops) {
      const v = q.view as Container;
      v.zIndex = q.y;
      const w = toWorld(q.x, q.y);
      if (tAll < q.land) {
        // Todavía en el aire: viene desde abajo, en arco.
        const p = clamp(1 - (q.land - tAll) / 0.5, 0, 1);
        v.visible = p > 0;
        v.position.set(w.x, w.y - Math.sin(Math.PI * p) * 90 * k - (1 - p) * 60 * k + (1 - p) * S.sh() * 0.4);
        v.scale.set(size);
        v.rotation = (1 - p) * 4;
        continue;
      }
      if (q.gone) {
        v.visible = false;
        continue;
      }
      v.visible = true;
      // El golpe: se aplasta, rebota como goma y se prende en blanco un instante.
      const age = tFx - q.hitAt;
      const hp = age >= 0 && age < 0.4 ? q.hitPow * Math.exp(-age / 0.07) * Math.cos(age * 38) : 0;
      const fa = tFx - q.flashAt;
      (q.flash as Graphics).alpha = fa >= 0 && fa < 0.06 ? 0.9 * (1 - fa / 0.06) : 0;
      let sc = size;
      if (phase === "crown" && q === win) sc = size * (1 + 0.35 * ease.outBack(clamp((tAll - T_CROWN) * 2, 0, 1)));
      v.scale.set(sc * (1 + 0.22 * hp), sc * (1 - 0.18 * hp));
      const upright = q.alive || (q.kind === "fall" && q.out < WOBBLE_T);
      if (upright) {
        // El giro sale de la hora del juego: en la parada, el trompo también se congela.
        const ph = q.ph + q.rate * tAll;
        let wob = q.wob;
        // En el mano a mano los dos se cansan igual: si cabeceara cada vez más
        // solo la rival, se la veía perder antes del último choque.
        if (phase === "duel" && fin.includes(q)) wob += 0.05 * clamp((tAll - T_DUEL) / duelDur, 0, 1);
        if (q === sustoTop && wobbleSaid && !recoverSaid) wob = 0.32;
        // El casi de cada embestida del mano a mano: se inclina fuerte un instante y se endereza.
        const casi = tAll - q.casiAt;
        if (casi >= 0 && casi < 1.2) wob += 0.45 * Math.min(1, casi / 0.15) * (1 - clamp((casi - 0.5) / 0.7, 0, 1));
        // El que se quedó sin cuerda cabecea cada vez más fuerte y más rápido. En el final cabecean todos los que quedan, y a los
        // `T_SABE` los que siguen se enderezan y bailan sedita, sin moverse casi.
        const enFin = duo && fin.includes(q) && tAll >= T_CABECEAN, derecho = enFin && q.alive ? clamp((tAll - T_SABE) / 0.12, 0, 1) : 0;
        const dying = enFin ? clamp((tAll - T_CABECEAN) / WOBBLE_T, 0, 1) * (1 - derecho) : q.alive ? 0 : q.out / WOBBLE_T;
        wob *= 1 - 0.85 * derecho;
        wob += 0.55 * dying * dying;
        q.tilt = Math.sin(tAll * (5 + 7 * dying) + q.wobPh) * wob;
        v.rotation = q.tilt + q.lean;
        v.position.set(w.x, w.y);
        (q.glint as Graphics).x = Math.sin(ph) * 0.3;
        const mk = q.marks as Graphics;
        mk.clear();
        if (n <= 40) {
          for (let m = 0; m < 3; m++) {
            const ang = ph + (m * Math.PI * 2) / 3;
            if (Math.cos(ang) < 0) continue;
            const mx = Math.sin(ang) * 0.34;
            mk.rect(mx - 0.025, -0.83, 0.05, 0.2).fill({ color: INK, alpha: 0.55 });
          }
        }
        if (!v3) shadows.ellipse(w.x, w.y + 2 * k, size * 0.42, size * 0.13).fill({ color: 0x000000, alpha: 0.28 });
        // La ganadora, en la coronación: crece un poco y brilla desde abajo.
        if (phase === "crown" && q === win) {
          const g = ease.outBack(clamp((tAll - T_CROWN) * 2, 0, 1));
          if (!v3) shadows.ellipse(w.x, w.y + 2 * k, size * (0.8 + 0.5 * g), size * (0.26 + 0.16 * g)).fill({ color: YELLOW, alpha: 0.35 });
        }
      } else if (q.kind === "kick") {
        // Sacado: vuela girando, pica en el piso y queda acostado. La sombra
        // se queda en el piso y se achica con la altura: así se lee que vuela.
        if (q.groundAt < 0) v.rotation = q.rot;
        else v.rotation = q.rot + (q.fallDir * 1.45 - q.rot) * ease.outCubic(clamp((q.out - q.groundAt) / 0.18, 0, 1));
        v.position.set(w.x, w.y - q.z * r);
        (q.marks as Graphics).clear();
        const s = 1 / (1 + q.z * 6);
        if (!v3) shadows.ellipse(w.x, w.y + 2 * k, size * 0.5 * s, size * 0.14 * s).fill({ color: 0x000000, alpha: 0.22 * s * clamp((2 - q.out) / 0.6, 0, 1) });
      } else {
        // Sin cuerda: se viene abajo acelerando, como cae de verdad, y rebota un poco.
        const p = clamp((q.out - WOBBLE_T) / 0.28, 0, 1);
        const after = q.out - WOBBLE_T - 0.28;
        const b = after > 0 ? Math.abs(Math.sin(after * 16)) * 0.1 * Math.exp(-after * 9) : 0;
        v.rotation = q.tilt * (1 - p) + q.fallDir * (1.45 * p * p - b);
        v.position.set(w.x, w.y);
        (q.marks as Graphics).clear();
        if (!v3) shadows.ellipse(w.x + q.fallDir * size * 0.45 * p, w.y + 2 * k, size * (0.42 + 0.13 * p), size * 0.13).fill({ color: 0x000000, alpha: 0.2 * clamp((2 - q.out) / 0.6, 0, 1) });
      }
      // Los que salieron se apagan antes de los dos segundos: si quedaran
      // tirados, en el mano a mano taparían a los dos que importan.
      v.alpha = q.alive ? 1 : clamp((2 - q.out) / 0.6, 0, 1);
      if (!q.alive && v.alpha <= 0) {
        v.visible = false;
        q.gone = true;
        if (log && q.kind === "kick") log.afuera.push({ idx: q.idx, r: Math.hypot(q.x, q.y) });
      }
    }

    // Con el 3D: lo que el 2D ya puso en este cuadro, para que lo vista (src/games/tres/trompo-3d.ts).
    const salen = phase === "crown" ? salenAhora().map((x) => ({ ...x, at: neutra ? x.at : Math.min(x.at, tAll - 9), callada: true })) : salenAhora();
    /** A quién le toca, y desde hace cuánto: todavía no pasó. */
    const leToca = new Map(salen.filter((x) => tAll < x.at + (x.casi ? 0.4 : 0) && !x.callada).map((x) => [x.quien, tAll - x.at + TIEMPOS.avisa]));
    if (v3) {
      const trompos: TrompoEntrada[] = tops.map((q) => {
        const v = q.view as Container;
        const w = toWorld(q.x, q.y);
        return {
          id: q.idx,
          x: w.x,
          y: w.y,
          inclinacion: v.rotation,
          sx: v.scale.x / size,
          sy: v.scale.y / size,
          destello: (q.flash as Graphics).alpha,
          giro: q.ph + q.rate * tAll,
          cae: { falta: q.land - tAll, x: q.x, z: q.y },
          sale: q.alive ? null : { ...(q.sale ?? { x: q.x, y: q.y, vx: 0, vy: 0, vz: 0, sacado: false }), hace: q.out },
          toca: leToca.get(q.idx) ?? -1,
          premio: neutra || premiados.has(q.idx),
          susto: Math.min(tAll - q.casiAt, edgeHit && q === edgeTop && edgeAt >= 0 ? tAll - edgeAt : 99, q === sustoTop && wobbleSaid ? tAll - (T_DUEL + duelDur * 0.5) : 99),
        };
      });
      const impactos: ImpactoEntrada[] = impacts.map((im) => ({ x: im.x, y: im.y, edad: tFx - im.at, pow: im.pow, tier: im.tier, seed: im.seed, nx: im.nx, ny: im.ny }));
      const polvos: PolvoEntrada[] = dusts.map((p) => ({ x: p.x, y: p.y, edad: tFx - p.at, pow: p.pow, seed: p.seed }));
      v3.frame({
        ...entradaBase(S, tFx),
        ruedo: { cx: c.x, cy: c.y, r },
        radio: rn * r,
        trompos,
        impactos: impactos.filter((i) => i.edad >= 0 && i.edad <= 0.6),
        polvos: polvos.filter((p) => p.edad >= 0 && p.edad <= 0.7),
        nombres: names,
        quienes,
        enLaRonda,
        miran: aQuienMiran(tAll, salen, conSuFicha()),
        finalistas: finIdx,
        duelo: duo ? tAll - T_DUEL : -99,
        cabecean: duo ? tAll - T_CABECEAN : -99,
        // Recién cuando se sabe: antes la vista no recibe a nadie que gane.
        // Con el cartel, también quien ganó y ya tenía su trompo en la mano.
        suben: tAll >= T_SABE ? [...llegan.map((id, i) => ({ id, hace: tAll - (subeEn[i] as number) })), ...(varios && phase === "crown" ? winners.slice(llegan.length).map((id) => ({ id, hace: tAll - T_CROWN, loTiene: true })) : [])] : [],
        golpe: tAll - T_CROWN,
        baja: ease.inOutCubic(clamp((tAll - T_FRENTE) / 0.3, 0, 1)) + (crowned && !caraDelShow() ? clamp((tAll - T_CROWN) / 0.15, 0, 1) : 0),
        tarde: clamp(tAll / T_CROWN, 0, 1),
        ritmo: paceFactor(),
      });
    }

    // Los golpes: la estrella, la onda en el piso y las chispas.
    for (const im of v3 ? [] : impacts) {
      const a = tFx - im.at;
      if (a < 0 || a > 0.6) continue;
      const w = toWorld(im.x, im.y);
      // A media altura de los trompos, que es donde se tocan.
      const cy = w.y - size * 0.5;
      const big = im.tier >= 2;
      if (im.tier >= 1 && a < 0.22) {
        // La estrella aparece de golpe, con un rebote, y se va rápido.
        const s = a < 0.05 ? ease.outBack(a / 0.05) : 1 - ease.inOutCubic((a - 0.05) / 0.17);
        const R0 = size * (0.45 + 0.35 * im.pow) * (im.tier === 3 ? 1.7 : big ? 1.3 : 1) * s;
        if (R0 > 0.5) {
          const star: number[] = [];
          const rot0 = hash(im.seed, 3) * Math.PI;
          for (let i = 0; i < 16; i++) {
            const ang = rot0 + (i / 16) * Math.PI * 2;
            const rr = i % 2 ? R0 * 0.42 : R0 * (0.85 + 0.3 * hash(im.seed, i));
            star.push(w.x + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
          }
          fxG.poly(star).fill(YELLOW).stroke({ width: 2.5 * k, color: INK, join: "round" });
          fxG.circle(w.x, cy, R0 * 0.24).fill(0xffffff);
        }
      }
      if (im.tier >= 1 && a < 0.4) {
        // La onda corre por el piso, en perspectiva como el ruedo.
        const p = a / 0.4;
        const rx = size * (0.4 + (im.tier === 3 ? 3.2 : big ? 2.4 : 1.6) * ease.outCubic(p));
        fxG.ellipse(w.x, w.y, rx, rx * SQUASH).stroke({ width: (4.5 * (1 - p) + 1) * k, color: 0xffffff, alpha: 0.8 * (1 - p) });
      }
      // Las chispas salen sobre todo de costado, como del roce de dos giros, y caen.
      const cnt = im.tier === 3 ? 22 : im.tier === 2 ? 16 : im.tier === 1 ? 10 : 4;
      const base = Math.atan2(im.ny * SQUASH, im.nx);
      for (let i = 0; i < cnt; i++) {
        const h1 = hash(im.seed, i + 11), h2 = hash(im.seed, i + 37), h3 = hash(im.seed, i + 63);
        const L = 0.22 + h3 * 0.28;
        if (a > L) continue;
        const side = i % 4 === 3 ? 0 : i % 2 ? 1 : -1;
        const ang = base + (side * Math.PI) / 2 + (h1 - 0.5) * 1.1;
        const sp = (220 + h2 * 380) * k * (0.55 + im.pow) * (im.tier === 0 ? 0.6 : 1);
        const up = (90 + h3 * 160) * k;
        // La cola de la chispa: lo que recorrió en los últimos 50 ms. Se lee como una raya, no como un punto.
        const ta = Math.max(0, a - (im.tier === 0 ? 0.03 : 0.05));
        const x1 = w.x + Math.cos(ang) * sp * a, y1 = cy + Math.sin(ang) * sp * a - up * a + 900 * k * a * a;
        const x0 = w.x + Math.cos(ang) * sp * ta, y0 = cy + Math.sin(ang) * sp * ta - up * ta + 900 * k * ta * ta;
        const life = 1 - a / L;
        fxG.moveTo(x0, y0).lineTo(x1, y1).stroke({
          width: (1 + 3 * life) * k * (im.tier === 0 ? 0.7 : 1),
          color: a < L * 0.35 ? 0xffffff : h1 > 0.5 ? YELLOW : 0xff8a1f,
          cap: "round",
        });
      }
    }

    // El destello de pantalla, solo en los choques del mano a mano: uno por
    // segundo como mucho, lejos de los tres por segundo que pueden molestar.
    flashG.alpha = tFx >= flashAt && tFx - flashAt < 0.14 ? flashPow * (1 - (tFx - flashAt) / 0.14) : 0;
    // Las líneas de velocidad del animé: en la toma de impulso del último
    // choque y durante la cámara lenta.
    linesG.clear();
    const lastWind = duo && phase === "duel" && clashIdx === clashes.length - 1 && tAll >= T_DUEL + (clashes.at(-1) as number) - D_WIND;
    if (tFx < slowUntil || lastWind) {
      const W = S.sw(), H = S.sh();
      const R1 = Math.hypot(W, H) * 0.55;
      const frame = Math.floor(tFx * 24) % 8;
      for (let i = 0; i < 22; i++) {
        const ang = hash(i, 40 + frame) * Math.PI * 2;
        const r2 = R1 * (0.62 + 0.14 * hash(i, 50 + frame));
        linesG.moveTo(W / 2 + Math.cos(ang) * R1, H / 2 + Math.sin(ang) * R1)
          .lineTo(W / 2 + Math.cos(ang) * r2, H / 2 + Math.sin(ang) * r2)
          .stroke({ width: (2 + 2.5 * hash(i, 60 + frame)) * k, color: S.dark ? 0xffffff : INK, alpha: 0.32 });
      }
    }

    // Pasar lista: mientras bailan, antes del primer choque, los nombres de a
    // tandas encima de cada trompo, para que cada uno sepa cuál es el suyo.
    // En vertical, de a cinco: con ocho, el chip ancho no entraba entre el
    // contador y el ruedo, y la torre quedaba lejos de su trompo.
    const roll = phase === "crown" ? [] : S.batch(n, tAll, T_THROW - 0.8, fight0 - 0.05, undefined, S.portrait() ? 5 : 8);
    const live = alive();
    // El contador, antes que los nombres: se acomodan con lo que ocupa en este cuadro, también en el que aparece.
    // Recién cuando cayeron todos: mientras los tiraban, QUEDAN 3 DE 12 parecía que habían salido nueve. Y no baja hasta que se sabe.
    // Con el cartel de quien gana ya no dice nada, y asomaba cortado por un costado.
    counterRoot.visible = landed >= n && phase !== "crown";
    const inRing = live.length + (duo && !riv.alive && tAll < T_SABE ? 1 : 0);
    counter.text = textoDelContador(`${t(inRing === 1 ? "marcadorQueda" : "marcadorQuedan")}  ${inRing} ${t("marcadorDe")} ${n}`);
    const bw = counter.width + medidasContador(k).aire, bh = medidasContador(k).alto;
    counter.position.set(bw / 2, bh / 2);
    cajaDelContador(counterBox, bw, bh, k, S.dark ? 0x221a33 : 0xffffff);
    // A lo ancho, la fila de marcas solo ocupa la esquina, como en los demás juegos: en un renglón llegaba a media pantalla.
    pintarMarcas(counterMarcas, { total: n, quedan: inRing, k, w: S.sw(), ...(S.portrait() ? {} : { anchoMax: S.sw() * 0.27, filasMax: 4 }) });
    // El contador no se tapa: en un celular, con la letra legible, la columna
    // de nombres subía hasta encima de él. Las caras de la gente tampoco.
    cifra.scale.set(latido(tAll, salen.map((x) => (x.casi ? -9 : x.at))));
    const cont = counterRoot.getBounds(), caras = carasALaVista();
    const marcas = S.portrait() ? {} : { anchoMax: S.sw() * 0.27, filasMax: 4 }, yaSalieron = [...salioEn.keys()];
    const grandes = salidas.cuadro({
      t: tAll, salen, conFicha: conSuFicha(), conHaz: S.portrait() ? enHaz.parada : enHaz.ancha, donde: personaEnPantalla, suCosa: (i) => (byIdx.get(i)?.alive ? trompoEnPantalla(i) : null),
      luz: (orden) => {
        const p = luzDelContador(n - 1 - Math.max(0, yaSalieron.indexOf((salen[orden] as Sale).quien)), { total: n, k, w: S.sw(), ancho: bw, ...marcas });
        return { x: counterRoot.x + p.x, y: counterRoot.y + p.y, d: p.d };
      },
      zona: { x0: 8 * k, y0: S.top() + 6 * k, x1: S.sw() - 8 * k, y1: S.sh() - S.bottom() - 6 * k },
      // Ningún farolito le tapa la cara a quien sigue. Y desde que se sabe, nada a quien gana: en la fiesta, su persona y su trompo. Si alguien con premio salió antes, hasta
      // el cartel solo cuentan quienes llegaron al final: apagarle el farolito a quien ya volvió diría que ganó.
      libre: () => [...carasDeQuienesSiguen(n, tAll, salen, personaEnPantalla), ...(tAll < T_SABE ? [] : (neutra && phase !== "crown" ? llegan : winners).flatMap((i): Caja[] => { const c = v3?.pantallaDe(i), q = personaEnPantalla(i); return [...(c && phase === "crown" ? [{ x: c.x - c.alto * 0.4, y: c.y, w: c.alto * 0.8, h: c.alto }] : []), ...(q ? [{ x: q.x - q.ancho * 0.7, y: q.arriba - 0.3 * (q.pie - q.arriba), w: q.ancho * 1.4, h: 1.3 * (q.pie - q.arriba) }] : [])]; }))],
      contador: { x: cont.x, y: cont.y, w: Math.max(cont.width, bw * LATE), h: Math.max(cont.height, bh * LATE) },
      // Los trompos que bailan se ven mientras alguien sale: ahí pasa todo.
      cuida: () => [...caras.map((c) => ({ ...c, peso: 2.5 })), ...tops.flatMap((q) => { const c = q.alive ? trompoEnPantalla(q.idx) : null; return c ? [{ x: c.x - c.ancho / 2, y: c.arriba, w: c.ancho, h: c.pie - c.arriba, peso: 3 }] : []; })],
    });
    /** Mientras a alguien le toca, los demás nombres bajan un poco: el que manda es el suyo. Cuando quedan pocos, ni eso. */
    const bajito = inRing <= POCAS ? 1 : 1 - (1 - LOS_DEMAS) * laLuzQueMas(tAll, salen, grandes);
    // Con el 3D los pone la misma cuenta que después los sigue: al lado de su trompo y sin tapar una cara.
    const aMano = !!v3;
    S.tags(names, aMano ? [] : roll, (i) => {
      const q = byIdx.get(i);
      if (!q || !q.alive || tAll < q.land) return null;
      // Con el 3D, encima de la cabeza del trompo tal como la ve su cámara.
      if (v3) {
        const pan = v3.pantallaDe(i);
        return pan ? { x: pan.x, y: pan.y - pan.alto * 0.12 } : null;
      }
      const w = toWorld(q.x, q.y);
      return cam.toScreen(w.x, w.y - size * 1.15, S.sw(), S.sh());
    }, [cont]);

    // Los nombres: los que siguen, cuando quedan pocos, y los que acaban de salir.
    // Cuáles se ven se resuelve al final y una sola vez: apagarlos y prenderlos en cada cuadro obligaba a armar de nuevo toda la interfaz.
    const aLaVista = new Set<Container>();
    if ((aMano || !roll.length) && phase !== "crown") {
      // Con hasta 14 personas, todos llevan su nombre mientras bailan, no solo
      // cuando quedan ocho: el que espera su turno ya sabe cuál es su trompo.
      const hasta = n <= 14 ? 14 : 8;
      let vivos = roll.length ? live.filter((q) => tAll >= q.land && roll.includes(q.idx)) : live.length <= hasta ? live.filter((q) => tAll >= q.land) : [];
      // La rival conserva su nombre mientras cabecean todos: que se le vaya antes la delataría.
      if (phase === "duel" && duo && !riv.alive && tAll < T_SABE) vivos.push(riv);
      // En el final con varios premios, cada quien recién lleva su nombre cuando su trompo está en la palma, y el primero, el cartel.
      // Desde que el primero salta al frente, nadie más: tapa a los de atrás, y el nombre de otro pegado a él parecía el suyo. Los dice el cartel.
      const alFinal = tAll >= T_SABE, alFrente = !!v3 && tAll >= (subeEn[0] as number), conNombre = alFinal && varios && !alFrente ? conNombreEnElFinal(llegan, subeEn, tAll) : [];
      if (alFinal) vivos = varios ? live.filter((q) => conNombre.includes(q.idx)) : vivos.filter(() => tAll < (subeEn[0] as number));
      // Los que salen llevan su nombre hasta la mano, de a cuatro como mucho (los más recientes). En la toma final, ninguno: el único
      // nombre en la pantalla justo antes del golpe no puede ser el de quien perdió.
      const OUT_TAG = 1.2;
      const seVan = tops.filter((q) => q.tagOut && !grandes.has(q.idx) && tAll < T_SABE && !q.alive && !(v3 ? q.out > 2 : q.gone) && q.out < OUT_TAG && !vivos.includes(q)).sort((a, b) => a.out - b.out).slice(0, 4);
      // En el mano a mano, grandes: a 8 px de mayúscula no se leían desde el
      // fondo. En un celular, la base legible (CHIP_SCALE) ya alcanza: más
      // grandes tapaban a los dos trompos justo en el choque que decide.
      const grande = S.portrait() ? 1 : roll.length ? 1 : vivos.length <= 2 ? 1.7 : vivos.length <= 4 ? 1.3 : 1;
      const W = S.sw(), H = S.sh();
      /** Dónde se ve el cuerpo de un trompo, en la pantalla. */
      const cuerpoDe = (q: Top): Caja | null => {
        if (v3) {
          const pan = v3.pantallaDe(q.idx);
          return pan ? { x: pan.x - pan.alto * 0.45, y: pan.y, w: pan.alto * 0.9, h: pan.alto } : null;
        }
        const w = toWorld(q.x, q.y), up = !q.alive && q.kind === "kick" ? q.z * r : 0;
        const a = cam.toScreen(w.x - size * 0.5, w.y - up - size * 1.05, W, H), b = cam.toScreen(w.x + size * 0.5, w.y - up, W, H);
        return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      };
      const cuerpos = new Map(tops.filter((q) => (q.alive ? tAll >= q.land : vivos.includes(q) || seVan.includes(q))).map((q) => [q, cuerpoDe(q)] as const));
      const at = [...vivos.map((q) => ({ q, out: false })), ...seVan.map((q) => ({ q, out: true }))].filter((o) => !grandes.has(o.q.idx))
        .map((o) => ({ ...o, c: cuerpos.get(o.q) ?? null }))
        // El nombre de uno que ya salió de cuadro no va: pegado al borde engañaba. En el final, cuando la cámara va con el primero, tampoco.
        .filter((o): o is typeof o & { c: Caja } => !!o.c && ((!o.out && !conNombre.length) || (o.c.x + o.c.w > 0 && o.c.x < W && o.c.y + o.c.h > S.top() && o.c.y < H - S.bottom())))
        .sort((a, b) => a.c.y - b.c.y || a.q.idx - b.q.idx);
      const puestos: Caja[] = [...grandes.values()];
      const contador: Caja = { x: cont.x, y: cont.y, w: cont.width, h: cont.height };
      for (const { q, out, c: suyo } of at) {
        const nm = cortos[q.idx] ?? "", entero = names[q.idx] ?? "";
        const chip = out ? (q.outChip ??= chips.addChild(S.chip(nm, 1, entero, suColor(entero)))) : (q.chip ??= chips.addChild(S.chip(nm, 1, entero, suColor(entero))));
        chip.alpha = out ? clamp((OUT_TAG - q.out) / 0.3, 0, 1) : bajito;
        // Quien sale pierde el color también en su ficha chica. Si todavía no se puede decir que perdió, queda como estaba.
        if (out) chip.tint = neutra ? 0xffffff : NOMBRE_SIN_COLOR;
        aLaVista.add(chip);
        /**
         * Dónde va el nombre a esa escala: a un costado de su trompo, arriba o abajo, donde menos tape. Una cara, otro nombre y el
         * contador pesan mucho más que otro trompo. Si donde estaba en el cuadro de antes sigue sirviendo, se queda: que no salte.
         */
        const ubicar = (sc: number): { lado: number; costo: number; caja: Caja; pisado: number; enCara: number } => {
          chip.scale.set(sc);
          const w = chip.width, h = chip.height + 2 * k, area = w * h, medio = suyo.x + suyo.w / 2, aire = 4 * k;
          const lugares: readonly (readonly [number, number])[] = [
            [medio + suyo.h * 0.35 + aire, suyo.y - h * 0.6], [medio - suyo.h * 0.35 - aire - w, suyo.y - h * 0.6], [medio - w / 2, suyo.y - h - aire], [medio - w / 2, suyo.y + suyo.h + aire],
            [suyo.x + suyo.w + aire, suyo.y + suyo.h * 0.4], [suyo.x - aire - w, suyo.y + suyo.h * 0.4], [medio + suyo.h * 0.3, suyo.y + suyo.h * 0.9], [medio - suyo.h * 0.3 - w, suyo.y + suyo.h * 0.9],
            [medio - w / 2, suyo.y - 2.1 * h - aire], [medio - w / 2, suyo.y + suyo.h + h + 2 * aire],
            [medio + suyo.h * 0.3, suyo.y - 1.7 * h], [medio - suyo.h * 0.3 - w, suyo.y - 1.7 * h], [medio + suyo.h * 0.3, suyo.y + suyo.h + 1.1 * h], [medio - suyo.h * 0.3 - w, suyo.y + suyo.h + 1.1 * h],
          ];
          let mejor = { lado: 0, costo: Infinity, caja: { x: 0, y: 0, w, h }, pisado: 0, enCara: 0 };
          lugares.forEach(([x0, y0], lado) => {
            const x = clamp(x0, 10 * k, Math.max(10 * k, W - w - 10 * k)), y = clamp(y0, S.top() + aire, Math.max(S.top() + aire, H - S.bottom() - h * 1.35 - aire)), caja = { x, y, w, h };
            let costo = (Math.hypot(x - x0, y - y0) / h) * 0.6 + lado * 0.02 + (lado > 7 ? 0.3 : 0) + (q.lado === lado ? -0.18 : 0);
            let pisado = 0, enCara = 0;
            for (const o of caras) {
              costo += (6 * pisa(caja, o)) / Math.min(area, o.w * o.h);
              enCara = Math.max(enCara, pisa(caja, o) / (o.w * o.h));
            }
            for (const o of puestos) pisado = Math.max(pisado, pisa(caja, o) / area);
            costo += 12 * pisado;
            costo += (20 * pisa(caja, contador)) / area;
            pisado = Math.max(pisado, pisa(caja, contador) / area);
            for (const [otro, o] of cuerpos) if (o) costo += ((otro === q ? 1.4 : 2.2) * pisa(caja, o)) / Math.min(area, Math.max(1, o.w * o.h));
            if (costo < mejor.costo) mejor = { lado, costo, caja, pisado, enCara };
          });
          return mejor;
        };
        let pos = ubicar(out ? 1 : grande);
        // Si a lo grande tapa algo que importa, a la letra de siempre.
        if (pos.costo > 1.2 && !out && grande > 1) pos = ubicar(1);
        q.lado = pos.lado;
        // Si ni así hay lugar, en este cuadro no va: dos nombres encimados no los lee nadie, y el contador se tiene que leer siempre. Y del
        // cuarto premio en adelante, encima de una cara tampoco: son muchos a la vez, y están en el cartel.
        if (pos.pisado > 0.04 || (pos.enCara > 0.12 && conNombre.includes(q.idx) && llegan.indexOf(q.idx) > 2)) {
          aLaVista.delete(chip);
          continue;
        }
        puestos.push(pos.caja);
        chip.position.set(pos.caja.x, pos.caja.y + pos.caja.h / 2);
      }
    }
    for (const q of tops) for (const c of [q.chip, q.outChip]) if (c) c.visible = aLaVista.has(c);

    // Con la cara nueva no va: cuántos choques llevan no dice quién sigue, y el relator los cuenta.
    duelText.text = phase === "duel" && !conMundo() ? `${t("cTroDuelLbl")} ${Math.min(clashHits, clashes.length)}/${clashes.length}` : "";
    duelText.visible = tAll < T_CABECEAN;
    if (phase === "crown") {
      // El primer cuadro del 3D puede tardar más que el ataque del acorde. Tocarlo recién al poner el cartel.
      sonarCorona();
      crownUI.at(tAll - T_CROWN);
    }
    nombrarAQuienesGanan();
  }

  /**
   * Con el cartel y varios premios, cada quien que gana lleva su nombre, también el primero (`nombres-de-quienes-ganan.ts`). Van en la capa
   * que no se apaga con el cartel, entre su borde y el relator. Más de doce no entran sin pisarse: ahí los dice el cartel.
   */
  function nombrarAQuienesGanan(): void {
    const ver = phase === "crown" && !!v3 && winners.length > 1 && winners.length <= 12, desde = ver ? S.cartelBajo() : null;
    ganan.capa.visible = desde !== null;
    if (desde === null || !v3) return;
    const k = S.u(), aire = 4 * k;
    ganan.capa.alpha = clamp((tAll - T_CROWN - 0.3) / 0.25, 0, 1);
    const quienesSon = winners.map((id) => {
      const cara = v3?.pantallaDe(PERSONA - id), entero = v3?.pantallaDe(id);
      if (!cara) return null;
      const f = (ganan.fichas[id] ??= ganan.capa.addChild(S.chip(cortos[id] ?? "", 1, names[id] ?? "", suColor(names[id] ?? ""))));
      const cosa = entero && entero.y < cara.y ? { x0: cara.x - cara.alto * 0.4, x1: cara.x + cara.alto * 0.4, y0: entero.y, y1: cara.y } : undefined;
      return { x: cara.x, arriba: cara.y, menton: cara.y + cara.alto, pies: cara.y + 1.74 * cara.alto, w: f.width, h: f.height + 2 * k, ...(cosa ? { cosa } : {}) };
    });
    const caras = quienes.flatMap((id) => {
      const c = v3?.pantallaDe(PERSONA - id);
      return c ? [caraDeQuien({ x: c.x, arriba: c.y, menton: c.y + c.alto })] : [];
    });
    const lugares = nombresDeQuienesGanan(quienesSon, { x0: 4, y0: desde + aire, x1: S.sw() - 4, y1: S.piso() - aire }, caras, aire, ganan.antes);
    ponerNombres(winners.map((id) => ganan.fichas[id]), quienesSon, lugares, { hilos: ganan.hilos, antes: ganan.antes, k, tinta: INK, papel: CREAM });
  }

  let duelSaid = false;
  // Para el auditor de emoción: el trompo ganador, en la pantalla.
  S.ganadorEn(() => {
    if (v3) {
      // Con el cartel, quien gana es la persona con su trompo: la vista la da entera, de los pies a lo que lleva en alto.
      const pan = v3.pantallaDe(winnerIdx);
      return pan ? { x: pan.x - pan.alto * 0.38, y: pan.y, w: pan.alto * 0.76, h: pan.alto } : null;
    }
    const sw = S.sw(), sh = S.sh();
    const b = cajaGanador();
    const z = cam.toScreen(1, 0, sw, sh).x - cam.toScreen(0, 0, sw, sh).x;
    const s = cam.toScreen(b.x, b.y, sw, sh);
    return { x: s.x, y: s.y, w: b.w * z, h: b.h * z };
  });

  // `?auditar=nino`: la prueba del niño (`scripts/audit-nino.mjs`) lee quiénes siguen bailando, adónde mirar, cuánto falta y qué pasó. Solo lee.
  // Lo que ya pasó, con su hora de verdad; lo que falta, con la hora que el juego planeó (nunca antes de ahora: si todavía no pasó, no pasó).
  const planNino = (): PlanDelTrompo => {
    const ahora = tAll + 0.001;
    const salidas = victims.map((v) => ({ persona: v, at: salioEn.get(v) ?? Math.max(outAt.get(v) ?? Infinity, ahora) }));
    if (duo && !todosGanan) salidas.push({ persona: rivalIdx, at: T_SABE });
    const hechos: PlanDelTrompo["hechos"][number][] = [{ desde: 0, tipo: "empezo" }, { desde: T_DUEL, tipo: "empezo" }];
    if (n > 2) hechos.push({ desde: T_FIGHT, tipo: "empezo" });
    if (edgeHit) hechos.push({ desde: edgeAt >= 0 ? edgeAt : Math.max(T_EDGE, ahora), tipo: "casi", quien: edgeIdx });
    casiDe.forEach((q, i) => {
      if (q) hechos.push({ desde: choqueEn[i] ?? Math.max(T_DUEL + (clashes[i] as number), ahora), tipo: "casi", quien: q.idx });
    });
    if (sustoTop) hechos.push({ desde: T_DUEL + duelDur * 0.5, tipo: "casi", quien: sustoTop.idx });
    return { n, salidas, hechos, ganador: winnerIdx, duracion: T_CROWN };
  };
  exponerNino({
    forma: FORMA_TROMPO,
    duracion: T_CROWN,
    t: () => tAll,
    verdad: () => {
      const r = respuestasTrompo(planNino(), tAll);
      // Adónde mirar: en pantalla, el medio de los trompos que siguen bailando (y la rival mientras cae).
      const vivos = tops.filter((q) => q.alive || (q === riv && tAll < T_SABE));
      const dondeEstan = (vivos.length ? vivos : [win]).map((q) => {
        const pan = v3?.pantallaDe(q.idx);
        if (pan) return { x: pan.x, y: pan.y + pan.alto * 0.5 };
        const w = toWorld(q.x, q.y);
        return cam.toScreen(w.x, w.y, S.sw(), S.sh());
      });
      const m = dondeEstan.length;
      return { ...r, adelante: { ...r.adelante, lugar: lugarDe(dondeEstan.reduce((a, b) => a + b.x, 0) / m, dondeEstan.reduce((a, b) => a + b.y, 0) / m, S.sw(), S.sh()) } };
    },
  });

  S.run((dt, now) => {
    tFx += dt;
    // La parada congela el juego; la cámara lenta lo lleva al 30%. Los efectos
    // y la cámara siguen con el reloj de siempre.
    let g = dt;
    if (stop > 0) {
      const used = Math.min(stop, g);
      stop -= used;
      g -= used;
    }
    if (g > 0 && tFx < slowUntil) g *= SLOW;
    tAll += g;
    S.breath(tAll, T_CROWN, tFx < slowUntil ? SLOW : 1);
    phase = tAll < T_THROW ? "throw" : tAll < fight0 ? "dance" : tAll < T_DUEL ? "fight" : tAll < T_CROWN ? "duel" : "crown";
    if (phase === "duel" && !duelSaid) {
      duelSaid = true;
      // Los golpes que no llegaron se sueltan, y los que quedaban se caen de
      // golpe: con dos no hay choques de más.
      hitterOf.clear();
      victimOf.clear();
      for (const h of hits) h.done = true;
      for (const q of tops) if (q.alive && !fin.includes(q)) knockOut(q, "fall", true);
      // Con varios premios no se nombra a dos: serían quien gana el primero y quien no gana ninguno.
      if (varios) say(t("cTroFew"), 0.7);
      else if (n >= 2) say(T[getLang()].cTroDuel(...enOrden(cortos[winnerIdx] ?? "", cortos[rivalIdx] ?? "")), 0.7);
    }
    script();
    piolas();
    decirPesca();
    sayPending();
    // El zumbido de los trompos: se decía "¡Todos zumbando!" y no sonaba nada
    // continuo. Sube de tono a medida que quedan menos; en el mano a mano, uno
    // por trompo. Termina cuando se sabe quién sigue, para que el respiro de la
    // música se oiga.
    if ((phase === "dance" || phase === "fight" || phase === "duel") && tAll < Math.min(T_SABE, T_CROWN - 0.5)) {
      const tick = Math.floor(tAll / 0.5);
      if (tick !== humTick) {
        humTick = tick;
        const left = alive().length;
        const deg = phase === "duel" && duo ? (tick % 2 ? 8 : 9) : left > 8 ? 7 : left > 2 ? 8 : 9;
        beepFor(note(deg), 0.55, "sawtooth", 0.02);
      }
    }
    acc += g;
    let guard = 0;
    while (acc >= DT && guard++ < 12) {
      step(DT);
      acc -= DT;
    }
    if (acc > DT) acc = 0;
    if (phase === "crown") {
      if (riv.alive && riv !== win && !todosGanan) {
        riv.alive = false;
        riv.out = 0.5;
        riv.kind = "fall";
      }
      crown();
      tHold += dt * paceFactor();
    }
    while (impacts.length && tFx - (impacts[0] as Impact).at > 0.6) impacts.shift();
    while (dusts.length && tFx - (dusts[0] as Dust).at > 0.7) dusts.shift();
    direct();
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    draw();
    // La palabra de la sala, en el cielo de la cancha: no tapa a nadie, ni a los trompos ni al contador.
    if (S.palabra.viva(tAll)) S.palabra.cuadro(tAll, [...carasALaVista(), ...tops.flatMap((q) => ((pan) => (q.alive && pan ? [{ x: pan.x - pan.alto * 0.4, y: pan.y, w: pan.alto * 0.8, h: pan.alto }] : []))(v3?.pantallaDe(q.idx)))], { x: S.sw() / 2, y: S.sh() * (S.portrait() ? 0.36 : 0.24) });
    else S.palabra.cuadro(tAll);
    if (tHold >= WINNER_HOLD) {
      phase = "dead";
      if (log) log.done = true;
      S.cleanup();
    }
  });
}
