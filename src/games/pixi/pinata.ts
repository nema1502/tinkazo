import { Container, Graphics, Sprite } from "pixi.js";
import { T, getLang, t } from "../../i18n";
import { paceFactor, setGameLength, type Beacon } from "../../state";
import { beep, fanfare, note } from "../../sound";
import { enOrden, writeStory } from "../drama";
import { WINNER_HOLD, ease, winnersLabel } from "../overlay";
import { nivelDeTodos, nombreEnCaja, planNombres } from "../nombres";
import { EN_EL_PISO, capRecent, haciaAbajo, layoutLabels, lugaresEnElPiso, nombresDelPiso, paraQuienAtaja, type LabelItem, type Rect } from "./pinata-labels";
import { BAJA, acomodarElPiso, libresEnElPiso, porDondeVa, sumarAlPiso, type EnElPiso } from "./pinata-piso";
import { AL_FRENTE, AL_FRENTE_PARADA, ASOMADO, antesDelCartel, calendarioDePalos, conSuNombre, correnAlMedio, cuantasFaltan, horasDeLaPalabra, horasDelFinal, PASE, conElPalo, palosDeBase, quienPega, quienesCaen, turnoDelAsomo, turnosDePegar, type Pase } from "./pinata-plan";
import { BAILE, MEDIO, TOMA, TOPE_DE_LA_OLA, acercaHasta, aLasManos, clamp, conTodaLaGente, enElAire, enElBaile, enElMedio, loQueSobra, piesEnLaToma, repartir, zoomDeLosPalos, vueloDe, suave, type Lugar, type Punto } from "./pinata-ronda";
import { ASOMA_DESPUES, respuestasPinata } from "./pinata-nino";
import { exponerNino } from "./nino";
import { LATE, NOMBRE_SIN_COLOR, POCAS, SE_VA, TIEMPOS, aQuienMiran, apurar, caraDe, carasDeQuienesSiguen, conFicha, conHaz, laLuzQueMas, latido, luzDelContador, seVeElNombre, terminaDe, type EnLaPantalla, type Sale } from "./salida";
import { crearSalidas } from "./salida-vista";
import { lugarDe } from "./kit/respuestas";
import { pintarMarcas } from "./kit/marcador-vista";
import { reservaDeMarcas, textoMarcador } from "./kit/marcador";
import { LEGIBLE, escalaChipLegible } from "./letra";
import { PALABRA } from "./palabra-sala";
import { CHIP_SCALE, medidasContador, CREAM, INK, MONO, YELLOW, hash, mountPixi, type PixiStage } from "./stage";
import { cajaDelContador, letraDelContador, textoDelContador } from "../placas";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { decisivo as momentoDecisivo } from "./decisivo";
import type { Caja, EnPantalla, EntradaPinata, Luz3D, MontajePinata3D, Ronda3D, VistaPinata3D } from "../tres/pinata-3d-tipos";
import { HOLGURA_3D } from "./ganador-altura";

/**
 * Piñata: un dulce para cada quien, y una estrella.
 *
 * La de las posadas y los cumpleaños, de siete picos, colgada en el patio. Adentro hay un dulce por persona menos uno: en su lugar hay una
 * estrella, y tantas como premios. Con cada palo salen dulces a las manos de su gente: cada quien ataja el suyo, se le prende, y nadie se
 * va. Las últimas personas quedan sin dulce hasta que la piñata se abre: la estrella y el último dulce suben al cielo, bajan bailando
 * juntos, y recién en las manos se sabe quién se queda con cuál.
 *
 * Quien pega es alguien de la lista. Si le cae su dulce, le pasa el palo a la vista a alguien que todavía no lo tiene, y se queda con su lugar: quien
 * abre la piñata siempre sigue en juego.
 *
 * El palo no decide nada: el orden en que salen los dulces está sembrado con la ronda (`pinata-plan.ts`). Los arcos:
 *
 * - **susto**: en los últimos palos se asoma por la rajadura el dulce de una de las últimas personas, y vuelve a entrar. La mitad de las
 *   veces es quien gana: si fuera siempre, el casi lo anunciaba diez segundos antes del cartel (auditor de delatores, 21 de octubre de 2026).
 * - **remontada**: dos palos al aire antes de los últimos.
 * - **duelo**: la espera más larga antes de que se abra.
 * - **tapada**: nadie nombra a las últimas hasta que se abre.
 *
 * Dónde se para cada quien, cómo vuela cada dulce y cómo bajan las luces está en `pinata-ronda.ts`, que es puro.
 */

const DT = 1 / 120;
const T_HANG = 3.0;
const GRAV = 1500;
/** Cuántos nombres de quienes acaban de atajar su dulce se ven a la vez, y cuánto se quedan. */
const NOMBRES_A_LA_VEZ = 6;
const LINGER = 1.25;
/** Hasta cuántas personas entran esperando con su nombre en una pantalla ancha. */
const CON_NOMBRE = 18;
/** Lo menos que se ve en el piso el nombre de quien atajó, aunque otra persona espere ese lugar, y cuánto sigue desde que su dulce le llegó. */
const CEDE = 0.7, YA_LO_TIENE = 0.5;
/** Cuánto tarda en prenderse, si cambió de lugar, y en desvanecerse. */
const SE_PRENDE = 0.15, SE_APAGA = 0.35;
/** Cuánto se queda quieto un nombre del piso desde que aparece. */
const SE_QUEDA = 0.5;
/** Hasta cuánto después de salir se le busca lugar en el piso a quien atajó, si en ese momento no había. */
const TODAVIA = 2.4;
/**
 * El chico del palo, en unidades de su dibujo: mide 137 de las zapatillas al
 * pelo y agarra el palo a la altura del pecho. El palo mide 115, lo que un
 * palo de piñata para un chico, y no se estira nunca: antes salía corto y en
 * cada golpe crecía hasta la piñata, casi tres veces el alto del chico
 * (crítico de juegos, 16 de octubre de 2026).
 */
const STICK = 115;
const HAND_X = 20;
const HAND_Y = -66;
/**
 * Los primeros segundos (crítico de juegos, 16 de octubre de 2026): antes la
 * piñata colgaba quieta más de seis segundos reales hasta el primer palo.
 * Ahora sube colgada de su cuerda y rebota, y al chico, vendado, le dan tres
 * vueltas como se juega; queda mareado hasta que levanta el palo.
 */
const SPIN_T0 = 0.75;
const SPIN_T1 = 2.15;
const SPINS = 3;

type Phase = "hang" | "hits" | "break" | "crown" | "dead";
interface Swing { at: number; miss: boolean; drop: number[]; done: boolean }

export async function pinataPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tres?: MontajePinata3D): Promise<void> {
  const winnerIdx = winners[0] ?? 0;
  /** Quiénes se llevan una estrella, en el orden de los premios. */
  const premiados = winners.length ? winners : [winnerIdx], K = premiados.length;
  let skipFn = (): void => {};
  const st = await mountPixi(beacon, done, () => skipFn(), { transparente: !!tres });
  if (!st) {
    done();
    return;
  }
  const S: PixiStage = st;
  const { rng, cam } = S;
  const n = names.length;
  /** Cómo se llama cada uno en las fichas y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const formas = planNombres(names).formas;
  const corto = (id: number): string => formas[id]?.[2] ?? "";
  const story = writeStory(rng, Math.max(2, n), winnerIdx % Math.max(2, n));
  S.mark("arco", story.arc);
  // A quiénes sueltan los palos, y quién se queda con el último dulce: con las estrellas, sale cuando la piñata se abre.
  const { caen: fallOrder, ultima: rivalIdx } = quienesCaen(n, premiados, story.rival, rng);
  /** Quien empieza pegando: alguien de la lista, que sale de los nombres y nunca del resultado. Si le cae su dulce, le pasa el palo a alguien que todavía no lo tiene. */
  const primera = quienPega(names.map((_, i) => i), names);
  /** Las últimas personas, por su puesto en la lista: una más que las estrellas. */
  const faltan = [...new Set([...premiados, rivalIdx])].sort((a, b) => a - b);
  /** Quiénes corren al medio cuando se abre, según cómo esté la pantalla. */
  const corre = { ancha: correnAlMedio(premiados, rivalIdx, false), parada: correnAlMedio(premiados, rivalIdx, true) }, corren = (): number[] => (S.sw() < S.sh() ? corre.parada : corre.ancha);

  // Los palos: al principio caen muchos, al final de a uno. El calendario (cuántos sueltan y cuántos fallan) está en
  // pinata-plan.ts: sin palos vacíos, también con poca gente. Los palos se apuran (de 1,9 a 0,75 s entre uno y otro): con un
  // palo parejo cada 2,3 s reales la sala no sentía que la piñata estaba por ceder (7 de octubre de 2026).
  const calendario = turnosDePegar(n, names, calendarioDePalos(fallOrder, palosDeBase(n, fallOrder.length, K), story.arc === "remontada", T_HANG));
  const { pases } = calendario;
  const swings: Swing[] = calendario.palos.map((p) => ({ ...p, done: false }));
  const tH = calendario.fin;
  const nHits = swings.filter((s) => !s.miss).length;
  const { rotura: T_BREAK, asomo: T_PEEK } = horasDelFinal(swings.at(-1)?.at ?? tH, tH, story.arc, pases.length > 0 && pases.at(-1)?.at === swings.at(-1)?.at);
  // Del momento en que se abre al cartel: las luces suben, se quedan quietas, bajan bailando y van a sus manos.
  const T_CROWN = T_BREAK + BAILE.cartel;
  /** A qué hora llega la estrella de cada premio. */
  const llegaEstrella = antesDelCartel(K, n).map((s) => T_CROWN - s);
  setGameLength(T_CROWN, WINNER_HOLD);
  // La palabra de la sala, «¡DALE, DALE, DALE!», en dos momentos fijos (`horasDeLaPalabra`): con el primer palo, donde antes
  // el relator cantaba una línea, y otra vez al entrar al último tramo.
  const [T_DALE = T_HANG + 0.2, T_DALE_FINAL = Infinity] = horasDeLaPalabra(calendario.palos);

  /** A qué hora salió el dulce de cada quien y a qué hora llega a sus manos: −1 si sigue adentro. */
  const sale = names.map(() => -1), llega = names.map(() => -1);
  // De quién es el dulce que se asoma en el susto: de una de las últimas personas, al azar. Todas siguen adentro hasta la
  // rotura, así que asomarse no dice quién gana.
  const peekIdx = K > 1 ? (faltan[Math.floor(rng() * faltan.length)] as number) : story.arc === "susto" && rivalIdx !== winnerIdx && rng() < 0.5 ? rivalIdx : winnerIdx;

  /** A qué hora le cae su dulce a cada quien, según el calendario: a las últimas, nunca. */
  const caeA = new Map(swings.flatMap((s) => s.drop.map((id) => [id, s.at] as const)));
  /** Quién tiene el palo ahora. */
  const pega = (): number => conElPalo(primera, pases, tAll);
  /** Lo último que se anotó de quién pega, para el auditor de delatores. */
  let anotada = -1;

  let phase: Phase = "hang";
  let tAll = 0, acc = 0, tHold = 0, saidUpTo = -1, lastOutSaid = -9, crackLevel = 0;
  // El momento decisivo (`decisivo.ts`): un poco antes de que se abra. Hasta ahí falta una persona más que las estrellas, y
  // quien se asoma en el susto es cualquiera de ellas.
  S.decisivoEn(() => tAll, momentoDecisivo(T_BREAK - 0.3));
  // Cuando la primera estrella deja la ronda y va hacia alguien: llega a sus manos después.
  S.coronaEn?.(() => Math.min(T_CROWN, ...llegaEstrella) - BAILE.manos);
  let lastCreak = -9, creaks = 0, fallNote = 0;
  let theta = 0.34, omega = 0, peekSaid = false, lastSaid2 = false, crowned = false, brokeDone = false, daleFinal = false, cantaron = false;
  /** Cuántas personas siguen sin su dulce. El último y las estrellas llegan con el golpe: hasta ahí, faltan todas las últimas. */
  const quedan = (): number => n - fallen.length;
  /** Cuándo pegó el último palo y dónde, para la estrella y los papelitos. */
  const blows: { at: number; x: number; y: number; seed: number }[] = [];
  let lastBlow = -9;
  /** Quiénes ya tienen su dulce, en el orden en que salieron. */
  const fallen: number[] = [];
  let said2At = -9;
  /** Lo que suena y lo que se dice cuando el dulce llega a las manos, en su hora. */
  let suenan: { at: number; n: number }[] = [];
  let dice: { at: number; decir: () => void } | null = null;
  /** Por dónde van las vueltas que le dan al chico, de 0 a SPINS: arrancan despacio y frenan. */
  const spinAt = (t: number): number => SPINS * ease.inOutCubic(clamp((t - SPIN_T0) / (SPIN_T1 - SPIN_T0), 0, 1));
  const turnsAt = (t: number): number => Math.floor(spinAt(t));
  /** Cuántas vueltas ya sonaron. */
  let spinsDone = 0;

  /* -------------------------------------------------------------- geometría */
  interface Medidas { w: number; h: number; k: number; ax: number; ay: number; L: number; floor: number; R: number; ks: number; ky: number; handY: number; reach: number; restY: number }
  /** Las medidas de la escena, una sola vez por cuadro: se piden decenas de veces, y preguntarle el tamaño a la pantalla en cada una se notaba. */
  let medidas: Medidas | null = null;
  const G = (): Medidas => (medidas ??= medir());
  const medir = (): Medidas => {
    const w = S.sw(), h = S.sh(), k = S.u();
    const R = Math.min(h * 0.13, w * 0.12);
    const floor = h - S.bottom() - 58 * k;
    // El chico, un poco más grande en la pantalla grande para que se lo vea
    // desde el fondo; en un celular ya ocupa lo suyo.
    const ks = k * (S.portrait() ? 1 : 1.2);
    const ky = floor + 24 * k;
    const handY = ky + HAND_Y * ks;
    // Lo que alcanza desde la mano: el palo entero, con la punta un poco
    // adentro de la piñata.
    const reach = STICK * ks + R * 0.8;
    // La piñata cuelga donde el palo la alcanza. Antes colgaba siempre a la
    // misma altura, y en un celular quedaba a más de dos palos del chico. La
    // cuerda, en un celular, más corta: el vaivén es el mismo en grados, y con
    // la cuerda larga la piñata se salía de una pantalla tan angosta.
    const L = Math.min(h * 0.3, w * (S.portrait() ? 0.4 : 0.55));
    const restY = Math.max(S.top() - 10 * k + h * 0.3, handY - 0.75 * reach);
    return { w, h, k, ax: w / 2, ay: restY - L, L, floor, R, ks, ky, handY, reach, restY };
  };
  /** La piñata sube colgada de su cuerda: sale de abajo, se pasa y rebota. En fracción del alto. */
  const hoist = (t: number): number => (t < 0 || t >= 1.8 ? 0 : 0.3 * Math.exp(-t / 0.33) * Math.cos((t * 2 * Math.PI) / 0.85));
  /**
   * En cada palo al aire, el que tiene la cuerda la sube de un tirón y la deja
   * caer, como se juega: la piñata esquiva el palo. En fracción del alto. Con
   * dos personas los dos palos al aire eran casi siete segundos de pantalla
   * quieta (auditor exigente, 21 de octubre de 2026).
   */
  const dodge = (t: number): number => {
    let y = 0;
    for (const s of swings) {
      if (!s.miss) continue;
      const a = t - (s.at - 0.18);
      // Sube en 0,16 s y baja rebotando en la cuerda.
      if (a > 0 && a < 1.1) y -= 0.09 * (a < 0.16 ? Math.sin((Math.PI / 2) * (a / 0.16)) : Math.exp(-(a - 0.16) * 5) * Math.cos((a - 0.16) * 12));
    }
    return y;
  };
  const pinPos = (): { x: number; y: number } => {
    const g = G();
    return { x: g.ax + Math.sin(theta) * g.L, y: g.ay + Math.cos(theta) * g.L + (hoist(tAll) + dodge(tAll)) * g.h };
  };
  /** Dónde está parado el chico (x del mundo), cuánto caminó y qué tan rápido va: las piernas se mueven con eso. */
  let kidX = NaN, kidWalk = 0, kidSpeed = 0;
  /** Lo que `drawKid` puso en el cuadro (el mareo, el paso): el 3D lo dibuja tal cual. */
  const kidPose = { dizzy: 0, gait: 0, amp: 0 };
  /** La vista 3D, si está prendida y arrancó. Con ella, el 2D apaga su fondo, su piso y sus figuras (`apagar2D`). */
  let v3: VistaPinata3D | null = null;
  /**
   * Dónde se para el chico para pegarle: a la izquierda de la piñata, a la
   * distancia justa para que el palo la alcance. `py` es la altura de la
   * piñata que cuenta.
   */
  function kidSpot(px: number, py: number): number {
    const g = G();
    const dy = clamp(g.handY - py, 0.3 * g.reach, 0.95 * g.reach);
    return px - Math.sqrt(g.reach * g.reach - dy * dy) - HAND_X * g.ks;
  }
  /** El palo que está en el aire, si hay uno: arranca un cuarto de segundo antes del golpe. */
  const swingAt = (t: number): Swing | undefined => swings.find((s) => t >= s.at - 0.25 && t < s.at + 0.15);

  /* ---------------------------------------------------------------- física */
  function step(dt: number): void {
    const g = G();
    // La piñata es un péndulo que se amortigua; cada palo le da un empujón.
    const antes = theta;
    omega += (-(9.8 / 1.4) * Math.sin(theta) - 0.9 * omega) * dt;
    theta += omega * dt;
    if (Math.sign(antes) !== Math.sign(theta) && Math.abs(omega) > 0.35 && tAll - lastCreak > 0.3 && !brokeDone) {
      lastCreak = tAll;
      creaks++;
      beep(note([2, 4, 3, 5][creaks % 4] as number), 0.07, "triangle", 0.03);
    }
    {
      // El chico: quieto mientras le dan vueltas; después la busca a tientas,
      // tambaleándose, y en cada palo se arrima hasta donde el palo la alcanza.
      const p = pinPos();
      const sw = swingAt(tAll);
      const spun = tAll >= SPIN_T1;
      const dizzy = clamp(1 - (tAll - SPIN_T1) / 1.1, 0, 1);
      // Rota la piñata, el chico se queda donde está: no sigue caminando hacia un palo que ya no hay.
      const want = brokeDone ? kidX : !spun
        ? kidSpot(g.ax, g.restY)
        : kidSpot(p.x, p.y) + (sw ? 0 : (Math.sin(tAll * 1.9 + 0.7) * 8 + Math.sin(tAll * 5.3) * 14 * dizzy) * g.ks);
      const before = kidX;
      kidX += (want - kidX) * Math.min(1, dt * (sw ? 12 : 2.5));
      const v = Math.abs(kidX - before) / Math.max(dt, 1e-6);
      kidWalk += Math.abs(kidX - before);
      kidSpeed += (v - kidSpeed) * Math.min(1, dt * 10);
    }
  }

  /** Salen los dulces de `ids`: cada uno por su lado de la piñata, hacia las manos de su persona. */
  function drop(ids: readonly number[]): void {
    ids.forEach((id, j) => {
      if ((sale[id] as number) >= 0) return;
      sale[id] = tAll;
      llega[id] = tAll + vueloDe(hash(id, 21));
      fallen.push(id);
      if (j < 5) suenan.push({ at: llega[id] as number, n: 12 + (j % 5) });
    });
  }

  function crown(): void {
    if (crowned) return;
    crowned = true;
    // Los gritos de la piñata se ven enteros en mayúsculas, como "¡SE ROMPIÓ!",
    // y el resto del relato no: "¡EL TINKAZO ES PARA Ana Vargas!" mezclaba las
    // dos en la misma línea (revisión visual, 21 de octubre de 2026).
    S.say(T[getLang()].cWin(winnersLabel(names, winners), winners.length > 1), 1, true);
    // En triángulo: el seno de 131 Hz no sale por el parlante de un proyector,
    // los armónicos del triángulo sí.
    beep(note(0), 0.7, "triangle", 0.08);
    fanfare();
    setTimeout(() => beep(note(17), 0.12, "triangle", 0.045), 520);
    S.mark("golpe", cam.golpe(0.3, 0.6, 1.1).toFixed(3));
    cam.shake(10 * S.u());
  }
  skipFn = (): void => {
    if (phase === "crown" || phase === "dead") return;
    // Saltado, todo queda como si ya hubiera pasado: cada quien con su dulce, y nada suena junto encima de la fanfarria.
    for (const id of fallOrder) if ((sale[id] as number) < 0) {
      sale[id] = T_CROWN - 3;
      llega[id] = T_CROWN - 2.4;
      fallen.push(id);
    }
    suenan = [];
    dice = null;
    brokeDone = true;
    cantaron = true;
    premioDicho = K;
    fallNote = 7;
    spinsDone = SPINS;
    tAll = T_CROWN;
    phase = "crown";
    crown();
  };
  /** Cuántas estrellas ya sonaron al llegar, de la última a la primera. */
  let premioDicho = 0;

  function script(): void {
    // Ya se dijo quién ganó: al saltar, lo que faltaba decir no se dice después.
    if (crowned) return;
    const cues: [number, () => void][] = [
      [0.05, () => {
        S.say(t("cPinHang"), 0.1);
        // Arriba la piñata: tres notas que suben mientras la cuelgan.
        [5, 7, 9].forEach((d, i) => setTimeout(() => beep(note(d), 0.12, "triangle", 0.04), 120 + i * 140));
      }],
      [1.3, () => {
        S.say(T[getLang()].cPinCount(Math.max(0, n - K), K), 0.15);
        // Los dulces entran en remolino y traquetean adentro.
        for (let i = 0; i < 6; i++) setTimeout(() => beep(note(10 + (i % 3)), 0.04, "square", 0.025), 200 + i * 90);
      }],
      // El tema de la estrella, cuando entra y la piñata se prende por adentro.
      [2.3, () => [9, 12].forEach((d, i) => setTimeout(() => beep(note(d), 0.1, "sine", 0.035), i * 120))],
      [T_DALE, () => S.palabra.decir(t("cPinDale"), tAll, 0.35)],
    ];
    for (let i = saidUpTo + 1; i < cues.length; i++) {
      const cue = cues[i] as [number, () => void];
      if (tAll < cue[0]) break;
      saidUpTo = i;
      cue[1]();
    }
    // Las tres vueltas del chico: una nota por vuelta, cada una más arriba.
    while (spinsDone < turnsAt(tAll)) {
      spinsDone++;
      beep(note(8 + 2 * spinsDone), 0.08, "triangle", 0.035);
    }
    for (const s of swings) {
      if (s.done || tAll < s.at) continue;
      s.done = true;
      const g = G();
      if (s.miss) {
        omega += 0.4;
        beep(note(3), 0.16, "sine", 0.03);
        S.say(t("cPinMiss"), 0.55);
        continue;
      }
      // El golpe: un empujón al péndulo, un ruido seco y lo que caiga.
      omega += (hash(Math.round(s.at * 10), 1) < 0.5 ? -1 : 1) * (1.6 + 0.3 * crackLevel);
      // Con tope: sin él, los últimos palos la hamacaban a 110° y 124°, más
      // arriba que su propio gancho, y la cámara la seguía hasta dar vuelta el
      // cuadro. Con los palos apurados, 2,2 la deja entre 26° y 56°.
      omega = clamp(omega, -2.2, 2.2);
      crackLevel++;
      {
        // Donde pega el palo: el lado de la olla que mira a la mano del chico.
        const pp = pinPos();
        const bx = kidX + HAND_X * g.ks, by = g.handY;
        const dx = bx - pp.x, dy = by - pp.y, d = Math.hypot(dx, dy) || 1;
        blows.push({ at: tAll, x: pp.x + (dx / d) * g.R, y: pp.y + (dy / d) * g.R, seed: crackLevel * 13 });
        lastBlow = tAll;
      }
      // Cada palo suena un poco más fuerte que el anterior, y los dos últimos
      // con un golpe grave: antes los ocho sonaban iguales.
      beep(note(1 + (crackLevel % 3)), 0.12, "square", 0.05 + 0.004 * crackLevel);
      setTimeout(() => beep(note(8 + (crackLevel % 4)), 0.06, "triangle", 0.035), 60);
      if (crackLevel >= nHits - 1) beep(note(0), 0.2, "triangle", 0.06);
      cam.punch(0.06).shake(8 * g.k);
      drop(s.drop);
      for (let i = 0; i < Math.min(8, s.drop.length); i++) setTimeout(() => beep(note(10 + (i % 5)), 0.03, "triangle", 0.028), 90 + i * 40);
      const left = quedan();
      if (s.drop.length > 0 && tAll - lastOutSaid > 1.2) {
        lastOutSaid = tAll;
        const w = 0.5 + 0.2 * (1 - left / n);
        // Uno: su nombre. Dos o tres: todos en una línea. Más: el primero y cuántos más. Se dice cuando el dulce ya llega a las manos.
        const quienes = s.drop, lluvia = crackLevel === 1 && quienes.length > 3;
        const decir = (): void => {
          if (lluvia) S.say(t("cPinRain"), 0.45);
          else if (quienes.length === 1) S.say(T[getLang()].cPinOut(corto(quienes[0] as number)), w);
          else if (quienes.length <= 3) S.say(T[getLang()].cPinOutMany(quienes.map(corto)), w);
          else S.say(T[getLang()].cPinOutMore(corto(quienes[0] as number), quienes.length - 1), w);
        };
        if (lluvia) decir();
        else dice = { at: tAll + 0.45, decir };
      }
      if (crackLevel === nHits - 1 && tAll - lastOutSaid > 0.8) {
        lastOutSaid = tAll;
        S.say(t("cPinCrack"), 0.7);
      }
    }
    if (!daleFinal && tAll >= T_DALE_FINAL) {
      daleFinal = true;
      S.palabra.decir(t("cPinDale"), tAll, 0.6);
    }
    if (dice && tAll >= dice.at) {
      dice.decir();
      dice = null;
    }
    suenan = suenan.filter((q) => {
      if (tAll < q.at) return true;
      beep(note(q.n), 0.12, "sine", 0.034);
      return false;
    });
    if (story.arc === "susto" && !peekSaid && tAll >= T_PEEK + 0.35) {
      peekSaid = true;
      S.say(T[getLang()].cPinAlmost(corto(peekIdx)), 0.8);
      // El tema de la estrella vuelve, bajito: se la vio de cerca.
      beep(note(9), 0.1, "sine", 0.024);
      setTimeout(() => beep(note(12), 0.12, "sine", 0.024), 120);
    }
    if (!lastSaid2 && quedan() === faltan.length && n > faltan.length && tAll >= T_HANG) {
      lastSaid2 = true;
      said2At = tAll;
      if (story.arc !== "tapada") {
        dice = null;
        const D = T[getLang()];
        S.say(faltan.length === 2 ? D.cPinLast(...enOrden(corto(winnerIdx), corto(rivalIdx))) : D.cPinLastMany(faltan.length, K), 0.8);
      }
    }
    if (!brokeDone && tAll >= T_BREAK) {
      brokeDone = true;
      dice = null;
      S.say(t(K > 1 ? "cPinBreakMany" : "cPinBreak"), 0.95, true);
      // La rotura en capas: el golpe, la lluvia de caramelos y el papel. Antes
      // era una nota apenas más fuerte que un palo.
      beep(note(0), 0.45, "square", 0.09);
      beep(note(5), 0.3, "square", 0.06);
      for (let i = 0; i < 10; i++) setTimeout(() => beep(note(10 + (i % 5)), 0.04, "triangle", 0.03), i * 35);
      [15, 17, 18].forEach((d, i) => setTimeout(() => beep(note(d), 0.12, "triangle", 0.035), 120 + i * 60));
      cam.punch(0.12).shake(14 * G().k);
    }
    if (brokeDone && !crowned) {
      // Arriba de todo, el tema de la estrella, más agudo. Mientras bajan, un arpegio que sube y calla un instante antes del golpe.
      if (!cantaron && tAll >= T_BREAK + BAILE.sube) {
        cantaron = true;
        [14, 17].forEach((q, i) => setTimeout(() => beep(note(q), 0.16, "sine", 0.07), i * 110));
      }
      const want = Math.floor((tAll - T_BREAK - 0.35) / 0.22);
      while (fallNote < want && fallNote < 7) {
        beep(note(6 + fallNote), 0.14, "triangle", 0.03 + 0.003 * fallNote);
        fallNote++;
      }
      // Cada estrella que llega antes de la primera suena un escalón más arriba.
      const ya = llegaEstrella.filter((h, j) => j > 0 && tAll >= h).length;
      if (ya > premioDicho) {
        beep(note(7 + Math.min(10, ya)), 0.3, "triangle", 0.07);
        beep(note(11 + Math.min(8, ya)), 0.18, "sine", 0.07);
        premioDicho = ya;
        cam.punch(0.04);
      }
    }
  }

  /* ---------------------------------------------------------------- escena */
  let fx!: Graphics;
  let flash!: Graphics;
  let wall!: Graphics;
  let garland!: Graphics;
  let rope!: Graphics;
  let pin!: Container;
  let cracks!: Graphics;
  let pieces!: Graphics;
  /**
   * El chico del palo, en unidades de su dibujo con los pies en (0, 0):
   * piernas, cuerpo, el palo, la cabeza y los brazos, en ese orden de atrás
   * para adelante. El palo y los brazos se redibujan en cada cuadro.
   */
  let kid!: Container;
  let kidLegL!: Graphics;
  let kidLegR!: Graphics;
  let kidStick!: Graphics;
  let kidFx!: Graphics;
  /** Sin el 3D, la gente, sus dulces y las estrellas: la cara de cada quien sobre un cuerpo simple. */
  let gente2D!: Graphics;
  let faceLayer!: Container;
  const caras2D = new Map<number, Sprite>();
  let counter!: ReturnType<PixiStage["text"]>;
  let counterBox!: Graphics;
  let counterMarcas!: Graphics;
  /** El contador con su fila de marcas, y lo que ocupa la fila de alto (con su aire): lo que los nombres no pueden tapar. */
  let counterRoot!: Container;
  /** La caja con el número, que es lo que late: la fila de marcas se queda quieta, para poder contarla, y nunca se sale de la pantalla. */
  let cifra!: Container;
  let marcasH = 0;
  /**
   * Lo ancho de la fila de marcas y hasta en cuántos renglones se parte. A lo ancho, solo la esquina: en uno solo llegaba a media
   * pantalla y tapaba la punta de arriba de la piñata. En una pantalla parada va como siempre.
   */
  const lugarDeMarcas = (): [ancho: number, filas: number] => (S.portrait() ? [Infinity, 2] : [S.sw() * 0.27, 4]);
  let chipLayer!: Container;
  /** La ficha de cada persona y su tamaño (medir un Container en cada cuadro sale caro). Se hace una vez, y otra si cambia lo que dice o si deja la columna del piso a la que se ajustó. */
  const fichas = new Map<number, { c: Container; w: number; h: number; conCara: boolean; texto: string; columna: number }>();
  /** Cómo va cada nombre en el piso de una pantalla parada. */
  let enElPiso: { texto: string; columnas: number }[] = [];
  /** Con mucha gente, los nombres del piso y dónde está cada uno, y cuántos lugares hay: los renglones que entran debajo de los pies de la gente. */
  let delPiso: EnElPiso[] = [], caben = 0;
  /** Con mucha gente, desde qué hora tuvo su nombre en el piso cada quien, y desde cuándo le deja el lugar a otra persona. */
  const enElPisoDesde = new Map<number, number>(), cedeDesde = new Map<number, number>();
  /** A quiénes la ficha grande de otra persona las hizo cambiar de lugar: ahí aparecen de a poco, para que no parezca un salto. */
  const corridos = new Set<number>();
  /** El alto de un renglón del piso: el de una ficha cualquiera, sin mirar la de nadie. */
  let altoDelRenglon = 0;
  let moreBadge!: Container;
  let moreBg!: Graphics;
  let moreTxt!: ReturnType<PixiStage["text"]>;
  let moreN = -1;
  /** Dónde se para cada quien sin el 3D. */
  let lugares2D = new Map<number, Lugar>();
  /** En qué renglón va el nombre de cada quien, en zigzag. Sale de su lugar y no de quiénes quedan: un nombre no salta cuando se va el de al lado. */
  const renglones = new Map<number, number>();
  /** Cuántos pases del palo ya cambiaron los lugares: quien lo dio se queda con el de quien lo tomó, y con su renglón. */
  let pasados = 0;
  function cambiarLugares(): void {
    for (let p = pases[pasados]; p && tAll >= p.at + PASE.da; p = pases[++pasados]) {
      const l = lugares2D.get(p.a);
      lugares2D.delete(p.a);
      if (l) lugares2D.set(p.de, l);
      renglones.set(p.de, renglones.get(p.a) ?? 0);
    }
  }
  /** El color del dulce de cada quien. */
  const colores = names.map((_, i) => S.color(i));
  const CONE = [0xe93d9c, 0xff7a1a, 0x00a896, 0x6c4ce0, 0xffc629, 0xe93d9c, 0x00a896];

  function makePinata(R: number): Container {
    const c = new Container();
    const g = new Graphics();
    // Los siete picos, con sus flecos.
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
      const bx = Math.cos(a) * R * 0.78, by = Math.sin(a) * R * 0.78;
      const tx = Math.cos(a) * R * 1.75, ty = Math.sin(a) * R * 1.75;
      const px = -Math.sin(a) * R * 0.34, py = Math.cos(a) * R * 0.34;
      g.poly([bx + px, by + py, tx, ty, bx - px, by - py]).fill(CONE[i] as number).stroke({ width: 3, color: INK, join: "round" });
      for (let f = 0; f < 3; f++) g.rect(tx - 2 + (f - 1) * 4, ty, 3, R * 0.35).fill(CONE[(i + f + 1) % 7] as number);
    }
    // El cuerpo, la olla forrada de papel de china en franjas.
    g.circle(0, 0, R).fill(0xff7a1a).stroke({ width: 3.5, color: INK });
    for (let b = -2; b <= 2; b++) g.rect(-R * 0.95, b * R * 0.38 - R * 0.08, R * 1.9, R * 0.16).fill({ color: b % 2 ? 0xffc629 : 0xe93d9c, alpha: 0.9 });
    g.circle(0, 0, R).stroke({ width: 3.5, color: INK });
    c.addChild(g);
    return c;
  }

  /**
   * El chico con los ojos vendados, como se juega. Las piernas van aparte
   * para que caminen cuando la busca; el palo y los brazos se redibujan en
   * cada cuadro, porque se mueven con el golpe. El palo va detrás de la
   * cabeza: cuando lo carga por encima del hombro, por delante le tapaba la
   * cara y la venda.
   */
  function makeKid(): Container {
    const c = new Container();
    const leg = (x: number): Graphics => {
      // Desde la cadera: la pierna gira ahí al caminar.
      const l = new Graphics().rect(-5.5, 0, 11, 44).fill(0x2b2d42).roundRect(-7.5, 39, 15, 7, 3).fill(INK);
      l.position.set(x, -44);
      return l;
    };
    kidLegL = leg(-14.5);
    kidLegR = leg(-0.5);
    const body = new Graphics().roundRect(-24, -92, 34, 52, 9).fill(S.color(3)).stroke({ width: 2.5, color: INK });
    kidStick = new Graphics();
    const head = new Graphics()
      .circle(-7, -108, 17).fill(0xc68a5c).stroke({ width: 2.5, color: INK })
      .poly([-24, -112, 10, -116, 10, -104, -24, -100]).fill(0xd7263d)
      .poly([-24, -108, -36, -116, -34, -102]).fill(0xd7263d)
      .circle(-7, -124, 13).fill(0x2b1d14);
    kidFx = new Graphics();
    c.addChild(kidLegL, kidLegR, body, kidStick, head, kidFx);
    return c;
  }

  function build(): void {
    medidas = null;
    const g = G();
    const k = g.k;
    for (const c of [S.bg, S.scene, S.hud]) c.removeChildren().forEach((x) => x.destroy({ children: true }));
    fichas.clear();
    moreN = -1;
    // El patio: la pared, el piso de baldosas y la luz de la fiesta.
    S.bg.addChild(new Graphics().rect(0, 0, g.w, g.h).fill(S.dark ? 0x2a1d33 : 0xf7d9b5));
    wall = new Graphics();
    const tile = S.dark ? 0x3b2630 : 0xd9895e;
    wall.rect(-g.w, g.floor, g.w * 3, g.h).fill(tile);
    for (let x = -g.w, i = 0; x < g.w * 2; x += 48 * k, i++) wall.rect(x, g.floor, 2 * k, g.h).fill({ color: 0x000000, alpha: 0.15 });
    wall.rect(-g.w, g.floor + 26 * k, g.w * 3, 2 * k).fill({ color: 0x000000, alpha: 0.15 });
    wall.rect(-g.w, g.floor - 3 * k, g.w * 3, 5 * k).fill(INK);
    garland = new Graphics();
    rope = new Graphics();
    pieces = new Graphics();
    gente2D = new Graphics();
    lugares2D = repartir(n, primera, g.w < g.h, 48);
    for (const lado of [-1, 1]) for (const fila of [0, 1]) {
      const suyos = [...lugares2D].filter(([, l]) => l.fila === fila && Math.sign(l.x) === lado).sort((a, b) => Math.abs(a[1].x) - Math.abs(b[1].x));
      suyos.forEach(([i], j) => renglones.set(i, j % 2));
    }
    pasados = 0;
    cambiarLugares();
    kid = makeKid();
    pin = makePinata(g.R);
    cracks = new Graphics();
    pin.addChild(cracks);
    fx = new Graphics();
    faceLayer = new Container();
    caras2D.clear();
    S.scene.addChild(wall, garland, gente2D, faceLayer, rope, pin, pieces, kid, fx);
    flash = new Graphics().rect(0, 0, g.w, g.h).fill(0xffffff);
    flash.alpha = 0;
    // El papel picado: tres guirnaldas de banderitas caladas, justo arriba de
    // la piñata (en un celular la piñata cuelga más abajo, donde el palo llega).
    const garlandTop = Math.max(S.top() + 8 * k, g.restY - 1.75 * g.R - 150 * k);
    for (let row = 0; row < 3; row++) {
      const y0 = garlandTop + row * 38 * k;
      const sag = (26 + row * 8) * k;
      const flags = 16;
      for (let i = 0; i < flags; i++) {
        const f = (i + 0.5) / flags;
        const x = -g.w * 0.1 + f * g.w * 1.2;
        const y = y0 + Math.sin(f * Math.PI) * sag;
        const col = CONE[(i + row * 2) % 7] as number;
        const fw = 30 * k, fh = 36 * k;
        garland.rect(x - fw / 2, y, fw, fh).fill(col);
        garland.poly([x - fw / 2, y + fh, x - fw / 4, y + fh - 6 * k, x, y + fh, x + fw / 4, y + fh - 6 * k, x + fw / 2, y + fh]).fill(col);
        // Los calados: una flor de cuatro pétalos y dos puntos del color de la
        // pared. Era un rombo, y una banderita con un rombo al medio es un
        // naipe de diamantes (revisión de juegos del 16 de octubre de 2026).
        const hole = S.dark ? 0x2a1d33 : 0xf7d9b5;
        const cy = y + 16 * k;
        for (const [dx, dy] of [[0, -5.5], [5.5, 0], [0, 5.5], [-5.5, 0]] as const) garland.circle(x + dx * k, cy + dy * k, 3 * k).fill(hole);
        garland.circle(x - 9 * k, y + 28 * k, 2.4 * k).fill(hole).circle(x + 9 * k, y + 28 * k, 2.4 * k).fill(hole);
      }
      const pts: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const f = i / 24;
        pts.push(-g.w * 0.1 + f * g.w * 1.2, y0 + Math.sin(f * Math.PI) * sag);
      }
      garland.poly(pts, false).stroke({ width: 2 * k, color: INK });
    }
    // La interfaz: la cuenta y las fichas con los nombres.
    counterBox = new Graphics();
    counter = S.text("", { fontFamily: letraDelContador(), fontSize: medidasContador(k).fuente, fontWeight: "700", fill: S.dark ? CREAM : INK });
    counter.anchor.set(0.5);
    counterMarcas = new Graphics();
    counterRoot = new Container({ label: "contador" });
    cifra = new Container();
    cifra.addChild(counterBox, counter);
    counterRoot.addChild(cifra, counterMarcas);
    counterRoot.position.set(22 * k, S.top() + 10 * k);
    const box = counterRoot;
    chipLayer = new Container();
    moreBg = new Graphics();
    moreTxt = S.text("", { fontFamily: MONO, fontSize: Math.max(14 * k * (g.w <= 520 ? 1.35 : 1.15), LEGIBLE.sec * k), fontWeight: "800", fill: INK });
    moreTxt.anchor.set(0, 0.5);
    moreBadge = new Container();
    moreBadge.addChild(moreBg, moreTxt);
    moreBadge.visible = false;
    chipLayer.addChild(moreBadge);
    S.hud.addChild(flash, box, chipLayer);
    // En un celular la fila de marcas ocupa casi todo el ancho de arriba.
    marcasH = reservaDeMarcas(n, k, g.w, ...lugarDeMarcas()).alto;
    // Quien estaba en el piso pierde su lugar: se le busca otro, también si le acaba de caer su dulce.
    for (const q of delPiso) for (const de of [enElPisoDesde, cedeDesde]) de.delete(q.id);
    delPiso = [];
    caben = 0;
    // Los nombres del piso. Con poca gente van todos en la misma forma: la que le entra al nombre típico en un tercio del ancho. Con mucha, cada uno en la
    // más larga que le entra (`nombresDelPiso`), con la letra que se lee.
    if (g.w < g.h) {
      const escala = escalaDeLasFichas(), e = k * CHIP_SCALE * escala, minima = Math.min(1, escalaChipLegible(k) / escala), medida = S.text("", { fontSize: 12 * e, fontWeight: "800" });
      const libre = g.w / 3 - 18 * e, mide = (s: string): number => {
        medida.text = s;
        return medida.width;
      };
      const nivel = nivelDeTodos(formas, libre, mide);
      // Al lado del nombre, la ficha lleva su aire y su borde.
      enElPiso = n <= EN_EL_PISO ? formas.map((f) => ({ texto: nombreEnCaja(f, nivel, libre, mide, 0.8).texto, columnas: 1 })) : nombresDelPiso(names, formas, (s, columnas) => (mide(s) + 16 * e) * minima <= columnaDelPiso(columnas));
      medida.destroy();
      const muestra = S.chip("A", escala, names[0] ?? "", null, false);
      altoDelRenglon = muestra.height + 5 * k;
      muestra.destroy({ children: true });
      // Debajo de los pies de la gente con la toma de los palos ya quieta, y no con la cámara de ese cuadro: al girar la pantalla todavía está llegando.
      caben = lugaresEnElPiso(g.h / 2 + k * piesEnLaToma(g.w / k, g.h / k, 8), fondoDelPiso(), altoDelRenglon);
    }
    apagar2D();
  }
  /** La escala de las fichas con nombre, lo ancho de una columna del piso y hasta dónde bajan sus renglones. */
  function escalaDeLasFichas(): number {
    return Math.max(G().w <= 520 ? 1 : 1.05, escalaChipLegible(S.u()));
  }
  function columnaDelPiso(columnas: number): number {
    return (G().w * columnas) / 3 - 2 * G().k;
  }
  function fondoDelPiso(): number {
    return G().h - S.bottom() - 2 * G().k;
  }
  /** Con el 3D, el patio, la piñata y la gente los dibuja el 3D. Quedan en el 2D los nombres y el contador. */
  function apagar2D(): void {
    if (!v3) return;
    S.bg.visible = false;
    for (const x of [wall, garland, rope, pin, pieces, gente2D, faceLayer, kid, fx]) x.renderable = false;
  }
  build();
  // Cada estrella ya le dio a su persona su golpe: el cartel escribe todos los nombres a la vez, y el destello es corto, para que se la vea.
  const crownUI = S.crown(names, premiados, false, undefined, { renglonesJuntos: K > 1, destello: 0.35 });
  S.onResize(build);
  v3 = enchufar3D(S, tres) as VistaPinata3D | null;
  apagar2D();
  /** El ancho y el alto de la pantalla en unidades del patio, y hasta cuánto se puede acercar la cámara para que entre toda la gente. */
  const enPatio = (): { w: number; h: number; parada: boolean; todos: number } => {
    const g = G(), w = g.w / g.k, h = g.h / g.k, parada = g.w < g.h;
    return { w, h, parada, todos: conTodaLaGente(w, h) };
  };
  /** La altura del mundo 2D que queda a `Y` unidades del piso. */
  const altura = (Y: number): number => G().floor - Y * G().k;
  /**
   * La toma de la colgada: la piñata que sube con su estrella encima, y quien pega dando vueltas. Mira la piñata colgada en su lugar, no la
   * que sube: así se la ve entrar al cuadro.
   */
  function hangShot(t: number): { x: number; y: number; z: number } {
    const g = G(), e = enPatio(), f = ease.inOutCubic(clamp((t - 1.9) / (T_HANG - 1.9), 0, 1));
    // Termina donde empieza la toma de los palos, para que el primero no la sacuda. Arranca un poco más arriba: la estrella es lo primero que se ve.
    return { x: g.ax - 24 * g.k * (1 - f), y: altura((e.parada ? 128 : 176) - (e.parada ? 30 : 34) * f), z: Math.min(1.13 + 0.08 * f, e.todos) };
  }
  {
    const g = G();
    kidX = kidSpot(g.ax, g.restY);
    const s = hangShot(0);
    cam.cut(s.x, s.y, s.z);
  }

  /** La cámara: el patio entero, con la piñata en el medio y la gente a los costados; las últimas al frente; las luces que suben; y quien gana. */
  function direct(): void {
    const g = G(), e = enPatio(), p = pinPos();
    if (phase === "hang") {
      const s = hangShot(tAll);
      cam.lookAt(s.x, s.y, s.z, 2.5);
    } else if (phase === "hits") {
      const near = story.arc === "susto" && tAll >= T_PEEK && tAll < T_PEEK + 1.7, alFrente = !e.parada && faltan.length <= 4 && tAll - said2At < 99 && lastSaid2;
      // Sigue a la piñata apenas: un cuarto de su vaivén. Con más, cortaba a la gente de un costado y del otro.
      // En una pantalla parada entra justo toda la gente: no se corre más de lo que sobra, o quien está en la punta quedaba cortado cuando le tocaba.
      const toma = near ? TOMA.casi : TOMA.siempre, z = e.parada ? zoomDeLosPalos(e.w, e.h, toma.z) : Math.min(alFrente ? 1.12 : toma.z, e.todos), sobra = e.parada ? g.k * loQueSobra(e.w, e.h, z) : Infinity;
      cam.lookAt(g.ax + clamp(toma.sigue * (p.x - g.ax), -sobra, sobra), altura((e.parada ? TOMA.mira : 142) + (near ? 30 : 0)) + 0.25 * (p.y - g.restY), z, near ? 5 : 2.5);
    } else if (phase === "break") {
      // Con las luces: hacia el cielo mientras suben, y cuando bajan, a las manos que las esperan.
      const baja = tAll - T_BREAK > BAILE.quietas;
      if (!baja) cam.lookAt(g.ax, altura(e.parada ? 185 : 228), Math.min(1.13, e.todos), 4.5);
      else cam.lookAt(g.ax, altura(delFinal(e).y + 14), delFinal(e).z, 3);
    } else {
      const f = delFinal(e);
      cam.lookAt(g.ax + f.x * g.k, altura(f.y), f.z, 2.4);
    }
  }
  /** Si quien gana corrió al medio. Si se quedó en su lugar, la cámara no lo persigue: se ve el patio entero. */
  const alMedioVa = (): boolean => corren().includes(winnerIdx);
  /** La toma del final: con pocas estrellas, a quienes corrieron al medio. Con muchas, cada quien está en su lugar y se ve el patio entero. */
  function delFinal(e: ReturnType<typeof enPatio>): { x: number; y: number; z: number } {
    if (!corren().length || K > TOPE_DE_LA_OLA) return { x: 0, y: e.parada ? 118 : 142, z: Math.min(1.15, e.todos) };
    const m = enElMedio(corren().length, e.parada);
    return { x: 0, y: e.parada ? 128 : 146, z: Math.min(1.35, acercaHasta(m.ancho / 2 + 20, m.z, e.w, e.h)) };
  }

  /**
   * El chico y su palo. El palo sale de sus manos y mide siempre lo mismo: en
   * alto mientras le dan vueltas, atrás cuando toma impulso, en arco hasta la
   * piñata en cada golpe (ya se arrimó a donde la alcanza) y, rota la piñata,
   * arriba.
   */
  function drawKid(p: { x: number; y: number }, broken: boolean): void {
    const g = G();
    kid.position.set(kidX, g.ky);
    // Las vueltas: se da vuelta entero, de frente y de espaldas. De costado
    // una persona mide más o menos la mitad que de frente: con menos ancho, en
    // cada vuelta se volvía un palito.
    let face = 1;
    if (tAll >= SPIN_T0 && tAll < SPIN_T1) {
      const c = Math.cos(spinAt(tAll) * 2 * Math.PI);
      face = (c < 0 ? -1 : 1) * Math.max(0.4, Math.abs(c));
    }
    const dizzy = tAll >= SPIN_T1 ? clamp(1 - (tAll - SPIN_T1) / 1.1, 0, 1) : 0;
    kid.scale.set(g.ks * face, g.ks);
    kid.rotation = Math.sin(tAll * 11) * 0.13 * dizzy;
    // Las piernas caminan con lo que camina; quieto, quedan quietas.
    const gait = kidWalk / (16 * g.ks), amp = clamp(kidSpeed / (60 * g.ks), 0, 1) * 0.45;
    kidLegL.rotation = Math.sin(gait) * amp;
    kidLegR.rotation = -Math.sin(gait) * amp;
    // El ángulo del palo, en el dibujo del chico: de frente a la piñata es el
    // mismo que en el mundo.
    const sw = swingAt(tAll);
    const aim = Math.atan2(p.y - g.handY, p.x - (kidX + HAND_X * g.ks));
    const f = sw ? clamp((tAll - (sw.at - 0.25)) / 0.4, 0, 1) : 0;
    const miss = sw?.miss ? 0.5 : 0;
    const angle = (ff: number): number => aim + miss - 1.1 + 1.1 * ease.outCubic(ff);
    // En alto mientras le dan vueltas; al terminar la colgada lo lleva atrás,
    // de a poco, para el primer palo.
    const up = -Math.PI / 2 + 0.3;
    const ready = ease.inOutCubic(clamp((tAll - (T_HANG - 0.2)) / 0.45, 0, 1));
    const a = broken ? -1.25 : up + (angle(f) - up) * ready;
    kidPose.dizzy = dizzy;
    kidPose.gait = gait;
    kidPose.amp = amp;
    kidStick.clear();
    kidFx.clear();
    // La estela: dos palos fantasma un poco atrás en el arco, solo al pegar.
    if (sw && !broken) {
      for (let gh = 2; gh >= 1; gh--) {
        const ag = angle(clamp(f - gh * 0.12, 0, 1));
        kidStick.moveTo(HAND_X, HAND_Y).lineTo(HAND_X + Math.cos(ag) * STICK, HAND_Y + Math.sin(ag) * STICK).stroke({ width: 6, color: 0xffffff, alpha: 0.14 * (3 - gh), cap: "round" });
      }
    }
    const ca = Math.cos(a), sa = Math.sin(a);
    const ex = HAND_X + ca * STICK, ey = HAND_Y + sa * STICK;
    // Las dos manos en el palo: la de atrás un poco más arriba.
    const h2x = HAND_X + ca * 13, h2y = HAND_Y + sa * 13;
    const shirt = S.color(3);
    kidStick.moveTo(HAND_X - ca * 8, HAND_Y - sa * 8).lineTo(ex, ey).stroke({ width: 7.5, color: INK, cap: "round" })
      .moveTo(HAND_X - ca * 8, HAND_Y - sa * 8).lineTo(ex, ey).stroke({ width: 5, color: 0xa0703f, cap: "round" });
    // Forrado de papel de colores, en vueltas.
    for (let i = 0; i < 5; i++) {
      const r = 30 + i * 18, cx = HAND_X + ca * r, cy = HAND_Y + sa * r;
      kidStick.moveTo(cx - sa * 4 - ca * 2, cy + ca * 4 - sa * 2).lineTo(cx + sa * 4 + ca * 2, cy - ca * 4 + sa * 2).stroke({ width: 3, color: CONE[i] as number });
    }
    kidFx.moveTo(-16, -84).lineTo(h2x, h2y).stroke({ width: 7, color: INK, cap: "round" })
      .moveTo(-16, -84).lineTo(h2x, h2y).stroke({ width: 4, color: shirt, cap: "round" });
    kidFx.moveTo(2, -84).lineTo(HAND_X, HAND_Y).stroke({ width: 7, color: INK, cap: "round" })
      .moveTo(2, -84).lineTo(HAND_X, HAND_Y).stroke({ width: 4, color: shirt, cap: "round" })
      .circle(HAND_X, HAND_Y, 3.6).fill(0xc68a5c).stroke({ width: 1.5, color: INK })
      .circle(h2x, h2y, 3.6).fill(0xc68a5c).stroke({ width: 1.5, color: INK });
    // Mareado: tres papelitos que le dan vueltas a la cabeza. La única estrella es la de adentro.
    if (dizzy > 0.05) {
      for (let i = 0; i < 3; i++) {
        const t = tAll * 7 + (i * 2 * Math.PI) / 3;
        kidFx.rect(-9 + Math.cos(t) * 20, -148 + Math.sin(t) * 6, 5, 4).fill({ color: CONE[i] as number, alpha: dizzy });
      }
    }
  }

  function draw(now: number): void {
    const g = G();
    const k = g.k;
    const p = pinPos();
    // La cuerda y la piñata, colgando y girando un poco con el balanceo.
    rope.clear().moveTo(g.ax, g.ay - 200 * k).lineTo(p.x, p.y - g.R * 0.9).stroke({ width: 3 * k, color: INK });
    const broken = brokeDone;
    pin.visible = !broken;
    pin.position.set(p.x, p.y);
    // Cuando se anuncian los caramelos, la piñata se sacude con el traqueteo.
    const jg = tAll - 1.3;
    const jiggle = jg >= 0 && jg < 0.9 ? 0.09 * Math.sin(jg * 44) * Math.exp(-jg * 4.5) : 0;
    pin.rotation = theta * 0.6 + Math.sin(tAll * 1.3) * 0.03 + jiggle;
    const ha = tAll - lastBlow;
    const sq = ha >= 0 && ha < 0.6 ? 0.16 * Math.exp(-ha * 7) * Math.cos(ha * 30) : 0;
    pin.scale.set(1 + sq, 1 - sq);
    // La rajadura crece con los golpes.
    cracks.clear();
    for (let i = 0; i < Math.min(crackLevel, 8); i++) {
      const a = hash(i, 17) * Math.PI * 2;
      let cx = Math.cos(a) * g.R * 0.15, cy = Math.sin(a) * g.R * 0.15;
      cracks.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) {
        cx += Math.cos(a + (hash(i, s) - 0.5) * 1.2) * g.R * 0.28;
        cy += Math.sin(a + (hash(i, s) - 0.5) * 1.2) * g.R * 0.28;
        cracks.lineTo(cx, cy);
      }
    }
    cracks.stroke({ width: 2.5, color: INK });
    // Cuando se rompe, los siete picos salen volando.
    pieces.clear();
    if (broken) {
      const age = tAll - T_BREAK;
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
        const d = age * 520 * k;
        const x = p.x + Math.cos(a) * (g.R + d), y = p.y + Math.sin(a) * (g.R + d) + 0.5 * GRAV * k * age * age * 0.6;
        const r = a + age * (4 + i);
        const s = g.R * 0.5;
        const c = Math.cos(r), sn = Math.sin(r);
        pieces.poly([x - s * 0.4 * sn, y + s * 0.4 * c, x + s * c, y + s * sn, x + s * 0.4 * sn, y - s * 0.4 * c]).fill(CONE[i] as number).stroke({ width: 2 * k, color: INK });
      }
    }
    if (broken) {
      // La olla se parte en ocho pedazos, con su franja, que salen girando.
      const age = tAll - T_BREAK;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, am = (a0 + a1) / 2;
        const v = (260 + hash(i, 61) * 260) * k;
        const x = p.x + Math.cos(am) * (g.R * 0.4 + v * age), y = p.y + Math.sin(am) * (g.R * 0.4 + v * age) - 180 * k * age + 0.5 * GRAV * k * age * age * 0.7;
        const rot = age * (5 + hash(i, 62) * 6) * (i % 2 ? 1 : -1);
        const c = Math.cos(rot), sn = Math.sin(rot);
        const pts: number[] = [];
        const P = (px: number, py: number): void => {
          pts.push(x + px * c - py * sn, y + px * sn + py * c);
        };
        P(-Math.cos(am) * g.R * 0.4, -Math.sin(am) * g.R * 0.4);
        for (let j = 0; j <= 4; j++) {
          const a = a0 + ((a1 - a0) * j) / 4;
          P(Math.cos(a) * g.R - Math.cos(am) * g.R * 0.4, Math.sin(a) * g.R - Math.sin(am) * g.R * 0.4);
        }
        if (y < g.h + g.R) pieces.poly(pts).fill(i % 2 ? 0xff7a1a : 0xe93d9c).stroke({ width: 2.5 * k, color: INK, join: "round" });
      }
    }
    if (broken && tAll - T_BREAK < 2.2) {
      const age = tAll - T_BREAK;
      for (let i = 0; i < 60; i++) {
        const a = hash(i, 51) * Math.PI * 2, v = (180 + hash(i, 52) * 420) * k;
        const x = p.x + Math.cos(a) * v * age, y = p.y + Math.sin(a) * v * age + 0.5 * GRAV * 0.35 * k * age * age;
        const r = hash(i, 53) * 6 + age * (3 + hash(i, 54) * 6);
        const w = 12 * k, h = Math.max(1.5, 5 * k * Math.abs(Math.cos(r)));
        pieces.rect(x - w / 2, y - h / 2, w, h).fill({ color: CONE[i % 7] as number, alpha: 1 - age / 2.2 });
      }
    }
    drawKid(p, broken);
    // El golpe: los papelitos que se desprenden.
    fx.clear();
    for (const b of blows) {
      const a = tAll - b.at;
      if (a < 0 || a > 0.9) continue;
      for (let i = 0; i < 12; i++) {
        const ang = -Math.PI * 0.2 - hash(b.seed, i + 20) * Math.PI * 1.1;
        const v = (160 + hash(b.seed, i + 40) * 280) * k;
        const x = b.x + Math.cos(ang) * v * a, y = b.y + Math.sin(ang) * v * a + 0.5 * GRAV * 0.45 * k * a * a;
        const r = hash(b.seed, i + 60) * 6 + a * (6 + hash(b.seed, i) * 8);
        const w = 10 * k, h = Math.max(1.5, 6 * k * Math.abs(Math.cos(r)));
        fx.rect(x - w / 2, y - h / 2, w, h).fill({ color: CONE[i % 7] as number, alpha: 1 - a / 0.9 });
      }
    }
    // Al romperse, un destello de pantalla.
    const fa = tAll - T_BREAK;
    flash.alpha = broken && fa >= 0 && fa < 0.18 ? 0.35 * (1 - fa / 0.18) : 0;
    if (!v3) dibujarRonda();
    if (phase === "crown") {
      crownUI.at(tAll - T_CROWN);
      if (!v3 && alMedioVa()) S.despejarGanador(caja2D());
    }
    // «FALTAN 8 DE 18», porque acá nadie se va, y, debajo, una marca por persona: un chico cuenta las encendidas sin leer.
    const sinDulce = cuantasFaltan(quedan(), brokeDone ? premioDicho : 0);
    counter.text = textoDelContador(textoMarcador(t("marcadorFaltan"), sinDulce, { de: t("marcadorDe"), cuantos: n }));
    const bw = counter.width + medidasContador(k).aire, bh = medidasContador(k).alto;
    counter.position.set(bw / 2, bh / 2);
    cajaDelContador(counterBox, bw, bh, k, S.dark ? 0x221a33 : 0xffffff);
    const [anchoMax, filasMax] = lugarDeMarcas();
    pintarMarcas(counterMarcas, { total: n, quedan: sinDulce, k, w: g.w, anchoMax, filasMax });
    // Con el cartel, la cuenta se va: ya no dice nada, y en un celular el cartel la tapaba a medias.
    counterRoot.visible = phase !== "crown";
  }

  /* ------------------------------------------------------------ la ronda sin el 3D */
  /** Un punto del patio en el mundo 2D: lo de atrás, más chico y un poco más arriba. */
  const plano = (p: Punto): { x: number; y: number; f: number } => {
    const g = G(), f = 1100 / (1100 - p.z);
    return { x: g.w / 2 + p.x * g.k * f, y: g.floor - (p.y * f - p.z * 0.09) * g.k, f };
  };
  const dondePega = (): Punto => ({ x: (kidX - G().ax) / G().k, y: 0, z: 0 });
  /** El pase que se está dando, desde que el palo cambia de manos hasta que quien lo tomó se arrimó a la piñata: mientras tanto nadie está en el lugar de pegar. */
  const cambiando = (): Pase | undefined => pases.find((p) => tAll >= p.at + PASE.da && tAll < p.at + PASE.arrima);
  /** A qué escala está quien pega. */
  const ESC_DE_PEGAR = 2;
  /** Dónde va alguien mientras el palo pasa de manos, sin el 3D: quien lo toma viene al lado (en una pantalla parada, del lado de la piñata, que del otro se sale), espera a que la otra se corra y se arrima, y quien lo dio va al lugar que quedó. */
  function enElPase(i: number, l: Lugar | undefined): (Punto & { esc: number; fila: number }) | null {
    for (const p of pases) {
      const x = tAll - p.at, pega2D = dondePega(), lado = { x: pega2D.x + (G().w < G().h ? 56 : -56), y: 0, z: 20 }, costado = { x: -enPatio().w * 0.6, y: 0, z: 0 };
      if (i === p.a && x >= PASE.sale && x < PASE.arrima) {
        // Con el palo dado, su lugar ya es de quien se lo dio.
        const suyo = x < PASE.da ? l : lugares2D.get(p.de), k = suave(x, PASE.seArrima, PASE.arrima), esc = suyo?.esc ?? ESC_DE_PEGAR, va = enElAire(suyo ?? costado, lado, clamp((x - PASE.sale) / (PASE.llega - PASE.sale), 0, 1), suyo ? 30 : 0), a = pega2D;
        return { x: va.x + (a.x - va.x) * k, y: va.y + (a.y - va.y) * k, z: va.z + (a.z - va.z) * k, esc: esc + (ESC_DE_PEGAR - esc) * k, fila: -1 };
      }
      if (i === p.de && x >= PASE.da && x < PASE.enSuLugar) {
        const k = clamp((x - PASE.seVa) / (PASE.enSuLugar - PASE.seVa), 0, 1);
        return { ...enElAire(pega2D, l ?? costado, k, l ? 30 : 0), esc: ESC_DE_PEGAR + ((l?.esc ?? ESC_DE_PEGAR) - ESC_DE_PEGAR) * k, fila: -1 };
      }
    }
    return null;
  }
  /** Dónde está alguien en el patio sin el 3D: en su sitio, o en el medio con las últimas. */
  function sitio2D(i: number): (Punto & { esc: number; fila: number }) | null {
    const l = lugares2D.get(i), c = brokeDone ? corren().indexOf(i) : -1;
    if (c < 0) return enElPase(i, l) ?? l ?? (i === pega() ? { ...dondePega(), esc: ESC_DE_PEGAR, fila: -1 } : null);
    const e = enPatio(), m = enElMedio(corren().length, e.parada), a = { x: m.xs[c] as number, y: 0, z: m.z }, u = clamp((tAll - T_BREAK) / 0.85, 0, 1);
    const de = l ?? { x: Math.sign(a.x || 1) * e.w * 0.6, y: 0, z: 0 };
    return { ...enElAire(de, a, u, l ? 60 : 0), esc: m.esc, fila: -1 };
  }
  const manos2D = (s: Punto & { esc: number }): Punto => ({ x: s.x, y: s.y + 26 * s.esc, z: s.z + 12 });
  /** La gente con su cara, los dulces y las estrellas, en el mismo lugar y a la misma hora que en el 3D. */
  function dibujarRonda(): void {
    const g = G(), k = g.k, p = pinPos(), centro: Punto = { x: (p.x - g.ax) / k, y: (g.floor - p.y) / k, z: 0 }, L = lucesDe();
    gente2D.clear();
    for (const s of caras2D.values()) s.visible = false;
    const dulce = (q: Punto, color: number, r: number): void => {
      const a = plano(q);
      gente2D.circle(a.x, a.y, r * k * a.f).fill(color).stroke({ width: 1.5 * k, color: INK });
    };
    // Mientras el palo cambia de manos, quien pega no es la figura de la venda: son las dos personas de verdad, y el palo va con quien lo tomó.
    const pase = brokeDone ? undefined : cambiando();
    kid.visible = !pase;
    const orden = [...new Set([...lugares2D.keys(), ...(pase ? [pase.a] : []), ...(brokeDone ? corren() : [])])].map((i) => ({ i, s: sitio2D(i) })).sort((a, b) => (a.s?.z ?? 0) - (b.s?.z ?? 0));
    for (const { i, s } of orden) {
      if (!s) continue;
      const a = plano(s), e = s.esc * k * a.f, oro = L.some((l) => l.estrella && l.para === i && tAll >= l.llega);
      if (i === pase?.a) {
        const x0 = a.x + 9 * e, y0 = a.y - 14 * e, x1 = x0 + 0.3 * STICK * g.ks, y1 = y0 - 0.95 * STICK * g.ks;
        gente2D.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 7.5 * g.ks, color: INK, cap: "round" }).moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 5 * g.ks, color: 0xa0703f, cap: "round" });
      }
      gente2D.roundRect(a.x - 10 * e, a.y - 28 * e, 20 * e, 28 * e, 6 * e).fill(oro ? 0xffc629 : (colores[i] as number)).stroke({ width: 1.5 * k, color: INK });
      let cara = caras2D.get(i);
      if (!cara) {
        cara = faceLayer.addChild(new Sprite(S.face(names[i] ?? "")));
        cara.anchor.set(0.5);
        caras2D.set(i, cara);
      }
      cara.visible = true;
      cara.position.set(a.x, a.y - 40 * e);
      cara.width = cara.height = 2 * MEDIO * 0.8 * e;
      if ((sale[i] as number) < 0) continue;
      const u = (tAll - (sale[i] as number)) / Math.max(1e-3, (llega[i] as number) - (sale[i] as number));
      if (u < 1) dulce(enElAire(centro, manos2D(s), u), 0xfff0d6, 9);
      else dulce(manos2D(s), colores[i] as number, 9);
    }
    L.forEach((l, j) => {
      const u = tAll - T_BREAK, s = l.para >= 0 ? sitio2D(l.para) : null, alto = g.w < g.h ? 330 : 400, bajo = g.w < g.h ? 210 : 258, ronda = enElBaile(j, L.length, u, centro, alto, bajo);
      const q = s ? (tAll >= l.llega ? { x: s.x, y: s.y + 74 * s.esc, z: s.z } : aLasManos(ronda, manos2D(s), 1 + (tAll - l.llega) / BAILE.manos)) : ronda, a = plano(q);
      if (l.estrella) gente2D.star(a.x, a.y, 5, 27 * k * a.f, 14 * k * a.f, tAll * 2).fill(0xffc629).stroke({ width: 2 * k, color: INK });
      else dulce(q, tAll >= l.llega && l.para >= 0 ? (colores[l.para] as number) : 0xfff0d6, 14);
    });
  }
  /** La caja de quien gana, con su estrella, en la pantalla. Sin el 3D. */
  function caja2D(): Caja {
    const g = G(), s = sitio2D(winnerIdx) ?? { x: 0, y: 0, z: 0, esc: 2, fila: 0 }, a = plano(s), e = s.esc * g.k * a.f;
    const q = cam.toScreen(a.x - 21 * e, a.y - 84 * e, g.w, g.h), r = cam.toScreen(a.x + 21 * e, a.y, g.w, g.h);
    return { x: q.x, y: q.y, w: r.x - q.x, h: r.y - q.y };
  }
  /** Si el palo de esa hora es el que sigue a un pase: ahí la luz de quien sale espera a que el palo ya esté en las otras manos, que son dos cosas para mirar. */
  const trasUnPase = (at: number): boolean => pases.some((p) => at > p.at && at < p.at + PASE.espera + 0.2);
  /** Quiénes salen, para contarlo en tres tiempos (`salida.ts`): con el palo que suelta su dulce. */
  const planeados: Sale[] = [...swings.flatMap((s) => s.drop.map((id) => ({ quien: id, at: s.at, llega: vueloDe(hash(id, 21)), ...(trasUnPase(s.at) ? { antes: TIEMPOS.apurada.antes } : {}) }))), ...(story.arc === "susto" ? [turnoDelAsomo(peekIdx, T_PEEK)] : [])];
  const turnos = { parada: apurar(planeados, 2), ancha: apurar(planeados, 3) }, turnosDeAhora = (): Sale[] => (S.portrait() ? turnos.parada : turnos.ancha);
  /** Quiénes llevan la ficha grande, entre las personas que se ven: con mucha gente en una pantalla angosta, a algunas no se las ve. Se elige una vez por forma de pantalla. */
  const enGrande = new Map<boolean, { ficha: Set<number>; haz: Set<number> }>(), SIN_NADIE = { ficha: new Set<number>(), haz: new Set<number>() };
  function conSuLuz(): { ficha: Set<number>; haz: Set<number> } {
    const parada = S.portrait();
    let van = enGrande.get(parada);
    if (!van) {
      // Antes del primer cuadro no se ve a nadie: todavía no hay a quién elegir.
      const seVen = turnosDeAhora().filter((x) => dondeSeVe(x.quien));
      if (!seVen.length) return SIN_NADIE;
      const ficha = conFicha(seVen, parada ? 2 : 3);
      enGrande.set(parada, (van = { ficha, haz: conHaz(seVen, ficha) }));
    }
    return van;
  }
  const enGrandes = (): Set<number> => conSuLuz().ficha;
  function salenAhora(): Sale[] {
    if (phase === "dead") return [];
    const out: Sale[] = [];
    for (const s of turnosDeAhora()) {
      // El dulce que casi sale tiene su hora fija, y con la piñata abierta ya no se cuenta.
      if (s.casi) {
        if (!brokeDone && tAll >= s.at - TIEMPOS.avisa) out.push(s);
        continue;
      }
      const fue = sale[s.quien] as number, at = fue >= 0 ? fue : Math.max(s.at, tAll + 0.001);
      if (tAll >= at - TIEMPOS.avisa) out.push({ ...s, at, ...(brokeDone ? { callada: true } : {}) });
    }
    // El último dulce llega con el cartel: quien lo tiene también lleva su farolito, y no parece que siguiera jugando. Sin nada más, que manda quien gana.
    if (tAll >= T_CROWN) for (const quien of sinEstrella) out.push({ quien, at: T_CROWN, llega: 0.3, callada: true });
    return out;
  }
  /** Las últimas personas que se quedan sin estrella. */
  const sinEstrella = faltan.filter((i) => !premiados.includes(i));
  /** De ellas, las que en una pantalla parada terminan adelante, al lado de quien gana y del mismo tamaño: su farolito se ve también con el cartel. */
  const alLadoDeQuienGana = new Set(sinEstrella.filter((i) => corre.parada.includes(i)));
  /** La luz de a quién le toca, su ficha grande y su farolito (`salida-vista.ts`), y las fichas que hay ahora. */
  const salidas = crearSalidas(S, { nombre: corto, entero: (i) => names[i] ?? "", color: (i) => colores[i] as number });
  /** Dónde estaba en el cuadro de antes el nombre de cada quien que sigue: la ficha grande busca un lugar donde no los tape. */
  const nombresDeQuienesSiguen = new Map<number, Caja>();
  let salen: Sale[] = [], grandes: ReadonlyMap<number, Caja> = new Map(), luzQueMas = 0;
  function contarSalidas(): void {
    const g = G(), k = g.k, [anchoMax, filasMax] = lugarDeMarcas(), palabra = S.palabra.caja(), gana = deQuienGana();
    cifra.scale.set(latido(tAll, salen.map((x) => (x.casi ? -9 : x.at))));
    const cont = counterRoot.getBounds(), bw = counter.width + medidasContador(k).aire, bh = medidasContador(k).alto;
    const enPantalla = (i: number): EnLaPantalla | null => {
      const q = dondeSeVe(i);
      return q ? { x: q.x, arriba: q.arriba, pie: q.pie, ancho: 0.5 * (q.pie - q.arriba) } : null;
    };
    grandes = salidas.cuadro({
      t: tAll, salen, conFicha: enGrandes(), conHaz: conSuLuz().haz,
      donde: enPantalla,
      conElCartel: S.portrait() ? alLadoDeQuienGana : undefined,
      // En un celular la palabra de la sala va entre la gente y su ficha grande: si está a la vista, la ficha no le pasa por detrás.
      seApagaAhi: S.portrait() ? (s) => [T_DALE, T_DALE_FINAL].some((h) => s.at + terminaDe(s) > h && s.at + terminaDe(s) - SE_VA < h + PALABRA.fin) : undefined,
      luz: (orden) => {
        const p = luzDelContador(n - 1 - Math.max(0, fallen.indexOf((salen[orden] as Sale).quien)), { total: n, k, w: g.w, ancho: bw, anchoMax, filasMax });
        return { x: counterRoot.x + p.x, y: counterRoot.y + p.y, d: p.d };
      },
      // Ningún farolito tapa la piñata ni la cara de quien sigue y, cuando ya se abrió, a quienes esperan su estrella o ya la tienen.
      libre: () => !brokeDone ? [cuerpoDeLaPina(), ...carasDeQuienesSiguen(n, tAll, salen, enPantalla)] : [...(gana ? [gana] : []), ...alAbrirse()],
      zona: { x0: 8 * k, y0: S.top() + 6 * k, x1: g.w - 8 * k, y1: g.h - S.bottom() - 6 * k },
      contador: { x: cont.x, y: cont.y, w: Math.max(cont.width, bw * LATE), h: Math.max(cont.height, bh * LATE) },
      cuida: () => [{ ...cajaDeLaPina(), peso: 4 }, { ...cajaDeQuienPega(), peso: 3 }, ...(palabra ? [{ ...palabra, peso: 12 }] : []), ...[...nombresDeQuienesSiguen.values()].map((c) => ({ ...c, peso: 5 })), ...carasDeQuienesSiguen(n, tAll, salen, enPantalla).map((c) => ({ ...c, peso: 2.5 }))],
    });
    luzQueMas = laLuzQueMas(tAll, salen, grandes);
  }
  /** Con la piñata abierta, las últimas personas: quien está adelante, entera, y quien se quedó en una fila de atrás, su cara. Con el cartel, solo las que ganan. */
  const alAbrirse = (): Caja[] => [...new Set([...faltan, ...corren()])].filter((i) => phase !== "crown" || !sinEstrella.includes(i)).flatMap((i): Caja[] => {
    const q = dondeSeVe(i), a = q ? q.pie - q.arriba : 0;
    return !q ? [] : [q.fila <= 0 ? { x: q.x - 0.32 * a, y: q.arriba - 0.12 * a, w: 0.64 * a, h: 1.12 * a } : caraDe({ ...q, ancho: 0.5 * a })];
  });
  /** Dónde se ve a alguien en la pantalla: lo dice el 3D, y si no está, la cuenta de acá. */
  function dondeSeVe(i: number): EnPantalla | null {
    if (v3) return v3.dondeEsta(i);
    const g = G(), s = sitio2D(i);
    if (!s) return null;
    const a = plano(s), pie = cam.toScreen(a.x, a.y, g.w, g.h), cabeza = cam.toScreen(a.x, a.y - 63 * s.esc * g.k * a.f, g.w, g.h);
    return { x: pie.x, arriba: cabeza.y, pie: pie.y, fila: s.fila };
  }

  /* ------------------------------------------------------------------ los nombres */
  // El nombre solo: la cara la tiene su muñeco. El que va lejos del suyo la lleva también, y así se sabe de quién es.
  // `columna`: el lugar que tiene en el piso. Lo que se ajusta a ella vale solo ahí: sobre una cabeza el nombre va a su tamaño.
  const ficha = (i: number, texto: string, escala: number, conCara = false, columna = Infinity): { c: Container; w: number; h: number } => {
    let f = fichas.get(i);
    if (f && ((conCara && !f.conCara) || f.texto !== texto || f.columna !== columna)) {
      f.c.destroy({ children: true });
      f = undefined;
    }
    if (!f) {
      const c = chipLayer.addChild(S.chip(texto, escala, names[i] ?? "", null, conCara)), entra = Math.min(1, columna / Math.max(1, c.width));
      f = { c, w: c.width * entra, h: c.height * entra, conCara, texto, columna };
      if (entra < 1) c.scale.set(entra);
      fichas.set(i, f);
    }
    return f;
  };
  /** La caja de quien pega con su palo, en la pantalla. */
  const cajaDeQuienPega = (): Rect => {
    const q = dondeSeVe(pega());
    if (!q) return { x: 0, y: 0, w: 0, h: 0 };
    const alto = Math.max(1, q.pie - q.arriba);
    return { x: q.x - alto * 0.22, y: q.arriba, w: alto * 0.46, h: alto };
  };
  /** La caja de la piñata con sus picos y sus borlas, en la pantalla. */
  const cajaDeLaPina = (): Rect => {
    const g = G(), p = pinPos(), a = cam.toScreen(p.x - g.R * 1.75, p.y - g.R * 1.75, g.w, g.h), b = cam.toScreen(p.x + g.R * 1.75, p.y + g.R * 1.95, g.w, g.h);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  };
  /** Su cuerpo, sin las puntas ni las borlas: lo que de verdad taparía un farolito. */
  const cuerpoDeLaPina = (): Rect => {
    const c = cajaDeLaPina();
    return { x: c.x + 0.24 * c.w, y: c.y, w: 0.52 * c.w, h: 0.76 * c.h };
  };
  const items: LabelItem[] = [];
  /**
   * Los nombres los lleva quien espera su dulce: al pie de la fila de adelante y sobre la cabeza de la de atrás, en zigzag, para que entren
   * todos. Quien lo ataja lo conserva un rato más. En una pantalla parada van en tres columnas, en el piso vacío. Las últimas personas
   * llevan el suyo encima, y se les queda hasta el golpe: las dos lo tienen, y ninguno dice quién gana.
   */
  function nombrar(): void {
    contarSalidas();
    // Qué nombres se ven se resuelve al final y una sola vez: apagarlos y prenderlos en cada cuadro obligaba a armar de nuevo toda la interfaz.
    const seVen = new Set<number>();
    if (phase !== "dead") ponerNombres(seVen);
    for (const [i, f] of fichas) f.c.visible = seVen.has(i);
    moreBadge.visible = seVen.has(MAS);
  }
  function ponerNombres(seVen: Set<number>): void {
    const g = G(), k = g.k, parada = g.w < g.h;
    items.length = 0;
    const escala = escalaDeLasFichas(), alfa = new Map<number, number>();
    const poner = (i: number, x: number, y: number, prioridad: number, a = 1, porArriba = false, texto = corto(i), vueltas?: number, columna?: number): void => {
      const f = ficha(i, texto, escala, false, columna);
      items.push({ id: i, x: x - f.w / 2, y: porArriba ? y - f.h : y, w: f.w, h: f.h, priority: prioridad, ignoreBlocked: prioridad >= 500, ...(vueltas === undefined ? {} : { rings: vueltas }) });
      alfa.set(i, a);
    };
    if (phase === "crown") {
      // Con varias estrellas, cada quien que tiene una lleva su nombre. El de la primera lo pone el estadio.
      if (K > 1 && K <= AL_FRENTE) premiados.slice(1).forEach((i, j) => {
        const q = dondeSeVe(i);
        if (q) poner(i, q.x, q.pie + 6 * k, 100 - j);
      });
    } else {
      const ultimas = !brokeDone && faltan.length <= 4 && (lastSaid2 || n === faltan.length) && tAll >= T_HANG;
      /** Una pantalla parada: si se la ve en las gradas. Quien todavía no entró no tiene dónde llevar su nombre encima: lo conserva en el piso. */
      const seLoVe = (i: number): boolean => ((q) => !!q && q.x > 0 && q.x < g.w)(dondeSeVe(i));
      const encima = new Set(ultimas ? faltan.filter((i) => !parada || seLoVe(i)) : []);
      const queda = (i: number): number => ((sale[i] as number) < 0 ? 1 : clamp(((llega[i] as number) + LINGER - tAll) / SE_APAGA, 0, 1));
      // Con la piñata abierta, quien ya es de oro lleva siempre el suyo. A las demás del frente, si no entra al lado, no se lo aleja.
      // Con la pantalla parada van todos al piso vacío, que encima le taparían la cara a alguien: primero los de adelante, cada uno a los
      // pies del suyo, y debajo de esa fila los de atrás. Todos con su cara: a quien está al costado lo puede tapar quien pegó.
      const aLosPies: LabelItem[] = [], deAtras: LabelItem[] = [], alPiso = brokeDone && parada;
      const pies = alPiso ? names.reduce((y, _, i) => { const q = dondeSeVe(i); return q && q.fila <= 0 ? Math.max(y, q.pie) : y; }, 0) : 0;
      for (const { quien, deOro } of brokeDone ? conSuNombre(faltan, premiados, llegaEstrella, tAll, parada ? AL_FRENTE_PARADA : AL_FRENTE) : ultimas ? [...encima].filter((i) => !grandes.has(i)).map((i) => ({ quien: i, deOro: true })) : []) {
        const q = dondeSeVe(quien);
        if (!q) continue;
        if (alPiso) {
          const atras = q.fila > 0, f = ficha(quien, corto(quien), escala, true);
          (atras ? deAtras : aLosPies).push({ id: quien, x: clamp(q.x - f.w / 2, 0, g.w - f.w), y: (atras ? pies : q.pie) + 6 * k, w: f.w, h: f.h, priority: atras ? 940 : 950, ignoreBlocked: true });
          alfa.set(quien, 1);
          // Encima de la cabeza, con poca gente lleva el mismo que tenía en el piso.
        } else poner(quien, q.x, q.arriba - 8 * k, deOro ? 900 : 800, 1, true, (parada && n <= EN_EL_PISO ? enElPiso[quien]?.texto : undefined) ?? corto(quien), deOro || faltan.length <= 4 ? undefined : 2);
      }
      items.push(...haciaAbajo([...aLosPies, ...deAtras], 3 * k));
      const resto = names.map((_, i) => i).filter((i) => !encima.has(i) && queda(i) > 0 && !brokeDone && !grandes.has(i) && !((sale[i] as number) >= 0 && enGrandes().has(i)));
      if (parada) {
        const alto = altoDelRenglon, fondo = fondoDelPiso();
        // Con poca gente, cada quien tiene su lugar en el piso.
        if (n <= EN_EL_PISO) resto.forEach((i, j) => poner(i, g.w * ((i % 3) + 0.5) / 3, fondo - (Math.ceil(n / 3) - Math.floor(i / 3)) * alto, 500 - j, queda(i), false, enElPiso[i]?.texto));
        else if (fallen.length) {
          // Con mucha, desde que alguien ya tiene su dulce: quienes acaban de atajar y a quienes todavía no se nombró, se las haya visto en las gradas o no, y quienes
          // esperan y no entran en las gradas, en el orden en que les toca entrar (`siguienteEspera`). Una parte queda siempre para las primeras (`paraQuienAtaja`).
          // Los renglones se llenan desde abajo: cuando un nombre se va, los de arriba bajan deslizándose (`pinata-piso.ts`).
          const conGrande = enGrandes(), enElPisoVa = (i: number): boolean => !encima.has(i) && !grandes.has(i) && !((sale[i] as number) >= 0 && conGrande.has(i));
          const espera = (i: number): boolean => (sale[i] as number) < 0, seLee = (i: number): number => (enElPisoDesde.get(i) ?? -Infinity) + CEDE, seApaga = (desde: number): number => clamp((desde + SE_APAGA - tAll) / SE_APAGA, 0, 1);
          /** Cuánto se ve el nombre de alguien en el piso: a quien atajó y esperó un lugar, lo que tarda en leerse. */
          const seVeAbajo = (i: number): number => Math.min(corridos.has(i) ? clamp((tAll - (enElPisoDesde.get(i) ?? 0)) / SE_PRENDE, 0, 1) : 1, espera(i) ? 1 : Math.min(Math.max(queda(i), seApaga(seLee(i))), seApaga(cedeDesde.get(i) ?? Infinity)));
          const ancho = g.w / 3, cajas = [...grandes.values()], tapada = (fila: number, c: number): boolean => cajas.some((q) => q.x < (c + 1) * ancho && q.x + q.w > c * ancho && q.y < fondo - fila * alto - 5 * k && q.y + q.h > fondo - (fila + 1) * alto);
          // Quien atajó tiene poco tiempo: si la ficha grande de otra persona le cae encima antes de que se lo lea, va a otro lugar.
          const tapado = (q: EnElPiso): boolean => !espera(q.id) && tAll < Math.max(sale[q.id] as number, enElPisoDesde.get(q.id) ?? 0) + CEDE && Array.from({ length: q.ancho }, (_, c) => q.columna + c).some((c) => tapada(q.fila, c));
          delPiso = delPiso.filter((q) => {
            const sigue = enElPisoVa(q.id) && (espera(q.id) ? !seLoVe(q.id) : (seVeAbajo(q.id) > 0 || tAll < seLee(q.id))), seCorre = tapado(q);
            // Quien pasó del piso a las gradas todavía no atajó: cuando le caiga, se la nombra.
            if (seCorre || (!sigue && espera(q.id))) enElPisoDesde.delete(q.id);
            if (seCorre) corridos.add(q.id);
            return sigue && !seCorre;
          });
          const filas = caben / 3, entrar = (i: number): boolean => {
            if (!sumarAlPiso(delPiso, filas, i, enElPiso[i]?.columnas ?? 1, tAll, tapada)) return false;
            enElPisoDesde.set(i, tAll);
            return true;
          };
          const suyo = (i: number): number => enElPiso[i]?.columnas ?? 1, estan = new Set(delPiso.map((q) => q.id)), atajaron = fallen.filter((i) => tAll < (sale[i] as number) + TODAVIA && enElPisoVa(i) && !estan.has(i) && !enElPisoDesde.has(i));
          // Primero quienes esperan, que se quedan más: así van abajo, y cuando se va el nombre de quien atajó no queda un hueco. Pero nunca sacándole el lugar a quien acaba de atajar.
          const esperan = resto.filter((i) => espera(i) && !seLoVe(i)), deEspera = caben - paraQuienAtaja(caben, esperan.length), libres = libresEnElPiso(delPiso, filas, tAll, tapada) - atajaron.reduce((s, i) => s + suyo(i), 0);
          let usan = delPiso.reduce((s, q) => s + (espera(q.id) ? q.ancho : 0), 0), tope = Math.min(deEspera, usan + libres), noEntran = false;
          for (const i of esperan) {
            if (estan.has(i)) continue;
            if (usan + suyo(i) <= tope && entrar(i)) usan += suyo(i);
            else noEntran = true;
          }
          noEntran &&= usan < deEspera;
          const sinLugar = atajaron.filter((i) => !entrar(i)).length > 0;
          // Si hay quien espere su lugar, quien ya atajó lo deja de a poco, apenas se vio que tiene su dulce y que su nombre perdió el color.
          if (sinLugar || noEntran) for (const { id } of delPiso) if (!espera(id) && !cedeDesde.has(id) && tAll >= Math.max((llega[id] as number) + YA_LO_TIENE, seLee(id))) cedeDesde.set(id, tAll);
          // Ninguno se mueve apenas aparece, ni mientras su persona ataja o está por atajar, ni cuando ya se está yendo.
          acomodarElPiso(delPiso, filas, tAll, (i) => tAll < (enElPisoDesde.get(i) ?? 0) + SE_QUEDA || (espera(i) ? tAll + BAJA >= (caeA.get(i) ?? Infinity) : tAll < (llega[i] as number) || seVeAbajo(i) < 1), tapada);
          const entra = clamp((tAll - (sale[fallen[0] as number] as number)) / 0.35, 0, 1);
          for (const q of delPiso) {
            const { fila, columna } = porDondeVa(q, tAll);
            // Si la ficha grande de alguien le cae encima, la espera donde está: corrido taparía a la gente.
            poner(q.id, (g.w * (columna + q.ancho / 2)) / 3, fondo - (fila + 1) * alto, 560 - 3 * q.fila - q.columna, Math.min(entra, seVeAbajo(q.id)), false, enElPiso[q.id]?.texto, 0, columnaDelPiso(q.ancho));
          }
        }
      } else {
        // Quien pega y quien viene a tomar el palo llevan el suyo encima de la cabeza.
        const conPalo = new Set([pega(), ...pases.filter((p) => tAll >= p.at + PASE.sale && tAll < p.at + PASE.da).map((p) => p.a)]);
        const enFila = (f: number): { i: number; q: EnPantalla }[] => resto.map((i) => ({ i, q: dondeSeVe(i) })).filter((a): a is { i: number; q: EnPantalla } => a.q?.fila === f && !conPalo.has(a.i)).sort((a, b) => a.q.x - b.q.x);
        const renglon = (i: number): number => renglones.get(i) ?? 0;
        // Del medio para afuera: si dos nombres del mismo renglón no entran, el de afuera se corre, y así cada uno sigue al pie del suyo.
        const kid = cajaDeQuienPega();
        for (const lado of [-1, 1]) for (const r of [0, 1]) {
          let tope = lado < 0 ? kid.x - 4 * k : -Infinity;
          for (const { i, q } of enFila(0).filter((a) => Math.sign(lugares2D.get(a.i)?.x ?? 1) === lado && renglon(a.i) === r).sort((a, b) => lado * (a.q.x - b.q.x))) {
            const f = ficha(i, corto(i), escala), x = lado < 0 ? Math.max(f.w / 2, Math.min(q.x, tope - f.w / 2)) : Math.min(g.w - f.w / 2, Math.max(q.x, tope + f.w / 2));
            tope = x + (lado * f.w) / 2 + lado * 4 * k;
            poner(i, x, q.pie + 5 * k + r * (f.h + 3 * k), 600, queda(i));
          }
        }
        // Con más gente de la que entra con su nombre, la fila de la banca lo lleva recién cuando ataja.
        for (const { i, q } of enFila(1)) if (n <= CON_NOMBRE || (sale[i] as number) >= 0) poner(i, q.x, q.arriba + 4 * k - renglon(i) * (ficha(i, corto(i), escala).h + 3 * k), 550, queda(i), true);
        for (const i of conPalo) {
          const qp = resto.includes(i) ? dondeSeVe(i) : null;
          if (qp) poner(i, qp.x - 20 * k, qp.arriba - 6 * k, 640, queda(i), true);
        }
        // Los de más atrás, recién cuando atajan.
        const lejos = resto.filter((i) => (sale[i] as number) >= 0 && !conPalo.has(i) && (dondeSeVe(i)?.fila ?? 9) > 1), cap = capRecent(lejos.map((id) => ({ id, seq: fallen.indexOf(id) })), NOMBRES_A_LA_VEZ);
        cap.shown.forEach((i, j) => {
          const q = dondeSeVe(i);
          if (q) poner(i, q.x, q.arriba - 3 * k, 300 - j, queda(i), true);
        });
        if (cap.more > 0) masDeEstos(cap.more, k, escala, g.w);
      }
    }
    const contador = { x: 22 * k, y: S.top() + 10 * k, w: Math.max(counter.width + medidasContador(k).aire, reservaDeMarcas(n, k, g.w, ...lugarDeMarcas()).ancho) + 5 * k, h: medidasContador(k).alto + 5 * k + marcasH };
    const palabra = S.palabra.caja(), duras = phase === "crown" ? [] : [contador, ...(brokeDone || parada ? [] : [cajaDeQuienPega()]), ...(palabra ? [palabra] : []), ...grandes.values()];
    nombresDeQuienesSiguen.clear();
    for (const o of layoutLabels(items, { w: g.w, h: g.h, top: S.top(), bottom: S.bottom() }, brokeDone ? [] : [cajaDeLaPina()], duras)) {
      if (o.id === MAS) {
        seVen.add(MAS);
        moreBadge.position.set(o.x, o.y);
        continue;
      }
      const f = fichas.get(o.id);
      if (!f) continue;
      // Los de quienes siguen no se apagan: si la ficha grande de otra persona les cae encima, se corren (`duras`).
      if ((sale[o.id] as number) < 0) nombresDeQuienesSiguen.set(o.id, { x: o.x, y: o.y, w: f.w, h: f.h });
      f.c.alpha = (alfa.get(o.id) ?? 1) * seVeElNombre({ x: o.x, y: o.y, w: f.w, h: f.h }, grandes.values(), luzQueMas, quedan() <= POCAS || (sale[o.id] as number) >= 0);
      // Un nombre blanco es de alguien que sigue. Quien ya tiene su dulce lo pierde, en el piso y encima de la cabeza, como en su ficha grande.
      f.c.tint = (sale[o.id] as number) >= 0 ? NOMBRE_SIN_COLOR : 0xffffff;
      if (f.c.alpha > 0.02) seVen.add(o.id);
      f.c.position.set(o.x, o.y + f.h / 2);
    }
  }
  /** «+12»: cuántos más acaban de atajar su dulce y no entran con su nombre. */
  const MAS = -100000;
  function masDeEstos(cuantos: number, k: number, escala: number, w: number): void {
    const bh = 24 * k * escala;
    if (moreN !== cuantos) {
      moreN = cuantos;
      moreTxt.text = `+${cuantos}`;
      const bw = moreTxt.width + 18 * k;
      moreTxt.position.set(9 * k, bh / 2);
      moreBg.clear().roundRect(3 * k, 3 * k, bw, bh, 6 * k).fill(INK).roundRect(0, 0, bw, bh, 6 * k).fill(YELLOW).stroke({ width: 2 * k, color: INK });
    }
    const bw = moreTxt.width + 18 * k;
    items.push({ id: MAS, x: w - bw - 12 * k, y: S.top() + 56 * k, w: bw + 3 * k, h: bh + 3 * k, priority: 100 });
  }

  // `?auditar=nino`: la prueba del niño (`scripts/audit-nino.mjs`) lee del plan quiénes siguen adentro, cuánto falta y qué pasó. Solo lee.
  exponerNino({
    forma: "de-pie",
    duracion: T_CROWN,
    t: () => tAll,
    verdad: () => {
      // Adónde mirar: la piñata mientras cuelga, y el medio, donde bajan las luces, cuando ya se abrió. Lo decide la cámara, que el plan no conoce.
      const g = G(), q = brokeDone ? { x: g.ax, y: altura(120) } : pinPos();
      const s = cam.toScreen(q.x, q.y, S.sw(), S.sh());
      const asoma = story.arc === "susto" ? { idx: peekIdx, desde: T_PEEK + ASOMA_DESPUES } : null;
      return respuestasPinata({ n, ganador: winnerIdx, rival: rivalIdx, palos: swings, tRotura: T_BREAK, tCartel: T_CROWN, asoma }, tAll, lugarDe(s.x, s.y, S.sw(), S.sh()));
    },
  });

  // Para el auditor de emoción y para la escena de quien ganó: dónde está, con su estrella, en la pantalla.
  const deQuienGana = (): Caja | null => (phase !== "crown" ? null : v3 ? v3.cajaDestacada() : caja2D());
  S.ganadorEn(deQuienGana, deQuienGana, () => ({ activa: phase === "crown", tiempo: tAll, fase: phase }));

  /* ---------------------------------------------------------------- el 3D */
  /** Las luces de la rotura, con para quién es cada una recién cuando ya baja a sus manos: primero las estrellas, y el último dulce al final. */
  function lucesDe(): Luz3D[] {
    if (!brokeDone) return [];
    const luz = (estrella: boolean, quien: number, hora: number): Luz3D => ({ estrella, llega: hora, para: tAll >= hora - BAILE.manos ? quien : -1 });
    return [...premiados.map((i, j) => luz(true, i, llegaEstrella[j] ?? T_CROWN)), ...(premiados.includes(rivalIdx) ? [] : [luz(false, rivalIdx, T_CROWN)])];
  }
  /** El palo que está dando quien pega: el gesto dura un segundo, y al final, cuando van más seguidos, lo que hay entre uno y otro. */
  const golpeDe = (t: number): EntradaPinata["chico"]["golpe"] => {
    for (const [j, s] of swings.entries()) {
      const hueco = Math.min(1, 0.96 * Math.min(s.at - (swings[j - 1]?.at ?? -9), (swings[j + 1]?.at ?? T_BREAK) - s.at)), avance = 0.5 + (t - s.at) / hueco;
      if (avance > 0 && avance < 1) return { avance, hace: t - s.at, erra: s.miss };
    }
    // El último, el que la abre.
    const avance = 0.5 + (t - T_BREAK) / 0.96;
    return avance > 0 && avance < 1 && nHits >= 0 ? { avance, hace: t - T_BREAK, erra: false } : null;
  };
  const mundo3D = { piso: 0, R: 0, k: 1, ks: 1, top: 0, restY: 0 };
  const olla3D = { x: 0, y: 0, rot: 0, escX: 1, escY: 1, ver: true, grietas: 0 };
  const cuerda3D = { x: 0, y: 0 };
  // Lo que se le pasa a la vista en cada cuadro (`src/games/tres/pinata-3d.ts`). No lleva quién gana.
  const ronda3D: Ronda3D = { nombres: names, colores, pega: primera, pases, caidas: swings.flatMap((s) => s.drop.map((quien) => ({ quien, at: s.at }))), estrellas: K, sale, llega, faltan: null, desde: 0, corren: [], luces: [], ritmo: paceFactor(), asoma: null };
  function frame3D(): void {
    if (!v3) return;
    const g = G(), p = pinPos();
    Object.assign(mundo3D, { piso: g.floor, R: g.R, k: g.k, ks: g.ks, top: S.top(), restY: g.restY });
    Object.assign(olla3D, { x: p.x, y: p.y, rot: pin.rotation, escX: pin.scale.x, escY: pin.scale.y, ver: !brokeDone, grietas: crackLevel });
    cuerda3D.x = g.ax;
    cuerda3D.y = g.ay - 200 * g.k;
    const asoma = story.arc === "susto" && !brokeDone && tAll >= T_PEEK && tAll < T_PEEK + ASOMADO ? { quien: peekIdx, cuanto: Math.sin(Math.PI * ((tAll - T_PEEK) / ASOMADO)) } : null;
    // Quiénes faltan se dice cuando ya se ve: cuando salió el último dulce que soltó un palo.
    Object.assign(ronda3D, { faltan: lastSaid2 || brokeDone ? faltan : null, desde: lastSaid2 ? said2At : T_BREAK, corren: brokeDone ? corren() : [], luces: lucesDe(), asoma, miran: aQuienMiran(tAll, salen, enGrandes()) });
    const e: EntradaPinata = {
      ...entradaBase(S, tAll),
      fase: phase === "dead" ? "crown" : phase,
      mundo: mundo3D,
      olla: olla3D,
      cuerda: cuerda3D,
      chico: { busca: kidX + p.x - kidSpot(p.x, p.y), vueltas: tAll < SPIN_T0 ? 0 : spinAt(tAll), inclina: kid.rotation, paso: kidPose.gait, amp: kidPose.amp, mareo: kidPose.dizzy, golpe: golpeDe(tAll) },
      ronda: ronda3D,
      golpes: blows.filter((b) => tAll - b.at < 1.5).map((b) => ({ edad: tAll - b.at, x: b.x, y: b.y, semilla: b.seed })),
      rotura: brokeDone ? tAll - T_BREAK : -1,
      corona: tAll - T_CROWN,
    };
    if (phase === "crown" && alMedioVa()) {
      // El cartel ya está puesto (`draw`): se mide a quien gana como lo va a dibujar el 3D con esta cámara, se despeja, y el cuadro se
      // dibuja con la cámara despejada. Dos veces: si el despeje achica la escena, la perspectiva no se achica igual, y la segunda medida
      // la termina de acomodar (si ya cabe, no mueve nada). Medir no dibuja: el cuadro se dibuja una sola vez.
      for (let paso = 0; paso < 2; paso++) {
        S.despejarGanador(v3.cajaParaDespejar(e) ?? caja2D(), HOLGURA_3D);
        e.cam = entradaBase(S, tAll).cam;
      }
    }
    v3.frame(e);
  }

  /** Lo que la palabra de la sala no tapa, en píxeles de la pantalla: la piñata con sus picos, quien pega con su palo, el contador y la ficha de a quién le toca. */
  function cajasDeLaPalabra(): Rect[] {
    const cb = counterRoot.getBounds();
    return [cajaDeLaPina(), cajaDeQuienPega(), { x: cb.x, y: cb.y, w: cb.width, h: cb.height }, ...grandes.values()];
  }

  S.run((dt, now) => {
    medidas = null;
    tAll += dt;
    phase = tAll < T_HANG ? "hang" : tAll < T_BREAK ? "hits" : tAll < T_CROWN ? "break" : "crown";
    script();
    acc += dt;
    let guard = 0;
    while (acc >= DT && guard++ < 12) {
      step(DT);
      acc -= DT;
    }
    if (acc > DT) acc = 0;
    S.breath(tAll, T_CROWN);
    if (phase === "crown") {
      crown();
      tHold += dt * paceFactor();
    }
    direct();
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    cambiarLugares();
    if (pega() !== anotada) S.mark("pega", String((anotada = pega())));
    salen = salenAhora();
    draw(now);
    frame3D();
    // Con el cuadro ya puesto se sabe dónde está cada quien: los nombres van después.
    nombrar();
    // La palabra de la sala, con la escena ya puesta: nunca tapa la piñata, a quien pega ni el contador.
    // Las dos veces en el mismo lugar, donde entra grande: en el piso vacío de adelante.
    const libre = S.sh() - S.bottom() - S.top();
    const centro = S.portrait() ? { x: S.sw() / 2, y: S.top() + libre * 0.42 } : { x: S.sw() / 2, y: S.top() + libre * 0.89 };
    if (S.palabra.viva(tAll)) S.palabra.cuadro(tAll, cajasDeLaPalabra(), centro);
    else S.palabra.cuadro(tAll);
    if (tHold >= WINNER_HOLD) {
      phase = "dead";
      S.cleanup();
    }
  });
}
