import { THEMES } from "../themes";
import type { ControlPrevia } from "../../ui/vistas-previas";

/**
 * Escenas pequeñas del panel de elección, una por juego del selector, sin estadio, sonido ni datos del sorteo.
 * Son demostraciones dibujadas cuadro a cuadro, no capturas desplazadas: cada una muestra la acción de su juego.
 * La carrera reutiliza el dibujo de la llama del motor 2D. Las demás reducen su escena a la mecánica visible
 * (la argolla, los trompos, los papelitos, los gajos, el monte, las flores y las canicas).
 *
 * Muestran la acción y nunca un resultado, porque el show no decide nada y la vista previa no puede parecer que elige.
 * Nadie llega a la meta, la ruleta no termina de frenar y ningún carril, color ni persona va adelante de forma fija.
 * Lo que cambia de una apertura a la otra (quién arranca adelante, dónde queda la ruleta, a qué agujero va la argolla,
 * qué flores caen) sale de un contador por juego, nunca de `Math.random`. El panel corta a los ocho segundos del
 * primer cuadro y devuelve la captura.
 */
type Context = CanvasRenderingContext2D;
/** `turn`: cuántas veces se montó antes este juego en la página. Es lo que cambia entre una apertura y la otra. */
type Scene = (c: Context, seconds: number, ink: string, turn: number) => void;
const TAU = Math.PI * 2;
const COLORS = ["#8759d6", "#ef769c", "#26a89d", "#f4b544", "#df7948", "#72a2da"];
const color = (i: number): string => COLORS[i % COLORS.length]!;
const clamp = (n: number): number => Math.max(0, Math.min(1, n));

/** Lo que dura la vista previa (`segundos` en `ui/vistas-previas.ts`): la carrera reparte su recorrido en este tiempo. */
export const RACE_SECONDS = 8;
/** Dónde está la meta de la carrera, en el dibujo de 320 x 180. */
export const RACE_FINISH = 292;
/** Dónde larga la cola de cada llama. */
export const RACE_START = 26;
/**
 * La escala de la llama en la escena: su dibujo mide 22 de la cola a la punta del hocico y 26 de la oreja a las patas.
 * En 1, cada llama mide lo que su carril menos un hueco, y se lee también en la tarjeta de un celular.
 */
export const LLAMA_SCALE = 1;
/** Dónde terminan los cerros, dónde arranca el primer carril y cuánto hay de un carril al siguiente. */
export const RACE_HORIZON = 80;
export const RACE_LANE_TOP = 84;
export const RACE_LANE_GAP = 32;
/** Los gajos de la ruleta. El puntero está arriba, fijo. */
export const WHEEL_SLICES = 18;
/** Los seis agujeros de la mesa del sapo. */
const HOLES: readonly (readonly [number, number])[] = [[90, 99], [160, 99], [230, 99], [90, 134], [160, 134], [230, 134]];
/** A qué agujero va cada tiro, salteando de un lado al otro de la mesa: no hay un agujero de siempre. */
const THROWS = [2, 3, 1, 5, 0, 4];

/**
 * Dónde va la llama del carril `lane` a los `seconds` segundos. Las tres corren a la misma velocidad y cada una tiene
 * su fase, repartidas en tercios: se pasan por turnos y cada una va adelante el mismo tiempo, y ninguna afloja tanto
 * como para quedarse quieta. Largan parejas y llegan parejas al corte, a más de un cuerpo de la meta. `turn` cambia
 * quién arranca adelante en cada apertura.
 */
export function raceX(lane: number, seconds: number, turn: number): number {
  const run = Math.min(Math.max(seconds, 0), RACE_SECONDS);
  const swing = 12 * Math.sin((Math.PI * run) / RACE_SECONDS);
  return RACE_START + run * 27 + swing * Math.sin((run * TAU) / 4 + ((lane + turn) * TAU) / 3);
}

/**
 * El giro de la ruleta a los `seconds` segundos, en radianes. Frena sin llegar a pararse: al corte todavía gira, así que
 * la escena no elige ningún gajo. `turn` la arranca siete gajos más allá en cada apertura.
 */
export function wheelRotation(seconds: number, turn: number): number {
  const t = Math.max(seconds, 0);
  return (turn * 7 * TAU) / WHEEL_SLICES + 0.45 * t + (4.6 / 0.55) * (1 - Math.exp(-0.55 * t));
}

/** El círculo de tiza de Bolillas en el dibujo de 320 x 180: centro y radios, visto un poco de costado como en el juego. */
export const BOLILLAS_CENTER = { x: 160, y: 102 } as const;
export const BOLILLAS_RX = 116;
export const BOLILLAS_RY = 58;
/** El radio de una canica y el de la que tira la mano, en el dibujo. */
export const MARBLE_R = 8;
export const SHOOTER_R = 7;
/** Cuántos tiros entran antes del corte: salen tres de las seis y quedan tres en el círculo, nunca una sola. */
export const BOLILLAS_SHOTS = 3;
/** Cada cuánto entra un tiro, lo que vuela la canica de la mano y lo que rueda la que sale, en segundos. */
const SHOT_EVERY = 2.6;
const SHOT_FLIGHT = 0.9;
const SHOT_ROLL = 1;
/** Las seis canicas en ronda, a siete décimos de la tiza: entre vecinas queda lugar para que pase la de la mano. */
const RING_INSET = 0.7;
const RING_ANGLES = [-60, 0, 60, 120, 180, 240].map((g) => (g * Math.PI) / 180);
/** En qué orden salen, salteando de un lado al otro del círculo. `turn` cambia por cuál empieza. */
const KNOCK_ORDER = [0, 3, 1, 4, 2, 5];

/** Una canica de la escena: dónde está, su radio, cuánto se ve y cuál es (0 a 5 en la ronda, -1 la de la mano). */
export interface PreviewMarble {
  x: number;
  y: number;
  r: number;
  alpha: number;
  who: number;
  /** Va por el aire o está en la mano de su dueño: no apoya en la sal. */
  air?: boolean;
}

type Spot = { x: number; y: number };
const ringSpot = (i: number): Spot => {
  const a = RING_ANGLES[i]!;
  return { x: BOLILLAS_CENTER.x + RING_INSET * BOLILLAS_RX * Math.cos(a), y: BOLILLAS_CENTER.y + RING_INSET * BOLILLAS_RY * Math.sin(a) };
};
/** Cuánto hay desde `p`, yendo por `d` (unitario), hasta la tiza: la raíz positiva de la elipse. */
function toChalk(p: Spot, d: Spot): number {
  const px = (p.x - BOLILLAS_CENTER.x) / BOLILLAS_RX, py = (p.y - BOLILLAS_CENTER.y) / BOLILLAS_RY;
  const dx = d.x / BOLILLAS_RX, dy = d.y / BOLILLAS_RY;
  const a = dx * dx + dy * dy, b = 2 * (px * dx + py * dy), c = px * px + py * py - 1;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}
/**
 * El tiro `k` de la apertura `turn`: a qué canica va y por dónde. Entra de costado desde afuera de la tiza, por la
 * tangente de la ronda, así pasa lejos de las demás; toca a la canica con los dos vidrios pegados y ella sigue de largo
 * hasta salir del círculo.
 */
function shot(k: number, turn: number): { target: number; from: Spot; touch: Spot; dir: Spot; out: number; chalk: number } {
  const target = KNOCK_ORDER[(k + turn) % KNOCK_ORDER.length]!;
  const p = ringSpot(target);
  const a = RING_ANGLES[target]!;
  const side = (k + turn) % 2 === 0 ? 1 : -1;
  const tx = -BOLILLAS_RX * Math.sin(a) * side, ty = BOLILLAS_RY * Math.cos(a) * side;
  const length = Math.hypot(tx, ty);
  const dir = { x: tx / length, y: ty / length };
  const back = toChalk(p, { x: -dir.x, y: -dir.y }) + 30;
  const contact = MARBLE_R + SHOOTER_R;
  return {
    target,
    from: { x: p.x - dir.x * back, y: p.y - dir.y * back },
    touch: { x: p.x - dir.x * contact, y: p.y - dir.y * contact },
    dir,
    out: toChalk(p, dir) + OUT_PAST,
    chalk: toChalk(p, dir),
  };
}
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u);

/** Hasta dónde rodaría la que sale si no rebotara en la tiza: de acá sale con cuánta velocidad llega. */
const OUT_PAST = 2.6 * MARBLE_R;
/** Lo que tarda la que rebota en llegar a la mano de su dueño, y lo que mide ahí. */
const BOUNCE = 0.75;
export const HELD_R = 6;
/** Lo que mide el color de la que salió y lo que tarda en abrirse. */
export const STAIN_R = 15;
const STAIN_TIME = 0.5;

/** Los seis dueños, detrás del círculo: el de la canica `i`, del lado por donde sale la suya. */
const OWNER_ANGLES = [-25, -51, -103, -77, -129, -155].map((g) => (g * Math.PI) / 180);
const ownerSpot = (i: number, away: number): Spot => {
  const a = OWNER_ANGLES[i]!;
  return { x: BOLILLAS_CENTER.x + (BOLILLAS_RX + 1.4 * away) * Math.cos(a), y: BOLILLAS_CENTER.y + (BOLILLAS_RY + away) * Math.sin(a) };
};
/** Donde la levanta su dueño: arriba de su cabeza. */
const heldSpot = (i: number): Spot => {
  const p = ownerSpot(i, 10);
  return { x: p.x, y: p.y - 27 };
};
/** Para qué lado se abre el arco de cada una, así pasa por donde no hay otra canica. */
const BOUNCE_BEND = [14, 30, 34, -34, -30, -14];
/** Cuándo toca la tiza la que sale en el tiro `k`: la cuenta de `easeOut` al revés. */
const chalkTime = (k: number, s: ReturnType<typeof shot>): number => k * SHOT_EVERY + SHOT_FLIGHT + SHOT_ROLL * (1 - Math.sqrt(1 - s.chalk / s.out));

/** Los seis dueños a los `seconds` segundos: dónde pisan y cuánto levantaron la mano, de 0 a 1. La levantan cuando la suya vuelve. */
export function bolillasOwners(seconds: number, turn: number): { x: number; y: number; who: number; raised: number }[] {
  return RING_ANGLES.map((_, i) => {
    const k = Array.from({ length: BOLILLAS_SHOTS }, (_x, j) => j).find((j) => shot(j, turn).target === i);
    const raised = k === undefined ? 0 : clamp((seconds - chalkTime(k, shot(k, turn)) - BOUNCE + 0.35) / 0.3);
    return { ...ownerSpot(i, 10), who: i, raised };
  });
}

/** El color de cada canica que volvió a su dueño: se abre en la sal, delante de él, y se queda hasta el corte, como en el juego. */
export function bolillasStains(seconds: number, turn: number): { x: number; y: number; r: number; who: number }[] {
  const out: { x: number; y: number; r: number; who: number }[] = [];
  for (let k = 0; k < BOLILLAS_SHOTS; k++) {
    const s = shot(k, turn), u = clamp((seconds - chalkTime(k, s) - BOUNCE) / STAIN_TIME);
    if (u > 0) out.push({ ...ownerSpot(s.target, 4), r: STAIN_R * easeOut(u), who: s.target });
  }
  return out;
}

/**
 * Lo que se ve a los `seconds` segundos de la apertura `turn`: las seis canicas (la que sale rebota en la tiza y vuelve a la mano
 * de su dueño, que la levanta) y la de la mano mientras tira. Nadie desaparece: quien sale deja el lugar más lindo. Tres tiros y nada
 * más: al corte quedan tres adentro, y cuáles cambia con la apertura. Sin azar: todo sale de la hora y del contador.
 */
export function bolillasMarbles(seconds: number, turn: number): PreviewMarble[] {
  const t = Math.max(0, seconds);
  const out: PreviewMarble[] = [];
  const knocked = new Map<number, { k: number; s: ReturnType<typeof shot> }>();
  for (let k = 0; k < BOLILLAS_SHOTS; k++) {
    const s = shot(k, turn);
    knocked.set(s.target, { k, s });
  }
  for (let i = 0; i < RING_ANGLES.length; i++) {
    const p = ringSpot(i);
    const hit = knocked.get(i);
    if (!hit) {
      out.push({ ...p, r: MARBLE_R, alpha: 1, who: i });
      continue;
    }
    const u = clamp((t - (hit.k * SHOT_EVERY + SHOT_FLIGHT)) / SHOT_ROLL);
    const d = Math.min(hit.s.chalk, easeOut(u) * hit.s.out);
    const x = p.x + hit.s.dir.x * d, y = p.y + hit.s.dir.y * d, back = clamp((t - chalkTime(hit.k, hit.s)) / BOUNCE);
    if (back <= 0) {
      out.push({ x, y, r: MARBLE_R, alpha: 1, who: i });
      continue;
    }
    const held = heldSpot(i), bend = 4 * back * (1 - back) * BOUNCE_BEND[i]!;
    out.push({ x: x + (held.x - x) * back + bend, y: y + (held.y - y) * back, r: MARBLE_R + (HELD_R - MARBLE_R) * back, alpha: 1, who: i, air: true });
  }
  // La de la mano: vuela hasta tocar a la que va a salir, se queda donde tocó y se apaga.
  const k = Math.floor(t / SHOT_EVERY);
  if (k < BOLILLAS_SHOTS) {
    const s = shot(k, turn);
    const local = t - k * SHOT_EVERY;
    if (local <= SHOT_FLIGHT + 0.6) {
      const f = easeOut(clamp(local / SHOT_FLIGHT));
      out.push({ x: s.from.x + (s.touch.x - s.from.x) * f, y: s.from.y + (s.touch.y - s.from.y) * f, r: SHOOTER_R, alpha: 1 - clamp((local - SHOT_FLIGHT) / 0.6), who: -1 });
    }
  }
  return out;
}

function oval(c: Context, x: number, y: number, rx: number, ry: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}
function line(c: Context, x: number, y: number, xx: number, yy: number, ink: string, width = 2): void {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(xx, yy);
  c.stroke();
}
/** Una persona de Bolillas, parada en la sal. Levanta el brazo cuando su canica vuelve. */
function owner(c: Context, x: number, y: number, i: number, raised: number): void {
  const skin = ["#f4d7aa", "#c98d62", "#e3b184"][i % 3]!, hair = ["#3a2b22", "#1f1a24", "#7a4a2c"][(i * 2) % 3]!;
  oval(c, x + 2, y + 1, 9, 3, "#a58cb8");
  line(c, x - 3, y - 5, x - 3, y, "#3b3350", 3);
  line(c, x + 3, y - 5, x + 3, y, "#3b3350", 3);
  oval(c, x, y - 8, 6, 6.5, color(i));
  for (const side of [-1, 1]) line(c, x + side * 5, y - 11, x + side * (8 - 4 * raised), y - 6 - 16 * raised, skin, 2.6);
  oval(c, x, y - 17.5, 6.2, 6, skin);
  oval(c, x, y - 20.4, 6.4, 3.8, hair);
  oval(c, x - 2.2, y - 16.8, 0.9, 1.2, "#231c2e");
  oval(c, x + 2.2, y - 16.8, 0.9, 1.2, "#231c2e");
}
/** Una persona con su vela, parada en su hoja. Dormida, se acurruca bajo las luciérnagas. */
function vigil(c: Context, x: number, y: number, i: number, t: number, asleep: number): void {
  oval(c, x, y + 4, 21, 5, "#2f7a58");
  if (asleep >= 1) {
    oval(c, x + 4, y - 5, 15, 8, "#6d7f2a");
    oval(c, x - 13, y - 6, 7, 7, "#f4d7aa");
    for (let k = 0; k < 9; k++) oval(c, x - 6 + (k * 7) % 22, y - 9 + (k * 5) % 9, 1.6, 1.6, Math.sin(t * 2 + k + i) > -0.3 ? "#f1ff9a" : "#b7c94a");
    return;
  }
  oval(c, x, y - 9, 8, 11, color(i));
  oval(c, x, y - 24 + asleep * 3, 7, 7, "#f4d7aa");
  oval(c, x, y - 28 + asleep * 3, 7, 4, "#3a2b22");
  line(c, x + 9, y - 10, x + 9, y - 17, "#fff4d8", 3);
  if (asleep <= 0) oval(c, x + 9, y - 21, 2.4, 4 + Math.sin(t * 9 + i), "#ffc25a");
}

const scenes: Record<string, Scene> = {
  race(c, t, ink, turn) {
    // Tres carriles y la meta, con la llama del propio dibujo de la carrera. Nadie la cruza: ver `raceX`.
    c.fillStyle = "#8e9b87";
    c.beginPath(); c.moveTo(0, 65); c.lineTo(65, 20); c.lineTo(115, 65);
    c.lineTo(185, 12); c.lineTo(260, 65); c.lineTo(320, 28); c.lineTo(320, RACE_HORIZON); c.lineTo(0, RACE_HORIZON); c.fill();
    for (let i = 0; i < 3; i++) {
      const y = RACE_LANE_TOP + i * RACE_LANE_GAP;
      line(c, 15, y + 25 * LLAMA_SCALE, 305, y + 25 * LLAMA_SCALE, ink, 1);
      const x = raceX(i, t, turn);
      // Las patas van con lo que avanza: la que afloja da pasos más lentos y no corre en el lugar.
      THEMES.andes.drawRunner(c, x, y, LLAMA_SCALE, color(i), (x - RACE_START) / 3 + i);
    }
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? "#ffffff" : "#191919";
      c.fillRect(RACE_FINISH, RACE_HORIZON + i * 8, 8, 8);
    }
  },
  sapo(c, t, ink, turn) {
    // La mesa con sus agujeros y la argolla que vuela y entra, cada tiro en otro agujero.
    c.fillStyle = "#aa7044"; c.fillRect(55, 75, 210, 80);
    line(c, 65, 155, 65, 175, ink, 7); line(c, 255, 155, 255, 175, ink, 7);
    for (const [x, y] of HOLES) oval(c, x, y, 15, 8, "#32291f");
    oval(c, 160, 73, 23, 17, "#429b76");
    oval(c, 149, 61, 5, 6, "#e9eaa0"); oval(c, 171, 61, 5, 6, "#e9eaa0");
    oval(c, 160, 78, 12, 6, "#182e25");
    const p = (t % 2.4) / 2.4;
    const [hx, hy] = HOLES[THROWS[(Math.floor(t / 2.4) + turn) % THROWS.length]!]!;
    c.strokeStyle = "#ffdc6a"; c.lineWidth = 4;
    c.beginPath(); c.ellipse(35 + (hx - 35) * p, 159 + (hy - 159) * p - 90 * Math.sin(p * Math.PI), 11 * (1 - p * 0.35), 5, p * 4, 0, TAU); c.stroke();
  },
  trompo(c, t, ink) {
    // Cuatro trompos que giran juntos y a la misma velocidad: ninguno alcanza ni atraviesa a otro. Se dibujan de atrás
    // hacia adelante, así el de adelante tapa al de atrás.
    oval(c, 160, 118, 125, 35, "#bb976d");
    const tops = [0, 1, 2, 3]
      .map((i) => {
        const a = t * 1.9 + (i * TAU) / 4;
        return { i, x: 160 + Math.cos(a) * (70 - t * 3), y: 104 + Math.sin(a) * 22 };
      })
      .sort((a, b) => a.y - b.y);
    for (const { i, x, y } of tops) {
      c.save(); c.translate(x, y); c.rotate(Math.sin(t * 5 + i) * 0.15);
      c.fillStyle = color(i); c.beginPath(); c.moveTo(-17, 0); c.lineTo(0, 30); c.lineTo(17, 0); c.closePath(); c.fill();
      oval(c, 0, 0, 17, 7, color(i));
      line(c, Math.sin(t * 14 + i) * 12, -4, 0, 24, ink, 2);
      line(c, 0, -10, 0, -4, ink, 3); c.restore();
    }
  },
  pinata(c, t, ink) {
    const x = 160 + Math.sin(t * 2.5) * 15;
    line(c, 160, 0, x, 55, ink);
    // La piñata se abre y suelta papelitos, no una miniatura que oscila entera.
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      c.fillStyle = color(i); c.beginPath(); c.moveTo(x, 75);
      c.lineTo(x + Math.cos(a - 0.3) * 24, 75 + Math.sin(a - 0.3) * 24);
      c.lineTo(x + Math.cos(a) * 44, 75 + Math.sin(a) * 44);
      c.lineTo(x + Math.cos(a + 0.3) * 24, 75 + Math.sin(a + 0.3) * 24); c.fill();
    }
    oval(c, x, 75, 23, 23, "#e66e98");
    for (let i = 0; i < 12; i++) {
      const fall = clamp((t - 1.5 - i * 0.15) / 3);
      if (!fall) continue;
      c.save(); c.translate(x + Math.sin(i * 4) * fall * 100, 85 + fall * 80); c.rotate(t + i);
      c.fillStyle = color(i); c.fillRect(-5, -3, 10, 6); c.restore();
    }
    line(c, 255, 135, x + 20 + Math.sin(t * 3) * 25, 95, "#9d714d", 6);
  },
  wheel(c, t, ink, turn) {
    // Gajos que giran y frenan debajo de un puntero fijo, sin pararse: ver `wheelRotation`.
    const rotation = wheelRotation(t, turn);
    for (let i = 0; i < WHEEL_SLICES; i++) {
      const a = rotation + i * TAU / WHEEL_SLICES;
      c.fillStyle = color(i); c.beginPath(); c.moveTo(160, 92); c.arc(160, 92, 73, a, a + TAU / WHEEL_SLICES); c.closePath(); c.fill();
      line(c, 160, 92, 160 + Math.cos(a) * 73, 92 + Math.sin(a) * 73, ink, 1);
    }
    oval(c, 160, 92, 10, 10, "#fff4d8");
    c.fillStyle = ink; c.beginPath(); c.moveTo(150, 9); c.lineTo(170, 9); c.lineTo(160, 34); c.fill();
  },
  guajojo(c, t) {
    // La noche en vela: el ave en su tronco, con la luna atrás, y cada quien en su hoja con su vela. Canta, y cuando calla abre los
    // ojos y su luz pasa por todos. A quién le gana el sueño cambia con la vuelta, y nadie gana.
    c.fillStyle = "#16345e"; c.fillRect(0, 0, 320, 180);
    c.fillStyle = "#0d2440"; c.fillRect(0, 96, 320, 84);
    oval(c, 160, 44, 38, 38, "#f6efd8");
    for (let i = 0; i < 7; i++) line(c, 160 - 30 + i * 4, 104 + i * 9, 160 + 30 - i * 4, 104 + i * 9, "#8fa9c4", 1);
    line(c, 160, 70, 160, 104, "#6d5946", 14);
    oval(c, 160, 58, 14, 27, "#85735d");
    oval(c, 160, 36, 19, 11, "#85735d");
    const watching = t % 4 > 2.5, singing = !watching && t % 4 > 0.6;
    for (const x of [148, 172]) oval(c, x, 34, 6, watching ? 7 : 1.4, "#f8d35c");
    if (singing) oval(c, 160, 44, 9, 3 + 3 * Math.abs(Math.sin(t * 5)), "#7a2a34");
    const round = Math.floor(t / 4), nods = round % 5;
    for (let i = 0; i < 5; i++) {
      const asleep = i === nods ? clamp((t % 4 - 3.2) / 0.5) : i === (nods + 4) % 5 && round > 0 ? 1 - clamp((t % 4 - 0.8) / 0.5) : 0;
      vigil(c, 160 + (i - 2) * 58, 150 + (i % 2) * 14, i, t, asleep);
    }
    if (watching) {
      // La mirada pasa por todos y sigue de largo: no se detiene en nadie.
      const sweep = 20 + 280 * ((t % 4) - 2.5) / 1.5;
      c.fillStyle = "rgba(248, 211, 92, 0.16)";
      c.beginPath(); c.moveTo(160, 34); c.lineTo(sweep - 28, 180); c.lineTo(sweep + 28, 180); c.fill();
    }
  },
  toborochi(c, t, ink, turn) {
    oval(c, 160, 133, 18, 41, "#9b7568");
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i + 0.5) * Math.PI / 7;
      const wind = Math.sin(t * 2) * 6;
      const x = 160 + Math.cos(a) * 101 + wind, y = 112 + Math.sin(a) * 75;
      line(c, 160, 128, x, y, "#9b7568", 4);
      // Caen unas flores y las demás siguen en la copa. Cuáles caen cambia con la apertura.
      const falling = (i + turn) % 3 === 0 ? clamp((t - 2.5 - i * 0.2) / 3) : 0;
      const fx = x + falling * 22, fy = y + falling * 92;
      for (let petal = 0; petal < 5; petal++) oval(c, fx + Math.cos(petal * TAU / 5) * 7, fy + Math.sin(petal * TAU / 5) * 7, 6, 6, color(1));
      oval(c, fx, fy, 4, 4, "#ffda77");
    }
    // El colibrí visita las flores que siguen en la copa.
    const x = 150 + Math.sin(t * 1.4) * 70, y = 52 + Math.cos(t * 2) * 10;
    oval(c, x, y, 8, 4, "#26a89d");
    line(c, x + 6, y, x + 18, y - 2, ink, 1);
    oval(c, x - 3, y - 5, 4, 4 + Math.abs(Math.sin(t * 30)) * 6, "#8bcbb9");
  },
  bolillas(c, t, ink, turn) {
    // El círculo de tiza en el Salar, seis canicas en ronda y, detrás, sus dueños. Desde afuera entra la de la mano, toca a una
    // de costado y la saca: rebota en la tiza y vuelve a la mano de su dueño, que la levanta, y su color se abre en la sal delante
    // de él. Tres tiros y nada más: al corte quedan tres adentro, y cuáles cambia con la apertura.
    oval(c, BOLILLAS_CENTER.x, BOLILLAS_CENTER.y + 4, BOLILLAS_RX + 34, BOLILLAS_RY + 22, "#ecd6e2");
    for (const s of bolillasStains(t, turn)) {
      c.globalAlpha = 0.8;
      oval(c, s.x, s.y, s.r, s.r * 0.6, color(s.who));
      c.globalAlpha = 0.55;
      oval(c, s.x, s.y, s.r * 0.66, s.r * 0.4, "#ffffff");
      c.globalAlpha = 0.9;
      oval(c, s.x, s.y, s.r * 0.42, s.r * 0.25, color(s.who));
    }
    c.globalAlpha = 1;
    c.strokeStyle = "#d42a86";
    c.lineWidth = 3;
    c.beginPath(); c.ellipse(BOLILLAS_CENTER.x, BOLILLAS_CENTER.y, BOLILLAS_RX, BOLILLAS_RY, 0, 0, TAU); c.stroke();
    for (const p of bolillasOwners(t, turn)) owner(c, p.x, p.y, p.who, p.raised);
    // La que va por el aire, encima de las demás.
    for (const m of bolillasMarbles(t, turn).sort((a, b) => Number(a.air ?? false) - Number(b.air ?? false))) {
      if (m.alpha <= 0) continue;
      c.globalAlpha = m.alpha;
      if (!m.air) oval(c, m.x + 1.5, m.y + m.r * 0.75, m.r * 0.9, m.r * 0.4, "#a58cb8");
      oval(c, m.x, m.y, m.r, m.r, m.who < 0 ? "#e8f1f4" : color(m.who));
      c.strokeStyle = ink;
      c.lineWidth = 1;
      c.stroke();
      oval(c, m.x - m.r * 0.35, m.y - m.r * 0.35, m.r * 0.3, m.r * 0.3, "#ffffff");
    }
    c.globalAlpha = 1;
  },
};

/** Cuánto pasa como mínimo entre dos cuadros: unos treinta por segundo, la mitad de una pantalla común. */
export const FRAME_MS = 30;
/** Cuántas veces se montó cada juego en esta página: la vuelta que le toca a su escena. */
const turns = new Map<string, number>();

/**
 * Monta la escena de un juego en el canvas. Un único reloj por escena, que dibuja unos treinta cuadros por segundo, y
 * pausar no acumula tiempo fuera de vista. El tema se lee al montar y cuando cambia (el de la página o el del sistema),
 * no en cada cuadro. Parar suelta el reloj y esas dos escuchas. No pide nada a la red ni abre audio.
 */
export function montar(game: string, canvas: HTMLCanvasElement): ControlPrevia {
  const draw = Object.hasOwn(scenes, game) ? scenes[game] : undefined;
  const c = canvas.getContext("2d");
  if (!draw || !c) throw new Error("Vista previa no disponible");
  const turn = turns.get(game) ?? 0;
  turns.set(game, turn + 1);
  const root = document.documentElement;
  const scheme = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  let dark = false;
  let stopped = false;
  let paused = false;
  let frame = 0;
  let previous: number | undefined;
  let seconds = 0;
  const readTheme = (): void => {
    const theme = root.dataset.theme;
    dark = theme === "dark" || (theme !== "light" && scheme?.matches === true);
  };
  const paint = (): void => {
    c.save();
    c.scale(canvas.width / 320, canvas.height / 180);
    c.fillStyle = dark ? "#222b32" : "#fff4df";
    c.fillRect(0, 0, 320, 180);
    draw(c, seconds, dark ? "#f4e8d1" : "#393530", turn);
    c.restore();
  };
  // Un cambio de tema se ve enseguida, también en una escena pausada: no queda un cuadro del otro tema a la vista.
  const onTheme = (): void => {
    if (stopped) return;
    readTheme();
    paint();
  };
  readTheme();
  scheme?.addEventListener?.("change", onTheme);
  const themeAttribute = typeof MutationObserver === "function" ? new MutationObserver(onTheme) : null;
  themeAttribute?.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  const tick = (now: number): void => {
    if (stopped || paused) return;
    frame = requestAnimationFrame(tick);
    if (previous !== undefined) {
      const elapsed = now - previous;
      if (elapsed < FRAME_MS) return;
      seconds += Math.min(0.1, Math.max(0, elapsed / 1000));
    }
    previous = now;
    paint();
  };
  paint();
  frame = requestAnimationFrame(tick);
  return {
    parar() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(frame);
      scheme?.removeEventListener?.("change", onTheme);
      themeAttribute?.disconnect();
    },
    pausar() { paused = true; previous = undefined; cancelAnimationFrame(frame); },
    reanudar() {
      if (stopped || !paused) return;
      paused = false;
      frame = requestAnimationFrame(tick);
    },
  };
}
