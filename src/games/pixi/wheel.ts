import { LEGIBLE, letraMinima } from "./letra";
import { BAJA_CON_GORRO, GORRO_DEL_CUBO, colorDeLuz, coronaDeRamas, foquitoTapado } from "../navidad";
import { adorno } from "../navidad-pixi";
import { temporadaDe } from "../temporada";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import { T, getLang, t } from "../../i18n";
import { hayCadenaEnElShow, lugarDelShow, numeroDelPremio, params, paceFactor, setGameLength, type Beacon } from "../../state";
import { enStand } from "../../ensayo-modo";
import { beep, beepFor, fanfare, note, wind } from "../../sound";
import { WINNER_HOLD, winnersLabel } from "../overlay";
import { cuantosSeNombran, nivelDeTodos, nombreEnCaja, pideCara, planNombres, soloLetra, type Formas, type Nivel } from "../nombres";
import { gajoDe } from "../wheel-layout";
import { casillasDeLista, type Casilla } from "./lista-de-nombres";
import { T_CREEP, T_CROWN, T_SETTLE, T_SPIN, T_WIND, beatFor, lineaTrasElAmague, sePuedeNombrar, type BeatReason, type TiemposGiro } from "./wheel-beats";
import { lugarDe } from "./kit/respuestas";
import { exponerNino } from "./nino";
import { W0 } from "./wheel-motion";
import { flechasDeLaRuleta, horasDeLaRuleta } from "./ruleta-giros";
import { azarDelLugar, finalDeLaRuleta, flechasA, flechasEnteras, flechasDeLosPremios, planGiro, ruedaDe, unidadDe, SEGS, type PlanDeGiro } from "./wheel-lugares";
import { semillaDe } from "./kit/azar";
import { wheelFinalView, wheelInBox, wheelSelectedBody } from "./wheel-zoom-final";
import { BANDA_DEL_GAJO, GOLPE_3D, LLEGA_S, PARTE_DE_QUIEN_GANO, MEDALLA_EN, cajaDeLaRueda, cartelQueViene, gajoDeLaFlecha, gajoEnLaCorona, golpeDeLaCorona, radioDeMedalla, ritmoDeLaCorona, ritmoSinSaltos, techoDelRebote, tomaDeLaCorona, zoomALaCara } from "./wheel-corona";
import { respuestasDeVarios, respuestasRuleta } from "./wheel-nino";
import { conMundo } from "../cara";
import { horarioPedido } from "../en-hora";
import { conTope, topeDelArmado } from "../tope-del-3d";
import { CREAM, INK, YELLOW, contorno, mountPixi, type PixiStage } from "./stage";
import { placaDelShow } from "../placas";
import type { Zona } from "./encuadre";
import { zoomDeEmocion, type Golpe } from "./zoom-emocion";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { decisivo as momentoDecisivo } from "./decisivo";
import { HOLGURA_3D } from "./ganador-altura";
import { CartelitosDeLaRuleta } from "./wheel-cartelitos";
import { ANGOSTA, enSuBaranda, lugarDeLosNombres, nombreDeLosDemas, nombresDeLaGrada, nombresEncendidos, renglonesDeLaBaranda, seNombraAlQueSenala, CON_LUZ, SE_QUEDO, type Cabeza, type Caja as CajaDelCartel } from "./wheel-nombres";
import { SE_APAGA, T_TINC } from "./wheel-historia";
import { ACERCA, ENTRA_EN, MIRA_ARRIBA, UNA_DESDE } from "./wheel-luz";
import { ruedaParada } from "../tres/wheel-3d-plano"; // cuentas puras: no trae three.js
import type { EntradaRueda, GajoEntrada, GajoMarcado, MedallaEntrada, MontajeRueda3D, VistaRueda3D } from "../tres/wheel-3d"; // solo el tipo: no trae three.js

/**
 * La ruleta, en PixiJS, con el director de cámara.
 *
 * Cada persona se lleva varios gajos intercalados, y la rueda gira de modo que
 * la flecha caiga justo en el gajo del ganador (`wheel-motion.ts`). Cuánto le
 * falta al empezar el último tramo, cuánto avanza después de trabarse y si la
 * parada falsa del arco "susto" se queda o avanza uno o dos, sale de la
 * semilla: así ni el gajo bajo la flecha al empezar el último tramo, ni el
 * último que nombra el relator, ni el de la parada falsa dicen quién gana.
 * Cómo se mira: la cámara arranca pegada al cubo, se abre mientras se arma la
 * rueda, y cuando la rueda frena se va acercando al puntero hasta quedar
 * encima en el amague. Con el ganador se abre para que se vean sus gajos
 * encendidos, salvo en pantalla baja apaisada: ahí encuadra el gajo elegido y
 * la flecha debajo del nombre completo.
 *
 * La historia (`wheel-historia.ts`): la ciudad está a oscuras y de la flecha sale una luz que visita a todos. Quien se queda con
 * ella le da un tinkazo a su foquito y se enciende la ciudad entera. El 3D la dibuja y el relator la cuenta igual sin él.
 *
 * Con varios premios en un solo show (la campaña, el ensayo, el celular de quien mira, Ver de nuevo y la escena fija con `?nw=`) la
 * rueda gira una sola vez, cuadro por cuadro igual que con uno, con una flecha y su luz por premio (`ruleta-giros.ts`). Las de más
 * recién corren hasta su lugar en el último tramo. Al trabarse, cada premio tiene su tinkazo, del último lugar al primero, y la corona
 * sale una sola vez, al final, con todos. En un Siguiente premio del sorteo normal, que es un show aparte, quienes ya ganaron quedan en
 * la rueda con su medalla y apagados, no se nombran, y la rueda no amaga ni se traba en su gajo (`lugarDelShow`).
 */

const TAU = Math.PI * 2;

/** La curva del rebote de una medalla: de cero a su tamaño, pasándose un poco. */
function rebote(x: number): number {
  if (x >= 1) return 1;
  if (x <= 0) return 0;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/** Un renglón de la placa de los grupos. */
interface PanelRow {
  row: Container;
  fondo: Graphics;
  lugar: Graphics;
  bar: Graphics;
  txt: Text;
  /** La medalla de quien ya ganó, con su número (issue 424): solo con varios premios en el show. */
  medalla: Container | null;
  numero: Text | null;
  /** Alto del renglón, y el ancho que queda para el nombre después de la barra de color (sin la medalla y con ella). */
  h: number;
  maxW: number;
  maxWm: number;
  barW: number;
  /** Índice de la persona en la lista, o -1 si el renglón está vacío. */
  idx: number;
}

/** El giro de la rueda y lo que ya pasó en él: cada golpe suena una sola vez, por un booleano, nunca por una ventana de tiempo. */
interface Vuelta {
  plan: PlanDeGiro;
  ti: Readonly<TiemposGiro>;
  lastClick: number;
  lastLap: number;
  lastHum: number;
  saidUpTo: number;
  pegHits: number;
  holdBeats: number;
  /** El último gajo que el relator nombró mientras la rueda frena. */
  namedCur: number;
  didLock: boolean;
  saidPeg: boolean;
  saidLast: boolean;
  /** Ya se dijo que la rueda paró. */
  dijoQueParo: boolean;
  /** Cuándo dijo el relator la línea de la traba o del amague. */
  ultimaLinea: number;
}

/** Un premio de este show: de quién es, qué lugar tiene, su flecha (o ninguna) y cuándo es su tinkazo, si ya pasó. */
interface Premio {
  persona: number;
  /** El número de su medalla. */
  numero: number;
  /** El gajo donde para su flecha, o -1 si no tiene. */
  gajo: number;
  tinkazo: number;
  dado: boolean;
}

/**
 * `tres`: la vista en 3D (`?motor=3d`, src/games/tres/README.md). Si está, el lienzo queda transparente y debajo se
 * dibuja la rueda; el relator, el cartel, el foco y las placas de nombres siguen siendo de PixiJS. Sin `tres`, la
 * ruleta es la de siempre. Con varios premios, o con medallas de quienes ya ganaron, el 3D dibuja los gajos como los deja
 * el 2D (apagados, o afuera) y las medallas (`marcas`). Si el 3D no arranca, el lienzo vuelve a ser opaco
 * (`enchufar3D`) y todo va en 2D como siempre.
 */
export async function wheelPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tres?: MontajeRueda3D): Promise<void> {
  const winnerIdx = winners[0] ?? 0;
  const n = names.length;
  /** Cómo se llama cada uno en la rueda y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const formas = planNombres(names).formas;
  const corto = (i: number): string => formas[i]?.[2] ?? "";
  // Cuántas flechas lleva: una por premio, si todos van en este show (`ruleta-giros.ts`). El celular de quien mira, sin la marca de
  // que la sala muestra todos en un solo show, lleva una (`hayCadenaEnElShow`).
  const flechas = hayCadenaEnElShow() ? flechasDeLaRuleta(winners.length, n, enStand()) : 1;
  const varios = flechas > 1;
  // Un Siguiente premio del sorteo normal: un show que gira con el azar de su lugar y muestra con su medalla a quienes ya ganaron,
  // que no se nombran. Con el orden del último al primero (issue #630) el primer show es de un lugar mayor que 1 y no tiene a nadie
  // que ya ganó, así que gira con el azar del estadio, como siempre.
  const lugarShow = lugarDelShow();
  const siguiente = lugarShow && lugarShow.anteriores.length > 0 ? lugarShow : null;
  const anteriores = siguiente ? siguiente.anteriores.filter((i, j, a) => !winners.includes(i) && i >= 0 && i < n && a.indexOf(i) === j) : [];
  /** Hay medallas o gajos apagados: varios premios, o un Siguiente premio con quienes ya ganaron. */
  const conMarcas = varios || anteriores.length > 0;
  let skipFn = (): void => {};
  // Transparente siempre que haya 3D, también con marcas: el 3D las dibuja. Sin 3D, opaco como siempre.
  const st = await mountPixi(beacon, done, () => skipFn(), { transparente: !!tres });
  if (!st) {
    done();
    return;
  }
  const S: PixiStage = st;
  const navidad = temporadaDe(beacon.round) === "navidad";
  const { rng, cam } = S;
  // Con más de veinticuatro, la rueda sigue con veinticuatro gajos y cada uno
  // reúne a un grupo seguido de la lista (ver `wheel-layout.ts`).
  const rueda = ruedaDe(n);
  const { segs, grupos } = rueda;
  const A = TAU / segs;
  /** Lo que cae bajo el puntero: una persona, o el grupo de su gajo si hay más de veinticuatro. */
  const personOf = (k: number): number => unidadDe(rueda, k);
  /** El grupo más grande: cuántas filas lleva la placa de los grupos. */
  const tamMax = grupos ? Math.max(...grupos.map((g) => g.length), flechas) : 1;
  // El primer giro gasta el azar del estadio como siempre: la historia, el arranque, el gajo y la flecha dentro de él
  // (`planGiro`). En un Siguiente premio, el azar de su lugar, para que no sea un calco del primero.
  const primero = planGiro({
    rng: siguiente ? azarDelLugar(beacon.randomness, siguiente.lugar) : rng,
    rueda,
    ganador: winnerIdx,
    ...(anteriores.length ? { tomados: new Set(anteriores), amaga: !varios } : {}),
  });
  S.mark("arco", primero.arco);
  setGameLength(T_CROWN, WINNER_HOLD);
  const V: Vuelta = {
    plan: primero, ti: primero.tiempos, lastClick: Math.floor(primero.startSeg), lastLap: -1, lastHum: -1, saidUpTo: -1, pegHits: 0, holdBeats: 0,
    namedCur: -1, didLock: false, saidPeg: false, saidLast: false, dijoQueParo: false, ultimaLinea: -Infinity,
  };
  /** Dónde para la flecha de cada premio, desde la de arriba. */
  const reparto = flechasDeLosPremios({ rueda, winners, landing: primero.landing, flechas });
  /** Los premios de este show, del primero al último. Con una sola flecha, el primero, que es el que la rueda cuenta. */
  const premios: Premio[] = (varios ? winners : winners.slice(0, 1)).map((persona, k) => ({
    persona, numero: numeroDelPremio(k), tinkazo: T_TINC, dado: false,
    gajo: k < flechas ? (((Math.floor(primero.landing) + (reparto.corren[reparto.de[k] ?? 0] ?? 0)) % segs) + segs) % segs : -1,
  }));
  /** Quienes ya ganaron antes de este show (un Siguiente premio). */
  const anterioresSet = new Set(anteriores);
  /** El número de premio de quien ya ganó o gana en este show: el de su medalla. */
  const numeroDe = new Map<number, number>();
  // La medalla lleva el número con que salió su premio (`lugares`), el mismo de la tarjeta.
  anteriores.forEach((p, j) => {
    const k = siguiente ? siguiente.anteriores.indexOf(p) : -1;
    numeroDe.set(p, (k >= 0 ? siguiente?.lugares?.[k] : undefined) ?? j + 1);
  });
  if (varios) for (const x of premios) numeroDe.set(x.persona, x.numero);
  /** Si la persona `p` ya ganó a esta altura del show: antes de este show, o con su tinkazo ya dado. */
  const ganoYa = (p: number): boolean => anterioresSet.has(p) || (varios && premios.some((x) => x.dado && x.persona === p));
  /** Si el gajo `k` es de quien ya ganó antes de este show (con grupos, si ya ganaron todos los de su gajo). */
  const tomadaUnidad = (u: number): boolean => {
    const tomados = V.plan.tomados;
    if (!tomados.size) return false;
    if (!grupos) return tomados.has(u);
    const g = grupos[u] ?? [];
    return g.length > 0 && g.every((i) => tomados.has(i));
  };
  /**
   * Cómo se nombra lo que pasa bajo la flecha: la persona, o los primeros del grupo. Con quienes ya ganaron, el gajo se
   * nombra por los dos primeros que todavía no.
   */
  const etiqueta = (k: number): string => {
    if (!grupos) return corto(k);
    const libres = (grupos[k] ?? []).filter((i) => !V.plan.tomados.has(i));
    const ns = libres.slice(0, 2).map(corto);
    return T[getLang()].cWheelGroup(ns, libres.length - ns.length);
  };

  /* ============================================================ escena */
  /**
   * `col`: hay columna de nombres a la izquierda (catorce o menos, en pantalla
   * ancha). Sin columna, la rueda va al medio. Hasta el 18 de octubre de 2026
   * se quedaba a la derecha igual, con media pantalla vacía, porque al medio
   * chocaba con la placa del nombre, que iba a la izquierda y a media altura
   * (lo encontró el crítico de juegos, 16 de octubre de 2026). La placa ahora
   * va arriba (ver `build`), y al medio la rueda baja lo justo para que la
   * flecha no quede debajo de la barra del número público.
   */
  interface Geo { R: number; cx: number; cy: number; u: number; alto: boolean; col: boolean }
  /** Si la rueda la dibuja el 3D: va siempre al medio, y la lista es la gente de las gradas. */
  let con3D = !!tres;
  /** Quienes miran la rueda en el 3D: la lista. En la escena fija con `?gente=0`, nadie, para las imágenes del lugar vacío. */
  const publico = params.get("pose") !== null && params.get("gente") === "0" ? [] : names;
  /** En el 3D, hasta dónde llega la gente en una pantalla parada: encima de la caja del relator. */
  const pisoGente = (): number => S.sh() - S.bottom() - 2 * S.u();
  const geo = (): Geo => {
    const sw = S.sw(), sh = S.sh(), u = S.u();
    const alto = S.portrait();
    if (con3D && alto) {
      // Arriba la rueda con su farol, y abajo, hasta la caja del relator, la gente.
      return { ...ruedaParada({ w: sw, h: sh, u, arriba: S.top(), abajo: pisoGente() }, publico.length), u, alto, col: false };
    }
    if (alto) return { R: Math.min(sw * 0.4, sh * 0.28), cx: sw / 2, cy: sh * 0.38, u, alto, col: false };
    const wide43 = sw / sh < 1.5;
    const R = Math.min(sh * (wide43 ? 0.34 : 0.395), sw * (wide43 ? (con3D ? 0.235 : 0.26) : 0.3));
    const cx = Math.max(sw * 0.56, sw - R - 110 * u);
    if (!con3D && n <= 14 && cx - R - 70 * u > 260 * u) return { R, cx, cy: sh * 0.5, u, alto, col: true };
    // Al medio: el poste arranca debajo de la barra de arriba (que es HTML, en
    // píxeles de pantalla) y el borde de abajo queda encima de la caja del
    // relator. Antes la caja podía tapar hasta 40 px de la rueda: a 1280x720 con
    // dieciocho personas tapaba el tercio de abajo (revisión de juegos, 20 de
    // octubre de 2026).
    const yTop = S.top() - 22 + 54 * u;
    const Rc = Math.min(R, (sh - S.bottom() - 12 * u - yTop) / 2);
    return { R: Rc, cx: sw / 2, cy: yTop + Rc, u, alto, col: false };
  };
  let G = geo();
  /** El acercamiento sobre la flecha mientras frena: en el celular, menos. */
  const closeZoom = (): number => (G.alto ? 1.9 : 2.3);
  /** Dónde quedó la placa del nombre, en la pantalla: la cámara la esquiva al acercarse. */
  let plateBox = { x: 0, y: 0, w: 0, h: 0, mid: false };

  let rays!: Graphics;
  let wheel!: Container;
  let ghosts: Container[] = [];
  let segG: Graphics[] = [];
  /** El nombre escrito en cada gajo (si lo lleva), para apagarlo junto con su gajo. */
  let segNames: (Text | Sprite | undefined)[] = [];
  /** La cara al lado del nombre, en los gajos de dos que se leerían igual («María G.»). */
  let segCaras: (Sprite | undefined)[] = [];
  /** De quién es la cara de cada gajo que lleva una, sola o al lado del nombre: el 3D pinta la misma. */
  let segCara: (string | undefined)[] = [];
  /** Algún nombre no entra en su gajo (un celular): los gajos llevan la cara, y los nombres van todos en una lista al lado de la rueda. */
  let nombresAlLado = false;
  /** Un celular, parado o girado. */
  const chica = (): boolean => S.portrait() || S.sh() < 520;
  let lista: Container[] = [];
  let bulbs!: Graphics;
  let bulbKey = -1;
  let stripes!: Graphics;
  let pointer!: Graphics;
  let hub!: Container;
  let rows: Container[] = [];
  let bigPlate!: Container;
  let bigName!: Text;
  let bigAv!: Sprite;
  let bigBar!: Graphics;
  /**
   * Las medallas de la rueda: una por premio con flecha, en el gajo donde paró, y una por cada persona que ganó antes de
   * este show. Se arman en `build`, antes de que la sala mire, y se prenden desde el estado.
   */
  let medallas: { cont: Container; num: Text; persona: number; premio: Premio | null; alFinal: boolean; numero: number; r: number }[] = [];
  /** Las flechas de más del 2D, que corren por el borde: cada una gira alrededor del centro de la rueda. */
  let punterosDeMas: Container[] = [];
  /** Los gajos de quienes ganan en este show, por lo que cae bajo la flecha: una persona o su grupo. Solo se usan en la corona. */
  const ganan = new Set(winners.map((p) => (grupos ? gajoDe(grupos, p) : p)));
  /**
   * Las medallas de los premios de este show van encima de las flechas: debajo, la punta les tapaba el número justo cuando
   * salen. Giran con la rueda.
   */
  let capaMarca: Container | null = null;
  /** La medalla de cada renglón de la columna de nombres, para quien ya ganó. */
  let medallasFila: (Container | null)[] = [];
  /** El nombre de esas filas, con su ancho entero y lo que le queda sin la medalla y con ella. */
  let nombresFila: ({ nm: Text; ancho: number; maxW: number; maxWm: number } | null)[] = [];
  /** Las insignias de la placa grande, por número de premio: «Premio 2 de 3». */
  let insignias = new Map<number, Container>();
  /** La insignia que la placa muestra ahora (0, ninguna), para acomodar el nombre solo cuando cambia. */
  let insigniaPuesta = 0;
  /**
   * La placa de los grupos (con más de veinticuatro): una persona por renglón,
   * las del gajo que pasa bajo la flecha, y el renglón del ganador se enciende.
   */
  let panel: Container | null = null;
  let panelRows: PanelRow[] = [];
  let panelFor = -1;
  /** La placa muestra a quienes ganan y no a la gente de un gajo. */
  const DE_LOS_PREMIOS = -2;
  /** La forma de los nombres de la placa, la misma en todos los grupos; `null`: hay que medirla de nuevo. */
  let nivelPanel: Nivel | null = null;
  let lugarPintado = false;
  /** Dónde empieza la placa de los grupos en el celular: la rueda se encuadra encima. */
  /** Lo que ocupa un renglón de la placa con su aire. */
  let panelPaso = 0;
  let panelTop = 0;
  /** Lo ancho de la placa de los grupos con el 3D, para llevarla del lado de la luz. */
  let panelAncho = 0;
  /** Con el 3D, el cartelito de quien tiene la luz, sobre su cabeza, y en un celular parado el nombre de cada una en su baranda. */
  let etiquetas: CartelitosDeLaRuleta | null = null;
  let nombresAbajo: Text[] = [];
  /** Cuánto se angostó cada uno para entrar entre los de al lado. */
  const angostas: number[] = [];
  /** El color detrás del nombre de quien tiene la luz, y si en esta pantalla los nombres no entran. */
  let resalte: Graphics | null = null;
  let nombresDebajo: Container | null = null;
  let nombresEncima: Container | null = null;
  let sinNombresAbajo = false;

  /** Una medalla de radio `r`: disco amarillo con dos cintas cortas, borde de tinta y el número del premio en tinta. */
  function medalla(numero: number, r: number): { cont: Container; num: Text } {
    const cont = new Container();
    // Las cintas bajan del disco, en V, con los colores del perno que marca la vuelta.
    const cintas = new Graphics();
    const borde = Math.max(1.5, r * 0.14);
    for (const [s, color] of [[-1, 0xd52b1e], [1, 0x007a33]] as const) {
      cintas.poly([s * r * 0.1, 0, s * r * 0.75, 0, s * r * 0.95, r * 1.75, s * r * 0.5, r * 1.5, s * r * 0.15, r * 1.75]).fill(color).stroke({ width: borde, color: INK });
    }
    const disco = new Graphics().circle(0, 0, r).fill(YELLOW).stroke({ width: borde, color: INK });
    const num = S.text(String(numero), { fontSize: r * 1.3, fontWeight: "900", fill: INK });
    num.anchor.set(0.5);
    cont.addChild(cintas, disco, num);
    return { cont, num };
  }

  function discGraphics(R: number, u: number, withNames: boolean): Container {
    const c = new Container();
    const Rd = R * 0.86;
    if (withNames) {
      segNames = [];
      segCaras = [];
      segCara = [];
    }
    let enGajos: string[] = [];
    for (let j = 0; j < segs; j++) {
      const a0 = j * A - Math.PI / 2;
      const g = new Graphics().moveTo(0, 0).arc(0, 0, Rd, a0, a0 + A).closePath().fill(S.color(personOf(j))).stroke({ width: 2.5 * u, color: INK });
      c.addChild(g);
      if (withNames && n <= 24) {
        // El nombre en su gajo, escrito hacia afuera: con la rueda quieta se
        // lee de quién es cada pedazo sin mirar la columna. Hasta el 7 de
        // octubre de 2026 solo con doce o menos; con más, lo único que daba
        // nombres era la placa, que cambiaba treinta veces por segundo.
        // Claro y con contorno de tinta: en tinta sola, sobre el morado del
        // tema claro no llegaba a 4,5 a 1, y al final, con los gajos apagados,
        // no se leía en ninguno (la medición de pantalla).
        //
        // La letra de la regla (28 px en 1080, 16 en un celular) y nunca menos: hasta el 26 de octubre de 2026 el gajo
        // le ponía tope (13 px con veinticuatro gajos en un celular) y un nombre largo se achicaba para entrar. Ahora lo
        // que se acorta es el nombre, todos a la misma forma ("Valeria T."), hasta donde el gajo deja que dos nombres vecinos
        // no se pisen mucho (la cuerda del gajo, a esa distancia del centro, no baja de seis décimas de la letra).
        const size = letraMinima(u);
        const nm = S.text("", { fontSize: size, fontWeight: "900", fill: CREAM, stroke: contorno(size) });
        nm.anchor.set(1, 0.5);
        const hastaElCentro = (0.6 * size) / (2 * Math.sin(A / 2));
        const cabe = Math.max(Rd * 0.2, Math.min(Rd * 0.62, Rd * 0.9 - hastaElCentro));
        const mide = (s: string): number => {
          nm.text = s;
          return nm.width;
        };
        if (!enGajos.length) {
          const nivel = nivelDeTodos(formas, cabe, mide);
          enGajos = formas.map((f) => nombreEnCaja(f, nivel, cabe, mide).texto);
          nombresAlLado = nivel === 1 || (chica() && enGajos.some((s, i) => soloLetra(formas[i] as Formas, s)));
        }
        const mid = a0 + A / 2;
        // En una pantalla grande, al que le quedaría la letra suelta le va la cara a él solo.
        if (nombresAlLado || soloLetra(formas[personOf(j)] as Formas, enGajos[personOf(j)] ?? "")) {
          nm.destroy();
          const cara = new Sprite(S.face(names[personOf(j)] ?? ""));
          cara.anchor.set(0.5);
          cara.width = cara.height = Math.min(Rd * 0.2, 2 * Rd * 0.78 * Math.sin(A / 2) * 0.78);
          cara.rotation = mid + Math.PI / 2;
          cara.position.set(Math.cos(mid) * Rd * 0.8, Math.sin(mid) * Rd * 0.8);
          c.addChild(cara);
          segNames[j] = cara;
          segCara[j] = names[personOf(j)] ?? "";
          continue;
        }
        nm.text = enGajos[personOf(j)] ?? "";
        nm.rotation = mid;
        nm.position.set(Math.cos(mid) * Rd * 0.9, Math.sin(mid) * Rd * 0.9);
        nm.alpha = 0.85;
        c.addChild(nm);
        segNames[j] = nm;
        // Dos que se leerían igual («María G.»): la cara de cada uno va después de su nombre, hacia el centro.
        if (pideCara(formas[personOf(j)] as Formas, nm.text)) {
          const r = Rd * 0.9 - nm.width - size * 0.85;
          const cara = new Sprite(S.face(names[personOf(j)] ?? ""));
          cara.anchor.set(0.5);
          cara.width = cara.height = Math.min(size * 1.15, 2 * r * Math.sin(A / 2) * 0.8);
          cara.rotation = mid;
          cara.position.set(Math.cos(mid) * r, Math.sin(mid) * r);
          cara.alpha = 0.85;
          c.addChild(cara);
          segCaras[j] = cara;
          segCara[j] = names[personOf(j)] ?? "";
        }
      }
    }
    return c;
  }

  /**
   * Arma la placa de los grupos donde le toca según la pantalla: en horizontal,
   * una columna a la izquierda, a la altura de la rueda; en vertical, dos
   * columnas bajo la rueda y por encima de la barra de abajo. Cada renglón
   * lleva el color del gajo, para que se vea de qué gajo es la gente.
   */
  function buildPanel(): void {
    if (!grupos) return;
    const k = G.u;
    const sw = S.sw(), sh = S.sh();
    const gap = 8 * k;
    const alto = G.alto;
    if (con3D) return panel3D();
    const cols = alto ? 2 : 1;
    const filas = Math.ceil(tamMax / cols);
    const colW = alto ? Math.min((sw - 32 * k - gap) / 2, 220 * k) : Math.min(340 * k, G.cx - G.R - 64 * k);
    const rh = Math.max(
      18 * k,
      alto
        ? Math.min(40 * k, (sh - S.bottom() - 10 * k - (G.cy + G.R + 14 * k) - gap * (filas - 1)) / filas)
        : Math.min(40 * k, (sh * 0.62 - gap * (filas - 1)) / filas),
    );
    const x0 = alto ? (sw - (2 * colW + gap)) / 2 : 40 * k;
    // En el celular va pegada a la caja del relator, y no pegada a la rueda: así
    // le deja a la rueda todo el lugar de arriba cuando la cámara la encuadra.
    const y0 = alto ? sh - S.bottom() - 10 * k - (filas * rh + gap * (filas - 1)) : G.cy - (filas * rh + gap * (filas - 1)) / 2;
    panelTop = y0;
    armarPanel(rh, colW, (i) => ({ x: x0 + (alto ? i % 2 : 0) * (colW + gap), y: y0 + (alto ? Math.floor(i / 2) : i) * (rh + gap) }));
  }

  /**
   * Con el 3D, la placa de los grupos va donde no tapa a nadie: en una pantalla ancha, arriba, del lado donde está la luz, y en una
   * parada, sobre la mitad de abajo de la rueda.
   */
  function panel3D(): void {
    const k = G.u, sw = S.sw(), alto = G.alto, gap = 6 * k, cols = alto ? 2 : 3;
    const colW = alto ? Math.min((sw - 24 * k - gap) / 2, 178 * k) : Math.min((sw / 2 - 0.16 * G.R - 40 * k - 2 * gap) / 3, 226 * k), rh = letraMinima(k) * (alto ? 1.6 : 1.85);
    const x0 = alto ? (sw - (2 * colW + gap)) / 2 : 24 * k, y0 = alto ? G.cy + G.R * 0.3 : S.top() + 4 * k;
    const usa = Math.min(cols, tamMax);
    panelAncho = usa * colW + (usa - 1) * gap;
    panelTop = y0;
    panelPaso = rh + gap;
    armarPanel(rh, colW, (i) => ({ x: x0 + (i % cols) * (colW + gap), y: y0 + Math.floor(i / cols) * (rh + gap) }));
  }

  function armarPanel(rh: number, colW: number, donde: (i: number) => { x: number; y: number }): void {
    const k = G.u, alto = G.alto;
    const barW = 10 * k;
    panel = new Container();
    panel.visible = false;
    panelRows = [];
    panelFor = -1;
    nivelPanel = null;
    lugarPintado = false;
    for (let i = 0; i < tamMax; i++) {
      const row = new Container();
      const fondo = conMundo() ? placaDelShow(new Graphics(), 0, 0, colW, rh, 10 * k, 1.5 * k) : new Graphics().rect(4 * k, 4 * k, colW, rh).fill(INK).rect(0, 0, colW, rh).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 3 * k, color: INK });
      const lugar = new Graphics().rect(0, 0, colW, rh).fill(YELLOW).stroke({ width: 4 * k, color: INK });
      lugar.visible = false;
      const bar = new Graphics();
      const txt = S.text("", { fontSize: con3D ? letraMinima(k) : Math.min(alto ? 18 * k : 20 * k, rh * 0.5), fontWeight: "800", fill: S.dark ? CREAM : INK });
      txt.anchor.set(0, 0.5);
      txt.position.set(barW + 12 * k, rh / 2);
      row.addChild(fondo, lugar, bar, txt);
      // La medalla de quien ya ganó, a la derecha del renglón (solo con varios premios en el show).
      const m = conMarcas ? medalla(1, rh * 0.3) : null;
      if (m) {
        m.cont.position.set(colW - rh * 0.45, rh * 0.42);
        m.cont.visible = false;
        row.addChild(m.cont);
      }
      const lugar3D = donde(i);
      row.position.set(lugar3D.x, lugar3D.y);
      row.visible = false;
      panel.addChild(row);
      const maxW = colW - barW - 24 * k;
      // El lugar de la medalla se hace recién cuando sale (`medallasDelPanel`): antes del primer premio la placa es la de un premio.
      panelRows.push({ row, fondo, lugar, bar, txt, medalla: m?.cont ?? null, numero: m?.num ?? null, h: rh, maxW, maxWm: m ? maxW - rh * 0.8 : maxW, barW, idx: -1 });
    }
    S.hud.addChild(panel);
  }

  /**
   * Un renglón de la placa a media luz. Con medallas en la rueda se apaga lo de adentro y el fondo queda opaco: con el
   * renglón entero transparente, la medalla de otro premio se veía a través del renglón de alguien que no ganó.
   */
  function mediaLuz(pr: PanelRow, apagado: boolean): void {
    const a = apagado ? 0.5 : 1;
    // Opaco solo con medallas en la rueda: antes de la primera marca, como con un premio.
    const opaco = conMarcas && (anteriores.length > 0 || premios.some((x) => x.dado));
    pr.row.alpha = opaco ? 1 : a;
    if (!conMarcas) return;
    const b = opaco ? a : 1;
    pr.bar.alpha = b;
    pr.txt.alpha = b;
    if (pr.medalla) pr.medalla.alpha = b;
  }

  /** Pone en la placa a las personas del gajo `g`, una por renglón. Quien ya ganó va a media luz, con su número. */
  function setPanel(g: number): void {
    if (!grupos) return;
    // Con varios premios y la rueda trabada, la gente de los gajos con flecha: quienes ganan, cada uno con el color del suyo.
    const ganan = g === DE_LOS_PREMIOS ? premios.filter((x) => x.gajo >= 0) : null;
    panelFor = g;
    lugarPintado = false;
    // En el celular la placa de muchos premios crece para arriba, sobre la rueda quieta: para abajo tapaba las caras.
    if (panel && v3 && G.alto) panel.y = ganan ? -Math.max(0, Math.ceil(ganan.length / 2) - 3) * panelPaso : 0;
    const miembros = ganan ? ganan.map((x) => x.persona) : (grupos[g] ?? []);
    panelRows.forEach((pr, i) => {
      const idx = miembros[i];
      pr.idx = idx ?? -1;
      pr.row.visible = idx !== undefined;
      mediaLuz(pr, idx !== undefined && V.plan.tomados.has(idx));
      pr.lugar.visible = false;
      pr.txt.style.fill = S.dark ? CREAM : INK;
      if (idx === undefined) return;
      pr.txt.scale.set(1);
      const mide = (s: string): number => {
        pr.txt.text = s;
        return pr.txt.width;
      };
      // La forma es una para toda la rueda, no para cada gajo: con una por gajo, la placa cambiaba de forma al pasar.
      const piso = Math.min(1, letraMinima(G.u) / Number(pr.txt.style.fontSize));
      nivelPanel ??= nivelDeTodos(formas, pr.maxW, mide, piso);
      // Uno larguísimo, en dos renglones si el alto del renglón da: acá no hay un emblema que lo separe de otro.
      const fs = Number(pr.txt.style.fontSize);
      pr.txt.style.lineHeight = fs * 0.98;
      const en = nombreEnCaja(formas[idx] as Formas, nivelPanel, pr.maxW, mide, piso, pr.h * 0.92 >= fs * 1.96 * piso ? 2 : 1);
      pr.txt.text = en.texto;
      pr.txt.scale.set(en.texto.includes("\n") ? Math.min(en.escala, (pr.h * 0.92) / (fs * 1.96)) : en.escala);
      pr.bar.clear().rect(0, 0, pr.barW, pr.h).fill(S.color(ganan ? personOf(ganan[i]?.gajo ?? 0) : g));
    });
  }

  /** El lugar del ganador: su renglón se enciende y los demás se apagan un poco. */
  function pintarLugar(): void {
    panelRows.forEach((pr) => {
      const gana = premios.some((x) => x.persona === pr.idx);
      pr.lugar.visible = gana;
      pr.txt.style.fill = gana ? INK : S.dark ? CREAM : INK;
      mediaLuz(pr, !(gana || pr.idx < 0));
    });
    lugarPintado = true;
  }

  /**
   * Los nombres al lado de la rueda, cuando en los gajos no entran: todos, cada uno con su color y su cara, que son los de sus
   * gajos. Debajo de la rueda en un celular parado; a un costado, o a los dos, en uno girado.
   */
  function armarLista(): void {
    lista = [];
    // En un celular girado va también si los nombres entran en los gajos: en la columna de siempre medían nueve píxeles.
    if (con3D || grupos || !(nombresAlLado || (chica() && G.col))) return;
    const { R, cx, cy, u } = G;
    const sw = S.sw(), piso = S.sh() - S.bottom() - 10 * u, techo = S.top() + 8 * u, m = 6 * u;
    const letra = letraMinima(u);
    const alto = letra * 1.3, hueco = 2 * u;
    const izquierda: Casilla = { x: m, y: techo, w: cx - R - 34 * u - m, h: piso - techo };
    const zonas: Casilla[] = G.alto
      ? [{ x: m, y: cy + R + 14 * u, w: sw - 2 * m, h: piso - cy - R - 14 * u }]
      : G.col ? [izquierda] : [izquierda, { ...izquierda, x: cx + R + 34 * u }];
    const casillas = casillasDeLista(n, zonas, alto, hueco, letra * 5.5);
    if (!casillas) return;
    const cara = alto * 0.74, x0 = 8 * u + cara + 4 * u;
    const prueba = S.text("", { fontSize: letra, fontWeight: "800" });
    const mide = (s: string): number => {
      prueba.text = s;
      return prueba.width;
    };
    const libre = (casillas[0] as Casilla).w - x0 - 3 * u;
    const nivel = nivelDeTodos(formas, libre, mide);
    casillas.forEach((z, i) => {
      const c = new Container();
      const sp = new Sprite(S.face(names[i] ?? ""));
      sp.width = sp.height = cara;
      sp.position.set(8 * u, (alto - cara) / 2);
      const tx = S.text(nombreEnCaja(formas[i] as Formas, nivel, libre, mide).texto, { fontSize: letra, fontWeight: "800", fill: S.dark ? CREAM : INK });
      tx.anchor.set(0, 0.5);
      tx.position.set(x0, alto / 2);
      c.addChild(
        new Graphics().rect(0, 0, z.w, alto).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 2 * u, color: INK }).rect(0, 0, 6 * u, alto).fill(S.color(i)),
        sp, tx,
      );
      c.position.set(z.x, z.y);
      S.hud.addChild(c);
      lista.push(c);
    });
    prueba.destroy();
  }

  function build(): void {
    G = geo();
    const { R, u } = G;
    const sw = S.sw(), sh = S.sh();
    for (const c of [S.bg, S.scene, S.hud]) c.removeChildren().forEach((x) => x.destroy({ children: true }));
    nombresAbajo = [];
    resalte = nombresDebajo = nombresEncima = null;
    sinNombresAbajo = false;

    S.bg.addChild(new Graphics().rect(0, 0, sw, sh).fill(S.dark ? 0x191226 : 0x241a3c));
    rays = new Graphics();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      rays.poly([0, 0, Math.cos(a - 0.1) * 1600 * u, Math.sin(a - 0.1) * 1600 * u, Math.cos(a + 0.1) * 1600 * u, Math.sin(a + 0.1) * 1600 * u]);
    }
    rays.fill({ color: YELLOW, alpha: 0.06 });
    S.scene.addChild(rays);

    // La rueda vive en el origen del mundo: la cámara decide dónde se ve.
    S.scene.addChild(new Graphics().circle(10 * u, 12 * u, R).fill(INK));
    wheel = new Container();
    ghosts = [0, 1].map(() => {
      const gc = discGraphics(R, u, false);
      gc.alpha = 0.3;
      S.scene.addChild(gc);
      return gc;
    });
    const disc = discGraphics(R, u, true);
    segG = disc.children.filter((c): c is Graphics => c instanceof Graphics);
    wheel.addChild(disc);
    // Sombra radial: sin esto, veinticuatro gajos planos son papilla.
    const shade = new Graphics();
    for (let i = 0; i < 6; i++) shade.circle(0, 0, R * 0.86 * (1 - i * 0.12)).fill({ color: 0x000000, alpha: 0.03 });
    wheel.addChild(shade);
    // El aro: un anillo, con el agujero cortado (en PixiJS 8 dos círculos
    // rellenos no hacen un anillo, hacen un disco que tapa los gajos).
    const rim = new Graphics().circle(0, 0, R).fill(S.dark ? 0x120d22 : 0x2b1f4a).circle(0, 0, R * 0.88).cut();
    rim.circle(0, 0, R).stroke({ width: 3 * u, color: INK }).circle(0, 0, R * 0.88).stroke({ width: 3 * u, color: INK });
    wheel.addChild(rim);
    stripes = new Graphics();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU;
      stripes.moveTo(Math.cos(a) * R * 0.88, Math.sin(a) * R * 0.88).lineTo(Math.cos(a) * R, Math.sin(a) * R);
    }
    stripes.stroke({ width: 2 * u, color: CREAM, alpha: 0.3 });
    wheel.addChild(stripes);
    // Los foquitos del aro, como en una rueda de feria (en Navidad, de colores y encima de la corona de ramas). Hasta el 7 de octubre
    // de 2026 eran los 64 dígitos del número del sorteo: en el primer plano del final
    // eran lo más grande después de la flecha, y durante el sorteo no va nada
    // técnico en pantalla. El número del sorteo se comprueba en la tarjeta de después.
    if (navidad) {
      const corona = adorno(1024, 1024, coronaDeRamas);
      if (corona) {
        corona.anchor.set(0.5);
        corona.width = corona.height = 2 * R;
        wheel.addChild(corona);
      }
    }
    bulbs = new Graphics();
    bulbKey = -1;
    wheel.addChild(bulbs);
    const pegs = new Graphics();
    const rr = R * 0.875;
    for (let j = 0; j < segs; j++) {
      const a = j * A - Math.PI / 2;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr, s = 8 * u;
      pegs.poly([x, y - s, x + s, y, x, y + s, x - s, y]).fill(YELLOW).stroke({ width: 2 * u, color: INK });
    }
    // El perno cero, con las tres barritas: marca la vuelta.
    pegs.rect(-9 * u, -rr - 22 * u, 18 * u, 16 * u).fill(INK)
      .rect(-7.5 * u, -rr - 20.5 * u, 15 * u, 4.3 * u).fill(0xd52b1e)
      .rect(-7.5 * u, -rr - 16.2 * u, 15 * u, 4.3 * u).fill(0xf9e300)
      .rect(-7.5 * u, -rr - 11.9 * u, 15 * u, 4.3 * u).fill(0x007a33);
    wheel.addChild(pegs);
    // Las medallas, sobre el aro del gajo donde paró la flecha: no tapan el nombre escrito en el gajo, que termina antes.
    medallas = [];
    capaMarca = conMarcas ? new Container() : null;
    if (capaMarca) {
      // El radio y el lugar de `wheel-corona.ts`: la corona encuadra la rueda con sus medallas enteras.
      const radio = radioDeMedalla(R, u);
      const enGajo = (capa: Container, seg: number, corrido: number, numero: number, persona: number, premio: Premio | null, alFinal: boolean): void => {
        const { cont: m, num } = medalla(numero, radio);
        const mid = seg * A - Math.PI / 2 + A / 2 + corrido;
        m.position.set(Math.cos(mid) * R * MEDALLA_EN, Math.sin(mid) * R * MEDALLA_EN);
        // Las cintas apuntan al centro; el número se endereza en cada cuadro (`pintarGajos`).
        m.rotation = mid + Math.PI / 2;
        m.visible = false;
        capa.addChild(m);
        medallas.push({ cont: m, num, persona, premio, alFinal, numero, r: radio });
      };
      // Quien ganó antes de este show, en el primero de sus gajos (o en el de su grupo), y cada premio con su flecha.
      const lista: [number, number, number, Premio | null, boolean][] = anteriores.map((p) => [grupos ? gajoDe(grupos, p) : p, numeroDe.get(p) ?? 1, p, null, false]);
      if (varios) for (const x of premios) if (x.gajo >= 0) lista.push([x.gajo, x.numero, x.persona, x, false]);
      // Quienes también nombra el cartel y no tuvieron flecha la reciben con él, nunca antes. Con grupos no entran una al lado de la otra.
      if (varios && !grupos) for (const x of premios.slice(0, cuantosSeNombran(winners.length))) if (x.gajo < 0) lista.push([x.persona, x.numero, x.persona, null, true]);
      // Con grupos, dos premios pueden caer en el mismo gajo: van uno al lado del otro, sin taparse.
      const cuantas = new Map<number, number>();
      for (const [seg] of lista) cuantas.set(seg, (cuantas.get(seg) ?? 0) + 1);
      const puestas = new Map<number, number>();
      for (const [seg, numero, persona, x, alFinal] of lista) {
        const i = puestas.get(seg) ?? 0;
        puestas.set(seg, i + 1);
        enGajo(x ? capaMarca : wheel, seg, (i - ((cuantas.get(seg) ?? 1) - 1) / 2) * 0.6 * A, numero, persona, x, alFinal);
      }
    }
    S.scene.addChild(wheel);

    hub = new Container();
    const rh = R * 0.2;
    hub.addChild(new Graphics().circle(0, 0, rh).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 4 * u, color: INK }));
    const sc = (rh * 1.25) / 26;
    const llama = new Graphics();
    const r = (rx: number, ry: number, rw: number, rh2: number): void => { llama.rect((rx - 11) * sc, (ry - 11) * sc, rw * sc, rh2 * sc); };
    r(2, 11, 16, 7); r(15, 3, 4, 10); r(14, 0, 8, 4); r(20, -2, 2, 3); r(0, 9, 3, 4);
    r(3, 18, 2.5, 6); r(8, 18, 2.5, 6); r(12.5, 18, 2.5, 6); r(16, 18, 2.5, 6);
    llama.fill(0xe93d9c);
    if (navidad) {
      for (const { color, cajas } of GORRO_DEL_CUBO) {
        for (const caja of cajas) r(...caja);
        llama.fill(color);
      }
      llama.y = BAJA_CON_GORRO * sc;
    }
    hub.addChild(llama);
    S.scene.addChild(hub);

    pointer = new Graphics().poly([-17 * u, 0, 17 * u, 0, 0, 34 * u]).fill(YELLOW).stroke({ width: 4 * u, color: INK });
    const post = new Graphics().rect(-6 * u, -R - 54 * u, 12 * u, 30 * u).fill(INK);
    S.scene.addChild(post, pointer);
    pointer.position.set(0, -R - 26 * u);
    punterosDeMas = reparto.corren.slice(1).map(() => {
      const giro = new Container();
      const punta = new Graphics().poly([-17 * u, 0, 17 * u, 0, 0, 34 * u]).fill(YELLOW).stroke({ width: 4 * u, color: INK });
      punta.position.set(0, -R - 26 * u);
      giro.addChild(punta);
      S.scene.addChild(giro);
      return giro;
    });
    if (capaMarca) S.scene.addChild(capaMarca);

    // La columna de nombres (o una placa grande), fija en la pantalla.
    rows = [];
    medallasFila = [];
    nombresFila = [];
    const k = u;
    armarLista();
    if (G.col && !lista.length) {
      const colW = G.cx - R - 90 * k;
      const cnt = Math.min(n, 9);
      const gap = 10 * k;
      const hgt = Math.min(64 * k, (sh * 0.72 - gap * cnt) / cnt);
      const y0 = G.cy - (cnt * (hgt + gap) - gap) / 2;
      let nivelColumna: Nivel | null = null;
      for (let i = 0; i < cnt; i++) {
        const row = new Container();
        const av = Math.min(hgt * 0.62, 44 * k);
        const bgr = new Graphics().rect(5 * k, 5 * k, colW, hgt).fill(INK).rect(0, 0, colW, hgt).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 3 * k, color: INK });
        const bar = new Graphics().rect(0, 0, 10 * k, hgt).fill(S.color(i));
        const sp = new Sprite(S.face(names[i] ?? ""));
        sp.width = sp.height = av;
        sp.position.set(36 * k, (hgt - av) / 2);
        const nm = S.text(corto(i), { fontSize: Math.min(26 * k, hgt * 0.36), fontWeight: "800", fill: S.dark ? CREAM : INK });
        nm.anchor.set(0, 0.5);
        nm.position.set(36 * k + av + 12 * k, hgt / 2);
        // Con la medalla de quien ganó, el nombre deja lugar a la derecha, pero recién cuando la medalla sale (`draw`):
        // `numeroDe` ya trae a quienes ganan los premios que siguen, y una fila más angosta antes de su marca los delataba.
        const numero = conMarcas ? numeroDe.get(i) : undefined;
        const maxW = colW - (36 * k + av + 26 * k);
        const mide = (s: string): number => {
          nm.text = s;
          return nm.width;
        };
        // Todas las filas con la misma forma: la que le entra al nombre típico de la columna sin bajar de la letra de la regla.
        const piso = Math.min(1, letraMinima(k) / Number(nm.style.fontSize));
        nivelColumna ??= nivelDeTodos(formas, maxW, mide, piso);
        const en = nombreEnCaja(formas[i] as Formas, nivelColumna, maxW, mide, piso);
        nm.text = en.texto;
        const ancho = nm.width;
        nm.scale.set(en.escala);
        row.addChild(bgr, bar, sp, nm);
        if (numero !== undefined) {
          const m = medalla(numero, hgt * 0.24).cont;
          m.position.set(colW - hgt * 0.42, hgt * 0.4);
          m.visible = false;
          row.addChild(m);
          medallasFila[i] = m;
          nombresFila[i] = { nm, ancho, maxW, maxWm: maxW - hgt * 0.75 };
        } else {
          medallasFila[i] = null;
          nombresFila[i] = null;
        }
        row.position.set(40 * k, y0 + i * (hgt + gap));
        S.hud.addChild(row);
        rows.push(row);
      }
    }
    // La placa del nombre que pasa bajo la flecha sale recién a paso de hombre,
    // y para entonces la cámara está encima de la flecha y la rueda llena la
    // pantalla: a media altura tapaba gajos de cualquier lado, y en el celular
    // el mismo gajo de la flecha (lo encontró el crítico de juegos, 16 de
    // octubre de 2026). Va arriba, donde con la cámara encima de la flecha
    // solo hay cielo: en pantalla ancha, a la izquierda de la flecha; si ahí no
    // entra (en el celular), centrada encima del poste, y la cámara baja lo que
    // haga falta para que el poste arranque debajo (ver `underPlate`).
    bigPlate = new Container();
    const ph = (G.alto ? 92 : 96) * k;
    // Lo que queda a la izquierda de la flecha con la cámara encima: la flecha
    // mide 17 de medio ancho, crece un 30% en el golpe de la traba y se ve
    // agrandada por el acercamiento.
    const side = sw / 2 - 40 * k - 17 * k * 1.3 * closeZoom() - 20 * k;
    const mid = G.alto || side < 240 * k;
    const pw = mid ? Math.min(sw - 32 * k, 520 * k) : Math.min(520 * k, side);
    bigBar = new Graphics();
    bigPlate.addChild(conMundo() ? placaDelShow(new Graphics(), 0, 0, pw, ph, 18 * k, 2 * k) : new Graphics().rect(6 * k, 6 * k, pw, ph).fill(INK).rect(0, 0, pw, ph).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 4 * k, color: YELLOW }), bigBar);
    bigAv = new Sprite(S.face(names[0] ?? ""));
    bigAv.width = bigAv.height = 56 * k;
    bigAv.position.set(38 * k, (ph - 56 * k) / 2);
    bigName = S.text("", { fontSize: 30 * k, fontWeight: "900", fill: S.dark ? CREAM : INK });
    bigName.anchor.set(0, 0.5);
    bigName.position.set(38 * k + 68 * k, ph / 2);
    bigPlate.addChild(bigAv, bigName);
    // La insignia de cada premio («Premio 2 de 3»), debajo del nombre: armada acá, antes de que la sala mire.
    insignias = new Map();
    insigniaPuesta = 0;
    if (conMarcas) {
      const letra = Math.max(LEGIBLE.secPx, Math.min(ph * 0.26, 24 * k));
      // De cuántos premios: los del show, o en un Siguiente premio, los del sorteo entero.
      const total = Math.max(varios ? winners.length : 1, siguiente?.total ?? 0, ...numeroDe.values());
      for (const numero of new Set(numeroDe.values())) {
        const c = new Container();
        const tx = S.text(T[getLang()].cSapTally(numero, total), { fontSize: letra, fontWeight: "900", fill: INK });
        tx.anchor.set(0, 0.5);
        tx.position.set(10 * k, 0);
        const fondo = new Graphics().roundRect(0, -letra * 0.68, tx.width + 20 * k, letra * 1.36, letra * 0.4).fill(YELLOW).stroke({ width: 2.5 * k, color: INK });
        c.addChild(fondo, tx);
        c.position.set(38 * k + 68 * k, ph * 0.74);
        c.visible = false;
        bigPlate.addChild(c);
        insignias.set(numero, c);
      }
    }
    bigPlate.position.set(mid ? (sw - pw) / 2 : 40 * k, S.top() + 8 * k);
    // Con grupos, la placa grande no sale: la reemplaza la de los renglones, que
    // va a un costado y no tapa la rueda, así que la cámara no le pone límite.
    if (!grupos) plateBox = { x: bigPlate.x, y: bigPlate.y, w: pw, h: ph, mid };
    bigPlate.visible = !con3D && rows.length + lista.length === 0 && !grupos;
    S.hud.addChild(bigPlate);
    buildPanel();
    if (v3) apagar2D();
    refrescarGajos();
  }
  /** Con el 3D, el fondo, la rueda y la flecha del 2D se apagan (el 3D los dibuja); quedan las placas y el cartel. */
  function apagar2D(): void {
    S.bg.visible = false;
    for (const c of S.scene.children) c.visible = false;
  }
  /**
   * El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): el fondo, la rueda y la flecha del 2D vuelven en el mismo show. Ya
   * están al día, porque el 2D nunca dejó de moverlos: solo estaban apagados.
   */
  function volverA2D(): void {
    v3 = null;
    con3D = false;
    etiquetas?.destruir();
    etiquetas = null;
    // La disposición del 2D es otra: con la lista al lado de la rueda.
    build();
    S.bg.visible = true;
    for (const c of S.scene.children) c.visible = true;
  }
  /** Lo que el 3D pinta en el disco: el color de cada gajo, el nombre que el 2D escribió en él y de quién es su cara. */
  let gajos3D: GajoEntrada[] = [];
  const segNombre = (j: number): string => {
    const x = segNames[j];
    return x instanceof Text ? x.text : "";
  };
  let version3D = 0;
  function refrescarGajos(): void {
    gajos3D = Array.from({ length: segs }, (_, j) => ({ color: S.color(personOf(j)), nombre: segNombre(j), ...(segCara[j] ? { cara: segCara[j] } : {}), ...(grupos ? { caras: (grupos[j] ?? []).slice(0, 2).map((i) => names[i] ?? "") } : {}) }));
    version3D++;
  }
  /** Con marcas y el 3D: cómo dejó `pintarGajos` cada gajo en este cuadro, lo que el 3D pinta. */
  const gajosMarcados: GajoMarcado[] = Array.from({ length: segs }, () => ({ afuera: 0, alfa: 1 }));
  let v3: VistaRueda3D | null = null;
  build();
  v3 = enchufar3D(S, tres, volverA2D) as VistaRueda3D | null;
  if (!v3 && con3D) {
    con3D = false;
    build();
  }
  if (v3) {
    apagar2D();
    etiquetas = new CartelitosDeLaRuleta(S);
    S.onCleanup(() => etiquetas?.destruir());
    // Los nombres del 3D van pintados en el disco: la vista los mide y el estadio los cuenta (`?auditar=identidad`). Si el
    // show volvió al 2D no hay vista ni nombres que contar: los del 2D son textos y el estadio los ve solo.
    S.nombresDibujados(() => v3?.nombresLegibles() ?? []);
  }
  // En el 3D la ciudad acaba de encenderse: ni capa oscura, ni rayos, ni papelitos, y un destello apenas.
  const crown = S.crown(names, winners, false, undefined, v3 ? { sinPenumbra: true, sinPapelitos: true, destello: 0.2, renglonesJuntos: varios } : {});
  S.onResize(build);

  /** El mundo se mira de modo que la rueda quede donde manda la disposición. */
  const restView = (): { x: number; y: number } => ({ x: S.sw() / 2 - G.cx, y: S.sh() / 2 - G.cy });
  // En el 3D arranca en la toma general, apenas más abierta: se ve a toda la gente desde el primer cuadro.
  if (v3) cam.cut(restView().x, restView().y, ENTRA_EN);
  else cam.cut(0, 0, 1.9);

  /* ============================================================ estado */
  let tAll = 0, tHold = 0;
  /** Los segundos reales por segundo de juego, tomados una vez al primer cuadro: con varios premios, los tinkazos van en reales. */
  let f = 0;
  /** Cuándo es cada tinkazo y cuándo sale la corona, en la hora del juego. */
  let horas = horasDeLaRuleta(winners.length, flechas, 1);
  let tCorona = horas.corona;
  const arrancarReloj = (): void => {
    if (f) return;
    f = paceFactor();
    horas = horasDeLaRuleta(winners.length, flechas, f);
    tCorona = horas.corona;
    premios.forEach((x, k) => (x.tinkazo = horas.de(k)));
  };
  // El momento decisivo (`decisivo.ts`): el último tramo, cuando la rueda se arrastra hasta trabarse. Antes gira entera y
  // lo que le falta recorrer sale de la semilla: no se ve dónde para. Con varios premios es el mismo momento: ahí las flechas
  // de más empiezan a correr hasta su lugar.
  S.decisivoEn(() => tAll, momentoDecisivo(T_CREEP), finalDeLaRuleta(primero));
  // Cuando la rueda se traba, no cuando sale el cartel.
  S.coronaEn?.(() => Math.min(tCorona, primero.tiempos.lock));
  let rot = -primero.startSeg * A;
  let buildTick = 0;
  let cur = personOf(Math.floor(primero.startSeg));
  let flash = 0, bump = 0, didCrown = false, didViento = false;
  /**
   * La corona, para la cámara (`wheel-corona.ts`): la hora del cuadro del cartel (ese cuadro queda como siempre), el golpe
   * tal como se le pidió a la cámara (para saber cuánto acerca en el cuadro que viene) y el borde del cartel del cuadro
   * anterior, para saber hacia dónde va mientras rebota.
   */
  let coronaEn = Infinity;
  let golpeCorona: Golpe | null = null;
  let cartelAntes: number | null = null;
  /** Los sonidos que suenan un poco después: se cancelan al cerrar el estadio. */
  const pendientes: ReturnType<typeof setTimeout>[] = [];
  const luego = (fn: () => void, ms: number): void => {
    pendientes.push(setTimeout(fn, ms));
  };
  S.onCleanup(() => pendientes.forEach((x) => clearTimeout(x)));
  // `?auditar=nino`: la prueba del niño (`scripts/audit-nino.mjs`) lee del plan quién va adelante, hacia dónde, cuánto falta y qué pasó. Solo lee.
  exponerNino({
    forma: "rueda",
    duracion: horasDeLaRuleta(winners.length, flechas, paceFactor()).corona,
    t: () => tAll,
    verdad: () => {
      const plan = { n, segs, grupos, startSeg: primero.startSeg, mov: primero.mov, ganador: winnerIdx, falsa: primero.falsa };
      const r = varios
        ? respuestasDeVarios(plan, { corren: (t) => flechasA(reparto, segs, t, T_CREEP), premios: premios.filter((x) => x.gajo >= 0), corona: tCorona }, tAll)
        : respuestasRuleta(plan, tAll);
      // En qué parte de la pantalla cae el gajo que está bajo la flecha: lo decide la cámara, que el plan no conoce.
      const p = S.scene.toGlobal({ x: 0, y: -G.R * 0.78 });
      return { ...r, adelante: { ...r.adelante, lugar: lugarDe(p.x, p.y, S.sw(), S.sh()) } };
    },
  });

  const segUnder = (): number => Math.floor((((-rot / A) % segs) + segs) % segs) % segs;
  /**
   * La lengüeta es un resorte amortiguado. El clavo que pasa la empuja hasta
   * donde la dobla (`flapper`); cuando la suelta, vuelve sola, se pasa un poco
   * para el otro lado y tiembla, como la de una ruleta de feria. Hasta el 29 de
   * septiembre de 2026 seguía al clavo sin física y se enderezaba de golpe.
   * Corre a paso fijo de 1/240 s, así la misma ronda tiembla igual.
   */
  let flapA = 0, flapV = 0, flapAcc = 0;
  function flapStep(dt: number, w: number): void {
    const h = 1 / 240;
    flapAcc += dt;
    while (flapAcc >= h) {
      flapAcc -= h;
      flapV += (-900 * flapA - 11 * flapV) * h;
      flapA += flapV * h;
    }
    const contact = flapper(w);
    if (flapA < contact) {
      flapV = Math.max(flapV, dt > 0 ? (contact - flapA) / dt : 0);
      flapA = contact;
    }
  }
  function flapper(w: number): number {
    const s = (((-rot / A) % segs) + segs) % segs;
    const frac = s - Math.floor(s);
    const bend = Math.max(0, Math.min(1, 1 - (Math.min(frac, 1 - frac) * 2) / 0.22));
    return 0.42 * Math.max(bend, Math.max(0, Math.min(0.75, w / 24)));
  }

  skipFn = (): void => {
    if (didCrown) return;
    arrancarReloj();
    // A la corona con todos: las medallas puestas sin sonido y la rueda donde para.
    for (const x of premios) x.dado = true;
    V.didLock = V.saidPeg = V.saidLast = V.dijoQueParo = true;
    if (tAll < T_TINC) horas = { ...horas, salto: true };
    // El viento del apagón ya no viene al caso: si no, arrancaba encima de la fanfarria.
    didViento = true;
    tAll = tCorona;
    rot = -(primero.startSeg + primero.mov.total) * A;
    crowned();
  };
  /** Aplica un beat de cámara de la agenda pura (wheel-beats.ts): una sola sacudida, en la coronación. */
  function camBeat(reason: BeatReason): void {
    const b = beatFor(V.plan.falsa, reason);
    if (!b) return;
    if (b.kind === "shake") cam.shake(b.strength * G.u);
    else if (b.kind === "punch" || b.kind === "push") cam.punch(b.strength);
  }
  /** La caja del relator, medida de verdad: una frase larga la hace crecer hacia arriba. */
  const relator = document.getElementById("commentary");
  /**
   * Dónde va la rueda en la corona, en la pantalla: debajo del cartel, encima de la caja del relator y lejos de los
   * costados. Abajo cuenta la franja del relator o, si la frase de la corona la hizo crecer más que ella, su borde de
   * arriba de verdad (`offsetTop`, sin el acercamiento con que entra cada frase): en un celular, con tres nombres, la
   * línea de la corona va en tres renglones y la caja sube casi 30 px sobre la franja.
   */
  const zonaCorona = (): Zona => {
    const techo = relator?.textContent ? relator.offsetTop - 4 : Infinity;
    return { ...zonaDelGajo(), y1: Math.min(S.sh() - S.bottom() - 10 * G.u, techo) };
  };
  /**
   * Dónde queda el gajo de la flecha desde el golpe hasta que la cámara llega: la zona de siempre, con la franja del
   * relator abajo. En el cuadro del cartel la cámara todavía está en el primer plano de la flecha y lo que cambia la guardia
   * entra de una vez: con el techo de verdad de una frase de dos renglones, ese cuadro saltaba más que antes (de 26,8 a
   * 38 % en 1440x900 con la columna de nombres, comprobación del issue 507). El techo de verdad entra por la toma, que la
   * cámara suaviza, y por la guardia de la rueda entera.
   */
  const zonaDelGajo = (): Zona => {
    const u = G.u;
    return { x0: 8 * u, y0: S.placaBajo(winners.length) + 12 * u, x1: S.sw() - 8 * u, y1: S.sh() - S.bottom() - 10 * u };
  };
  function crowned(): void {
    if (didCrown) return;
    didCrown = true;
    coronaEn = tAll;
    cur = V.plan.unidad;
    S.say(T[getLang()].cWheelWin(winnersLabel(names, winners), winners.length > 1), 1);
    fanfare();
    luego(() => beep(note(17), 0.12, "triangle", 0.045), 520);
    luego(() => beep(note(19), 0.12, "triangle", 0.035), 700);
    // En un celular la rueda entera ya llena la pantalla y el golpe de 0,3 llegaba a 1,4 veces el plano general (se pide
    // 1,6): sube a 0,55. Entra como siempre, pero se sostiene y vuelve en segundos reales (`wheel-corona.ts`): en la hora
    // del juego, que con el ritmo normal corre a la mitad de la real, duraba casi todo el cartel y la caja del relator
    // tapaba la parte de abajo de la rueda (issue 507). El gajo ganador, debajo de la flecha, queda entero debajo del
    // cartel y encima del relator con cualquier acercamiento: la cámara se corre lo justo (nunca antes del golpe:
    // protegerlo antes lo delataría).
    const golpe = golpeDeLaCorona(f || paceFactor());
    // En el 3D cae hacia la cara de quien ganó (`caerEnSuCara`).
    const amt = v3 ? GOLPE_3D : G.alto ? 0.55 : 0.3;
    const t0 = cam.golpe(amt, golpe.sosten, golpe.vuelta);
    golpeCorona = { t0, amt, hold: golpe.sosten, vuelta: golpe.vuelta };
    S.mark("golpe", t0.toFixed(3));
    if (!v3) cam.proteger(gajoDeLaFlecha(G.R), zonaDelGajo());
    camBeat("crown");
  }
  /**
   * El tinkazo de un premio: su foquito se prende y la ciudad con él. El último, que es el del primer lugar, suena siempre igual, y los
   * de antes, más graves. Con dos o tres premios el relator dice de quién es cada uno. Sin corona, golpe ni sacudida: eso sale una sola
   * vez, al final.
   */
  function darTinkazos(): void {
    const ahora = premios.filter((x) => !x.dado && tAll >= x.tinkazo);
    if (!ahora.length) return;
    for (const x of ahora) x.dado = true;
    const turno = horas.tinkazos.findIndex((h) => h >= (ahora[0] as Premio).tinkazo - 1e-6), faltan = horas.tinkazos.length - 1 - Math.max(0, turno);
    beep(note(Math.max(8, 20 - 2 * faltan)), 0.12, "triangle", 0.03);
    if (!varios) return;
    for (const x of ahora) S.mark("lugar", String(x.numero));
    if (winners.length <= 3) S.say(T[getLang()].cWheelPremio((ahora[0] as Premio).numero, names[(ahora[0] as Premio).persona] ?? ""), 0.86);
    // Con más, no se nombran de a uno: que no quede escrito que la rueda sigue cuando ya paró.
    else if (turno <= 0) S.say(t("cWheelStays"), 0.86);
  }

  function tickAudio(w: number): void {
    const hl = tAll;
    const ti = V.ti;
    const motor = 16;
    if (hl >= ti.spin && hl < ti.brake) {
      const lap = Math.floor(V.plan.mov.pos(hl) / segs);
      if (lap !== V.lastLap) {
        V.lastLap = lap;
        beep(note(15), 0.05, "sine", 0.03);
      }
    }
    if (hl >= ti.spin && w > motor) {
      const hum = Math.floor(hl / 0.3);
      if (hum !== V.lastHum) {
        V.lastHum = hum;
        beepFor(note(Math.round((w / W0) * 4)), 0.36, "sawtooth", 0.026);
      }
      return;
    }
    if (w > motor || w <= 0) return;
    const s = Math.floor((((-rot / A) % segs) + segs) % segs);
    if (s === V.lastClick) return;
    V.lastClick = s;
    // Los últimos clics son los que deciden: en cada gajo que pasa cuando la rueda
    // casi para, la flecha da un golpecito.
    if (w < 3) bump = Math.max(bump, 0.1 + 0.08 * (1 - w / 3));
    if (n <= 4) {
      beep(note([5, 8, 10, 12][personOf(s)] ?? 5), 0.05, "triangle", 0.03);
      return;
    }
    // Tic y tac, y cada vez más fuerte a medida que frena: eran ochenta clics
    // idénticos, y los últimos, que son los que deciden, pesaban lo mismo.
    beep(note(s % 2 ? 7 : 8), 0.03, "square", 0.034 + 0.016 * (1 - w / motor));
  }

  /** Lo que dice el relator, a su hora. */
  function frases(): [number, () => void][] {
    return [
      [0.05, () => S.say(t("cWheelBuild"), 0.1)],
      [0.7, () => S.say(grupos ? T[getLang()].cWheelGroups() : T[getLang()].cWheelSplit(), 0.15)],
      // En un Siguiente premio, al cargar se anuncia su premio.
      [T_WIND, () => S.say(siguiente ? T[getLang()].cSapNext(premios[0]?.numero ?? siguiente.lugar, siguiente.total ?? siguiente.lugar) : t("cWheelCharge"), 0.3)],
      [T_SPIN, () => S.say(t("cWheelGo"), 0.45)],
      [3.4, () => S.say(t("cWheelFast"), 0.5)],
      [5.6, () => S.say(t("cWheelSlow"), 0.62)],
      // Mientras frena eran diez segundos con la misma línea, y la música se
      // enfriaba justo antes del final.
      [7.8, () => S.say(t("cWheelTick"), 0.7)],
      // El último tramo: desde acá la rueda se arrastra hasta trabarse. Es el
      // momento que decide para el auditor de delatores. Antes no se nombra a
      // nadie, y lo que le falta recorrer sale de la semilla.
      [
        T_CREEP,
        () => {
          S.say(t("cWheelLast"), 0.8);
          // El gajo de este momento no se nombra: se nombran los que entran después.
          V.namedCur = cur;
        },
      ],
      // Sin parada falsa, después de trabarse la rueda se arrastra hasta el
      // final: a veces se queda en el último nombrado y a veces pasa al otro.
      ...(primero.falsa ? [] : ([[T_SETTLE, () => S.say(t("cWheelWhere"), 0.96)]] as [number, () => void][])),
    ];
  }

  function sayIfDue(w: number): void {
    // Al saltar, la hora pasa directo al cartel: lo que quedaba por decir no
    // se dice encima del ganador.
    if (didCrown) return;
    const hl = tAll;
    const ti = V.ti;
    const cues = frases();
    for (let i = V.saidUpTo + 1; i < cues.length; i++) {
      const cue = cues[i] as [number, () => void];
      if (hl < cue[0]) break;
      V.saidUpTo = i;
      cue[1]();
    }
    // El nombre se dice cuando el puntero cambia de gajo y el gajo va a durar lo
    // bastante para que se lea (0,4 s: `w` va en gajos por segundo). Antes se
    // decía cada 0,45 s desde los 4,5 gajos por segundo, y la línea nombraba
    // un gajo que la flecha ya había pasado, con la placa mostrando otro. Se
    // nombra hasta que se traba: después la rueda a veces se queda en el
    // último nombrado y a veces avanza al siguiente. Quien ya ganó pasa bajo la
    // flecha pero no se nombra.
    // Cuándo se nombra sale de `wheel-beats.ts` (`sePuedeNombrar`), lo mismo que mide la prueba de delatores del plan. Con varios
    // premios hay más de una flecha: en el último tramo no se nombra a nadie.
    if (sePuedeNombrar(ti, hl, w) && cur !== V.namedCur) {
      V.namedCur = cur;
      if (!varios && !tomadaUnidad(cur)) S.say(T[getLang()].cWheelOn(etiqueta(cur)), 0.55);
    }
    if (hl >= ti.hold && !V.saidPeg) {
      V.saidPeg = true;
      V.ultimaLinea = hl;
      S.say(V.plan.falsa && !varios ? T[getLang()].cWheelFalse(etiqueta(cur)) : t("cWheelPeg"), 0.9);
      cam.punch(0.06);
      // La parada falsa tiene que sonar a parada: un clac como el de la traba,
      // más chico. Hasta el 7 de octubre de 2026 eran 2,7 s sin ningún efecto.
      if (V.plan.falsa) {
        beep(note(5), 0.07, "square", 0.05);
        beep(note(0), 0.25, "sine", 0.06);
      }
    }
    // La parada falsa se resuelve: se destraba y avanza uno o dos gajos, o se
    // queda en el nombrado. Hasta el 21 de octubre de 2026 avanzaba siempre
    // uno, y el nombrado no ganaba nunca. A la hora en que se destraba según el
    // plan, con el movimiento: con quien ya ganó, antes de la de siempre si lo
    // que se ve desde el señuelo lo pide, la misma se quede o avance. La parada
    // más corta (`paradaMinima` en wheel-motion.ts) deja siempre `lineaTrasElAmague`
    // después de la línea de la parada; el máximo de acá es solo un resguardo.
    const sueltaDesde = V.plan.tomados.size ? Math.max(V.plan.mov.destraba, V.ultimaLinea + lineaTrasElAmague(ti)) : V.plan.mov.destraba;
    if (V.plan.falsa && V.saidPeg && hl >= sueltaDesde && !V.saidLast) {
      V.saidLast = true;
      if (V.plan.mov.seQueda) {
        S.say(t("cWheelStays"), 0.95);
        beep(note(0), 0.18, "sine", 0.07);
        luego(() => beep(note(5), 0.1, "triangle", 0.045), 90);
      } else {
        S.say(t("cWheelMoved"), 0.95);
        beep(note(3), 0.08, "square", 0.06);
        luego(() => beep(note(10), 0.12, "triangle", 0.05), 60);
      }
      camBeat("tease");
    }
    // Trabada la rueda, que no quede escrito que sigue ni la pregunta de dónde para.
    if (!varios && hl >= ti.lock && !V.dijoQueParo) {
      V.dijoQueParo = true;
      if (!(V.plan.falsa && V.plan.mov.seQueda && V.saidLast)) S.say(t("cWheelStays"), 0.96);
    }
  }

  /**
   * Lo más arriba que puede mirar la cámara con ese acercamiento y la flecha
   * en el medio, sin que la rueda quede debajo de la placa del nombre. Con la
   * placa a un costado cuenta el aro a la altura de su borde de adentro; con la
   * placa centrada, el poste de la flecha, que es lo más alto. Con un 6% más
   * de acercamiento, por los golpes de zoom del final.
   */
  function underPlate(zoom: number): number {
    const z = zoom * 1.06;
    const u = G.u;
    const below = plateBox.y + plateBox.h + 12 * u - S.sh() / 2;
    if (plateBox.mid) return -G.R - 54 * u - below / z;
    const dx = plateBox.x + plateBox.w - S.sw() / 2;
    const r = z * G.R;
    if (Math.abs(dx) >= r) return Infinity;
    return -(Math.sqrt(r * r - dx * dx) + below) / z;
  }

  /**
   * Dónde mirar para que la rueda entre entera entre dos rayas de la pantalla,
   * `yTop` arriba y `yBot` abajo, centrada entre las dos, sin salirse por los
   * costados y sin acercarse más de `zMax`. `conPoste`: con la flecha y su
   * poste, que van encima del aro. Devuelve el punto del mundo que va al centro
   * de la pantalla y el acercamiento, como los pide `cam.lookAt`.
   */
  function enCaja(yTop: number, yBot: number, zMax: number, conPoste: boolean): { x: number; y: number; z: number } {
    return wheelInBox({ ...G, sw: S.sw(), sh: S.sh() }, yTop, yBot, zMax, conPoste);
  }

  // La pantalla baja apaisada conserva las tomas anteriores hasta coronar.
  const finalApaisado = (): boolean => !G.alto && S.sh() < 500 && tAll >= tCorona;

  /** Solo el gajo donde aterrizó la flecha en el giro en curso y la flecha física, sin aro ni halo. */
  const selectedBody = (world: boolean) => wheelSelectedBody(segG[V.plan.winSeg]!, pointer, world ? S.scene : undefined);

  /** La cámara: pegada al cubo al armar, abierta al girar, encima del puntero al frenar. `dt` es el paso de este cuadro. */
  function direct(dt: number): void {
    const rest = restView();
    const R = G.R;
    const u = G.u;
    const ptr = { x: 0, y: -R * 0.78 };
    const cajaArriba = S.sh() - S.bottom() - 10 * u;
    const ti = V.ti;
    const hl = tAll;
    // En el celular, cuando frena, la rueda entera entre lo de arriba (la placa
    // del nombre, o la barra si los nombres van en la placa de los grupos) y lo
    // de abajo (la caja del relator, o la placa de los grupos). Acercada sobre la
    // flecha se cortaba por los costados y por abajo, y la caja le tapaba la
    // parte de abajo (revisión visual, 21 de octubre de 2026). En la pantalla
    // ancha el acercamiento sigue cortando la rueda a propósito.
    const celu = G.alto
      ? enCaja(grupos ? S.top() + 8 * u : plateBox.y + plateBox.h + 12 * u, grupos ? panelTop - 10 * u : cajaArriba, closeZoom(), true)
      : null;
    if (v3 && tAll < tCorona && hl >= ti.brake) {
      dirigir3D(hl, ti);
    } else if (tAll >= tCorona && caerEnSuCara()) {
      // La cámara del golpe, en el 3D.
    } else if (tAll >= tCorona) {
      if (finalApaisado()) {
        // En la pantalla baja apaisada, el gajo elegido y la flecha de cerca (`wheel-zoom-final.ts`).
        const body = v3 ? ((cuadro3D && v3.cuerpoDelGanador(cuadro3D, V.plan.winSeg)) ?? gajoDeLaFlecha(R)) : selectedBody(true);
        const safe = { x0: 8 * u, y0: S.placaBajo(winners.length) + 10 * u, x1: S.sw() - 8 * u, y1: cajaArriba };
        const c = wheelFinalView({ ...G, sw: S.sw(), sh: S.sh() }, G.alto, body, safe);
        cam.proteger(body, safe);
        cam.lookAt(c.x, c.y, c.z, 6);
      } else {
        // Con el ganador, la rueda entera entre el cartel, que sale arriba al centro, y la caja del relator: el gajo
        // ganador queda arriba, bajo la flecha, y no lo tapa el cartel. Antes bajaba un 17 % de la pantalla y la caja le
        // tapaba la parte de abajo (revisión visual, 21 de octubre de 2026). Llega en un segundo real, porque el cartel
        // dura tres (`wheel-corona.ts`): hasta el 13 de diciembre de 2026 iba en la hora del juego, que con el ritmo
        // normal corre a la mitad de la real, y con varios premios la caja tapaba la medalla de alguno casi todo el
        // cartel (issue 507). Desde que llega, la rueda entera, con el aro y las medallas, queda protegida en esa zona:
        // ni el sacudón la mete debajo del cartel o de la caja. Pasado el cuadro del cartel, la escena nunca se aleja más
        // rápido que `ALEJA_MAX`: llega igual antes del segundo, sin tirones.
        const fr = f || paceFactor();
        const real = (tAll - tCorona) * fr;
        const zona = zonaCorona();
        const c = tomaDeLaCorona({ ...G, sw: S.sw(), sh: S.sh() }, cajaDeLaRueda(R, u, true, conMarcas), zona, G.alto ? 0.96 : 0.84);
        const escala = S.scene.scale.x;
        let ritmoCam = ritmoDeLaCorona(real, fr);
        if (tAll > coronaEn) ritmoCam = ritmoSinSaltos(ritmoCam, cam.zoom, c.z, escala, golpeCorona ? zoomDeEmocion(cam.tiempo + dt, null, golpeCorona) : 0, dt, fr);
        cam.lookAt(c.x, c.y, c.z, ritmoCam);
        // Hasta que llega, el gajo de la flecha en su zona de siempre, y debajo del cartel de verdad mientras rebota.
        const cartel = S.cartelBajo();
        const borde = cartelQueViene(cartelAntes, cartel, 8 * u);
        cartelAntes = cartel;
        if (real >= LLEGA_S) cam.proteger(cajaDeLaRueda(R, u, false, conMarcas), zona);
        else {
          const gajo = zonaDelGajo();
          cam.proteger(gajoDeLaFlecha(R), { ...gajo, y0: Math.max(gajo.y0, techoDelRebote(borde, escala, R, 2 * u)) });
        }
      }
    } else if (hl < ti.wind) {
      const p = hl / ti.wind;
      if (v3) cam.lookAt(rest.x, rest.y, ENTRA_EN + (1 - ENTRA_EN) * p, 3);
      else cam.lookAt(rest.x * p, rest.y * p, 1.9 - 0.9 * p, 3);
    } else if (hl < ti.brake) {
      cam.lookAt(rest.x, rest.y, 1, 2.5, -0.02 * Math.sin(tAll * 1.3));
    } else if (hl < ti.creep) {
      const p = (hl - ti.brake) / (ti.creep - ti.brake);
      const e = p * p;
      if (celu) cam.lookAt(rest.x + (celu.x - rest.x) * e, rest.y + (celu.y - rest.y) * e, 1 + (celu.z - 1) * e, 2);
      else cam.lookAt(rest.x * (1 - e) + ptr.x * e * 0.6, rest.y * (1 - e) + ptr.y * e * 0.6, 1 + 0.45 * e, 2);
    } else if (celu) {
      cam.lookAt(celu.x, celu.y, celu.z, 3.5);
    } else {
      const close = closeZoom();
      const z = hl >= ti.hold ? close : 1.6 + (close - 1.6) * ((hl - ti.creep) / (ti.hold - ti.creep));
      cam.lookAt(ptr.x, Math.min(ptr.y, underPlate(z)), z, 3.5);
    }
  }

  /**
   * La cámara del 3D desde que la rueda frena. En una pantalla ancha se acerca apenas y sube la mirada, para que se vea la gente que la
   * luz visita. En una parada, la toma general, donde entran la rueda y todos. Con el tinkazo se abre: se está prendiendo la ciudad.
   */
  function dirigir3D(hl: number, ti: Readonly<TiemposGiro>): void {
    const rest = restView(), k = G.alto ? 0 : Math.max(0, Math.min(1, (hl - ti.brake) / (ti.creep - ti.brake))) ** 2;
    if (hl >= T_TINC) cam.lookAt(rest.x, rest.y, 1, 9);
    else cam.lookAt(rest.x * (1 - k), rest.y + (-MIRA_ARRIBA * G.R - rest.y) * k, 1 + (ACERCA - 1) * k, 3);
  }

  /** Cuánto dura la caída hacia la cara de quien ganó, en segundos reales. */
  const EN_SU_CARA_S = 0.75;
  /**
   * El golpe en el 3D: la cámara cae hacia la cara de quien ganó, con su foquito en alto, y después se abre a la toma general. En una
   * pantalla baja apaisada se queda con esa persona: ahí el cartel y el relator dejan una franja. Dice si se encargó de la cámara.
   */
  function caerEnSuCara(): boolean {
    const p = v3?.pantallaDe(winnerIdx), z = S.scene.scale.x;
    if (!v3 || !p || !(z > 0)) return false;
    const real = (tAll - tCorona) * (f || paceFactor()), rest = restView(), sh = S.sh(), zona = zonaDelGajo();
    if (real >= EN_SU_CARA_S && !finalApaisado()) {
      // La toma general, con todos: en una pantalla ancha, un poco más abierta, para que se vea la ciudad.
      const c = G.alto ? { ...rest, z: 1 } : tomaDeLaCorona({ ...G, sw: S.sw(), sh }, cajaDeLaRueda(G.R, G.u, true, conMarcas), zonaCorona(), 0.84);
      cam.proteger(null);
      cam.lookAt(c.x, c.y, c.z, 5);
      return true;
    }
    // Su cara y sus manos, en el mundo de la cámara: la pantalla del cuadro anterior, deshecha.
    const en = (x: number, y: number): { x: number; y: number } => ({ x: S.scene.pivot.x + (x - S.scene.position.x) / z, y: S.scene.pivot.y + (y - S.scene.position.y) / z });
    const a = en(p.x - p.alto * 0.36, p.y - p.alto * 0.52), b = en(p.x + p.alto * 0.36, p.y + p.alto * 0.5);
    cam.proteger({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, zona);
    // En una pantalla ancha, en el tercio de arriba de lo que el cartel y el relator dejan libre: así también se ve a quienes tiene adelante.
    const cerca = G.alto || finalApaisado(), baja = cerca ? sh * 0.04 : zona.y0 + (zona.y1 - zona.y0) * 0.38 - sh / 2;
    cam.lookAt((a.x + b.x) / 2, (a.y + b.y) / 2 - baja / z, zoomALaCara(p.alto / z, sh, cerca ? PARTE_DE_QUIEN_GANO.cerca : PARTE_DE_QUIEN_GANO.ancha, cerca ? 1.14 : 1.02), 12);
    return true;
  }

  /**
   * Los gajos con varios premios o con quienes ya ganaron: con el tinkazo de un premio salen y se prenden los de quien lo gana. Quien ya
   * ganó antes de este show queda apagado, con su medalla (con grupos, el gajo sigue prendido mientras tenga gente sin premio). Con la
   * corona salen los de todos los que ganan, también quien no tuvo flecha, y los demás se apagan.
   */
  function pintarGajos(): void {
    const u = G.u;
    const corona = tAll >= tCorona, e = corona ? Math.min(1, (tAll - tCorona) * 2) : 0;
    const deUno = (unidad: number): number => {
      let sale = 0;
      for (const x of premios) if (x.gajo >= 0 && personOf(x.gajo) === unidad) sale = Math.max(sale, x.dado ? (varios ? Math.max(0, Math.min(1, (tAll - x.tinkazo) * 3)) : e) : 0);
      return sale;
    };
    segG.forEach((g, j) => {
      const unidad = personOf(j), salio = deUno(unidad), apagado = tomadaUnidad(unidad);
      let afuera = salio, alfa = salio > 0 || !apagado ? 1 : 0.45;
      if (corona && salio <= 0) ({ afuera, alfa } = gajoEnLaCorona({ gana: ganan.has(unidad), recien: false, apagado }, e));
      const mid = j * A - Math.PI / 2 + A / 2;
      g.position.set(Math.cos(mid) * 16 * u * afuera, Math.sin(mid) * 16 * u * afuera);
      g.alpha = alfa;
      const marcado = gajosMarcados[j];
      if (marcado) {
        marcado.afuera = afuera;
        marcado.alfa = alfa;
      }
      // Las copias que hacen la estela al girar rápido se apagan igual: si no, el gajo apagado mostraba su color de
      // antes por detrás, a medio apagar.
      for (const copia of ghosts) {
        const s = copia.children[j];
        if (s) s.alpha = alfa;
      }
      for (const x of [segNames[j], segCaras[j]]) if (x) x.alpha = 0.85 * g.alpha;
    });
    // Las medallas: la de cada premio desde su tinkazo, con un rebote de 0,3 s, y las de antes del show, desde el arranque. El
    // número va siempre derecho: girado con la rueda, un 1 cabeza abajo parecía otra cosa.
    const fr = f || paceFactor();
    for (const m of medallas) {
      const x = m.premio;
      m.cont.visible = m.alFinal ? corona : !x || x.dado;
      if (!m.cont.visible) continue;
      m.cont.scale.set(x || m.alFinal ? rebote(((tAll - (x ? x.tinkazo : tCorona)) * fr) / 0.3) : 1);
      m.num.rotation = -(rot + m.cont.rotation);
    }
  }

  function draw(w: number, now: number, dt: number): void {
    const u = G.u;
    const hl = tAll;
    const ti = V.ti;
    const corren = flechasA(reparto, segs, tAll, ti.creep);
    rays.rotation = -now * 0.04;
    wheel.rotation = rot;
    if (capaMarca) capaMarca.rotation = rot;
    ghosts.forEach((g, i) => {
      g.rotation = rot - w * A * 0.012 * (i + 1);
      g.visible = !v3 && w > 6;
    });
    const shown = Math.min(64, Math.floor(Math.max(0, Math.min(1, tAll / 0.7)) * 64));
    const R = G.R;
    const rm = (R + R * 0.88) / 2;
    stripes.visible = !navidad && w > 12;
    bulbs.visible = navidad || w <= 12;
    // Con el ganador, los foquitos se prenden en amarillo todos juntos y quedan prendidos: uno sí y uno no, titilando, es de tragamonedas.
    const lit = tAll >= tCorona ? 1 : 0;
    const key = shown * 2 + lit;
    if (!v3 && bulbs.visible && key !== bulbKey) {
      bulbKey = key;
      bulbs.clear();
      for (let i = 0; i < shown; i++) {
        if (navidad && foquitoTapado(i)) continue;
        const a = (i / 64) * TAU - Math.PI / 2;
        const on = lit > 0;
        const radio = (on ? 3.6 : 2.8) * (navidad ? 1.5 : 1) * u;
        bulbs.circle(Math.cos(a) * rm, Math.sin(a) * rm, radio).fill({ color: on ? YELLOW : navidad ? colorDeLuz(i) : CREAM, alpha: on || navidad ? 1 : 0.6 });
      }
    }
    hub.rotation = Math.max(-1.2, Math.min(1.2, -rot * 0.25)) * (w > 0 ? 1 : 0);
    flapStep(dt, w);
    pointer.rotation = flapA;
    // Al trabarse, la lengüeta pega un golpe: crece y vuelve.
    pointer.scale.set(1 + (flash + bump) * 2.5);
    punterosDeMas.forEach((g, i) => {
      g.rotation = (corren[i + 1] ?? 0) * A;
      const punta = g.children[0];
      if (punta) {
        punta.rotation = flapA;
        punta.scale.set(1 + (flash + bump) * 2.5);
      }
    });
    // Con el ganador, sus gajos salen hacia afuera y los demás se apagan.
    if (conMarcas) pintarGajos();
    else if (tAll >= T_CROWN) {
      const e = Math.min(1, (tAll - T_CROWN) * 2);
      segG.forEach((g, j) => {
        const mine = personOf(j) === primero.unidad;
        const mid = j * A - Math.PI / 2 + A / 2;
        g.position.set(mine ? Math.cos(mid) * 16 * u * e : 0, mine ? Math.sin(mid) * 16 * u * e : 0);
        g.alpha = mine ? 1 : 1 - 0.55 * e;
        // El nombre se apaga con su gajo: claro, si no, quedaba más prendido
        // que el gajo y le competía al del ganador.
        for (const x of [segNames[j], segCaras[j]]) if (x) x.alpha = 0.85 * g.alpha;
      });
    }
    // La columna: la fila del puntero se enciende; en el acercamiento, placa grande.
    const close = hl >= ti.creep && hl < ti.marca + 10;
    rows.forEach((r, i) => {
      const on = i === cur;
      r.x = 40 * u + (on ? 12 * u : 0);
      r.scale.set(on ? 1.06 : 1);
      // Quien ya ganó queda a media luz, con su medalla.
      const gano = conMarcas && ganoYa(i);
      const medallaFila = medallasFila[i];
      if (medallaFila) medallaFila.visible = gano;
      const fila = nombresFila[i];
      if (fila) fila.nm.scale.set(Math.min(1, (gano ? fila.maxWm : fila.maxW) / fila.ancho));
      r.alpha = (gano ? 0.5 : 1) * (close ? Math.max(0, 1 - (hl - ti.creep) * 2) : 1);
    });
    // La lista del celular se va cuando la cámara se acerca a la flecha: ahí el nombre que pasa está en la placa.
    // Y antes, la casilla que la rueda alcanza al moverse la cámara se apaga: la lista no tapa la rueda.
    if (lista.length) {
      const centro = cam.toScreen(0, 0, S.sw(), S.sh()), radio = cam.toScreen(G.R, 0, S.sw(), S.sh()).x - centro.x;
      lista.forEach((c, i) => {
        const dx = Math.max(c.x - centro.x, 0, centro.x - c.x - c.width), dy = Math.max(c.y - centro.y, 0, centro.y - c.y - c.height);
        const aire = Math.max(0, Math.min(1, (Math.hypot(dx, dy) - radio) / (12 * u)));
        c.alpha = (conMarcas && ganoYa(i) ? 0.5 : 1) * (close ? Math.max(0, 1 - (hl - ti.creep) * 2) : 1) * aire;
      });
    }
    // La placa, solo cuando se puede leer: girando cambiaba treinta veces por
    // segundo, y de entrada tapaba la rueda. Mientras gira, cada uno busca su
    // nombre en su gajo.
    bigPlate.visible = !v3 && !grupos && close && w < 4;
    // Arriba, al lado del cartel del ganador: se apaga enseguida, si no son
    // dos placas con el mismo nombre.
    bigPlate.alpha = tAll >= tCorona ? Math.max(0, 1 - (tAll - tCorona) * 6) : 1;
    // Con grupos, la placa de los renglones: el gajo que pasa, y al frenar, el lugar del ganador.
    if (grupos && panel) {
      panel.visible = close && w < 4;
      // En el 3D, del lado de las gradas donde está la luz.
      if (v3 && !G.alto) panel.x = cur >= segs / 2 ? S.sw() - panelAncho - 48 * u : 0;
      panel.alpha = tAll >= tCorona ? Math.max(0, 1 - (tAll - tCorona) * 6) : 1;
      if (panel.visible) {
        const deQuien = varios && hl >= ti.lock ? DE_LOS_PREMIOS : cur;
        if (panelFor !== deQuien) setPanel(deQuien);
        if (!varios && !lugarPintado && hl >= ti.lock && panelFor === V.plan.unidad) pintarLugar();
        if (conMarcas) medallasDelPanel();
      }
    }
    const pname = corto(cur);
    // Escondida no se reescribe: girando cambiaba treinta veces por segundo, y
    // cada cambio vuelve a dibujar el texto en el hilo principal.
    if (bigPlate.visible && bigName.text !== pname) {
      bigName.text = pname;
      bigAv.texture = S.face(names[cur] ?? "");
      const maxW = plateBox.w - 130 * u;
      bigName.scale.set(1);
      if (bigName.width > maxW) bigName.scale.set(maxW / bigName.width);
      if (!conMundo()) bigBar.clear().rect(0, 0, 26 * u, plateBox.h).fill(S.color(cur));
    }
    if (conMarcas && !grupos) insigniaDeLaPlaca();
    // Con el 3D: lo que el 2D ya puso en este cuadro (src/games/tres/wheel-3d.ts), que `dibujar3D` dibuja con la cámara puesta.
    // Los gajos que ganan, solo desde el golpe.
    if (v3) {
      if (tAll >= T_CROWN && !gananJ) gananJ = Array.from({ length: segs }, (_, j) => j).filter((j) => personOf(j) === primero.unidad);
      cuadro3D = {
        ...entradaBase(S, tAll),
        gente: publico, centro: { x: G.cx, y: G.cy }, abajo: pisoGente(),
        recorrido: V.plan.mov.pos(hl), real: w / (f || paceFactor()),
        // Quién gana, recién con la rueda trabada.
        flechas: corren, horas, premiados: hl >= ti.lock ? premios : null, yaGanaron: anterioresSet,
        navidad, R, version: version3D, gajos: gajos3D, letra: gajos3D.length ? letraMinima(u) : 0,
        angulo: rot, velocidad: w, paleta: flapA, golpePaleta: 1 + (flash + bump) * 2.5, cubo: hub.rotation,
        foquitos: shown, encendidos: lit > 0, ganan: tAll >= T_CROWN ? gananJ : null,
        // Con marcas: los gajos como los dejó `pintarGajos` y las medallas que se ven, sin nombrar a nadie.
        marcas: conMarcas ? { gajos: gajosMarcados, medallas: medallasVisibles() } : null,
        giro: { hora: hl, tramos: ti },
        tCorona,
        tapas: bigPlate.visible ? [plateBox] : [],
      };
    }
    if (tAll >= tCorona) crown.at(tAll - tCorona);
  }
  let gananJ: number[] | null = null;
  /** Lo que el 3D dibuja en este cuadro. */
  let cuadro3D: EntradaRueda | null = null;
  /**
   * El cuadro del 3D. En la pantalla baja apaisada (`final`), antes de dibujar, el estadio separa el gajo ganador y la flecha
   * del cartel y del relator con la caja que va a dibujar el 3D, y el cuadro sale con la cámara ya despejada. Dos veces: si el
   * despeje achica la escena, la perspectiva no se achica igual. Con varios premios va sin la ficha del nombre, que es la del
   * primero.
   */
  function dibujar3D(final: boolean): void {
    if (!v3 || !cuadro3D) return;
    if (final) {
      for (let paso = 0; paso < 2; paso++) {
        cuadro3D.cam = entradaBase(S, tAll).cam;
        const caja = v3.cajaDeLaPersona(cuadro3D, winnerIdx) ?? v3.cajaParaDespejar(cuadro3D, V.plan.winSeg);
        if (caja) S.despejarGanador(caja, HOLGURA_3D, varios ? { sinChip: true } : {});
      }
      cuadro3D.cam = entradaBase(S, tAll).cam;
    }
    v3.frame(cuadro3D);
    nombrar3D();
  }
  /** Con el 3D, después de dibujar: el cartelito de quien tiene la luz, y en un celular parado el nombre de cada una en su baranda. */
  function nombrar3D(): void {
    const vista = v3;
    if (!vista || !etiquetas) return;
    const w = V.plan.mov.speed(tAll) / (f || paceFactor());
    const conLuz = tAll >= V.ti.creep && w < UNA_DESDE && tAll < tCorona, trabada = tAll >= V.ti.lock;
    // Trabada la rueda, quienes ganan. Antes, quien tiene cada flecha encima: con muchas, los nombres se pisarían y va la luz sola.
    // Las flechas que todavía se están acomodando no señalan a nadie: solo cuentan las que ya quedaron enteras sobre un gajo.
    const conFlecha = flechasEnteras(flechasA(reparto, segs, tAll, V.ti.creep)).slice(0, 3).map((x) => personOf(Math.floor(-rot / A + x)));
    // En un Siguiente premio, a quien ya ganó no se lo nombra, como el relator.
    const enJuego = (k: number): number[] => (grupos ? (grupos[k] ?? []) : [k]).filter((i) => !anterioresSet.has(i));
    const quienes = trabada ? premios.filter((x) => x.gajo >= 0).map((x) => x.persona) : conFlecha.flatMap((k) => enJuego(k).slice(0, varios ? 1 : 2));
    const gente = new Map<number, Cabeza>();
    for (const i of names.keys()) {
      const p = vista.pantallaDe(i);
      if (p) gente.set(i, p);
    }
    // En un celular parado, desde que la cámara quedó derecha, cada una con su nombre en su baranda, y el de quien tiene la luz, sobre su color. Con la gente muy junta no
    // entran: ahí, como en una pantalla ancha, el cartelito. Con grupos y varios premios los nombra la placa.
    if (G.alto && !grupos && tAll >= T_WIND && !nombresAbajo.length && !sinNombresAbajo) armarNombresAbajo(gente);
    // En la baranda el nombre de quien señala la flecha se enciende apenas la flecha pasa lenta, aunque la luz todavía no esté en una sola persona: si no, durante el arrastre queda uno más entre todos, sin distinguirse.
    const enBaranda = nombresAbajo.length > 0, encendidas = (conLuz || (enBaranda && seNombraAlQueSenala(w))) && tAll < tCorona ? new Set(quienes.filter((i) => gente.has(i))) : new Set<number>();
    const centro = cam.toScreen(0, 0, S.sw(), S.sh()), R = cam.toScreen(G.R, 0, S.sw(), S.sh()).x - centro.x;
    const caja = (x: number, y: number, r: number): CajaDelCartel => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    etiquetas.poner(
      enBaranda || (grupos && (varios || !trabada)) ? [] : [...encendidas].slice(0, 10).map((id) => ({ id, nombre: corto(id), entero: names[id] ?? "" })),
      gente,
      [
        // Los nombres del disco, el farol de la flecha y las medallas tampoco se tapan.
        { x0: centro.x - 0.8 * R, x1: centro.x + 0.8 * R, y0: centro.y - 0.95 * R, y1: centro.y + 0.6 * R }, { x0: centro.x - 0.13 * R, x1: centro.x + 0.13 * R, y0: centro.y - 1.5 * R, y1: centro.y - 0.8 * R },
        ...medallasVisibles().map((m) => {
          const [c, d] = [Math.cos(rot), Math.sin(rot)], q = cam.toScreen(m.x * c - m.y * d, m.x * d + m.y * c, S.sw(), S.sh());
          return caja(q.x, q.y, (1.3 * m.r * R) / G.R);
        }),
      ],
      trabada,
    );
    resalte?.clear();
    if (!enBaranda) return;
    // El de quien tiene la luz va más grande y por encima de los demás, que se ven más tenues. Con la rueda ya quieta queda solo el suyo, y crece.
    // Con varios premios o varias flechas crecen lo que entra: dos vecinas no se pisan, y ninguno le tapa la cara a quien está adelante.
    const pide = trabada ? CON_LUZ + (SE_QUEDO - CON_LUZ) * Math.min(1, (tAll - V.ti.lock) / 0.25) : CON_LUZ, letra = letraMinima(G.u), renglones = (i: number): number => (nombresAbajo[i]?.text ?? "").split("\n").length;
    nombresAbajo.forEach((tx, i) => {
      if (tx.scale.y !== 1) tx.scale.set(angostas[i] as number, 1);
    });
    const conLuzEn = [...encendidas].filter((i) => nombresAbajo[i]), { crece, cajas } = nombresEncendidos(conLuzEn.map((i) => ({ p: gente.get(i) as Cabeza, ancho: (nombresAbajo[i] as Text).width, entero: (nombresAbajo[i] as Text).width / (angostas[i] as number), renglones: renglones(i) })), [...gente.values()], { letra, pide, sw: S.sw(), aire: 3 * G.u + 1 });
    const demas = nombreDeLosDemas(conLuzEn.length > 0, tAll - V.ti.lock);
    nombresAbajo.forEach((tx, i) => {
      const p = gente.get(i), suCaja = cajas[conLuzEn.indexOf(i)];
      tx.visible = !!p && tAll < tCorona;
      if (!p || !tx.visible) return;
      const capa = suCaja ? nombresEncima : nombresDebajo;
      if (capa && tx.parent !== capa) capa.addChild(tx);
      if (suCaja) {
        tx.scale.set((suCaja.entero ? 1 : (angostas[i] as number)) * crece, crece);
        tx.position.set(suCaja.x, suCaja.y);
        tx.alpha = 1;
        resalte?.roundRect(suCaja.x0, suCaja.y0, suCaja.x1 - suCaja.x0, suCaja.y1 - suCaja.y0, 5 * G.u).fill(S.color(i)).stroke({ width: 2.5, color: INK });
        return;
      }
      // Las de las puntas, con el nombre entero adentro de la pantalla.
      const medio = Math.min(tx.width / 2 + 3 * G.u, S.sw() / 2), x = Math.max(medio, Math.min(S.sw() - medio, p.x)), va = enSuBaranda(p, letra, renglones(i));
      tx.position.set(x, va.y);
      tx.alpha = demas;
    });
  }
  /** Los nombres de la baranda, según el lugar que deja cada una con la de al lado. */
  function armarNombresAbajo(enElCuadro: ReadonlyMap<number, Cabeza>): void {
    const letra = letraMinima(G.u), sw = S.sw(), z = S.scene.scale.x || 1;
    // La cámara todavía está entrando: los nombres se eligen para el tamaño que va a tener la gente cuando llegue.
    const gente = new Map([...enElCuadro].map(([i, p]) => [i, { x: sw / 2 + (p.x - sw / 2) / z, y: p.y / z, alto: p.alto / z }])), ps = [...names.keys()].map((i) => gente.get(i));
    const { paso, anchos } = lugarDeLosNombres(ps, sw, letra);
    const renglones = renglonesDeLaBaranda([...gente.values()], letra, paso);
    if (!renglones) {
      sinNombresAbajo = true;
      return;
    }
    const prueba = S.text("", { fontSize: letra, fontWeight: "800" }), mide = (s: string): number => {
      prueba.text = s;
      return prueba.width;
    };
    const textos = nombresDeLaGrada(names, formas, anchos, mide, renglones);
    prueba.destroy();
    // A alguien no le entra sin cortarlo de más: ninguna lleva el suyo, y se nombra a quien tiene la luz, con el cartelito.
    if (!textos) {
      sinNombresAbajo = true;
      return;
    }
    resalte = new Graphics();
    // El de quien tiene la luz, con su placa, encima de los demás.
    nombresDebajo = new Container();
    nombresEncima = new Container();
    nombresEncima.addChild(resalte);
    S.hud.addChild(nombresDebajo, nombresEncima);
    const debajo = nombresDebajo;
    nombresAbajo = textos.map((texto, i) => {
      const tx = S.text(texto, { fontSize: letra, fontWeight: "800", fill: CREAM, stroke: contorno(letra), align: "center", lineHeight: letra * 1.02 });
      tx.anchor.set(0.5, 1);
      // Se angosta apenas si hace falta, sin bajar la letra.
      const e = Math.min(1, ((anchos[i] as number) * ANGOSTA) / Math.max(1, tx.width));
      angostas[i] = e;
      tx.scale.set(e, 1);
      tx.visible = false;
      debajo.addChild(tx);
      return tx;
    });
  }
  /** Las medallas que se ven en este cuadro, en el disco del 2D: lo que el 3D dibuja. */
  function medallasVisibles(): MedallaEntrada[] {
    const out: MedallaEntrada[] = [];
    for (const m of medallas) {
      if (!m.cont.visible) continue;
      out.push({ x: m.cont.x, y: m.cont.y, rot: m.cont.rotation, r: m.r, numero: m.numero, escala: m.cont.scale.x, encima: m.premio !== null });
    }
    return out;
  }

  /** La insignia de la placa grande: cuando pasa bajo la flecha quien ya ganó, su número, con la placa a media luz. */
  function insigniaDeLaPlaca(): void {
    const yaGano = ganoYa(cur);
    const numero = yaGano ? (numeroDe.get(cur) ?? 0) : 0;
    if (tAll < tCorona) bigPlate.alpha = yaGano && anterioresSet.has(cur) ? 0.5 : 1;
    if (numero === insigniaPuesta) return;
    insigniaPuesta = numero;
    for (const [k, c] of insignias) c.visible = k === numero;
    bigName.position.y = plateBox.h * (numero ? 0.36 : 0.5);
  }

  /** Las medallas de los renglones de la placa de los grupos: quien ya ganó, o gana en esta marca, con su número. */
  function medallasDelPanel(): void {
    for (const pr of panelRows) {
      if (!pr.medalla || !pr.numero) continue;
      const numero = pr.idx >= 0 ? numeroDe.get(pr.idx) : undefined;
      const ve = numero !== undefined && ganoYa(pr.idx);
      pr.medalla.visible = ve;
      if (ve && pr.numero.text !== String(numero)) pr.numero.text = String(numero);
      // El nombre le deja lugar a la medalla recién cuando la medalla sale.
      const ancho = pr.txt.width / pr.txt.scale.x;
      pr.txt.scale.set(Math.min(1, (ve ? pr.maxWm : pr.maxW) / ancho));
    }
  }

  // Para el auditor de emoción: el gajo ganador, debajo de la flecha, en la pantalla.
  S.ganadorEn(() => {
    // En el 3D, su cara y sus manos en alto.
    const p = v3?.pantallaDe(winnerIdx);
    if (p) return { x: p.x - p.alto * 0.3, y: p.y - p.alto * 0.3, w: p.alto * 0.6, h: p.alto * 0.9 };
    const sw = S.sw(), sh = S.sh();
    const z = cam.toScreen(1, 0, sw, sh).x - cam.toScreen(0, 0, sw, sh).x;
    // La rueda está en el origen del mundo; la cámara es la que la lleva adonde manda la disposición.
    // La banda de 0,95 R a 0,4 R: la que la corona cuida del cartel mientras rebota (`BANDA_DEL_GAJO`, `wheel-corona.ts`).
    const a = cam.toScreen(0, -G.R * BANDA_DEL_GAJO, sw, sh), b = cam.toScreen(0, -G.R * 0.4, sw, sh);
    const ancho = G.R * 0.34 * z;
    return { x: a.x - ancho / 2, y: a.y, w: ancho, h: b.y - a.y };
  }, () => (!v3 ? selectedBody(false) : cuadro3D && didCrown ? (v3.cajaDeLaPersona(cuadro3D, winnerIdx) ?? v3.cajaParaDespejar(cuadro3D, V.plan.winSeg)) : null), () => ({ activa: didCrown, tiempo: tAll - tCorona, fase: "wheel-final" }));

  // La plaza y la gente se arman antes de que el reloj corra, mientras la sala lee la tarjeta, y de a partes: armarlas en el primer
  // cuadro dejaba la pantalla quieta justo al empezar. Con `?motor=clasico` o sin WebGL no hay nada que preparar.
  if (v3) {
    let cerrado = false;
    S.onCleanup(() => (cerrado = true));
    // Con la sala a una hora fija, no más que hasta esa hora: lo que falte lo termina el primer cuadro.
    const armada = v3.preparar?.({ w: S.sw(), h: S.sh(), u: G.u, gente: publico, centro: { x: G.cx, y: G.cy }, abajo: pisoGente(), R: G.R, navidad, version: version3D, gajos: gajos3D, letra: gajos3D.length ? letraMinima(G.u) : 0 });
    if (armada) await conTope(armada, topeDelArmado(horarioPedido()), undefined);
    if (cerrado) return;
  }
  S.run((dt, now) => {
    tAll += dt;
    arrancarReloj();
    // El respiro de la música, 0,4 s antes de la corona: una sola vez, en la puerta de la corona.
    S.breath(tAll, tCorona);
    // La feria se apaga con un viento. Su ruido sale de la ronda, sin gastar el azar del estadio.
    if (!didViento && tAll >= SE_APAGA[0]) {
      didViento = true;
      wind(0.9, 0.02, 900, 240, semillaDe(beacon.randomness));
    }
    const ti = V.ti;
    const hl = tAll;
    const w = V.plan.mov.speed(hl);
    rot = -(V.plan.startSeg + V.plan.mov.pos(hl)) * A;
    if (tAll < 1.1) {
      const want = Math.floor((tAll / 1.1) * 24);
      while (buildTick < want) {
        beep(note(5 + Math.floor(buildTick / 2)), 0.05, "square", 0.03);
        buildTick++;
      }
    }
    // Los siete pernos que golpean la lengüeta después de trabarse.
    const pernos = 7;
    if (!V.plan.falsa && hl >= ti.hold && hl < ti.settle) {
      const hits = Math.floor(Math.pow((hl - ti.hold) / (ti.settle - ti.hold), 0.62) * pernos);
      while (V.pegHits < hits) {
        V.pegHits++;
        const q = V.pegHits / pernos;
        beep(note(Math.max(0, 2 - Math.round(q * 2))), 0.06, "square", 0.062 - q * 0.028);
      }
    }
    // Mientras dura la parada falsa, un latido. Los últimos 0,15 s van en
    // silencio, para que la sala crea que paró antes del "¡se movió!".
    if (V.plan.falsa && hl >= ti.hold && hl < V.plan.mov.destraba - 0.15) {
      const want = Math.floor((hl - ti.hold) / 0.25);
      while (V.holdBeats < want) {
        V.holdBeats++;
        beep(note(0), 0.12, "sine", 0.06 + 0.008 * V.holdBeats);
        beep(note(5), 0.08, "triangle", 0.03);
      }
    }
    if (hl >= ti.lock && !V.didLock) {
      V.didLock = true;
      flash = 0.12;
      // Corta: con su cola larga pisaba el silencio de antes del cartel.
      beep(note(0), 0.3, "sine", 0.08);
      luego(() => beep(note(5), 0.07, "square", 0.06), 40);
      luego(() => beep(note(15), 0.12, "triangle", 0.05), 90);
      camBeat("lock");
    }
    flash = Math.max(0, flash - dt);
    bump = Math.max(0, bump - dt * 8);
    darTinkazos();
    if (tAll >= tCorona) crowned();
    else cur = personOf(segUnder());
    tickAudio(w);
    sayIfDue(w);
    // En el primer plano se mide el gajo con el giro, la salida del disco y la flexión de la flecha de ESTE cuadro.
    const final = finalApaisado();
    if (final) draw(w, now, dt);
    direct(dt);
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    // El cartel y el relator ya están puestos: el estadio separa el gajo y la flecha y deja el nombre completo a la vista.
    // Con varios premios no: la ficha del estadio lleva un solo nombre.
    if (!final) draw(w, now, dt);
    else if (!v3 && !varios) S.despejarGanador(selectedBody(false));
    dibujar3D(final);
    if (tAll >= tCorona) tHold += dt * paceFactor();
    if (tHold >= WINNER_HOLD) S.cleanup();
  });
}
