import { Container, Graphics, Text } from "pixi.js";
import { T, getLang } from "../../i18n";
import { quedanDos, textoDeAguayo } from "../pasanaku-textos";
import { auditaCon, paceFactor, setGameLength, type Beacon } from "../../state";
import { beep, beepFor, fanfare, note } from "../../sound";
import { writeStory } from "../drama";
import { nombresDelJuego } from "../nombres";
import { WINNER_HOLD, clamp, ease, winnersLabel } from "../overlay";
import { CREAM, INK, MONO, YELLOW, mountPixi, type PixiStage } from "./stage";

/**
 * Aguayo (antes Pasanaku), en PixiJS, con el director de cámara.
 *
 * El mismo juego de `pasanaku.ts`: los bultos caen sobre el aguayo, se tejen
 * los hilos entre vecinos (las trustlines), la tela se aprieta y los que
 * se caen quedan afuera, hasta que queda uno en el nudo. La física es la
 * misma, a paso fijo y sembrada. Lo nuevo es la cámara: arranca cerca de la
 * tela, se abre cuando caen los bultos, en cada apretón pega un tirón y se
 * acerca un poco más, en el susto va de golpe al bulto que quedó en el filo,
 * y en el nudo se pega al nudo.
 *
 * Desde el 29 de septiembre de 2026 los bultos son q'epis, atados de aguayo
 * con su nudo, y no cuadrados. Caen de a uno sobre la tela con un rebote, se
 * ordenan por profundidad (el de más abajo tapa al de más arriba, como en la
 * tela de verdad) y chocan con varias pasadas de separación. Antes el choque
 * era un círculo aplastado en perspectiva y el dibujo un cuadrado entero, así
 * que se pisaban medio cuerpo. Con `?auditar=fisica` el juego anota lo
 * encimados que quedan y si alguno se escapó de la tela, para
 * `scripts/audit-fisica.mjs`.
 */

const DT = 1 / 120;
const T_DROP = 1.0;
const T_WEAVE = 3.4;
const T_CINCH = 5.4;
const CINCH_DUR = 7.5;
const T_KNOT = T_CINCH + CINCH_DUR;
const T_LIFT = 16.5;
/** En el nudo: cuándo sale el tercero y queda el mano a mano, y cuándo sale el último. */
const T_DUEL = T_KNOT + 1.2;
const T_LAST = T_LIFT - 0.5;
const PAL = [0xe93d9c, 0xff7a1a, 0x00a896, 0x6c4ce0, 0xffc629];

type Phase = "spread" | "drop" | "weave" | "cinch" | "knot" | "lift" | "dead";
interface Bundle {
  idx: number; x: number; y: number; vx: number; vy: number; rot: number; wob: number; ph: number;
  alive: boolean; out: number; slot: number; a: number; b: number; view?: Container; chip?: Container;
  /** Cuándo cae sobre la tela: de a uno, por tandas de la lista (ver `dropRank`). */
  drop: number;
  /** El tamaño que tenía en la tela al salir, y el de su nombre: de ahí se achica al volar. */
  r0: number; cs0: number;
  /** El nombre que lleva al salir, con su estrella si sale con premio. */
  outChip?: Container;
}
/** Un nombre ya puesto en la pantalla: `x` es su borde izquierdo y `y` su centro. */
interface Caja { x: number; y: number; w: number; h: number }
/**
 * Cuántos de los que salen llevan su nombre a la vez (los más recientes), y
 * cuánto rato en segundos de juego: lo que tarda en volar a la fila y un poco
 * más (en "normal", unos tres segundos y medio). Con 2,5 se juntaban cuatro
 * nombres apilados encima de la tela justo en el filo.
 */
const OUT_MAX = 4;
const OUT_LIFE = 1.6;

export async function pasanakuPixi(names: string[], winners: readonly number[], beacon: Beacon, done: () => void): Promise<void> {
  const winnerIdx = winners[0] ?? 0;
  let skipFn = (): void => {};
  const st = await mountPixi(beacon, done, () => skipFn());
  if (!st) {
    done();
    return;
  }
  const S: PixiStage = st;
  const { rng, cam } = S;
  const n = names.length;
  /** Cómo se llama cada uno en las fichas y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const cortos = nombresDelJuego(names);
  const story = writeStory(rng, Math.max(2, n), winnerIdx % Math.max(2, n));
  const susto = story.arc === "susto" && n >= 3;
  S.mark("arco", story.arc);
  const FINAL = Math.min(3, n);
  const PULLS = n <= 4 ? 1 : n <= 12 ? 2 : 3;
  setGameLength(T_LIFT, WINNER_HOLD);
  const PULL_DUR = CINCH_DUR / PULLS;
  const SUSTO = T_CINCH + CINCH_DUR * 0.72;

  const rank = names.map((_, i) => i).filter((i) => i !== winnerIdx);
  for (let i = rank.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rank[i], rank[j]] = [rank[j] as number, rank[i] as number];
  }
  rank.unshift(winnerIdx);
  const place = new Map(rank.map((idx, pos) => [idx, pos]));

  let phase: Phase = "spread";
  let tAll = 0, acc = 0, cinchTotal = 0, pulls = 0, collected = 0, dropTicks = 0, weaveTicks = 0, tHold = 0;
  let knotHits = 0, saidSusto = false, saidKnot = false, tugs = 0, lastTug = -99, saidUpTo = -1, lastOut = -999, liftK = 0;
  let knotBeat = -1, knotString = -1, saidDuel = false, saidLast = false, lastLine = -999;
  /**
   * Los co-ganadores que salieron cuando el relator no podía nombrarlos: se
   * dicen apenas hay lugar. Antes el freno de medio segundo entre anuncios
   * también los frenaba a ellos, y el tercer premio salía sin que nadie lo
   * nombrara (7 de octubre de 2026).
   */
  let owed: number[] = [];
  const bundles: Bundle[] = [];

  const C = (): { x: number; y: number; k: number } => ({ x: S.sw() / 2, y: S.sh() * 0.47, k: S.u() });
  const R0 = (): number => Math.min(S.sh() * 0.46, S.sw() * 0.34);
  const Rc = (): number => R0() * (1 - 0.62 * cinchTotal);
  /** El tamaño de un bulto según cuántos hay: es el de la fila de los que salieron. */
  const radBase = (): number => clamp(Math.sqrt((Rc() * Rc() * 0.2) / n), 7 * S.u(), 30 * S.u());
  /**
   * El tamaño de los que siguen en la tela. En el nudo crecen en 0,8 s: eran
   * tres q'epis de unos 50 px apilados durante cinco segundos, y en el momento
   * que decide no se veía quién era quién. Crecen hasta donde entran tres en
   * fila dentro de la tela, que en el celular es angosta, y nunca achican.
   */
  const rad = (): number => {
    const r = radBase();
    if (tAll < T_KNOT) return r;
    const big = Math.max(r, Math.min(30 * S.u(), Rc() / 4.8));
    return r + (big - r) * ease.inOutCubic(clamp((tAll - T_KNOT) / 0.8, 0, 1));
  };
  /**
   * El tamaño de los nombres en el nudo, que es el momento que decide: con
   * tres, un poco más grandes, y en el mano a mano, grandes, como en el
   * trompo. Eran del tamaño de siempre encima de bultos que ya llenaban la
   * tela (crítico de juegos, 16 de octubre de 2026).
   */
  const knotChip = (live: number): number => (live <= 2 ? (S.portrait() ? 1.4 : 1.7) : S.portrait() ? 1.15 : 1.3);
  /** Lo que tarda en caer un bulto desde arriba hasta la tela. */
  const FALL = 0.35;
  /**
   * El orden en que caen: por tandas de pasar lista (`S.batch` arma las
   * mismas, uno de cada `B` de la lista), y la primera tanda primero. Caían
   * en el orden de la lista y cada tanda tenía gente de toda la lista, así
   * que los últimos de la primera tanda caían cuando su tanda ya había
   * pasado y nunca mostraban su nombre: con 18 se perdía uno y con 50 once
   * (auditor de identificación, 18 de octubre de 2026). Así cada uno está en
   * la tela antes de que pase el 40% del turno de su tanda (pasar lista
   * arranca con el primero que toca la tela). Siguen cayendo repartidos por
   * la tela: la tanda es uno de cada `B`.
   */
  const B = n > 64 ? 1 : Math.max(1, Math.ceil(n / 8));
  const dropRank = new Map(names.map((_, i) => i).sort((a, b) => (a % B) - (b % B) || a - b).map((idx, r) => [idx, r] as const));
  {
    const { x, y } = C();
    const r0 = R0();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.2;
      const d = 0.3 + rng() * 0.6;
      bundles.push({
        idx: i, x: x + Math.cos(a) * r0 * d, y: y + Math.sin(a) * r0 * d * 0.62, vx: 0, vy: 0,
        rot: (rng() - 0.5) * 0.5, wob: 1.4 + rng() * 2.2, ph: rng() * 7, alive: true, out: 0, slot: 0,
        a: (i + 1) % n, b: (i + n - 1) % n, drop: T_DROP + ((dropRank.get(i) ?? i) / n) * 1.6, r0: 0, cs0: 1,
      });
    }
  }
  const alive = (): Bundle[] => bundles.filter((q) => q.alive);

  // `?auditar=fisica`: lo encimados que quedan después de cada paso, en el
  // plano de la tela, y si alguno se sale, para `scripts/audit-fisica.mjs`.
  const audit = auditaCon("fisica")
    ? { juego: "pasanaku", n, maxOverlap: 0, maxAt: 0, escapes: 0, pasos: 0, done: false }
    : null;
  if (audit) (window as unknown as { __fisica: typeof audit }).__fisica = audit;
  let tSim = 0;

  /* --------------------------------------------------------------- física */
  function step(dt: number): void {
    tSim += dt;
    const { x: cx, y: cy, k } = C();
    // Solo los que ya cayeron empujan: el que cae aparta a los que están.
    const list = alive().filter((q) => tSim >= q.drop + FALL);
    const r = rad();
    // En el nudo, los que quedan se ponen lado a lado: uno detrás del otro se
    // tapaban durante cinco segundos (lo encontró la revisión visual).
    if ((phase === "knot" || phase === "cinch") && list.length > 1 && list.length <= 3) {
      const fila = list.slice().sort((a, b) => a.x - b.x || a.idx - b.idx);
      // Mano a mano en el nudo: los dos se tironean, se separan y se chocan.
      const tiron = phase === "knot" && fila.length === 2 ? 0.3 * r * Math.sin((tAll - T_KNOT) * 9) : 0;
      // En el nudo el resorte es más firme y los deja más separados: con el de
      // siempre ganaba la gravedad hacia el centro, y los bultos grandes, que
      // se ladean, quedaban pegados y se dibujaban uno encima del otro.
      const firm = phase === "knot" ? 40 : 10;
      const gap = phase === "knot" ? 2.8 : 2.4;
      fila.forEach((q, i) => {
        const lado = i - (fila.length - 1) / 2;
        q.vx += (cx + lado * r * gap + Math.sign(lado) * tiron - q.x) * firm * dt;
        q.vy += (cy - q.y) * firm * dt;
      });
    }
    for (const q of list) {
      const dx = cx - q.x, dy = (cy - q.y) * 1.6;
      const d = Math.hypot(dx, dy) || 1;
      const g = 220 * k * (0.25 + cinchTotal);
      q.vx += (dx / d) * g * dt;
      q.vy += (dy / d) * g * dt;
      if (susto && q.idx === winnerIdx && tAll >= SUSTO && tAll < SUSTO + 0.6) {
        q.vx -= (dx / d) * 900 * k * dt;
        q.vy -= (dy / d) * 900 * k * dt * 0.62;
      }
      q.vx += Math.sin(tAll * q.wob + q.ph) * 26 * k * dt;
      q.vy += Math.cos(tAll * q.wob * 0.83 + q.ph) * 26 * k * dt;
      q.vx *= 0.965;
      q.vy *= 0.965;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += q.vx * dt * 0.01;
      // En el nudo se enderezan: grandes y ladeados (alguno quedaba cabeza
      // abajo) se dibujaban uno encima del otro. Solo cambia el dibujo.
      if (phase === "knot") {
        const up = Math.round(q.rot / (Math.PI * 2)) * Math.PI * 2;
        q.rot += (up - q.rot) * Math.min(1, 5 * dt);
      }
    }
    // Los choques, en el plano de la tela (lo vertical va aplastado por la
    // perspectiva): varias pasadas, y en cada una el borde de la tela.
    const rr = Rc();
    const min = r * 2;
    const edge = (q: Bundle, bounce: boolean): void => {
      const dx = q.x - cx, dy = (q.y - cy) / 0.62;
      const d = Math.hypot(dx, dy);
      const lim = rr - r;
      if (d <= lim || d === 0) return;
      q.x = cx + (dx / d) * lim;
      q.y = cy + (dy / d) * lim * 0.62;
      if (bounce) {
        q.vx *= -0.42;
        q.vy *= -0.42;
      }
    };
    const passes = n > 60 ? 10 : 6;
    for (let pass = 0; pass < passes; pass++) {
      const act = list.slice().sort((a, b) => a.x - b.x || a.idx - b.idx);
      for (let i = 0; i < act.length; i++) {
        const p = act[i] as Bundle;
        for (let j = i + 1; j < act.length; j++) {
          const q = act[j] as Bundle;
          if (q.x - p.x >= min) break;
          const dx = q.x - p.x, dy = (q.y - p.y) / 0.62;
          if (Math.abs(dy) >= min) continue;
          const d = Math.hypot(dx, dy);
          if (d >= min || d === 0) continue;
          const push = (min - d) / 2;
          const ux = dx / d, uy = dy / d;
          p.x -= ux * push; p.y -= uy * push * 0.62;
          q.x += ux * push; q.y += uy * push * 0.62;
          if (pass > 0) continue;
          // Un atado blando: rebota poco.
          const rel = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy;
          if (rel < 0) {
            const imp = (-rel * 1.2) / 2;
            p.vx -= ux * imp; p.vy -= uy * imp;
            q.vx += ux * imp; q.vy += uy * imp;
          }
        }
      }
      for (const q of list) edge(q, pass === 0);
    }
    if (audit) {
      audit.pasos++;
      for (let i = 0; i < list.length; i++) {
        const p = list[i] as Bundle;
        const dx0 = p.x - cx, dy0 = (p.y - cy) / 0.62;
        if (Math.hypot(dx0, dy0) > rr - r + 0.5 * k) audit.escapes++;
        for (let j = i + 1; j < list.length; j++) {
          const q = list[j] as Bundle;
          const d = Math.hypot(q.x - p.x, (q.y - p.y) / 0.62);
          if (d < min && (min - d) / min > audit.maxOverlap) {
            audit.maxOverlap = (min - d) / min;
            audit.maxAt = Math.round(tSim * 100) / 100;
          }
        }
      }
    }
    for (const q of bundles) {
      if (q.alive) continue;
      q.out += dt;
      q.vy += 900 * k * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += dt * 3;
      const rr2 = radBase();
      const cols = Math.max(1, Math.floor((S.sw() - 120 * S.u()) / (rr2 * 2.2)));
      const tx = 60 * S.u() + (q.slot % cols) * rr2 * 2.2 + rr2;
      // La fila va encima de la caja del relator: a 56 px del borde quedaba
      // detrás, y con ella los nombres de los que acababan de caer.
      const ty = S.sh() - S.bottom() - 6 * S.u() - Math.floor(q.slot / cols) * rr2 * 1.5;
      if (q.out > 0.45) {
        const sp = Math.min(1, dt * 6);
        q.x += (tx - q.x) * sp;
        q.y += (ty - q.y) * sp;
        q.vx *= 0.6;
        q.vy *= 0.6;
      } else if (q.y > ty) {
        q.y = ty;
        q.vy *= -0.25;
        q.vx *= 0.8;
      }
    }
  }
  const nm = (i: number): string => cortos[i] ?? "";
  /** Todo lo que dice el relator pasa por acá, para saber cuándo habló por última vez. */
  const say = (msg: string, heat: number): void => {
    lastLine = tAll;
    S.say(msg, heat);
  };
  /**
   * Saca bultos hasta que queden `keep`, y devuelve quiénes salieron. Con
   * `quiet`, no anuncia: el nudo dice lo suyo.
   */
  function evict(keep: number, quiet = false): number[] {
    const list = alive().sort((a, b) => (place.get(b.idx) ?? 0) - (place.get(a.idx) ?? 0));
    const { x: cx, y: cy, k } = C();
    // Los co-ganadores de esta tanda se nombran juntos y con su premio; si no
    // hay ninguno, el primero que sale cuando ya quedan pocos.
    const premiados: number[] = [];
    const out: number[] = [];
    let uno = -1;
    // El tamaño con que se ve en la tela al salir: en el nudo los tres son
    // grandes, y el que salía se achicaba de golpe a un tercio en el
    // instante que decide. Ahora se achica volando (ver `draw`).
    const r0 = rad();
    for (const q of list) {
      if (alive().length <= keep) break;
      q.alive = false;
      q.out = 0;
      q.slot = collected++;
      q.r0 = r0;
      q.cs0 = phase === "knot" ? knotChip(alive().length + 1) : 1;
      out.push(q.idx);
      const a = Math.atan2(q.y - cy, q.x - cx);
      q.vx = Math.cos(a) * 380 * k;
      q.vy = Math.sin(a) * 380 * k - 160 * k;
      if (n <= 40 || collected % 6 === 0) {
        // Cuantos menos quedan, más aguda la salida: eran trece iguales.
        const up = Math.min(3, Math.max(0, 8 - alive().length));
        beep(note(7 + up), 0.09, "sine", 0.03);
        setTimeout(() => beep(note(5 + up), 0.09, "sine", 0.026), 60);
      }
      if (winners.indexOf(q.idx) > 0) premiados.push(q.idx);
      else if (uno < 0 && alive().length <= 8 && keep > 1) uno = q.idx;
    }
    if (quiet) return out;
    if (tAll - lastOut > 0.5 && (premiados.length || uno >= 0)) {
      lastOut = tAll;
      say(premiados.length ? T[getLang()].cPrizeOut(premiados.map(nm)) : T[getLang()].cPasOut(nm(uno)), 0.5);
    } else if (premiados.length) owed.push(...premiados);
    return out;
  }

  /** Lo que el relator ya tiene agendado: ahí no se mete un premio debido. */
  function lineDueSoon(): boolean {
    const soon = (at: number): boolean => at - tAll >= 0 && at - tAll < 0.35;
    if (phase === "cinch" && pulls < PULLS && soon(T_CINCH + pulls * PULL_DUR)) return true;
    if (susto && !saidSusto && soon(SUSTO + 0.25)) return true;
    return soon(T_KNOT + 0.14) || soon(T_DUEL) || soon(T_LAST);
  }
  /** Nombra a los co-ganadores debidos apenas hay lugar, y nunca encima del silencio de antes del cartel. */
  function payOwed(): void {
    if (!owed.length || tAll - lastLine <= 0.5 || tAll > T_LAST - 0.6 || lineDueSoon()) return;
    lastOut = tAll;
    say(T[getLang()].cPrizeOut(owed.map(nm)), 0.6);
    owed = [];
  }

  let crowned = false;
  function crown(): void {
    if (crowned) return;
    crowned = true;
    S.say(T[getLang()].cWin(winnersLabel(names, winners), winners.length > 1), 1);
    beep(note(0), 0.7, "sine", 0.09);
    fanfare();
    setTimeout(() => beep(note(17), 0.12, "triangle", 0.045), 520);
    setTimeout(() => beep(note(19), 0.12, "triangle", 0.035), 700);
    cam.punch(0.1).shake(14 * S.u());
  }
  skipFn = (): void => {
    if (phase === "lift" || phase === "dead") return;
    cinchTotal = 1;
    evict(1);
    tAll = T_LIFT;
    phase = "lift";
    crown();
  };

  function script(dt: number): void {
    const cues: [number, () => void][] = [
      [0.05, () => say(textoDeAguayo("cPasSpread"), 0.1)],
      [T_DROP + 0.1, () => say(textoDeAguayo("cPasDrop"), 0.2)],
      [T_WEAVE, () => say(textoDeAguayo("cPasWeave"), 0.3)],
    ];
    for (let i = saidUpTo + 1; i < cues.length; i++) {
      const cue = cues[i] as [number, () => void];
      if (tAll < cue[0]) break;
      saidUpTo = i;
      cue[1]();
    }
    if (phase === "cinch") {
      if (susto && !saidSusto && tAll >= SUSTO + 0.25) {
        saidSusto = true;
        say(T[getLang()].cPasClose(cortos[winnerIdx] ?? ""), 0.8);
        beep(note(1), 0.1, "square", 0.05);
        setTimeout(() => beep(note(8), 0.12, "triangle", 0.045), 80);
        cam.shake(10 * S.u()).punch(0.05);
      }
      const want = Math.min(PULLS, Math.floor((tAll - T_CINCH) / PULL_DUR) + 1);
      while (pulls < want) {
        pulls++;
        say(textoDeAguayo(pulls === 1 ? "cPasCinch" : pulls === 2 ? "cPasCinch2" : "cPasCinch3"), Math.min(0.75, 0.3 + pulls * 0.15));
        // Cada apretón un poco más agudo: bajaba de tono mientras subía la tensión.
        beepFor(note((pulls - 1) * 2), PULL_DUR + 0.2, "sawtooth", 0.03);
        cam.punch(0.06).shake(8 * S.u());
      }
      const tug = Math.min(1, PULL_DUR / 3);
      const wantTugs = Math.floor((tAll - T_CINCH) / tug);
      while (tugs < wantTugs) {
        tugs++;
        const fase = (tugs * tug) % PULL_DUR;
        if (fase < 0.2 || PULL_DUR - fase < 0.2) continue;
        lastTug = tAll;
        beep(note(3), 0.08, "square", 0.04);
        cam.punch(0.025).shake(3 * S.u());
      }
      const p = clamp((tAll - T_CINCH) / CINCH_DUR, 0, 1);
      cinchTotal = ease.outCubic(p) * 0.86 + 0.035 * Math.exp(-(tAll - lastTug) * 9);
      const target = Math.max(FINAL, Math.round(n * (1 - p) ** 1.5));
      if (alive().length > target) evict(target);
      payOwed();
      return;
    }
    if (phase === "knot") {
      cinchTotal = 0.86 + 0.12 * clamp((tAll - T_KNOT) / (T_LIFT - T_KNOT), 0, 1);
      const hits = Math.floor((tAll - T_KNOT) / 0.14);
      while (knotHits < hits) knotHits++;
      // El nudo era el tramo de más tensión y el que menos sonaba: once clics
      // iguales. Ahora un latido que se acelera y sube, y una cuerda que se
      // tensa de a un grado. Todo calla al salir el último: el silencio de
      // antes del cartel queda limpio.
      if (tAll < T_LAST) {
        const D = T_LAST - T_KNOT;
        const p = clamp((tAll - T_KNOT) / D, 0, 1);
        // El número de latido es la integral del ritmo: de 0,42 a 0,14 s de juego.
        const b = Math.floor((D / 0.28) * Math.log(0.42 / (0.42 - 0.28 * p)));
        if (b !== knotBeat) {
          knotBeat = b;
          const step = Math.min(2, Math.floor(p * 3));
          beep(note(step), 0.12, "sine", 0.06 + 0.025 * p);
          beep(note(5 + step), 0.08, "triangle", 0.035);
        }
        const s = Math.floor((tAll - T_KNOT) / 0.7);
        if (s !== knotString && tAll < T_LAST - 0.2) {
          knotString = s;
          beepFor(note(2 + Math.min(4, s)), Math.min(0.7, T_LAST - tAll), "sawtooth", 0.028);
        }
      }
      if (knotHits >= 1 && !saidKnot) {
        saidKnot = true;
        say(textoDeAguayo("cPasKnot"), 0.9);
      }
      // El mano a mano: sale el tercero, con su nombre, y quedan dos.
      if (tAll >= T_DUEL && !saidDuel && alive().length > 2) {
        saidDuel = true;
        const third = evict(2, true)[0] ?? -1;
        const prem = [...owed, ...(winners.indexOf(third) > 0 ? [third] : [])];
        owed = [];
        lastOut = tAll;
        say(prem.length ? T[getLang()].cPrizeOut(prem.map(nm)) : quedanDos(nm(third)), 0.95);
      }
      // El último sale despedido medio segundo antes del cartel, con su golpe
      // y su nombre. Salía junto con el anterior, 0,15 s antes del cartel, y
      // pisaba el silencio.
      if (tAll >= T_LAST && !saidLast && alive().length > 1) {
        saidLast = true;
        beep(note(1), 0.25, "sine", 0.07);
        const out = evict(1, true);
        const prem = [...owed, ...out.filter((i) => winners.indexOf(i) > 0)];
        owed = [];
        lastOut = tAll;
        const last = out[out.length - 1] ?? -1;
        say(prem.length ? T[getLang()].cPrizeOut(prem.map(nm)) : T[getLang()].cPasOut(nm(last)), 0.95);
      } else if (alive().length > FINAL) evict(FINAL);
      payOwed();
      return;
    }
    S.breath(tAll, T_LIFT);
    if (phase === "lift") {
      liftK = Math.min(1, liftK + dt * 0.8);
      crown();
    }
  }

  /* --------------------------------------------------------------- escena */
  let cloth!: Graphics;
  let threads!: Graphics;
  let outLayer!: Container;
  let inLayer!: Container;
  let ring!: Graphics;
  let knot!: Graphics;
  let chips!: Container;
  let potText!: Text;
  let swatch!: Graphics;
  let cinchText!: Text;

  /**
   * Un q'epi: el atado de aguayo que se carga a la espalda. El cuerpo lleva el
   * color de la persona, una franja clara con rombos como el pallay del
   * aguayo, y arriba el nudo con sus dos puntas. El brillo y la sombra le dan
   * volumen. Se dibuja con la base en el cero, para que se aplaste desde el
   * piso cuando cae o lo aprietan.
   */
  function makeBundle(q: Bundle): Container {
    const c = new Container();
    const r = 20;
    const col = S.color(q.idx);
    const band = PAL[(q.idx + 2) % PAL.length] as number;
    const light = S.dark ? 0xefe4cf : 0xfbf3e4;
    const g = new Graphics()
      // La sombra en la tela.
      .ellipse(2, 0, r * 1.05, r * 0.3).fill({ color: 0x000000, alpha: 0.3 })
      // El cuerpo, panzón y apoyado.
      .roundRect(-r, -r * 1.75, r * 2, r * 1.75, r * 0.72).fill(col).stroke({ width: 2.5, color: INK })
      // La franja del pallay, con su borde de otro color y tres rombos.
      .rect(-r + 1.2, -r * 1.02, r * 2 - 2.4, r * 0.1).fill(band)
      .rect(-r + 1.2, -r * 0.92, r * 2 - 2.4, r * 0.34).fill(light)
      .rect(-r + 1.2, -r * 0.58, r * 2 - 2.4, r * 0.1).fill(band);
    for (let i = -1; i <= 1; i++) g.poly([i * r * 0.6, -r * 0.88, i * r * 0.6 + r * 0.13, -r * 0.75, i * r * 0.6, -r * 0.62, i * r * 0.6 - r * 0.13, -r * 0.75]).fill(INK);
    g
      // Volumen: la sombra del lado derecho y el brillo del izquierdo.
      .roundRect(r * 0.35, -r * 1.45, r * 0.5, r * 1.3, r * 0.25).fill({ color: 0x000000, alpha: 0.13 })
      .ellipse(-r * 0.55, -r * 1.3, r * 0.16, r * 0.26).fill({ color: 0xffffff, alpha: 0.35 })
      // El nudo: dos puntas que salen hacia arriba y la vuelta que las ata.
      .poly([-r * 0.12, -r * 1.72, -r * 0.7, -r * 2.35, -r * 0.5, -r * 1.68]).fill(col).stroke({ width: 2.5, color: INK, join: "round" })
      .poly([r * 0.12, -r * 1.72, r * 0.7, -r * 2.3, r * 0.5, -r * 1.68]).fill(col).stroke({ width: 2.5, color: INK, join: "round" })
      .roundRect(-r * 0.32, -r * 1.95, r * 0.64, r * 0.36, r * 0.14).fill(band).stroke({ width: 2.5, color: INK });
    c.addChild(g);
    return c;
  }

  function build(): void {
    const k = S.u();
    const W = S.sw(), H = S.sh();
    for (const c of [S.bg, S.scene, S.hud]) c.removeChildren().forEach((x) => x.destroy({ children: true }));
    S.bg.addChild(new Graphics().rect(0, 0, W, H).fill(S.dark ? 0x1b1224 : 0xf3e6d2));
    cloth = new Graphics();
    threads = new Graphics();
    outLayer = new Container();
    inLayer = new Container();
    ring = new Graphics();
    knot = new Graphics();
    chips = new Container();
    // Los que se cayeron y los nombres van en la interfaz: con la cámara
    // encima de la tela, la fila de abajo y los chips quedan siempre a la vista
    // y del mismo tamaño.
    // Ordenados por profundidad: el de más abajo en la tela tapa al de más arriba.
    inLayer.sortableChildren = true;
    S.scene.addChild(cloth, threads, ring, inLayer, knot);
    S.hud.addChild(outLayer, chips);
    for (const q of bundles) {
      q.view?.destroy({ children: true });
      q.view = makeBundle(q);
      (q.alive ? inLayer : outLayer).addChild(q.view);
      q.chip?.destroy({ children: true });
      q.chip = undefined;
      q.outChip?.destroy({ children: true });
      q.outChip = undefined;
    }
    // La cuenta de bultos sobre la tela, con su retazo de aguayo.
    const pot = new Container();
    potText = S.text("", { fontFamily: MONO, fontSize: Math.max(13, 14 * k), fontWeight: "700", fill: S.dark ? CREAM : INK });
    potText.anchor.set(0.5);
    swatch = new Graphics();
    pot.addChild(swatch, potText);
    pot.position.set(22 * k, S.top() + 10 * k);
    S.hud.addChild(pot);
    // Arriba a la derecha, a la altura del contador de la tela. Abajo, la fila
    // de los que salieron pasaba por encima y lo tapaba (con 200 personas).
    cinchText = S.text("", { fontFamily: MONO, fontSize: Math.max(12, 11 * k), fontWeight: "700", fill: S.dark ? CREAM : INK });
    cinchText.anchor.set(1, 0.5);
    cinchText.alpha = 0.9;
    cinchText.position.set(W - 22 * k, S.top() + 32.5 * k);
    S.hud.addChild(cinchText);
  }
  build();
  const crownUI = S.crown(names, winners);
  S.onResize(build);
  cam.cut(C().x, C().y, 1.4);

  /** La cámara: la tela al tenderla, más cerca en cada apretón, el filo en el susto, el nudo. */
  function direct(): void {
    const { x, y } = C();
    const win = bundles.find((b) => b.idx === winnerIdx) as Bundle;
    // Sin desenfoque desde el filo, y si no hay filo desde el nudo: el
    // acercamiento rápido al bulto del borde, el del nudo y el que se abre al
    // coronar dejaban borrosos justo los bultos que deciden (crítico de
    // juegos, 16 de octubre de 2026). Como en la foto de la carrera.
    if ((susto && tAll >= SUSTO) || tAll >= T_KNOT) cam.noBlur();
    // En celular de pie la tela se acerca un poco más desde la caída hasta el
    // apretón: con 27 y los nombres de pasar lista, la tela quedaba chica y los
    // nombres la tapaban. Todo sube lo mismo, para que no haya un tirón atrás.
    const pz = S.portrait() ? 0.35 : 0;
    if (phase === "spread") cam.lookAt(x, y, 1.4, 2);
    else if (phase === "drop") cam.lookAt(x, y, 1.0 + pz, 1.5);
    else if (phase === "weave") cam.lookAt(x, y, 1.0 + pz + 0.12 * clamp((tAll - T_WEAVE) / 2, 0, 1), 1.5, 0.015 * Math.sin(tAll * 0.8));
    else if (phase === "cinch") {
      if (susto && tAll >= SUSTO && tAll < SUSTO + 1.3) cam.lookAt(win.x, win.y, 2.2, 5);
      else cam.lookAt(x, y, 1.12 + pz + 0.55 * cinchTotal, 2.5);
    } else if (phase === "knot") cam.lookAt(x, y - Rc() * 0.2, 1.9, 2.5);
    else {
      // El atado queda entre el cartel del ganador y el relator.
      const z = 1.35;
      cam.lookAt(x, y - liftK * 70 * S.u() - (S.sh() * 0.14) / z, z, 1.6);
    }
  }

  function draw(now: number): void {
    const { x, y, k } = C();
    const rr = Rc();
    const lift = liftK * 70 * k;
    const grow = phase === "spread" ? ease.outBack(clamp(tAll / T_DROP, 0, 1)) : 1;
    // El aguayo: franjas en perspectiva, lisas y con rombos.
    cloth.clear();
    const halfB = rr * 1.02, halfT = rr * 0.74;
    const top = y - lift - rr * 0.6 * grow, bot = y - lift + rr * 0.6 * grow;
    const halfAt = (p: number): number => (halfT + (halfB - halfT) * p) * (1 + 0.035 * Math.sin(p * 7 + now * 1.4));
    const bands = 9;
    if (bot - top > 1) {
      for (let b = 0; b < bands; b++) {
        const p0 = b / bands, p1 = (b + 1) / bands;
        const pts: number[] = [];
        for (let i = 0; i <= 3; i++) {
          const p = p0 + ((p1 - p0) * i) / 3;
          pts.push(x + halfAt(p), top + (bot - top) * p);
        }
        for (let i = 3; i >= 0; i--) {
          const p = p0 + ((p1 - p0) * i) / 3;
          pts.push(x - halfAt(p), top + (bot - top) * p);
        }
        const pallay = b % 2 === 1;
        cloth.poly(pts).fill(pallay ? (S.dark ? 0xefe4cf : 0xfbf3e4) : (PAL[Math.floor(b / 2) % PAL.length] as number));
        if (!pallay) continue;
        const yy0 = top + (bot - top) * p0, yy1 = top + (bot - top) * p1;
        const mid = (yy0 + yy1) / 2, sz = (yy1 - yy0) * 0.38;
        const half = halfAt((p0 + p1) / 2) - sz;
        const stp = sz * 2.6;
        if (!(stp > 0.5)) continue;
        for (let px = x - half + stp / 2; px < x + half; px += stp) cloth.poly([px, mid - sz, px + sz, mid, px, mid + sz, px - sz, mid]).fill(INK);
      }
      const outline: number[] = [];
      for (let i = 0; i <= 20; i++) outline.push(x + halfAt(i / 20), top + (bot - top) * (i / 20));
      for (let i = 20; i >= 0; i--) outline.push(x - halfAt(i / 20), top + (bot - top) * (i / 20));
      cloth.poly(outline).stroke({ width: 3 * k, color: INK });
    }
    // Las cuatro puntas, dobladas como se ata un aguayo de verdad: cada punta
    // se da vuelta sobre la tela y deja su hueco; al apretar crece el doblez,
    // y al levantar las cuatro suben a juntarse en el nudo.
    if (bot - top > 1) {
      const kx = x, ky = y - lift - rr * 0.9;
      const g = clamp(cinchTotal * 0.42 + liftK * 0.58, 0, 1);
      const gs = Math.min(1, g * 2.4);
      const ge = ease.inOutCubic(clamp((g - 0.3) / 0.7, 0, 1));
      const fondo = S.dark ? 0x1b1224 : 0xf3e6d2;
      for (let i = 0; i < 4; i++) {
        const sx = i % 2 === 0 ? -1 : 1, abajo = i >= 2;
        const cy0 = abajo ? bot : top;
        const cx0 = x + sx * halfAt(abajo ? 1 : 0);
        const ancho = halfAt(abajo ? 1 : 0) * 0.42 * gs, alto = (bot - top) * 0.4 * gs;
        if (ancho < 2 * k || alto < 2 * k) continue;
        const pb = alto / (bot - top);
        const b1x = cx0 - sx * ancho, b1y = cy0;
        const b2x = x + sx * halfAt(abajo ? 1 - pb : pb), b2y = cy0 + (abajo ? -alto : alto);
        // La punta doblada cae donde la refleja el pliegue, y de ahí sube al nudo.
        const dx = b2x - b1x, dy = b2y - b1y;
        const q = ((cx0 - b1x) * dx + (cy0 - b1y) * dy) / (dx * dx + dy * dy);
        const rx = 2 * (b1x + q * dx) - cx0, ry = 2 * (b1y + q * dy) - cy0;
        const tx = rx + (kx - rx) * ge + Math.sin(now * 2 + i) * 4 * k * ge;
        const ty = ry + (ky - ry) * ge - Math.sin(Math.PI * ge) * 34 * k;
        cloth.poly([b1x, b1y, cx0, cy0, b2x, b2y]).fill(fondo);
        cloth.moveTo(b1x, b1y).lineTo(b2x, b2y).stroke({ width: 2.5 * k, color: INK });
        const col = PAL[(i + 1) % PAL.length] as number;
        cloth.poly([b1x, b1y, b2x, b2y, tx, ty]).fill(col).stroke({ width: 2.5 * k, color: INK, join: "round" });
        // La franja clara con su rombo, como en el resto del aguayo.
        const mx = (b1x + b2x + tx) / 3, my = (b1y + b2y + ty) / 3;
        const f = 0.45;
        cloth.poly([mx + (b1x - mx) * f, my + (b1y - my) * f, mx + (b2x - mx) * f, my + (b2y - my) * f, mx + (tx - mx) * f, my + (ty - my) * f])
          .fill(S.dark ? 0xefe4cf : 0xfbf3e4);
        const d = Math.min(ancho, alto) * 0.12;
        cloth.poly([mx, my - d, mx + d, my, mx, my + d, mx - d, my]).fill(INK);
      }
    }
    // Los hilos entre vecinos: las trustlines.
    threads.clear();
    const byIdx = new Map(bundles.map((q) => [q.idx, q]));
    // Solo entre los que ya cayeron: un hilo no se teje con un bulto en el aire.
    const onCloth = (q: Bundle): boolean => q.alive && tAll >= q.drop + FALL;
    for (const q of bundles) {
      if (!onCloth(q)) continue;
      for (const other of [q.a, q.b]) {
        const o = byIdx.get(other);
        if (!o || !onCloth(o) || o.idx < q.idx) continue;
        threads.moveTo(q.x, q.y - lift).lineTo(o.x, o.y - lift).stroke({ width: 3 * k, color: S.color(q.idx), alpha: 0.75 });
      }
    }
    // Los bultos. Los que salen vuelan desde donde la cámara los mostraba
    // hasta su lugar en la fila de abajo, que está en la pantalla.
    const r = rad();
    const zoom = cam.zoom;
    for (const q of bundles) {
      const v = q.view as Container;
      v.rotation = q.rot + 0.05 * Math.sin(tAll * 1.1 + q.ph);
      if (q.alive) {
        // Cae desde arriba, acelerando, y rebota aplastándose al tocar la tela.
        const f = (tAll - q.drop) / FALL;
        v.visible = f >= 0;
        v.zIndex = q.y;
        const s0 = r / 20;
        if (f < 1) {
          const p = clamp(f, 0, 1);
          v.position.set(q.x, q.y - lift - (1 - p * p) * 220 * k);
          v.rotation += (1 - p) * 0.8 * (q.idx % 2 ? 1 : -1);
          v.scale.set(s0 * 0.92, s0 * 1.1);
          continue;
        }
        const a = tAll - q.drop - FALL;
        // El apretón también los aplasta un poco.
        const sq = 0.28 * Math.exp(-a * 9) * Math.cos(a * 24) + 0.07 * Math.exp(-(tAll - lastTug) * 9) + 0.05 * cinchTotal;
        v.scale.set(s0 * (1 + sq), s0 * (1 - sq));
        v.position.set(q.x, q.y - lift);
        continue;
      }
      v.visible = true;
      if (v.parent !== outLayer) outLayer.addChild(v);
      const b = ease.inOutCubic(clamp(q.out / 0.7, 0, 1));
      const p = cam.toScreen(q.x, q.y, S.sw(), S.sh());
      v.position.set(p.x + (q.x - p.x) * b, p.y + (q.y - p.y) * b);
      // Sale del tamaño que tenía en la tela, con la cámara encima, y se
      // achica volando hasta el de la fila.
      const de = (q.r0 / 20) * zoom, hasta = (radBase() * 0.8) / 20;
      v.scale.set(de + (hasta - de) * b);
    }
    ring.clear();
    const win = byIdx.get(winnerIdx) as Bundle;
    if (susto && tAll >= SUSTO && tAll < SUSTO + 1.1) {
      const f = (tAll - SUSTO) / 1.1;
      ring.circle(win.x, win.y - lift - r * 0.9, r * (1.8 + 0.4 * Math.sin(tAll * 18))).stroke({ width: 5 * k, color: 0xe93d9c, alpha: 1 - f });
    }
    // Pasar lista: mientras caen y se teje, antes del primer apretón, los
    // nombres de a tandas encima de cada bulto, para que cada uno sepa cuál es
    // el suyo. Arranca con el primero que toca la tela: antes no había ninguno.
    const roll = phase === "lift" ? [] : S.batch(n, tAll, T_DROP + FALL, T_CINCH - 0.1);
    S.tags(names, roll, (i) => {
      const q = byIdx.get(i);
      return q && q.alive && tAll >= q.drop + FALL ? cam.toScreen(q.x, q.y - r * 1.7 - lift, S.sw(), S.sh()) : null;
    });
    // Los nombres, cuando quedan pocos: al lado de cada bulto en la pantalla,
    // y si dos chocan, el de más abajo baja lo que haga falta. Solo de los que
    // ya cayeron: con ocho flotaban los nombres antes de que bajara ningún bulto.
    const W = S.sw(), H = S.sh(), u = S.u();
    const lo = S.top() + 6 * u, hi = H - S.bottom() - 6 * u;
    const puestos: Caja[] = [];
    // La cuenta de la tela, arriba a la izquierda: un nombre que sale no la tapa.
    puestos.push({ x: 22 * u, y: S.top() + 32.5 * u, w: potText.width + 45 * u, h: 45 * u });
    /** Cuánto de `a` cae encima de `o`, en píxeles cuadrados (`y` es el centro de cada nombre). */
    const encima = (a: Caja, o: Caja): number => {
      const ox = Math.min(a.x + a.w, o.x + o.w) - Math.max(a.x, o.x);
      const oy = (a.h + o.h) / 2 - Math.abs(a.y - o.y);
      return ox > 0 && oy > 0 ? ox * oy : 0;
    };
    // Los nombres se muestran cuando quedan ocho en la tela, y a los que ya
    // cayeron. Con 65 o más, pasar lista no sale: contar solo a los que
    // cayeron hacía aparecer los nombres de los primeros ocho y desaparecer de
    // golpe al caer el noveno.
    const vivos = alive();
    const live = vivos.filter((q) => tAll >= q.drop + FALL);
    for (const q of bundles) {
      if (q.chip) q.chip.visible = false;
      if (q.outChip) q.outChip.visible = false;
    }
    if (!roll.length && vivos.length <= 8 && phase !== "lift") {
      if (phase === "knot") {
        // En el nudo, grandes y centrados encima de cada bulto; de izquierda
        // a derecha. Cada nombre prueba su altura de siempre, hasta tres
        // renglones más arriba y dos más abajo, y se queda con la que menos
        // encima cae de lo ya puesto. Alternar la altura por posición dejaba a
        // los de los costados a la misma altura (se tapaban), y con la tela
        // junto a la cabecera el clamp los juntaba: el de arriba del par caía
        // sobre el de abajo.
        const sc = knotChip(live.length);
        live.slice().sort((a, b) => a.x - b.x || a.idx - b.idx).forEach((q) => {
          const chip = (q.chip ??= chips.addChild(S.chip(nm(q.idx), 1, names[q.idx] ?? "")));
          chip.scale.set(1);
          chip.scale.set(Math.min(sc, (W - 20 * u) / chip.width));
          const w = chip.width, h = chip.height, paso = h + 4 * u;
          const p = cam.toScreen(q.x, q.y - r * 2.6 - lift, W, H);
          const xc = clamp(p.x - w / 2, 10 * u, W - w - 10 * u), y0 = p.y - h / 2;
          let caja: Caja = { x: xc, y: clamp(y0, lo + h / 2, hi - h / 2), w, h };
          let menor = Infinity;
          for (const dy of [0, -1, -2, -3, 1, 2]) {
            const b: Caja = { x: xc, y: clamp(y0 + dy * paso, lo + h / 2, hi - h / 2), w, h };
            // Lo que tapa pesa mucho; después, cuánto se aleja de su altura, y
            // hacia abajo cuenta triple (ahí tapa su propio bulto).
            const costo = puestos.reduce((s, o) => s + 10 * encima(b, o), 0) + Math.abs(b.y - y0) * (dy > 0 ? 3 : 1);
            if (costo < menor) [menor, caja] = [costo, b];
          }
          chip.position.set(caja.x, caja.y);
          chip.visible = true;
          puestos.push(caja);
        });
      } else {
        const at = live.map((q) => ({ q, p: cam.toScreen(q.x + r, q.y - r * 1.6 - lift, W, H) })).sort((a, b) => a.p.y - b.p.y);
        let prev = -Infinity;
        for (const { q, p } of at) {
          const chip = (q.chip ??= chips.addChild(S.chip(nm(q.idx), 1, names[q.idx] ?? "")));
          chip.scale.set(1);
          const w = chip.width, h = chip.height;
          // Cada nombre queda a su alto de verdad debajo del anterior: el chip
          // mide unas 40 unidades (CHIP_SCALE) y con 26 se pisaban un tercio.
          const caja: Caja = { x: Math.min(p.x + 4 * u, W - w - 10 * u), y: clamp(Math.max(p.y, prev + h + 2 * u), lo + h / 2, hi - h / 2), w, h };
          prev = caja.y;
          chip.position.set(caja.x, caja.y);
          chip.visible = true;
          puestos.push(caja);
        }
      }
    }
    // Los que salen, con su cara y su nombre mientras vuelan a la fila: eran
    // bultos sin nombre y, salvo el que nombraba el relator, nadie sabía
    // quién había quedado afuera (crítico de juegos, 16 de octubre de 2026).
    // Como en el trompo: de a cuatro como mucho (los más recientes), con su
    // estrella si se van con premio, y se apagan al llegar. Encima de su
    // bulto, o al costado si ahí hay otro nombre.
    // Un bulto que ya se apagó no vuelve a llevar nombre: su chip se destruye
    // en vez de quedar escondido hasta el final (con 200 eran más de 200 textos
    // de Pixi retenidos con su textura).
    for (const q of bundles) {
      if (q.outChip && q.out >= OUT_LIFE) {
        q.outChip.destroy({ children: true });
        q.outChip = undefined;
      }
    }
    if (phase !== "lift") {
      const salen = bundles.filter((q) => !q.alive && q.out < OUT_LIFE).sort((a, b) => a.out - b.out || b.slot - a.slot).slice(0, OUT_MAX);
      for (const q of salen) {
        const v = q.view as Container;
        const corto = nm(q.idx);
        const chip = (q.outChip ??= chips.addChild(S.chip(winners.indexOf(q.idx) > 0 ? `★ ${corto}` : corto, 1, names[q.idx] ?? "")));
        // Del tamaño que tenía en el nudo al del resto, mientras el bulto se achica.
        const b = ease.inOutCubic(clamp(q.out / 0.7, 0, 1));
        chip.scale.set(1);
        chip.scale.set(Math.min(q.cs0 + (1 - q.cs0) * b, (W - 20 * u) / chip.width));
        const w = chip.width, h = chip.height;
        // Encima de lo que alcanza el bulto girando, que es donde sale su
        // nombre. Si ahí choca con otro, prueba a los costados y hasta tres
        // renglones más arriba, y se queda con el de menos encima, que sea lo
        // más cerca de su bulto. Antes subía hasta cuatro renglones y quedaba
        // sobre los nombres de los que siguen en la tela.
        const x0 = clamp(v.x - w / 2, 8 * u, W - 8 * u - w), y0 = v.y - 47 * v.scale.y - h / 2 - 2 * u;
        let caja: Caja = { x: x0, y: clamp(y0, lo + h / 2, hi - h / 2), w, h };
        let menor = Infinity;
        for (const dx of [0, -(w + 4 * u), w + 4 * u]) {
          for (let j = 0; j <= 3; j++) {
            const c: Caja = { x: clamp(x0 + dx, 8 * u, W - 8 * u - w), y: clamp(y0 - j * (h + 2 * u), lo + h / 2, hi - h / 2), w, h };
            const costo = puestos.reduce((s, o) => s + 10 * encima(c, o), 0) + h * (Math.abs(c.x - x0) + Math.abs(c.y - y0));
            if (costo < menor) [menor, caja] = [costo, c];
          }
        }
        chip.position.set(caja.x, caja.y);
        chip.alpha = clamp((OUT_LIFE - q.out) / 0.5, 0, 1);
        chip.visible = true;
        puestos.push(caja);
      }
    }
    // El nudo con el cordón tricolor, al levantar.
    knot.clear();
    if (phase === "lift") {
      const ky = y - lift - rr * 0.9;
      knot.rect(x - 17 * k, ky - 7 * k, 34 * k, 26 * k).fill(INK)
        .rect(x - 14 * k, ky - 4 * k, 28 * k, 6.7 * k).fill(0xd52b1e)
        .rect(x - 14 * k, ky + 2.7 * k, 28 * k, 6.7 * k).fill(0xf9e300)
        .rect(x - 14 * k, ky + 9.4 * k, 28 * k, 6.6 * k).fill(0x007a33);
      knot.rotation = 0;
    }
    // Cuántos bultos quedan sobre la tela, y debajo un retazo de aguayo que
    // se teje franja por franja mientras van cayendo.
    const put = phase === "spread" ? 0 : Math.min(n, Math.floor(clamp((tAll - T_DROP) / 1.6, 0, 1) * n));
    const enTela = phase === "spread" || phase === "drop" ? put : alive().length;
    potText.text = `${textoDeAguayo("cPasPot")}  ${enTela} / ${n}`;
    const bw = potText.width + 40 * k, bh = 40 * k;
    potText.position.set(bw / 2, bh / 2);
    swatch.clear().rect(5 * k, 5 * k, bw, bh).fill(INK).rect(0, 0, bw, bh).fill(S.dark ? 0x221a33 : 0xffffff).stroke({ width: 3 * k, color: INK });
    const tejidas = Math.ceil((put / Math.max(1, n)) * 5);
    const rw = Math.min(82 * k, bw - 40 * k), rh = 7 * k, rx = (bw - rw) / 2, ry = bh + 14 * k;
    if (tejidas > 0) swatch.rect(rx + 4 * k, ry + 4 * k, rw, tejidas * rh).fill(INK);
    for (let b = 0; b < tejidas; b++) {
      const pallay = b % 2 === 1, yb = ry + b * rh;
      swatch.rect(rx, yb, rw, rh).fill(pallay ? (S.dark ? 0xefe4cf : 0xfbf3e4) : (PAL[Math.floor(b / 2) % PAL.length] as number));
      if (!pallay) continue;
      const d = rh * 0.34;
      for (let px = rx + 6 * k; px < rx + rw - 3 * k; px += 9 * k) swatch.poly([px, yb + rh / 2 - d, px + d, yb + rh / 2, px, yb + rh / 2 + d, px - d, yb + rh / 2]).fill(INK);
    }
    if (tejidas > 0) swatch.rect(rx, ry, rw, tejidas * rh).stroke({ width: 2 * k, color: INK });
    cinchText.text = phase === "cinch" ? `${textoDeAguayo("cPasCinchLbl")} ${pulls}/${PULLS}` : "";
    if (phase === "lift") crownUI.at((tAll - T_LIFT) / 1);
  }

  S.run((dt, now) => {
    tAll += dt;
    phase = tAll < T_DROP ? "spread" : tAll < T_WEAVE ? "drop" : tAll < T_CINCH ? "weave" : tAll < T_KNOT ? "cinch" : tAll < T_LIFT ? "knot" : "lift";
    if (phase === "drop") {
      const want = Math.floor(clamp((tAll - T_DROP) / (T_WEAVE - T_DROP), 0, 1) * Math.min(24, n));
      while (dropTicks < want) {
        beep(note(dropTicks % 2 === 0 ? 5 : 8), 0.06, "triangle", 0.035);
        dropTicks++;
      }
    }
    if (phase === "weave") {
      const want = Math.floor(clamp((tAll - T_WEAVE) / (T_CINCH - T_WEAVE), 0, 1) * 18);
      while (weaveTicks < want) {
        beep(note(10 + (weaveTicks % 5)), 0.14, "sine", 0.025);
        weaveTicks++;
      }
    }
    script(dt);
    acc += dt;
    let guard = 0;
    while (acc >= DT && guard++ < 12) {
      step(DT);
      acc -= DT;
    }
    if (acc > DT) acc = 0;
    direct();
    cam.update(dt);
    cam.apply(S.scene, S.sw(), S.sh(), now);
    draw(now);
    if (phase === "lift") tHold += dt * paceFactor();
    if (tHold >= WINNER_HOLD) {
      phase = "dead";
      if (audit) audit.done = true;
      S.cleanup();
    }
  });
}
