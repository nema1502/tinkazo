/**
 * El sonido del video, compuesto sin parlante y dirigido como un tráiler: la banda del sorteo (la misma ronda suena igual) a 120
 * golpes por minuto, un golpe en cada corte, una subida que termina en el silencio de la foto y todo junto cuando se sabe.
 *
 * Los efectos de cada juego y la gente son los archivos del show. Si uno no baja, suena lo demás.
 */

import type { PerfilMusica } from "../sonidos/carrera";
import { juegoBase } from "../games/ediciones";
import type { Game } from "../state";
import type { Trabajo } from "./codificar";
import { BARRE, caeEn, CARAS_EN, CUANTOS_EN, NOMBRE_EN, PALABRAS_EN, PEGA, PULSO, QR_EN, REMATE_EN, TODOS_EN, TOMAS_DEL_PODIO } from "./compas";
import { azar } from "./lienzo";
import { agenda, tocarPorPartes } from "./por-partes";
import { nivelar } from "./sonoridad";

/** Cuándo empieza cada parte, en segundos. */
export interface Compas {
  readonly segundos: number;
  readonly gente: number;
  readonly juego: number;
  /** La foto de llegada: se calla todo. */
  readonly congela: number;
  /** Cuándo se ve a quien ganó. */
  readonly golpe: number;
  /** El juego que se ve, o nada si va el micro. */
  readonly cual: Game | null;
  readonly semilla: number;
  readonly ganan: number;
  /** Cuánta gente se ve en su escena. Con dos o tres personas son menos que los golpes que hay para las caras. */
  readonly seVen: number;
}

/** Cuántos golpes suenan mientras llegan todos. */
const EN_CATARATA = 8;
/** Cuándo suena cada cara que entra sola y cada uno de los que llegan juntos: uno por cada quien que se ve, y ninguno de más. */
export const golpesDeLaGente = (seVen: number): { readonly solas: readonly number[]; readonly juntos: readonly number[] } => ({
  solas: CARAS_EN.slice(0, seVen),
  juntos: Array.from({ length: Math.min(EN_CATARATA, seVen) }, (_, i) => TODOS_EN + i * (PULSO / EN_CATARATA)),
});

/** Lo que suena de fondo en cada juego, sus golpes y cada cuánto caen, en golpes de la música. */
const DEL_JUEGO: Readonly<Partial<Record<Game, { readonly golpes: readonly string[]; readonly cada: number; readonly fuerza: number; readonly fondo?: string }>>> = {
  race: { golpes: ["race/casco-1", "race/casco-2", "race/casco-3"], cada: 0.5, fuerza: 0.55 },
  sapo: { golpes: ["sapo/ficha-1", "sapo/ficha-2"], cada: 2, fuerza: 0.6 },
  trompo: { golpes: ["trompo/choque-1", "trompo/roce-1", "trompo/choque-2", "trompo/roce-2"], cada: 1.5, fuerza: 0.5, fondo: "trompo/zumbido" },
  pinata: { golpes: ["pinata/palo-1", "pinata/traqueteo-1", "pinata/palo-2", "pinata/caramelos-1"], cada: 1, fuerza: 0.6 },
  wheel: { golpes: ["wheel/clavija-1", "wheel/clavija-2", "wheel/clavija-3"], cada: 0.5, fuerza: 0.7 },
  guajojo: { golpes: ["guajojo/grillo-1", "guajojo/grillo-2"], cada: 1, fuerza: 0.5 },
  toborochi: { golpes: [], cada: 1, fuerza: 0.4, fondo: "toborochi/colibri" },
  bolillas: { golpes: ["comun/madera-hi", "comun/madera-lo"], cada: 1, fuerza: 0.5 },
};
/** El primer paso de la banda cae a los 50 milisegundos de empezar: se la corre para que caiga en el segundo golpe. */
const CORRE = PULSO - 0.05;
/** Lo que falta para el golpe cuando se calla hasta el último latido. */
const SILENCIO = 0.16;

export interface AlComponer {
  readonly senal?: AbortSignal;
  /** De 0 a 1. */
  avance?(k: number): void;
  /** Los archivos que no bajaron: suena lo demás. */
  faltan?(nombres: readonly string[]): void;
}

export async function componer(d: Compas, f: number, { senal, avance, faltan }: AlComponer = {}): ReturnType<Trabajo["sonido"]> {
  if (typeof OfflineAudioContext === "undefined") return null;
  const [{ notaEn, note, vientoEn }, musica, { PERFIL_BASE }] = await Promise.all([import("../sound"), import("../music"), import("../sonidos/carrera"), d.cual === "salar" ? import("../sonidos/noche-del-salar") : null]);
  const ctx = new OfflineAudioContext(2, Math.round(d.segundos * f), f), mezcla = ctx.createGain(), banda = ctx.createGain(), aparte = ctx.createDelay(1), efectos = ctx.createGain();
  mezcla.connect(ctx.destination);
  banda.connect(aparte).connect(mezcla);
  aparte.delayTime.value = CORRE;
  efectos.connect(mezcla);
  // Nada se enchufa al componer: se anota con su hora y entra cuando le toca (`por-partes.ts`).
  const { cuando, sumar } = agenda();
  type SinLugar<F> = F extends (ctx: BaseAudioContext, out: AudioNode, t: number, ...resto: infer R) => void ? R : never;
  const nota = (t: number, ...r: SinLugar<typeof notaEn>): void => cuando(t, () => notaEn(ctx, efectos, t, ...r));
  const soplo = (t: number, ...r: SinLugar<typeof ruido>): void => cuando(t, () => ruido(ctx, efectos, t, ...r));

  // Una edición suena como su juego, con su propia banda.
  const cual = d.cual && juegoBase(d.cual), juego = cual ? DEL_JUEGO[cual] : undefined, gente = `${cual && cual !== "bolillas" ? cual : "race"}/ganador`;
  const nombres = [...new Set(["comun/impacto", "race/redoble", gente, "race/ganador", ...(juego?.golpes ?? []), ...(juego?.fondo ? [juego.fondo] : [])])];
  const bajados = new Map(await Promise.all(nombres.map(async (n): Promise<[string, AudioBuffer | null]> => [n, await traer(ctx, n, senal)]))), sinBajar = nombres.filter((n) => !bajados.get(n));
  senal?.throwIfAborted();
  if (sinBajar.length) {
    console.warn("[video] sonidos que no bajaron", sinBajar);
    faltan?.(sinBajar);
  }
  /** Un archivo del show, en su segundo. `corre` cambia la velocidad: más lento, más grave. */
  const poner = (nombre: string, t: number, fuerza: number, corre = 1, hasta?: number): void => {
    const b = bajados.get(nombre);
    if (b && t >= 0) cuando(t, () => ponerYa(b, t, fuerza, corre, hasta));
  };
  const ponerYa = (b: AudioBuffer, t: number, fuerza: number, corre: number, hasta?: number): void => {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b;
    s.playbackRate.value = corre;
    g.gain.setValueAtTime(fuerza, t);
    if (hasta !== undefined) {
      s.loop = true;
      g.gain.setValueAtTime(fuerza, Math.max(t, hasta - 0.03));
      g.gain.linearRampToValueAtTime(0, hasta);
    }
    s.connect(g).connect(efectos);
    s.start(t);
    if (hasta !== undefined) s.stop(hasta + 0.01);
  };

  /* ---------------------------------------------------------------- la banda */
  const suya = musica.IDENTIDADES[d.cual ?? "race"] ?? musica.IDENTIDADES["race"], propio = suya ? musica.perfilDeIdentidad(suya) : PERFIL_BASE;
  const { legado: _, ...arreglo } = propio, perfil: PerfilMusica = { ...arreglo, bpm: [120, 120, 120], capas: { bombo: 1.2, bajo: 1.1, charango: 1.1, zampona: 1, caja: 1, palmas: 0.9 }, zamponaDesde: 0.72 };
  const v = banda.gain, calla = d.congela - CORRE, vuelve = d.golpe - CORRE;
  v.setValueAtTime(1.7, 0);
  v.setValueAtTime(1.7, calla - 0.02);
  v.linearRampToValueAtTime(0, calla);
  v.setValueAtTime(0, vuelve - 0.01);
  v.linearRampToValueAtTime(1.6, vuelve);
  v.setValueAtTime(1.6, d.segundos - CORRE - 0.55);
  v.linearRampToValueAtTime(0, d.segundos - CORRE - 0.04);
  const musicar = musica.musicaPorPartes(ctx, banda, { seed: d.semilla, perfil, segundos: d.segundos, parlanteChico: true, nivel: (t) => {
    const a = t + CORRE;
    return a < d.gente ? 0.45 : a < d.juego ? 0.68 : a < d.golpe ? 0.72 + 0.28 * Math.min(1, (a - d.juego) / (d.congela - d.juego)) : 0.95;
  } });

  /* ---------------------------------------------------------------- los golpes */
  /** Un golpe de tráiler: el bombo que cae, el cuero y el chasquido. */
  const bum = (t: number, fuerza: number): void => {
    nota(t, 150, 0.42, "sine", 0.66 * fuerza, 0.3);
    nota(t, 230, 0.16, "triangle", 0.45 * fuerza, 0.42);
    soplo(t, 0.05, 0.3 * fuerza, "highpass", 2600);
  };
  const platillo = (t: number, fuerza: number, dura = 1.5): void => soplo(t, dura, 0.24 * fuerza, "highpass", 5200);
  /** Una subida que termina justo en `hasta`. */
  const sube = (desde: number, hasta: number, fuerza: number): void => cuando(desde, () => {
    const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = blanco(ctx);
    s.loop = true;
    q.type = "bandpass";
    q.Q.value = 1.6;
    q.frequency.setValueAtTime(320, desde);
    q.frequency.exponentialRampToValueAtTime(6200, hasta);
    g.gain.setValueAtTime(0.0001, desde);
    g.gain.exponentialRampToValueAtTime(fuerza, hasta - 0.02);
    g.gain.linearRampToValueAtTime(0, hasta);
    s.connect(q).connect(g).connect(efectos);
    s.start(desde);
    s.stop(hasta + 0.02);
  });

  // El gancho: algo cae, y cada palabra es un golpe.
  cuando(0, () => vientoEn(ctx, efectos, 0, PEGA, 0.5, 1500, 260, d.semilla));
  PALABRAS_EN.forEach((t, i) => {
    bum(t, i === 2 ? 1.15 : 0.7);
    if (i < 2) nota(t, note(i ? 7 : 5), 0.3, "triangle", 0.16);
  });
  poner("comun/impacto", PEGA, 1);
  platillo(PEGA, 1);
  sube(d.gente - 0.62, d.gente, 0.2);
  // La gente: un golpe por cara y una catarata que sube la escala.
  const golpes = golpesDeLaGente(d.seVen);
  golpes.solas.forEach((t, i) => {
    bum(d.gente + t, 0.85);
    soplo(d.gente + t, 0.12, 0.3, "bandpass", 1700);
    nota(d.gente + t, note(5 + i), 0.22, "sawtooth", 0.09);
  });
  golpes.juntos.forEach((en, i) => {
    nota(d.gente + en, note(8 + i), 0.09, "triangle", 0.15);
    soplo(d.gente + en, 0.03, 0.2, "highpass", 3000);
  });
  bum(d.gente + CUANTOS_EN, 1.1);
  platillo(d.gente + CUANTOS_EN, 0.7, 0.8);
  poner("race/redoble", d.gente + CUANTOS_EN, 0.5);
  // El juego: cada corte, un golpe. Al final todo se frena y quedan los latidos.
  const lento = d.congela - 2 * PULSO;
  for (let t = d.juego; t < d.congela - 0.01; t += PULSO) bum(t, t >= lento ? 1 : 0.62 + 0.25 * ((t - d.juego) / (lento - d.juego)));
  platillo(d.juego, 0.9, 1);
  if (juego?.fondo) poner(juego.fondo, d.juego, 0.4, 1, lento);
  if (juego) for (let t = d.juego + 0.125, i = 0; t < lento && juego.golpes.length; t += (juego.cada * PULSO) / (cual === "race" ? 2 : 1), i++) poner(juego.golpes[i % juego.golpes.length] ?? "", t, juego.fuerza * (0.7 + 0.3 * azar(i, 61)), 0.94 + 0.12 * azar(i, 62));
  sube(d.congela - 2.6, d.congela, 0.5);
  [0, 2, 3].forEach((q) => nota(lento, note(q) / 2, 1, "sawtooth", 0.05));

  /* ---------------------------------------------------------------- la foto */
  soplo(d.congela, 0.04, 0.5, "bandpass", 2400);
  soplo(d.congela + 0.07, 0.05, 0.34, "bandpass", 1500);
  // Los latidos, y la raya de luz: una nota finita que sube y se corta antes del golpe.
  for (const t of [BARRE[0], BARRE[0] + PULSO]) for (const [dt, k] of [[0, 1], [0.15, 0.7]] as const) {
    nota(d.congela + t + dt, 92, 0.13, "sine", 0.34 * k, 0.55);
    nota(d.congela + t + dt, 180, 0.07, "triangle", 0.12 * k, 0.6);
  }
  cuando(d.congela + BARRE[0], () => {
    const raya = ctx.createOscillator(), rayaG = ctx.createGain();
    raya.frequency.setValueAtTime(note(10), d.congela + BARRE[0]);
    raya.frequency.exponentialRampToValueAtTime(note(18), d.golpe - SILENCIO);
    rayaG.gain.setValueAtTime(0.0001, d.congela + BARRE[0]);
    rayaG.gain.linearRampToValueAtTime(0.028, d.golpe - SILENCIO - 0.1);
    rayaG.gain.linearRampToValueAtTime(0, d.golpe - SILENCIO);
    raya.connect(rayaG).connect(efectos);
    raya.start(d.congela + BARRE[0]);
    raya.stop(d.golpe - SILENCIO + 0.01);
  });

  /* ---------------------------------------------------------------- explota */
  bum(d.golpe, 1.5);
  platillo(d.golpe, 1.5, 2);
  poner("comun/impacto", d.golpe, 1.2, 0.92);
  poner(gente, d.golpe + 0.02, 1.1);
  if (gente !== "race/ganador") poner("race/ganador", d.golpe + 0.1, 0.5);
  poner("race/ganador", d.golpe + 2.3, 0.6, 1.04);
  for (const [grado, tipo, k] of [[0, "sawtooth", 0.09], [3, "sawtooth", 0.07], [5, "sawtooth", 0.07], [7, "triangle", 0.14], [10, "triangle", 0.12]] as const) nota(d.golpe, note(grado), 1.7, tipo, k);
  cuando(d.golpe, () => musica.rematDeHoyEn(musica.armarBanda(ctx, mezcla, d.semilla, 1.4), d.golpe));
  // Cada quien que cae parado, su nombre letra por letra y el QR.
  for (let i = 0; i < d.ganan; i++) {
    const t = d.golpe + caeEn(i, d.ganan);
    bum(t, i ? 0.6 : 1);
    nota(t, note(8 + i), 0.25, "triangle", 0.14);
  }
  if (d.ganan === 1) for (let i = 0; i < 7; i++) nota(d.golpe + NOMBRE_EN - 0.42 + i * 0.06, note(8 + i), 0.1, "triangle", 0.13);
  bum(d.golpe + NOMBRE_EN, 1.1);
  platillo(d.golpe + NOMBRE_EN, 0.9);
  bum(d.golpe + TOMAS_DEL_PODIO[2], 0.8);
  // El remate, con la gente otra vez arriba, y un último golpe para cerrar, con su acorde.
  bum(d.golpe + REMATE_EN, 1.15);
  platillo(d.golpe + REMATE_EN, 1, 1);
  poner(gente, d.golpe + REMATE_EN, 0.8, 1.05);
  bum(d.segundos - PULSO, 0.9);
  [5, 8, 10].forEach((g) => nota(d.segundos - PULSO, note(g), 0.46, "triangle", 0.13));
  sube(d.golpe + QR_EN - 0.5, d.golpe + QR_EN, 0.2);
  bum(d.golpe + QR_EN, 1.1);
  platillo(d.golpe + QR_EN, 0.8);
  [10, 12, 15].forEach((g, i) => nota(d.golpe + QR_EN + i * 0.07, note(g), 0.35, "triangle", 0.14));

  const audio = await tocarPorPartes(ctx, (hasta) => {
    musicar(hasta);
    sumar(hasta);
  }, senal, avance);
  nivelar(Array.from({ length: audio.numberOfChannels }, (_, k) => audio.getChannelData(k)), f);
  return audio;
}

/** Lo más que se espera un archivo de sonido, en milisegundos: con mala señal el video sale sin él en vez de no salir. */
const ESPERA = 6000;

/** Un archivo de sonido del sitio, o nada si no baja a tiempo. Si falla se prueba una vez más. */
export async function traer(ctx: Pick<BaseAudioContext, "decodeAudioData">, nombre: string, senal?: AbortSignal, espera = ESPERA): Promise<AudioBuffer | null> {
  const corta = new AbortController(), dejar = (): void => corta.abort(), reloj = setTimeout(dejar, espera);
  senal?.addEventListener("abort", dejar);
  if (senal?.aborted) dejar();
  try {
    for (let veces = 0; veces < 2 && !corta.signal.aborted; veces++) try {
      const r = await fetch(`/sonidos/${nombre}.mp3`, { signal: corta.signal });
      if (r.ok) return await ctx.decodeAudioData(await r.arrayBuffer());
    } catch {
      // Se prueba otra vez o, si se acabó el tiempo, va sin este.
    }
    return null;
  } finally {
    clearTimeout(reloj);
    senal?.removeEventListener("abort", dejar);
  }
}

const ruidos = new WeakMap<BaseAudioContext, AudioBuffer>();
/** Un segundo de ruido, siempre el mismo. */
function blanco(ctx: BaseAudioContext): AudioBuffer {
  const hay = ruidos.get(ctx);
  if (hay) return hay;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = azar(i, 41) * 2 - 1;
  ruidos.set(ctx, b);
  return b;
}
/** Un golpe de ruido filtrado que se apaga solo. */
function ruido(ctx: BaseAudioContext, out: AudioNode, t: number, dura: number, fuerza: number, tipo: BiquadFilterType, hz: number): void {
  const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = blanco(ctx);
  s.loop = true;
  q.type = tipo;
  q.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(fuerza, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.002 + dura);
  g.gain.linearRampToValueAtTime(0, t + 0.012 + dura);
  s.connect(q).connect(g).connect(out);
  s.start(t, azar(Math.round(t * 1000), 42) * 0.5);
  s.stop(t + dura + 0.02);
}
