import { audio, destinoDeMezcla, isMuted } from "./sound";
import { anotarGolpe } from "./state";
import { MARGEN_BASE, MARGEN_MAX, adelgazadoPrendido, horizonteDeMusica, margenMusica, seguirLaGracia } from "./music-margen";
import { ACORDES, curvaDeTecho, PERFIL_BASE, VUELTAS_PENTATONICAS, type AcordeId, type Golpe, type PerfilMusica } from "./sonidos/carrera";
import { bomboYBajoChico, festejoPropio, golpePropio, musicaPropia, perfilDeMusica } from "./sonidos/carrera-eleccion";
import { ritmoPedido } from "./ritmos/eleccion";
import { permitirPistas, pistaArrancar, pistaCallar, pistaParar, pistaRemata, pistaRetener, pistaSuena, pistaTension } from "./sonidos/pistas-enganche";
import { soltarAlTerminar } from "./sonidos/suelta";
import { empiezaElJuego, suenaCon, terminaElJuego } from "./musica/como-sono";

/**
 * La música del estadio: andina con beat.
 *
 * Charango, zampoña y bombo sobre un beat electrónico, generados en el
 * navegador. Sin archivos de audio, sin licencias, y distinta en cada ronda: el
 * motivo de la zampoña y la vuelta de acordes salen de la semilla.
 *
 * Tres decisiones que no son de gusto:
 *
 * - **La escala es la pentatónica de la menor.** Tiene las mismas cinco notas
 *   que la pentatónica de do mayor de los efectos (`note()` en sound.ts), así
 *   que la música y los golpes de los juegos nunca chocan entre sí.
 * - **La música sigue a la tensión.** Cada línea de la caja del estadio trae
 *   su tensión, de 0 a 1, y la música la usa para prender capas: primero el
 *   bombo, después el charango en ritmo de huayno, el beat, la zampoña y al
 *   final todo doblado. Así sirve para todos los juegos sin que ninguno tenga
 *   que saber de música.
 * - **La sorpresa se escucha como silencio.** Cuando la tensión pega un salto
 *   (la ruleta que se para en otro nombre, el apagón del teleférico), la
 *   música se corta un tiempo entero y vuelve con un platillo. Y cuando sale
 *   el ganador, remata: bombo, platillo y el charango en trémolo.
 *
 * La música de archivo no vive en este archivo. Llega por pistas por secciones
 * (`src/sonidos/pistas-enganche.ts`): cuando el juego tiene una y suena, esa pista lleva la música y el bus
 * de osciladores queda mudo. Sin pista, o con ahorro de datos, suena esta música de osciladores, con
 * charango, beat y zampoña, como siempre. El silencio de antes del ganador, el corte de las
 * sorpresas y el remate no cambian.
 *
 * Es música de fondo: arranca prendida, más baja que los efectos, y el botón
 * de la página la apaga (y se acuerda). El sonido apagado también la apaga.
 * Desde que no hay relator con voz (28 de septiembre de 2026), es lo que
 * acompaña el show.
 */

const MUSIC_KEY = "tinkazo.musica";

function load(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) !== "0";
  } catch {
    return true;
  }
}

let enabled = load();

/**
 * Lo que suena alrededor del juego (`musica/acompanar.ts`, #852): la espera, el festejo y el resultado. Baja aparte, así que hasta que
 * llega, o donde no va, la música del juego es la de siempre.
 */
export interface AcompananteDeLaMusica {
  /** El juego pide su música. Devuelve la tensión con la que venía, `"yo"` si la toca el acompañante (un aparato justo), o `null` si no sonaba nada. */
  entra(): number | "yo" | null;
  /** El próximo uno de lo que suena, en la hora del contexto: ahí entra la del juego, en el mismo compás. */
  uno(ctx: AudioContext): number;
  /** La música del juego entra a esta hora: lo de antes termina ahí. */
  cede(en: number): void;
  /** La tensión del relato, siempre, aunque la música sea la del juego. */
  tension(heat: number): void;
  /** El juego calla la banda, o la suelta. */
  retiene(on: boolean): void;
  /** Una sorpresa: la banda calla un tiempo, de una hora a la otra. */
  sorprende(desde: number, hasta: number): void;
  /** Alguien ganó y el golpe cae a esta hora: con la banda, con la pista de archivo o, con `null`, con nadie. */
  remata(en: number, con: "banda" | "pista" | null): void;
  /** El juego terminó. `true` si sigue con el festejo: la cola de la pista se calla. */
  termina(): boolean;
  /** El aparato no llega a armar la música nota por nota. `uno`: dónde entraría a compás. Con la hora en que sigue él, o `null` si no puede. */
  releva(ctx: AudioContext, uno: number): number | null;
  /** Se prendió o se apagó la música o el sonido. */
  cambio(): void;
  /** Llegó con la música del juego ya sonando. `gano`: y con quien ganó ya dicho. */
  encuentra(gano: boolean): void;
}
let acompanante: AcompananteDeLaMusica | null = null;
export function ponerAcompanante(a: AcompananteDeLaMusica | null): void {
  acompanante = a;
  if (a && cur) a.encuentra(cur.won);
}
/** Si la música del juego está sonando, armada nota por nota o de archivo. */
export const suenaLaDelJuego = (): boolean => cur !== null;
/** La del juego ya se armó, y hasta que entre sigue sonando lo de antes. */
export const esperaSuLugar = (): boolean => cur !== null && cur.esperaA >= 0;
let retenida = false;
/** Si el juego tiene callada la música en este momento, la toque quien la toque: también si se prende recién ahora. */
export const musicaRetenida = (): boolean => retenida;
// Las pistas de archivo (`src/sonidos/pistas-enganche.ts`) bajan solo con la música y el sonido prendidos.
permitirPistas(() => enabled && !isMuted());

export const musicOn = (): boolean => enabled;

/** Prende la música en esta página sin cambiar lo que este navegador recuerda, como `silenciarPorAhora` con el sonido. */
export const musicaPorAhora = (): void => void (enabled = true);

export function toggleMusic(): void {
  enabled = !enabled;
  try {
    localStorage.setItem(MUSIC_KEY, enabled ? "1" : "0");
  } catch {
    /* que no se guarde no rompe nada */
  }
  if (!enabled) cortarLaMusica();
  acompanante?.cambio();
}

/**
 * Marca los nodos de la música. El auditor de sonido juzga los efectos de
 * cada juego (afinación, registro, golpes repetidos) y la música tiene otras
 * reglas: un bombo que se repite es un ritmo, no un error. Con la marca, el
 * auditor la cuenta aparte en vez de mezclarla con los efectos.
 */
export function tag<T extends AudioScheduledSourceNode>(n: T): T {
  (n as T & { __musica?: boolean }).__musica = true;
  // Una nota que ya quedó más de `NOTA_ATRASADA_S` en el pasado no suena: sería un tropezón fuera de compás. Pasa cuando
  // al hilo de la página le falta CPU en medio de un paso (la pestaña escondida con la máquina cargada): el salto de
  // `tick` mira cada paso, pero un paso arma cientos de nodos y el reloj del audio sigue corriendo mientras tanto.
  let omitida = false;
  const arrancar = n.start.bind(n) as (...a: unknown[]) => void;
  const parar = n.stop.bind(n);
  (n as { start: unknown }).start = (when?: number, ...resto: unknown[]): void => {
    // `when` en 0 es "ahora": no es una hora en el pasado.
    if (typeof when === "number" && when > 0 && n.context.currentTime - when > NOTA_ATRASADA_S) {
      omitida = true;
      return;
    }
    arrancar(when, ...resto);
  };
  // Un nodo que no arrancó no se puede parar (lanzaría InvalidStateError).
  n.stop = (when?: number): void => {
    if (!omitida) parar(when);
  };
  return n;
}

/* --------------------------------------------------------------- la escala */

/** La pentatónica de la menor, en semitonos desde la. */
const PENTA = [0, 3, 5, 7, 10];
/** Semitonos desde el la de 440 Hz a hercios. */
const hz = (s: number): number => 440 * Math.pow(2, s / 12);
/** Un grado de la pentatónica, desde el la de 440, subiendo de a octavas. */
const deg = (d: number): number => (PENTA[((d % 5) + 5) % 5] as number) + 12 * Math.floor(d / 5);

interface Chord {
  /** La nota del bajo. */
  root: number;
  /** Las cinco cuerdas del charango, graves a agudas. */
  strings: number[];
}

/** Los acordes del huayno, voceados en el registro del charango. */
const AM: Chord = { root: -36, strings: [-5, 0, 3, 7, 12] };
const C: Chord = { root: -33, strings: [-5, 0, 3, 7, 10] };
const G: Chord = { root: -38, strings: [-2, 2, 5, 10, 14] };
const EM: Chord = { root: -29, strings: [-5, -2, 2, 7, 10] };

/**
 * Vueltas de ocho compases de dos por cuatro. La semilla elige una. Eran tres,
 * y en un evento de diez sorteos la música sonaba parecida en todos (la
 * repetición es lo que hace que la gente apague el sonido: investigación del
 * audio, 4 de octubre de 2026). Siguen siendo los mismos cuatro acordes.
 */
const PROGRESSIONS: Chord[][] = [
  [AM, AM, C, G, AM, G, EM, AM],
  [AM, C, G, AM, AM, C, EM, AM],
  [AM, AM, G, C, AM, EM, G, AM],
  [AM, G, C, G, AM, EM, G, AM],
  [C, G, AM, AM, C, G, EM, AM],
  [AM, EM, G, AM, C, G, EM, AM],
];

/* ------------------------------------------- la mezcla del bombo y del bajo */

/** Cuánto suena cada capa del bombo, del kick y del bajo. */
export interface MezclaGrave {
  /** El seno grave del bombo legüero y el golpe de cuerpo que lo acompaña. */
  bomboSeno: number;
  bomboCuerpo: number;
  /** El seno del bombo electrónico y su cuerpo. */
  kickSeno: number;
  kickCuerpo: number;
  /** El triángulo es la nota del bajo; la sierra le da los armónicos que sí salen por un parlante chico. */
  bajoTriangulo: number;
  bajoSierra: number;
}

/** La mezcla que suena hoy en los diez juegos. No se toca: es lo que la gente oye en producción. */
export const MEZCLA_GRAVE_DE_HOY: Readonly<MezclaGrave> = {
  bomboSeno: 0.56,
  bomboCuerpo: 0.3,
  kickSeno: 0.45,
  kickCuerpo: 0.24,
  bajoTriangulo: 1,
  bajoSierra: 0.42,
};

/**
 * La mezcla para un parlante chico: menos seno grave, que un proyector o una laptop no reproducen, y más cuerpo y
 * armónicos, que sí se oyen. Está condicionada porque baja la música de hoy en toda la mezcla de los diez juegos
 * (la carrera, 1,2 LU) y ningún sonido se cambia sin que alguien lo escuche: vale con el arreglo de una candidata de
 * la carrera y, sin ella, solo si eligió "parlante chico" en la página de escucha (`BOMBO_Y_BAJO` en
 * `src/sonidos/carrera-elegidas.ts`).
 */
export const MEZCLA_GRAVE_PARLANTE_CHICO: Readonly<MezclaGrave> = {
  bomboSeno: 0.4,
  bomboCuerpo: 0.42,
  kickSeno: 0.33,
  kickCuerpo: 0.32,
  bajoTriangulo: 0.6,
  bajoSierra: 0.6,
};

/** La mezcla del bombo y del bajo que corresponde a una sesión. */
export const mezclaGrave = (parlanteChico: boolean): Readonly<MezclaGrave> => (parlanteChico ? MEZCLA_GRAVE_PARLANTE_CHICO : MEZCLA_GRAVE_DE_HOY);

/* ------------------------------------------------------------- el estado */

interface Session {
  ctx: BaseAudioContext;
  bus: GainNode;
  wet: GainNode;
  /** Lo último antes de la mezcla: el compresor, o el techo. */
  salida: AudioNode;
  noise: AudioBuffer;
  rng: () => number;
  prog: Chord[];
  /** El motivo de la zampoña: grado o -1 (silencio) por semicorchea, dos compases. */
  motif: number[];
  /** Cuándo suena la próxima semicorchea, en la hora del contexto de audio. */
  next: number;
  step: number;
  started: number;
  /** La tensión que pide el relator, y la que suena, que la persigue. */
  target: number;
  level: number;
  /** Desde cuándo calla un ritmo en el corte de una sorpresa. La música de siempre calla enseguida: 0. */
  corteDesde: number;
  /** Hasta cuándo dura el corte. */
  breakUntil: number;
  crashAt: number;
  won: boolean;
  timer: number;
  /** Cuánto por delante se programa: crece si los ticks llegan tarde (`music-margen.ts`). */
  margen: number;
  /** Cuánto frenó el procesador en los últimos ticks, de 0 nada a 1 frenado (`nivelDeGracia` en music-margen.ts). Siempre 0 con el adelgazado apagado. */
  gracia: number;
  /** ¿El adelgazado de capas está prendido para esta música? Se mide al armarla (`adelgazadoPrendido`). */
  adelgazar: boolean;
  /** La hora de la página (`performance.now`) del último tick. */
  ultimoTick: number;
  /** Cuántos ticks seguidos llegaron tarde. Con el adelgazado, uno solo es un tropiezo y no baja las capas. */
  lentos: number;
  /** El último tick fue con la pestaña escondida: el primero que se ve al volver no mide el equipo. */
  veniaEscondida: boolean;
  /** La semilla con que arrancó: pedirla otra vez con la misma no la reinicia. */
  seed: number;
  /** Qué toca: el andino de siempre, o la chovena del juego cruceño. */
  style: MusicStyle;
  /** La música cortada en seco por el juego: el corte de la chovena. */
  hold: boolean;
  /** El pulso, multiplicado: más de 1 acelera. */
  tempo: number;
  /** La chovena entera, escrita al arrancar: la melodía y los acordes de toda la forma. */
  cho: Cho | null;
  /** La música de la carrera que se eligió escuchando (`src/sonidos/carrera.ts`), o `null` para la de siempre. */
  perfil: PerfilMusica | null;
  /** `true` si el bombo y el bajo suenan con la mezcla para parlante chico (`MEZCLA_GRAVE_PARLANTE_CHICO`) y no con la de hoy. */
  parlanteChico: boolean;
  /** Los pasos de un compás y de un pulso: ocho y cuatro, y en un ritmo de seis por ocho doce y seis. */
  porCompas: number;
  porPulso: number;
  /** El arreglo propio que toca `playStepCarrera`, si lo hay: el de una edición o el que eligió la ronda en un ritmo. */
  paso: PerfilMusica["paso"] | null;
  /** En qué compás va un ritmo y con qué tensión empezó: sus capas entran solo en el uno. */
  compas: number;
  nivelDelCompas: number;
  /** Hasta qué hora del audio está contada la tensión de un ritmo (`tensar`). */
  tensada: number;
  /** El volumen del bus: 0,3, y más si la música de la carrera lo pide para llegar a −18 LUFS. */
  vol: number;
  /** Los golpes por minuto de la música de la carrera: cambian solo al empezar un compás. */
  bpm: number;
  /** La vuelta de acordes de la música de la carrera. */
  vuelta: Chord[];
  /** Desde cuándo (hora del contexto) suena solo el bombo, cada vez más fuerte: los últimos tres segundos. -1 si no. */
  soloBombo: number;
  /** La tensión de la que no baja: la que traía lo que sonaba antes (`AcompananteDeLaMusica`). 0 si arrancó sola. */
  piso: number;
  /** Desde cuándo espera que el juego termine de armarse para tomar la posta (hora del contexto). -1 si ya la tiene. */
  esperaA: number;
  /** Cuántos ticks seguidos llegaron a tiempo mientras espera. */
  sanos: number;
  /** Cuántos ticks llegaron tarde, contando que los que llegan a tiempo los van borrando. */
  tardes: number;
}

/** El andino de siempre, o la chovena, la música chiquitana del juego de la rueda. */
export type MusicStyle = "andino" | "chovena";

let cur: Session | null = null;

/** Un generador sembrado, el mismo que usan los juegos. */
function seeded(seed: number): () => number {
  let s = seed | 0;
  return (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Arranca la música de un sorteo. `seed` sale de la ronda, así que la misma
 * ronda suena igual. No hace nada si el modo está apagado o no hay audio.
 */
export function startMusic(seed: number, style: MusicStyle = "andino"): void {
  // Con la tarjeta de "cómo se juega" la música ya suena cuando el juego la
  // pide: volver a empezarla desde el primer compás se oía como un corte.
  if (cur && cur.seed === seed && cur.style === style) return;
  retenida = false;
  cortarLaMusica();
  // La cola del festejo del sorteo anterior no se queda debajo de este, tenga pista el juego o no.
  pistaCallar();
  empiezaElJuego();
  if (!enabled || isMuted()) return;
  const ctx = audio();
  if (!ctx) return;
  // La carrera puede tener su propia música (una de las candidatas que se eligieron escuchando). Las demás, la de siempre.
  const perfil = style === "andino" ? perfilDeMusica() : null;
  // Si venía sonando la espera, la del juego entra en su próximo compás y con la fuerza que traía: es la misma música que sigue.
  const viene = acompanante?.entra() ?? null;
  if (viene !== null) suenaCon("grabada");
  if (viene === "yo") return;
  cur = armarSesion(ctx, destinoDeMezcla(ctx), seed, style, perfil, viene === null ? 0.6 : 0.02);
  if (viene !== null) cur.level = cur.target = cur.piso = viene;
  if (perfil?.deLaRonda) cur.tensada = ctx.currentTime;
  // La pista de archivo del juego, si la hay y está prendida: reemplaza al secuenciador (`src/sonidos/pistas-enganche.ts`).
  // Si venía sonando la espera, entra en su próximo uno: hasta ahí sigue la de antes.
  const uno = viene === null ? 0 : (acompanante?.uno(ctx) ?? 0);
  const conPista = style === "andino" && !perfil && pistaArrancar(ctx, destinoDeMezcla(ctx), cur.bus, cur.vol, uno);
  if (viene === null || conPista) acompanante?.cede(Math.max(uno, ctx.currentTime + 0.05));
  else cur.esperaA = ctx.currentTime;
  cur.timer = window.setInterval(tick, 40);
  tick();
}

/**
 * Arma la banda sobre cualquier contexto de audio (la página, o un `OfflineAudioContext` que renderiza las
 * candidatas de la carrera a un archivo): el bus con su compresor y la sala. `entrada` es lo que tarda en subir el
 * volumen al empezar (0 en el renderizado: la pieza arranca en seco). `parlanteChico` elige la mezcla del bombo y del
 * bajo; sin decirlo, es la de hoy salvo con el arreglo de una candidata o si se eligió la de parlante chico.
 */
function armarSesion(
  ctx: BaseAudioContext,
  destino: AudioNode,
  seed: number,
  style: MusicStyle,
  perfil: PerfilMusica | null,
  entrada: number,
  trim = perfil?.trim ?? 1,
  parlanteChico?: boolean,
): Session {
  const rng = seeded(seed ^ 0x5eed);
  const vol = 0.3 * trim;

  // El bus de la música va aparte de los efectos: un compresor para que las
  // capas sumadas no saturen, y sin el paso bajo de los efectos, que le
  // quitaría el brillo a los platillos.
  const bus = ctx.createGain();
  if (entrada > 0) {
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(vol, ctx.currentTime + entrada);
  } else bus.gain.value = vol;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.006;
  comp.release.value = 0.2;
  bus.connect(comp);
  let salida: AudioNode = comp;
  if (perfil || trim > 1) {
    // La música más fuerte (−18 LUFS) necesita un techo: un limitador corto después del compresor, que no deja pasar un
    // pico sobre −1 dBTP aunque la banda sume bombo, charango y zampoña en el mismo compás.
    const tope = ctx.createDynamicsCompressor();
    tope.threshold.value = -4;
    tope.knee.value = 0;
    tope.ratio.value = 20;
    tope.attack.value = 0.001;
    tope.release.value = 0.08;
    comp.connect(tope);
    // Y un techo suave en -1,3 dBFS: lo que el limitador deja pasar por un instante no recorta ni pasa de -1 dBTP.
    const techo = ctx.createWaveShaper();
    techo.curve = curvaDeTecho(0.72);
    techo.oversample = "2x";
    tope.connect(techo);
    salida = techo;
  }
  salida.connect(destino);

  // Un poco de sala para la zampoña y el charango: un estadio no suena seco.
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, rng);
  const wet = ctx.createGain();
  wet.gain.value = 0.28;
  wet.connect(verb);
  verb.connect(bus);

  // El orden en que se saca el azar es el de siempre (la sala, el ruido, la vuelta de acordes, el motivo): la misma ronda suena igual.
  const noise = noiseBuffer(ctx, rng);
  const prog = PROGRESSIONS[Math.floor(rng() * PROGRESSIONS.length)] ?? (PROGRESSIONS[0] as Chord[]);
  const motif = writeMotif(rng);
  // La melodía de la chovena sale del mismo azar, después de lo del andino: los otros
  // juegos suenan igual que antes de que existiera la chovena.
  const cho = style === "chovena" ? writeChovena(rng) : null;
  // Un ritmo elige sus acordes y su melodía con su propio azar, así suena la misma música en cualquier aparato.
  const ronda = perfil?.deLaRonda?.(seed);
  const elegida = ronda ? ronda.vuelta : perfil ? perfil.vueltas[Math.floor(rng() * perfil.vueltas.length)] : undefined;
  return {
    ctx,
    bus,
    wet,
    salida,
    noise,
    rng,
    prog,
    motif,
    next: ctx.currentTime + 0.12,
    step: 0,
    started: ctx.currentTime,
    target: 0.1,
    level: 0.1,
    corteDesde: 0,
    breakUntil: 0,
    crashAt: -1,
    won: false,
    timer: 0,
    margen: MARGEN_BASE,
    gracia: 0,
    adelgazar: adelgazadoPrendido(),
    ultimoTick: performance.now(),
    lentos: 0,
    veniaEscondida: false,
    seed,
    style,
    hold: false,
    tempo: 1,
    cho,
    perfil,
    parlanteChico: parlanteChico ?? (perfil !== null || bomboYBajoChico()),
    porCompas: perfil?.pasosPorCompas ?? 8,
    porPulso: perfil?.pasosPorPulso ?? 4,
    paso: ronda?.paso ?? perfil?.paso ?? null,
    compas: -1,
    nivelDelCompas: 0,
    tensada: Infinity,
    vol,
    bpm: perfil ? perfil.bpm[0] : 96,
    vuelta: elegida ? elegida.map(acorde) : prog,
    soloBombo: -1,
    piso: 0,
    esperaA: -1,
    sanos: 0,
    tardes: 0,
  };
}

/** Un acorde de la banda de la carrera (pentatónico), con la forma de los acordes de siempre. */
const acorde = (id: AcordeId): Chord => ({ root: ACORDES[id].raiz, strings: [...ACORDES[id].cuerdas] });

/** La corta con un fundido corto. Se llama al desmontar el estadio. */
export function stopMusic(): void {
  retenida = false;
  cortarLaMusica();
  terminaElJuego();
  if (acompanante?.termina()) pistaCallar();
}

function cortarLaMusica(): void {
  // La pista: en el festejo se apaga sola, salvo que se haya apagado la música o el sonido: entonces se calla ya, también la
  // cola de un festejo que venía sonando de un show que ya había terminado.
  const callada = !enabled || isMuted();
  if (callada) pistaCallar();
  pistaParar(callada);
  const s = cur;
  if (!s) return;
  cur = null;
  clearInterval(s.timer);
  const t = s.ctx.currentTime;
  s.bus.gain.cancelScheduledValues(t);
  s.bus.gain.setValueAtTime(s.bus.gain.value, t);
  s.bus.gain.linearRampToValueAtTime(0, t + 0.35);
  soltarSesion(s, 600);
}

/** En `ms`, con el bus ya en cero, la banda entera sale del grafo. Las notas que le quedaban colgadas se sueltan solas a su hora. */
function soltarSesion(s: Session, ms: number): void {
  setTimeout(() => {
    for (const n of [s.bus, s.wet, s.salida]) n.disconnect();
  }, ms);
}

/**
 * Corta la música en seco, o la vuelve a soltar: el corte de la chovena, que
 * es la mecánica del juego. Corta el bus entero en 25 ms (también el eco de la
 * sala, porque un corte con cola no se oye como corte) y al soltarla retoma en
 * el uno de un compás, como un conjunto que vuelve a entrar.
 */
export function musicHold(on: boolean): void {
  const s = cur;
  retenida = on;
  if (!s || (!s.won && s.hold !== on && s.style !== "chovena")) acompanante?.retiene(on);
  if (!s || s.won || s.hold === on) return;
  s.hold = on;
  // El silencio que pide el juego reemplaza al corte de una sorpresa: al volver, un ritmo arranca en el uno y sigue de largo.
  if (s.perfil?.deLaRonda) {
    s.corteDesde = s.breakUntil = 0;
    s.crashAt = -1;
  }
  pistaRetener(on);
  // `?auditar=`: la hora de la página en que se corta la música (`scripts/medir-drama-carrera.mjs`).
  if (on) anotarGolpe("musicaCorte");
  // La pista tiene la música: el bus de osciladores queda mudo. Subirlo al soltar sería tener dos músicas a la vez.
  if (pistaSuena()) return;
  const t = s.ctx.currentTime;
  s.bus.gain.cancelScheduledValues(t);
  s.bus.gain.setValueAtTime(s.bus.gain.value, t);
  if (on) {
    s.bus.gain.linearRampToValueAtTime(0, t + 0.025);
    return;
  }
  s.bus.gain.linearRampToValueAtTime(s.vol, t + 0.03);
  s.next = t + 0.03;
  s.step = Math.ceil(s.step / s.porCompas) * s.porCompas;
}

/**
 * El silencio de antes del remate: la música se corta en seco un momento
 * antes del revelado, y el remate la vuelve a abrir. "Un cuarto de segundo sin
 * nada es el efecto más barato que existe" (docs/juegos.md), y lo que más
 * mueve en la música de baile es justamente eso: vaciar y volver con todo
 * (investigación del audio, 4 de octubre de 2026). Cada juego lo llama con su
 * propio reloj, unos 0,4 s reales antes de coronar.
 */
export function musicBreath(): void {
  musicHold(true);
}

/** El pulso de la música, multiplicado: 1 es el normal, más acelera. */
export function musicTempo(mul: number): void {
  if (cur) cur.tempo = Math.max(0.5, Math.min(2, mul));
}

/**
 * Lo que dice el relator, con su tensión. Un salto grande es una sorpresa: la
 * música se calla un tiempo. Con tensión 1 entra el remate del ganador.
 */
export function musicCue(heat: number): void {
  const s = cur;
  if (heat >= 0.99) retenida = false;
  acompanante?.tension(heat);
  if (!s && heat >= 0.99) acompanante?.remata(0, null);
  if (!s || s.won) return;
  tensar(s, s.ctx.currentTime);
  if (heat >= 0.99) {
    s.won = true;
    if (s.esperaA >= 0) {
      // Ganó alguien antes de que el juego tomara la posta: el remate la toma.
      s.next = s.ctx.currentTime;
      s.esperaA = -1;
      acompanante?.cede(s.ctx.currentTime + 0.03);
    }
    // Con el adelgazado, un equipo frenado deja lo programado hasta dos segundos por delante: el golpe no espera a
    // todo eso, entra a lo sumo en el margen de siempre (un segundo) y lo que queda programado detrás pasa a ser fondo.
    const tope = s.adelgazar ? s.ctx.currentTime + s.margen : Infinity;
    const at = Math.max(Math.min(s.next, tope), s.ctx.currentTime + 0.03);
    // Si el juego la dejó cortada (el silencio de antes del ganador, o el
    // corte de la chovena), el remate la vuelve a abrir. Con la pista sonando,
    // el bus de osciladores no se toca: el golpe y el festejo son de la pista.
    const conPista = pistaSuena();
    if (s.hold) {
      s.hold = false;
      if (!conPista) {
        s.bus.gain.cancelScheduledValues(s.ctx.currentTime);
        s.bus.gain.setValueAtTime(s.vol, s.ctx.currentTime);
      }
    }
    // Con la pista, el golpe y el festejo son los suyos.
    if (pistaRemata()) {
      acompanante?.remata(s.ctx.currentTime, "pista");
      return;
    }
    acompanante?.remata(at, "banda");
    if (s.style === "chovena") finaleChovena(s, at);
    else finale(s, at);
    // El remate suena entero pase lo que pase: la gracia solo alcanza mientras el show corre.
    s.gracia = 0;
    return;
  }
  if (pistaTension(heat, s.level)) {
    s.target = Math.max(heat, s.target * 0.5);
    return;
  }
  const ritmo = s.perfil?.deLaRonda;
  // Un ritmo termina un corte antes de empezar otro.
  if (s.style === "andino" && heat - s.level >= 0.3 && !(ritmo && s.ctx.currentTime < s.breakUntil)) {
    const beat = beatLength(s), desde = ritmo ? pulsoLibre(s) : s.next;
    s.breakUntil = desde + beat;
    if (ritmo) {
      // Medio paso antes: así el paso que cae justo en el pulso queda siempre del mismo lado.
      const medio = pasoLargo(s) / 2;
      s.corteDesde = desde - medio;
      s.breakUntil -= medio;
    }
    s.crashAt = s.breakUntil;
    if (s.esperaA < 0) acompanante?.sorprende(desde, desde + beat);
  }
  s.target = Math.max(heat, s.target * 0.5);
}

/* ---------------------------------------------------------- el secuenciador */

/** Un tiempo, en segundos. De 96 a 132 golpes por minuto según la tensión. */
// La chovena no acelera con la tensión: los bailarines pisan en el tiempo, y
// el juego calcula ese tiempo con el mismo número. Acelera cuando el juego lo pide.
const beatLength = (s: Session): number =>
  s.style === "chovena" ? 60 / (CHO_BPM * s.tempo) : s.perfil ? 60 / (s.bpm * s.tempo) : 60 / ((96 + 36 * s.level) * s.tempo);

/** Lo que dura un paso: una semicorchea. */
const pasoLargo = (s: Session): number => beatLength(s) / s.porPulso;

/**
 * El primer pulso de un ritmo que ningún aparato tiene armado todavía: el más lento arma hasta un segundo por delante. Sale de la hora del
 * audio y no de hasta dónde llegó este, así el corte de una sorpresa cae en el mismo pulso en todos.
 */
function pulsoLibre(s: Session): number {
  const paso = pasoLargo(s), faltan = Math.max(0, s.ctx.currentTime + MARGEN_MAX - s.next) / paso;
  return s.next + (Math.ceil((s.step + faltan) / s.porPulso) * s.porPulso - s.step) * paso;
}

/** Cuánto antes de la hora del audio puede quedar un paso y sonar igual: más que eso es un atraso y se salta. */
const ATRASO_MAXIMO = 0.04;
/** Cuánto en el pasado puede quedar una nota ya armada antes de que no suene (segundos del reloj del audio). */
const NOTA_ATRASADA_S = 0.15;

/** Un paso de la tensión: sube de a poco hacia lo que pide el relator, con un piso que crece con el tiempo. */
function subirLaTension(s: Pick<Session, "level" | "target" | "piso">, haceQueSuena: number): void {
  const piso = Math.max(s.piso, Math.min(0.55, 0.12 + haceQueSuena / 50));
  s.level += (Math.max(s.target, piso) - s.level) * 0.06;
  s.target = Math.max(piso, s.target - 0.004);
}

/**
 * La tensión de un ritmo a una hora del audio. Cuenta los mismos 40 ms en cualquier aparato, corran los avisos del temporizador que corran:
 * en la música de siempre va una vez por aviso, y un celular lento sube más despacio.
 */
function tensar(s: Pick<Session, "level" | "target" | "piso" | "started" | "tensada">, hasta: number): number {
  for (; s.tensada + 0.04 <= hasta; s.tensada += 0.04) subirLaTension(s, s.tensada - s.started);
  return s.level;
}

function tick(): void {
  const s = cur;
  if (!s) return;
  if (isMuted()) {
    cortarLaMusica();
    return;
  }
  const ahora = performance.now();
  let intervalo = ahora - s.ultimoTick;
  const tardanza = intervalo;
  const escondida = document.hidden;
  // Con el adelgazado prendido, el procesador frenado baja las capas y adelanta lo programado hasta el próximo tick.
  // Un tropiezo suelto y la vuelta de la pestaña escondida no cuentan como equipo frenado (`seguirLaGracia`).
  if (s.adelgazar) {
    const g = seguirLaGracia({ gracia: s.gracia, lentos: s.lentos, veniaEscondida: s.veniaEscondida }, intervalo, escondida);
    s.gracia = g.gracia;
    s.lentos = g.lentos;
    s.veniaEscondida = g.veniaEscondida;
    intervalo = g.intervalo;
  } else s.gracia = 0;
  // Con la pestaña escondida el show está frenado: la música sigue saltando en silencio como desde el 2 de noviembre,
  // sin agrandar el margen por los temporizadores de uno por segundo.
  s.margen = escondida ? MARGEN_BASE : margenMusica(s.margen, intervalo, s.adelgazar);
  s.ultimoTick = ahora;
  // La tensión sube de a poco aunque el relator no diga nada: el piso crece
  // con el tiempo, así que la música siempre va de menos a más.
  if (s.perfil?.deLaRonda) tensar(s, s.ctx.currentTime);
  else subirLaTension(s, s.ctx.currentTime - s.started);
  if (s.won) return;
  if (s.esperaA < 0 && s.ctx.state === "running") suenaCon(pistaSuena() ? "pista" : "armada");
  // Con la pista sonando, el secuenciador no arma nada. Si llegó tarde, lo que venía sonando le deja el lugar: no van las dos juntas.
  if (pistaSuena()) {
    if (s.esperaA >= 0) acompanante?.cede(s.ctx.currentTime + 0.05);
    s.esperaA = -1;
    return;
  }
  if (s.esperaA >= 0) return tomarLaPosta(s, tardanza, escondida);
  // Si el aparato no llega a armarla nota por nota, sigue la que ya está grabada, que no le cuesta nada (#852).
  if (!escondida && acompanante && relevar(s, tardanza)) return;
  // Cortada por el juego: no se arma nada, y al volver arranca desde ahora.
  if (s.hold) {
    s.next = Math.max(s.next, s.ctx.currentTime);
    return;
  }

  // Si el reloj de la página se frenó (la pestaña escondida: el navegador deja los temporizadores en uno por segundo),
  // los pasos que quedaron atrás no se tocan de golpe al volver, todos encimados: se pasan en silencio, sin perder
  // el compás, y la música retoma en el paso que corresponde a la hora.
  while (s.next < s.ctx.currentTime - ATRASO_MAXIMO) {
    s.next += pasoLargo(s);
    s.step++;
  }

  while (s.next < s.ctx.currentTime + (s.adelgazar && !escondida ? horizonteDeMusica(s.margen, intervalo) : s.margen)) {
    const sixteenth = pasoLargo(s);
    // Durante el corte de una sorpresa no suena nada.
    if (s.style === "chovena") playStepChovena(s, s.next, s.step);
    else if (s.next < s.corteDesde || s.next >= s.breakUntil) (s.perfil && !s.perfil.legado ? playStepCarrera : playStep)(s, s.next, s.step);
    if (s.crashAt > 0 && s.next >= s.crashAt) {
      crash(s, s.next, 0.5);
      bomboDeLaSesion(s, s.next, 1);
      s.crashAt = -1;
    }
    s.next += sixteenth;
    s.step++;
  }
}

/**
 * Armar el juego frena la página uno o dos segundos, y una música que se programa de a poco se cortaba justo ahí. Mientras tanto sigue
 * lo de antes, que ya está grabado, y la del juego entra en el próximo uno cuando el reloj de la página anda parejo.
 */
function tomarLaPosta(s: Session, tardanza: number, escondida: boolean): void {
  const t = s.ctx.currentTime, a = acompanante;
  // Con la página escondida los avisos llegan de a uno por segundo en cualquier aparato: no dice nada de este. Se mide al volver.
  if (escondida) {
    s.esperaA = t;
    s.sanos = 0;
    return;
  }
  s.sanos = tardanza < 120 ? s.sanos + 1 : 0;
  if (a && s.sanos < 8 && !(vinoAEscuchar(s) && t - s.esperaA > 3)) {
    // Nunca anda parejo: en este aparato sigue la grabada.
    if (t - s.esperaA > 9) {
      s.tardes = TARDES;
      s.esperaA = relevar(s, Infinity) ? -1 : t;
    }
    return;
  }
  const en = a?.uno(s.ctx as AudioContext) ?? t + 0.05;
  s.next = s.started = s.crashAt = en;
  s.esperaA = -1;
  a?.cede(en);
}

/** El último principio de compás que ya está armado y todavía no sonó. Si no queda ninguno, el de un tiempo o de medio, y si no, ya. */
function unoCerca(s: Session): number {
  const ya = s.ctx.currentTime + 0.12;
  for (const pasos of [s.porCompas, s.porPulso, s.porPulso / 2]) {
    const t = s.next - ((s.step % pasos) * beatLength(s)) / s.porPulso;
    if (t >= ya) return t;
  }
  return ya;
}

/** Alguien pidió este ritmo en la dirección para escucharlo: en un aparato lento suena igual, y no la grabada, que es otra música. */
const vinoAEscuchar = (s: Session): boolean => !!s.perfil?.deLaRonda && ritmoPedido("") !== null;

/** Desde cuántos ms un tick llega tarde, y cuántos hacen falta para no insistir. */
const TICK_TARDE_MS = 170;
const TARDES = 5;
function relevar(s: Session, intervalo: number): boolean {
  s.tardes = intervalo > TICK_TARDE_MS ? s.tardes + 1 : Math.max(0, s.tardes - 0.2);
  if (s.tardes < TARDES || s.style === "chovena" || s.hold || vinoAEscuchar(s)) return false;
  s.tardes = 0;
  const en = acompanante?.releva(s.ctx as AudioContext, unoCerca(s)) ?? null;
  if (en === null) return false;
  suenaCon("grabada");
  // La pista de archivo que todavía venía en camino ya no entra: sonarían las dos.
  pistaParar(true);
  cur = null;
  clearInterval(s.timer);
  // Lo que ya está programado suena hasta el uno, que es donde entra la otra.
  s.bus.gain.setValueAtTime(s.vol, en);
  s.bus.gain.linearRampToValueAtTime(0, en + 0.06);
  soltarSesion(s, (en - s.ctx.currentTime + 0.5) * 1000);
  return true;
}

/** Lo que suena en una semicorchea. Ocho por compás de dos por cuatro. */
function playStep(s: Session, t: number, step: number): void {
  const L = s.level;
  const inBar = step % 8;
  // "Ninguno" en la música de la carrera: el arreglo de hoy con el ritmo nuevo, que cambia al empezar un compás.
  if (s.perfil && inBar === 0) s.bpm = L < s.perfil.umbrales[0] ? s.perfil.bpm[0] : L < s.perfil.umbrales[1] ? s.perfil.bpm[1] : s.perfil.bpm[2];
  const bar = Math.floor(step / 8);
  const chord = s.prog[bar % s.prog.length] as Chord;

  // El bombo legüero: en el uno siempre, y la síncopa del huayno con tensión.
  if (inBar === 0) bombo(s, t, 0.8);
  if (L > 0.3 && inBar === 6) bombo(s, t, 0.45);

  // El bajo, en el uno y en el "y" del dos; con tensión salta de octava.
  if (L > 0.15 && (inBar === 0 || inBar === 6)) bass(s, t, chord.root + (L > 0.8 && inBar === 6 ? 12 : 0));

  // El charango en ritmo de huayno: larga, corta, corta. Abajo, abajo, arriba.
  if (L > 0.15) {
    const pos = inBar % 4;
    if (pos === 0) strum(s, t, chord, true, 1);
    if (pos === 2) strum(s, t, chord, true, 0.6);
    if (pos === 3) strum(s, t, chord, false, 0.5);
  } else if (inBar === 0) {
    strum(s, t, chord, true, 0.5);
  }

  // El beat: bombo electrónico en cada tiempo, platillo cerrado a contratiempo,
  // palmas en el dos, y con toda la tensión el platillo en semicorcheas. Con
  // gracia (procesador frenado) es lo primero que cae.
  // Si viene de la espera (`piso`), las palmas y la zampoña ya estaban: siguen, y la melodía no se corta al entrar al juego.
  const viene = s.piso > 0;
  if (L > 0.4 && s.gracia < 0.5) {
    if (inBar % 4 === 0) kick(s, t);
    if (inBar % 4 === 2) hat(s, t, 0.9);
    if (L > 0.75 && s.gracia < 0.5 && inBar % 2 === 1) hat(s, t, 0.45);
    if ((viene || L > 0.55) && s.gracia < 0.75 && inBar === 4) clap(s, t);
  }

  // La zampoña: el motivo de la ronda, repartido entre dos cañas que se
  // contestan, como tocan los sikuris (una fila empieza, la otra termina).
  // La octava de arriba es lo segundo que cae con gracia, después el beat.
  if (L > (viene ? 0.4 : 0.6) + 0.3 * s.gracia) {
    const d = s.motif[step % s.motif.length] as number;
    if (d >= 0) {
      const len = holdOf(s.motif, step % s.motif.length) * (beatLength(s) / 4);
      const side = (step >> 1) % 2 === 0 ? -0.45 : 0.45;
      siku(s, t, deg(d), len, side, 0.9);
      if (L > 0.85 && s.gracia < 0.5) siku(s, t, deg(d) + 12, len, -side, 0.35);
    }
  }

  // Cada cuatro compases, con toda la tensión, una subida de ruido. Con gracia no: es la capa más cara de todas.
  if (L > 0.8 && s.gracia === 0 && step % 32 === 16) riser(s, t, beatLength(s) * 8);
}

/* ------------------------------------------------- la música de la carrera */

/**
 * Lo que suena en una semicorchea de la música de la carrera (`src/sonidos/carrera.ts`): la misma banda y los mismos
 * instrumentos de siempre, con un arreglo por candidata. El ritmo va a 100 golpes por minuto en la largada, 112 en el
 * grupo y 124 en la recta, y cambia solo al empezar un compás. Todo es de la pentatónica de la menor: la música y
 * los efectos nunca chocan.
 */
function playStepCarrera(s: Session, t: number, step: number): void {
  const p = s.perfil as PerfilMusica;
  const L = s.level;
  const inBar = step % s.porCompas;
  const bar = Math.floor(step / s.porCompas);
  const chord = s.vuelta[bar % s.vuelta.length] as Chord;
  const c = p.capas;
  if (inBar === 0) s.bpm = L < p.umbrales[0] ? p.bpm[0] : L < p.umbrales[1] ? p.bpm[1] : p.bpm[2];

  // Los últimos tres segundos: se cae todo menos el bombo, al pulso y cada vez más fuerte.
  if (s.soloBombo >= 0 && t >= s.soloBombo) {
    pasoDelFinal(s, t, step);
    return;
  }
  // Una edición o un ritmo traen su propio arreglo.
  if (s.paso) {
    // La de la hora en que empieza el compás, y no la de cuando se arma: un aparato lento los arma con más adelanto.
    if (bar !== s.compas) s.nivelDelCompas = tensar({ ...s }, t);
    s.compas = bar;
    for (const g of s.paso({ nivel: p.deLaRonda ? s.nivelDelCompas : L, paso: step, dura: pasoLargo(s), raiz: chord.root, cuerdas: chord.strings, motivo: s.motif, gracia: s.gracia })) tocarEnBanda(p.mesa?.(s, g) ?? s, g, t + g.t);
    return;
  }

  // El bombo legüero: en el uno siempre; en el dos y en la síncopa del huayno según el arreglo y la tensión.
  if (c.bombo > 0) {
    if (inBar === 0) bombo(s, t, 0.8 * c.bombo);
    if (inBar === 4 && ((c.bombo >= 0.95 && L > 0.2) || (c.bombo < 0.7 && L > 0.5))) bombo(s, t, (c.bombo >= 0.95 ? 0.5 : 0.4) * c.bombo);
    if (inBar === 6 && L > 0.3 && c.bombo >= 0.75) bombo(s, t, 0.45 * c.bombo);
  }

  // El bajo, en el uno y en el "y" del dos; con tensión salta de octava.
  if (c.bajo > 0 && L > 0.15 && (inBar === 0 || inBar === 6)) bass(s, t, chord.root + (L > 0.8 && inBar === 6 ? 12 : 0), c.bajo);

  // El charango, rasgueado de tres maneras: el huayno (larga, corta, corta), el pulso de la marcha o apenas un acorde.
  if (c.charango > 0) {
    const v = c.charango;
    if (p.charango === "huayno") {
      const pos = inBar % 4;
      if (L > 0.15) {
        if (pos === 0) strum(s, t, chord, true, v);
        if (pos === 2) strum(s, t, chord, true, 0.6 * v);
        if (pos === 3) strum(s, t, chord, false, 0.5 * v);
      } else if (inBar === 0) strum(s, t, chord, true, 0.5 * v);
    } else if (p.charango === "pulso") {
      if (L > 0.3) {
        if (inBar % 4 === 0) strum(s, t, chord, true, 0.9 * v);
        if (inBar % 4 === 2) strum(s, t, chord, false, 0.4 * v);
      } else if (inBar === 0) strum(s, t, chord, true, 0.5 * v);
    } else {
      if (inBar === 0) strum(s, t, chord, true, v);
      if (inBar === 4 && L > 0.5) strum(s, t, chord, true, 0.6 * v);
    }
  }

  // La caja de la comparsa, en el dos y el cuatro; con mucha tensión también en las notas fantasma.
  // Con gracia cae después del beat, y las fantasma con ella.
  if (c.caja > 0 && L > 0.3 && s.gracia < 0.75) {
    if (inBar === 2 || inBar === 6) cajaDeComparsa(s, t, c.caja);
    if (L > 0.7 && s.gracia < 0.5 && (inBar === 3 || inBar === 7)) cajaDeComparsa(s, t, 0.35 * c.caja);
  }

  // Las palmas de la gente, en el dos.
  if (c.palmas > 0 && L > 0.5 && s.gracia < 0.75 && inBar === 4) clap(s, t, c.palmas);

  // La zampoña: el motivo de la ronda, repartido entre dos cañas que se contestan. La octava de arriba solo si cabe en el parlante, y con gracia cae con el beat.
  if (c.zampona > 0 && L > p.zamponaDesde) {
    const i = step % s.motif.length;
    const d = s.motif[i] as number;
    if (d >= 0) {
      const len = holdOf(s.motif, i) * (beatLength(s) / 4);
      const side = (step >> 1) % 2 === 0 ? -0.45 : 0.45;
      siku(s, t, deg(d), len, side, 0.9 * c.zampona);
      if (L > 0.85 && s.gracia < 0.5 && deg(d) + 12 <= 27) siku(s, t, deg(d) + 12, len, -side, 0.35 * c.zampona);
    }
  }
}

/** Los últimos tres segundos de la música: solo el bombo, al pulso y cada vez más fuerte. */
function pasoDelFinal(s: Session, t: number, step: number): void {
  if (step % s.porPulso === 0) bomboDeLaSesion(s, t, 0.45 + 0.65 * Math.min(1, Math.max(0, (t - s.soloBombo) / 3)));
}

/** El bombo que lleva esta música: el de siempre, o el de los ritmos si suena uno. */
function bomboDeLaSesion(s: Session, t: number, v: number): void {
  if (s.perfil?.mesa) s.perfil.percusion?.(s, { k: "percusion", t: 0, de: "bombo", v, lugar: Math.floor(s.step / s.porPulso) }, t);
  else bombo(s, t, v);
}

/** La caja de la comparsa: un golpe seco de ruido, con un cuerpo corto que cae de tono para que se oiga en un parlante chico. */
function cajaDeComparsa(s: Session, t: number, v: number): void {
  noiseHit(s, t, 0.22 * v, 0.09, "bandpass", 1800);
  noiseHit(s, t, 0.08 * v, 0.05, "highpass", 5000);
  cuerpo(s, t, 330, 0.14 * v);
}

/**
 * Desde ahora (y como mucho tres segundos) suena solo el bombo, al pulso y cada vez más fuerte. Lo llama el show en
 * el último tramo de la recta; sin la música de la carrera elegida no hace nada.
 */
export function musicFinal(): void {
  const s = cur;
  if (!s || !s.perfil || s.won || s.soloBombo >= 0) return;
  s.soloBombo = s.next;
}

/** Qué pidió la demostración de una música: la semilla, el arreglo (`null` es el de hoy), cuánto dura y la tensión en cada instante. */
export interface PedidoMusica {
  seed: number;
  perfil: PerfilMusica | null;
  segundos: number;
  /** La tensión (de 0 a 1) que lleva la música en el instante `t`. */
  nivel: (t: number) => number;
  /** Desde qué segundo suena solo el bombo, si lo hay. */
  soloBomboDesde?: number;
  /**
   * El segundo del golpe del ganador, si el tramo lo trae: la música se corta ahí, como en el show en vivo, donde la
   * música calla en el golpe y lo que sigue es el remate y el festejo, que se arman aparte.
   */
  hastaGolpe?: number;
  /** La mezcla del bombo y del bajo: `true` para la de parlante chico, `false` para la de hoy. Sin decirlo, la de la sesión (ver `armarSesion`). */
  parlanteChico?: boolean;
  /** En qué segundo del contexto cae el primer paso. Sin decirlo, apenas empieza. */
  empieza?: number;
}

/**
 * Toca la música de la carrera en un contexto sin conexión, `segundos` de largo, con la misma banda y el mismo
 * secuenciador que la página: es lo que arma los archivos que se escuchan para elegir. Sin temporizadores ni relator: la
 * tensión sale de `nivel`.
 */
export function tocarMusicaEn(ctx: BaseAudioContext, destino: AudioNode, o: PedidoMusica): void {
  musicaPorPartes(ctx, destino, o)(Infinity);
}

/** Lo mismo, de a poco: cada llamada suma los pasos que faltan hasta ese segundo. Suena igual que de una vez, y quien compone algo largo tarda mucho menos. */
export function musicaPorPartes(ctx: BaseAudioContext, destino: AudioNode, o: PedidoMusica): (hasta: number) => void {
  const s = armarSesion(ctx, destino, o.seed, "andino", o.perfil, 0, o.perfil?.trim ?? 1, o.parlanteChico);
  s.next = o.empieza ?? 0.05;
  s.started = 0;
  const fin = Math.min(o.segundos, o.hastaGolpe ?? Infinity);
  return (hasta) => {
    while (s.next < Math.min(fin, hasta)) {
      s.level = o.nivel(s.next);
      if (o.soloBomboDesde !== undefined && s.next >= o.soloBomboDesde && s.soloBombo < 0) s.soloBombo = s.next;
      const sixteenth = pasoLargo(s);
      if (s.soloBombo >= 0) pasoDelFinal(s, s.next, s.step);
      else if (s.perfil && !s.perfil.legado) playStepCarrera(s, s.next, s.step);
      else playStep(s, s.next, s.step);
      s.next += sixteenth;
      s.step++;
    }
  };
}

/** La banda de la carrera para las piezas de efecto (el golpe, el festejo, el bombo del final): los mismos instrumentos, en su propio bus. */
export type Banda = Session;

/* --------------------------------------------------- el show por capas, por juego */

/**
 * Las cuatro capas del show: la espera antes de la ronda, la tensión que crece, el momento del ganador y el
 * festejo. El show prende las capas con la tensión que le dice el relator (`musicCue`); acá solo están los nombres.
 */
export type CapaShow = "espera" | "tension" | "remate" | "festejo";

export const CAPAS_SHOW: readonly CapaShow[] = ["espera", "tension", "remate", "festejo"];

/**
 * Cuánto dura cada capa en la pieza que se escucha para elegir. La espera y la tensión son la forma entera
 * que se pide: un comienzo, un desarrollo y un final, sin delatar nunca el resultado. La capa del ganador entra
 * solo cuando el show lo dice (`musicCue` con tensión 1), nunca antes, pase lo que pase en la animación.
 */
export const MOVIMIENTO_DEL_SHOW: Readonly<Record<CapaShow, number>> = { espera: 8, tension: 14, remate: 6, festejo: 4 } as const;

/** El golpe del remate: al terminar la espera, la tensión y el ganador. */
export const SEGUNDO_DEL_GOLPE = MOVIMIENTO_DEL_SHOW.espera + MOVIMIENTO_DEL_SHOW.tension + MOVIMIENTO_DEL_SHOW.remate;

/** Los últimos tres segundos del ganador son solo el bombo (`musicFinal`, `soloBombo`): el show los marca. */
export const HORA_DEL_SOLO_BOMBO = SEGUNDO_DEL_GOLPE - 3;

/**
 * La tensión (de 0 a 1) que pide el relator en el instante `t` de la pieza del show: la espera quedita, la tensión
 * que crece, el pico del ganador, y después del golpe silencio, porque el remate y el festejo son otra pieza.
 * Es la misma curva que en vivo componen la espera y `musicCue`; por eso la toca la página de escucha.
 */
export function nivelDelShow(t: number): number {
  const { espera, tension } = MOVIMIENTO_DEL_SHOW;
  if (t < espera) return 0.12;
  if (t < espera + tension) return 0.2 + ((t - espera) / tension) * 0.55;
  if (t < SEGUNDO_DEL_GOLPE) return 0.85;
  return 0;
}

/** La semilla con que la página de escucha arma sus piezas: fija, para que la misma candidata suene igual cada vez. */
export const SEMILLA_DE_LA_ESCUCHA = 0x0a110a;

/**
 * La identidad musical de un juego, en datos: lo que la página de escucha (`src/ui/escucha.ts`) toca con
 * el secuenciador de siempre para poder elegir juego por juego, y nada más. En el show de producción no prende
 * nada nuevo: eso se decide escuchando. El formato es el mismo perfil de la música de la carrera
 * (`PerfilMusica`), que es el que el secuenciador ya sabe tocar capa por capa; los ritmos y los instrumentos de
 * cuerpo (charango, zampoña, quena, bombo, guitarra; huayño, caporal, taquirari, cueca…) van como etiquetas de
 * intención, solo texto: no hay samples ni voces nuevas, las hacen los sintetizadores que ya hay.
 */
export interface IdentidadDelJuego {
  /** El juego tal como lo conoce el show (`Game`, en `src/state.ts`). */
  juego: string;
  /** Los golpes por minuto en la largada, en el grupo y en la recta (o el momento fuerte de cada juego). */
  bpm: readonly [number, number, number];
  /** A qué tensión pasa al segundo y al tercer ritmo. */
  umbrales: readonly [number, number];
  /** Cuánto suena cada capa, de 0 (no suena) a 1,5. */
  capas: {
    bombo: number;
    bajo: number;
    charango: number;
    zampona: number;
    caja: number;
    palmas: number;
  };
  /** Cómo rasguea el charango. */
  charango: "huayno" | "pulso" | "esparcido";
  /** Desde qué tensión entra la zampoña. */
  zamponaDesde: number;
  /** Las vueltas de acordes entre las que elige la semilla. */
  vueltas: readonly (readonly AcordeId[])[];
  /** Los ritmos que se reconocen, como etiqueta de intención: solo texto. */
  ritmos: readonly string[];
  /** Los instrumentos con cuerpo a los que apunta la identidad, también solo texto: no hay samples. */
  instrumentos: readonly string[];
}

const vueltas = (de: number, a: number): readonly (readonly AcordeId[])[] => VUELTAS_PENTATONICAS.slice(de, a);

/**
 * Los ocho juegos del selector de hoy, en el orden del selector (`index.html`): los que se eligen escuchando. Van
 * primero en `IDENTIDADES`. Después siguen los que salieron del selector y abren con `?demo=` (la chovena, el
 * teleférico y La Entrada el 8 de diciembre de 2026, y los de antes).
 */
export const IDENTIDADES_DEL_SELECTOR: readonly string[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];

/**
 * La identidad de cada juego: el mismo huayño de banda con distinta cara. La carrera lleva el huayño del altiplano
 * al frente; la ruleta, la chovena cruceña que ya tiene su estilo; la tómbola y los demás, virando la caja, las
 * palmas y la zampoña. Mientras nadie elija escuchando, en el show suena lo de siempre: esto es
 * la candidata, no la puesta en producción.
 */
export const IDENTIDADES: Readonly<Record<string, IdentidadDelJuego>> = {
  race: { juego: "race", bpm: [100, 112, 124], umbrales: [0.3, 0.62], capas: { bombo: 1, bajo: 1, charango: 1, zampona: 1, caja: 0.7, palmas: 0.5 }, charango: "huayno", zamponaDesde: 0.6, vueltas: vueltas(0, 2), ritmos: ["huayño"], instrumentos: ["charango", "zampoña", "bombo"] },
  sapo: { juego: "sapo", bpm: [96, 108, 120], umbrales: [0.32, 0.62], capas: { bombo: 1, bajo: 1, charango: 0.9, zampona: 0.8, caja: 0.8, palmas: 0.6 }, charango: "huayno", zamponaDesde: 0.56, vueltas: vueltas(0, 2), ritmos: ["huayño"], instrumentos: ["charango", "bombo", "zampoña"] },
  trompo: { juego: "trompo", bpm: [88, 100, 116], umbrales: [0.36, 0.66], capas: { bombo: 1, bajo: 1, charango: 0.7, zampona: 0.7, caja: 0.9, palmas: 0.7 }, charango: "pulso", zamponaDesde: 0.55, vueltas: vueltas(1, 3), ritmos: ["caporal"], instrumentos: ["bombo", "guitarra"] },
  pinata: { juego: "pinata", bpm: [100, 112, 128], umbrales: [0.28, 0.56], capas: { bombo: 1.1, bajo: 1.1, charango: 1, zampona: 0.7, caja: 0.8, palmas: 0.8 }, charango: "esparcido", zamponaDesde: 0.58, vueltas: vueltas(0, 2), ritmos: ["caporal", "taquirari"], instrumentos: ["bombo", "charango", "guitarra"] },
  wheel: { juego: "wheel", bpm: [90, 96, 103], umbrales: [0.35, 0.65], capas: { bombo: 1, bajo: 0.8, charango: 0.7, zampona: 0.6, caja: 0.9, palmas: 0.4 }, charango: "esparcido", zamponaDesde: 0.55, vueltas: vueltas(0, 2), ritmos: ["chovena"], instrumentos: ["bombo", "guitarra", "zampoña"] },
  guajojo: { juego: "guajojo", bpm: [84, 94, 104], umbrales: [0.36, 0.66], capas: { bombo: 0.8, bajo: 0.9, charango: 0.8, zampona: 0.9, caja: 0.5, palmas: 0.3 }, charango: "esparcido", zamponaDesde: 0.5, vueltas: vueltas(1, 3), ritmos: ["taquirari"], instrumentos: ["quena", "guitarra", "bombo"] },
  toborochi: { juego: "toborochi", bpm: [92, 104, 118], umbrales: [0.32, 0.62], capas: { bombo: 0.8, bajo: 0.8, charango: 1.1, zampona: 0.8, caja: 0.6, palmas: 0.5 }, charango: "pulso", zamponaDesde: 0.5, vueltas: vueltas(2, 4), ritmos: ["taquirari", "chovena"], instrumentos: ["guitarra", "charango", "quena"] },
  // Bolillas: el patio de las canicas, con la caja y las palmas de un juego de chicos. Es una candidata, como las demás.
  bolillas: { juego: "bolillas", bpm: [96, 108, 122], umbrales: [0.32, 0.62], capas: { bombo: 0.9, bajo: 0.9, charango: 0.9, zampona: 0.7, caja: 1, palmas: 0.8 }, charango: "esparcido", zamponaDesde: 0.56, vueltas: vueltas(0, 2), ritmos: ["taquirari"], instrumentos: ["guitarra", "charango", "bombo"] },
  // La carrera de noche: la misma banda, de lejos y despacio. Lo que toca en cada compás está en `sonidos/noche-del-salar.ts`.
  salar: { juego: "salar", bpm: [84, 94, 108], umbrales: [0.32, 0.62], capas: { bombo: 0.7, bajo: 0.6, charango: 0.8, zampona: 1, caja: 0, palmas: 0.3 }, charango: "esparcido", zamponaDesde: 0.18, vueltas: vueltas(1, 3), ritmos: ["huayño"], instrumentos: ["charango", "zampoña", "bombo"] },
  chovena: { juego: "chovena", bpm: [90, 96, 104], umbrales: [0.35, 0.65], capas: { bombo: 1, bajo: 0.8, charango: 0.7, zampona: 0.6, caja: 0.9, palmas: 0.5 }, charango: "esparcido", zamponaDesde: 0.55, vueltas: vueltas(0, 2), ritmos: ["chovena"], instrumentos: ["bombo", "guitarra", "quena"] },
  teleferico: { juego: "teleferico", bpm: [94, 106, 120], umbrales: [0.3, 0.6], capas: { bombo: 0.9, bajo: 0.9, charango: 1, zampona: 1.1, caja: 0.6, palmas: 0.5 }, charango: "huayno", zamponaDesde: 0.48, vueltas: vueltas(2, 4), ritmos: ["huayño", "saya"], instrumentos: ["zampoña", "charango", "quena"] },
  oruro: { juego: "oruro", bpm: [88, 96, 105], umbrales: [0.38, 0.68], capas: { bombo: 1.2, bajo: 1, charango: 0.6, zampona: 0.9, caja: 1.2, palmas: 0.5 }, charango: "pulso", zamponaDesde: 0.6, vueltas: vueltas(1, 3), ritmos: ["morenada", "caporal"], instrumentos: ["bombo", "charango"] },
  stellar: { juego: "stellar", bpm: [100, 114, 126], umbrales: [0.3, 0.62], capas: { bombo: 1, bajo: 1, charango: 0.9, zampona: 0.8, caja: 0.5, palmas: 0.6 }, charango: "pulso", zamponaDesde: 0.55, vueltas: vueltas(2, 4), ritmos: ["taquirari"], instrumentos: ["charango", "guitarra", "bombo"] },
  ledger: { juego: "ledger", bpm: [98, 110, 122], umbrales: [0.32, 0.6], capas: { bombo: 0.9, bajo: 1, charango: 1.1, zampona: 0.7, caja: 1, palmas: 0.8 }, charango: "esparcido", zamponaDesde: 0.5, vueltas: vueltas(1, 3), ritmos: ["cueca"], instrumentos: ["charango", "guitarra", "bombo"] },
  rockets: { juego: "rockets", bpm: [96, 110, 126], umbrales: [0.28, 0.58], capas: { bombo: 1.1, bajo: 1.2, charango: 0.9, zampona: 0.6, caja: 0.6, palmas: 0.5 }, charango: "pulso", zamponaDesde: 0.62, vueltas: vueltas(0, 2), ritmos: ["caporal"], instrumentos: ["bombo", "charango"] },
  pasanaku: { juego: "pasanaku", bpm: [92, 104, 116], umbrales: [0.34, 0.64], capas: { bombo: 1, bajo: 1, charango: 0.8, zampona: 0.9, caja: 0.8, palmas: 0.4 }, charango: "huayno", zamponaDesde: 0.5, vueltas: vueltas(1, 3), ritmos: ["huayño", "cueca"], instrumentos: ["charango", "zampoña", "bombo"] },
  tombola: { juego: "tombola", bpm: [96, 108, 121], umbrales: [0.31, 0.61], capas: { bombo: 0.9, bajo: 0.9, charango: 0.9, zampona: 0.8, caja: 1.1, palmas: 0.6 }, charango: "esparcido", zamponaDesde: 0.52, vueltas: vueltas(0, 2), ritmos: ["taquirari"], instrumentos: ["quena", "charango", "bombo"] },
  totora: { juego: "totora", bpm: [92, 104, 118], umbrales: [0.33, 0.63], capas: { bombo: 1, bajo: 0.9, charango: 0.8, zampona: 1, caja: 0.7, palmas: 0.6 }, charango: "huayno", zamponaDesde: 0.5, vueltas: vueltas(2, 4), ritmos: ["saya"], instrumentos: ["bombo", "zampoña", "charango"] },
  luz: { juego: "luz", bpm: [96, 108, 122], umbrales: [0.32, 0.6], capas: { bombo: 0.9, bajo: 0.9, charango: 0.9, zampona: 0.9, caja: 0.7, palmas: 0.5 }, charango: "huayno", zamponaDesde: 0.54, vueltas: vueltas(2, 4), ritmos: ["taquirari", "huayño"], instrumentos: ["quena", "zampoña", "bombo"] },
  quien: { juego: "quien", bpm: [100, 112, 124], umbrales: [0.3, 0.6], capas: { bombo: 0.9, bajo: 0.9, charango: 1, zampona: 0.7, caja: 1, palmas: 0.9 }, charango: "esparcido", zamponaDesde: 0.52, vueltas: vueltas(1, 3), ritmos: ["cueca"], instrumentos: ["guitarra", "charango", "bombo"] },
  trueque: { juego: "trueque", bpm: [94, 106, 118], umbrales: [0.33, 0.63], capas: { bombo: 1, bajo: 1, charango: 0.9, zampona: 0.8, caja: 0.7, palmas: 0.7 }, charango: "huayno", zamponaDesde: 0.53, vueltas: vueltas(1, 3), ritmos: ["kullawada", "huayño"], instrumentos: ["charango", "zampoña", "bombo"] },
};

/**
 * El perfil que las confía al secuenciador: la misma forma que toca `playStepCarrera`, sin el arreglo "legado"
 * (así se oye la identidad, no el arreglo de hoy) y con el volumen medido de la base, pendiente de recalibrar por
 * candidata cuando se las escoja escuchando. Si la música del juego ya bajó (una edición trae la suya), es esa.
 */
export function perfilDeIdentidad(i: IdentidadDelJuego): PerfilMusica {
  return musicaPropia(i.juego) ?? {
    bpm: i.bpm,
    umbrales: i.umbrales,
    capas: i.capas,
    charango: i.charango,
    zamponaDesde: i.zamponaDesde,
    trim: PERFIL_BASE.trim,
    vueltas: i.vueltas,
  };
}

/**
 * Arma una banda sobre cualquier contexto. `trim` sube o baja todo el bus: el golpe tiene que sonar de 6 a 10 LU sobre la
 * recta. `parlanteChico` elige la mezcla del bombo y del bajo: las bandas de las candidatas de la carrera piden `true`
 * (se calibraron con ella) y el remate de hoy no dice nada, así que suena como suena en producción.
 */
export function armarBanda(ctx: BaseAudioContext, destino: AudioNode, seed: number, trim: number, parlanteChico?: boolean): Banda {
  return armarSesion(ctx, destino, seed, "andino", null, 0, trim, parlanteChico);
}

/** Una voz de la banda de las candidatas de la carrera, en la hora `t` del contexto. */
export function tocarEnBanda(b: Banda, g: Golpe, t: number): void {
  switch (g.k) {
    case "bombo":
      if (g.lejos) bomboLejano(b, t, g.v, g.lejos);
      else bombo(b, t, g.v);
      break;
    case "cuerda":
      cuerda(b, t, g.semis, g.v);
      break;
    case "bajo":
      bass(b, t, g.semis, g.v);
      break;
    case "charango":
      strum(b, t, acorde(g.acorde), g.abajo, g.v);
      break;
    case "zampona":
      siku(b, t, deg(g.grado), g.dur, g.pan, g.v);
      break;
    case "palmas":
      clap(b, t, g.v);
      break;
    case "kick":
      kick(b, t);
      break;
    case "crash":
      crash(b, t, g.v);
      break;
    case "corte":
      // La banda se calla en 25 ms: lo que sigue es silencio, no una cola.
      b.bus.gain.setValueAtTime(b.vol, t);
      b.bus.gain.linearRampToValueAtTime(0, t + 0.025);
      break;
    case "abre":
      b.bus.gain.setValueAtTime(b.vol, t);
      break;
    default:
      b.perfil?.percusion?.(b, g, t);
      break;
  }
}

/** Cuántas semicorcheas dura una nota del motivo: hasta la próxima. */
function holdOf(motif: number[], i: number): number {
  let n = 1;
  while (n < 4 && (motif[(i + n) % motif.length] as number) < 0) n++;
  return n;
}

/**
 * El motivo de la zampoña, dos compases. Ritmos del huayno (la corchea con
 * puntillo y la semicorchea), notas de la pentatónica cerca del centro, y el
 * segundo compás contesta al primero y cierra en la tónica.
 */
function writeMotif(rng: () => number): number[] {
  const RHYTHMS = ["x..xx.x.", "x.x.x.x.", "x..xx...", "x.xxx.x.", "x.xx.xx.", "xx..x.x."];
  const out: number[] = [];
  let d = 5 + Math.floor(rng() * 3);
  for (let b = 0; b < 2; b++) {
    const r = RHYTHMS[Math.floor(rng() * RHYTHMS.length)] as string;
    for (let i = 0; i < 8; i++) {
      if (r[i] !== "x") {
        out.push(-1);
        continue;
      }
      // Pasos chicos, a veces un salto; dentro de una octava y media.
      const move = rng() < 0.75 ? (rng() < 0.5 ? -1 : 1) : rng() < 0.5 ? -2 : 2;
      d = Math.max(3, Math.min(10, d + move));
      out.push(d);
    }
  }
  // Cierra en la tónica.
  for (let i = out.length - 1; i >= 0; i--) {
    if ((out[i] as number) >= 0) {
      out[i] = 5;
      break;
    }
  }
  return out;
}

/* ---------------------------------------------------------- los instrumentos */

function env(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

/**
 * Conecta la salida de una nota al bus (y a la sala, con `conSala`) y la anota para soltarla cuando terminó de sonar. `fin` es la hora de
 * la última parada de sus fuentes. Todo instrumento pasa por acá: lo vigila `sonidos/suelta-todo.test.ts`.
 */
export function alBus(s: Session, nodo: AudioNode, fin: number, conSala = false): void {
  nodo.connect(s.bus);
  if (conSala) nodo.connect(s.wet);
  soltarAlTerminar(s.ctx, nodo, fin);
}

/** El bombo legüero: cuero grave que cae de tono, y un golpe de madera. */
function bombo(s: Session, t: number, v: number): void {
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "sine";
  o.frequency.setValueAtTime(95, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.22);
  // Menos cola grave que antes: en un proyector no se oye y en la mezcla se
  // comía todo lo demás. El cuerpo de arriba la reemplaza.
  const m = mezclaGrave(s.parlanteChico);
  const g = env(ctx, t, m.bomboSeno * v, 0.004, 0.36);
  o.connect(g);
  alBus(s, g, t + 0.6);
  o.start(t);
  o.stop(t + 0.6);
  noiseHit(s, t, 0.18 * v, 0.05, "lowpass", 900);
  cuerpo(s, t, 190, m.bomboCuerpo * v);
}

/** El bombo que llega de lejos: el mismo golpe detrás de un filtro que le saca el brillo, y con más sala cuanto más lejos. */
function bomboLejano(s: Session, t: number, v: number, lejos: number): void {
  const { ctx } = s, junta = ctx.createGain(), f = ctx.createBiquadFilter(), sala = ctx.createGain();
  f.type = "lowpass";
  f.frequency.value = 2400 * (1 - lejos) + 420 * lejos;
  sala.gain.value = 0.9 * lejos;
  junta.connect(f);
  alBus(s, f, t + 0.6);
  // Lo que va a la sala sale del mismo filtro: se suelta con él.
  f.connect(sala);
  alBus({ ...s, bus: s.wet }, sala, t + 0.6);
  bombo({ ...s, bus: junta }, t, v);
}

/**
 * El cuerpo de un golpe grave, para los parlantes chicos: una laptop o el
 * parlante de un proyector cortan por debajo de unos 150 Hz, y un bombo que
 * vive entre 50 y 95 Hz ahí no suena. El oído reconstruye la nota grave con
 * sus armónicos, así que se le suma un golpe corto que cae desde `f` hasta su
 * mitad (investigación del audio, 4 de octubre de 2026).
 */
function cuerpo(s: Session, t: number, f: number, v: number): void {
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "triangle";
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.09);
  const g = env(ctx, t, v, 0.003, 0.11);
  o.connect(g);
  alBus(s, g, t + 0.16);
  o.start(t);
  o.stop(t + 0.16);
}

/** El bombo del beat, más seco y más corto. */
function kick(s: Session, t: number): void {
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "sine";
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
  const m = mezclaGrave(s.parlanteChico);
  const g = env(ctx, t, m.kickSeno, 0.002, 0.22);
  o.connect(g);
  alBus(s, g, t + 0.35);
  o.start(t);
  o.stop(t + 0.35);
  cuerpo(s, t, 230, m.kickCuerpo);
}

function hat(s: Session, t: number, v: number): void {
  noiseHit(s, t, 0.07 * v, 0.045, "highpass", 7500);
}

/** Palmas: tres golpes de ruido casi juntos, como una fila de manos. */
function clap(s: Session, t: number, v = 1): void {
  for (let i = 0; i < 3; i++) noiseHit(s, t + i * 0.011, (i === 2 ? 0.2 : 0.12) * v, i === 2 ? 0.16 : 0.03, "bandpass", 1600);
}

function crash(s: Session, t: number, v: number): void {
  noiseHit(s, t, 0.22 * v, 1.4, "highpass", 5000);
}

/** Ruido que sube de brillo durante `len`: la subida antes de un cambio. */
function riser(s: Session, t: number, len: number): void {
  const { ctx } = s;
  const src = tag(ctx.createBufferSource());
  src.buffer = s.noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 2;
  f.frequency.setValueAtTime(400, t);
  f.frequency.exponentialRampToValueAtTime(6000, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + len * 0.95);
  g.gain.linearRampToValueAtTime(0, t + len);
  src.connect(f).connect(g);
  alBus(s, g, t + len + 0.05);
  src.start(t);
  src.stop(t + len + 0.05);
}

function noiseHit(s: Session, t: number, peak: number, decay: number, type: BiquadFilterType, freq: number): void {
  const { ctx } = s;
  const src = tag(ctx.createBufferSource());
  src.buffer = s.noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = env(ctx, t, peak, 0.002, decay);
  src.connect(f).connect(g);
  alBus(s, g, t + decay + 0.05);
  // Cada golpe arranca en otro punto del ruido, sembrado: no suenan idénticos.
  src.start(t, s.rng() * 0.5);
  src.stop(t + decay + 0.05);
}

/** El bajo: redondo, sin filo, para sostener sin tapar. */
function bass(s: Session, t: number, semis: number, v = 1): void {
  const { ctx } = s;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 1000;
  const g = env(ctx, t, 0.32 * v, 0.008, 0.34);
  f.connect(g);
  alBus(s, g, t + 0.4);
  // El triángulo es la nota; la sierra, bajita, le da los armónicos que sí
  // salen por un parlante chico (el bajo vive entre 49 y 82 Hz).
  const m = mezclaGrave(s.parlanteChico);
  for (const [type, lvl] of [["triangle", m.bajoTriangulo], ["sawtooth", m.bajoSierra]] as const) {
    const o = tag(ctx.createOscillator());
    o.type = type;
    o.frequency.value = hz(semis);
    const lg = ctx.createGain();
    lg.gain.value = lvl;
    o.connect(lg).connect(f);
    o.start(t);
    o.stop(t + 0.4);
  }
}

/** Los instrumentos graves de la banda, a la vista de la prueba que fija su mezcla (`src/music-mezcla.test.ts`). */
export const instrumentosGraves = { bombo, kick, bass } as const;

/**
 * Un rasgueo de charango: cinco cuerdas punteadas una detrás de otra, de la
 * grave a la aguda si baja la mano, al revés si sube. Cada cuerda es una nota
 * brillante que se apaga rápido, con un filtro que se cierra como se cierra el
 * sonido de una cuerda de metal.
 */
function strum(s: Session, t: number, chord: Chord, down: boolean, v: number): void {
  const { ctx } = s;
  const order = down ? chord.strings : [...chord.strings].reverse();
  order.forEach((semis, i) => {
    const at = t + i * 0.011;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(5200, at);
    f.frequency.exponentialRampToValueAtTime(1400, at + 0.25);
    const g = env(ctx, at, 0.05 * v, 0.003, 0.32);
    for (const [type, mul, lvl] of [["triangle", 1, 1], ["sawtooth", 1.003, 0.35]] as const) {
      const o = tag(ctx.createOscillator());
      o.type = type;
      o.frequency.value = hz(semis) * mul;
      const lg = ctx.createGain();
      lg.gain.value = lvl;
      o.connect(lg).connect(f);
      o.start(at);
      o.stop(at + 0.4);
    }
    f.connect(g);
    alBus(s, g, at + 0.4, true);
  });
}

/** Una cuerda del charango punteada con la yema: el mismo sonido del rasgueo, más redondo y más largo. */
function cuerda(s: Session, t: number, semis: number, v: number): void {
  const { ctx } = s, f = ctx.createBiquadFilter(), g = env(ctx, t, 0.13 * v, 0.004, 0.7);
  f.type = "lowpass";
  f.frequency.setValueAtTime(3400, t);
  f.frequency.exponentialRampToValueAtTime(900, t + 0.45);
  for (const [type, mul, lvl] of [["triangle", 1, 1], ["sawtooth", 1.002, 0.22]] as const) {
    const o = tag(ctx.createOscillator()), lg = ctx.createGain();
    o.type = type;
    o.frequency.value = hz(semis) * mul;
    lg.gain.value = lvl;
    o.connect(lg).connect(f);
    o.start(t);
    o.stop(t + 0.75);
  }
  f.connect(g);
  alBus(s, g, t + 0.75, true);
}

/**
 * Una nota de zampoña: una onda casi pura con soplido. El soplido es ruido
 * filtrado en la nota, más fuerte en el ataque ("el chiff" de toda flauta de
 * caña), y un vibrato que entra tarde, como el de quien sostiene el aire.
 */
function siku(s: Session, t: number, semis: number, len: number, pan: number, v: number): void {
  const { ctx } = s;
  const f0 = hz(semis);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  const dur = Math.max(0.09, len * 0.92);
  alBus(s, p, t + dur + 0.02, true);

  const o = tag(ctx.createOscillator());
  o.type = "sine";
  o.frequency.value = f0;
  const vib = tag(ctx.createOscillator());
  vib.frequency.value = 5.4;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(f0 * 0.006, t + Math.min(dur, 0.25));
  vib.connect(vg).connect(o.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16 * v, t + 0.035);
  g.gain.setValueAtTime(0.16 * v, t + dur - 0.05);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(p);
  o.start(t);
  vib.start(t);
  o.stop(t + dur + 0.02);
  vib.stop(t + dur + 0.02);

  // El soplido.
  const src = tag(ctx.createBufferSource());
  src.buffer = s.noise;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = f0 * 2;
  bp.Q.value = 6;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.linearRampToValueAtTime(0.1 * v, t + 0.02);
  ng.gain.exponentialRampToValueAtTime(0.02 * v, t + 0.12);
  ng.gain.linearRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(ng).connect(p);
  src.start(t, s.rng() * 0.5);
  src.stop(t + dur + 0.02);
}

/**
 * El remate del ganador: bombo, platillo, el charango en trémolo sobre la
 * menor y la zampoña sosteniendo la tónica arriba. Después, silencio: el cartel
 * y la fanfarria son del ganador.
 */
function finale(s: Session, t: number): void {
  // Si se eligió un golpe y un festejo para la carrera, lo que suena es eso (`src/sonidos/carrera-uso.ts`): acá no.
  const golpeMio = golpePropio(), festejoMio = festejoPropio();
  // Un ritmo lleva su propio volumen: el golpe de quien gana suena tan fuerte como con la música de siempre.
  if (s.perfil?.deLaRonda) s.bus.gain.setValueAtTime((s.vol = 0.3), t);
  if (!golpeMio) {
    bombo(s, t, 1.2);
    kick(s, t);
    crash(s, t, 1);
  }
  if (festejoMio) return;
  // Veinte rasgueos son unos 600 nodos de audio: armados todos juntos, el
  // cuadro del ganador duraba más de 100 ms. Cada uno se arma poco antes de
  // sonar. Los tiempos del contexto de audio son los mismos, y el rasgueo no
  // usa el azar sembrado, así que la música de la ronda no cambia.
  for (let i = 0; i < 20; i++) {
    const at = t + i * 0.07;
    const armar = (): void => {
      // Con la pestaña escondida el navegador deja los temporizadores en uno por segundo y los rasgueos llegarían todos
      // juntos y atrasados: el que ya pasó no suena.
      if (cur === s && at > s.ctx.currentTime - ATRASO_MAXIMO) strum(s, at, AM, i % 2 === 0, 0.55 * (1 - i / 26));
    };
    const espera = (at - s.ctx.currentTime - Math.max(0.15, s.margen)) * 1000;
    if (espera <= 0) armar();
    else setTimeout(armar, espera);
  }
  siku(s, t, deg(10), 1.5, -0.3, 1);
  siku(s, t + 0.02, deg(5), 1.5, 0.3, 0.6);
  s.bus.gain.setValueAtTime(0.34 * (s.vol / 0.3), t + 1.6);
  s.bus.gain.linearRampToValueAtTime(0, t + 3.2);
}

/**
 * El remate de hoy (el bombo, el platillo, veinte rasgueos en trémolo y las dos cañas), armado de una vez en un
 * contexto sin conexión: es "el de hoy" que se escucha al lado de las candidatas de la carrera. Igual a `finale`, sin
 * temporizadores ni la caída del bus.
 */
export function rematDeHoyEn(b: Banda, t: number): void {
  bombo(b, t, 1.2);
  kick(b, t);
  crash(b, t, 1);
  for (let i = 0; i < 20; i++) strum(b, t + i * 0.07, AM, i % 2 === 0, 0.55 * (1 - i / 26));
  siku(b, t, deg(10), 1.5, -0.3, 1);
  siku(b, t + 0.02, deg(5), 1.5, 0.3, 0.6);
}

/* -------------------------------------------------------------- la chovena */

/**
 * La chovena, la música chiquitana del juego de la rueda. De dónde sale cada
 * decisión, con sus fuentes, está en docs/juegos/chovena.md:
 *
 * - **2/4 a negra = 90**, la única partitura con metrónomo que se encontró
 *   ("Chobena oriental", Cancionero cruceño, 2023). El juego la acelera en la
 *   final, hasta unos 103.
 * - **En mayor, con I, IV y V** (do, fa y sol). Do mayor tiene las notas de la
 *   pentatónica de los efectos más el fa y el si: la música y los golpes no chocan.
 * - **Semicorcheas parejas** en frases cortas que se repiten, con notas
 *   repetidas y la frase que cierra con una negra en el segundo tiempo. Ni el
 *   galope del huayno ni el puntillo del taquirari.
 * - **La tamborita**: la flauta de caña al frente, aguda y no temperada; la caja
 *   con bordón de cuero, que repiquetea con acento en la "y" de cada tiempo y
 *   redobla al cerrar cada frase; el bombo en el uno y en el dos. El violín
 *   dobla la melodía, como desde la colonia, y la guitarra rasguea a contratiempo.
 * - **Arranca con los tambores solos**, dos compases, y las capas entran con la
 *   tensión: flauta, guitarra, violín, una segunda flauta en terceras, y al
 *   final palmas en la "y" y la maraca.
 *
 * El ritmo exacto de la caja y del bombo no está escrito en ninguna fuente:
 * es una inferencia, y la tiene que escuchar alguien chiquitano o cruceño.
 */
export const CHO_BPM = 90;
/** Do mayor, en semitonos desde do. */
const CHO_MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Un grado de Do mayor, en semitonos desde el la de 440: el grado 0 es el do central. */
const choDeg = (d: number): number => (CHO_MAJOR[((d % 7) + 7) % 7] as number) + 12 * Math.floor(d / 7) - 9;
/**
 * La flauta de caña no es temperada: cada grado queda corrido siempre lo
 * mismo, en centésimas de semitono. Es lo que la hace sonar a caña y no a
 * teclado (la afinación no temperada tiene fuente; los números son nuestros).
 */
const CHO_CENTS = [0, 12, -16, 20, -10, 15, -18];
const choCents = (d: number): number => (CHO_CENTS[((d % 7) + 7) % 7] as number) / 100;

/** Un acorde de la chovena: el bajo, las cinco cuerdas de la guitarra y sus notas, en grados. */
interface ChoChord extends Chord {
  tones: number[];
}
const CHO_I: ChoChord = { root: -33, strings: [-21, -17, -14, -9, -5], tones: [0, 2, 4] };
const CHO_IV: ChoChord = { root: -28, strings: [-16, -12, -9, -4, 0], tones: [3, 5, 0] };
const CHO_V: ChoChord = { root: -26, strings: [-19, -14, -10, -7, -2], tones: [4, 6, 1] };
/** Las partes: A de ocho compases, el estribillo B de cuatro y C, el contraste, de ocho. */
const CHO_PARTS: Record<"A" | "B" | "C", ChoChord[]> = {
  A: [CHO_I, CHO_I, CHO_V, CHO_I, CHO_I, CHO_IV, CHO_V, CHO_I],
  B: [CHO_IV, CHO_I, CHO_V, CHO_I],
  C: [CHO_IV, CHO_IV, CHO_I, CHO_I, CHO_IV, CHO_I, CHO_V, CHO_I],
};
/** La forma de la partitura: A, B, A, B, C, B. */
const CHO_FORM: ("A" | "B" | "C")[] = ["A", "B", "A", "B", "C", "B"];
/** Los compases de tambores solos con que arranca. */
const CHO_DRUMS = 2;

interface Cho {
  /** La melodía de toda la forma: grado o -1 por semicorchea. */
  notes: number[];
  chords: ChoChord[];
}

/**
 * La melodía de una parte. Cada compás se arma con bloques de la partitura:
 * cuatro semicorcheas y cuatro más, cuatro y una negra, o cuatro y dos
 * corcheas. En los tiempos fuertes, una nota del acorde; en el medio, la
 * misma nota repetida o un paso. La primera frase cierra en una nota del
 * acorde que no es la tónica y la segunda contesta y cierra en do, con una
 * negra en el segundo tiempo.
 */
function writePart(rng: () => number, prog: ChoChord[], lo: number, hi: number): number[] {
  const RITMOS = ["xxxxxxxx", "xxxxxxxx", "xxxxx...", "xxxxx.x."];
  const out: number[] = [];
  let d = 7;
  let run = 1;
  const near = (from: number, tones: number[]): number => {
    let best = from;
    let bestD = 99;
    for (let o = lo - 7; o <= hi + 7; o += 7) {
      for (const tn of tones) {
        const c = tn + Math.floor(o / 7) * 7;
        if (c < lo || c > hi) continue;
        const dd = Math.abs(c - from) + (c === from ? 0.5 : 0);
        if (dd < bestD) {
          bestD = dd;
          best = c;
        }
      }
    }
    return best;
  };
  prog.forEach((chord, bar) => {
    const end = bar === prog.length - 1;
    const half = prog.length === 8 && bar === 3;
    const r = end || half ? "xxxxx..." : (RITMOS[Math.floor(rng() * RITMOS.length)] as string);
    for (let i = 0; i < 8; i++) {
      if (r[i] !== "x") {
        out.push(-1);
        continue;
      }
      const prev = d;
      if (i === 4 && end) d = 7;
      else if (i === 4 && half) d = near(d, [4, 2]);
      else if (i === 0 || i === 4) d = near(d + (rng() < 0.5 ? 1 : -1), chord.tones);
      else if (run < 3 && rng() < 0.45) d = prev;
      else d = Math.max(lo, Math.min(hi, d + (rng() < 0.5 ? 1 : -1) * (rng() < 0.85 ? 1 : 2)));
      run = d === prev ? run + 1 : 1;
      out.push(d);
    }
  });
  return out;
}

function writeChovena(rng: () => number): Cho {
  const mel = {
    A: writePart(rng, CHO_PARTS.A, 4, 11),
    B: writePart(rng, CHO_PARTS.B, 4, 11),
    C: writePart(rng, CHO_PARTS.C, 5, 12),
  };
  return { notes: CHO_FORM.flatMap((p) => mel[p]), chords: CHO_FORM.flatMap((p) => CHO_PARTS[p]) };
}

/** Lo que suena en una semicorchea de chovena. */
function playStepChovena(s: Session, t: number, step: number): void {
  const cho = s.cho;
  if (!cho) return;
  const L = s.level;
  const inBar = step % 8;
  const bar = Math.floor(step / 8);
  const drums = bar < CHO_DRUMS;
  const fb = drums ? 0 : (bar - CHO_DRUMS) % cho.chords.length;
  const chord = cho.chords[fb] as ChoChord;
  const sixteenth = beatLength(s) / 4;
  // El bombo: fuerte en el uno, medio en el dos, y cada cuatro compases un
  // golpe más, corto, con el parche apretado con el codo.
  if (inBar === 0) tampora(s, t, 0.95);
  else if (inBar === 4) tampora(s, t, 0.6);
  else if (inBar === 7 && !drums && fb % 4 === 3) codo(s, t, 0.7);
  // La caja: el repiqueteo parejo con acento en la "y" de cada tiempo, y el
  // redoble que cierra cada frase y cae en el uno.
  const cierre = !drums && fb % 4 === 3 && inBar >= 4;
  if (cierre) {
    const v = 0.4 + 0.12 * (inBar - 4);
    caja(s, t, v);
    caja(s, t + sixteenth / 2, v * 0.85);
  } else if (inBar === 2 || inBar === 6) caja(s, t, 1);
  else caja(s, t, 0.32 + 0.18 * L);
  if (drums) return;
  // El bajo en el uno y en el dos, y la guitarra a contratiempo.
  if (inBar === 0 || inBar === 4) bass(s, t, chord.root + (inBar === 4 ? 7 : 0));
  if (L > 0.22 && (inBar === 2 || inBar === 6)) strum(s, t, chord, inBar === 2, 0.38);
  // La flauta con la melodía, una octava arriba; el violín la dobla, y con
  // tensión una segunda flauta en terceras.
  const i = fb * 8 + inBar;
  const d = cho.notes[i] as number;
  if (d >= 0) {
    const len = holdOf(cho.notes, i) * sixteenth;
    pifano(s, t, choDeg(d + 7) + choCents(d), len, -0.18, 0.9);
    if (L > 0.32) violin(s, t, choDeg(d), len, 0.25, 0.6);
    if (L > 0.6 && s.gracia < 0.5) pifano(s, t, choDeg(d + 5) + choCents(d + 5), len, 0.42, 0.45);
  }
  // Con toda la tensión, las palmas de los hombres en la "y" y la maraca. Con gracia, caen con el beat.
  if (L > 0.8 && s.gracia < 0.5) {
    if (inBar === 2 || inBar === 6) clap(s, t);
    noiseHit(s, t, inBar % 2 ? 0.035 : 0.055, 0.03, "highpass", 6500);
  }
}

/** El bombo de la tamborita: cuero grueso tocado con mazo, que cae de ~80 a 50 Hz, y el golpe de la madera. */
function tampora(s: Session, t: number, v: number): void {
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "sine";
  o.frequency.setValueAtTime(82, t);
  o.frequency.exponentialRampToValueAtTime(50, t + 0.2);
  const g = env(ctx, t, 0.66 * v, 0.004, 0.34);
  o.connect(g);
  alBus(s, g, t + 0.5);
  o.start(t);
  o.stop(t + 0.5);
  noiseHit(s, t, 0.16 * v, 0.04, "lowpass", 1100);
  cuerpo(s, t, 170, 0.3 * v);
}

/** El bombo con el parche apretado con el codo: más agudo y más corto. */
function codo(s: Session, t: number, v: number): void {
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "sine";
  o.frequency.setValueAtTime(128, t);
  o.frequency.exponentialRampToValueAtTime(88, t + 0.08);
  const g = env(ctx, t, 0.55 * v, 0.003, 0.12);
  o.connect(g);
  alBus(s, g, t + 0.18);
  o.start(t);
  o.stop(t + 0.18);
}

/**
 * La caja con bordón de cuero: más opaca que la de metal. Ruido entre 1 y 2,5
 * kHz que se apaga en unos 70 ms, y el parche, un golpe corto cerca de 200 Hz.
 */
function caja(s: Session, t: number, v: number): void {
  noiseHit(s, t, 0.13 * v, 0.07, "bandpass", 1700);
  const { ctx } = s;
  const o = tag(ctx.createOscillator());
  o.type = "triangle";
  o.frequency.setValueAtTime(210, t);
  o.frequency.exponentialRampToValueAtTime(170, t + 0.04);
  const g = env(ctx, t, 0.12 * v, 0.002, 0.045);
  o.connect(g);
  alBus(s, g, t + 0.07);
  o.start(t);
  o.stop(t + 0.07);
}

/**
 * La flauta de caña: casi pura, con el soplido fuerte en el ataque (el "chiff"
 * del pico), y casi sin vibrato. `semis` puede traer centésimas: la caña no
 * está temperada.
 */
function pifano(s: Session, t: number, semis: number, len: number, pan: number, v: number): void {
  const { ctx } = s;
  const f0 = hz(semis);
  const dur = Math.max(0.08, len * 0.9);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  alBus(s, p, t + dur + 0.02, true);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.11 * v, t + 0.018);
  g.gain.setValueAtTime(0.1 * v, t + dur - 0.04);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  g.connect(p);
  const vib = tag(ctx.createOscillator());
  vib.frequency.value = 5;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(f0 * 0.0025, t + Math.min(dur, 0.3));
  vib.connect(vg);
  for (const [type, lvl] of [["sine", 1], ["triangle", 0.35]] as const) {
    const o = tag(ctx.createOscillator());
    o.type = type;
    o.frequency.value = f0;
    vg.connect(o.frequency);
    const lg = ctx.createGain();
    lg.gain.value = lvl;
    o.connect(lg).connect(g);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  vib.start(t);
  vib.stop(t + dur + 0.02);
  // El soplido: ruido en la nota, fuerte al empezar.
  const src = tag(ctx.createBufferSource());
  src.buffer = s.noise;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = f0 * 1.5;
  bp.Q.value = 4;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.linearRampToValueAtTime(0.09 * v, t + 0.012);
  ng.gain.exponentialRampToValueAtTime(0.012 * v, t + 0.08);
  ng.gain.linearRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(ng).connect(p);
  src.start(t, s.rng() * 0.5);
  src.stop(t + dur + 0.02);
}

/**
 * Un violín: dos sierras apenas desafinadas, un filtro que deja el brillo del
 * arco, y un vibrato que entra tarde. El ataque es corto pero no seco, como
 * un arco que empieza la nota.
 */
function violin(s: Session, t: number, semis: number, len: number, pan: number, v: number): void {
  const { ctx } = s;
  const f0 = hz(semis);
  const dur = Math.max(0.08, len * 0.95);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  alBus(s, p, t + dur + 0.02, true);
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 3200;
  f.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.06 * v, t + 0.03);
  g.gain.setValueAtTime(0.055 * v, t + dur - 0.05);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  f.connect(g).connect(p);
  const vib = tag(ctx.createOscillator());
  vib.frequency.value = 5.8;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(f0 * 0.006, t + Math.min(dur, 0.22));
  vib.connect(vg);
  for (const mul of [1, 1.004]) {
    const o = tag(ctx.createOscillator());
    o.type = "sawtooth";
    o.frequency.value = f0 * mul;
    vg.connect(o.frequency);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  vib.start(t);
  vib.stop(t + dur + 0.02);
}

/**
 * El remate de la chovena: un redoble de caja que crece, y en el uno todo el
 * conjunto junto, con la flauta arriba en do. Después, el cartel es del ganador.
 */
function finaleChovena(s: Session, t: number): void {
  const roll = 0.5;
  for (let i = 0; i < 12; i++) caja(s, t + (i * roll) / 12, 0.35 + i * 0.055);
  const at = t + roll;
  tampora(s, at, 1.2);
  crash(s, at, 0.6);
  bass(s, at, CHO_I.root);
  strum(s, at, CHO_I, true, 0.75);
  pifano(s, at, choDeg(14), 1.3, -0.18, 1);
  pifano(s, at + 0.01, choDeg(11) + choCents(11), 1.3, 0.4, 0.55);
  violin(s, at, choDeg(7), 1.3, 0.25, 0.8);
  tampora(s, at + 0.67, 0.8);
  s.bus.gain.setValueAtTime(0.32, at + 1.4);
  s.bus.gain.linearRampToValueAtTime(0, at + 3);
}

/* ------------------------------------------------------------- los buffers */

/** Ruido blanco sembrado: ni un `Math.random`, así la ronda suena igual. */
function noiseBuffer(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1;
  return b;
}

/** La respuesta de una sala: ruido que se apaga en un segundo y medio, en estéreo. */
function impulse(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 1.5);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (rng() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return b;
}
