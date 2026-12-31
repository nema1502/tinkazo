import { Container, Graphics, Text } from "pixi.js";
import { T, getLang, nameList, t } from "../../i18n";
import { auditaCon, numeroDelPremio, paceFactor, setGameLength, type Beacon } from "../../state";
import { beep, fanfare, hum, note, wind } from "../../sound";
import { writeStory } from "../drama";
import { WINNER_HOLD, clamp, ease, winnersLabel } from "../overlay";
import { CONTADOR, medidasContador, CREAM, INK, MONO, YELLOW, mountPixi, type FocoAt, type PixiStage } from "./stage";
import { AMARILLO, caraDelShow } from "../cara";
import { cajaDelContador, letraDelContador, textoDelContador } from "../placas";
import { tiemposFoco, trasLaCorona } from "./foco";
import { colorDeNombre } from "./foco-vista";
import { cabe, encuadrar, unir, type Caja, type Zona } from "./encuadre";
import { sapoEstadoGanador, sapoFinalCloseUp, sapoFinalFrame } from "./sapo-zoom-final";
import { avatarColor } from "../../avatar";
import { clave } from "../../personajes/clave";
import { colorDePersona } from "../../personajes/color";
import { formasDesde, nivelDeTodos, pideCara, planNombres, type Formas } from "../nombres";
import { escalaChipLegible } from "./letra";
import { assignSlots } from "./slots";
import { planQualifier } from "./qualifier";
import { HAND, MOUTH, SAPO_MAX, azarDelCamino, caminoDeLaUltima, caminoDelPunado, enElCamino, holeLayout, optsForArc, planThrows, type EnElCamino, type PasoDelCamino, type Point, type Throw } from "./sapo-plan";
import {
  AL_AGUA, CROAC, LLUEVE, PASO_DEL_CORO, SALTO_A_LA_FUENTE, SILENCIO, ALTO_DE_CORONADA, alturaDeCabeza, contesta, creceLaCoronada, esperaDe, fiestaDeLaFuente, gestoDeCorona, gestoRanita, tamDeRanita, type GuionDelCoro,
} from "./sapo-coro";
import { AFTER_MISS, AFTER_NEAR, BOCA_FLY, BOCA_IN, BOCA_SPIT, HANG_FINAL, HANG_FIRST, HANG_SMALL, Q_FLY, Q_SHOW, Q_WAVE, SINK, WOBBLE, decisivoDelSapo, finalDelSapo, notaDeLaCorona, tiemposDeTiros, tragoDelPunado } from "./sapo-tiempos";
import { AL_LADO_CELULAR, anclaDelNombre, apartarDelMedio, celdasDeLaGrilla, nombreEnEl3D, nombreSobreLaCabeza, acomodarFichas, grillaDeNombres, lugarDelCasi, picoDeLaFicha, puntoDelNombre, type LadoDeLaFicha, type Lugar } from "./sapo-fichas";
import { cajaDeLaFuente, lugarDeLaFuente, pintarCoro, pintarLluvia, type EscenaDelCoro } from "./sapo-coro-2d";
import { LATE, LOS_DEMAS, NOMBRE_SIN_COLOR, POCAS, TIEMPOS, carasDeQuienesSiguen, conFicha, laLuzQueMas, latido, luzDelContador, seVeElNombre, type EnLaPantalla, type Sale } from "./salida";
import { SIN_COLOR, crearSalidas } from "./salida-vista";
import { DE_A_UNA, DEL_SUSTO_AL_SALTO, cuandoSalta, mesaDelSapo, turnoDeQuienSalta, turnoDelCasi } from "./sapo-sustos";
import { exponerNino } from "./nino";
import { ANTES_DE_GANAR } from "./kit/guion";
import { lugarDe } from "./kit/respuestas";
import { pintarMarcas } from "./kit/marcador-vista";
import { reservaDeMarcas } from "./kit/marcador";
import { FORMA_SAPO, respuestasSapo } from "./sapo-nino";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import type { SenalMano } from "../tres/tipos";
import type { AgujeroSapo, ArgollaSapo, CoroSapo, EstadoArgolla, MontajeSapo, Puente, RanitaDeLaFuente, RanitaDeLaMesa, VistaSapo } from "../tres/sapo-3d";

/**
 * El sapo.
 *
 * El juego de las ferias y los patios de Perú, Bolivia y Colombia: un
 * cajón de madera pintado, con un sapo de bronce encima y agujeros en la
 * tapa. Desde lejos se tiran argollas: unas pegan en la madera y se
 * van, otras bailan en el borde de un agujero y salen.
 *
 * Y cuenta una historia: las ranitas le cantan a la lluvia. Cada persona es
 * una, del color de su cara. Doce cantan asomadas a los agujeros de la mesa y
 * las demás saltan a la fuente del patio y cantan desde ahí. La última argolla
 * va primero al sapo y salta de cabeza en cabeza: a quien le queda de corona
 * infla la garganta, canta, y llueve para todas. Qué hace cada ranita lo dice
 * `sapo-coro.ts`, que no sabe quién gana.
 *
 * El juego no decide nada. Los ganadores salen del protocolo antes de que
 * empiece, los tiros se planean desde sus agujeros (`sapo-plan.ts`, puro y
 * probado) y este archivo solo los dibuja y los cuenta.
 *
 * Aguanta cualquier cantidad de gente: en la mesa entran 12 agujeros, así que
 * con más nombres empieza con una clasificatoria (`qualifier.ts`). Aparecen
 * todos, saltan a la fuente en oleadas hasta que quedan 12 (siempre con los
 * ganadores adentro) y esos vuelan a sus agujeros. Con 12 o menos, los nombres
 * vuelan directo. Así la pantalla se mueve desde el primer cuadro.
 *
 * Rediseñado el 2 de octubre de 2026 desde el que propuso Guido Salazar (@GuidoSV7):
 * la revisión visual lo vio como una mesa de póker (óvalo de paño verde y una
 * moneda dorada) y sin un solo nombre en la mesa.
 *
 * Todo sale de la hora del juego (`dt`), nunca del reloj de la pared.
 */

/** Lo lento del sapo vive en sapo-tiempos.ts (lo comparte con la prueba del niño). */
/** Lo que tarda la mano en tomar impulso antes de soltar. */
const WINDUP = 0.35;
/** Cuánto de la pantalla ocupa como mucho la fila de marcas del contador, a lo ancho. */
export const ANCHO_DE_MARCAS = 0.27;
/** Lo que dura el látigo de soltar: la mano vuelve de su impulso y los dedos se relajan. */
const LATIGO = 0.3;
/** Hasta cuántas personas van en la grilla del celular con el nombre y la inicial. Con más, ni así se lee, y armar dos fichas por persona se nota. */
const EN_LA_GRILLA = 60;

/** La rana verde de la casa: cuerpo, manchas y brillo, los mismos de la escena 3D. */
export const RANA = 0x5cb746;
export const RANA_OSC = 0x3d7a24;
export const RANA_CLARO = 0x9ade6b;
/** La piel de la mano que tira, con su sombra: la misma de la escena 3D. */
export const PIEL = 0xdba27f;
export const PIEL_OSC = 0xc08a68;
/** La madera rústica del cajón: tapa clara, frente y cajones en marrones ricos, y su veta. Cada uno con su versión de noche. */
export const MADERA = {
  tapa: 0xc08a4d, tapaNoche: 0x8a5a2c,
  veta: 0x6b4423, vetaNoche: 0x3f2a14,
  frente: 0x7a4a22, frenteNoche: 0x5e3a1c,
  cajon: 0x8f5a2b, cajonNoche: 0x4d2e12,
} as const;
/** El cajón, en unidades de la mesa: más grande y rústico en la pantalla ancha. En el celular ya ocupa casi todo el ancho: ahí no crece. */
export const MESA_ANCHO = 2.24;
export const MESA_FONDO = 2.16;
export const MESA_ANCHO_CHICO = 2.1;
export const MESA_FONDO_CHICO = 2.05;

/** Gira un vector, en coordenadas de pantalla (el ángulo crece hacia abajo): para curvar las falanges de los dedos. */
const rotar = (v: Point, a: number): Point => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

interface Toss {
  th: Throw;
  i: number;
  /** El participante (índice entre los finalistas) de este turno. */
  name: number;
  slot: number;
  grand: boolean;
  final: boolean;
  start: number;
  land: number;
  end: number;
  flight: number;
  announced: boolean;
  thrown: boolean;
  landed: boolean;
  /** La boca: si ya se escupió (el sonido y la frase salen una vez). */
  spat: boolean;
  /** En un acierto, por dónde pasa la argolla hasta la cabeza de su ranita, y cuántos pasos de ese camino ya sonaron. */
  camino: readonly PasoDelCamino[];
  pasos: number;
}

export async function sapoPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tres?: MontajeSapo): Promise<void> {
  let skipFn = (): void => {};
  const st = await mountPixi(beacon, done, () => skipFn(), { transparente: !!tres });
  if (!st) {
    done();
    return;
  }
  const S: PixiStage = st;
  const { rng, cam } = S;
  // El último tiro es un acercamiento lento: con desenfoque, la mesa se veía
  // borrosa justo cuando todos miran la argolla.
  cam.noBlur();
  const all = names.length;
  // Los premios se tiran del último al primero, como en una premiación: el
  // turno largo, con la remontada, los "casi" y el acercamiento, es el del
  // primer premio. Antes el primero se decidía a los seis segundos, cuando la
  // sala recién miraba, y todo el suspenso era para el tercero. El cartel y el
  // relator del final siguen con el orden de `winners`. Con un solo premio no
  // cambia nada.
  const prizesAll = winners.length ? [...winners].reverse() : [0];

  /* ------------------------------------------------------------ la clasificatoria */
  let Q: ReturnType<typeof planQualifier>;
  try {
    Q = planQualifier(all, prizesAll, SAPO_MAX, rng);
  } catch {
    // Más ganadores que agujeros, o un ganador inválido: nunca dejar el sorteo colgado.
    S.cleanup();
    return;
  }
  const fin = Q.finalists;
  const n = fin.length;
  const prizes = Q.finalWinners;
  const total = prizes.length;
  const last = total - 1;
  const waves = Q.waves;
  const T_FLY = Q_SHOW + waves.length * Q_WAVE;
  const T_SEATED = T_FLY + Q_FLY;

  const L = holeLayout(n);
  const holes = L.holes.length;
  const story = writeStory(rng, Math.max(2, n), (prizes[last] as number) % Math.max(2, n));
  S.mark("arco", story.arc);
  S.mark("sapo", `${holes}/${all}`);
  const plan = assignSlots(n, prizes, rng);
  let throws: Throw[];
  try {
    throws = planThrows(n, plan.winnerSlots, rng, optsForArc(story.arc), true);
  } catch {
    S.cleanup();
    return;
  }
  // A quiénes asusta cada argolla, dónde pega y quiénes quedan para la última (`sapo-sustos.ts`): con su propio azar, y sin que diga quién gana.
  const laMesa = mesaDelSapo(throws, n, plan.winnerSlots, azarDelCamino(beacon.randomness?.slice(8)));
  throws = laMesa.throws;
  /**
   * El color de cada persona: el de su ranita, el de su aro y, con la cara nueva, el de su rótulo y su ropa. Con los muñecos del 3D es siempre el de su muñeco. El amarillo es de
   * la argolla y de quien gana: un aro amarillo desde el principio parecía ya elegido, así que sin muñecos y con la cara de siempre esos van en crema.
   */
  const colorDe = (i: number): number => {
    if (tres || caraDelShow()) return parseInt(colorDePersona(clave(names[i])).slice(1), 16);
    const c = parseInt((avatarColor(names[i] ?? "") || "#ffc629").replace("#", ""), 16);
    return c === AMARILLO ? CREAM : c;
  };
  /** El índice original de quien está en el agujero `s`. */
  const whoAt = (s: number): number => fin[plan.nameAt[s] as number] as number;
  /** Cómo se llama cada uno en la mesa y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const formas = planNombres(names).formas;
  const corto = (i: number): string => formas[i]?.[2] ?? "";
  const nameOfSlot = (s: number): string => corto(whoAt(s));
  /** El agujero de cada participante original que llegó a la final. */
  const slotOfName = new Map<number, number>();
  for (let s = 0; s < holes; s++) slotOfName.set(whoAt(s), s);
  /** El número de premio del turno `turn`: caen del último al primero. */
  const premioDe = (turn: number): number => total - turn;
  /** Por dónde pasa la última argolla. Con su propio azar: no cambia los tiros ni lo que dice el relator con esta semilla. */
  const caminoUltima = total === 1 ? caminoDeLaUltima(n, plan.winnerSlots[0] as number, story.arc, azarDelCamino(beacon.randomness), laMesa.quedan) : null;

  /* ---------------------------------------------------------------- el guion */
  const linea = tiemposDeTiros(throws, last, T_SEATED, all);
  const tosses: Toss[] = throws.map((th, i) => ({
    th, i, name: prizes[th.turn] as number, slot: plan.winnerSlots[th.turn] as number, ...(linea.tiros[i] as (typeof linea.tiros)[number]),
    announced: false, thrown: false, landed: false, spat: false, pasos: 0, camino: [],
  }));
  const delPunado = tosses.filter((o) => o.th.kind === "hit");
  delPunado.forEach((o, j) => {
    const { traga, escupe } = tragoDelPunado(o.flight);
    o.camino = caminoUltima ?? caminoDelPunado(o.slot, traga, escupe, j, delPunado.length);
  });
  const T_CROWN = linea.corona;
  /** Cuándo cae la última argolla: ahí va el respiro de la música. */
  const T_LAND = (tosses[tosses.length - 1] as Toss).land;
  /** Cuándo cayó la argolla de cada una de las que se oyen cantar (con más de tres premios, la última por todas), y desde cuándo gotea. */
  const cantan = total <= 3 ? tosses.filter((o) => o.th.kind === "hit").map((o) => o.land).sort((a, b) => a - b) : [T_LAND], T_GOTAS = Math.min(...cantan);
  /** Desde cuándo sube el zoom de emoción: cuando tira la última argolla, hasta la corona. */
  const T_EMPUJE = (tosses[tosses.length - 1] as Toss).start;
  /** El foco de la coronación: cuándo golpea y cuándo sale el cartel (`foco.ts`). */
  const FOCO = tiemposFoco(story.arc);
  setGameLength(T_CROWN, WINNER_HOLD + FOCO.placa);
  /** El momento decisivo (`decisivo.ts`): antes del último tiro. Con varios premios sus argollas salen todas juntas. */
  const DECISIVO = decisivoDelSapo(tosses.map((o) => ({ kind: o.th.kind, start: o.start })));

  /* ---------------------------------------------------------------- geometría */
  /** Si la pantalla está parada. Se mira al armar y una vez por cuadro: preguntarlo por cada nombre costaba más que dibujarlos. */
  let parada = S.portrait();
  /**
   * Dónde está la mano que tira, en unidades de la mesa: sobre la esquina de
   * abajo a la derecha en una pantalla ancha, y debajo de la mesa en un
   * celular, donde al costado achicaba la mesa y salía cortada.
   */
  const handPoint = (): Point => (parada ? { x: 0.9, y: L.tableR + 0.5 } : { x: HAND.x * 0.86, y: HAND.y * 0.82 });
  /** Lo que mide el chip de cada nombre a escala 1, en unidades de `S.u()`. Se mide al armar. */
  let anchoNombre: number[] = [];
  /**
   * En un celular, el nombre ya sentado en su agujero va en un chip compacto, sin la cara (la lleva el aro del
   * agujero) y con la forma del nombre que entra a su lado a la letra de la regla (`construirSentados`). `anchoSentado`
   * es lo que mide a escala 1, en unidades de `S.u()`, igual que `anchoNombre`.
   */
  let sentados: (Container | undefined)[] = [];
  /** En un celular con clasificatoria, la ficha de cada quien en la grilla del principio: el nombre y la inicial, con su cara de color para buscarse. */
  let deLaGrilla: Container[] = [];
  let anchoSentado: number[] = [], altoSentado: number[] = [];
  /** Lo que dice ese chip, y si lleva la cara. */
  let comoSeSento: ({ dice: string; cara: boolean; ancho?: number | undefined } | undefined)[] = [];
  /** Cuánto se aparta de su agujero el nombre de arriba y el de abajo, al medio (`apartar`). */
  let aparta: number[] = [];
  /** Lo que mide el nombre de la persona `i` cuando se sienta: el compacto en un celular, el chip de siempre en una pantalla ancha. */
  const anchoDe = (i: number): number => (parada ? (anchoSentado[i] ?? anchoNombre[i] ?? 0) : (anchoNombre[i] ?? 0));
  /** Lo que mide de alto un chip a escala 1, con su sombra, en unidades de `S.u()`. */
  let altoNombre = 25;
  /** El del nombre de la persona `i` cuando se sienta: en un celular, si va en dos renglones, es más alto que los demás. */
  const altoDe = (i: number): number => (parada ? (altoSentado[i] ?? altoNombre) : altoNombre);
  const G = (): { w: number; h: number; k: number; cx: number; cy: number; sc: number; br: number; tilt: number } => {
    parada = S.portrait();
    const w = S.sw(), h = S.sh(), k = S.u();
    const topY = S.top() + 54 * k, botY = h - S.bottom() - 6 * k;
    const hp = handPoint();
    // En un celular la tapa se ve más de frente, para usar el alto de la pantalla.
    const tilt = S.portrait() ? 0.95 : 0.62;
    let ancho = S.portrait() ? (w * 0.46) / L.tableR : Math.min((w * 0.4) / L.tableR, (w * 0.47) / (hp.x + 0.35));
    if (S.portrait() && anchoNombre.length) {
      // En un celular la mesa ocupaba casi todo el ancho y los nombres de los
      // costados volvían sobre su agujero. Se achica lo justo para que el más
      // largo entre afuera. Con la letra de la regla (17 px) el piso de dos
      // quintos del ancho ya no deja lugar a ningún nombre de un costado: la mesa
      // puede bajar hasta un quinto del ancho, y los nombres son compactos y se
      // acortan o van en dos renglones para que casi nunca haga falta (`construirSentados`).
      for (let s = 0; s < holes; s++) {
        const h = L.holes[s] as Point;
        const ux = h.x / (Math.hypot(h.x, h.y) || 1);
        if (Math.abs(ux) <= 0.35) continue;
        const W = anchoDe(whoAt(s)) * k * labelScale();
        ancho = Math.min(ancho, (w / 2 - 6 * k - W) / (Math.abs(h.x) + L.holeR * AL_LADO_CELULAR * Math.abs(ux)));
      }
      ancho = Math.max(ancho, (w * 0.21) / L.tableR);
    }
    // La mitad del fondo de la tapa, en unidades de la mesa: en la pantalla
    // ancha el cajón creció, y el presupuesto de alto lo sigue.
    const mediaTapa = S.portrait() ? 1.03 : 1.08;
    // Lo que ocupa de alto: desde el borde de arriba del cajón hasta lo más bajo
    // entre su borde de abajo y la mano, más el frente con los cajoncitos y las patas.
    const arriba = L.tableR * mediaTapa, abajo = Math.max(hp.y, L.tableR * mediaTapa), frente = 56 * k;
    const sc = Math.max(8, Math.min(ancho, (botY - topY - frente) / ((arriba + abajo) * tilt)));
    const sobra = botY - topY - ((arriba + abajo) * tilt * sc + frente);
    const cy = topY + Math.max(0, sobra) / 2 + arriba * tilt * sc;
    // La argolla, grande: con 25 px no se seguía con la vista.
    return { w, h, k, cx: w / 2, cy, sc, br: clamp(sc * 0.13, 8 * k, 20 * k), tilt };
  };
  let g = G();
  const P = (p: Point): Point => ({ x: g.cx + p.x * g.sc, y: g.cy + p.y * g.sc * g.tilt });
  /** Dónde va el nombre de un agujero, y por dónde se agarra (`sapo-fichas.ts`). */
  const labelAt = (s: number): Point => puntoDelNombre(L.holes[s] as Point, L.holeR, parada);
  const anchorOf = (s: number): { ax: number; ay: number } => anclaDelNombre(L.holes[s] as Point, aparta[s]);
  /** En un celular, el nombre de arriba y el de abajo se apartan si pisan a los de al lado. */
  function apartar(): void {
    aparta = [];
    if (!S.portrait()) return;
    const e = g.k * labelScale();
    aparta = apartarDelMedio(L.holes.map((_, s) => ({ ...P(labelAt(s)), ...anchorOf(s), w: anchoDe(whoAt(s)) * e, h: altoDe(whoAt(s)) * e })), altoNombre * e);
  }
  /**
   * La medida del cajón en pantalla: la tapa con su frente y sus patas. La usan
   * el encuadre y el dibujo, para que la mesa que mide la cámara sea siempre la
   * mesa que se dibuja.
   */
  const medidasMesa = (): { x0: number; y0: number; w: number; d: number; front: number; pata: number } => {
    const R = L.tableR * g.sc;
    const ancho = S.portrait() ? MESA_ANCHO_CHICO : MESA_ANCHO, fondo = S.portrait() ? MESA_FONDO_CHICO : MESA_FONDO;
    const w = R * ancho, d = R * fondo * g.tilt;
    return { x0: g.cx - w / 2, y0: g.cy - d / 2, w, d, front: 46 * g.k, pata: 10 * g.k };
  };
  /** El cajón entero en la escena, con su frente: lo que dibuja `drawBox`, sin la sombra ni las patas. */
  const mesa = (): Caja => {
    const m = medidasMesa();
    return { x: m.x0, y: m.y0, w: m.w, h: m.d + m.front };
  };
  /**
   * Un celular acostado: el contador mide un tercio del alto, y con su lugar reservado la mesa quedaba del tamaño de una estampilla.
   * Ahí la mesa usa todo el alto, y el contador se aparta solo si una ficha le queda debajo.
   */
  const acostado = (): boolean => !S.portrait() && g.h <= 520;
  /** Lo que se ve del juego: debajo de la barra de arriba y encima del relator. */
  const zonaJuego = (): Zona => ({ x0: 4 * g.k, y0: acostado() ? S.top() : Math.max(S.top(), contadorBajo()), x1: g.w - 4 * g.k, y1: g.h - S.bottom() });
  /** Lo ancho de la fila de marcas. En el 3D, a lo ancho, no pasa de la esquina: en dos filas si hace falta, para no taparle la cara a la gente. */
  const anchoMarcas = (): number => (v3 && !S.portrait() ? g.w * ANCHO_DE_MARCAS : Infinity);
  /**
   * Hasta dónde llega el contador con su fila de marcas: el encuadre lo reserva, y el tablero (con los nombres de las esquinas)
   * empieza debajo. Antes el contador se apagaba cuando la cámara se acercaba, y con la cámara lejos tapaba la ficha de arriba.
   */
  const contadorBajo = (): number => S.top() + 10 * g.k + medidasContador(g.k).alto + reservaDeMarcas(all, g.k, g.w, anchoMarcas()).alto + 4 * g.k;
  /** Debajo de donde sale el cartel del ganador, encima del relator y sin pegarse a los costados. */
  const zonaFinal = (): Zona => ({ x0: 8 * g.k, y0: S.placaBajo(winners.length) + 4 * g.k, x1: g.w - 8 * g.k, y1: g.h - S.bottom() - 6 * g.k });

  /* ------------------------------------------------------------------ capas */
  const floor = new Graphics();
  S.bg.addChild(floor);
  const boxG = new Graphics();
  // Solo el aro físico elegido, sin mesa, resplandor ni estallido: lo que mide el primer plano final.
  const winnerTargetG = new Graphics();
  const frogG = new Graphics();
  const fx = new Graphics();
  const tokG = new Graphics();
  const handG = new Graphics();
  // Sin 3D, las ranitas, la fuente y la lluvia (`sapo-coro-2d.ts`). Con 3D no se pintan.
  const coroG = new Graphics();
  const lluviaG = new Graphics();
  S.scene.addChild(boxG, winnerTargetG, frogG, coroG, fx, tokG, handG, lluviaG);
  const strikeG = new Graphics();
  const chipLayer = new Container();
  S.hud.addChild(chipLayer, strikeG);
  // El contador de la casa, como el de la piñata: arriba a la izquierda.
  const counterBox = new Graphics();
  const counter = S.text("", { fontFamily: letraDelContador(), fontSize: CONTADOR.fuente, fontWeight: "700", fill: CREAM });
  counter.anchor.set(0.5);
  const counterG = new Container();
  const marcasG = new Graphics();
  /** La caja con el número, que es lo que late: la fila de marcas se queda quieta, para poder contarla, y nunca se sale de la pantalla. */
  const cifra = new Container();
  cifra.addChild(counterBox, counter);
  counterG.addChild(cifra, marcasG);
  S.hud.addChild(counterG);
  // "¡Casi!" como calcomanía amarilla, legible desde el fondo.
  const almostBox = new Graphics();
  const almost = S.text("", { fontSize: 26, fontWeight: "900", fill: INK });
  almost.anchor.set(0.5);
  const almostG = new Container();
  almostG.addChild(almostBox, almost);
  almostG.alpha = 0;
  S.hud.addChild(almostG);
  // Detrás del chip de quien gana, un resplandor amarillo.
  const glowG = new Graphics();
  S.hud.addChildAt(glowG, 0);

  /* ------------------------------------------------------------------ el 3D (si hay) */
  // Con el 3D prendido, el cajón, la rana, la mano y las argollas los dibuja la vista 3D debajo de este lienzo, que queda
  // transparente. Este archivo sigue decidiendo todo y le pasa lo que ya puso, cuadro a cuadro. Los nombres, los números
  // y el foco siguen siendo de acá y se anclan a donde la cámara 3D ve cada punto de la mesa (aPant).
  const puente: Puente = {};
  let v3: VistaSapo | null = null;
  // El lienzo, la escena y los nombres van cada uno en su turno: los tres de corrido dejaban la página quieta más de medio segundo. Hasta acá nada
  // escucha a la pantalla ni al botón de saltar, así que en el medio lo único que puede pasar es que el show se cierre.
  let cerrado = false;
  S.onCleanup(() => (cerrado = true));
  if (tres?.respiro) {
    await tres.respiro();
    if (cerrado) return;
  }
  v3 = enchufar3D(S, tres, volverA2D) as VistaSapo | null;
  if (tres?.respiro) {
    await tres.respiro();
    if (cerrado) return;
  }
  const fxS = new Graphics();
  if (v3) {
    floor.visible = boxG.visible = frogG.visible = tokG.visible = handG.visible = false;
    S.hud.addChildAt(fxS, 0);
  }
  /** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): el cajón, la rana, la mano y las argollas del 2D vuelven en el mismo show. */
  function volverA2D(): void {
    v3 = null;
    fxS.clear();
    floor.visible = boxG.visible = frogG.visible = tokG.visible = handG.visible = true;
  }
  /** Dónde cae en la pantalla un punto de la mesa (en unidades de la mesa, con su altura): por la cámara 3D, o la del 2D. */
  const aPant = (p: Point, alto = 0): Point => {
    const s = v3 ? puente.aPantalla?.(p, alto) : null;
    if (s) return s;
    const q = P(p);
    return cam.toScreen(q.x, q.y - alto * g.sc, g.w, g.h);
  };

  /** Dónde está cada ficha de la mesa en la pantalla este cuadro, por agujero: el contador se aparta si una le queda debajo. */
  const fichas = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  /** Y dónde estaba en el cuadro de antes: la ficha grande de a quién le toca busca un lugar donde no los tape. */
  let nombresDeAntes: ReadonlyMap<number, Lugar> = new Map();
  /** En qué orden se acomodan: las de las coronadas primero, desde el primer lugar, y después todas las demás. */
  const premiadas = [...prizes].reverse().map((f) => fin[f] as number), enOrden = [...premiadas, ...names.map((_, i) => i).filter((i) => !premiadas.includes(i))];
  /** Cuánto se ve la ficha de cada coronada, por agujero: la que deja de entrar se apaga de a poco. Y dónde está, para que no salte. */
  const seVe = new Map<number, number>(), suLado = new Map<number, Point>();
  /** Dónde le toca a cada una, contado desde su agujero: la ranita crece y la ficha no se corre. Y cuándo se sacó esa cuenta: diez veces por segundo alcanza. */
  const suFicha = new Map<number, Point & { lado: LadoDeLaFicha }>();
  let acomodadas = { t: -1, cuantas: 0 };
  let dibujado = 0;
  /** Un chip por nombre de la lista original, con su cara. Los finalistas terminan siendo los nombres de los agujeros. */
  let chips: Container[] = [];
  /** Con varios premios, la ficha de cada persona con premio lleva su número adentro. Sale recién con su corona. */
  const conNumero = new Map<number, Container>();
  /** Desde el cuarto premio, la ficha con el número solo, y cuáles van así porque con el nombre no entraban. */
  const soloNumero = new Map<number, Container>(), conLoJusto = new Set<number>();
  /** Dónde estaba cada chip en la grilla de la clasificatoria (pantalla). */
  let gridAt: Point[] = [];
  let gridScale = 1;
  /**
   * El tamaño de los nombres de la mesa, sobre la base legible (CHIP_SCALE).
   * En un celular no hay lugar entre la mesa y el borde: con la base, y aun a
   * 0,75, los nombres de los costados no entraban y se apagaban, 5 de 12
   * (16 de octubre de 2026). Ahí quedan como estaban antes de la base nueva.
   * En horizontal, 0,9 sobre CHIP_SCALE (1,6) da la letra de 17 px de antes: con
   * 1,45 el chip salía 1,6 veces más grande, y en 4:3 y 5:4 los de los costados
   * no entraban entre la mesa y el borde (revisión del 20 de octubre de 2026).
   */
  // En horizontal, 1 (antes 0,9): con la regla de la letra de la sala (28 px en 1080) la mesa de 12 pasa de 26 a 29 px (regla de letra, 26 de octubre de 2026).
  // En un celular, la escala de la regla (0,97: 17 px): era 0,6, que dejaba los nombres de la mesa en 9 a 11 px.
  const labelScale = (): number => (parada ? escalaChipLegible(S.u()) : 1);
  /**
   * Los chips compactos de los nombres sentados (solo en un celular), a la letra de la regla: no más de un cuarto del ancho de
   * la pantalla. Todos con la misma forma, la que le entra al nombre típico de la mesa; al que no, la que sigue. Van sin cara,
   * salvo dos que se leerían igual («María G.»): ahí la cara es lo que los separa. Nunca la inicial sola: con «R» nadie se
   * encuentra. El que no entra ni con el nombre y la inicial va en dos renglones («Rodrigo» y «P. 6»).
   */
  function construirSentados(k: number): void {
    deLaGrilla = [];
    sentados = [];
    anchoSentado = [];
    altoSentado = [];
    comoSeSento = [];
    if (!S.portrait()) return;
    const tope = 0.27 * S.sw();
    const esc = labelScale();
    const enLaMesa = [...slotOfName.keys()];
    const medir = (s: string, cara = false): number => {
      const c = S.chip(s, 1, s, null, cara);
      const w = c.width * esc;
      c.destroy({ children: true });
      return w;
    };
    const nivel = nivelDeTodos(enLaMesa.map((i) => formas[i] as Formas), tope, medir);
    type Suya = { c: Container; dice: string; cara: boolean; ancho?: number | undefined };
    /** La ficha con la forma más larga que entra. `suCara` es lo que ocupa la cara, si la lleva siempre. */
    const laQueEntra = (i: number, suCara = 0): Suya => {
      const suyas = formas[i] as Formas, van = formasDesde(suyas, nivel).filter((s) => s !== suyas[0]), justo = tope * 1.2 + suCara;
      // La más corta que igual dice quién es. Con ella, de última, dos renglones.
      const corta = van[van.length - 1] ?? suyas[1];
      let va: Suya | null = null;
      for (const [dice, ancho] of [...van.map((s) => [s] as const), [corta, justo / esc] as const]) {
        va?.c.destroy({ children: true });
        const cara = suCara > 0 || pideCara(suyas, dice);
        va = { c: S.chip(dice, 1, names[i] ?? "", null, cara, ancho), dice, cara, ancho };
        if (va.c.width * esc <= justo) break;
      }
      return va as Suya;
    };
    for (const i of enLaMesa) {
      const { c, ...asi } = laQueEntra(i);
      sentados[i] = c;
      comoSeSento[i] = asi;
    }
    // Con clasificatoria, en la grilla van así los de todas: con el nombre largo quedaban en 10 px de letra. Y con su cara, que por el color se busca cada quien.
    if (all > holes && all <= EN_LA_GRILLA) {
      const suCara = medir("A", true) - medir("A");
      deLaGrilla = names.map((_, i) => laQueEntra(i, suCara).c);
      for (const c of deLaGrilla) {
        c.visible = false;
        chipLayer.addChild(c);
      }
    }
    sentados.forEach((c, i) => {
      if (!c) return;
      c.visible = false;
      chipLayer.addChild(c);
      anchoSentado[i] = c.width / k;
      altoSentado[i] = c.height / k;
    });
  }

  const build = (): void => {
    g = G();
    const k = g.k;
    // El piso de un patio: baldosas grandes, del color del tema.
    floor.clear().rect(0, 0, g.w, g.h).fill(S.dark ? 0x1e1830 : 0xf3e3c3);
    const tile = 64 * k;
    for (let y = 0; y < g.h + tile; y += tile) {
      for (let x = (Math.floor(y / tile) % 2) * (tile / 2) - tile; x < g.w + tile; x += tile) {
        floor.rect(x + 2, y + 2, tile - 4, tile - 4).fill({ color: S.dark ? 0x2a2140 : 0xe8d3ab, alpha: 0.55 });
      }
    }
    chipLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    chips = names.map((nm, i) => {
      // La cara es la del nombre entero: con la forma corta salía la cara de otra persona.
      const c = S.chip(corto(i), 1, nm);
      c.visible = false;
      chipLayer.addChild(c);
      return c;
    });
    anchoNombre = chips.map((c) => c.width / k);
    altoNombre = (chips[0]?.height ?? 25 * k) / k;
    construirSentados(k);
    conNumero.clear();
    soloNumero.clear();
    conLoJusto.clear();
    if (total > 1) for (const o of tosses) {
      if (o.th.kind !== "hit") continue;
      // Con su nombre. Desde el cuarto premio, si no entra sin tapar a nadie, va solo el número: el cartel los dice todos.
      const lugar = premioDe(o.th.turn), nombre = names[whoAt(o.slot)] ?? "";
      // En un celular, tal como estaba sentado y con la misma letra: con el nombre largo no entraban las tres sin tapar caras.
      const suyo = comoSeSento[whoAt(o.slot)], numero = numeroDelPremio(lugar - 1);
      const c = suyo ? S.chip(`${numero}. ${suyo.dice}`, 1, nombre, null, suyo.cara, suyo.ancho) : S.chip(`${numero}. ${nameOfSlot(o.slot)}`, 1, nombre);
      conNumero.set(o.slot, c);
      if (lugar > 3) soloNumero.set(o.slot, S.chip(`${numero}`, 1, nombre, null, false));
      for (const f of [c, soloNumero.get(o.slot)]) if (f) {
        f.visible = false;
        chipLayer.addChild(f);
      }
    }
    g = G();
    apartar();
    // La grilla de la clasificatoria: todos los nombres a la vista, del tamaño
    // que entre. Las celdas miden lo que el chip más ancho y su alto de verdad:
    // con las de 150 por 30 de antes, los chips de letra legible se pisaban
    // (16 de octubre de 2026).
    let top = S.top() + 54 * k, bottom = g.h - S.bottom() - 10 * k;
    let areaW = g.w * 0.94;
    // Con doce o menos no hay clasificatoria: la grilla es la presentación de la
    // mesa, y tiene que caer sobre la tapa, no sobre la pantalla (en un celular,
    // la columna de ocho se salía por el frente de la mesa).
    if (all <= holes) {
      const atras = P({ x: 0, y: -L.tableR }).y, delante = P({ x: 0, y: L.tableR }).y;
      top = Math.max(top, atras + 8 * k);
      bottom = Math.min(bottom, delante - 8 * k);
      areaW = Math.min(areaW, 2 * L.tableR * g.sc);
    }
    // En el 3D, atrás de la mesa y a su izquierda está la gente: los nombres van debajo de sus caras, y a su lado. En un celular parado
    // también dejan ver a quienes están junto a la pila, mientras entren sin achicarse.
    if (v3) {
      const parado = S.portrait();
      top = Math.max(top, P({ x: 0, y: parado ? -1.38 : -1 }).y);
      if (all > holes) {
        if (!parado) areaW = Math.min(areaW, g.w * 0.68);
        else if (all <= 24) bottom = Math.min(bottom, P({ x: 0, y: 2.45 }).y);
      }
    }
    const areaH = Math.max(40, bottom - top);
    const enGrilla = deLaGrilla.length > 0, suyos = enGrilla ? deLaGrilla : chips;
    if (enGrilla) areaW = g.w * 0.98;
    const cw = suyos.reduce((m, c) => Math.max(m, c.width), 0) + (enGrilla ? 6 : 12) * k;
    // Cada nombre en la celda que mira hacia su agujero. En el orden de la lista los vuelos se cruzaban en el medio de la mesa y medio segundo los
    // nombres quedaban uno encima de otro: "Valeria T." asomaba como "Va" (revisión visual, 21 de octubre de 2026).
    const agujeros = L.holes.map((_, s) => P(labelAt(s)));
    const { cols, escala, celda, medios, alto } = grillaDeNombres(suyos.map((c) => c.height + (enGrilla ? 3 : 6) * k), areaW, areaH, cw, (c, rows) => celdasDeLaGrilla(all, c, rows, slotOfName, agujeros));
    gridScale = escala;
    const x0 = (g.w - cols * cw * gridScale) / 2, y0 = top + (areaH - alto * gridScale) / 2;
    gridAt = celda.map((at) => ({ x: x0 + ((at % cols) + 0.5) * cw * gridScale, y: y0 + medios[Math.floor(at / cols)]! * gridScale }));
    counter.style.fontSize = medidasContador(k).fuente;
    counter.style.fill = CREAM;
    almost.style.fontSize = 26 * k;
    almost.text = t("cSapAlmost");
    const aw = almost.width + 24 * k, ah = 40 * k;
    almostBox.clear().roundRect(-aw / 2 + 4 * k, -ah / 2 + 4 * k, aw, ah, 6 * k).fill(INK)
      .roundRect(-aw / 2, -ah / 2, aw, ah, 6 * k).fill(YELLOW).stroke({ width: 3 * k, color: INK });
    cam.cut(g.w / 2, g.h / 2, 1);
  };
  build();
  S.onResize(build);

  /** Cuándo se va cada nombre de la clasificatoria: su oleada y un escalonado chico dentro de ella. */
  const goneAt = new Map<number, number>();
  waves.forEach((w, wi) => w.forEach((idx, j) => goneAt.set(idx, Q_SHOW + wi * Q_WAVE + 0.1 + (j / Math.max(1, w.length)) * 0.45)));
  const oleadaDe = new Map(waves.flatMap((w, wi) => w.map((idx) => [idx, wi] as const)));
  /** Cuándo arranca a volar cada finalista hacia su agujero. */
  const flyAt = (s: number): number => T_FLY + (s / Math.max(1, holes)) * 0.35;
  /** El agujero aparece cuando su nombre llega. */
  const holeAt = (s: number): number => flyAt(s) + Q_FLY * 0.75;

  /* ------------------------------------------------------------------ el coro */
  const coro: GuionDelCoro = {
    agujeros: L.holes,
    nace: L.holes.map((_, s) => flyAt(s) + Q_FLY * 0.92),
    baile: WOBBLE,
    // Lo que las ranitas saben de cada tiro: nada de dónde cae el último.
    tiros: tosses.filter((o) => o.th.kind !== "hit" || o.final).map((o) => ({
      start: o.start, land: o.land, end: o.end, kind: o.th.kind,
      ...(o.th.kind !== "hit" && !o.th.boca ? { pega: o.th.landing } : {}),
      ...(o.th.rimSlot !== undefined ? { borde: o.th.rimSlot } : {}),
      ...(o.th.boca ? { boca: { escupe: o.land + BOCA_SPIT, cae: o.land + BOCA_SPIT + BOCA_FLY, pega: o.th.boca.spit } } : {}),
    })),
  };
  /** La altura de la cabeza de una ranita en puntas de pie: por ahí anda la última argolla. */
  const cabezaAlto = (): number => alturaDeCabeza(L.holeR, parada) + (g.br / g.sc) * 0.25;
  /** Cuánto creció a la hora `t` la ranita del agujero `s` con la argolla puesta (`creceLaCoronada`). */
  const creceEn = (s: number, t: number, hasta = t): number => creceLaCoronada(s, hasta, tosses.filter((o) => o.th.kind === "hit" && t >= o.land).map((o) => ({ slot: o.slot, t: o.land })), L, S.portrait());
  /** Dónde está en su camino la argolla de un acierto, en la hora `t`. */
  const enCamino = (o: Toss, t: number): EnElCamino => enElCamino(o.camino, handPoint(), L, cabezaAlto(), clamp((t - o.start) / o.flight, 0, 1));
  /** Quiénes se quedan en la mesa hasta el final, y cuándo salta a la fuente cada una de las demás. */
  const coronadas = new Set(plan.winnerSlots);
  // Primero las de al lado de la coronada: así ninguna le pasa por adelante cuando ya llueve.
  const suHoyo = L.holes[plan.winnerSlots[last] as number] as Point, lejosDeElla = (s: number): number => Math.hypot((L.holes[s] as Point).x - suHoyo.x, (L.holes[s] as Point).y - suHoyo.y);
  const sobran = L.holes.map((_, s) => s).filter((s) => !coronadas.has(s)).sort((a, b) => lejosDeElla(a) - lejosDeElla(b) || a - b);
  /** Las que se asustan con cada argolla que pega en la madera, y a qué hora (`sapo-sustos.ts`). Las que esperan hasta la corona saltan después. */
  const sustos = laMesa.sustos.map(({ tiro, saltan }) => {
    const o = tosses[tiro] as Toss;
    return { at: o.land + (o.th.boca ? BOCA_SPIT + BOCA_FLY : 0), tiro, saltan, dicho: false };
  });
  const saltaAt = new Map(sustos.flatMap((x) => x.saltan.map((s, j) => [s, cuandoSalta(x.at, j)] as const)));
  const esperaron = sobran.filter((s) => !saltaAt.has(s));
  esperaron.forEach((s, j) => saltaAt.set(s, T_LAND + AL_AGUA[0] + ((AL_AGUA[1] - AL_AGUA[0] - SALTO_A_LA_FUENTE) * j) / Math.max(1, esperaron.length - 1)));
  /** Cuánto después del golpe dice el relator de quiénes son: justo antes de que salten. */
  const DICE_AL_AGUA = 0.5;
  /** De quién es cada agujero. */
  const enLaMesa = L.holes.map((_, s) => whoAt(s)).slice(0, n);
  /** Las que se van a la fuente, en el orden en que salen: las de la clasificatoria, las que asusta cada argolla y, con la corona ya puesta, las demás de la mesa. */
  const alAgua: { quien: number; sale: number; agujero: number }[] = [
    ...[...goneAt].map(([quien, at]) => ({ quien, sale: at + 0.05, agujero: -1 })).sort((a, b) => a.sale - b.sale),
    ...sobran.map((s) => ({ quien: whoAt(s), sale: saltaAt.get(s) as number, agujero: s })).sort((a, b) => a.sale - b.sale),
  ];
  /**
   * Quiénes salen, para contarlo en tres tiempos (`salida.ts`). A la que casi le queda la argolla le toca igual que a las que saltan. En la clasificatoria son
   * muchas a la vez: ahí se señala su nombre en la grilla. La luz nunca se adelanta a la argolla: cae con el golpe y, en un casi, mientras baila en el borde. Con la corona ya puesta manda quien ganó: solo se prende su farolito.
   */
  const turnos: Sale[] = [
    ...alAgua.map((a) => turnoDeQuienSalta(a.quien, a.sale, a.agujero < 0 || a.sale > T_LAND)),
    ...tosses.filter((o) => o.th.kind === "near").map((o) => turnoDelCasi(whoAt(o.th.rimSlot as number), o.land)),
  ].sort((a, b) => a.at - b.at || a.quien - b.quien);
  const enGrande = { parada: conFicha(turnos, 2, 0), ancha: conFicha(turnos, 3, 0) }, lugarEnLaCuenta = new Map(alAgua.map((a, i) => [a.quien, i]));
  const salidas = crearSalidas(S, { nombre: corto, entero: (i) => names[i] ?? "", color: colorDe });
  /** Dónde se ve a alguien: a su persona en el patio o, sin ella, a su agujero. */
  const personaEnPantalla = (i: number): EnLaPantalla | null => {
    const suya = puente.persona?.(i);
    if (suya) return suya;
    const s = slotOfName.get(i);
    return s === undefined || v3 ? null : ranitaEnPantalla(s);
  };
  const ranitaEnPantalla = (s: number): EnLaPantalla => {
    const q = cajaDeSentada(s);
    return { x: (q.x0 + q.x1) / 2, arriba: q.y0, pie: q.y1, ancho: q.x1 - q.x0 };
  };
  const casiDe = (s: number): Lugar => lugarDelCasi(cajaDeSentada(s), almost.width + 24 * g.k, 40 * g.k, g.k, nombreSobreLaCabeza(L.holes[s] as Point));
  /** Las fichas grandes de este cuadro: la palabra de la sala no las tapa. */
  let fichasGrandes: ReadonlyMap<number, Caja> = new Map();
  /** Pone la luz, las fichas grandes y los farolitos. Devuelve las fichas grandes que hay, y cuánto está prendida la luz que más. */
  function contarSalidas(): { grandes: ReadonlyMap<number, Caja>; luz: number } {
    const k = g.k, salen = turnos.filter((x) => tAll >= x.at - (x.callada ? 0 : TIEMPOS.avisa));
    cifra.scale.set(latido(tAll, salen.map((x) => (x.casi ? -9 : x.at))));
    const ancho = counter.width + medidasContador(k).aire, caja = (q: Lugar, peso: number): Caja & { peso: number } => ({ x: q.x0, y: q.y0, w: q.x1 - q.x0, h: q.y1 - q.y0, peso });
    const toca = (s: number): boolean => salen.some((x) => !x.callada && tAll < x.at + 0.3 && x.quien === whoAt(s)), sigue = (s: number): boolean => tAll < (saltaAt.get(s) ?? Infinity);
    const grandes = fichasGrandes = salidas.cuadro({
      t: tAll, salen, conFicha: S.portrait() ? enGrande.parada : enGrande.ancha, donde: personaEnPantalla,
      suCosa: (i) => (slotOfName.has(i) ? ranitaEnPantalla(slotOfName.get(i) as number) : null),
      // Lo que salta es su ranita: la ficha va ahí y la sigue hasta el agua, y recién entonces va con su persona.
      senala: (i) => {
        const s = slotOfName.get(i), x = s === undefined ? 0 : tAll - (saltaAt.get(s) ?? Infinity);
        if (!v3 || s === undefined) return null;
        const ancla = ranitaEnPantalla(s);
        return { ancla, punta: x < 0 ? ancla : x < SALTO_A_LA_FUENTE ? (puente.enElAire?.(lugarEnLaCuenta.get(i) as number) ?? ancla) : null };
      },
      luz: (orden) => {
        const p = luzDelContador(all - 1 - (lugarEnLaCuenta.get((salen[orden] as Sale).quien) ?? 0), { total: all, k, w: g.w, ancho, anchoMax: anchoMarcas() });
        return { x: counterG.x + p.x, y: counterG.y + p.y, d: p.d };
      },
      // Ningún farolito le tapa la cara a quien sigue ni, con la corona puesta, a quien se quedó con la argolla.
      libre: () => [...(tAll >= T_LAND ? [v3 ? coronadaEnPantalla() : selectedTargetOnScreen()].flatMap((c): Caja[] => (c ? [c] : [])) : []), ...carasDeQuienesSiguen(all, tAll, salen, personaEnPantalla)],
      zona: { x0: 8 * k, y0: S.top() + 6 * k, x1: g.w - 8 * k, y1: g.h - S.bottom() - 6 * k },
      contador: { x: 22 * k, y: S.top() + 10 * k, w: Math.max(ancho * LATE, reservaDeMarcas(all, k, g.w, anchoMarcas()).ancho), h: Math.max(contadorBajo() - S.top() - 14 * k, medidasContador(k).alto * LATE) },
      cuida: () => [
        ...(puente.caras?.() ?? []).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0, peso: 2.5 })),
        // Ni las ranitas de la mesa, y menos a las que les toca: hay que verlas saltar. Ni los nombres de quienes siguen, ni el «¡Casi!».
        ...L.holes.flatMap((_, s) => (sigue(s) ? [caja(cajaDeSentada(s), toca(s) ? 4 : 2.5), ...(nombresDeAntes.has(s) && !toca(s) ? [caja(nombresDeAntes.get(s) as Lugar, S.portrait() ? 8 : 3)] : [])] : [])),
        ...tosses.filter((o) => o.th.kind === "near" && tAll >= o.land && tAll < o.land + AFTER_NEAR).map((o) => {
          return caja(casiDe(o.th.rimSlot as number), 4);
        }),
      ],
    });
    return { grandes, luz: laLuzQueMas(tAll, salen, grandes) };
  }
  /** Dónde anda la argolla en juego sobre la madera, para que las ranitas se aparten. La última pasa por arriba: no cuenta. */
  const enLaMadera = (t: number): { x: number; y: number; alto: number } | null => {
    const o = tosses.find((x) => x.th.kind !== "hit" && t >= x.start && t < x.end);
    if (!o) return null;
    const k = tokenAt(o, t);
    return k.alpha <= 0.02 || k.st === "oculta" ? null : { x: k.ground.x, y: k.ground.y, alto: k.height / g.sc };
  };
  /* ------------------------------------------------------------------ movimiento */
  interface Tok {
    x: number; y: number; ground: Point; scale: number; alpha: number; height: number;
    /** Lo que el 3D necesita para vestirla: qué hace, cuánto avanzó, hace cuánto aterrizó y en qué borde baila. */
    st: EstadoArgolla; u: number; edad: number; borde: Point | null;
    /** La vuelta al aro ya elegida por el recorrido 2D, solo mientras baila. */
    suspenso?: boolean;
    /** Apoyada en la cabeza de una ranita. */
    posada?: boolean;
  }

  const arc = (a: Point, b: Point, f: number, apex: number): Point => ({
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f - 4 * apex * f * (1 - f),
  });

  /** El suspenso del aro: qué casi-tiros ruedan una vuelta del borde antes de salir, y hacia qué lado. La decisión
   * la fija el tiro (su índice, el agujero del borde y el turno) con un hash, sin tirar dado nuevo. La ganadora nunca
   * entra a este juego: su caída queda limpia. */
  const ruedaEnElAro = (o: Toss): number => {
    if (o.final) return 0;
    const r = (o.i * 2654435761 + (o.th.rimSlot ?? 0) * 40503 + o.th.turn * 7919) % 1000;
    return r < 420 ? (r % 2 === 0 ? 1 : -1) : 0;
  };

  /** Dónde está la argolla en el momento `t`, en pantalla, con su punto sobre la tapa. */
  const tokenAt = (o: Toss, t: number): Tok => {
    const hp = handPoint();
    const hand = P(hp);
    const land = P(o.th.landing);
    if (t < o.land) {
      const f = clamp((t - o.start) / o.flight, 0, 1);
      if (o.camino.length) {
        // El acierto va por su camino: el sapo, y de cabeza en cabeza.
        const c = enCamino(o, t), q = P(c), hondo = c.posada?.en === "boca";
        const desde = c.toco ? o.start + o.flight * c.toco.u : o.start;
        return { x: q.x, y: q.y - c.alto * g.sc, ground: { x: c.x, y: c.y }, scale: c.escala, alpha: hondo ? 0 : 1, height: c.alto * g.sc, st: hondo ? "oculta" : "vuelo", u: f, edad: t - desde, borde: null, posada: !!c.posada };
      }
      const apex = g.sc * 0.7;
      const q = arc(hand, land, f, apex);
      const ground = { x: hp.x + (o.th.landing.x - hp.x) * f, y: hp.y + (o.th.landing.y - hp.y) * f };
      return { x: q.x, y: q.y, ground, scale: 1, alpha: 1, height: 4 * apex * f * (1 - f), st: "vuelo", u: f, edad: 0, borde: null };
    }
    if (o.th.boca) {
      // La boca: la argolla se hunde, la rana la escupe sobre el aro y de ahí rueda.
      const age = t - o.land;
      const b = o.th.boca;
      const m = P(MOUTH);
      if (age < BOCA_IN) {
        const u = age / BOCA_IN;
        return { x: m.x, y: m.y, ground: MOUTH, scale: 1 - 0.6 * u * u, alpha: 1 - u * u, height: 0, st: "boca-entra", u, edad: age, borde: null };
      }
      if (age < BOCA_SPIT) return { x: m.x, y: m.y, ground: MOUTH, scale: 1, alpha: 0, height: 0, st: "oculta", u: 0, edad: age, borde: null };
      if (age < BOCA_SPIT + BOCA_FLY) {
        const f = (age - BOCA_SPIT) / BOCA_FLY;
        const apex = g.sc * 0.5;
        const q = arc(m, P(b.spit), f, apex);
        const ground = { x: MOUTH.x + (b.spit.x - MOUTH.x) * f, y: MOUTH.y + (b.spit.y - MOUTH.y) * f };
        return { x: q.x, y: q.y, ground, scale: 1, alpha: 1, height: 4 * apex * f * (1 - f), st: "boca-sale", u: f, edad: age, borde: null };
      }
      const u = clamp((age - BOCA_SPIT - BOCA_FLY) / AFTER_MISS, 0, 1);
      const gp = { x: b.spit.x + (b.exit.x - b.spit.x) * ease.outCubic(u), y: b.spit.y + (b.exit.y - b.spit.y) * ease.outCubic(u) };
      const q = P(gp);
      const hop = g.br * 2.6 * (1 - u) * Math.abs(Math.sin(u * Math.PI * 3));
      const off = clamp((Math.hypot(gp.x, gp.y) - L.tableR) / 0.15, 0, 1);
      return { x: q.x, y: q.y - hop, ground: gp, scale: 1, alpha: 1 - off, height: hop, st: "rueda", u: 0, edad: age - BOCA_SPIT - BOCA_FLY, borde: null };
    }
    const age = t - o.land;
    if (o.th.kind === "hit") {
      // Ya la tiene puesta quien se la quedó.
      const u = clamp(age / SINK, 0, 1), h = L.holes[o.slot] as Point, q = P(h), crece = creceEn(o.slot, t), alta = cabezaAlto() * crece * g.sc;
      return { x: q.x, y: q.y - alta, ground: h, scale: crece, alpha: 1, height: alta, st: "corona", u, edad: age, borde: null };
    }
    let gp: Point;
    let hop: number;
    let suspenso = false;
    if (o.th.kind === "near" && age < WOBBLE) {
      const u = age / WOBBLE;
      // El suspenso del borde: algunas casi-entran ruedan una vuelta al aro del agujero, como si se fueran a caer.
      // El radio va del punto donde pegó hacia el labio del agujero y vuelve, así el baile empieza y termina donde
      // siempre: la salida de después no cambia ni un punto, y el reloj (WOBBLE) es el mismo.
      const centro = o.th.rimSlot !== undefined ? (L.holes[o.th.rimSlot] as Point) : null;
      const giro = centro ? ruedaEnElAro(o) : 0;
      if (centro && giro !== 0) {
        suspenso = true;
        const a0 = Math.atan2(o.th.landing.y - centro.y, o.th.landing.x - centro.x);
        const d0 = Math.hypot(o.th.landing.x - centro.x, o.th.landing.y - centro.y);
        const ang = a0 + giro * Math.PI * 2 * u;
        const r = d0 + (L.holeR * 1.12 - d0) * Math.sin(u * Math.PI) + 0.012 * Math.sin(u * Math.PI * 8);
        gp = { x: centro.x + Math.cos(ang) * r, y: centro.y + Math.sin(ang) * r };
        hop = g.br * 0.35 * (1 - u) * Math.abs(Math.sin(u * Math.PI * 3));
      } else {
        const w = 0.03 * (1 - u);
        gp = { x: o.th.landing.x + w * Math.sin(age * 26), y: o.th.landing.y + w * Math.cos(age * 19) };
        hop = g.br * 0.9 * (1 - u) * Math.abs(Math.sin(age * 15));
      }
    } else {
      const base = o.th.kind === "near" ? WOBBLE : 0;
      const span = (o.th.kind === "near" ? AFTER_NEAR : AFTER_MISS) - base;
      const u = clamp((age - base) / span, 0, 1);
      const e = ease.outCubic(u);
      gp = { x: o.th.landing.x + (o.th.exit.x - o.th.landing.x) * e, y: o.th.landing.y + (o.th.exit.y - o.th.landing.y) * e };
      hop = g.br * 2.6 * (1 - u) * Math.abs(Math.sin(u * Math.PI * 3));
    }
    const q = P(gp);
    const off = clamp((Math.hypot(gp.x, gp.y) - L.tableR) / 0.15, 0, 1);
    const baila = o.th.kind === "near" && age < WOBBLE;
    const rim = o.th.kind === "near" && o.th.rimSlot !== undefined ? (L.holes[o.th.rimSlot] as Point) : null;
    return {
      x: q.x, y: q.y - hop, ground: gp, scale: 1, alpha: 1 - off, height: hop, suspenso,
      st: baila ? "baile" : "rueda", u: baila ? age / WOBBLE : o.th.kind === "near" ? 1 : 0, edad: baila ? age : age - (o.th.kind === "near" ? WOBBLE : 0), borde: baila ? rim : null,
    };
  };

  /* ------------------------------------------------------------------ el guion hablado */
  let tAll = 0, tHold = 0, crowned = false, dead = false, introSaid = 0, gota = false, cantaron = 0, lluvia = 0, notaCoro = -1, espera = -1;
  S.decisivoEn(() => tAll, DECISIVO, finalDelSapo(tosses));
  // La primera argolla que entra ya dice de quién es un premio: la corona y su penumbra vienen después.
  S.coronaEn?.(() => Math.min(...delPunado.map((o) => o.land)));
  const saidWave = new Set<number>();
  /**
   * Los premios que ya tuvieron su casi con nombre. El amague con nombre va una sola vez por premio: el segundo casi del
   * mismo premio dice lo que pasa sin nombrar a nadie.
   */
  const casiNombrado = new Set<number>();
  /** El empuje del zoom de emoción: una sola vez, desde que tira la última argolla. */
  let empujeDado = false;

  const crownUI = S.crown(names, winners, true, undefined, { sinPenumbra: true, destello: 0.2, renglonesJuntos: true });
  /** La hora en que salió el golpe de la corona (para el 3D), o -1. */
  let tGolpe = -1;
  function crown(): void {
    if (crowned) return;
    crowned = true;
    tGolpe = tAll;
    S.say(T[getLang()].cWin(winnersLabel(names, winners), winners.length > 1), 1);
    beep(note(0), 0.7, "sine", 0.09);
    fanfare();
    // Canta otra vez, y ahora la lluvia se oye.
    hum(note(3), 0.3, 0.05, 0.07);
    wind(1.6, 0.05, 1500, 1200, 11);
    setTimeout(() => beep(note(17), 0.12, "triangle", 0.045), 520);
    // El golpe del zoom de emoción, en el instante en que sale el cartel. Solo presentación. Llega hasta donde nadie sale del
    // cuadro: la mesa con las coronadas y la fuente (`laRonda`, en aim()).
    S.mark("golpe", cam.golpe(0.7, 0.5, 1.2).toFixed(3));
    cam.shake(10 * S.u());
  }
  /** Lo que suena cada ranita asustada al caer al agua, a su hora en el juego: si se salta al final o se cierra, no queda nada sonando encima. */
  let chapuzones: { at: number; nota: number; dura: number }[] = [];
  skipFn = (): void => {
    if (crowned || dead) return;
    for (const o of tosses) {
      o.announced = o.thrown = o.landed = o.spat = true;
      o.pasos = o.camino.length;
    }
    // Lo que el relator no llegó a decir ya no se dice: salía después, encima del nombre de quien ganó.
    introSaid = Infinity;
    waves.forEach((_, wi) => saidWave.add(wi));
    gota = true;
    cantaron = cantan.length;
    for (const x of sustos) x.dicho = true;
    chapuzones = [];
    lluvia = 9;
    // Saltar es ir al golpe: el silencio del foco no se espera.
    tAll = T_CROWN + FOCO.golpe / paceFactor();
    tHold = Math.max(tHold, FOCO.golpe);
    crown();
  };

  /** Las que siguen en la mesa a la hora `t`, de la más cercana a donde pega ese tiro a la más lejana. Las que ya saltaron a la fuente no cuentan. */
  const sentadasCerca = (o: Toss, t: number): number[] => {
    const pega = o.th.boca?.spit ?? o.th.landing, lejos = (s: number): number => Math.hypot((L.holes[s] as Point).x - pega.x, (L.holes[s] as Point).y - pega.y);
    return L.holes.map((_, s) => s).filter((s) => t < (saltaAt.get(s) ?? Infinity)).sort((a, b) => lejos(a) - lejos(b) || a - b);
  };
  /** La más cercana: el relator nombra a esa persona si con el tiro a la madera no salta nadie. */
  const cercano = (o: Toss): number => sentadasCerca(o, tAll)[0] ?? 0;

  const onLand = (o: Toss): void => {
    o.landed = true;
    const big = o.grand;
    const k = g.k;
    // Las coronas que caen a la vez suenan y sacuden una sola vez.
    const nota = o.th.kind === "hit" ? notaDeLaCorona(linea.tiros.map((x, i) => ({ kind: (throws[i] as Throw).kind, land: x.land })), o.i) : null;
    if (o.th.boca) {
      // Entra a la boca: el croar de la rana, y la frase va al escupir. No nombra a nadie.
      beep(note(4), 0.12, "triangle", 0.05);
      setTimeout(() => beep(note(1), 0.18, "triangle", 0.05), 110);
      cam.punch(0.03).shake(3 * k);
      return;
    }
    if (o.th.kind === "miss") {
      // La madera no suena siempre igual, y la argolla rebota: un segundo
      // golpe más bajo con su saltito. Eran cuatro golpes iguales seguidos.
      beep(note(4 + (o.i % 3)), 0.08, "square", big ? 0.05 : 0.03);
      setTimeout(() => beep(note(2 + (o.i % 3)), 0.06, "square", 0.03), 150);
      cam.punch(big ? 0.04 : 0.02).shake((big ? 4 : 2) * k);
      // Con el nombre de quien estaba más cerca: doce segundos de "¡Afuera!"
      // sin nombrar a nadie no le daban a la sala de dónde agarrarse. En la
      // tapada no se nombra a nadie hasta que entra.
      // Si alguna salta, se dice cuál salta y no a cuál le pasó cerca.
      if (big && !sustos.some((x) => x.tiro === o.i)) S.say(story.arc === "tapada" ? t("cSapMiss") : T[getLang()].cSapMissBy(nameOfSlot(cercano(o))), 0.5);
    } else if (o.th.kind === "near") {
      beep(note(12), 0.09, "triangle", big ? 0.055 : 0.035);
      [0, 1, 2].forEach((d) => setTimeout(() => beep(note(11 - d), 0.05, "square", 0.025), 110 + d * 130));
      cam.punch(big ? 0.06 : 0.03).shake((big ? 6 : 3) * k);
      if (big) {
        if (story.arc === "tapada") S.say(t("cSapRim"), 0.7);
        else if (casiNombrado.has(o.th.turn)) S.say(t("cSapNearOtra"), 0.85);
        else {
          casiNombrado.add(o.th.turn);
          S.say(T[getLang()].cSapNear(nameOfSlot(o.th.rimSlot as number)), 0.85);
        }
      }
    } else {
      if (o.final) {
        // La caída que decide, en el registro de un proyector: el clonc de la
        // argolla, cuerpo en dos notas y el trago de la rana. Eran dos notas a
        // 131 Hz (el grado -5 se recorta a 0), debajo de lo que reproduce un
        // parlante de sala.
        beep(note(7), 0.06, "square", 0.05);
        beep(note(5), 0.45, "triangle", 0.08);
        beep(note(0), 0.5, "triangle", 0.06);
        [7, 9, 12].forEach((d, i) => setTimeout(() => beep(note(d), 0.07, "triangle", 0.045), 120 + i * 90));
      } else if (nota !== null) {
        // Las de los otros premios: su clonc, cada una más alta que la de antes.
        beep(note(7), 0.05, "square", 0.035);
        beep(note(nota), 0.22, "triangle", 0.05);
      }
      if (o.final || nota !== null) cam.punch(o.final ? 0.1 : 0.05).shake((o.final ? 12 : 6) * k);
      if (o.final) S.say(t(total > 1 ? "cSapCoronadas" : "cSapIn"), ANTES_DE_GANAR);
    }
  };

  /** El coro en los parlantes: con cada espera entra una voz más. En la última, el canto de los chicos. */
  function cantar(): void {
    const e = esperaDe(coro, tAll);
    if (!e || tAll >= e.hasta - (e.ultima ? SILENCIO : 0.1)) return;
    if (e.vuelta !== espera) {
      espera = e.vuelta;
      notaCoro = -1;
      if (e.ultima || e.vuelta === 0) S.palabra.decir(t("cSapLlueva"), tAll, e.ultima ? 0.85 : 0.4);
    }
    const paso = e.ultima ? 0.2 : PASO_DEL_CORO, i = Math.floor((tAll - e.desde) / paso);
    if (i === notaCoro) return;
    notaCoro = i;
    if (e.ultima) {
      const canto = [8, 8, 7, 8, 8, 7][i];
      if (canto !== undefined) hum(note(canto), 0.19, 0.03, 0.05);
      return;
    }
    const voces = Math.min(5, 2 + e.vuelta), v = i % (voces + 2);
    if (v < voces) hum(note([5, 7, 8, 10, 12][v] as number), 0.16, 0.02, 0.035);
  }

  let flightNotes = 0;
  function script(): void {
    const cues: [number, () => void][] = [
      // La primera nota contesta a la cuenta atrás apenas corre el reloj. En la previa sigue en cero.
      [0, () => beep(note(5), 0.12, "triangle", 0.04)],
      [0.1, () => {
        S.say(all > holes ? T[getLang()].cQualStart(all) : t("cSapHang"), 0.15);
        [7, 9].forEach((d, i) => setTimeout(() => beep(note(d), 0.12, "triangle", 0.04), 260 + i * 140));
      }],
      [T_FLY, () => {
        S.say(t("cSapCount"), 0.2);
      }],
    ];
    while (tAll > 0 && introSaid < cues.length && tAll >= (cues[introSaid] as [number, () => void])[0]) (cues[introSaid++] as [number, () => void])[1]();
    // La cuenta se reparte por el vuelo hasta que se sientan y entre el coro. Una nota que llega tarde se da por pasada: al saltar el juego,
    // o si la pestaña vuelve después de un rato, sonaban todas juntas.
    for (const paso = Q_FLY / 5; flightNotes < 5; flightNotes++) {
      const tarde = tAll - T_FLY - (flightNotes + 1) * paso;
      if (tarde < 0) break;
      if (tarde < paso) beep(note(10 + (flightNotes % 3)), 0.04, "square", 0.025);
    }
    cantar();
    // Cada oleada de la clasificatoria: las ranitas caen al agua y el relator cuenta cuántas quedan.
    waves.forEach((w, wi) => {
      const at = Q_SHOW + wi * Q_WAVE + 0.6;
      if (saidWave.has(wi) || tAll < at) return;
      saidWave.add(wi);
      const quedan = all - waves.slice(0, wi + 1).reduce((a, x) => a + x.length, 0);
      S.say(T[getLang()].cQualLeft(quedan), 0.25 + 0.15 * wi);
      for (let j = 0; j < Math.min(6, w.length); j++) {
        setTimeout(() => beep(note(6 + j), 0.05, "sine", 0.04), j * 80);
        setTimeout(() => beep(note(11 + j), 0.06, "sine", 0.04), j * 80 + 45);
      }
    });
    for (const o of tosses) {
      // Una gota en la nariz del sapo, en medio del silencio.
      if (o.final && !gota && tAll >= o.start - 0.5) {
        gota = true;
        beep(note(17), 0.1, "sine", 0.04);
      }
      if (!o.thrown && tAll >= o.start) {
        o.thrown = true;
        if (o.th.kind !== "hit" || o.final) beep(note(7), 0.1, "triangle", o.grand ? 0.045 : 0.03);
        if (o.i === 0) S.say(t("cSapThrow"), 0.3);
        else if (o.final) S.say(total > 1 ? T[getLang()].cSapVan(total) : t("cSapLast"), 0.9);
      }
      // Cada paso del camino de la última: pega en el sapo y salta de cabeza en cabeza, cada vez más alto.
      const paso = o.camino[o.pasos];
      if (paso && paso.u < 1 && tAll >= o.start + o.flight * paso.u && !o.landed) {
        const van = o.pasos++;
        if (paso.en === "cabeza") {
          beep(note(10 + 2 * van), 0.07, "triangle", 0.05);
          cam.punch(0.03).shake(2 * g.k);
          if (van === 1) S.say(t(paso.hasta !== undefined ? "cSapSeQueda" : "cSapSalta"), 0.95);
        } else if (o.final || total === 1) {
          beep(note(12), 0.08, "square", 0.05);
          beep(note(5), 0.12, "triangle", 0.04);
          cam.punch(0.05).shake(5 * g.k);
          if (paso.en === "boca" && total === 1) S.say(t("cSapTrago"), 0.95);
        }
      }
      // La boca escupe la argolla sobre el aro: un golpe corto, y la frase una vez.
      if (o.th.boca && !o.spat && tAll >= o.land + BOCA_SPIT) {
        o.spat = true;
        beep(note(9), 0.07, "square", 0.035);
        setTimeout(() => beep(note(12), 0.1, "triangle", 0.04), 90);
        S.say(t("cSapMouth"), 0.65);
      }
      if (!o.landed && tAll >= o.land) onLand(o);
    }
    // Cada argolla que pega en la madera asusta a las de al lado: el relator dice de quiénes son y se las oye caer al agua.
    const saltanEn = tAll + DEL_SUSTO_AL_SALTO - DICE_AL_AGUA + SALTO_A_LA_FUENTE;
    for (const x of sustos) {
      if (x.dicho || tAll < x.at + DICE_AL_AGUA) continue;
      x.dicho = true;
      S.say(T[getLang()].cSapAlAgua(nameList(x.saltan.map(nameOfSlot))), 0.6);
      // Para el auditor de delatores: las que estaban sentadas, de la más cercana al golpe a la más lejana, y cuáles saltan.
      S.mark("susto", `${sentadasCerca(tosses[x.tiro] as Toss, x.at).map(whoAt).join(",")}|${x.saltan.map(whoAt).join(",")}`);
      x.saltan.slice(0, 5).forEach((_, j) => chapuzones.push({ at: saltanEn + DE_A_UNA * j, nota: 7 + j, dura: 0.05 }, { at: saltanEn + DE_A_UNA * j + 0.045 / paceFactor(), nota: 12 + j, dura: 0.07 }));
    }
    chapuzones = chapuzones.filter((q) => {
      if (tAll < q.at) return true;
      beep(note(q.nota), q.dura, "sine", 0.045);
      return false;
    });
    // La corona canta, caen seis gotas, y llueve.
    // Con dos o tres premios canta cada una cuando le cae la suya, y las gotas empiezan con la primera.
    if (cantaron < cantan.length && tAll >= (cantan[cantaron] as number) + CROAC) {
      cantaron++;
      hum(note(3), 0.3, 0.05, 0.07);
    }
    const x = tAll - T_LAND;
    if (lluvia < 6 && tAll - T_GOTAS >= CROAC + 0.12 + lluvia * 0.09) beep(note(15 + ([0, 2, 1, 4, 3, 2][lluvia++] as number)), 0.05, "sine", 0.025);
    if (lluvia === 6 && x >= LLUEVE) {
      lluvia = 7;
      wind(0.9, 0.025, 1500, 1200, 7);
      S.say(t("cSapLlueve"), ANTES_DE_GANAR);
    }
  }

  /* -------------------------------------------------------------------- dibujo */
  const current = (): Toss | undefined => tosses.find((o) => tAll >= o.start - 0.4 && tAll < o.end);

  /**
   * Cuánto se achica el nombre del agujero `s` (de la persona `i`) ya sentado:
   * el que no entra entre su punto y el borde se achica, en vez de volver sobre
   * su agujero. Se mide sin zoom: con la cámara cerca se achicaban todos los de
   * los bordes.
   */
  const encogeSentado = (s: number, i: number): number => {
    // En un celular el nombre nunca se achica: la mesa se hizo para que entre, y el nombre se acorta si hace falta.
    if (parada) return 1;
    const lp = P(labelAt(s));
    const an = anchorOf(s);
    const libre = an.ax <= 0.01 ? g.w - 4 - lp.x : an.ax >= 0.99 ? lp.x - 4 : g.w - 8;
    const finalW = (anchoNombre[i] ?? 0) * g.k * labelScale();
    return libre > 0 && finalW > libre ? Math.max(0.7, libre / finalW) : 1;
  };

  /**
   * La mesa con el nombre de cada agujero ya sentado, en la escena, mirada con
   * el acercamiento `z`: lo que en un celular tiene que verse entero. Los
   * nombres son de la interfaz y no crecen con la cámara: en la escena miden lo
   * que miden en la pantalla dividido por el acercamiento.
   */
  const mesaConNombres = (z: number): Caja => {
    const cajas: Caja[] = [mesa()];
    const ls = labelScale();
    for (let s = 0; s < holes; s++) {
      const i = whoAt(s);
      const e = ls * encogeSentado(s, i);
      const w = (anchoDe(i) * g.k * e) / z, h = (altoDe(i) * g.k * e) / z;
      const lp = P(labelAt(s));
      const an = anchorOf(s);
      cajas.push({ x: lp.x - w * an.ax, y: lp.y - h * an.ay, w, h });
    }
    return unir(cajas);
  };

  /** El acercamiento más grande con el que la mesa y todos sus nombres entran en lo que se ve del juego. */
  const topeConNombres = (): number => {
    let z = 1;
    for (let vuelta = 0; vuelta < 3; vuelta++) z = cabe(mesaConNombres(z), zonaJuego());
    return z;
  };

  /**
   * El primer plano de quien ganó, desde que cae la última argolla: solo en un celular acostado sin 3D y con un premio. En el 3D la toma
   * de la fiesta muestra a todos también ahí, y con varios premios un primer plano mostraba solo el primero.
   */
  const finalCloseUp = (): boolean => !v3 && total === 1 && sapoFinalCloseUp(g.w, g.h, S.portrait(), tAll >= T_LAND);
  /**
   * El contorno pintado del aro elegido (la elipse exterior de 1,2 y la mitad del trazo amarillo de 6k) y su ranita con la argolla en la
   * cabeza: con el aro solo, en un celular acostado la cara quedaba detrás del cartel.
   */
  const selectedTarget = (slot = (tosses[tosses.length - 1] as Toss).slot): Caja => {
    const p = P(L.holes[slot] as Point);
    const rx = L.holeR * g.sc * 1.2 + 3 * g.k;
    const ry = L.holeR * g.sc * g.tilt * 1.2 + 3 * g.k;
    const crece = creceEn(slot, T_CROWN), medio = Math.max(rx, L.holeR * tamDeRanita(S.portrait()) * crece * g.sc), alta = Math.max(ry, cabezaAlto() * crece * g.sc + g.br * crece + 2 * g.k);
    return { x: p.x - medio, y: p.y - alta, w: 2 * medio, h: alta + ry };
  };
  /** La fuente del 2D, en la escena. */
  const fuente2D = (): { x: number; y: number; r: number } => lugarDeLaFuente(mesa(), g.w, g.h - S.bottom(), S.portrait());
  /**
   * Lo que ningún golpe de la cámara saca del cuadro desde que cae la última argolla: la mesa con todas las coronadas y, sin 3D, la fuente
   * con las que saltaron. En el 3D lo mismo lo cuida la toma de la fiesta (`sapo-3d-final.ts`).
   */
  const laRonda = (): Caja => unir([mesa(), ...[...coronadas].map((s) => selectedTarget(s)), ...(v3 ? [] : [cajaDeLaFuente(fuente2D(), alAgua.length)])]);
  /** `getBounds` trae la transformación real de la escena, con el sacudón y el encuadre local. */
  const selectedTargetOnScreen = (): Caja | null => {
    if (!finalCloseUp()) return null;
    const b = winnerTargetG.getBounds();
    if (!(b.width > 0 && b.height > 0)) return null;
    // Hasta la argolla de su cabeza, con la misma transformación.
    const c = selectedTarget(), a = S.scene.toGlobal({ x: c.x, y: c.y }), z = S.scene.toGlobal({ x: c.x + c.w, y: c.y + c.h });
    return unir([{ x: b.x, y: b.y, w: b.width, h: b.height }, { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y }]);
  };

  function aim(): void {
    const ultimo = tosses[tosses.length - 1] as Toss;
    // En un celular la mesa ocupa el ancho con los nombres de los costados
    // pegados al borde: cualquier acercamiento los sacaba de cuadro. En el
    // último tiro, con el acercamiento lento y el empuje de emoción, quedaban a
    // la vista 4 de 8 nombres, o 4 de 12, justo cuando cada uno busca su agujero
    // (evaluación de la subida 2, hallazgo 5). Ahí, desde que los nombres llegan
    // a la mesa hasta la corona, la mesa con todos sus nombres queda entera: el
    // acercamiento, los golpes y el empuje llegan hasta donde entran, y la
    // cámara sigue a la argolla de arriba abajo. Con la corona los demás nombres
    // se apagan, y el golpe sobre el ganador sigue igual. En la pantalla ancha
    // no cambia nada. El tope se pide desde el principio, así la cámara llega
    // suave y no salta cuando los nombres se sientan.
    const tope = S.portrait() ? topeConNombres() : Infinity;
    const cuidar = S.portrait() && !crowned && tAll >= T_SEATED;
    const zEfectivo = Math.max(0.3, cam.toScreen(1, 0, g.w, g.h).x - cam.toScreen(0, 0, g.w, g.h).x);
    const primerPlano = finalCloseUp();
    cam.proteger(primerPlano ? selectedTarget() : cuidar ? mesaConNombres(zEfectivo) : crowned ? laRonda() : null,
      primerPlano || crowned ? zonaFinal() : zonaJuego());
    if (tAll >= ultimo.land) {
      // En el celular apaisado, el aro elegido de cerca (`sapo-zoom-final.ts`); en las demás pantallas, la mesa entera.
      // Desde que cae la última argolla, la mesa entera debajo de donde sale el
      // cartel y encima del relator: el agujero ganador se ve, los demás también,
      // y el cartel no tapa ninguno. Hasta el 21 de octubre de 2026 la cámara se
      // acercaba a 1,5 sobre el agujero, y en el celular dejaba agujeros afuera
      // por los dos costados y nombres debajo del relator (revisión visual). En
      // el celular no se acerca más que la mesa de todo el juego: ahí la mesa
      // se mide para que los nombres de los costados entren justo.
      const zona = zonaFinal();
      let chip: Parameters<typeof sapoFinalFrame>[0]["chip"];
      // En la pantalla ancha el chip grande del ganador sale de su agujero hacia
      // afuera de la mesa (hacia arriba en la fila de arriba): entra en el
      // encuadre también, así el cartel no lo pisa ni el relator lo tapa. Con
      // cincuenta personas el de la fila de arriba quedaba debajo del cartel.
      const quien = whoAt(ultimo.slot);
      const ch = chips[quien];
      if (!S.portrait() && ch) {
        const an = anchorOf(ultimo.slot);
        const lp = P(labelAt(ultimo.slot));
        const sc = 1.45 * 1.3;
        const w = (anchoNombre[quien] ?? 0) * g.k * sc + 14 * g.k, h = (ch.height / Math.max(1e-6, ch.scale.y)) * sc + 14 * g.k;
        chip = { x: lp.x, y: lp.y, w, h, ax: an.ax, ay: an.ay };
      }
      const v = sapoFinalFrame({ table: laRonda(), zone: zona, width: g.w, height: g.h,
        portrait: S.portrait(), portraitLimit: tope, chip, target: selectedTarget(), closeUp: primerPlano });
      cam.lookAt(v.x, v.y, v.z, 3);
      return;
    }
    const cur = current();
    let x = g.w / 2, y = g.h / 2, z = 1, rate = 2;
    if (cur && cur.grand && tAll < T_CROWN) {
      const tok = tokenAt(cur, clamp(tAll, cur.start, cur.end));
      const close = story.arc === "remontada";
      if (tAll < cur.start) {
        z = close ? 1.25 : 1;
      } else if (cur.final) {
        if (tAll < cur.land) {
          // Un acercamiento lento, siempre al medio de la mesa: la cámara no sigue a la última argolla, así no dice adónde va.
          const f = clamp((tAll - cur.start) / cur.flight, 0, 1);
          z = 1 + 0.12 * f * f;
          rate = 3;
        } else {
          // El agujero de cerca y en la mitad de abajo: arriba entra el cartel del ganador.
          const q = P(cur.th.landing);
          z = 1.5;
          x = q.x;
          y = q.y - (g.h * 0.12) / z;
          rate = 3;
        }
      } else if (tok.alpha >= 0.5) {
        // Sigue a la argolla mientras está en la mesa; cuando se va, vuelve a la mesa entera.
        z = close ? 1.25 : cur.th.kind === "near" && tAll >= cur.land ? 1.45 : 1.15;
        x = tok.x;
        y = tok.y;
        rate = 2.5;
      }
      // En un celular la mesa se mide para que los nombres de los costados
      // entren justo: cualquier acercamiento los sacaba de cuadro. Ahí la
      // cámara queda quieta, y en el último tiro sigue a la argolla sin
      // acercarse más de lo que dejan entrar los nombres.
      if (S.portrait() && !cur.final) {
        z = 1;
        x = g.w / 2;
        y = g.h / 2;
      }
      z = Math.min(z, tope);
      // La fila de abajo, por encima de la caja de subtítulos.
      if (z > 1) y += (S.bottom() * 0.5) / z;
    }
    z = Math.min(z, tope);
    // De cerca, la mesa entera si entra; si no, de borde a borde de la
    // pantalla: antes la cámara se pegaba al borde de la pantalla y mostraba
    // piso de un lado mientras dejaba agujeros afuera del otro.
    // Con los nombres ya sentados, el encuadre los cuenta: la ficha de una esquina de arriba no queda bajo el contador.
    // Con la cámara quieta o a un acercamiento corto (hasta 1,3) la mesa entera con sus nombres entra debajo del contador: si no
    // entra a ese tamaño, se achica lo que haga falta. Más de cerca (el seguimiento de la argolla, el último tiro) manda
    // `encuadrar`, que cubre la zona de punta a punta; ahí el contador se aparta solo si una ficha le queda debajo.
    const conNombres = tAll >= T_SEATED && !crowned;
    if (conNombres && z <= 1.3) for (let vuelta = 0; vuelta < 3; vuelta++) z = Math.min(z, cabe(mesaConNombres(z), zonaJuego()));
    const v = encuadrar(conNombres ? mesaConNombres(z) : mesa(), zonaJuego(), { x, y, z }, g.w, g.h);
    cam.lookAt(v.x, v.y, z, rate);
  }

  /** El sapo canta con la boca encendida desde que se larga la lluvia. */
  const cantaElSapo = (): number => clamp((tAll - T_LAND - LLUEVE) / 0.2, 0, 1);
  /** La rana respira, parpadea y abre la boca cuando cae una argolla. */
  const croakAt = (): number => {
    let c = 0.1 + 0.06 * Math.max(0, Math.sin(tAll * 2.4));
    // La última argolla: se la traga y la escupe, o le pega en la nariz.
    for (const o of tosses) for (const p of o.camino) {
      if (p.en === "cabeza") continue;
      const a = tAll - (o.start + o.flight * p.u), dura = ((p.hasta ?? p.u) - p.u) * o.flight;
      if (a >= -0.15 && a < dura + 0.5) c = Math.max(c, a < 0 ? 1 + a / 0.15 : a < dura - 0.12 && dura > 0 ? 0.25 : 1 - clamp((a - dura) / 0.5, 0, 1));
    }
    // Con la lluvia canta él también.
    c = Math.max(c, cantaElSapo() * (0.78 + 0.22 * Math.sin(tAll * 13)));
    // La boca: se abre al tragar la argolla y se cierra después de escupirla.
    for (const o of tosses) {
      if (!o.th.boca || tAll < o.land) continue;
      const a = tAll - o.land;
      c = Math.max(c, Math.min(1, a / 0.1) * (1 - clamp((a - 0.45) / 0.8, 0, 1)));
    }
    return clamp(c, 0, 1);
  };

  /**
   * El cajón del sapo visto desde arriba y adelante: madera rústica con vetas y nudos, patas que asoman y la guarda del
   * aguayo con los cinco acentos del tema (`S.color`), los mismos de la escena 3D. La mesa no lleva la bandera.
   */
  function drawBox(): void {
    const k = g.k;
    const { x0, y0, w, d, front, pata } = medidasMesa();
    const madera = (c: number, noche: number): number => (S.dark ? noche : c);
    const veta = madera(MADERA.veta, MADERA.vetaNoche);
    boxG.clear();
    boxG.roundRect(x0 + 8 * k, y0 + 10 * k, w, d + front + pata, 10 * k).fill({ color: INK, alpha: 0.35 });
    // Las patas rústicas: asoman debajo del frente, en las esquinas de adelante.
    for (const px of [x0 + 16 * k, x0 + w - 28 * k]) {
      boxG.rect(px, y0 + d + front - 2 * k, 12 * k, pata + 2 * k).fill(madera(MADERA.frenteNoche, MADERA.cajonNoche)).stroke({ width: 2 * k, color: INK });
    }
    // El frente: tablones verticales de madera rica, con la costura entre tablón y tablón.
    boxG.rect(x0, y0 + d, w, front).fill(madera(MADERA.frente, MADERA.frenteNoche)).stroke({ width: 3 * k, color: INK });
    for (let i = 1; i < 4; i++) {
      const xx = x0 + (i * w) / 4;
      boxG.moveTo(xx, y0 + d + 2 * k).lineTo(xx, y0 + d + front - 2 * k).stroke({ width: 1.5 * k, color: veta, alpha: 0.7 });
    }
    const cajones = 5;
    for (let i = 0; i < cajones; i++) {
      const cx = x0 + ((i + 0.5) * w) / cajones;
      boxG.rect(cx - (w / cajones) * 0.36, y0 + d + front * 0.26, (w / cajones) * 0.72, front * 0.5).fill(madera(MADERA.cajon, MADERA.cajonNoche)).stroke({ width: 2 * k, color: INK });
      boxG.circle(cx, y0 + d + front * 0.51, 3 * k).fill(YELLOW);
    }
    // La cinta del aguayo en el borde de adelante de la tapa: cuadros de los cinco acentos.
    const celda = 9 * k, columnas = Math.ceil(w / celda);
    for (let i = 0; i < columnas; i++) {
      boxG.rect(x0 + i * celda, y0 + d - celda, Math.min(celda, w - i * celda), celda).fill(S.color(i));
    }
    // La tapa: madera clara, de tablones, con la veta fina y sus nudos.
    boxG.rect(x0, y0, w, d).fill(madera(MADERA.tapa, MADERA.tapaNoche)).stroke({ width: 3 * k, color: INK });
    for (const f of [1 / 3, 2 / 3]) {
      const yy = y0 + d * f;
      boxG.moveTo(x0, yy).lineTo(x0 + w, yy).stroke({ width: 2 * k, color: veta, alpha: 0.55 });
    }
    for (let i = 1; i < 9; i++) {
      const yy = y0 + (i * d) / 9;
      boxG.moveTo(x0 + 6 * k, yy).lineTo(x0 + w - 6 * k, yy).stroke({ width: 1.2 * k, color: veta, alpha: 0.18 });
    }
    // Los nudos, siempre en el mismo lugar: la mesa es la misma todo el show.
    for (const [nx, ny, nr] of [[0.22, 0.3, 3.5], [0.78, 0.62, 3], [0.55, 0.82, 2.5]] as const) {
      boxG.circle(x0 + w * nx, y0 + d * ny, nr * k).fill({ color: veta, alpha: 0.5 });
      boxG.circle(x0 + w * nx, y0 + d * ny, nr * k * 0.5).fill({ color: madera(MADERA.frenteNoche, MADERA.cajonNoche), alpha: 0.4 });
    }
    // La guarda del aguayo en el borde de atrás: dos hileras de cuadros de los cinco acentos.
    for (let fila = 0; fila < 2; fila++) {
      for (let i = 0; i < columnas; i++) {
        boxG.rect(x0 + i * celda, y0 + fila * celda, Math.min(celda, w - i * celda), celda).fill(S.color(i + fila));
      }
    }
  }

  /** La rana verde de la casa, sentada, con la boca que se abre. */
  function drawFrog(): void {
    const k = g.k;
    const c0 = P({ x: 0, y: 0 });
    const fr = L.frogR * g.sc;
    const open = croakAt();
    const blink = (Math.floor(tAll * 0.7) % 5 === 0 && (tAll * 0.7) % 1 < 0.12) ? 0.15 : 1;
    const garganta = 1 + 0.06 * Math.max(0, Math.sin(tAll * 5));
    frogG.clear();
    frogG.ellipse(c0.x, c0.y + fr * 0.55, fr * 1.15, fr * 0.45).fill({ color: INK, alpha: 0.35 });
    // Las patas de atrás, verde oscuro como las manchas del lomo.
    for (const sx of [-1, 1]) frogG.ellipse(c0.x + sx * fr * 0.78, c0.y + fr * 0.35, fr * 0.42, fr * 0.3).fill(RANA_OSC).stroke({ width: 2 * k, color: INK });
    // El cuerpo verde, con las manchas.
    frogG.ellipse(c0.x, c0.y + fr * 0.1, fr * 0.95, fr * 0.72).fill(RANA).stroke({ width: 2.5 * k, color: INK });
    for (const [sx, sy, sr] of [[-0.42, -0.28, 0.11], [0.3, -0.42, 0.09], [0.55, 0.02, 0.08], [-0.7, 0.05, 0.07]] as const) {
      frogG.circle(c0.x + sx * fr, c0.y + sy * fr, sr * fr).fill(RANA_OSC);
    }
    // La panza clara y la garganta que se le infla al croar.
    frogG.ellipse(c0.x, c0.y + fr * 0.32, fr * 0.6 * garganta, fr * 0.32 * garganta).fill(RANA_CLARO);
    // El brillo del lomo, y los cachetes que se le encienden cuando croa.
    frogG.ellipse(c0.x - fr * 0.35, c0.y - fr * 0.05, fr * 0.22, fr * 0.1).fill({ color: RANA_CLARO, alpha: 0.6 });
    for (const sx of [-0.62, 0.62]) frogG.circle(c0.x + sx * fr, c0.y + fr * 0.3, fr * 0.09).fill({ color: 0xe0707a, alpha: 0.45 });
    // Los ojos: cuenca verde, ojo crema con párpado y destello, como en la 3D.
    for (const sx of [-0.5, 0.5]) {
      const ox = c0.x + sx * fr, oy = c0.y - fr * 0.5;
      frogG.circle(ox, oy, fr * 0.28).fill(RANA).stroke({ width: 2 * k, color: INK });
      frogG.ellipse(ox, oy, fr * 0.2, fr * 0.2 * blink).fill(0xfff6d8);
      frogG.ellipse(ox, oy, fr * 0.13, fr * 0.13 * blink).fill(INK);
      frogG.circle(ox + fr * 0.05, oy - fr * 0.05, fr * 0.045).fill({ color: 0xffffff, alpha: blink });
    }
    const mx = fr * 0.55 * (0.7 + 0.3 * open), my = fr * (0.06 + 0.3 * open);
    frogG.ellipse(c0.x, c0.y + fr * 0.02, mx, my).fill(INK);
    if (open > 0.55) frogG.ellipse(c0.x, c0.y + fr * 0.02 + my * 0.3, mx * 0.5, my * 0.45).fill(0xe0707a);
  }

  /** Dónde está la mano, en la escena. */
  const handAt = (): Point => P(handPoint());

  /** La mano que tira: se echa atrás al tomar impulso, látiga al soltar, y los dedos la siguen. */
  function drawHand(): void {
    handG.clear();
    if (crowned) return;
    const k = g.k;
    const h = handAt();
    // El impulso de siempre: baja al tomar impulso, sube de golpe al soltar.
    const swing = impulsoMano();
    // Además, la mano se echa atrás por el eje del antebrazo durante el impulso, y látiga por el mismo eje al soltar.
    const gesto = gestoMano();
    const hx = h.x + gesto.x, hy = h.y + swing * 22 * k + gesto.y;
    // El brazo entra desde fuera de la pantalla, abajo a la derecha.
    const ax = hx + 70 * 8 * k, ay = hy + 96 * 8 * k;
    const mx = hx + 32 * k, my = hy + 44 * k;
    // La manga, de un color de la casa, y el antebrazo desnudo que sostiene la argolla.
    handG.moveTo(ax, ay).lineTo(mx, my).stroke({ width: 34 * k, color: INK, cap: "round" });
    handG.moveTo(ax, ay).lineTo(mx, my).stroke({ width: 28 * k, color: S.color(2), cap: "round" });
    handG.moveTo(mx, my).lineTo(hx, hy).stroke({ width: 22 * k, color: INK, cap: "round" });
    handG.moveTo(mx, my).lineTo(hx, hy).stroke({ width: 16 * k, color: PIEL, cap: "round" });
    // La sombra del antebrazo, por debajo, para que no se vea tan plano.
    handG.moveTo(mx, my + 6 * k).lineTo(hx + 3 * k, hy + 6 * k).stroke({ width: 5 * k, color: PIEL_OSC, cap: "round" });
    handG.circle(hx, hy, 15 * k).fill(PIEL).stroke({ width: 2.5 * k, color: INK });
    // Los dedos, articulados: dos falanges cada uno, curvadas por la flexión. Cerrados (flex 0) agarran la moneda,
    // que va un poco arriba a la izquierda de la palma; abiertos (flex 1) se estiran y la sueltan.
    const falange = (de: Point, hacia: Point, largo: number): Point => ({ x: de.x + hacia.x * largo * k, y: de.y + hacia.y * largo * k });
    const digito = (b: Point, m: Point, punta: Point, w: number, color: number): void => {
      handG.moveTo(b.x, b.y).lineTo(m.x, m.y).lineTo(punta.x, punta.y).stroke({ width: w * k, color, cap: "round", join: "round" });
    };
    const flex = flexMano();
    const curva = (1 - flex) * 1.9;
    for (const [dx, dy] of [[-13, -6], [-9, -13], [-1, -16]]) {
      const dd = Math.hypot(dx as number, dy as number);
      const dir = { x: (dx as number) / dd, y: (dy as number) / dd };
      const b = falange({ x: hx, y: hy }, dir, 8);
      const d1 = rotar(dir, -curva * 0.45);
      const d2 = rotar(dir, -curva);
      const m = falange(b, d1, 8);
      const punta = falange(m, d2, 7.5);
      digito(b, m, punta, 7, INK);
      digito(b, m, punta, 4.5, PIEL);
    }
    // El pulgar, del lado de la argolla: curva del lado de adentro, al revés que los dedos.
    const baseT = { x: hx + 9 * k, y: hy + 7 * k };
    const dirT = rotar({ x: -0.65, y: -0.76 }, curva * 0.9);
    const mT = falange(baseT, dirT, 7);
    const puntaT = falange(mT, rotar(dirT, curva * 0.9), 6);
    digito(baseT, mT, puntaT, 8, INK);
    digito(baseT, mT, puntaT, 5.5, PIEL);
  }

  /** La argolla amarilla: un disco con agujero, para que no se lea como moneda. */
  function drawToken(x: number, y: number, s: number, glow: boolean, alpha = 1): void {
    const r = g.br * s;
    // La argolla del último tiro lleva un aro nítido. Antes era un halo
    // amarillo transparente que sobre la madera se leía como una mancha borrosa.
    if (glow) {
      tokG.ellipse(x, y, r * 1.6, r * 1.28).stroke({ width: 6 * g.k, color: INK, alpha });
      tokG.ellipse(x, y, r * 1.6, r * 1.28).stroke({ width: 3 * g.k, color: YELLOW, alpha });
    }
    tokG.ellipse(x + 2 * g.k, y + 3 * g.k, r, r * 0.8).fill({ color: INK, alpha: 0.45 * alpha });
    tokG.ellipse(x, y, r, r * 0.8).fill({ color: YELLOW, alpha }).stroke({ width: 3 * g.k, color: INK, alpha });
    tokG.ellipse(x, y, r * 0.4, r * 0.32).fill({ color: 0x3a2a14, alpha }).stroke({ width: 2 * g.k, color: INK, alpha });
  }

  /** El parpadeo de la rana: 1 abierto, 0,15 cerrado. */
  const ojoAbierto = (): number => ((Math.floor(tAll * 0.7) % 5 === 0 && (tAll * 0.7) % 1 < 0.12) ? 0.15 : 1);
  /** El impulso de la mano que tira: de 0 a 1 hacia atrás, y de 0 a -0,8 al soltar. */
  const impulsoMano = (): number => {
    const next = tosses.find((o) => tAll < o.start + LATIGO);
    if (!next) return 0;
    const u = next.start - tAll;
    if (u >= 0) return u < WINDUP ? 1 - u / WINDUP : 0;
    return -0.8 * Math.sin(Math.PI * clamp(-u / LATIGO, 0, 1));
  };
  /** Cuánto están abiertos los dedos: 0,4 en reposo; curvados hasta 0 agarrando la moneda al final del impulso,
   * abiertos de golpe hasta 1 al soltar, y después se relajan. */
  const FLEX_RELAJADA = 0.4;
  const flexMano = (): number => {
    const next = tosses.find((o) => tAll < o.start + LATIGO);
    if (!next) return FLEX_RELAJADA;
    const u = next.start - tAll;
    if (u >= 0) return u >= WINDUP ? FLEX_RELAJADA : FLEX_RELAJADA * (u / WINDUP);
    const f = clamp(-u / LATIGO, 0, 1);
    if (f < 0.35) return f / 0.35;
    return FLEX_RELAJADA + (1 - FLEX_RELAJADA) * (1 - (f - 0.35) / 0.65);
  };
  /** La fase del lanzamiento, para el puente con la 3D: de 0 a 1 va tomando impulso; de 0 a -1 látiga tras soltar. */
  const faseLanzamiento = (): number => {
    const next = tosses.find((o) => tAll < o.start + LATIGO);
    if (!next) return 0;
    const u = next.start - tAll;
    if (u >= 0) return clamp(1 - u / WINDUP, 0, 1);
    return -clamp(-u / LATIGO, 0, 1);
  };
  /** El gesto del brazo: la mano se echa atrás por el eje del antebrazo al tomar impulso y látiga por el mismo eje
   * al soltar. El retoque de arriba (+22 por swing) es el de siempre; esto es lo que faltaba para que el lanzamiento se lea. */
  const gestoMano = (): Point => {
    const s = impulsoMano();
    if (s === 0) return { x: 0, y: 0 };
    const d = Math.hypot(32, 44);
    const q = s * 18 * g.k;
    return { x: (q * 32) / d, y: (q * 44) / d };
  };

  /** Las argollas que se ven este cuadro, tal como las puso el 2D, para vestirlas en 3D. */
  function argollas3(): ArgollaSapo[] {
    const out: ArgollaSapo[] = [];
    for (const o of tosses) {
      if (tAll < o.start - HANG_FIRST) continue;
      const antes = tosses.filter((x) => x.i < o.i && x.start < o.start).pop(), prevDone = !antes || antes.landed || tAll >= antes.end - 0.2;
      if (tAll < o.start) {
        // En la mano, esperando el tiro. Del puñado de varios premios se ve una sola.
        if (prevDone && (o.th.kind !== "hit" || o.final) && o.start - tAll < (o.final ? HANG_FINAL : o.i === 0 ? HANG_FIRST : HANG_SMALL)) {
          out.push({ estado: "mano", suelo: handPoint(), alto: 0, escala: 1, alfa: 1, u: 0, edad: 0, ultima: false, borde: null });
        }
        continue;
      }
      if (tAll >= o.end && o.th.kind !== "hit") continue;
      const tk = tokenAt(o, tAll);
      out.push({ estado: tk.st, suelo: tk.ground, alto: tk.height / g.sc, escala: tk.scale, alfa: tk.alpha, u: tk.u, edad: tk.edad, ultima: o.final, borde: tk.borde, suspenso: tk.suspenso, ...(tk.posada ? { posada: true } : {}), ...(tk.st === "vuelo" && o.camino.length ? { camino: true } : {}), ...(tk.st === "corona" ? { agujero: o.slot } : {}) });
    }
    return out;
  }

  /** Quiénes son y dónde van en el patio. */
  const listaDelPatio = auditaCon("sin-gente") ? null : { nombres: names, mesa: enLaMesa, saltan: alAgua, casi: turnos.filter((x) => x.casi).map((x) => ({ quien: x.quien, at: x.at })) };
  /** El coro este cuadro: qué hace cada ranita, quiénes están en la fuente y cuánto llueve. */
  function coro3(): CoroSapo {
    const e = esperaDe(coro, tAll), x = tAll - T_LAND, golpe = tGolpe >= 0 ? tAll - tGolpe : -1;
    const puestas = tosses.filter((o) => o.th.kind === "hit" && tAll >= o.land);
    const mira = puestas.length ? (L.holes[(puestas[puestas.length - 1] as Toss).slot] as Point) : null;
    const vuela = tosses.find((o) => o.final && tAll >= o.start && tAll < o.land);
    const sigue = vuela ? tokenAt(vuela, tAll).ground : null;
    const mesa = L.holes.map((_, s): RanitaDeLaMesa => {
      const suya = puestas.find((o) => o.slot === s), color = colorDe(whoAt(s));
      if (suya) return { ...gestoDeCorona(suya.land, tAll, tGolpe), color, esta: true, cayo: suya.land, crece: creceEn(s, tAll) };
      const q = gestoRanita(s, tAll, coro, enLaMadera);
      // La argolla que pasa por su cabeza la hunde un poco. Es lo mismo para todas, se quede o no.
      if (vuela) for (const p of vuela.camino) {
        if (p.slot !== s || p.u >= 1) continue;
        const a = tAll - (vuela.start + vuela.flight * p.u), dura = ((p.hasta ?? p.u) - p.u) * vuela.flight;
        if (a >= 0 && a < dura + 0.28) q.sube -= a < dura ? 0.1 : 0.22 * Math.sin((Math.PI * (a - dura)) / 0.28);
        if (dura > 0 && a >= 0 && a < dura) q.menea += 0.13 * Math.sin(a * 16);
      }
      const h = L.holes[s] as Point;
      return { ...q, mira: mira ?? (sigue && Math.hypot(sigue.x - h.x, sigue.y - h.y) > 0.2 ? sigue : q.mira), color, esta: tAll >= (coro.nace[s] as number) && tAll < (saltaAt.get(s) ?? Infinity), luz: 0 };
    });
    const fuente = alAgua.filter((a) => tAll >= a.sale).map((a, k): RanitaDeLaFuente => {
      const llego = tAll >= a.sale + SALTO_A_LA_FUENTE + 0.2;
      const alegre = llego && (x >= AL_AGUA[1] || tAll < T_SEATED) ? Math.max(0, Math.sin((tAll - k * PASO_DEL_CORO) * 5.2)) * (x > 0 ? 0.95 : 0.7) : 0;
      const fiesta = golpe >= 0 ? fiestaDeLaFuente(k, golpe) : null;
      return {
        color: colorDe(a.quien), sale: a.sale, desde: a.agujero >= 0 ? { agujero: a.agujero } : { pantalla: gridAt[a.quien] as Point },
        canta: fiesta?.canta ?? Math.max(llego ? contesta(k, tAll, e) : 0, alegre), salta: fiesta?.salta ?? 0,
      };
    });
    const suave = (v: number): number => ease.inOutCubic(clamp(v, 0, 1));
    return {
      mesa, fuente, total: alAgua.length,
      publico: listaDelPatio && { ...listaDelPatio, vuelan: T_FLY, ultima: T_LAND, canta: e && tAll < e.hasta - (e.ultima ? SILENCIO : 0.05) ? e.desde : -1 },
      croares: [
        ...puestas.filter((o) => tAll >= o.land + CROAC).map((o) => ({ agujero: o.slot, t: o.land + CROAC })),
        ...(tGolpe >= 0 ? [{ agujero: (tosses[tosses.length - 1] as Toss).slot, t: tGolpe }] : []),
      ],
      cielo: {
        // Con cada espera se nubla un poco más. Primero caen unas gotas, y después llueve.
        nublado: x >= 0 ? 0.62 + 0.38 * suave(x) : clamp((tAll - T_SEATED) / Math.max(1, T_LAND - T_SEATED), 0, 1) * 0.62,
        llueve: 0.14 * suave((tAll - T_GOTAS - CROAC) / 0.25) + 0.86 * suave((x - LLUEVE) / 0.4),
        mojado: suave((x - LLUEVE) / 0.9),
        arcoiris: suave((x - LLUEVE - 0.35) / 0.8),
      },
      llueveDesde: x >= LLUEVE ? T_LAND + LLUEVE : -1,
    };
  }

  /** Pasa el cuadro al 3D: lo que el 2D ya puso, sin recalcular nada. */
  function frame3D(agujeros: AgujeroSapo[]): void {
    if (!v3) return;
    const ultimo = tosses[tosses.length - 1] as Toss;
    const hand = handPoint();
    // La señal de la mano: flex y fase viajan con el puente, así la 3D lanza con la misma hora que el 2D.
    // Se sale del literal para que el tipo opcional (`SenalMano`) no pelee con la forma actual de `EntradaSapo`.
    const mn: { visible: boolean; punto: Point; swing: number; manga: number } & SenalMano = {
      visible: !crowned, punto: hand, swing: impulsoMano(), manga: S.color(2), flex: flexMano(), fase: faseLanzamiento(),
    };
    const golpes = tosses
      .filter((o) => !o.th.boca && o.th.kind !== "hit" && tAll >= o.land && tAll - o.land < 0.8)
      .map((o) => ({ t: o.land, punto: o.th.landing, fuerza: o.th.kind === "near" ? 0.6 : o.final ? 1 : 0.85 }));
    v3.frame({
      ...entradaBase(S, tAll),
      puente,
      coro: coro3(),
      mesa: { cx: g.cx, cy: g.cy, sc: g.sc, tilt: g.tilt },
      trazo: { holes: L.holes, holeR: L.holeR, frogR: L.frogR, tableR: L.tableR },
      radio: g.br / g.sc,
      agujeros,
      rana: {
        boca: croakAt(),
        ojo: ojoAbierto(),
        garganta: 1 + 0.06 * Math.max(0, Math.sin(tAll * 5)),
        labio: pegaEnElSapo >= 0 && tAll >= pegaEnElSapo ? tAll - pegaEnElSapo : -1,
        mira: crowned ? (L.holes[ultimo.slot] as Point) : null,
        quieta: tAll >= T_LAND - 0.4 && tAll < T_LAND,
        luz: cantaElSapo(),
      },
      mano: mn,
      argollas: argollas3(),
      golpes,
      tension: empujeDado ? clamp((tAll - T_EMPUJE) / Math.max(0.5, T_CROWN - T_EMPUJE), 0, 1) : 0,
      golpe: tGolpe,
      adentro: tAll >= ultimo.land ? ultimo.land : -1,
      zona: zonaFinal(),
    });
  }

  /** Cuándo pega la última argolla en la nariz del sapo, o -1 si se la traga. */
  const pegaEnElSapo = ((): number => {
    const o = tosses[tosses.length - 1] as Toss, p = o.camino[0];
    return p?.en === "sapo" ? o.start + o.flight * p.u : -1;
  })();

  /** El coro en el 2D: la misma historia que cuenta el 3D, con lo mínimo. */
  function drawCoro(): void {
    const c = coro3();
    const e: EscenaDelCoro = {
      P, sc: g.sc, tilt: g.tilt, k: g.k, trazo: L, parado: S.portrait(), fuente: fuente2D(), ancho: g.w, alto: g.h, noche: S.dark,
      aEscena: (p) => S.scene.toLocal(p), t: tAll,
    };
    pintarCoro(coroG, c, e);
    pintarLluvia(lluviaG, c.cielo.llueve, e);
  }

  /** El tamaño de la ficha de una coronada: más grande que las de la mesa, o como ellas si son varias, para que entren todas. */
  const escalaDeCoronada = (): number => (total > 1 ? labelScale() : S.portrait() ? 1.1 * labelScale() : 1.35);
  /** Lo que ocupa en la pantalla la ranita coronada del agujero `s`, con su corona: a esta hora, o ya crecida del todo con `hasta` en Infinity. */
  const cajaDeCoronada = (s: number, hasta = tAll): Lugar => {
    const h = L.holes[s] as Point, r = L.holeR * tamDeRanita(parada) * creceEn(s, tAll, hasta), a = aPant({ x: h.x - r, y: h.y }), b = aPant({ x: h.x + r, y: h.y });
    return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: aPant(h, ALTO_DE_CORONADA * r).y, y1: Math.max(a.y, b.y) + 4 * g.k };
  };
  /** Lo que ocupa una que sigue sentada, sin corona. */
  const cajaDeSentada = (s: number): Lugar => {
    const h = L.holes[s] as Point, r = L.holeR * tamDeRanita(parada), a = aPant({ x: h.x - r, y: h.y }), b = aPant({ x: h.x + r, y: h.y });
    return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: aPant(h, 1.75 * r).y, y1: Math.max(a.y, b.y) };
  };
  /** La ranita del primer premio, con su corona, desde que la tiene: para el auditor del cartel. */
  const coronadaEnPantalla = (): Caja | null => {
    if (tAll < T_LAND) return null;
    const c = cajaDeCoronada((tosses[tosses.length - 1] as Toss).slot);
    return { x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0 };
  };
  /** Le busca lugar a la ficha de cada coronada, del primer puesto para abajo. La que quedó fuera de cuadro no va: sería el nombre de otra cosa. */
  function acomodarCoronadas(lit: ReadonlyMap<number, number>, sentadas: readonly Lugar[]): void {
    if (!lit.size || crowned || finalCloseUp() || (acomodadas.cuantas === lit.size && tAll >= acomodadas.t && tAll - acomodadas.t < 0.1)) return;
    // Con la cámara ya quieta en la toma del final hay más lugar: una sola vez, la que iba con su número prueba otra vez con su nombre.
    const quieta = T_LAND + 0.9;
    if (tAll >= quieta && acomodadas.t < quieta) conLoJusto.clear();
    acomodadas = { t: tAll, cuantas: lit.size };
    const m = 7 * g.k, ve = { x0: 4 + m, x1: g.w - 4 - m, y0: S.top() + m, y1: g.h - S.bottom() - m }, e = escalaDeCoronada();
    const suyas = premiadas.map((i) => ({ i, s: slotOfName.get(i) as number })).filter(({ s }) => lit.has(s)).map(({ i, s }) => {
      const mide = (c: Container): { w: number; alto: number } => ({ w: (c.width / Math.max(1e-6, c.scale.x)) * e, alto: (c.height / Math.max(1e-6, c.scale.y)) * e }), corta = soloNumero.get(s);
      const suya = mide(conNumero.get(s) ?? (chips[i] as Container)), q = nombreEnEl3D(L.holes[s] as Point, L.holeR, S.portrait()), p = aPant(q, q.alto), a = anchorOf(s);
      return { s, rana: cajaDeCoronada(s, Infinity), ...suya, ...(sentadas.length ? { sitio: { x0: p.x - suya.w * a.ax, y0: p.y - suya.alto * a.ay } } : {}), antes: suFicha.get(s)?.lado, corta: corta && { ...mide(corta), ya: conLoJusto.has(s) } };
    }).filter(({ rana: r }) => r.x1 > ve.x0 && r.x0 < ve.x1 && r.y1 > ve.y0 && r.y0 < ve.y1);
    suFicha.clear();
    acomodarFichas(suyas, 2 * m, ve, puente.caras?.() ?? [], sentadas).forEach((l, j) => {
      const { s, rana } = suyas[j] as (typeof suyas)[number];
      if (l?.corta) conLoJusto.add(s);
      if (l) suFicha.set(s, { lado: l.lado, x: (l.x0 + l.x1 - rana.x0 - rana.x1) / 2, y: l.y1 - aPant(L.holes[s] as Point).y });
    });
  }

  function draw(): void {
    const k = g.k;
    coroG.clear();
    lluviaG.clear();
    if (!v3) {
      drawBox();
      drawFrog();
      drawHand();
      drawCoro();
    }
    winnerTargetG.clear();
    fx.clear();
    fxS.clear();
    tokG.clear();
    strikeG.clear();
    glowG.clear();

    const lit = new Map<number, number>();
    for (const o of tosses) if (o.th.kind === "hit" && tAll >= o.land) lit.set(o.slot, o.final ? 1 : 0.6);
    const ag3: AgujeroSapo[] = [];
    for (let s = 0; s < holes; s++) {
      const f = clamp((tAll - holeAt(s)) / 0.35, 0, 1);
      if (v3) ag3.push({ nace: f > 0 ? ease.outBack(f) : 0, aro: colorDe(whoAt(s)), lit: lit.get(s) ?? 0 });
      if (f <= 0 || v3) continue;
      const c = P(L.holes[s] as Point);
      const rx = L.holeR * g.sc * ease.outBack(f), ry = rx * g.tilt;
      const glow = lit.get(s);
      const aro = glow !== undefined ? YELLOW : colorDe(whoAt(s));
      const targetG = glow === 1 && finalCloseUp() ? winnerTargetG : boxG;
      targetG.ellipse(c.x, c.y, Math.max(0.01, rx * 1.2), Math.max(0.01, ry * 1.2)).fill(aro).stroke({ width: (glow !== undefined ? 6 : 2) * k, color: glow !== undefined ? YELLOW : INK });
      targetG.ellipse(c.x, c.y, Math.max(0.01, rx), Math.max(0.01, ry)).fill(0x140f0a);
      if (glow === 1) {
        // El estallido del agujero ganador, como el del trompo.
        const fin = tosses[tosses.length - 1] as Toss;
        const age = tAll - fin.land;
        if (age >= 0 && age < 0.7) {
          const e = ease.outCubic(age / 0.7);
          for (let r = 0; r < 12; r++) {
            const a = (r / 12) * Math.PI * 2;
            const r0 = rx * (1.3 + 0.4 * e), r1 = rx * (1.6 + 1.6 * e);
            fx.moveTo(c.x + Math.cos(a) * r0, c.y + Math.sin(a) * r0 * g.tilt)
              .lineTo(c.x + Math.cos(a) * r1, c.y + Math.sin(a) * r1 * g.tilt)
              .stroke({ width: 5 * k, color: YELLOW, alpha: 1 - age / 0.7, cap: "round" });
          }
        }
      }
    }

    // El 3D dibuja la mesa antes que los nombres: ellos se anclan a donde su cámara ve cada aro.
    if (v3) {
      frame3D(ag3);
    }

    // Los nombres: primero en la grilla de la clasificatoria, después volando a su agujero, y ahí se quedan.
    const ls = labelScale();
    // Mientras falta la última, las demás siguen sentadas con su nombre: la ficha de una coronada no les va encima.
    const sentadas = tAll < T_LAND + 0.35 ? L.holes.flatMap((_, s) => (lit.has(s) || !fichas.has(s) ? [] : [fichas.get(s) as Lugar, cajaDeSentada(s)])) : [];
    nombresDeAntes = new Map(fichas);
    fichas.clear();
    const suSlot = (tosses[tosses.length - 1] as Toss).slot;
    const paso = Math.max(0, tAll - dibujado) / 0.15;
    dibujado = tAll;
    acomodarCoronadas(lit, sentadas);
    const { grandes, luz: luzQueMas } = contarSalidas(), pocas = L.holes.length - [...saltaAt.values()].filter((h) => tAll >= h).length <= POCAS;
    /** En la clasificatoria, cuánto se señalan los nombres de la oleada que se va: tiemblan y pierden el color. Los de quienes siguen se leen igual que siempre. */
    const olas = waves.map((_, wi) => {
      const x = tAll - Q_SHOW - wi * Q_WAVE - 0.1;
      return ease.inOutCubic(clamp((x + 0.5) / 0.2, 0, 1)) * (1 - ease.inOutCubic(clamp((x - 0.45) / 0.25, 0, 1)));
    }), ola = Math.max(0, ...olas);
    enOrden.forEach((i) => {
      const slot = slotOfName.get(i);
      // La de la grilla llega volando a la mesa. La de siempre, con el nombre largo, queda para quien gana.
      const conCorona = slot !== undefined && lit.has(slot), deGrilla = deLaGrilla[i], c = ((conCorona ? undefined : deGrilla) ?? chips[i]) as Container;
      if (conCorona && deGrilla) deGrilla.visible = false;
      const enter = clamp((tAll - (i / Math.max(1, all)) * 0.5) / 0.35, 0, 1);
      const grid = gridAt[i] as Point;
      if (slot === undefined) {
        // En su oleada, el nombre se encoge y de ahí sale su ranita, que salta a la fuente.
        const age = tAll - (goneAt.get(i) ?? 0);
        const queda = 1 - clamp(age / 0.16, 0, 1) ** 3;
        c.visible = enter > 0 && queda > 0.02;
        if (!c.visible) return;
        const suya = olas[oleadaDe.get(i) ?? 0] ?? 0;
        c.scale.set(gridScale * ease.outBack(enter) * queda);
        c.position.set(grid.x - c.width / 2 + (age < 0 ? suya * 2.2 * k * Math.sin(tAll * 34 + i) : 0), grid.y);
        c.alpha = 1 - (1 - LOS_DEMAS) * Math.max(0, ola - suya);
        c.tint = suya > 0.5 ? NOMBRE_SIN_COLOR : 0xffffff;
        if (suya > 0) glowG.roundRect(c.x - 4 * k, c.y - c.height / 2 - 4 * k, c.width + 8 * k, c.height + 8 * k, 8 * k).fill({ color: SIN_COLOR, alpha: suya });
        return;
      }
      const ganador = lit.has(slot);
      const sit = parada ? sentados[i] : undefined;
      // En el primer plano el nombre completo lo pone el estadio (`despejarGanador`) hasta que se lee el cartel: el chip
      // abreviado de la mesa no lo reemplaza.
      // La que ya saltó a la fuente se lleva su nombre, y con el golpe se van también las fichas de las coronadas: manda el cartel.
      const deNumero = soloNumero.get(slot), numerada = conLoJusto.has(slot) ? deNumero : conNumero.get(slot), laOtra = conLoJusto.has(slot) ? conNumero.get(slot) : deNumero;
      if (laOtra) laOtra.visible = false;
      if (finalCloseUp() || crowned || grandes.has(i) || tAll >= (saltaAt.get(slot) ?? Infinity)) {
        c.visible = false;
        if (sit) sit.visible = false;
        if (numerada) numerada.visible = false;
        return;
      }
      const hoyo = L.holes[slot] as Point, sitio = nombreEnEl3D(hoyo, L.holeR, parada);
      const q = aPant(sitio, sitio.alto);
      const u = ease.inOutCubic(clamp((tAll - flyAt(slot)) / Q_FLY, 0, 1));
      // En un celular, ya sentado el nombre es el chip compacto; antes de sentarse, y el del ganador, el de siempre con su cara.
      const llegado = !!sit && !ganador && u >= 1;
      const cc = llegado ? (sit as Container) : ganador && numerada ? numerada : c;
      if (sit) (llegado ? c : sit).visible = false;
      if (cc === numerada) c.visible = false;
      // El que no entra entre su punto y el borde se achica, en vez de volver
      // sobre su agujero. Se mide sin zoom: con la cámara cerca se achicaban
      // todos los de los bordes. Y vuela ya hacia ese tamaño: si se achicaba
      // recién al llegar, en el vuelo quedaba pegado al borde, encima del
      // vecino (el "Va" de la revisión visual del 21 de octubre de 2026).
      const an0 = anchorOf(slot);
      const encoge = ganador ? 1 : encogeSentado(slot, i);
      // La de la corona, un poco más grande, y separada: no la tapa.
      const sc = (gridScale + ((ganador ? escalaDeCoronada() : ls * encoge) - gridScale) * u);
      cc.scale.set(sc * (u > 0 ? 1 : ease.outBack(enter)));
      let an = an0;
      let qx = q.x, qy = q.y;
      if (ganador) {
        // Pegada a su ranita, donde no le tape la cara a nadie ni pise a las otras (`acomodarFichas`).
        const fin = tosses.find((o) => o.th.kind === "hit" && o.slot === slot) as Toss, f = ease.outCubic(clamp((tAll - fin.land) / 0.35, 0, 1));
        const suya = cajaDeCoronada(slot), x = (suya.x0 + suya.x1) / 2, va = suFicha.get(slot), antes = suLado.get(slot);
        if (va) {
          // Si le toca correrse, se corre: no salta de un lado al otro.
          const w = antes ? Math.min(1, paso) : 1, de = antes ?? va;
          suLado.set(slot, { x: de.x + (va.x - de.x) * w, y: de.y + (va.y - de.y) * w });
        }
        const piso = aPant(hoyo).y, alLado = suLado.get(slot) ?? { x: 0, y: suya.y0 - 14 * k - piso }, visto = seVe.get(slot) ?? 1;
        seVe.set(slot, visto + clamp((va ? 1 : 0) - visto, -paso, paso));
        qx = q.x + (x + alLado.x - q.x) * f;
        qy = q.y + (piso + alLado.y - q.y) * f;
        an = { ax: an.ax + (0.5 - an.ax) * f, ay: an.ay + (1 - an.ay) * f };
      }
      // En la grilla va centrado; al llegar, anclado por su borde de adentro.
      const tx = qx - cc.width * an.ax, ty = qy + cc.height * (0.5 - an.ay);
      const x = grid.x - cc.width / 2 + (tx - (grid.x - cc.width / 2)) * u;
      const y = grid.y + (ty - grid.y) * u - Math.sin(Math.PI * u) * 40 * k;
      const xx = clamp(x, 4, Math.max(4, g.w - cc.width - 4));
      cc.position.set(xx, y);
      // La destacada va por encima de las vecinas: una ficha de al lado le tapaba la última letra.
      if (ganador && cc.parent === chipLayer) chipLayer.addChild(cc);
      if (enter > 0 && cc.alpha > 0) fichas.set(slot, { x0: xx, x1: xx + cc.width, y0: y - cc.height / 2, y1: y + cc.height / 2 });
      // Con la cámara cerca, el nombre que quedaría cortado contra el borde se
      // apaga en vez de arrastrarse encima de los agujeros o de la rana.
      const seApaga = ganador ? 1 : 1 - clamp((tAll - T_LAND - 0.12) / 0.25, 0, 1);
      cc.alpha = seApaga * (ganador ? (seVe.get(slot) as number) : seVeElNombre({ x: xx, y: y - cc.height / 2, w: cc.width, h: cc.height }, grandes.values(), luzQueMas, pocas) * (1 - (1 - LOS_DEMAS) * ola * (1 - u))) * ((ganador && slot === suSlot) || u < 1 || (Math.abs(xx - x) < (llegado ? 12 : 6) * k && qx > 0 && qx < g.w) ? 1 : 0);
      // Una sola vez por cuadro: apagarla y prenderla obliga a armar de nuevo toda la interfaz.
      cc.visible = enter > 0 && cc.alpha >= 0.02;
      if (ganador && cc.alpha > 0 && cc.y + cc.height / 2 < g.h - S.bottom()) {
        glowG.roundRect(cc.x - 7 * k, cc.y - cc.height / 2 - 7 * k, cc.width + 14 * k, cc.height + 14 * k, 10 * k).fill({ color: YELLOW, alpha: 0.9 * cc.alpha });
        // Con varias coronadas, cada ficha dice de quién es: lleva un borde del color de su ranita y un pico que la señala.
        if (total > 1) {
          const caja = { x0: cc.x - 7 * k, x1: cc.x + cc.width + 7 * k, y0: cc.y - cc.height / 2 - 7 * k, y1: cc.y + cc.height / 2 + 7 * k }, pico = picoDeLaFicha(caja, cajaDeCoronada(slot), 7 * k);
          if (pico) glowG.poly(pico.flatMap((p) => [p.x, p.y])).fill({ color: YELLOW, alpha: 0.9 * cc.alpha }).stroke({ width: 1.5 * k, color: INK, alpha: cc.alpha });
          glowG.roundRect(caja.x0 + 2 * k, caja.y0 + 2 * k, caja.x1 - caja.x0 - 4 * k, caja.y1 - caja.y0 - 4 * k, 8 * k).fill({ color: colorDe(i), alpha: cc.alpha });
        }
      }
    });

    for (const o of tosses) {
      if (tAll < o.start - HANG_FIRST) continue;
      const antes = tosses.filter((x) => x.i < o.i && x.start < o.start).pop(), prevDone = !antes || antes.landed || tAll >= antes.end - 0.2;
      if (tAll < o.start) {
        // En la mano, esperando el tiro.
        if (!v3 && prevDone && o.start - tAll < (o.final ? HANG_FINAL : o.i === 0 ? HANG_FIRST : HANG_SMALL)) {
          const hp = handAt();
          const u = o.start - tAll;
          const sw = u < WINDUP ? 1 - u / WINDUP : 0;
          // La moneda viaja con la mano: el gesto de echarse atrás también la lleva.
          const gesto = gestoMano();
          drawToken(hp.x - 4 * k + gesto.x, hp.y - 8 * k + sw * 22 * k + gesto.y, 1, false);
        }
        continue;
      }
      if (tAll >= o.end && o.th.kind !== "hit") continue;
      const tk = tokenAt(o, Math.min(tAll, o.end));
      if (tAll < o.land) {
        if (v3 || tk.alpha <= 0.01) continue;
        const sh = P(tk.ground);
        const sz = g.br * (1 - clamp(tk.height / (g.sc * 2), 0, 0.5));
        fx.ellipse(sh.x, sh.y + g.br * 0.5, sz, sz * g.tilt).fill({ color: INK, alpha: 0.35 });
        drawToken(tk.x, tk.y, tk.scale, o.final);
      } else {
        const age = tAll - o.land;
        if (o.th.kind !== "hit" && !o.th.boca && age < 0.4) {
          if (v3) {
            // La onda del golpe, sobre la mesa que ve la cámara 3D.
            const c = aPant(o.th.landing);
            const ex = aPant({ x: o.th.landing.x + g.br / g.sc, y: o.th.landing.y }), ey = aPant({ x: o.th.landing.x, y: o.th.landing.y + g.br / g.sc });
            const k4 = 1 + 4 * age;
            fxS.ellipse(c.x, c.y, Math.abs(ex.x - c.x) * k4, Math.abs(ey.y - c.y) * k4).stroke({ width: 2 * k, color: YELLOW, alpha: 1 - age / 0.4 });
          } else {
            const lp = P(o.th.landing);
            fx.ellipse(lp.x, lp.y, g.br * (1 + 4 * age), g.br * (1 + 4 * age) * g.tilt).stroke({ width: 2 * k, color: YELLOW, alpha: 1 - age / 0.4 });
          }
        }
        if (!v3 && tk.alpha > 0.01) {
          const sh = P(tk.ground);
          fx.ellipse(sh.x, sh.y + g.br * 0.5, g.br, g.br * g.tilt).fill({ color: INK, alpha: 0.3 * tk.alpha });
          drawToken(tk.x, tk.y, tk.scale, false, tk.alpha);
        }
      }
    }

    // El contador de la casa: cuántos quedan en la clasificatoria, después los agujeros o el ganador de turno.
    const started = tAll >= (tosses[0] as Toss).start - 0.7;
    const quedan = all - waves.reduce((a, w, wi) => a + (tAll >= Q_SHOW + wi * Q_WAVE + 0.6 ? w.length : 0), 0);
    // «QUEDAN 14 DE 18» (primero los de la clasificatoria, después las de la mesa) y, debajo, una marca por persona: un chico cuenta
    // las encendidas sin leer.
    // Con la última corona puesta, cada una que salta a la fuente se descuenta: al final quedan las que ganaron.
    const enPie = L.holes.length - [...saltaAt.values()].filter((sale) => tAll >= sale).length;
    const siguen = !started && tAll < T_FLY && all > holes ? quedan : enPie;
    counter.text = textoDelContador(`${t(siguen === 1 ? "marcadorQueda" : "marcadorQuedan")}  ${siguen} ${t("marcadorDe")} ${all}`);
    const bw = counter.width + medidasContador(k).aire, bh = medidasContador(k).alto;
    counter.position.set(bw / 2, bh / 2);
    cajaDelContador(counterBox, bw, bh, k);
    pintarMarcas(marcasG, { total: all, quedan: siguen, k, w: g.w, anchoMax: anchoMarcas() });
    counterG.position.set(22 * k, S.top() + 10 * k);
    counterG.visible = !crowned && !finalCloseUp();
    // El encuadre le deja su lugar (`contadorBajo`) y ya no se apaga con el zoom: solo si una ficha le queda justo debajo, que
    // pasa con la cámara cerca o mientras va hacia el último agujero. El nombre de una persona importa más que la cuenta.
    const cajaContador = { x0: 22 * k, y0: S.top() + 10 * k, x1: 22 * k + Math.max(bw, reservaDeMarcas(all, k, g.w, anchoMarcas()).ancho) + 5 * k, y1: contadorBajo() };
    counterG.alpha = [...fichas.values()].some((f) => f.x1 > cajaContador.x0 && f.x0 < cajaContador.x1 && f.y1 > cajaContador.y0 && f.y0 < cajaContador.y1) ? 0 : 1;

    // "¡Casi!" arriba de la ranita que tiene la argolla en su borde, o debajo si arriba está su nombre. En la interfaz, para que no se borronee con la cámara.
    almostG.alpha = 0;
    for (const o of tosses) {
      if (o.th.kind !== "near" || tAll < o.land || tAll >= o.land + AFTER_NEAR) continue;
      const age = tAll - o.land;
      const q = casiDe(o.th.rimSlot as number);
      almostG.position.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2 + 6 * k * (1 - ease.outCubic(clamp(age / 0.3, 0, 1))));
      almostG.rotation = -0.08;
      almostG.alpha = clamp(age / 0.15, 0, 1) * clamp((AFTER_NEAR - age) / 0.3, 0, 1);
    }
  }

  /** Dónde está el agujero de quien gana en la pantalla, para el foco. */
  function focoDelAgujero(): FocoAt {
    const slot = (tosses[tosses.length - 1] as Toss).slot;
    const h = L.holes[slot] as Point;
    const s = aPant(h);
    const borde = aPant({ x: h.x + L.holeR, y: h.y });
    return { arco: story.arc, x: s.x, y: s.y, r: Math.max(8, Math.abs(borde.x - s.x)) * 1.7, color: colorDeNombre(nameOfSlot(slot)), rival: null };
  }

  // Para el auditor de emoción: el agujero de quien gana y su nombre, en la pantalla.
  S.ganadorEn(() => {
    const f = focoDelAgujero();
    let x0 = f.x - f.r, y0 = f.y - f.r, x1 = f.x + f.r, y1 = f.y + f.r;
    const c = chips[whoAt((tosses[tosses.length - 1] as Toss).slot)];
    if (c && c.visible && c.alpha > 0.05) {
      x0 = Math.min(x0, c.x);
      x1 = Math.max(x1, c.x + c.width);
      y0 = Math.min(y0, c.y - c.height / 2);
      y1 = Math.max(y1, c.y + c.height / 2);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }, () => (v3 ? coronadaEnPantalla() : selectedTargetOnScreen()), () => sapoEstadoGanador(tAll, T_CROWN));

  // `?auditar=nino`: la prueba del niño (`scripts/audit-nino.mjs`) lee del plan quiénes siguen, adónde mirar, cuánto falta y qué pasó. Solo lee.
  const planNino = {
    n: all,
    oleadas: waves.map((w) => w.map((persona) => ({ persona, at: goneAt.get(persona) ?? 0 }))),
    tFly: T_FLY,
    tiros: tosses.map((o) => ({
      land: o.land,
      kind: o.th.kind,
      final: o.final,
      ...(o.th.kind === "hit" ? { persona: whoAt(o.slot) } : {}),
      ...(o.th.kind === "near" && o.th.rimSlot !== undefined ? { borde: whoAt(o.th.rimSlot) } : {}),
    })),
    alAgua: [...saltaAt].map(([s, at]) => ({ persona: whoAt(s), at })),
    duracion: T_CROWN + FOCO.golpe / paceFactor(),
  };
  exponerNino({
    forma: FORMA_SAPO,
    duracion: planNino.duracion,
    t: () => tAll,
    verdad: () => {
      const r = respuestasSapo(planNino, tAll);
      // Adónde mirar es lo que decide la cámara: la grilla de los nombres mientras saltan a la fuente, la argolla cuando vuela o baila, el agujero cuando entra, y si no la mesa.
      let p: Point;
      const ultimo = tosses[tosses.length - 1] as Toss;
      const vuela = tosses.find((o) => tAll >= o.start && tAll < o.end);
      if (tAll < T_FLY) {
        const q = r.adelante.quienes.map((i) => gridAt[i]).filter((x): x is Point => !!x);
        const m = Math.max(1, q.length);
        return { ...r, adelante: { ...r.adelante, lugar: lugarDe(q.reduce((a, b) => a + b.x, 0) / m, q.reduce((a, b) => a + b.y, 0) / m, S.sw(), S.sh()) } };
      }
      if (tAll >= ultimo.land) p = v3 ? aPant(L.holes[ultimo.slot] as Point) : S.scene.toGlobal(P(L.holes[ultimo.slot] as Point));
      else if (vuela) {
        const tk = tokenAt(vuela, tAll);
        p = v3 ? aPant(tk.ground, tk.height / g.sc) : S.scene.toGlobal(tk);
      } else p = v3 ? aPant({ x: 0, y: 0 }) : S.scene.toGlobal(P({ x: 0, y: 0 }));
      return { ...r, adelante: { ...r.adelante, lugar: lugarDe(p.x, p.y, S.sw(), S.sh()) } };
    },
  });

  // La gente, los programas de la placa y las texturas se arman antes de que el reloj corra, mientras la sala lee la tarjeta, y de a partes:
  // todo junto en el primer cuadro dejaba la pantalla quieta justo al empezar.
  if (v3?.preparar) {
    await v3.preparar({ publico: listaDelPatio, total: alAgua.length });
    await tres?.respiro?.();
    if (cerrado) return;
  }
  S.run((dt, now) => {
    parada = S.portrait();
    tAll += dt;
    // El empuje del zoom de emoción: lento, desde la última argolla hasta la
    // corona, para que el golpe llegue con la cámara ya un poco más cerca.
    if (!empujeDado && tAll >= T_EMPUJE) {
      empujeDado = true;
      cam.tension(Math.max(0.5, T_CROWN - T_EMPUJE), 0.1);
    }
    // El respiro, antes de que caiga la argolla y no antes del cartel:
    // "¡ADENTRO!" ya dispara el remate, y después del remate el respiro no
    // cortaba nada. Silencio, caída, golpe.
    S.breath(tAll, T_LAND);
    script();
    if (tAll >= T_CROWN) {
      tHold += trasLaCorona(dt, tAll - T_CROWN) * paceFactor();
      // El silencio del foco: la fanfarria, el golpe de cámara y el relator esperan al golpe.
      if (tHold >= FOCO.golpe) crown();
    }
    aim();
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    draw();
    const caras = S.palabra.viva(tAll) ? (puente.caras?.() ?? []).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0 })) : [];
    S.palabra.cuadro(tAll, [...caras, ...fichasGrandes.values(), ...(counterG.visible ? [{ x: 22 * g.k, y: S.top(), w: Math.max(counterG.width, reservaDeMarcas(all, g.k, g.w, anchoMarcas()).ancho), h: contadorBajo() - S.top() }] : [])], S.portrait() ? undefined : aPant({ x: 0, y: 0.4 }));
    if (tAll >= T_CROWN) crownUI.at(tAll - T_CROWN, true, focoDelAgujero());
    const cuerpo = selectedTargetOnScreen();
    if (cuerpo) {
      // El cartel y el relator ya tienen la pose de este cuadro: el estadio reserva el nombre completo y solo achica si no cabe.
      S.despejarGanador(cuerpo);
      if (tAll >= T_CROWN) crownUI.enfocar?.(focoDelAgujero());
    }
    if (tHold >= WINNER_HOLD + FOCO.placa) {
      dead = true;
      S.cleanup();
    }
  });
}
