import { conMundo } from "../cara";
import { LEGIBLE, escalaChipLegible } from "./letra";
import { Container, Graphics, Sprite } from "pixi.js";
import { T, getLang, t } from "../../i18n";
import { paceFactor, setGameLength, type Beacon } from "../../state";
import { beep, fanfare, note } from "../../sound";
import { enOrden, writeStory } from "../drama";
import { WINNER_HOLD, clamp, ease, winnersLabel } from "../overlay";
import { nombreEnCaja, nivelDeTodos, pideCara, planNombres, type Formas } from "../nombres";
import { capRecent, conTitulo, enVuelo, juntar, layoutLabels, listaAdentro, listaCaidos, type LabelItem, type ListaGeo, type Rect } from "./pinata-labels";
import { createPile, shouldSettle, type Pile } from "./pinata-monton";
import { calendarioDePalos, horasDeLaPalabra } from "./pinata-plan";
import { ASOMA_DESPUES, respuestasPinata } from "./pinata-nino";
import { exponerNino } from "./nino";
import { lugarDe } from "./kit/respuestas";
import { pintarMarcas } from "./kit/marcador-vista";
import { reservaDeMarcas, textoMarcador } from "./kit/marcador";
import { CHIP_SCALE, medidasContador, CREAM, INK, MONO, YELLOW, hash, mountPixi, type PixiStage } from "./stage";
import { cajaDelContador, letraDelContador, textoDelContador, placaDelShow } from "../placas";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { decisivo as momentoDecisivo } from "./decisivo";
import type { Caja, Caramelo3D, EntradaPinata, MontajePinata3D, VistaPinata3D } from "../tres/pinata-3d-tipos";
import { HOLGURA_3D } from "./ganador-altura";

/**
 * Piñata.
 *
 * La de las posadas y los cumpleaños: una estrella de siete picos colgada en
 * el patio, con papel picado arriba. Cada nombre es un caramelo adentro. Con
 * cada palo caen algunos, y los que caen quedan afuera. Al final la piñata se
 * rompe y el último caramelo, el que se quedó adentro hasta el final, es el
 * que gana, y baja despacio.
 *
 * El palo no decide nada: el orden en que caen los caramelos está sembrado
 * con la ronda, y la ganadora va primera en esa lista. Los arcos:
 *
 * - **susto**: en los últimos palos se asoma por la rajadura uno de los dos
 *   caramelos que quedan hasta la rotura, y vuelve a entrar. La mitad de las
 *   veces es el ganador: si fuera siempre él, "¡Se agarra X!" lo anunciaba
 *   diez segundos antes del cartel (auditor de delatores, 21 de octubre de 2026).
 * - **remontada**: dos palos al aire antes de los últimos.
 * - **duelo**: quedan dos adentro hasta el golpe final, y cae la rival.
 * - **tapada**: nadie la nombra hasta que se rompe.
 *
 * Desde el 29 de septiembre de 2026 cada palo se siente: una estrella donde
 * pega, papelitos que se desprenden, la piñata que se aplasta y rebota, y la
 * estela del palo. Los caramelos son más grandes, rebotan, ruedan y se apilan
 * en un montoncito que crece (antes quedaban todos en el piso, a una altura
 * al azar), y al romperse la olla se parte en pedazos que salen girando.
 */

const DT = 1 / 120;
const T_HANG = 3.0;
const GRAV = 1500;
/** Falling-candy name chips: how many get their own name, and how long they linger once settled. */
const MAX_FLIGHT_LABELS = 8;
const LINGER = 1.25;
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
interface Candy {
  idx: number; inside: boolean; x: number; y: number; vx: number; vy: number; rot: number; spin: number; settled: boolean; out: number; drawn: boolean;
  /** Order in which it left the piñata (for "most recent first") and when it stopped moving. */
  seq: number; settledAt: number;
  /** Cuándo tocó el piso por primera vez (-1 si todavía no): se asienta a más tardar un rato después. */
  touch: number;
  /** El último tramo, cuando ya se asentó: rueda hasta su lugar en el montón y ahí se queda. */
  slide: { t0: number; x0: number; y0: number; x1: number; y1: number } | null;
}
/** Lo que tarda en rodar a su lugar del montón, en segundos de juego: sin esto saltaba de columna. */
const SLIDE = 0.18;
interface Swing { at: number; miss: boolean; drop: number[]; done: boolean }

export async function pinataPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void, tres?: MontajePinata3D): Promise<void> {
  const winnerIdx = winners[0] ?? 0;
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
  const rivalIdx = n >= 2 ? (story.rival === winnerIdx ? (winnerIdx + 1) % n : story.rival % n) : winnerIdx;

  // El orden de caída: primero los del fondo de la lista, al final la rival.
  const rest = names.map((_, i) => i).filter((i) => i !== winnerIdx && i !== rivalIdx);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j] as number, rest[i] as number];
  }
  const fallOrder = [...rest.reverse()];

  // Los palos: al principio caen muchos, al final de a uno. La rival se queda
  // adentro hasta la rotura. El calendario (cuántos sueltan y cuántos fallan)
  // está en pinata-plan.ts: sin palos vacíos, también con poca gente. Los palos
  // se apuran (de 1,9 a 0,75 s entre uno y otro): con un palo parejo cada 2,3 s
  // reales la sala no sentía que la piñata estaba por ceder (7 de octubre de 2026).
  const base = clamp(5 + Math.floor(n / 6), 5, 9);
  const calendario = calendarioDePalos(fallOrder, base, story.arc === "remontada", T_HANG);
  const swings: Swing[] = calendario.palos.map((p) => ({ ...p, done: false }));
  const tH = calendario.fin;
  const nHits = swings.filter((s) => !s.miss).length;
  const T_BREAK = tH + (story.arc === "duelo" ? 1.2 : 0.6);
  // Rota la piñata, el cartel llega enseguida: el caramelo ganador cae más
  // rápido y toca el piso un poco antes del cartel. Antes eran 3,6 s de
  // caramelo flotando con el resultado ya sabido.
  const T_CROWN = T_BREAK + 2.2;
  setGameLength(T_CROWN, WINNER_HOLD);
  const T_PEEK = swings.filter((s) => !s.miss).at(-2)?.at ?? T_BREAK - 1;
  // La palabra de la sala, «¡DALE, DALE, DALE!», en dos momentos fijos (`horasDeLaPalabra`): con el primer palo, donde antes
  // el relator cantaba una línea, y otra vez al entrar al último tramo.
  const [T_DALE = T_HANG + 0.2, T_DALE_FINAL = Infinity] = horasDeLaPalabra(calendario.palos);

  const candies: Candy[] = names.map((_, i) => ({ idx: i, inside: true, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, settled: false, out: 0, drawn: false, seq: -1, settledAt: -9, touch: -1, slide: null }));
  const winC = candies[winnerIdx] as Candy;
  const rivC = candies[rivalIdx] as Candy;
  // El que se asoma en el susto: la ganadora o la rival, mitad y mitad. Las
  // dos siguen adentro hasta la rotura, así que asomarse no dice quién gana.
  const peekIdx = story.arc === "susto" && rivalIdx !== winnerIdx && rng() < 0.5 ? rivalIdx : winnerIdx;
  const peekC = candies[peekIdx] as Candy;

  let phase: Phase = "hang";
  let tAll = 0, acc = 0, tHold = 0, saidUpTo = -1, lastOutSaid = -9, crackLevel = 0;
  // El momento decisivo (`decisivo.ts`): la rotura, que deja caer a la rival. Hasta ahí quedan dos caramelos adentro, y
  // el que se asoma en el susto es uno de los dos, mitad y mitad. Los otros premios caen sembrados con todos.
  S.decisivoEn(() => tAll, momentoDecisivo(T_BREAK - 0.3));
  let lastCreak = -9, creaks = 0, fallNote = 0, landed = false;
  let theta = 0.34, omega = 0, peekSaid = false, lastSaid2 = false, crowned = false, brokeDone = false, rivalDropped = false, daleFinal = false;
  const inside = (): Candy[] => candies.filter((c) => c.inside);
  /** Cuándo pegó el último palo y dónde, para la estrella y los papelitos. */
  const blows: { at: number; x: number; y: number; seed: number }[] = [];
  let lastBlow = -9;
  /** Quién cayó y en qué orden: alimenta la tira de "cayeron hace poco". */
  let dropSeq = 0;
  const fallen: number[] = [];
  let said2At = -9;
  /** Por dónde van las vueltas que le dan al chico, de 0 a SPINS: arrancan despacio y frenan. */
  const spinAt = (t: number): number => SPINS * ease.inOutCubic(clamp((t - SPIN_T0) / (SPIN_T1 - SPIN_T0), 0, 1));
  const turnsAt = (t: number): number => Math.floor(spinAt(t));
  /** Cuántas vueltas ya sonaron. */
  let spinsDone = 0;
  /** El tamaño de un caramelo: más grandes que antes, que se leían como puntitos. */
  const candySize = (): number => clamp(Math.sqrt(1 / n) * 70 * S.u(), 12 * S.u(), 26 * S.u());
  /**
   * El montón del piso, de arena (`pinata-monton.ts`): el caramelo que se
   * asienta rueda a la columna vecina más baja mientras la suya quede más alta
   * que el talud, y sube su columna medio caramelo. Antes cada uno subía la
   * suya uno entero y con doscientos quedaban torres de treinta caramelos, un
   * bosque de columnas en el celular (revisión de juegos, 20 de octubre de 2026).
   * Se arma con la pantalla, en `build`.
   */
  let monton: Pile = createPile(candySize(), 20 * S.u(), S.sw() - 20 * S.u());

  /* -------------------------------------------------------------- geometría */
  const G = (): { w: number; h: number; k: number; ax: number; ay: number; L: number; floor: number; R: number; ks: number; ky: number; handY: number; reach: number; restY: number } => {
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
  /** Lo que `drawKid` puso en el cuadro (el ángulo del palo, el mareo, el paso): el 3D lo dibuja tal cual. */
  const kidPose = { a: 0, dizzy: 0, gait: 0, amp: 0 };
  /** La vista 3D, si está prendida y arrancó. Con ella, el 2D apaga su fondo, su piso y sus figuras (`apagar2D`). */
  let v3: VistaPinata3D | null = null;
  let winBig = 0;
  /** El caramelo ganador del 2D (escondido con el 3D) en la pantalla: solo el caramelo y su contorno, sin halo ni chips. */
  const caja2D = (): Caja => {
    const b = winnerCandy.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  };
  /**
   * Con el 3D en el celular apaisado, el despeje del cartel y del relator se mide sobre el caramelo que dibuja el 3D, con
   * su cámara (`frame3D`). En el 2D, en retrato y en la pantalla grande, sobre el caramelo del 2D, como antes.
   */
  const despejaEl3D = (): boolean => !!v3 && v3.despejaDestacada(S.sw(), S.sh());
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
    const sz = candySize();
    for (const c of candies) {
      if (c.inside || c.settled) continue;
      c.out += dt;
      if (c.slide) {
        // Ya se asentó: rueda hasta su lugar del montón, gira lo que avanza, y queda.
        const s = c.slide;
        const f = clamp((tAll - s.t0) / SLIDE, 0, 1);
        const e = ease.inOutCubic(f);
        const nx = s.x0 + (s.x1 - s.x0) * e;
        c.rot += (nx - c.x) / Math.max(1, sz);
        c.x = nx;
        c.y = s.y0 + (s.y1 - s.y0) * e;
        if (f >= 1) {
          c.slide = null;
          c.settled = true;
          c.settledAt = tAll;
        }
        continue;
      }
      // El caramelo ganador baja despacio, pero llega al piso antes del cartel.
      c.vy += GRAV * g.k * dt * (c === winC ? 0.32 : 1);
      if (c === winC) c.vy = Math.min(c.vy, 300 * g.k);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      // El piso es el montón: la columna donde cae.
      const col = monton.colOf(c.x);
      const ground = g.floor - sz * 0.62 - (c === winC ? 0 : monton.heightAt(col));
      if (c.y >= ground) {
        c.y = ground;
        if (c.touch < 0) c.touch = tAll;
        if (c === winC && !landed) {
          // El golpe del ganador va en el primer toque, a la vista: esperar a
          // que se aquietara lo hacía sonar con el cartel ya puesto.
          landed = true;
          beep(note(0), 0.25, "triangle", 0.07);
          beep(note(10), 0.12, "triangle", 0.04);
          cam.punch(0.05);
        }
        if (c.vy > 150 * g.k) {
          // Rebota con lo que le queda, y el golpe lo hace girar.
          c.vy *= -0.42;
          c.vx *= 0.75;
          c.spin = c.vx / Math.max(1, sz) + (hash(c.idx, 9) - 0.5) * 6;
        } else {
          c.vy = 0;
          // En la ladera del montón resbala hacia el lado más bajo.
          const slope = monton.heightAt(col - 1) - monton.heightAt(col + 1);
          c.vx += slope * 6 * dt * g.k;
          c.vx *= 0.9;
          // Rueda: gira lo que avanza.
          c.spin = c.vx / Math.max(1, sz);
          // Se asienta cuando casi no se mueve, o a más tardar un rato después
          // de tocar el piso: antes, en una ladera empinada, había caramelos que
          // no se asentaban nunca y seguían con su nombre (pantalla-9).
          if (shouldSettle(c.vx, g.k, tAll - c.touch)) {
            if (c === winC) {
              c.settled = true;
              c.settledAt = tAll;
            } else {
              // Rueda a la columna más baja que el talud le deja, y reserva su
              // lugar ya: el que cae detrás lo encuentra ocupado.
              const spot = monton.settle(col, c.vx > 0 ? 1 : c.vx < 0 ? -1 : hash(c.idx, 11) < 0.5 ? -1 : 1);
              const x1 = monton.centerOf(spot.col) + (hash(c.idx, 12) - 0.5) * sz * 0.5;
              c.slide = { t0: tAll, x0: c.x, y0: c.y, x1, y1: g.floor - sz * 0.62 - spot.base };
              c.vx = 0;
            }
          }
        }
      }
      if (c.x < 20 * g.k || c.x > g.w - 20 * g.k) {
        c.x = clamp(c.x, 20 * g.k, g.w - 20 * g.k);
        c.vx *= -0.6;
      }
    }
  }

  function drop(ids: number[], strong: boolean): void {
    const p = pinPos();
    const g = G();
    if (ids.length) lastDropAt = tAll;
    for (const id of ids) {
      const c = candies[id] as Candy;
      if (!c.inside) continue;
      c.inside = false;
      c.seq = dropSeq++;
      if (c !== winC) fallen.push(id);
      c.x = p.x + (hash(id, 1) - 0.5) * g.R * 0.8;
      c.y = p.y + g.R * 0.5;
      c.vx = (hash(id, 2) - 0.5) * (strong ? 900 : 520) * g.k;
      c.vy = -(120 + hash(id, 4) * 260) * g.k;
      c.spin = (hash(id, 5) - 0.5) * 18;
    }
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
    for (const c of candies) if (c !== winC && c.inside) drop([c.idx], true);
    brokeDone = true;
    rivalDropped = true;
    // Saltado, el arpegio de la caída, el golpe del piso y las vueltas del
    // chico no suenan todos juntos encima de la fanfarria.
    landed = true;
    fallNote = 8;
    spinsDone = SPINS;
    const g = G();
    winC.inside = false;
    winC.x = g.w / 2;
    winC.y = g.floor;
    winC.settled = true;
    tAll = T_CROWN;
    phase = "crown";
    crown();
  };

  function script(): void {
    const cues: [number, () => void][] = [
      [0.05, () => {
        S.say(t("cPinHang"), 0.1);
        // Arriba la piñata: tres notas que suben mientras la cuelgan.
        [5, 7, 9].forEach((d, i) => setTimeout(() => beep(note(d), 0.12, "triangle", 0.04), 120 + i * 140));
      }],
      [1.3, () => {
        S.say(T[getLang()].cPinCount(n), 0.15);
        // Los caramelos traquetean adentro.
        for (let i = 0; i < 6; i++) setTimeout(() => beep(note(10 + (i % 3)), 0.04, "square", 0.025), 200 + i * 90);
      }],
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
      drop(s.drop, crackLevel > nHits - 2);
      for (let i = 0; i < Math.min(8, s.drop.length); i++) setTimeout(() => beep(note(10 + (i % 5)), 0.03, "triangle", 0.028), 90 + i * 40);
      const left = inside().length;
      if (s.drop.length > 0 && tAll - lastOutSaid > 1.2) {
        lastOutSaid = tAll;
        const nm = corto;
        const w = 0.5 + 0.2 * (1 - left / n);
        // Uno: su nombre. Dos o tres: todos en una línea. Más: el primero y
        // cuántos más. Si cae un co-ganador, no se lo nombra al salir: sale con su
        // premio (sección 10 de la auditoría: la piñata no nombra a un co-ganador al salir).
        const premiados = s.drop.filter((id) => winners.indexOf(id) > 0);
        if (premiados.length) S.say(T[getLang()].cPinPrize(premiados.length), w);
        else if (s.drop.length === 1) S.say(T[getLang()].cPinOut(nm(s.drop[0] as number)), w);
        else if (s.drop.length <= 3) S.say(T[getLang()].cPinOutMany(s.drop.map(nm)), w);
        else if (crackLevel === 1) S.say(t("cPinRain"), 0.45);
        else S.say(T[getLang()].cPinOutMore(nm(s.drop[0] as number), s.drop.length - 1), w);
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
    if (story.arc === "susto" && !peekSaid && tAll >= T_PEEK + 0.35) {
      peekSaid = true;
      S.say(T[getLang()].cPinAlmost(corto(peekIdx)), 0.8);
      beep(note(14), 0.1, "square", 0.05);
      setTimeout(() => beep(note(9), 0.12, "sine", 0.04), 110);
    }
    if (!lastSaid2 && inside().length === 2 && n > 2 && tAll >= T_HANG) {
      lastSaid2 = true;
      said2At = tAll;
      if (story.arc !== "tapada") S.say(T[getLang()].cPinLast(...enOrden(corto(winnerIdx), corto(rivalIdx))), 0.8);
    }
    if (!brokeDone && tAll >= T_BREAK) {
      brokeDone = true;
      S.say(t("cPinBreak"), 0.95, true);
      // La rotura en capas: el golpe, la lluvia de caramelos y el papel. Antes
      // era una nota apenas más fuerte que un palo.
      beep(note(0), 0.45, "square", 0.09);
      beep(note(5), 0.3, "square", 0.06);
      for (let i = 0; i < 10; i++) setTimeout(() => beep(note(10 + (i % 5)), 0.04, "triangle", 0.03), i * 35);
      [15, 17, 18].forEach((d, i) => setTimeout(() => beep(note(d), 0.12, "triangle", 0.035), 120 + i * 60));
      cam.punch(0.12).shake(14 * G().k);
      // La rival cae primero, rápido; la ganadora después, despacio.
      if (rivC !== winC && rivC.inside) {
        drop([rivalIdx], true);
        rivalDropped = true;
      }
    }
    if (brokeDone && !winC.inside && !landed) {
      // Mientras baja, un arpegio que sube: el que bajaba aflojaba la tensión
      // justo antes del cartel. El golpe del piso va en `step`, en el primer toque.
      const want = Math.floor((tAll - T_BREAK - 0.35) / 0.22);
      while (fallNote < want && fallNote < 8) {
        beep(note(6 + fallNote), 0.14, "triangle", 0.03 + 0.003 * fallNote);
        fallNote++;
      }
    }
    if (brokeDone && winC.inside && tAll >= T_BREAK + 0.35) {
      const p = pinPos();
      winC.inside = false;
      winC.x = p.x;
      winC.y = p.y + G().R * 0.3;
      winC.vx = 0;
      winC.vy = -140 * G().k;
      winC.spin = 2.5;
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
  let candyG!: Graphics;
  /** El caramelo de quien gana, aparte: su contorno es lo que `despejarGanador` separa del cartel y del relator. */
  let winnerCandy!: Graphics;
  let glow!: Graphics;
  let pile!: Graphics;
  let counter!: ReturnType<PixiStage["text"]>;
  let counterBox!: Graphics;
  let counterMarcas!: Graphics;
  /** El contador con su fila de marcas, y lo que ocupa la fila de alto (con su aire): lo que los nombres no pueden tapar. */
  let counterRoot!: Container;
  let marcasH = 0;
  let chipLayer!: Container;
  /**
   * La lista de los caídos: una fila por nombre, la más nueva arriba a la
   * izquierda, hasta `lista.cap`; el resto, un "+N". Se escribe solo cuando
   * cambia (cada caída, y el resaltado de la última, 1,2 s).
   */
  /**
   * La cara de cada caramelo: el avatar de su dueño, encima del caramelo. Se
   * crea la primera vez que el caramelo se ve. Antes eran manchas de colores
   * iguales, y con doscientos no se distinguía uno de otro.
   */
  let faceLayer!: Container;
  const candyFaces = new Map<number, Sprite>();
  type Fila = { c: Container; bg: Graphics; sq: Graphics; cara: Sprite; tx: ReturnType<PixiStage["text"]> };
  /** Los que cayeron (a la derecha) y los que siguen adentro (a la izquierda, o en el mismo lugar en un celular): cada lista con su título. */
  let lista!: ListaGeo;
  /** Cada nombre como va en las listas, todos en la misma forma. */
  let enLista: { texto: string; escala: number }[] = [];
  /** A alguno no le alcanza lo que entra («María G.» tres veces): entonces todas las filas llevan la cara en lugar del color. */
  let carasEnLista = false;
  let listaRows: Fila[] = [];
  let listaMore!: ReturnType<PixiStage["text"]>;
  let listaTit!: ReturnType<PixiStage["text"]>;
  let listaKey = "";
  let listaAd!: ListaGeo;
  let listaAdRows: Fila[] = [];
  const listaPlacas = new Map<ReturnType<PixiStage["text"]>, Graphics>();
  let listaAdTit!: ReturnType<PixiStage["text"]>;
  /** Los rectángulos de las listas que se ven, para que los nombres que vuelan no las pisen. */
  let listasVistas: Rect[] = [];
  /** Cuándo cayó el último caramelo (para resaltarlo en la lista). */
  let lastDropAt = -9;
  const chipOf = new Map<number, Container>();
  /** Tamaño de cada chip, medido una sola vez (medir un Container en cada frame sale caro). */
  const chipDim = new Map<number, { w: number; h: number }>();
  let moreBadge!: Container;
  let moreBg!: Graphics;
  let moreTxt!: ReturnType<PixiStage["text"]>;
  let moreN = -1;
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
    const g = G();
    const k = g.k;
    for (const c of [S.bg, S.scene, S.hud]) c.removeChildren().forEach((x) => x.destroy({ children: true }));
    chipOf.clear();
    chipDim.clear();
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
    candyG = new Graphics();
    winnerCandy = new Graphics();
    pile = new Graphics();
    // El montón crece caramelo a caramelo y nunca se borra: en "auto", PixiJS
    // lo deja de dibujar en lote al pasar los 400 vértices, y en el cuadro de ese
    // cambio la placa llegó a dibujar una franja de colores desde el palo hasta
    // una esquina (auditor exigente, 21 de octubre de 2026, a los 31 s). Siempre
    // aparte, ese cambio no existe.
    pile.context.batchMode = "no-batch";
    glow = new Graphics();
    kid = makeKid();
    pin = makePinata(g.R);
    cracks = new Graphics();
    pin.addChild(cracks);
    fx = new Graphics();
    faceLayer = new Container();
    candyFaces.clear();
    S.scene.addChild(wall, garland, pile, glow, rope, pin, pieces, candyG, winnerCandy, faceLayer, kid, fx);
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
    // La interfaz: la cuenta y la lista de los que quedan adentro.
    counterBox = new Graphics();
    counter = S.text("", { fontFamily: letraDelContador(), fontSize: medidasContador(k).fuente, fontWeight: "700", fill: S.dark ? CREAM : INK });
    counter.anchor.set(0.5);
    counterMarcas = new Graphics();
    counterRoot = new Container();
    counterRoot.addChild(counterBox, counter, counterMarcas);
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
    // La lista de los caídos (ver `drawLista`): filas fijas, que se llenan solas,
    // con la letra de lo que se lee desde el fondo y tan anchas como el nombre
    // más largo de la lista.
    const phone = g.w <= 520;
    const letraLista = S.letra(LEGIBLE.sec);
    const medida = S.text("", { fontSize: letraLista, fontWeight: "800" });
    let anchoLista = 0;
    const mide = (s: string): number => {
      medida.text = s;
      return medida.width;
    };
    // La forma de los nombres de las listas es una para todos: la que le entra al nombre típico en lo más ancha que puede ser la
    // columna, que es lo que sobra de pedirla enorme.
    const lugar = listaCaidos({ w: g.w, k, top: 0, floor: g.floor, phone, letra: letraLista, ancho: g.w });
    const libre = lugar.colW - lugar.rowH * 0.85 - 10 * k;
    const nivel = nivelDeTodos(formas, libre, mide);
    enLista = formas.map((f) => nombreEnCaja(f, nivel, libre, mide));
    carasEnLista = enLista.some((e, i) => pideCara(formas[i] as Formas, e.texto));
    for (const e of enLista) anchoLista = Math.max(anchoLista, mide(e.texto) * e.escala);
    medida.destroy();
    // En un celular la fila de marcas ocupa casi todo el ancho de arriba y la columna de la derecha empieza debajo de ella.
    marcasH = reservaDeMarcas(n, k, g.w).alto;
    lista = conTitulo(listaCaidos({ w: g.w, k, top: S.top() + (phone ? marcasH : 0), floor: g.floor, phone, letra: letraLista, ancho: anchoLista }));
    // La de los que siguen adentro: en escritorio, del lado contrario, debajo del contador y de su fila de marcas; en un
    // celular no hay lugar para las dos y va donde la de los caídos (se muestra una u otra).
    listaAd = phone ? lista : listaAdentro({ w: g.w, k, floor: g.floor, letra: letraLista, ancho: anchoLista, abajoDe: S.top() + 10 * k + medidasContador(k).alto + marcasH });
    const listaCont = new Container();
    const filas = (geo: ListaGeo): Fila[] => {
      const rows: Fila[] = [];
      for (let i = 0; i < geo.cap; i++) {
        const c = new Container();
        const bg = new Graphics();
        const sq = new Graphics();
        const cara = new Sprite();
        cara.anchor.set(0, 0.5);
        cara.position.set(4, (geo.rowH - 3) / 2);
        const tx = S.text("", { fontSize: geo.letra, fontWeight: "800", fill: S.dark ? CREAM : INK });
        tx.anchor.set(0, 0.5);
        tx.position.set(geo.rowH * 0.85, geo.rowH / 2);
        c.addChild(bg, sq, cara, tx);
        c.position.set(geo.x + (i % geo.cols) * geo.colW, geo.y + Math.floor(i / geo.cols) * geo.rowH);
        c.visible = false;
        listaCont.addChild(c);
        rows.push({ c, bg, sq, cara, tx });
      }
      return rows;
    };
    listaRows = filas(lista);
    listaAdRows = phone ? listaRows : filas(listaAd);
    const titulo = (geo: ListaGeo): ReturnType<PixiStage["text"]> => {
      const tx = S.text("", { fontSize: geo.letra, fontWeight: "900", fill: S.dark ? CREAM : INK });
      tx.anchor.set(0, 0.5);
      tx.position.set(geo.x + 4 * k, geo.y - geo.rowH / 2);
      tx.visible = false;
      // La placa del título: sobre los banderines del celular la letra sola daba 1,9 a 1.
      const placa = new Graphics();
      placa.visible = false;
      listaPlacas.set(tx, placa);
      listaCont.addChild(placa, tx);
      return tx;
    };
    listaPlacas.clear();
    listaTit = titulo(lista);
    listaAdTit = phone ? listaTit : titulo(listaAd);
    listaMore = S.text("", { fontFamily: MONO, fontSize: Math.max(18, LEGIBLE.sec) * k, fontWeight: "800", fill: S.dark ? CREAM : INK });
    listaMore.position.set(lista.x + 4 * k, lista.y + lista.h + 4 * k);
    listaCont.addChild(listaMore);
    S.hud.addChild(listaCont);
    listaKey = "";
    listasVistas = [];
    // El montón se vuelve a armar con la pantalla nueva, en el orden en que se
    // asentaron: cada caramelo queda en el montón de esta pantalla, no donde
    // estaba en la anterior.
    monton = createPile(candySize(), 20 * k, g.w - 20 * k);
    const sz = candySize();
    for (const c of candies) {
      if (c.slide) {
        c.slide = null;
        c.settled = true;
        c.settledAt = tAll;
      }
    }
    for (const c of candies.filter((x) => x.settled && x !== winC).sort((a, b) => a.settledAt - b.settledAt || a.seq - b.seq)) {
      const spot = monton.settle(monton.colOf(clamp(c.x, 20 * k, g.w - 20 * k)), hash(c.idx, 11) < 0.5 ? -1 : 1);
      c.x = monton.centerOf(spot.col) + (hash(c.idx, 12) - 0.5) * sz * 0.5;
      c.y = g.floor - sz * 0.62 - spot.base;
    }
    for (const c of candies) c.drawn = false;
    apagar2D();
  }
  /** Con el 3D, el fondo, el patio, la piñata, el chico y los caramelos los dibuja el 3D; quedan en el 2D las caras, la estrella del golpe, las listas y los nombres. */
  function apagar2D(): void {
    if (!v3) return;
    S.bg.visible = false;
    // El caramelo ganador tampoco se dibuja, pero se sigue midiendo (`getBounds` no mira `renderable`): el 3D lo pone en el mismo lugar y tamaño.
    for (const x of [wall, garland, rope, pin, pieces, candyG, winnerCandy, pile, glow, kid]) x.renderable = false;
  }
  build();
  const crownUI = S.crown(names, winners);
  S.onResize(build);
  v3 = enchufar3D(S, tres, volverA2D) as VistaPinata3D | null;
  apagar2D();
  /** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): el patio, la piñata, el chico y los caramelos del 2D vuelven en el mismo show. */
  function volverA2D(): void {
    v3 = null;
    S.bg.visible = true;
    for (const x of [wall, garland, rope, pin, pieces, candyG, winnerCandy, pile, glow, kid]) x.renderable = true;
  }
  /**
   * La toma de la colgada: la piñata que sube y el chico al que le dan
   * vueltas, los dos en cuadro; al final se arrima a la piñata, que es donde
   * va a pegar. Mira la piñata colgada en su lugar, no la que sube: así se la
   * ve entrar al cuadro.
   */
  function hangShot(t: number): { x: number; y: number; z: number } {
    const g = G();
    const f = ease.inOutCubic(clamp((t - 1.9) / (T_HANG - 1.9), 0, 1));
    const mid = (g.ax + kidSpot(g.ax, g.restY)) / 2;
    // Termina donde empieza la toma de los palos, para que el primero no la sacuda.
    return { x: mid + (g.ax - mid) * 0.7 * f, y: g.restY + g.R * (0.55 + 0.25 * f), z: 1.12 + 0.08 * f };
  }
  {
    const g = G();
    kidX = kidSpot(g.ax, g.restY);
    const s = hangShot(0);
    cam.cut(s.x, s.y, s.z);
  }

  /** La cámara: los dos en la colgada, la piñata de cerca en los palos, más cerca en la rajadura, la rotura abierta y la ganadora. */
  function direct(): void {
    const g = G();
    const p = pinPos();
    if (phase === "hang") {
      const s = hangShot(tAll);
      cam.lookAt(s.x, s.y, s.z, 2.5);
    } else if (phase === "hits") {
      const near = story.arc === "susto" && tAll >= T_PEEK && tAll < T_PEEK + 1.4;
      // Cuando quedan dos adentro, la piñata de cerca: antes la cámara encuadraba
      // el papel picado y dejaba la piñata cortada.
      const dos = tAll - said2At < 1.4;
      // Con dos, el chico tiene que entrar junto a la piñata: si no, la toma de cerca lo corta.
      // El zoom baja solo hasta que entren los dos, de costado y de alto.
      const left = kidX - 40 * g.ks, right = p.x + g.R * 1.75;
      const topY = Math.min(p.y - g.R * 1.2, g.ky - 140 * g.ks), botY = Math.max(p.y + g.R * 1.2, g.ky + 4 * g.ks);
      const bandH = g.h - S.bottom() - 6 * g.k - (S.top() + 6 * g.k);
      const zDos = Math.max(0.8, Math.min(1.6, (g.w - 20 * g.k) / Math.max(1, right - left), bandH / Math.max(1, botY - topY)));
      // Con dos personas no hay palos que suelten caramelos (nHits es cero): sin
      // el tope, el acercamiento salía NaN y la escena quedaba vacía hasta la rotura.
      const z = near ? 1.9 : dos ? zDos : 1.2 + 0.25 * (crackLevel / Math.max(1, nHits));
      let x = p.x, y = p.y + g.R * (near ? 0.4 : 0.8);
      if (dos && !near) {
        x = (left + right) / 2;
        // El par va al centro de la franja libre, entre la barra de arriba y el relator.
        y = (topY + botY) / 2 - ((S.top() + g.h - S.bottom()) / 2 - g.h / 2) / zDos;
      } else if (!near) {
        // Que entre el chico: si mirando la piñata queda afuera, la mira se
        // corre lo justo hacia él, sin sacar de cuadro la punta de la piñata.
        // En un celular le pasaba con cada vaivén.
        const half = g.w / (2 * z) - 10 * g.k;
        x = Math.max(Math.min(x, kidX - 40 * g.ks + half), p.x + g.R * 1.75 - half);
      }
      // En un celular la cámara la sigue más de cerca: con el mismo retraso que
      // en la pantalla grande, la piñata se le escapaba por el costado.
      cam.lookAt(x, y, z, near || dos ? 5 : S.portrait() ? 4 : 2.5);
    } else if (phase === "break") {
      // Un poco por debajo del caramelo y más rápido: con la mira encima y a
      // 2,2 la cámara se atrasaba y el caramelo bajaba hasta quedar detrás de
      // los subtítulos.
      if (!winC.inside) cam.lookAt(winC.x, winC.y + g.R * 0.3, 1.5, 4);
      else cam.lookAt(p.x, p.y, 1.1, 2.5);
    } else {
      // Con tres premios el cartel de la corona es más alto: la escena baja un poco para que no tape la venda del chico.
      const z = 1.3;
      const baja = winners.length > 2 ? 60 * g.k : 0;
      cam.lookAt(winC.x, winC.y - (g.h * 0.14 + baja) / z, z, 1.6);
    }
  }

  function drawCandy(gr: Graphics, x: number, y: number, s: number, rot: number, col: number, alpha: number): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const P = (px: number, py: number): number[] => [x + px * c - py * sn, y + px * sn + py * c];
    gr.poly([...P(-s * 1.05, 0), ...P(-s * 1.6, -s * 0.45), ...P(-s * 1.6, s * 0.45)]).fill({ color: col, alpha });
    gr.poly([...P(s * 1.05, 0), ...P(s * 1.6, -s * 0.45), ...P(s * 1.6, s * 0.45)]).fill({ color: col, alpha });
    gr.ellipse(x, y, s * 1.1, s * 0.72).fill({ color: col, alpha }).stroke({ width: Math.max(1, s * 0.18), color: INK, alpha });
    gr.ellipse(x - s * 0.35 * c, y - s * 0.25, s * 0.28, s * 0.14).fill({ color: 0xffffff, alpha: 0.6 * alpha });
  }

  /**
   * El chico y su palo. El palo sale de sus manos y mide siempre lo mismo: en
   * alto mientras le dan vueltas, atrás cuando toma impulso, en arco hasta la
   * piñata en cada golpe (ya se arrimó a donde la alcanza) y, rota la piñata,
   * arriba. Antes el palo flotaba solo, sin brazos que lo agarraran.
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
    kidPose.a = a;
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
    // Mareado: tres estrellitas que le dan vueltas a la cabeza.
    if (dizzy > 0.05) {
      for (let i = 0; i < 3; i++) {
        const t = tAll * 7 + (i * 2 * Math.PI) / 3;
        kidFx.star(-7 + Math.cos(t) * 20, -146 + Math.sin(t) * 6, 5, 5, 2.2).fill({ color: YELLOW, alpha: dizzy }).stroke({ width: 1.2, color: INK, alpha: dizzy });
      }
    }
  }

  /** Pone la cara del caramelo sobre él (el avatar de su dueño, derecho aunque gire). */
  function placeFace(c: Candy, s: number, alpha: number): void {
    let sp = candyFaces.get(c.idx);
    if (!sp) {
      sp = new Sprite(S.face(names[c.idx] ?? ""));
      sp.anchor.set(0.5);
      faceLayer.addChild(sp);
      candyFaces.set(c.idx, sp);
    }
    sp.visible = true;
    sp.alpha = alpha;
    sp.position.set(c.x, c.y);
    sp.width = sp.height = s * 1.05;
  }

  /**
   * Escribe la lista de los caídos cuando cambia: en cada caída, y para resaltar
   * la última 1,2 s. Con doscientos, cada nombre que cae queda escrito hasta que
   * otros tantos lo empujan; la tira de cinco nombres apagados no alcanzaba.
   */
  function drawLista(): void {
    // Con el cartel del ganador, las listas se van: el cartel tiene el lugar.
    if (phase === "crown" || phase === "dead") {
      if (listaKey !== "oculta") {
        listaKey = "oculta";
        for (const r of [...listaRows, ...listaAdRows]) r.c.visible = false;
        listaMore.visible = listaTit.visible = listaAdTit.visible = false;
        for (const pl of listaPlacas.values()) pl.visible = false;
        listasVistas = [];
      }
      return;
    }
    const len = fallen.length;
    // Rota la piñata, sin resaltar: la rival en amarillo mientras baja el caramelo
    // que gana se leía como la ganadora, y el amarillo es del cartel.
    const hl = len > 0 && tAll - lastDropAt < 1.2 && !brokeDone;
    // Quienes siguen adentro, por su puesto en la lista (no se barajan al caer otro). Con uno solo no hay lista:
    // es la ganadora, y su nombre escrito antes del cartel la delataba.
    const adentro = inside().map((c) => c.idx).sort((x, y) => x - y);
    const verAdentro = adentro.length > 1 && adentro.length <= listaAd.cap && !brokeDone;
    const phone = lista.phone;
    // En un celular se muestra una de las dos (la de adentro mientras entre); en escritorio, las dos.
    // Con la cara nueva del show, la de afuera no va nunca: lo que la sala busca es quién sigue adentro, y cada nombre que cae ya se lee al caer.
    const verCaidos = !(phone && verAdentro) && !conMundo();
    const clave = `${verAdentro ? adentro.join(",") : "-"}|${verCaidos ? len : "-"}|${hl}`;
    if (clave === listaKey) return;
    listaKey = clave;
    const fondo = S.dark ? 0x221a33 : 0xffffff;
    const placaDe = (tx: ReturnType<PixiStage["text"]>): void => {
      const pl = listaPlacas.get(tx);
      if (!pl) return;
      // Con aire de sobra: lo que rodea al texto a tres píxeles tiene que ser la placa y no el borde ni el papel picado de atrás.
      const mx = Math.max(8, 8 * G().k), my = Math.max(6, 6 * G().k);
      if (conMundo()) placaDelShow(pl.clear(), tx.x - mx, tx.y - tx.height / 2 - my, tx.width + 2 * mx, tx.height + 2 * my, 8 * G().k, 1.5 * G().k);
      else pl.clear().roundRect(tx.x - mx, tx.y - tx.height / 2 - my, tx.width + 2 * mx, tx.height + 2 * my, 4).fill(fondo).stroke({ width: 2, color: INK });
      pl.visible = tx.visible;
    };
    const pintar = (rows: Fila[], geo: ListaGeo, ids: number[], resalta: boolean, apagada: boolean): void => {
      rows.forEach((r, i) => {
        const id = ids[i];
        r.c.visible = id !== undefined;
        if (id === undefined) return;
        // El fondo de la fila es siempre opaco (en un celular dejaba ver el papel picado) y lo apagado es solo la letra. La fila
        // resaltada va con tinta sin alfa: crema sobre mostaza daba 1,8 a 1.
        const marcada = i === 0 && resalta;
        r.c.alpha = 1;
        r.tx.alpha = apagada && !marcada ? 0.78 : 1;
        r.tx.style.fill = marcada || !S.dark ? INK : CREAM;
        const enFila = enLista[id] ?? { texto: "", escala: 1 };
        r.tx.text = enFila.texto;
        r.tx.scale.set(enFila.escala);
        r.bg.clear().roundRect(0, 0, geo.colW - 4, geo.rowH - 3, 4).fill(marcada ? YELLOW : fondo).stroke({ width: 2, color: INK });
        r.sq.clear();
        r.cara.visible = carasEnLista;
        if (carasEnLista) {
          r.cara.texture = S.face(names[id] ?? "");
          r.cara.width = r.cara.height = geo.rowH * 0.85 - 8;
        } else r.sq.rect(4, 4, geo.rowH * 0.3, geo.rowH - 11).fill(S.color(id));
      });
    };
    // En un celular las dos listas comparten filas: se apagan todas y se pinta la que toca.
    for (const r of listaRows) r.c.visible = false;
    for (const r of listaAdRows) r.c.visible = false;
    const vistas: Rect[] = [];
    listaTit.visible = listaAdTit.visible = false;
    for (const pl of listaPlacas.values()) pl.visible = false;
    listaMore.visible = false;
    if (verCaidos) {
      pintar(listaRows, lista, fallen.slice(-lista.cap).reverse(), hl, true);
      listaTit.text = t("cPinListaOut");
      listaTit.visible = len > 0;
      placaDe(listaTit);
      listaMore.text = len > lista.cap ? `+${len - lista.cap}` : "";
      listaMore.visible = true;
      if (len > 0) vistas.push({ x: lista.x, y: lista.y - lista.rowH, w: lista.w, h: lista.h + lista.rowH });
    }
    if (verAdentro) {
      pintar(listaAdRows, listaAd, adentro, false, false);
      listaAdTit.text = textoDelContador(t("cPinLeft"));
      listaAdTit.visible = true;
      placaDe(listaAdTit);
      vistas.push({ x: listaAd.x, y: listaAd.y - listaAd.rowH, w: listaAd.w, h: (Math.min(adentro.length, listaAd.cap) + 1) * listaAd.rowH });
    }
    listasVistas = vistas;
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
    // El golpe: la estrella donde pega y los papelitos que se desprenden.
    fx.clear();
    for (const b of blows) {
      const a = tAll - b.at;
      if (a < 0 || a > 0.9) continue;
      if (a < 0.2) {
        const sc = a < 0.05 ? ease.outBack(a / 0.05) : 1 - ease.inOutCubic((a - 0.05) / 0.15);
        const R0 = g.R * 0.55 * sc;
        if (R0 > 0.5) {
          const star: number[] = [];
          for (let i = 0; i < 16; i++) {
            const ang = hash(b.seed, 3) * Math.PI + (i / 16) * Math.PI * 2;
            const rr = i % 2 ? R0 * 0.42 : R0 * (0.85 + 0.3 * hash(b.seed, i));
            star.push(b.x + Math.cos(ang) * rr, b.y + Math.sin(ang) * rr);
          }
          fx.poly(star).fill(YELLOW).stroke({ width: 2.5 * k, color: INK, join: "round" });
          fx.circle(b.x, b.y, R0 * 0.24).fill(0xffffff);
        }
      }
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
    // Los caramelos: los de afuera, cada uno con su color.
    candyG.clear();
    winnerCandy.clear();
    glow.clear();
    const sz = candySize();
    for (const c of candies) {
      if (c.inside || c === winC) continue;
      // Los que ya quedaron quietos se dibujan una vez, en la capa del piso.
      if (c.settled) {
        if (!c.drawn) {
          c.drawn = true;
          drawCandy(pile, c.x, c.y, sz, c.rot, S.color(c.idx), 0.8);
        }
        placeFace(c, sz, 0.8);
        continue;
      }
      drawCandy(candyG, c.x, c.y, sz, c.rot, S.color(c.idx), 1);
      placeFace(c, sz, 1);
    }
    // El caramelo del susto se asoma por la rajadura y vuelve a entrar.
    asoma3D.ver = false;
    if (story.arc === "susto" && peekC.inside && tAll >= T_PEEK && tAll < T_PEEK + 1.2) {
      const f = Math.sin(Math.PI * ((tAll - T_PEEK) / 1.2));
      drawCandy(candyG, p.x + g.R * 0.2, p.y + g.R * (0.7 + 0.5 * f), sz * 1.4, 0.3 * Math.sin(now * 12), S.color(peekIdx), 1);
      Object.assign(asoma3D, { ver: true, x: p.x + g.R * 0.2, y: p.y + g.R * (0.7 + 0.5 * f), tam: sz * 1.4, rot: 0.3 * Math.sin(tAll * 12), color: S.color(peekIdx) });
    }
    if (!winC.inside) {
      const big = sz * (1.8 + (phase === "crown" ? 0.6 * ease.outBack(clamp((tAll - T_CROWN) * 2, 0, 1)) : 0));
      winBig = big;
      glow.circle(winC.x, winC.y, big * 2.4).fill({ color: YELLOW, alpha: 0.28 }).circle(winC.x, winC.y, big * 1.6).fill({ color: YELLOW, alpha: 0.3 });
      drawCandy(winnerCandy, winC.x, winC.y, big, winC.rot, S.color(winnerIdx), 1);
      placeFace(winC, big, 1);
      // El cartel primero, en este mismo cuadro: el caramelo se separa de donde el cartel está ahora, no del anterior.
      if (phase === "crown") crownUI.at(tAll - T_CROWN);
      if (winC.touch >= 0 || phase === "crown") {
        if (!despejaEl3D()) S.despejarGanador(caja2D());
      }
    } else if (phase === "crown") crownUI.at(tAll - T_CROWN);
    drawLista();
    drawLabels(p, g, sz);
    // «QUEDAN 8 DE 18» y, debajo, una marca por persona: un chico cuenta las encendidas sin leer.
    // Queda 1 hasta el golpe: en 0 el cartel aún no llegó y la cuenta decía "0 de 18" delante de quien gana.
    const adentroAhora = Math.max(1, inside().length);
    counter.text = textoDelContador(textoMarcador(t("marcadorQuedan"), adentroAhora, { de: t("marcadorDe"), cuantos: n }));
    const bw = counter.width + medidasContador(k).aire, bh = medidasContador(k).alto;
    counter.position.set(bw / 2, bh / 2);
    cajaDelContador(counterBox, bw, bh, k, S.dark ? 0x221a33 : 0xffffff);
    pintarMarcas(counterMarcas, { total: n, quedan: adentroAhora, k, w: g.w });
    // Con el cartel, la cuenta se va, como en el sapo: "ADENTRO 0 / 18" ya no
    // dice nada, y en un celular el cartel la tapaba a medias.
    if (counter.parent) counter.parent.visible = phase !== "crown";
  }

  /**
   * Los nombres. Cada caramelo que salió y sigue en movimiento lleva su chip
   * (los 8 más recientes; el resto, un "+N"); los que quedan adentro van en una
   * columna lateral, y los caídos, en la lista de `drawLista`. La
   * posición final la decide `layoutLabels`, que es pura: sin solapes y dentro
   * de la pantalla.
   */
  const FLIGHT_KEY = (id: number): number => -1 - id;
  function chipFor(key: number, id: number, scale: number): Container {
    let ch = chipOf.get(key);
    if (!ch) {
      ch = S.chip(corto(id), scale, names[id] ?? "");
      chipOf.set(key, ch);
      chipLayer.addChild(ch);
      chipDim.set(key, { w: ch.width, h: ch.height });
    }
    return ch;
  }
  const items: LabelItem[] = [];
  const alphaOf = new Map<number, number>();
  function drawLabels(p: { x: number; y: number }, g: ReturnType<typeof G>, sz: number): void {
    const k = g.k;
    for (const ch of chipOf.values()) ch.visible = false;
    moreBadge.visible = false;
    if (phase === "crown" || phase === "dead") return;
    const phone = g.w <= 520;
    // Relativos a la base legible (CHIP_SCALE). En un celular iban más grandes
    // que en la pantalla ancha, y con la letra nueva los que vuelan ocupaban
    // media pantalla y tapaban la piñata: ahora, apenas por encima de la base.
    // Nunca por debajo de la regla de la letra de la sala (28 px en 1080, 16 en un celular): 0,85 y 0,9 daban 15,2 y 25,9.
    const piso = escalaChipLegible(S.u());
    const scaleFly = Math.max(phone ? 1 : 1.15, piso);
    const bounds = { w: g.w, h: g.h, top: S.top(), bottom: S.bottom() };
    items.length = 0;
    alphaOf.clear();
    const put = (key: number, x: number, y: number, priority: number, alpha: number, ignoreBlocked = false): void => {
      const d = chipDim.get(key) as { w: number; h: number };
      items.push({ id: key, x, y, w: d.w, h: d.h, priority, ignoreBlocked });
      alphaOf.set(key, alpha);
    };
    // Los que quedan adentro tienen su lista (`drawLista`), con el nombre de cada uno.
    // La ganadora lleva su nombre recién con el golpe del piso: su caramelo toca
    // el suelo y ahí se lee de quién es, un momento antes del cartel. Antes no
    // lo llevaba nunca, y en la tapada con mucha gente su nombre no se leía
    // hasta el cartel (auditor de identificación, 22 de octubre de 2026). Antes
    // del golpe, no: mientras baja nadie la nombra, y la tapada sigue tapada
    // hasta que se rompe la piñata.
    // Desde el contacto, `despejarGanador` presenta el nombre completo y reserva
    // su espacio hasta que sea legible en el cartel. No duplica el chip abreviado.
    // Los que van cayendo (o acaban de quedarse quietos), cada uno con su nombre.
    // Rota la piñata, ninguno hasta el cartel (`enVuelo`): el único nombre en la
    // escena es el de la ganadora, desde el golpe del piso.
    const flying = enVuelo(candies, winnerIdx, tAll, LINGER, brokeDone);
    const cap = capRecent(flying, MAX_FLIGHT_LABELS);
    cap.shown.forEach((id, rank) => {
      const c = candies[id] as Candy;
      const key = FLIGHT_KEY(id);
      chipFor(key, id, scaleFly);
      const q = cam.toScreen(c.x + sz * 1.2, c.y - sz * 1.6, g.w, g.h);
      const left = c.settled ? LINGER - (tAll - c.settledAt) : 1;
      put(key, q.x, q.y - (chipDim.get(key) as { h: number }).h / 2, 500 - rank, left < 0.35 ? Math.max(0, left / 0.35) : 1);
    });
    if (cap.more > 0) {
      if (moreN !== cap.more) {
        moreN = cap.more;
        moreTxt.text = `+${cap.more}`;
        const bh = 24 * k * scaleFly, bw = moreTxt.width + 18 * k;
        moreTxt.position.set(9 * k, bh / 2);
        moreBg.clear().roundRect(3 * k, 3 * k, bw, bh, 6 * k).fill(INK).roundRect(0, 0, bw, bh, 6 * k).fill(YELLOW).stroke({ width: 2 * k, color: INK });
      }
      const bw = moreTxt.width + 18 * k, bh = 24 * k * scaleFly;
      items.push({ id: -100000, x: g.w - bw - 12 * k, y: S.top() + 56 * k, w: bw + 3 * k, h: bh + 3 * k, priority: 100 });
    }
    // La piñata y su colgada son un obstáculo: los nombres se corren de ella si pueden.
    // Rota, el obstáculo es el caramelo ganador que baja: con mucha gente, los
    // nombres de los últimos caídos lo tapaban justo cuando toca el piso.
    const fuera = !winC.inside;
    const ox = fuera ? winC.x : p.x, oy = fuera ? winC.y : p.y, oR = fuera ? sz * 1.8 * 1.6 : g.R * 1.75;
    // Abajo, los flecos de los conos cuelgan más que las puntas.
    const oAbajo = fuera ? oR : g.R * 1.95;
    const a = cam.toScreen(ox - oR, oy - oR, g.w, g.h);
    const b = cam.toScreen(ox + oR, oy + oAbajo, g.w, g.h);
    const blocked: Rect[] = [{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }];
    // Los caramelos de afuera tampoco se tapan, si hay lugar: el nombre de uno
    // que caía se apoyaba encima de la pila del piso y tapaba las caras de los
    // otros ("Ana Vargas" y "Diego Rojas" en la revisión visual del 21 de
    // octubre de 2026). La pila va como unos pocos obstáculos, no uno por caramelo.
    const caramelos: Rect[] = [];
    for (const c of candies) {
      if (c.inside || c === winC) continue;
      const c0 = cam.toScreen(c.x - sz * 1.6, c.y - sz * 0.8, g.w, g.h);
      const c1 = cam.toScreen(c.x + sz * 1.6, c.y + sz * 0.8, g.w, g.h);
      caramelos.push({ x: c0.x, y: c0.y, w: c1.x - c0.x, h: c1.y - c0.y });
    }
    blocked.push(...juntar(caramelos, 4 * k));
    // El chico también, de la cabeza a los pies: ahora se arrima a la piñata, y
    // los nombres de los caramelos que le caen cerca le tapaban las piernas.
    const k0 = cam.toScreen(kidX - 38 * g.ks, g.ky - 140 * g.ks, g.w, g.h);
    const k1 = cam.toScreen(kidX + 26 * g.ks, g.ky + 4 * g.ks, g.w, g.h);
    // El chico y la cuenta no se tapan nunca: si no hay lugar, el nombre no sale.
    const kidRect = { x: Math.min(k0.x, k1.x), y: Math.min(k0.y, k1.y), w: Math.abs(k1.x - k0.x), h: Math.abs(k1.y - k0.y) };
    const counterRect = { x: 22 * k, y: S.top() + 10 * k, w: Math.max(counter.width + medidasContador(k).aire, reservaDeMarcas(n, k, g.w).ancho) + 5 * k, h: medidasContador(k).alto + 5 * k + marcasH };
    // La lista de los caídos tampoco se tapa: los nombres en vuelo buscan otro lugar.
    // La palabra de la sala tampoco, mientras se ve: quien cae ya está en la lista, y un nombre encima dejaba los dos sin leer.
    const palabra = S.palabra.caja();
    for (const o of layoutLabels(items, bounds, blocked, [counterRect, kidRect, ...listasVistas, ...(palabra ? [palabra] : [])])) {
      if (o.id === -100000) {
        moreBadge.visible = true;
        moreBadge.position.set(o.x, o.y);
        continue;
      }
      const ch = chipOf.get(o.id);
      const d = chipDim.get(o.id);
      if (!ch || !d) continue;
      ch.visible = true;
      ch.alpha = alphaOf.get(o.id) ?? 1;
      ch.position.set(o.x, o.y + d.h / 2);
    }
  }

  // `?auditar=nino`: la prueba del niño (`scripts/audit-nino.mjs`) lee del plan quiénes siguen adentro, cuánto falta y qué pasó. Solo lee.
  exponerNino({
    forma: "de-pie",
    duracion: T_CROWN,
    t: () => tAll,
    verdad: () => {
      // Adónde mirar: la piñata mientras sigue colgada, y el caramelo de quien gana cuando ya cayó. Lo decide la cámara, que el plan no conoce.
      const q = winC.inside ? pinPos() : { x: winC.x, y: winC.y };
      const s = cam.toScreen(q.x, q.y, S.sw(), S.sh());
      const asoma = story.arc === "susto" ? { idx: peekIdx, desde: T_PEEK + ASOMA_DESPUES } : null;
      return respuestasPinata({ n, ganador: winnerIdx, rival: rivalIdx, palos: swings, tRotura: T_BREAK, tCartel: T_CROWN, asoma }, tAll, lugarDe(s.x, s.y, S.sw(), S.sh()));
    },
  });

  // Para el auditor de emoción: el caramelo ganador y su nombre, en la pantalla.
  S.ganadorEn(() => {
    if (winC.inside) return null;
    const g = G();
    const z = cam.toScreen(1, 0, g.w, g.h).x - cam.toScreen(0, 0, g.w, g.h).x;
    const r = candySize() * 2.4 * z;
    const s = cam.toScreen(winC.x, winC.y, g.w, g.h);
    let x0 = s.x - r, y0 = s.y - r, x1 = s.x + r, y1 = s.y + r;
    const ch = chipOf.get(FLIGHT_KEY(winnerIdx));
    const d = chipDim.get(FLIGHT_KEY(winnerIdx));
    if (ch && d && ch.visible && ch.alpha > 0.05) {
      x0 = Math.min(x0, ch.x);
      x1 = Math.max(x1, ch.x + d.w);
      y0 = Math.min(y0, ch.y - d.h / 2);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }, () => {
    if (winC.inside) return null;
    // Solo el caramelo dibujado y su contorno: sin halo, chips ni otros caramelos. Con el 3D, el que se ve es el del 3D.
    if (v3) return v3.cajaDestacada();
    return caja2D();
  }, () => ({ activa: winC.touch >= 0 || phase === "crown", tiempo: tAll, fase: phase }));

  /* ---------------------------------------------------------------- el 3D */
  // Lo que se le pasa a la vista en cada cuadro (`src/games/tres/pinata-3d.ts`): lo que este archivo ya calculó, en píxeles
  // del mundo 2D. No lleva quién gana: la ganadora es un caramelo más hasta que se dibuja grande, después de la rotura.
  const car3D: Caramelo3D[] = candies.map((_, i) => ({ dentro: true, x: 0, y: 0, rot: 0, color: S.color(i), tam: 0, ganadora: false }));
  const asoma3D = { ver: false, x: 0, y: 0, tam: 0, rot: 0, color: 0 };
  const mundo3D = { piso: 0, R: 0, k: 1, ks: 1, ky: 0, top: 0, restY: 0 };
  const olla3D = { x: 0, y: 0, rot: 0, escX: 1, escY: 1, ver: true, grietas: 0 };
  const cuerda3D = { x: 0, y: 0 };
  const chico3D = { x: 0, vueltas: 0, inclina: 0, paso: 0, amp: 0, palo: 0, mareo: 0, remera: S.color(3) };
  function frame3D(): void {
    if (!v3) return;
    const g = G();
    const p = pinPos();
    const sz = candySize();
    Object.assign(mundo3D, { piso: g.floor, R: g.R, k: g.k, ks: g.ks, ky: g.ky, top: S.top(), restY: g.restY });
    Object.assign(olla3D, { x: p.x, y: p.y, rot: pin.rotation, escX: pin.scale.x, escY: pin.scale.y, ver: !brokeDone, grietas: crackLevel });
    cuerda3D.x = g.ax;
    cuerda3D.y = g.ay - 200 * g.k;
    Object.assign(chico3D, { x: kidX, vueltas: tAll < SPIN_T0 ? 0 : spinAt(tAll), inclina: kid.rotation, paso: kidPose.gait, amp: kidPose.amp, palo: kidPose.a, mareo: kidPose.dizzy });
    for (const c of candies) {
      const o = car3D[c.idx] as Caramelo3D;
      o.dentro = c.inside;
      if (c.inside) continue;
      o.x = c.x;
      o.y = c.y;
      o.rot = c.rot;
      o.ganadora = c === winC;
      o.tam = c === winC ? winBig : sz;
    }
    const e: EntradaPinata = {
      ...entradaBase(S, tAll),
      fase: phase === "dead" ? "crown" : phase,
      mundo: mundo3D,
      olla: olla3D,
      cuerda: cuerda3D,
      chico: chico3D,
      car: car3D,
      asoma: asoma3D,
      rotura: brokeDone ? tAll - T_BREAK : -1,
      corona: tAll - T_CROWN,
    };
    if (!winC.inside && (winC.touch >= 0 || phase === "crown") && despejaEl3D()) {
      // El cartel ya está puesto (`draw`): se mide el caramelo como lo va a dibujar el 3D con esta cámara, se despeja, y
      // el cuadro se dibuja con la cámara despejada. Si el 3D no lo ve, el caramelo del 2D, como antes. Dos veces: si el
      // despeje achica la escena, la perspectiva del caramelo que gira no se achica igual, y la segunda medida lo
      // termina de acomodar (si ya cabe, no mueve nada). Medir no dibuja: el cuadro se dibuja una sola vez.
      for (let paso = 0; paso < 2; paso++) {
        S.despejarGanador(v3.cajaParaDespejar(e) ?? caja2D(), HOLGURA_3D);
        e.cam = entradaBase(S, tAll).cam;
      }
    }
    v3.frame(e);
  }

  /** Lo que la palabra de la sala no tapa, en píxeles de la pantalla: la piñata con sus picos, el chico con su palo, las listas y el contador. */
  function cajasDeLaPalabra(): { x: number; y: number; w: number; h: number }[] {
    const g = G();
    const p = pinPos();
    const z = cam.toScreen(1, 0, g.w, g.h).x - cam.toScreen(0, 0, g.w, g.h).x;
    const enPantalla = (x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } => {
      const s = cam.toScreen(x, y, g.w, g.h);
      return { x: s.x, y: s.y, w: w * z, h: h * z };
    };
    const r = g.R * 1.9;
    const chico = 175 * g.ks;
    const cb = counterRoot.getBounds();
    return [
      enPantalla(p.x - r, p.y - r, 2 * r, 2 * r),
      enPantalla(kidX - chico * 0.55, g.ky - chico, chico * 1.4, chico),
      ...listasVistas,
      { x: cb.x, y: cb.y, w: cb.width, h: cb.height },
    ];
  }

  S.run((dt, now) => {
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
      if (!rivalDropped && rivC !== winC && rivC.inside) drop([rivalIdx], true);
      rivalDropped = true;
      crown();
      tHold += dt * paceFactor();
    }
    direct();
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    draw(now);
    frame3D();
    // La palabra de la sala, con la escena ya puesta: nunca tapa la piñata, al chico, las listas ni el contador.
    // Las dos veces en el mismo lugar, donde entra grande: en un celular parado, en el piso, debajo de la piñata (arriba están el
    // contador, la lista y los nombres que caen); en una pantalla ancha, a la derecha, debajo de la lista de los que cayeron.
    const libre = S.sh() - S.bottom() - S.top();
    const centro = S.portrait() ? { x: S.sw() / 2, y: S.top() + libre * 0.85 } : { x: S.sw() * 0.855, y: S.top() + libre * 0.72 };
    if (S.palabra.viva(tAll)) S.palabra.cuadro(tAll, cajasDeLaPalabra(), centro);
    else S.palabra.cuadro(tAll);
    if (tHold >= WINNER_HOLD) {
      phase = "dead";
      S.cleanup();
    }
  });
}
