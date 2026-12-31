import { cuantosSeNombran, envolverConAviso, nombresDelJuego, planNombres } from "./nombres";
import { $ } from "../dom";
import { LCOLORS, drawAvatar, numeroDelPremio, paceFactor, skipMotion, type Beacon } from "../state";
import { esSoloMirar } from "../solo-mirar";
import { nameList, setPickSeed, t } from "../i18n";
import { musicCue, startMusic, stopMusic } from "../music";
import { mantenerDespierta, soltarDespierta } from "../ui/despierta";
import { entornoDeAhora, grandeRechazada } from "../ui/vista-grande";

/**
 * Lo que comparten todos los juegos.
 *
 * Montar el modo estadio, sembrar el azar con la ronda del faro público, registrar el
 * botón de saltar y desmontar sin dejar nada colgado es el mismo trabajo en
 * cada juego. Estaba escrito dentro de la carrera, así que cada juego nuevo lo
 * copiaba. Acá vive una sola vez.
 *
 * La regla que sostiene todo el producto: **ningún juego decide nada.** El
 * ganador llega dado desde el protocolo. Lo único que se siembra acá es cómo
 * se ve, para que la misma ronda dibuje siempre la misma animación.
 */

export interface Stage {
  canvas: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  /** Ancho y alto en píxeles de dibujo, no de CSS. */
  W: () => number;
  H: () => number;
  /** Unidad de escala: 1 en una pantalla de 720 px de alto. */
  u: () => number;
  /** Azar sembrado con la ronda. Nunca `Math.random()`. */
  rng: () => number;
  /** El color k del ciclo de la paleta. */
  color: (k: number) => string;
  /**
   * Escribe y dice una línea del narrador.
   *
   * `heat` va de 0 a 1 y es la tensión del momento. Sube el ritmo y el tono de
   * la voz: es lo que separa a un relator de alguien leyendo en voz alta.
   */
  say: (msg: string, heat?: number) => void;
  /**
   * Dibuja el chip con avatar y nombre. Devuelve su ancho.
   *
   * `scale` existe porque el chip cumple dos papeles distintos. Con doscientos
   * participantes es textura y tiene que ser chico; cuando quedan tres es el
   * dato más importante de la pantalla y a 12·u mide el 1,7% del alto, que
   * proyectado no se lee desde el fondo de la sala.
   *
   * `alRevés` ancla el chip por su borde derecho en `x`, para ponerlo a la
   * izquierda de algo: en un celular a la derecha no suele haber lugar.
   */
  /** `cara` es el nombre entero, del que sale la foto, cuando `name` es la forma del juego. */
  chip: (name: string, x: number, y: number, alpha?: number, scale?: number, alRevés?: boolean, cara?: string) => number;
  /** Desmonta y devuelve el control a la página. Idempotente. */
  cleanup: () => void;
  /** `true` cuando el tema de la página es oscuro. */
  dark: boolean;
  /** Corre `fn` en cada cuadro con el delta en segundos, hasta `cleanup`. */
  run: (fn: (dt: number, now: number) => void) => void;
}

export const INK = "#191919";

let current: { skip: () => void } | null = null;

/** El botón de saltar de la barra del estadio. En la vista de espectador no salta nada: el celular no corona antes que la sala. */
export function skipGame(): void {
  if (esSoloMirar()) return;
  current?.skip();
}

/**
 * Registra el skip de un juego que monta el estadio por su cuenta.
 *
 * Lo usa la carrera, que es anterior a este módulo y tiene su propio montaje.
 * Los juegos nuevos no lo necesitan: `mount` ya lo hace.
 */
export function registerSkip(fn: (() => void) | null): void {
  current = fn ? { skip: fn } : null;
}

/**
 * Monta el estadio. Devuelve `null` si no hay que animar, y en ese caso quien
 * llama debe cerrar el sorteo de una: es el modo `?instant=1` que usa el
 * auditor para comprobar el resultado sin esperar la animación.
 */
export function mount(beacon: Beacon, done: () => void, onSkip: () => void): Stage | null {
  // `?instant=1` existe para el auditor. Esto es para alguien que marcó en su
  // sistema que las animaciones lo marean, y que hasta ahora no tenía forma de
  // decirlo. El sorteo igual se hace y el ganador igual sale.
  if (skipMotion()) return null;
  const ov = $("stadium");
  const canvas = $<HTMLCanvasElement>("race-canvas");
  const c = canvas.getContext("2d");
  if (!c) return null;

  const commentEl = $("commentary");
  // Vacía al montar. Si no, en un evento con varios sorteos seguidos el juego
  // nuevo arrancaba mostrando "¡ganó fulano!" del sorteo anterior hasta que el
  // relator dijera su primera línea: casi tres segundos en la constelación.
  commentEl.textContent = "";
  $("st-round").textContent = `${t("seed")} ${beacon.round}`;
  ov.style.display = "block";
  document.body.style.overflow = "hidden";

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const resize = (): void => {
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
  };
  resize();
  addEventListener("resize", resize);
  takeOverScreen(ov);

  // PRNG sembrado con la aleatoriedad del faro público: la misma ronda dibuja siempre
  // la misma animación, en cualquier navegador.
  let s = parseInt(beacon.randomness.slice(0, 8), 16) | 0;
  const rng = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };

  const dark = matchMedia("(prefers-color-scheme: dark)").matches
    ? document.documentElement.dataset.theme !== "light"
    : document.documentElement.dataset.theme === "dark";
  const cs = getComputedStyle(document.documentElement);
  const P = LCOLORS.map((v) => cs.getPropertyValue(v).trim());

  const W = (): number => canvas.width;
  const H = (): number => canvas.height;
  // Nunca cero. Media docena de bucles de dibujo avanzan de a `algo * u()`, y
  // un paso de cero es un `for` que no termina y una pestaña colgada. Un alto
  // de ventana en cero dura un cuadro y no se ve, pero el cuelgue es para
  // siempre.
  const u = (): number => Math.max(canvas.height, 1) / 720;

  let rafId = 0;
  let dead = false;

  const stage: Stage = {
    canvas,
    c,
    W,
    H,
    u,
    rng,
    dark,
    color: (k) => P[k % P.length] ?? INK,
    say(msg, heat = 0) {
      commentEl.textContent = msg;
      // Con la API de animaciones en vez de quitar y poner la clase: ese truco
      // obligaba a recalcular el diseño de la página en cada línea.
      commentEl.animate(
        [{ transform: "translateX(-50%) scale(0.75)" }, { transform: "translateX(-50%) scale(1)" }],
        { duration: 280, easing: "cubic-bezier(.34,1.56,.64,1)" },
      );
      musicCue(heat);
    },
    chip(name, x, y, alpha = 1, scale = 1, alRevés = false, cara = name) {
      const k = u() * scale;
      const av = 18 * k;
      c.save();
      c.globalAlpha = alpha;
      // El espaciado de letras en lienzo existe desde 2025. En un navegador
      // viejo asignarlo no hace nada y el chip se ve igual, solo más apretado.
      c.letterSpacing = "0.01em";
      c.font = `${scale > 1.2 ? 800 : 700} ${12 * k}px system-ui, sans-serif`;
      c.textAlign = "left";
      c.textBaseline = "alphabetic";
      const bw = c.measureText(name).width + av + 18 * k;
      // Que no se salga por los costados. El chip se ancla al nodo, y un nodo
      // cerca del borde ·cosa común en una pantalla vertical· lo empujaba
      // afuera: quedaba medio nombre cortado contra el filo del lienzo.
      const bx = Math.max(6 * k, Math.min((alRevés ? x - bw : x) - 4 * k, W() - bw - 6 * k));

      const round = typeof c.roundRect === "function";
      c.beginPath();
      if (round) c.roundRect(bx, y - 14 * k, bw, 22 * k, 5 * k);
      else c.rect(bx, y - 14 * k, bw, 22 * k);
      // La sombra dura de la casa, la misma que el CSS: sin desenfoque, porque
      // el neobrutalismo no lo tiene. Hasta ahora vivía solo en la página y no
      // existía en ningún juego.
      c.shadowColor = INK;
      c.shadowBlur = 0;
      c.shadowOffsetX = 3 * k;
      c.shadowOffsetY = 3 * k;
      c.fillStyle = dark ? "#f6efe2" : "#ffffff";
      c.fill();
      c.shadowColor = "transparent";
      c.shadowOffsetX = 0;
      c.shadowOffsetY = 0;
      c.strokeStyle = INK;
      c.lineWidth = 2 * k;
      c.stroke();

      // El recorte va donde va la foto, no donde se pidió el chip: cuando el
      // chip se corría para entrar en pantalla, la foto quedaba fuera del
      // recorte y desaparecía.
      c.save();
      c.beginPath();
      if (round) c.roundRect(bx + 4 * k, y - 11 * k, av, av, 3 * k);
      else c.rect(bx + 4 * k, y - 11 * k, av, av);
      c.clip();
      drawAvatar(c, cara, bx + 4 * k, y - 11 * k, av);
      c.restore();
      c.fillStyle = INK;
      c.fillText(name, bx + av + 10 * k, y + 3 * k);
      c.letterSpacing = "0px";
      c.restore();
      return bw;
    },
    cleanup() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(rafId);
      setPickSeed(null);
      stopMusic();
      releaseScreen();
      removeEventListener("resize", resize);
      ov.style.display = "none";
      document.body.style.overflow = "";
      current = null;
      $("sec-draw").scrollIntoView({ behavior: "smooth", block: "start" });
      done();
    },
    run(fn) {
      let prev = 0;
      let start = -1;
      // El factor de ritmo divide el tiempo que ve el juego, así que las
      // fases, los avisos del narrador y los sonidos se estiran juntos y
      // nunca se desacoplan.
      const pace = paceFactor();
      const loop = (now: number): void => {
        if (dead) return;
        // Se acota el delta para que volver de una pestaña en segundo plano no
        // salte media animación de golpe.
        const dt = prev ? Math.min(0.05, (now - prev) / 1000) / pace : 0;
        prev = now;
        // El reloj de los adornos cuenta desde que arrancó el juego, no desde
        // que se abrió la página. Si no, el sol de la ruleta y los brillos
        // salían en otra posición según cuánto rato estuvo abierta la pestaña
        // antes de sortear, y la misma ronda no se dibujaba igual dos veces.
        if (start < 0) start = now;
        fn(dt, (now - start) / 1000);
        if (!dead) rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    },
  };

  // Las frases del narrador también salen del número del sorteo: con voz, dos corridas
  // de la misma ronda tienen que sonar igual.
  setPickSeed(rng);
  current = { skip: onSkip };
  // La música sale de otra parte de la ronda que el azar del juego: si usara
  // el mismo generador, prenderla cambiaría la animación.
  startMusic(parseInt(beacon.randomness.slice(8, 16), 16));
  return stage;
}

/* ------------------------------------------------------------------ pantalla
   El estadio pide la pantalla completa y le dice al sistema que no la apague.

   Los dos permisos pueden negarse, y ninguno hace falta para sortear, así que
   todo falla en silencio: el estadio ya ocupa la ventana entera por CSS.

   El bloqueo se suelta solo cuando la pestaña pasa a segundo plano, así que hay
   que volver a pedirlo al regresar. Si no, la pantalla se apaga en la mitad de
   una carrera de quince segundos porque alguien miró el celular. */


export function takeOverScreen(el: HTMLElement): void {
  // Esconder la barra del navegador solo funciona en escritorio. En iPhone no
  // hay pantalla completa de elementos, y ahí el CSS es todo lo que hay. Si la
  // persona la soltó (Escape, "Volver a la página"), no se la fuerza otra vez.
  // Un show que arrancó solo tampoco la pide: el toque que la dejaría es el de cerrarlo (`ui/reproducir-show.ts`).
  if (!document.body.dataset.showSolo && !document.fullscreenElement && el.requestFullscreen && !grandeRechazada(entornoDeAhora())) {
    void el.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
  }
  // El bloqueo de pantalla es compartido (src/ui/despierta.ts): lo pide también la espera del número.
  mantenerDespierta("estadio");
}

/**
 * El show termina sin soltar la pantalla completa: arrancó desde la espera en
 * grande y desemboca en el resultado en grande (`draw.ts`). Soltarla para
 * volver a pedirla no se puede: sin un toque, el navegador la niega.
 */
let seguirEnGrande = false;

export function seguirEnPantallaCompleta(si: boolean): void {
  seguirEnGrande = si;
}

export function releaseScreen(): void {
  soltarDespierta("estadio");
  if (document.fullscreenElement && !seguirEnGrande) void document.exitFullscreen().catch(() => undefined);
}

/**
 * La bandera de Bolivia, en tres franjas.
 *
 * Estaba mal: eran tres barras verticales pegadas, que no es una bandera de
 * nadie. La de Bolivia es de franjas **horizontales**, de arriba abajo rojo,
 * amarillo y verde, en ese orden, fijado por ley desde 1851. Dibujarla mal es
 * peor que no dibujarla.
 */
export function drawFlag(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const band = h / 3;
  ["#d52b1e", "#f9e300", "#007a33"].forEach((col, i) => {
    c.fillStyle = col;
    c.fillRect(x, y + i * band, w, band);
  });
  c.lineWidth = Math.max(1, h * 0.07);
  c.strokeStyle = INK;
  c.strokeRect(x, y, w, h);
}

/**
 * Los nombres que ganaron, listos para mostrar y para decir.
 *
 * Los juegos reciben la lista entera de ganadores, no solo el primero. Antes
 * la animación se quedaba con `winners[0]` y el cartel y el narrador cantaban
 * un solo nombre aunque se hubieran sorteado tres premios. Quien organiza
 * elegía tres y la sala escuchaba uno.
 */
/**
 * El fogonazo del revelado.
 *
 * Dos o tres cuadros de blanco en el instante exacto en que se sabe quién ganó,
 * antes de que el cartel termine de entrar. Cuesta cuatro líneas y es lo que
 * separa "apareció un nombre" de "pasó algo". La Constelación ya tenía su nova;
 * los otros cuatro revelaban sin ningún golpe visual.
 *
 * `a` va de 1 a 0 y quien llama decide en cuántos cuadros. Se corta en 0,85
 * para que la escena no desaparezca del todo: el blanco es un acento, no un
 * corte a negro.
 */
export function flashScreen(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  a: number,
): void {
  if (a <= 0) return;
  c.save();
  c.fillStyle = `rgba(255,255,255,${Math.min(0.85, a).toFixed(3)})`;
  c.fillRect(0, 0, w, h);
  c.restore();
}

/**
 * Cuánto se sostiene el cartel del ganador, **en segundos reales**.
 *
 * Leer un nombre proyectado lleva casi un segundo, reconocerlo medio más, y la
 * reacción de la sala recién llega a su pico a los dos. Los juegos lo tenían
 * entre 1,4 y 1,7 segundos de juego, así que en modo rápido el cartel se iba
 * antes de que nadie alcanzara a reaccionar.
 *
 * Va en segundos reales a propósito: lo que tarda una persona en leer no cambia
 * porque el organizador haya elegido "épica". Se acumula con
 * `tHold += dt * paceFactor()`, que deshace la división del selector.
 */
export const WINNER_HOLD = 3;

/**
 * Los píxeles de lienzo que ocupan las barras de la interfaz del estadio.
 *
 * Arriba está la barra con la marca, la ronda y los botones; abajo, la caja del
 * comentario. Las dos son HTML por encima del lienzo, así que el juego no las
 * ve y dibujaba debajo: en un celular el contador de saltos de la constelación
 * quedaba tapado por la insignia de Tinkazo y el número de ronda, detrás del
 * comentario.
 *
 * La cuenta va de píxeles de CSS a píxeles de lienzo con la proporción real,
 * que es lo único que no depende de la densidad de la pantalla.
 */
export function chrome(c: CanvasRenderingContext2D): { arriba: number; abajo: number } {
  const escala = c.canvas.height / Math.max(1, window.innerHeight);
  const angosto = window.innerWidth < 700;
  // Por debajo de 520 la ronda va en un renglón propio, debajo de la marca y
  // los botones (ver `.st-top` en styles.css), y la barra crece.
  const partida = window.innerWidth <= 520;
  // La caja del relator mide 105 en escritorio, medida: con 86 el último
  // carril de la carrera quedaba detrás.
  return { arriba: (partida ? 100 : 82) * escala, abajo: (angosto ? 118 : 106) * escala };
}

export function winnerNames(names: string[], winners: readonly number[]): string[] {
  return winners.map((i) => names[i] ?? "").filter(Boolean);
}

/** Hasta cuántas letras dice el relator a varios con su nombre entero: unos tres renglones de un celular. */
const LARGO_DEL_RELATO = 70;
/** Y a muchos con el nombre y el primer apellido: uno más. */
const LARGO_DE_MUCHOS = 100;

/**
 * Los ganadores en una línea, para el narrador: hasta diez, todos (`cuantosSeNombran`). Van enteros; si son varios y todos juntos
 * no entran en su caja, van como en el juego, y si son muchos, con la inicial del apellido: tapaba el cartel, que es el que los
 * muestra enteros siempre.
 */
export function winnersLabel(names: string[], winners: readonly number[]): string {
  let all = winnerNames(names, winners);
  const max = cuantosSeNombran(all.length);
  const largo = (): number => all.slice(0, max).join(", ").length;
  if (all.length <= 1) return all[0] ?? "";
  if (largo() > LARGO_DEL_RELATO) all = winnerNames(nombresDelJuego(names), winners);
  if (max > 3 && largo() > LARGO_DE_MUCHOS) all = winnerNames(planNombres(names).formas.map((f) => f[1]), winners);
  if (all.length <= max) return nameList(all);
  return nameList(all.slice(0, max), all.length - max);
}

/**
 * Anota en el lienzo dónde quedó el cartel del ganador, en píxeles del lienzo
 * y con la transformación que traiga el juego.
 *
 * Lo lee el auditor exigente para medir el nombre justo ahí: buscándolo por el
 * color se confundía con la franja amarilla del aguayo. Un juego que dibuja su
 * propio cartel, como el Cierre de Libro, lo llama también.
 */
export function markPlate(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const m = c.getTransform();
  c.canvas.dataset.cartel = [m.e + m.a * x, m.f + m.d * y, m.a * w, m.d * h].map((v) => Math.round(v)).join(",");
}

/**
 * El cartel del ganador, o de los ganadores.
 *
 * Con un solo premio es un nombre grande. Con varios, uno debajo del otro y
 * numerados, porque sortear tres premios y mostrar un nombre es mentir sobre
 * lo que acaba de pasar.
 */
export function drawWinnerPlate(
  c: CanvasRenderingContext2D,
  names: readonly string[],
  cx: number,
  cy: number,
  k: number,
  scale: number,
  maxSize = 64,
): void {
  const many = names.length > 1;
  let size = many ? Math.max(24 * k, (maxSize * k) / Math.min(names.length, 3)) : maxSize * k;
  let rows: string[] = [];
  c.save();
  c.translate(cx, cy);
  c.scale(scale, scale);
  c.textAlign = "center";
  c.textBaseline = "middle";

  // El tamaño sale de la altura de la pantalla, y en un celular eso no dice
  // nada del ancho: a 390 por 844 la unidad vale 2,3, así que el cartel salía
  // con tipografía de 150 píxeles sobre un lienzo de 780. Un nombre largo se
  // iba de los dos bordes y el lienzo lo recortaba sin avisar. Se achica hasta
  // que entra, que es lo que haría cualquiera a mano.
  // El cartel entra con un rebote que llega a un 10% de más, y lleva la sombra
  // corrida diez unidades: las dos cosas cuentan. Medido sólo a tamaño final,
  // en un celular un nombre largo tocaba los dos bordes en el pico del rebote
  // y la sombra quedaba cortada.
  const cabe = (c.canvas.width * 0.94) / 1.1 - 10 * k;
  let wide = 0;
  for (let i = 0; i < 9; i++) {
    c.font = `900 ${size}px system-ui, sans-serif`;
    // El nombre va entero, en los renglones que haga falta, y recién si ni así entra se achica la letra.
    const partidos = names.map((n, j) => envolverConAviso(many ? `${numeroDelPremio(j)}. ${n}` : n, cabe - 72 * k, (s) => c.measureText(s).width, true));
    rows = partidos.flatMap((p) => p.lineas);
    wide = rows.reduce((m, r) => Math.max(m, c.measureText(r).width), 0);
    // A tamaño final, no al de la animación de entrada: `scale` crece cuadro a
    // cuadro y medir contra él haría bailar la tipografía mientras entra.
    const alto = rows.length * size * 1.2 + 44 * k;
    if ((wide + 72 * k <= cabe && alto <= c.canvas.height * 0.5 && !partidos.some((p) => p.partioPalabra || p.lineas.length > 2)) || size <= 14) break;
    size *= 0.86;
  }
  const bw = wide + 72 * k;
  const lineH = size * 1.2;
  const bh = Math.max(110 * k, rows.length * lineH + 44 * k);
  markPlate(c, -bw / 2, -bh / 2, bw, bh);
  c.fillStyle = "#e93d9c";
  c.fillRect(-bw / 2 + 10 * k, -bh / 2 + 10 * k, bw, bh);
  c.fillStyle = "#ffc629";
  c.fillRect(-bw / 2, -bh / 2, bw, bh);
  c.lineWidth = 6 * k;
  c.strokeStyle = INK;
  c.strokeRect(-bw / 2, -bh / 2, bw, bh);
  c.fillStyle = INK;
  const top = -((rows.length - 1) * lineH) / 2;
  // El nombre entra un poco después que el cartel, subiendo desde el borde de
  // abajo. Antes cartel y nombre aparecían pegados y el momento se leía como
  // una sola cosa que crece; ahora primero llega el cartel y después el nombre
  // se asienta adentro, que es donde mira la sala. La animación sale del mismo
  // `scale` que trae cada juego, así que todos la tienen sin tocar nada.
  const entra = clamp((scale - 0.5) / 0.42, 0, 1);
  c.globalAlpha = entra;
  rows.forEach((r, i) => c.fillText(r, 0, top + i * lineH + (1 - entra) * lineH * 0.5));
  c.globalAlpha = 1;
  c.restore();
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
}

/** Interpolación suave, la de siempre. */
export const ease = {
  outCubic: (p: number) => 1 - Math.pow(1 - p, 3),
  inOutCubic: (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outBack: (p: number) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2),
};

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
