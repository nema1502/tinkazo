import { T, getLang, t } from "../i18n";
import { beep, beepFor, fanfare, note } from "../sound";
import { drawAvatar, paceFactor, setGameLength, type Beacon } from "../state";
import { INK, WINNER_HOLD, chrome, clamp, ease, mount, drawWinnerPlate, flashScreen, markPlate, winnerNames, winnersLabel } from "./overlay";
import { ajustarEnRenglones, nombreEnCaja, planNombres, type Formas } from "./nombres";
import { writeStory } from "./drama";

/**
 * Cierre de Libro.
 *
 * Stellar cierra un ledger cada cinco segundos, y esa es la frase que repiten
 * en todas las charlas. El juego dura eso: cuatro segundos y medio.
 *
 * Existe porque hay un hueco real. La ruleta se muere a los veinticuatro
 * nombres y la carrera sólo muestra ocho carriles. Acá cada participante es una
 * tarjeta, y con doscientos se ve mejor que con veinte, porque hay más que
 * barrer.
 *
 * El ganador llega dado. Lo sembrado es en qué orden caen los demás.
 */

type Phase = "fall" | "sweep" | "stamp" | "seal" | "dead";

interface Card {
  idx: number;
  /** Posición actual y destino, para el reacomodo. */
  x: number;
  y: number;
  tx: number;
  ty: number;
  w: number;
  h: number;
  tw: number;
  th: number;
  /** 0 mientras cae, 1 cuando está puesta. */
  in: number;
  alive: boolean;
  /** Cuándo la barrió el cierre, para la desintegración. */
  killed: number;
  bits: { x: number; y: number; vx: number; vy: number; r: number }[];
  stamp: number;
  /** El susto: la barra pasó por encima y casi se la lleva. De 1 a 0. */
  susto: number;
}

/**
 * Las pasadas del cierre y cuánto elimina cada una.
 *
 * Eran tres fijas, con cortes 0,62 / 0,74 / resto, y con menos de treinta
 * participantes **la tercera no eliminaba a nadie**: el narrador anunciaba
 * "¡última pasada!", la barra verde cruzaba la pantalla entera y no pasaba
 * nada. Con dieciocho personas la primera mataba once, la segunda cuatro y la
 * tercera cero, o sea que la eliminación más grande iba primero y la pasada más
 * dramática iba vacía. La curva estaba al revés.
 *
 * Ahora el plan depende de cuánta gente hay, los cortes van subiendo y ninguna
 * pasada se anuncia si no tiene a quién sacar.
 */
function sweepPlan(n: number, final: number): { from: "top" | "bottom"; cut: number }[] {
  const room = Math.max(0, n - final);
  // Más pasadas cuando hay gente para barrer. Con cuatro, el juego duraba seis
  // segundos y el selector de duración lo tenía que estirar al tope para llegar
  // a algo mirable. Una pasada más es contenido; estirar no lo es.
  const count = room >= 24 ? 6 : room >= 14 ? 5 : room >= 9 ? 4 : room >= 4 ? 3 : room >= 2 ? 2 : 1;
  const cuts = [[1], [0.55, 1], [0.5, 0.6, 1], [0.45, 0.55, 0.6, 1],
    [0.4, 0.45, 0.5, 0.6, 1], [0.35, 0.4, 0.45, 0.5, 0.6, 1]][count - 1] as number[];
  return cuts.map((cut, i) => ({ from: i % 2 === 0 ? "top" : "bottom", cut } as const));
}

/**
 * Cuánto dura cada pasada, según cuánta gente haya.
 *
 * Con doscientos participantes el juego duraba lo mismo que con dos, así que
 * los nombres estaban en pantalla menos de dos segundos antes de que quedara
 * el podio. La sala no alcanzaba a ver a nadie. Con más gente, más tiempo de
 * barrido: hay más que mirar.
 */
const sweepDur = (n: number): number => clamp(1.8 + n / 80, 1.8, 3.2);
/** Y un respiro antes de sellar, para leer a los tres que quedaron. */
const HOLD = 2.0;
/** Cuánto tarda entre un sello y el siguiente, en el desfile final. */
const STAMP_GAP = 0.7;
/** Lo que tardan las tarjetas en caer y acomodarse al principio. */
const FALL = 1.4;

export function ledgerClose(
  names: string[],
  winners: readonly number[],
  beacon: Beacon,
  done: () => void,
): void {
  // La animación se centra en el primero; el cartel y el narrador cantan
  // a todos. Con tres premios sorteados, la sala tiene que oír tres nombres.
  const winnerIdx = winners[0] ?? 0;
  /** Cómo se llama cada uno en las tarjetas y en el relator: el nombre y el primer apellido. El entero es de quien gana. */
  const formas = planNombres(names).formas;
  const st = mount(beacon, done, () => skip());
  if (!st) {
    done();
    return;
  }
  const { c, W, H, u, rng, color, say, dark, cleanup, run } = st;

  const n = names.length;
  /** Cuántas quedan en la mesa final. Con dos participantes, dos. */
  // Nunca tantos finalistas como participantes: con tres personas y tres
  // finalistas la única pasada del juego no elimina a nadie, que es justo el
  // problema que `sweepPlan` viene a arreglar.
  const FINAL = Math.min(3, Math.max(1, n - 1));
  const SWEEPS = sweepPlan(n, FINAL);
  /* El director de emoción elige el arco. En el Cierre de Libro, el susto es
     la última barrida pasando por encima de la tarjeta ganadora, que tiembla
     en rojo y casi se desarma; el duelo es el último sello, que se queda
     flotando sobre la ganadora y a último momento se va a la otra. */
  const story = writeStory(rng, Math.max(2, n), winnerIdx % Math.max(2, n));
  const susto = story.arc === "susto" && n >= 2;
  const duda = story.arc === "duelo" && FINAL >= 2;
  st.canvas.dataset.arco = story.arc;
  /** Cuánto flota el sello sobre la ganadora antes de irse. */
  const DUDA = 0.9;
  // Lo que dura sin estirar: la caída, las pasadas, el respiro para leer a los
  // finalistas, el desfile de sellos y el remate.
  setGameLength(
    FALL + SWEEPS.length * sweepDur(n) + HOLD + (FINAL - 1) * STAMP_GAP + 0.8 + (duda ? DUDA : 0),
    WINNER_HOLD,
  );


  let phase: Phase = "fall";
  let tPhase = 0;
  let sweepI = 0;
  let sweepY = 0;
  let stampI = 0;
  let sealK = 0;
  let fallTicks = 0;
  let killTicks = 0;
  let ledgerBump = false;
  let tHold = 0;
  let heldTicks = 0;
  let saidSusto = false;
  let saidDuda = false;
  let flashK = 0;
  let shake = 0;

  const cards: Card[] = names.map((_, i) => ({
    idx: i, x: 0, y: 0, tx: 0, ty: 0, w: 0, h: 0, tw: 0, th: 0,
    in: 0, alive: true, killed: 0, bits: [], stamp: 0, susto: 0,
  }));

  /**
   * El orden en que caen las tarjetas.
   *
   * Cada pasada elimina a las que están más abajo de esta lista, así que acá
   * se decide quién sobrevive a la segunda ronda. El ganador se pone primero
   * para que nunca lo barran: el resultado no lo decide este archivo.
   */
  const rank = cards.map((q) => q.idx).filter((i) => i !== winnerIdx);
  for (let i = rank.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rank[i], rank[j]] = [rank[j] as number, rank[i] as number];
  }
  rank.unshift(winnerIdx);
  const rankOf = new Map(rank.map((idx, pos) => [idx, pos]));

  layout(n);

  /**
   * Acomoda las `m` tarjetas vivas en una grilla centrada.
   *
   * En la mesa final (`finale`) la cámara se acerca: una sola columna y
   * tarjetas del doble. Quedaban tres tarjetas de 260 por 94 en el medio de
   * una pantalla oscura, con los nombres a 22 píxeles, durante los ocho
   * segundos de más tensión del juego. De cerca se leía; desde el fondo de la
   * sala eran tres rayas y unas cruces finitas.
   */
  function layout(m: number, finale = false): void {
    const k = u();
    const w = W();
    const h = H();
    const alive = cards.filter((q) => q.alive);
    // Las columnas salen de la forma de la pantalla, no de un 1,7 fijo.
    // Ese número era la proporción de un proyector, y en un celular vertical
    // repartía once tarjetas en cinco columnas: quedaban diminutas, apretadas
    // arriba a la izquierda, con los nombres reemplazados por barritas, y
    // media pantalla vacía debajo.
    const cols = finale ? 1 : Math.max(1, Math.round(Math.sqrt(m * (w / h))) || 1);
    const rows = Math.ceil(m / cols);
    const gap = (finale ? 18 : 8) * k;
    let cw = clamp((w * 0.86) / cols - gap, 34 * k, (finale ? 560 : 260) * k);
    let ch = cw * 0.36;
    // Y que la grilla entera entre a lo alto, entre la barra de arriba y la caja
    // del relator: centrada en toda la pantalla, la mesa final de tres dejaba
    // la tercera tarjeta medio tapada por la caja.
    const arriba = chrome(c).arriba + 12 * k;
    const abajo = h - chrome(c).abajo - 12 * k;
    const maxH = Math.min(h * 0.74, abajo - arriba);
    if (rows * (ch + gap) - gap > maxH) {
      ch = (maxH + gap) / rows - gap;
      cw = Math.max(34 * k, ch / 0.36);
    }
    const gw = cols * (cw + gap) - gap;
    const gh = rows * (ch + gap) - gap;
    const x0 = w / 2 - gw / 2;
    const y0 = arriba + (abajo - arriba - gh) / 2;
    alive.forEach((q, i) => {
      q.tx = x0 + (i % cols) * (cw + gap);
      q.ty = y0 + Math.floor(i / cols) * (ch + gap);
      q.tw = cw;
      q.th = ch;
      if (q.w === 0) {
        q.w = cw;
        q.h = ch;
        // Caen desde arriba, escalonadas por su puesto en el orden sembrado.
        q.x = q.tx;
        q.y = -ch - rng() * h * 0.5;
      }
    });
  }

  function kill(q: Card): void {
    q.alive = false;
    q.killed = 0;
    const k = u();
    // Se desintegra en cuatro cuadraditos que caen rotando.
    for (let i = 0; i < 4; i++) {
      q.bits.push({
        x: q.x + (i % 2) * (q.w / 2),
        y: q.y + Math.floor(i / 2) * (q.h / 2),
        vx: (rng() - 0.5) * 220 * k,
        vy: -rng() * 120 * k,
        r: (rng() - 0.5) * 6,
      });
    }
    killTicks++;
    // Cada ocho bajas: con dieciocho participantes se oía **una sola vez** en
    // todo el juego. Cada tres, y en dos notas que alternan.
    if (killTicks % 3 === 0) beep(note(killTicks % 6 === 0 ? 10 : 12), 0.03, "square", 0.022);
  }

  function startSweep(): void {
    phase = "sweep";
    tPhase = 0;
    // 180, 270 y 400 Hz son tres alturas sin relación entre ellas ni con la
    // escala, y duraban 0,8 s reales para tapar una pasada de 1,33 s: medio
    // segundo de barra avanzando en silencio, y 1,29 s en épico. Ahora sube un
    // grado por pasada y dura lo que dura la barra, en cualquier ritmo.
    setTimeout(() => beepFor(note(sweepI), sweepDur(n) + 0.15, "sawtooth", 0.03), 90);
    const last = sweepI === SWEEPS.length - 1;
    const key = last ? "cLedgerSweep3" : sweepI === 0 ? "cLedgerSweep" : "cLedgerSweep2";
    say(t(key), 0.2 + (sweepI / Math.max(1, SWEEPS.length - 1)) * 0.6);
  }

  /** Cuántas sobreviven a la pasada `i`. */
  function survivors(i: number): number {
    const alive = cards.filter((q) => q.alive).length;
    if (i >= SWEEPS.length - 1) return FINAL;
    const cut = SWEEPS[i]?.cut ?? 0.6;
    // Piso: hay que dejarle gente a las pasadas que faltan, una por cabeza.
    // Techo: ésta también tiene que sacar a alguien. Entre los dos, el corte.
    const left = SWEEPS.length - 1 - i;
    const ceilK = Math.max(FINAL, alive - 1);
    const floorK = Math.min(FINAL + left, ceilK);
    return clamp(Math.round(alive * (1 - cut)), floorK, ceilK);
  }

  function endSweep(): void {
    const keep = survivors(sweepI);
    const alive = cards.filter((q) => q.alive).sort((a, b) => (rankOf.get(a.idx) ?? 0) - (rankOf.get(b.idx) ?? 0));
    alive.slice(keep).forEach(kill);
    layout(keep, sweepI + 1 >= SWEEPS.length);
    beep(note(12), 0.12, "triangle", 0.05);
    sweepI++;
    if (sweepI >= SWEEPS.length) {
      phase = "stamp";
      tPhase = 0;
      stampI = 0;
      say(t("cLedgerFinal"), 0.8);
    } else {
      startSweep();
    }
  }

  function toSeal(): void {
    phase = "seal";
    tPhase = 0;
    sealK = 0;
    flashK = 1;
    shake = 1;
    say(T[getLang()].cWin(winnersLabel(names, winners), winners.length > 1), 1);
    fanfare();
    // Después del acorde, no dentro: a 0 ms quedaba enmascarado por la fanfarria.
    setTimeout(() => beep(note(18), 0.12, "triangle", 0.045), 520);
  }

  /** Saltar deja la misma imagen final: la ganadora sellada, sola. */
  function skip(): void {
    if (phase === "seal" || phase === "dead") return;
    cards.forEach((q) => {
      if (q.idx !== winnerIdx && q.alive) kill(q);
    });
    layout(1);
    const win = cards[winnerIdx] as Card;
    win.in = 1;
    win.x = win.tx;
    win.y = win.ty;
    win.w = win.tw;
    sweepI = SWEEPS.length;
    toSeal();
  }

  function update(dt: number): void {
    tPhase += dt;

    for (const q of cards) {
      if (q.alive) {
        // Overshoot al caer, y un snap corto al reacomodarse.
        q.in = Math.min(1, q.in + dt * 2.2);
        const sp = Math.min(1, dt * 12);
        q.x += (q.tx - q.x) * sp;
        q.y += (q.ty - q.y) * sp;
        q.w += (q.tw - q.w) * sp;
        q.h += (q.th - q.h) * sp;
      } else {
        q.killed += dt;
        const k = u();
        for (const b of q.bits) {
          b.vy += 900 * k * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.r += dt * 4;
        }
      }
      if (q.stamp > 0) q.stamp = Math.min(1, q.stamp + dt * 8);
      q.susto = Math.max(0, q.susto - dt * 1.4);
    }

    if (phase === "fall") {
      const want = Math.floor(clamp(tPhase / FALL, 0, 1) * Math.min(24, n));
      while (fallTicks < want) {
        // Sumar siete hercios por tarjeta es una máquina contando, y a 0,012 de
        // volumen no se oía: eran dieciocho de los treinta y tres sonidos del
        // juego, todos inaudibles.
        beep(note(fallTicks % 2 === 0 ? 3 : 4), 0.045, "square", 0.028);
        fallTicks++;
      }
      if (tPhase >= FALL) startSweep();
      return;
    }

    if (phase === "sweep") {
      const p = clamp(tPhase / sweepDur(n), 0, 1);
      const dir = SWEEPS[sweepI]?.from ?? "top";
      sweepY = dir === "top" ? p * H() : (1 - p) * H();
      if (susto && !saidSusto && sweepI === SWEEPS.length - 1) {
        const win = cards[winnerIdx] as Card;
        const cy = win.y + win.h / 2;
        if (dir === "top" ? sweepY >= cy : sweepY <= cy) {
          saidSusto = true;
          win.susto = 1;
          say(T[getLang()].cLedgerClose(formas[winnerIdx]?.[2] ?? ""), 0.75);
          beep(note(1), 0.1, "square", 0.05);
          setTimeout(() => beep(note(0), 0.14, "sine", 0.045), 90);
        }
      }
      if (p >= 1) endSweep();
      return;
    }

    if (phase === "stamp") {
      // Un respiro para leer a los que quedaron, y recién ahí los sellos. La
      // ganadora queda última.
      //
      // El respiro no es silencio. Con dos segundos de juego, que estirados son
      // tres y medio, más el hueco antes del remate, quedaban 4,3 segundos sin
      // que sonara nada: una escena muerta justo donde la sala está leyendo tres
      // nombres y esperando. Un latido lento no tapa la lectura y sostiene la
      // tensión, que es exactamente lo que hace un corazón.
      if (tPhase < HOLD) {
        const late = Math.floor(tPhase / 0.55);
        while (heldTicks < late) {
          heldTicks++;
          beep(note(0), 0.16, "sine", 0.045);
          setTimeout(() => beep(note(0), 0.12, "sine", 0.03), 150);
        }
        return;
      }
      const losers = cards.filter((q) => q.alive && q.idx !== winnerIdx);
      // El sello i cae a HOLD + (i + 1) · STAMP_GAP; en el duelo, el último
      // espera lo que dura la duda.
      const stampAt = (i: number): number => HOLD + (i + 1) * STAMP_GAP + (duda && i === losers.length - 1 ? DUDA : 0);
      const dudaDesde = stampAt(losers.length - 1) - DUDA;
      if (duda && !saidDuda && tPhase >= dudaDesde) {
        saidDuda = true;
        say(T[getLang()].cLedgerHover(formas[winnerIdx]?.[2] ?? ""), 0.85);
      }
      while (stampI < losers.length && tPhase >= stampAt(stampI)) {
        if (duda && stampI === losers.length - 1) say(T[getLang()].cLedgerNope((losers[stampI] as Card) ? formas[(losers[stampI] as Card).idx]?.[2] ?? "" : ""), 0.9);
        const q = losers[stampI] as Card;
        q.stamp = 0.001;
        // 140 Hz es un do sostenido fuera de escala, y además era el golpe más
        // fuerte de media partida. El cuerpo abajo y lo que se oye arriba.
        beep(note(0), 0.1, "square", 0.07);
        beep(note(5), 0.18, "sine", 0.05);
        stampI++;
      }
      // Medio segundo largo entre el último sello de los que pierden y el
      // remate, y en ese hueco no suena nada.
      if (stampI >= losers.length && tPhase >= HOLD + losers.length * STAMP_GAP + 0.8 + (duda ? DUDA : 0)) toSeal();
      return;
    }

    if (phase === "seal") {
      sealK = Math.min(1, sealK + dt * 2.2);
      if (!ledgerBump && sealK >= 0.5) {
        ledgerBump = true;
        // Sonaba fuerte para un número de trece píxeles que nadie mira, encima
        // del sello final. Queda apenas como un roce.
        beep(note(14), 0.06, "triangle", 0.025);
      }
      // En segundos reales: eran 1,5 s de juego, o sea 1,2 s en modo rápido.
      tHold += dt * paceFactor();
      flashK = Math.max(0, flashK - dt * paceFactor() * 4);
      if (tHold >= WINNER_HOLD) {
        phase = "dead";
        cleanup();
      }
    }
  }

  // -------------------------------------------------------------------- dibujo
  function drawPaper(now: number): void {
    const k = u();
    c.fillStyle = dark ? "#221a33" : "#fff6e9";
    c.fillRect(0, 0, W(), H());
    // Trama de puntos que baja: papel de contador, en movimiento.
    const step = 22 * k;
    const off = (now * 6 * k) % step;
    c.fillStyle = dark ? "rgba(246,239,226,0.06)" : "rgba(25,25,25,0.06)";
    for (let y = -step + off; y < H(); y += step) {
      for (let x = 0; x < W(); x += step) c.fillRect(x, y, 2 * k, 2 * k);
    }
  }

  function drawCard(q: Card): void {
    const k = u();
    if (!q.alive) {
      // Se van rápido y en su propio color: grises y grandes tapaban la mesa.
      const a = Math.max(0, 1 - q.killed * 2.6);
      if (a <= 0) return;
      c.globalAlpha = a * 0.7;
      c.fillStyle = color(q.idx);
      const s = a;
      for (const b of q.bits) {
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.r);
        c.fillRect(0, 0, (q.w / 2) * s, (q.h / 2) * s);
        c.restore();
      }
      c.globalAlpha = 1;
      return;
    }
    const e = ease.outBack(clamp(q.in, 0, 1));
    // En la mesa final las tarjetas laten con el corazón que suena: el oído y
    // el ojo cuentan lo mismo, y la escena no queda quieta mientras la sala lee.
    const late = phase === "stamp" && q.stamp === 0 ? 1 + 0.045 * Math.exp(-((tPhase % 0.55) * 7)) : 1;
    const w = q.w * (0.94 + 0.06 * e) * late;
    const h = q.h * (0.94 + 0.06 * e) * late;
    c.save();
    c.translate(-(w - q.w) / 2, -(h - q.h) / 2);
    // El susto: tiembla, del reloj y no del azar.
    if (q.susto > 0) c.translate(Math.sin(tPhase * 70) * 7 * k * q.susto, Math.sin(tPhase * 53 + 1) * 3 * k * q.susto);
    c.fillStyle = INK;
    c.fillRect(q.x + 4 * k, q.y + 4 * k, w, h);
    c.fillStyle = dark ? "#2d2342" : "#ffffff";
    c.fillRect(q.x, q.y, w, h);
    c.lineWidth = 3 * k;
    c.strokeStyle = INK;
    c.strokeRect(q.x, q.y, w, h);

    const col = color(q.idx);
    // La barra de color a la izquierda es la firma de la transacción: está
    // siempre, con la tarjeta grande y con la chica.
    c.fillStyle = col;
    c.fillRect(q.x + 5 * k, q.y + 5 * k, 6 * k, h - 10 * k);

    // Con la tarjeta chica el nombre no entra. Quedan dos rayitas que se leen
    // como texto sin serlo, y la tarjeta sigue pareciendo una transacción.
    if (w > 110 * k) {
      const av = Math.min(h * 0.62, 24 * k);
      drawAvatar(c, names[q.idx] ?? "", q.x + 16 * k, q.y + (h - av) / 2, av);
      const tx = q.x + 16 * k + av + 8 * k;
      const room = q.x + w - 12 * k - tx;
      // El tercer tope es por el sitio que queda para el nombre. Sin él la
      // tipografía crecía con el alto de la tarjeta y en dos columnas quedaba
      // "Jorg...ani": la tarjeta era grande y el nombre igual no entraba.
      c.font = `700 ${Math.min(46 * k, h * 0.34, room * 0.115)}px system-ui, sans-serif`;
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillStyle = dark ? "#f6efe2" : INK;
      c.fillText(nombreEnCaja(formas[q.idx] as Formas, 3, room, (s) => c.measureText(s).width).texto, tx, q.y + h / 2, room);
      c.textBaseline = "alphabetic";
    } else {
      c.fillStyle = dark ? "rgba(246,239,226,0.32)" : "rgba(25,25,25,0.22)";
      c.fillRect(q.x + 16 * k, q.y + h * 0.33, w - 26 * k, 3 * k);
      c.fillRect(q.x + 16 * k, q.y + h * 0.58, (w - 26 * k) * 0.55, 3 * k);
    }

    if (q.stamp > 0) drawStamp(q, false);
    if (q.susto > 0) {
      // En rojo, y con pedazos que se sueltan y vuelven.
      c.fillStyle = `rgba(233,61,156,${0.4 * q.susto})`;
      c.fillRect(q.x, q.y, w, h);
      c.fillStyle = color(q.idx);
      const lejos = Math.sin(Math.PI * q.susto) * 26 * k;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + 0.4;
        c.fillRect(q.x + w / 2 + Math.cos(a) * (w * 0.4 + lejos), q.y + h / 2 + Math.sin(a) * (h * 0.5 + lejos), 8 * k, 8 * k);
      }
    }
    c.restore();
  }

  /** El sello que duda: flota sobre la ganadora, temblando, sin caer. */
  function drawDuda(): void {
    if (!duda || phase !== "stamp") return;
    const losers = cards.filter((q) => q.alive && q.idx !== winnerIdx);
    const cae = HOLD + losers.length * STAMP_GAP + DUDA;
    const desde = cae - DUDA;
    if (tPhase < desde || tPhase >= cae || stampI >= losers.length) return;
    const k = u();
    const win = cards[winnerIdx] as Card;
    const f = (tPhase - desde) / DUDA;
    const s = Math.min(win.w * 0.5, win.h * 0.78) * (1.5 + 0.08 * Math.sin(tPhase * 18));
    const cx = win.x + win.w - Math.min(win.w * 0.28, win.h * 0.5) + Math.sin(tPhase * 9) * 6 * k;
    const cy = win.y + win.h / 2 - 30 * k * (1 - f);
    c.save();
    c.globalAlpha = 0.75;
    c.translate(cx, cy);
    c.rotate(-0.14 + Math.sin(tPhase * 7) * 0.08);
    c.lineWidth = 5 * k;
    c.strokeStyle = "#e93d9c";
    c.strokeRect(-s / 2, -s / 2, s, s);
    c.beginPath();
    c.moveTo(-s * 0.25, -s * 0.25);
    c.lineTo(s * 0.25, s * 0.25);
    c.moveTo(s * 0.25, -s * 0.25);
    c.lineTo(-s * 0.25, s * 0.25);
    c.stroke();
    c.restore();
  }

  function drawStamp(q: Card, ok: boolean): void {
    const k = u();
    const e = 2.4 - 1.4 * ease.outCubic(Math.min(1, q.stamp));
    const s = Math.min(q.w * 0.5, q.h * 0.78) * e;
    // Pegado al borde derecho: centrado tapaba el nombre justo cuando la sala
    // lo está leyendo.
    const cx = q.x + q.w - Math.min(q.w * 0.28, q.h * 0.5);
    const cy = q.y + q.h / 2;
    c.save();
    c.translate(cx, cy);
    c.rotate(-0.14);
    c.lineWidth = 4 * k;
    c.strokeStyle = ok ? "#00a896" : "#e93d9c";
    c.strokeRect(-s / 2, -s / 2, s, s);
    c.beginPath();
    if (ok) {
      c.moveTo(-s * 0.25, 0);
      c.lineTo(-s * 0.05, s * 0.22);
      c.lineTo(s * 0.28, -s * 0.22);
    } else {
      c.moveTo(-s * 0.25, -s * 0.25);
      c.lineTo(s * 0.25, s * 0.25);
      c.moveTo(s * 0.25, -s * 0.25);
      c.lineTo(-s * 0.25, s * 0.25);
    }
    c.stroke();
    c.restore();
  }

  function drawSweep(): void {
    const k = u();
    const dir = SWEEPS[sweepI]?.from ?? "top";
    const grad = 60 * k;
    const g = c.createLinearGradient(0, sweepY - (dir === "top" ? grad : -grad), 0, sweepY);
    g.addColorStop(0, "rgba(0,168,150,0)");
    g.addColorStop(1, "rgba(0,168,150,0.45)");
    c.fillStyle = g;
    c.fillRect(0, Math.min(sweepY, sweepY - (dir === "top" ? grad : -grad)), W(), grad);
    c.fillStyle = "#00a896";
    c.fillRect(0, sweepY - 7 * k, W(), 14 * k);
    c.fillStyle = INK;
    c.fillRect(0, sweepY - 9 * k, W(), 3 * k);
    c.fillRect(0, sweepY + 7 * k, W(), 3 * k);
  }

  function drawHud(): void {
    const k = u();
    c.font = `700 ${13 * k}px ui-monospace, Consolas, monospace`;
    c.textAlign = "left";
    c.fillStyle = dark ? "rgba(246,239,226,0.6)" : "rgba(25,25,25,0.55)";
    const round = beacon.round + (ledgerBump ? 1 : 0);
    c.fillText(`${t("cLedgerNo")} #${round}`, 22 * k, H() - chrome(c).abajo);
  }

  function drawSeal(): void {
    const k = u();
    const win = cards[winnerIdx] as Card;
    const e = ease.outBack(Math.min(1, sealK));
    // Con varios premios, el cartel común con todos los nombres. La tarjeta
    // sellada mostraba uno solo: el relator cantaba dos ganadores y la pantalla
    // uno, que es mentir sobre lo que acaba de pasar.
    if (winners.length > 1) {
      drawWinnerPlate(c, winnerNames(names, winners), W() / 2, H() * 0.5, k, e);
      return;
    }
    // La tarjeta ganadora no es "la misma un poco más grande": cambia de color
    // y de tamaño, porque es lo único que la sala tiene que mirar.
    // Con tope. La tarjeta ganadora crece dos veces y media, y desde que las
    // tarjetas se reparten según la forma de la pantalla son mucho más anchas
    // en vertical: la ganadora terminaba tocando los dos bordes del lienzo, sin
    // aire alrededor. Una foto sin margen no se lee como foto.
    const crece = 1 + 1.4 * e;
    const cw = Math.min(win.w * crece, W() - 56 * k);
    const ch = Math.min(win.h * crece, H() * 0.34);
    const cx = W() / 2 - cw / 2;
    const cy = win.y + win.h / 2 - ch / 2;
    c.fillStyle = "#e93d9c";
    c.fillRect(cx + 10 * k, cy + 10 * k, cw, ch);
    c.fillStyle = "#ffc629";
    c.fillRect(cx, cy, cw, ch);
    c.lineWidth = 6 * k;
    c.strokeStyle = INK;
    c.strokeRect(cx, cy, cw, ch);
    markPlate(c, cx, cy, cw, ch);

    const name = names[winnerIdx] ?? "";
    const av = ch * 0.62;
    drawAvatar(c, name, cx + 20 * k, cy + (ch - av) / 2, av);
    const letra = Math.min(52 * k, ch * 0.5);
    c.font = `900 ${letra}px system-ui, sans-serif`;
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = INK;
    const tx = cx + 20 * k + av + 14 * k;
    // El nombre de quien gana va entero: en dos renglones si hace falta, y a la letra que entre.
    const a = ajustarEnRenglones(name, cx + cw - 20 * k - tx, (s) => c.measureText(s).width, 0.45, 2);
    c.font = `900 ${letra * a.escala}px system-ui, sans-serif`;
    a.lineas.forEach((l, i) => c.fillText(l, tx, cy + ch / 2 + (i - (a.lineas.length - 1) / 2) * letra * a.escala * 1.08, cx + cw - 20 * k - tx));
    c.textBaseline = "alphabetic";

    const label = t("cLedgerOk");
    c.font = `900 ${34 * k}px system-ui, sans-serif`;
    c.textAlign = "center";
    const bw = c.measureText(label).width + 48 * k;
    const bh = 62 * k;
    const bx = W() / 2 - bw / 2;
    const by = cy + ch + 34 * k;
    c.globalAlpha = Math.min(1, sealK * 1.6);
    c.fillStyle = INK;
    c.fillRect(bx + 7 * k, by + 7 * k, bw, bh);
    c.fillStyle = "#00a896";
    c.fillRect(bx, by, bw, bh);
    c.lineWidth = 5 * k;
    c.strokeStyle = INK;
    c.strokeRect(bx, by, bw, bh);
    c.fillStyle = INK;
    c.textBaseline = "middle";
    c.fillText(label, W() / 2, by + bh / 2);
    c.textBaseline = "alphabetic";
    c.globalAlpha = 1;
  }

  run((dt, now) => {
    update(dt);
    shake = Math.max(0, shake - dt * 2.2);
    // El temblor del golpe. La carrera y la constelación ya lo tenían; acá
    // faltaba, y es lo que hace que el revelado se sienta en el cuerpo y no
    // sólo se vea. Sale del reloj y no del azar, para que la misma ronda se
    // dibuje igual a 60 y a 144 cuadros por segundo.
    const tem = shake > 0;
    if (tem) {
      c.save();
      c.translate(Math.sin(shake * 97) * 9 * shake * u(), Math.sin(shake * 131 + 1.7) * 7 * shake * u());
    }
    drawPaper(now);
    for (const q of cards) if (!q.alive) drawCard(q);
    // En el sello las perdedoras se apagan: si no, asoman por detrás de la
    // tarjeta amarilla y le roban la foto.
    if (phase === "seal") c.globalAlpha = Math.max(0, 1 - sealK * 1.6);
    for (const q of cards) {
      if (!q.alive) continue;
      if (phase === "seal" && q.idx === winnerIdx) continue;
      drawCard(q);
    }
    c.globalAlpha = 1;
    drawDuda();
    if (tem) c.restore();
    if (phase === "sweep") drawSweep();
      // El fogonazo del revelado: el golpe visual que separa "apareció un
      // nombre" de "pasó algo". Va debajo del cartel, no encima.
    flashScreen(c, W(), H(), flashK);
    if (phase === "seal") drawSeal();
    drawHud();
  });
}
