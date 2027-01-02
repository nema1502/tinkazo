import { alBus, tag, type Banda } from "../music";
import { enLaEscala, hzDeSemitono, semitonosDeGrado, type Consola, type Golpe, type MusicaDeLaRonda, type PasoDeLaBanda, type PerfilMusica, type TimbreDePercusion, type VozDeConsola } from "../sonidos/carrera";
import type { RitmoId } from "./elegidos";
import { componer, COMPASES, EN_UN_JUEGO, esRedoble, FRASE, fuerza, lugaresDe, perfilDeRitmo, PULSO, SE_LLENA, type Fila, type NotaDeMelodia, type Ritmo, type VozDeMelodia } from "./partitura";
import { respira as tarda } from "./tambores";

/**
 * Los mismos ocho ritmos, tocados por una consola de 8 bits.
 *
 * La partitura es la de siempre (`tablas.ts`): los acordes y la melodía que eligió la ronda, y en qué parte del compás cae cada
 * golpe. Acá cambia quién la toca y cómo crece. Hay cinco voces, como en aquellas consolas: un pulso de 25 % que canta, otro de
 * 12,5 % que lo acompaña, un arpegio que no para nunca y lleva los acentos del rasgueo, un triángulo de 4 bits en el bajo y el
 * ruido de un registro que se corre, que hace la caja, el platillo, la matraca y todo lo que raspa.
 *
 * No hay archivos de audio. Las ondas y cada golpe se calculan una vez por contexto, y tocar una nota cuesta entre dos y cinco
 * nodos. Es puro: la misma ronda toca lo mismo en cualquier aparato.
 */

/* ------------------------------------------------------------------ las ondas */

type Onda = 0.125 | 0.25 | 0.5 | "triangulo";

/** Hasta qué armónico llega cada onda. Un pulso entero raspa: con estos ya se reconoce. */
const ARMONICOS = { pulso: 22, triangulo: 80 } as const;

/** El triángulo de aquellas consolas: baja y sube en dieciséis escalones. */
export const triangulo = (fase: number): number => {
  const p = Math.floor((fase - Math.floor(fase)) * 32);
  return ((p < 16 ? 15 - p : p - 16) - 7.5) / 7.5;
};

/** Los armónicos de una onda: los cosenos y los senos, con el fondo en cero. */
export function armonicos(cual: Onda): { re: Float32Array<ArrayBuffer>; im: Float32Array<ArrayBuffer> } {
  const n = cual === "triangulo" ? ARMONICOS.triangulo : ARMONICOS.pulso, re = new Float32Array(n + 1), im = new Float32Array(n + 1), V = 2 * Math.PI;
  for (let k = 1; k <= n; k++) {
    if (cual === "triangulo") {
      for (let p = 0; p < 32; p++) {
        const v = triangulo((p + 0.5) / 32) / (Math.PI * k);
        re[k] = (re[k] as number) + v * (Math.sin((V * k * (p + 1)) / 32) - Math.sin((V * k * p) / 32));
        im[k] = (im[k] as number) + v * (Math.cos((V * k * p) / 32) - Math.cos((V * k * (p + 1)) / 32));
      }
    } else {
      // Los de arriba se van apagando de a poco: cortados de golpe, la onda zumba en los bordes.
      const x = (Math.PI * k) / (n + 1), suave = Math.sin(x) / x / (Math.PI * k);
      re[k] = suave * Math.sin(V * k * cual);
      im[k] = suave * (1 - Math.cos(V * k * cual));
    }
  }
  return { re, im };
}

const ondas = new WeakMap<BaseAudioContext, Map<Onda, PeriodicWave>>();
function onda(ctx: BaseAudioContext, cual: Onda): PeriodicWave {
  let mias = ondas.get(ctx);
  if (!mias) ondas.set(ctx, (mias = new Map()));
  let o = mias.get(cual);
  if (!o) {
    const { re, im } = armonicos(cual);
    mias.set(cual, (o = ctx.createPeriodicWave(re, im)));
  }
  return o;
}

/* ------------------------------------------------------------------- el ruido */

/**
 * El ruido de las consolas: un registro de 15 bits que se corre un lugar por golpe de reloj. El largo da ruido parejo. El corto se
 * repite cada 93 lugares y suena a metal. Cada muestra es el promedio de lo que valió el registro mientras duró, así no aparece un
 * chillido que en el chip no estaba.
 */
export function registro(sr: number, reloj: number, corto = false, semilla = 1): () => number {
  const cuanto = reloj / sr;
  let r = semilla & 0x7fff || 1, bit = r & 1 ? -1 : 1, queda = 1;
  return () => {
    let falta = cuanto, suma = 0;
    while (falta >= queda) {
      suma += queda * bit;
      falta -= queda;
      r = (r >> 1) | (((r ^ (r >> (corto ? 6 : 1))) & 1) << 14);
      bit = r & 1 ? -1 : 1;
      queda = 1;
    }
    queda -= falta;
    return (suma + falta * bit) / cuanto;
  };
}

/** Deja pasar lo que está por encima de `f`. */
function alto(sr: number, f: number): (x: number) => number {
  const a = 1 / (1 + (2 * Math.PI * f) / sr);
  let antes = 0, y = 0;
  return (x) => {
    y = a * (y + x - antes);
    antes = x;
    return y;
  };
}

/** Deja pasar lo que está cerca de `f`. */
function cerca(sr: number, f: number, q: number): (x: number) => number {
  const w = (2 * Math.PI * f) / sr, a = Math.sin(w) / (2 * q), n = 1 + a, c = (-2 * Math.cos(w)) / n, d = (1 - a) / n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (a / n) * (x - x2) - c * y1 - d * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
}

/** Una onda cuya altura baja de `f0` a `f1`: cada llamada avanza una muestra. */
function cae(sr: number, f0: number, f1: number, tau: number, forma: (fase: number) => number): () => number {
  let fase = 0, n = 0;
  return () => {
    fase += (f1 + (f0 - f1) * Math.exp(-n++ / sr / tau)) / sr;
    return forma(fase);
  };
}

const seno = (fase: number): number => Math.sin(2 * Math.PI * fase);
const cuadrada = (fase: number): number => (fase - Math.floor(fase) < 0.5 ? 1 : -1);
const seApaga = (t: number, tau: number): number => (t < 0 ? 0 : Math.exp(-t / tau));

/* --------------------------------------------------------------- la percusión */

type Percute = Exclude<VozDeConsola, "arpegio" | "bajo" | "tuba" | "melodia" | "segunda" | "barrido" | "corte">;

/** Cuánto dura cada golpe, en segundos, cuánto suena entero, cuántas tomas tiene y cómo se arma, muestra por muestra. */
export const GOLPES: Readonly<Record<Percute, { dura: number; suena: number; tomas: number; muestra: (sr: number, toma: number) => (i: number) => number }>> = {
  /**
   * Cae de 180 a 48 Hz en menos de 90 ms, con un chasquido al empezar. Los armónicos del golpe hondo y un cuerpo que baja de 560 a
   * 180 Hz son lo que se siente en el parlante de un celular, que no llega a los 48.
   */
  bombo: {
    dura: 0.24, suena: 0.98, tomas: 3,
    muestra: (sr, toma) => {
      const hondo = cae(sr, 180 + 5 * toma, 48, 0.02, seno), cuerpo = cae(sr, 560 - 20 * toma, 178, 0.016, triangulo), clic = registro(sr, 6200 + 500 * toma, false, 11 + toma), cola = 0.044 + 0.005 * toma;
      return (i) => {
        const t = i / sr;
        return Math.tanh(2.8 * hondo() * (t < 0.035 ? 1 : seApaga(t - 0.035, cola))) + 1.15 * cuerpo() * seApaga(t, 0.052) + 0.9 * clic() * seApaga(t, 0.005);
      };
    },
  },
  /** Ruido ancho arriba y un tono de 200 Hz abajo, con 140 ms de cola. */
  caja: {
    dura: 0.2, suena: 0.5, tomas: 3,
    muestra: (sr, toma) => {
      const ancho = registro(sr, 12500 + 900 * toma, false, 77 + 31 * toma), parche = cae(sr, 285, 198 + 4 * toma, 0.012, triangulo);
      return (i) => { const t = i / sr; return 0.8 * ancho() * (0.45 * seApaga(t, 0.01) + 0.75 * seApaga(t, 0.044)) + 0.85 * parche() * seApaga(t, 0.042); };
    },
  },
  "caja-suave": {
    dura: 0.08, suena: 0.7, tomas: 3,
    muestra: (sr, toma) => {
      const ancho = registro(sr, 9500 + 800 * toma, false, 201 + 17 * toma), parche = cae(sr, 260, 205, 0.01, triangulo);
      return (i) => { const t = i / sr; return 0.8 * ancho() * seApaga(t, 0.013) + 0.5 * parche() * seApaga(t, 0.016); };
    },
  },
  platillo: {
    dura: 0.85, suena: 0.36, tomas: 1,
    muestra: (sr) => {
      const aire = registro(sr, 26000, false, 5), metal = registro(sr, 61000, true, 9), sinGraves = alto(sr, 2600), sinGraves2 = alto(sr, 3200);
      return (i) => { const t = i / sr; return (sinGraves(aire()) + 0.35 * sinGraves2(metal())) * (0.55 * seApaga(t, 0.045) + 0.45 * seApaga(t, 0.2)); };
    },
  },
  /** El registro corto, que suena a metal, prendido y apagado siete veces cada vez más juntas: una lengüeta contra una rueda con dientes. */
  matraca: {
    dura: 0.16, suena: 0.6, tomas: 2,
    muestra: (sr, toma) => {
      const metal = registro(sr, 21000 + 1500 * toma, true, 3), junto = cerca(sr, 1900, 0.8), junto2 = cerca(sr, 1700, 0.5), palo = cae(sr, 1050, 1050, 1, cuadrada), dientes = [0, 0.021, 0.041, 0.06, 0.078, 0.095, 0.111];
      return (i) => { const t = i / sr, e = dientes.reduce((s, d, k) => s + (k % 2 ? 0.8 : 1) * seApaga(t - d, 0.0055), 0); return (1.8 * junto2(junto(metal())) + 0.3 * palo()) * e; };
    },
  },
  cascabel: {
    dura: 0.17, suena: 0.55, tomas: 2,
    muestra: (sr, toma) => {
      const metal = registro(sr, 83000 + 4000 * toma, true, 7), sinGraves = alto(sr, 3600), sinGraves2 = alto(sr, 2600), bolitas = [[0, 1], [0.013, 0.7], [0.024, 0.85], [0.041, 0.5], [0.056, 0.4]] as const;
      return (i) => { const t = i / sr; return sinGraves2(sinGraves(metal())) * bolitas.reduce((s, [d, v]) => s + v * seApaga(t - d, 0.017), 0); };
    },
  },
  guira: { dura: 0.075, suena: 0.5, tomas: 3, muestra: (sr, toma) => raspa(sr, 0.075, 215 + 12 * toma, 21 + toma) },
  "guira-larga": { dura: 0.19, suena: 0.43, tomas: 2, muestra: (sr, toma) => raspa(sr, 0.19, 165 + 10 * toma, 31 + toma) },
  "cajon-grave": {
    dura: 0.28, suena: 1.05, tomas: 3,
    muestra: (sr, toma) => {
      const grave = cae(sr, 150, 66 + 2 * toma, 0.022, seno), cuerpo = cae(sr, 430, 205, 0.014, triangulo), tapa = registro(sr, 3300, false, 41 + toma);
      return (i) => { const t = i / sr; return Math.tanh(1.8 * grave() * seApaga(t, 0.07)) + 0.95 * cuerpo() * seApaga(t, 0.042) + 0.85 * tapa() * seApaga(t, 0.012); };
    },
  },
  "cajon-agudo": {
    dura: 0.15, suena: 0.7, tomas: 3,
    muestra: (sr, toma) => {
      const bordona = registro(sr, 8800 + 600 * toma, false, 51 + toma), tapa = cae(sr, 440, 318, 0.012, triangulo);
      return (i) => { const t = i / sr; return 0.8 * bordona() * (seApaga(t, 0.012) + 0.35 * seApaga(t, 0.035)) + 0.7 * tapa() * seApaga(t, 0.02); };
    },
  },
  /** Un toque de madera, tan corto que no llega a ser una nota. */
  aro: {
    dura: 0.05, suena: 0.95, tomas: 2,
    muestra: (sr, toma) => {
      const uno = cae(sr, 1240, 980, 0.006, cuadrada), clic = registro(sr, 6500, false, 61 + toma);
      return (i) => { const t = i / sr; return 0.7 * uno() * seApaga(t, 0.0065) + 0.6 * clic() * seApaga(t, 0.004); };
    },
  },
  /** El tambor de mano: el que contesta en la saya y el llamador de la cumbia. */
  tambor: {
    dura: 0.22, suena: 1.15, tomas: 3,
    muestra: (sr, toma) => {
      const parche = cae(sr, 400, 248 + 5 * toma, 0.014, triangulo), hondo = cae(sr, 200, 124, 0.014, seno), palma = registro(sr, 4300, false, 71 + toma);
      return (i) => { const t = i / sr; return parche() * seApaga(t, 0.055) + 0.5 * hondo() * seApaga(t, 0.06) + 0.6 * palma() * seApaga(t, 0.009); };
    },
  },
  palmas: {
    dura: 0.2, suena: 0.42, tomas: 2,
    muestra: (sr, toma) => {
      const ruido = registro(sr, 9000 + 700 * toma, false, 81 + toma), mano = cerca(sr, 1550, 0.7);
      return (i) => { const t = i / sr; return mano(ruido()) * (0.7 * seApaga(t, 0.005) + 0.8 * seApaga(t - 0.012, 0.005) + seApaga(t - 0.024, 0.042)); };
    },
  },
  plato: {
    dura: 0.06, suena: 0.32, tomas: 2,
    muestra: (sr, toma) => {
      const aire = registro(sr, 30000, false, 91 + toma), sinGraves = alto(sr, 4200);
      return (i) => sinGraves(aire()) * seApaga(i / sr, 0.012);
    },
  },
};

/** El peine sobre el metal rayado: ruido que se prende y se apaga con cada raya. */
function raspa(sr: number, dura: number, rayas: number, semilla: number): (i: number) => number {
  const aire = registro(sr, 23000, false, semilla), sinGraves = alto(sr, 2300);
  return (i) => {
    const t = i / sr;
    return sinGraves(aire()) * (0.35 + 0.65 * (cuadrada(rayas * t) > 0 ? 1 : 0)) * Math.min(1, t / (dura * 0.22)) * Math.min(1, (dura - t) / (dura * 0.45));
  };
}

const armados = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
/** Lo que ya está calculado para este contexto. */
function guardado(ctx: BaseAudioContext, clave: string, arma: () => AudioBuffer): AudioBuffer {
  let mios = armados.get(ctx);
  if (!mios) armados.set(ctx, (mios = new Map()));
  let b = mios.get(clave);
  if (!b) mios.set(clave, (b = arma()));
  return b;
}

/** Un golpe ya calculado, con su punto más alto en 1. */
function golpeArmado(ctx: BaseAudioContext, cual: Percute, toma: number): AudioBuffer {
  return guardado(ctx, `${cual} ${toma}`, () => {
    const { dura, muestra } = GOLPES[cual], sr = ctx.sampleRate, n = Math.ceil(dura * sr), en = muestra(sr, toma), cola = Math.ceil(0.02 * sr), sale = new Float32Array(n), b = ctx.createBuffer(1, n, sr);
    let arriba = 1e-6;
    for (let i = 0; i < n; i++) arriba = Math.max(arriba, Math.abs((sale[i] = en(i) * Math.min(1, (n - 1 - i) / cola))));
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (sale[i] as number) / arriba;
    return b;
  });
}

/* ------------------------------------------------------------------- la mesa */

/**
 * Por dónde pasa todo antes de llegar al bus de la música. El fondo (arpegio y bajo) baja un poco con cada bombo y vuelve enseguida: es
 * lo que hace que respire. Lo que canta lleva un eco a tiempo del otro lado. Y al final un filtro suave, que redondea lo más agudo.
 */
export interface Mesa {
  readonly arpegio: BiquadFilterNode;
  readonly cruza: StereoPannerNode;
  readonly fondo: GainNode;
  readonly canta: GainNode;
  readonly golpes: GainNode;
  readonly todo: GainNode;
}

/** Cuánto baja el fondo con un bombo entero (3 dB), y dónde empieza a redondear lo agudo. */
const RESPIRA = 0.3, SUAVE_HZ = 9500;

/** Cuánto suben los tambores de la banda al lado de las voces de la consola, y lo que canta para no quedar atrás de ellos. */
const CUEROS = 1.6, CANTA_CON_CUEROS = 1.14;

const mesas = new WeakMap<AudioNode, Mesa>();
/** Con `cueros`, los golpes son los de la banda: van más fuertes y sin el filtro, que es para los pulsos. */
export function mesaDe(b: Banda, semicorchea = 0.12, cueros = false): Mesa {
  const ya = mesas.get(b.bus);
  if (ya) return ya;
  const { ctx } = b, gan = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; }, lado = (v: number): StereoPannerNode => { const p = ctx.createStereoPanner(); p.pan.value = v; return p; };
  const todo = gan(1), fondo = gan(1), canta = gan(cueros ? CANTA_CON_CUEROS : 1), golpes = gan(cueros ? CUEROS : 1), arpegio = ctx.createBiquadFilter(), cruza = lado(0), suave = ctx.createBiquadFilter(), eco = ctx.createDelay(1.5), deNuevo = gan(0.3);
  arpegio.type = suave.type = "lowpass";
  arpegio.frequency.value = 2500;
  arpegio.Q.value = 0.9;
  suave.frequency.value = SUAVE_HZ;
  suave.Q.value = 0.5;
  // Tres semicorcheas: cae entre medio de los tiempos y llena los huecos de la melodía.
  eco.delayTime.value = Math.min(1.4, 3 * semicorchea);
  arpegio.connect(cruza).connect(fondo).connect(suave);
  canta.connect(lado(-0.14)).connect(suave);
  canta.connect(eco);
  eco.connect(gan(0.34)).connect(lado(0.62)).connect(suave);
  eco.connect(deNuevo).connect(eco);
  golpes.connect(cueros ? todo : suave);
  suave.connect(todo).connect(b.bus);
  const m = { arpegio, cruza, fondo, canta, golpes, todo };
  mesas.set(b.bus, m);
  return m;
}

/* ------------------------------------------------------------------ las voces */

/** Cuánto suena cada voz que canta. Sale de medir cada una sola (`scripts/audit-ritmos.mjs --estilo 8bits --mezcla`). */
const MEZCLA = { arpegio: 0.165, bajo: 0.235, tuba: 0.215, melodia: 0.24, segunda: 0.15, barrido: 0.18 } as const;
/** Un pulso más angosto suena menos: cada ancho del arpegio lleva lo suyo para quedar a la misma altura. */
const POR_ANCHO: Readonly<Record<number, number>> = { 0.5: 1, 0.25: 1.27, 0.125: 2.1 };

function percutir(b: Banda, g: Consola, t: number): void {
  const { ctx } = b, m = mesaDe(b, g.dura), cual = g.de as Percute, { dura, suena, tomas } = GOLPES[cual], src = tag(ctx.createBufferSource()), vol = ctx.createGain();
  src.buffer = golpeArmado(ctx, cual, (g.toma ?? 0) % tomas);
  vol.gain.value = suena * (cual === "bombo" ? g.v : g.v * g.v);
  src.connect(vol);
  alBus({ ...b, bus: m.golpes }, vol, t + dura);
  src.start(t);
  if (cual === "bombo" || cual === "cajon-grave") hacerleLugar(m, g.v, t);
}

/** El fondo le hace lugar al bombo: baja con el golpe y vuelve en una décima. */
export function hacerleLugar(m: Mesa, v: number, t: number): void {
  m.fondo.gain.setTargetAtTime(1 - RESPIRA * Math.min(1, v), t, 0.004);
  m.fondo.gain.setTargetAtTime(1, t + 0.06, 0.045);
}

/** Un pulso de arpegio: una sola voz que cambia de nota sin cortarse, como en la consola. Dos nodos, toque las notas que toque. */
function arpegiar(b: Banda, g: Consola, t: number): void {
  const { ctx } = b, m = mesaDe(b, g.dura), o = tag(ctx.createOscillator()), vol = ctx.createGain(), dur = g.dur ?? 0.1, notas = g.notas ?? [], fin = t + dur;
  o.setPeriodicWave(onda(ctx, (g.onda ?? 0.25) as Onda));
  vol.gain.setValueAtTime(0, t);
  notas.forEach(([en, semis, v], i) => {
    o.frequency.setValueAtTime(hzDeSemitono(semis), t + en);
    // Sin fuerza solo cambia de altura: es la mano que pasa por las otras cuerdas.
    if (v <= 0) return;
    const sigue = notas.slice(i + 1).find((x) => x[2] > 0)?.[0] ?? dur, arriba = MEZCLA.arpegio * (POR_ANCHO[g.onda ?? 0.25] ?? 1) * g.v * v;
    vol.gain.setTargetAtTime(arriba, t + en, 0.0012);
    vol.gain.setTargetAtTime(arriba * 0.3, t + en + 0.012, Math.max(0.02, (sigue - en) * 0.5));
  });
  vol.gain.setTargetAtTime(0, fin - 0.005, 0.0015);
  // El filtro se va abriendo con la tensión.
  m.arpegio.frequency.setTargetAtTime(1900 + 6000 * (g.abre ?? 1), t, 0.08);
  // Y va de un lado al otro con el pulso.
  m.cruza.pan.setTargetAtTime(g.lado ?? 0, t, 0.03);
  o.connect(vol);
  alBus({ ...b, bus: m.arpegio }, vol, fin + 0.01);
  o.start(t);
  o.stop(fin + 0.01);
}

/** El bajo: el triángulo de 4 bits hace la nota, y un pulso una octava arriba, con un filtro que ondula, es lo que se oye en un parlante chico. */
function bajar(b: Banda, g: Consola, t: number): void {
  const { ctx } = b, m = mesaDe(b, g.dura), f0 = hzDeSemitono(g.notas?.[0]?.[1] ?? -36), dur = Math.max(0.07, g.dur ?? 0.2), fin = t + dur, tuba = g.de === "tuba", v = (tuba ? MEZCLA.tuba : MEZCLA.bajo) * g.v;
  const env = ctx.createGain(), filtro = ctx.createBiquadFilter(), arriba = ctx.createGain(), abajo = ctx.createGain(), hondo = tag(ctx.createOscillator()), pulso = tag(ctx.createOscillator());
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(v, t + 0.004);
  env.gain.setTargetAtTime(v * (tuba ? 0.55 : 0.72), t + 0.02, tuba ? 0.07 : 0.12);
  env.gain.setTargetAtTime(0, fin - 0.01, 0.008);
  hondo.setPeriodicWave(onda(ctx, "triangulo"));
  pulso.setPeriodicWave(onda(ctx, tuba ? 0.5 : 0.25));
  // La tuba ya viene una octava arriba: su pulso va en la misma nota.
  hondo.frequency.value = f0;
  pulso.frequency.value = tuba ? f0 : 2 * f0;
  const lleno = tuba ? 0.6 : 1.1, vacio = tuba ? 0.5 : 0.36;
  arriba.gain.setValueAtTime(lleno, t);
  abajo.gain.value = tuba ? 0.8 : 0.62;
  filtro.type = "lowpass";
  filtro.Q.value = 3.5;
  const abierto = 900 + 2900 * (g.abre ?? 0.5), cerrado = 125, ondea = g.ondas ?? 1, cada = dur / ondea;
  filtro.frequency.setValueAtTime(abierto, t);
  for (let i = 0; i < ondea; i++) {
    // Se abre y se cierra: el filtro y el volumen van juntos.
    const cierra = t + (i + 0.35) * cada, tau = Math.min(0.05, cada * 0.2);
    if (i) {
      filtro.frequency.setTargetAtTime(abierto, t + i * cada, 0.012);
      arriba.gain.setTargetAtTime(lleno, t + i * cada, 0.012);
    }
    filtro.frequency.setTargetAtTime(cerrado, cierra, tau);
    arriba.gain.setTargetAtTime(vacio, cierra, tau);
  }
  hondo.connect(abajo).connect(env);
  pulso.connect(filtro).connect(arriba).connect(env);
  alBus({ ...b, bus: m.fondo }, env, fin + 0.05);
  for (const o of [hondo, pulso]) {
    o.start(t);
    o.stop(fin + 0.05);
  }
}

/** Cómo entra y se sostiene una nota según quién la cantaba: la caña sopla, el metal pega, la cuerda se apaga y la voz llega desde abajo. */
const ARTICULA: Readonly<Record<VozDeMelodia, { entra: number; queda: number; tau: number; tiembla: number; desde: number }>> = {
  cana: { entra: 0.009, queda: 0.8, tau: 0.16, tiembla: 16, desde: 0 },
  metal: { entra: 0.004, queda: 0.66, tau: 0.09, tiembla: 13, desde: 0 },
  punteo: { entra: 0.002, queda: 0.3, tau: 0.13, tiembla: 9, desde: 0 },
  canto: { entra: 0.016, queda: 0.86, tau: 0.2, tiembla: 24, desde: -90 },
};

/** El temblor de una nota larga: la consola le corregía la altura sesenta veces por segundo. Entra de a poco. */
export const temblor = (dur: number, cuanto: number): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: Math.max(2, Math.ceil(dur * 60)) }, (_, i) => cuanto * Math.min(1, i / 16) * Math.sin((2 * Math.PI * 5.7 * i) / 60));

/** Una nota que canta: un pulso y su volumen, nada más. El eco lo pone la mesa. */
function cantar(b: Banda, g: Consola, t: number): void {
  const { ctx } = b, m = mesaDe(b, g.dura), segunda = g.de === "segunda", a = ARTICULA[g.como ?? "metal"], semis = g.notas?.[0]?.[1] ?? 0, f0 = hzDeSemitono(semis), dur = Math.max(0.07, g.dur ?? 0.2), fin = t + dur;
  // Lo más agudo va más bajo: al oído le pesa más.
  const v = (segunda ? MEZCLA.segunda : MEZCLA.melodia) * g.v * Math.min(1, Math.pow(760 / f0, 0.6)), o = tag(ctx.createOscillator()), vol = ctx.createGain();
  o.setPeriodicWave(onda(ctx, segunda ? 0.125 : 0.25));
  o.frequency.value = f0;
  const corrida = g.corrida ?? 0, TARDE = 0.15;
  if (a.desde) {
    o.detune.setValueAtTime(corrida + a.desde, t);
    o.detune.linearRampToValueAtTime(corrida, t + 0.045);
  } else o.detune.setValueAtTime(corrida, t);
  // Con varias notas las hace turnarse, treinta por segundo: así daban un acorde con una sola voz.
  const varias = g.notas ?? [];
  if (varias.length > 1) for (let i = 1; i / 30 < dur; i++) o.frequency.setValueAtTime(hzDeSemitono(varias[i % varias.length]?.[1] ?? semis), t + i / 30);
  else if (dur > TARDE + 0.12) o.detune.setValueCurveAtTime(temblor(dur - TARDE, a.tiembla).map((x) => x + corrida), t + TARDE, dur - TARDE);
  vol.gain.setValueAtTime(0, t);
  vol.gain.linearRampToValueAtTime(v, t + a.entra);
  vol.gain.setTargetAtTime(v * a.queda, t + a.entra, a.tau);
  vol.gain.setTargetAtTime(0, fin, 0.012);
  o.connect(vol);
  alBus({ ...b, bus: m.canta }, vol, fin + 0.08);
  o.start(t);
  o.stop(fin + 0.08);
}

/** La subida: ruido que se va aclarando y, abajo, un pulso que trepa una octava. */
function barrer(b: Banda, g: Consola, t: number): void {
  const { ctx } = b, m = mesaDe(b, g.dura), dur = g.dur ?? 1, fin = t + dur, src = tag(ctx.createBufferSource()), filtro = ctx.createBiquadFilter(), vol = ctx.createGain();
  src.buffer = guardado(ctx, "ruido", () => {
    const n = Math.ceil(1.2 * ctx.sampleRate), x = ctx.createBuffer(1, n, ctx.sampleRate), d = x.getChannelData(0), en = registro(ctx.sampleRate, 17000, false, 1234);
    for (let i = 0; i < n; i++) d[i] = en();
    return x;
  });
  src.loop = true;
  filtro.type = "bandpass";
  filtro.Q.value = 1.4;
  filtro.frequency.setValueAtTime(320, t);
  filtro.frequency.exponentialRampToValueAtTime(5200, fin);
  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(MEZCLA.barrido * g.v, fin);
  src.connect(filtro).connect(vol);
  alBus({ ...b, bus: m.golpes }, vol, fin + 0.02);
  src.start(t);
  src.stop(fin + 0.02);
  const o = tag(ctx.createOscillator()), sube = ctx.createGain();
  o.setPeriodicWave(onda(ctx, 0.25));
  o.frequency.setValueAtTime(hzDeSemitono(-24), t);
  o.frequency.exponentialRampToValueAtTime(hzDeSemitono(-12), fin);
  sube.gain.setValueAtTime(0.0001, t);
  sube.gain.exponentialRampToValueAtTime(0.075 * g.v, fin);
  o.connect(sube);
  alBus({ ...b, bus: m.fondo }, sube, fin + 0.02);
  o.start(t);
  o.stop(fin + 0.02);
}

/** Toca un golpe de la consola. Lo que no es suyo no lo toca. */
export function tocarEn8Bits(b: Banda, g: Golpe, t: number): void {
  // Los últimos segundos de un juego son un bombo solo, y lo pide el secuenciador.
  if (g.k === "percusion" && g.de === "bombo") return percutir(b, { k: "consola", de: "bombo", t: 0, v: g.v, dura: 0.12, toma: g.lugar ?? 0 }, t);
  if (g.k !== "consola") return;
  if (g.de === "arpegio") arpegiar(b, g, t);
  else if (g.de === "bajo" || g.de === "tuba") bajar(b, g, t);
  else if (g.de === "melodia" || g.de === "segunda") cantar(b, g, t);
  else if (g.de === "barrido") barrer(b, g, t);
  else if (g.de === "corte") {
    // El silencio de antes del golpe es de verdad: se cierra también el eco. Y se abre solo, pase lo que pase después.
    const { gain } = mesaDe(b, g.dura).todo;
    gain.setTargetAtTime(0, t, 0.005);
    gain.setTargetAtTime(1, t + (g.dur ?? 0), 0.001);
  } else percutir(b, g, t);
}

/* ----------------------------------------------------------- lo que toca cada ritmo */

interface Estilo {
  /** Qué cuerda del acorde toca el arpegio, de 0 (la más grave) a 4. Un compás: su largo es su división. */
  readonly arpegio: string;
  readonly onda: 0.125 | 0.25 | 0.5;
  /** Los acentos del arpegio donde la tabla no trae rasgueo, o lo trae de adorno, escritos como una fila. */
  readonly acento?: string;
  /** Cuántos grados baja la melodía. Las que eran de caña van una octava abajo: en un pulso, tan arriba, chillan. */
  readonly baja?: number;
  /** La segunda voz: a cuántos grados de la primera, y cuántas centésimas de semitono corrida cuando van juntas. */
  readonly segunda: { readonly grados: number; readonly corrida: number };
  /** Lo que la consola le suma a la tabla. */
  readonly filas?: readonly (Omit<Fila, "voz"> & { readonly voz: Fila["voz"] | "plato" })[];
  /** Cuánto se sube para sonar tan fuerte como el ritmo de siempre: -18 LUFS. */
  readonly trim: number;
}

export const ESTILOS: Readonly<Record<RitmoId, Estilo>> = {
  caporal: { arpegio: "143424143423", onda: 0.25, segunda: { grados: -2, corrida: 0 }, trim: 1.32 },
  taquirari: { arpegio: "13241324", onda: 0.125, baja: 5, segunda: { grados: 5, corrida: 0 }, filas: [{ voz: "redoble", desde: 0.3, compases: ["....7..."] }, { voz: "plato", desde: 0.5, compases: ["..8...8."] }], trim: 1.42 },
  // Una sola nota que insiste, pesada, y el acento en cada paso de la marcha.
  morenada: { arpegio: "11311412", onda: 0.5, acento: "9...8.6.", segunda: { grados: -2, corrida: 0 }, filas: [{ voz: "plato", desde: 0.5, compases: [".7.7.7.7"] }], trim: 1.38 },
  kullawada: { arpegio: "13432434", onda: 0.125, baja: 5, segunda: { grados: 5, corrida: 0 }, filas: [{ voz: "redoble", desde: 0.3, compases: ["....7..."] }, { voz: "plato", desde: 0.5, compases: ["..8...8."] }], trim: 1.41 },
  // De a cuatro: tres por cuatro, contra el aro que va en seis por ocho.
  cueca: { arpegio: "134324341432", onda: 0.25, segunda: { grados: 0, corrida: 9 }, trim: 1.75 },
  // En tresillos, como el coro, sobre los tambores que van en dos. No tiene rasgueo: los acentos son los del coro.
  saya: { arpegio: "142434142432", onda: 0.5, acento: "97..8.", segunda: { grados: -2, corrida: 0 }, filas: [
    // La tabla no trae bajo: acá dobla al tambor mayor, golpe por golpe.
    { voz: "bajo", desde: 0.2, compases: ["8...9...", "8...9...", "8...8.7.", "8.7.9..."], notas: ["r...q...", "r...q...", "r...q.r.", "r.r.q..."] },
    { voz: "redoble", desde: 0.5, compases: ["....7..."] },
  ], trim: 1.23 },
  cumbia: { arpegio: "12431243", onda: 0.125, segunda: { grados: 0, corrida: 9 }, filas: [{ voz: "redoble", desde: 0.5, compases: ["....7..."] }], trim: 1.54 },
  marinera: { arpegio: "123432123434", onda: 0.25, segunda: { grados: 0, corrida: 9 }, filas: [{ voz: "plato", desde: 0.62, compases: [".7.7.7"] }], trim: 1.68 },
};

/** Desde qué tensión entra cada capa: primero el bombo y el arpegio, después el bajo, la melodía, la segunda voz y los adornos. */
export const ENTRA = { bajo: 0.2, caja: 0.2, melodia: 0.3, segunda: 0.5, dobla: 0.5, brinca: 0.62, respira: 0.62, todo: 0.8, subida: 0.97 } as const;

/** Cuánto dura el silencio de antes del golpe, en segundos. */
const SILENCIO = 0.4;

type VozDeRow = Fila["voz"] | "plato" | "semillas";

/** Lo que se calla en los dos compases en que respira. */
const DESCANSA: ReadonlySet<string> = new Set(["bombo", "redoble", "cajon-grave", "platillo", "palmas"]);

const nota = (raiz: number, cual: string | undefined): number => (cual === "o" ? raiz + 12 : cual === "q" ? (enLaEscala(raiz + 7) ? raiz + 7 : raiz + 12) : raiz);

/** Los acentos del rasgueo en cada nota del arpegio: cuánto, y si la mano baja o sube. */
function acentos(r: Ritmo, e: Estilo, compas: number): { v: number; sube: boolean }[] {
  const n = e.arpegio.length, sale = Array.from({ length: n }, () => ({ v: 0, sube: false }));
  const filas: (readonly [string, boolean])[] = e.acento ? [[e.acento, false]] : r.filas.filter((f) => /^rasgueo/.test(f.voz)).map((f) => [f.compases[compas % f.compases.length] as string, f.voz === "rasgueo-sube"]);
  for (const [fila, sube] of filas) for (let i = 0; i < fila.length; i++) {
    const v = fuerza(fila[i]), donde = Math.round((i * n) / fila.length);
    if (v > (sale[donde]?.v ?? 1)) sale[donde] = { v, sube };
  }
  return sale;
}

/**
 * Lo que toca un ritmo en 8 bits en una ronda: los mismos acordes y la misma melodía que `deLaRonda`, con otra banda. Con `cueros`, los
 * golpes van con los tambores de la banda (`instrumentos.ts`), en el mismo lugar de la partitura y con sus variantes.
 */
export function arregloEn8Bits(r: Ritmo, semilla: number, cueros = false): MusicaDeLaRonda {
  const { vuelta, notas } = componer(r, semilla), { compas: P, pulso } = COMPASES[r.compas], forma = vuelta.length * P, m = r.melodia, e = ESTILOS[r.id], filas = [...r.filas.filter((f) => !/^rasgueo/.test(f.voz)), ...(e.filas ?? [])].map((f) => ({ f, lugar: lugaresDe(f) })), deFondo = r.filas.some((f) => f.voz === "cascabel") ? "cascabel" : "semillas";
  const porPaso = new Map<number, NotaDeMelodia[]>();
  for (const n of notas) porPaso.set(Math.floor(n.en), [...(porPaso.get(Math.floor(n.en)) ?? []), n]);
  const desdeDe = (f: { voz: string; desde?: number }): number => Math.max(f.desde ?? 0, f.voz === "bajo" || f.voz === "tuba" ? ENTRA.bajo : f.voz === "redoble" ? ENTRA.caja : 0);

  const paso = ({ nivel, paso: van, dura, raiz, cuerdas, gracia }: PasoDeLaBanda): Golpe[] => {
    const sale: Golpe[] = [], en = van % P, compas = Math.floor(van / P), enFrase = compas % FRASE, cierra = enFrase === FRASE - 1, liviano = gracia >= 0.5;
    // Con los cueros, todo cae con el mazo del bombo, que tarda unos milisegundos en llegar al parche.
    const suena = (de: VozDeConsola, t: number, v: number, mas: Partial<Consola> = {}): void => void sale.push({ k: "consola", de, t: cueros && de !== "corte" ? t + 0.006 : t, v, dura, ...mas });
    /** Un golpe con los tambores de la banda: la mano que le toca por el lugar que ocupa. */
    const cuero = (de: Exclude<VozDeRow, "plato">, t: number, v: number, lugar: number, rebota = false): void =>
      void sale.push(de === "palmas" ? { k: "palmas", t: t + tarda(de, lugar), v: v * 3 } : { k: "percusion", de: de as TimbreDePercusion, t: t + tarda(de, lugar), v, lugar, ...(rebota ? { rebota } : {}) });
    // La subida son los dos últimos compases de cada cuatro, y el segundo termina en silencio.
    const sube = nivel >= ENTRA.subida && compas % 4 > 1, ultimo = sube && compas % 4 === 3, falta = (P - en) * dura - SILENCIO;
    if (ultimo && falta <= 0) return sale;
    if (ultimo && en === 0) suena("corte", falta, 1, { dur: SILENCIO });
    if (sube && !ultimo && en === 0) suena("barrido", 0, 1, { dur: 2 * P * dura - SILENCIO });
    // Cada ocho compases el bombo y la caja descansan dos, y al volver pegan más.
    const respira = nivel >= ENTRA.respira && nivel < ENTRA.todo && (enFrase === 4 || enFrase === 5);

    for (const { f, lugar } of filas) {
      if (nivel < desdeDe(f) || (f.adorno && liviano) || (respira && DESCANSA.has(f.voz))) continue;
      const cual = compas % f.compases.length, fila = cierra && f.cierre ? f.cierre : (f.compases[cual] as string), celda = P / fila.length, grave = f.voz === "bajo" || f.voz === "tuba";
      // En el último compás queda solo el redoble: sin graves, el golpe que viene pesa el doble.
      if (ultimo && (grave || DESCANSA.has(f.voz)) && !(f.voz === "bombo" && en === 0)) continue;
      if (sube && f.voz === "redoble") continue;
      for (let i = Math.ceil(en / celda - 1e-9); i * celda < en + 1 - 1e-9; i++) {
        const v = fuerza(fila[i]), t = (i * celda - en) * dura;
        if (!v) continue;
        if (grave) {
          const calla = fila.slice(i + 1).search(/[^.]/), largo = (calla < 0 ? fila.length - i : calla + 1) * celda, tuba = f.voz === "tuba";
          // El bajo ondula: una vez por nota al principio y, desde la segunda voz, dos veces por pulso en una mitad del compás y tres en la otra. Con todo, el doble.
          const ondas = tuba || nivel < ENTRA.segunda ? 1 : Math.max(1, Math.round((largo / pulso) * (i * celda < P / 2 ? 2 : 3) * (nivel < ENTRA.todo ? 1 : 2)));
          suena(tuba ? "tuba" : "bajo", t, v, { dur: tuba ? largo * dura * 0.62 : largo * dura - Math.min(0.035, dura * 0.3), notas: [[0, nota(raiz, f.notas?.[cual % f.notas.length]?.[i]) + (tuba ? 12 : 0), 1]], abre: nivel, ondas });
        } else if (cueros) {
          // Donde la consola lleva su plato, la banda ya tiene las semillas.
          if (f.voz !== "plato") cuero(f.voz as Exclude<VozDeRow, "plato">, t, v, lugar(compas, i), esRedoble(f, fila, i));
        } else {
          const voz: VozDeConsola = f.voz === "redoble" ? (v >= 0.5 ? "caja" : "caja-suave") : (f.voz as VozDeConsola);
          // Los mismos golpes, nunca idénticos: cambia la toma y un poco la fuerza.
          const toma = (3 * compas + 2 * i + Math.floor(en / pulso)) % 6;
          // El bombo que cae junto con el cajón lo refuerza: los dos enteros retumban.
          const junto = f.voz === "bombo" && sale.some((g) => g.k === "consola" && g.de === "cajon-grave" && g.t === t) ? 0.6 : 1;
          suena(voz, t, Math.min(1, v * (f.voz === "redoble" ? 1.25 : 1)) * junto * (1 - 0.05 * ((toma * 2) % 3)), { toma });
        }
      }
    }

    // Un platillo marca cada entrada, y un repique corto trae de vuelta el bombo.
    if (en === 0 && nivel >= ENTRA.segunda && !sube && (enFrase === 0 || (enFrase === 6 && nivel >= ENTRA.respira && nivel < ENTRA.todo)) && !sale.some((g) => (g.k === "consola" || g.k === "percusion") && g.de === "platillo")) {
      if (cueros) cuero("platillo", 0, 0.8, compas);
      else suena("platillo", 0, 0.8);
    }
    if (respira && enFrase === 5 && en >= P - 4) {
      const v = 0.5 + 0.11 * (en - P + 4);
      if (cueros) cuero("redoble", 0, v, en);
      else suena(en < P - 2 ? "caja-suave" : "caja", 0, v, { toma: en % 6 });
    }
    if (cueros) {
      // El pulso de semillas o de cascabeles que la banda no suelta nunca.
      const llena = nivel >= SE_LLENA && !liviano, v = fuerza(PULSO[r.compas][llena ? "lleno" : "suelto"][en]), lugar = llena ? van : van / 2;
      if (v) cuero(deFondo, 0, v, lugar);
    }

    // El arpegio, un pulso por vez. No para nunca.
    if (en % pulso === 0) {
      const n = e.arpegio.length, porPulso = (n * pulso) / P, cada = (pulso * dura) / porPulso, desde = (en / pulso) * porPulso, acento = acentos(r, e, compas), dobla = !liviano && n <= P && P === 8 && nivel >= ENTRA.dobla, brinca = !liviano && !dobla && nivel >= ENTRA.brinca, suyas: [number, number, number][] = [];
      const cuerda = (k: number): number => (cuerdas[Math.max(0, Math.min(4, k))] as number) - 12 + (ultimo ? 12 : 0);
      for (let i = 0; i < porPulso; i++) {
        const k = Number(e.arpegio[desde + i]), a = acento[desde + i] as { v: number; sube: boolean }, t = i * cada, v = 0.5 + 0.5 * a.v, roza = Math.min(0.018, cada / 5);
        const alta = brinca && i % 2 === 1 ? 12 : 0;
        // Un acento entra rasgueado: pasa rápido por dos cuerdas antes de quedarse en la suya.
        if (a.v >= 0.5 && !alta) for (let j = 0; j < 3; j++) suyas.push([t + j * roza, cuerda(k + (a.sube ? 2 - j : j - 2)), j ? 0 : v]);
        else suyas.push([t, cuerda(k) + alta, alta ? v * 0.7 : v]);
        // Con más tensión va el doble de rápido: la misma nota, una octava arriba y más suave.
        if (dobla) suyas.push([t + cada / 2, cuerda(k) + 12, v * 0.5]);
      }
      // Mientras nadie canta es lo que se escucha: va más fuerte, y le deja el lugar a la melodía cuando entra.
      suena("arpegio", 0, nivel < ENTRA.melodia ? 1.5 : respira ? 1.25 : 1, { dur: pulso * dura, notas: suyas, onda: e.onda, abre: nivel, lado: en < P / 2 ? -0.4 : 0.4 });
    }

    if (nivel >= Math.max(ENTRA.melodia, m.desde)) for (const n of porPaso.get(van % forma) ?? []) {
      const t = (n.en - (van % forma)) * dura, dur = n.dura * dura * 0.9, grado = n.grado - (e.baja ?? 0);
      suena("melodia", t, 1, { dur, notas: [[0, semitonosDeGrado(grado), 1]], como: m.voz });
      if (m.segunda && nivel >= Math.max(ENTRA.segunda, m.segunda.desde) && !liviano) {
        // En las notas largas la segunda voz hace el acorde, y en las demás acompaña a la primera.
        const larga = n.dura >= 5, suyas = larga ? cuerdas.slice(1, 4) : [semitonosDeGrado(grado + e.segunda.grados)];
        suena("segunda", t, larga ? 0.85 : 1, { dur, notas: suyas.map((x) => [0, x, 1] as const), corrida: larga ? 0 : e.segunda.corrida, como: m.voz });
      }
    }

    // El redoble de la subida: corcheas en la primera mitad, después semicorcheas y al final el doble. Cada golpe un poco más fuerte.
    if (sube) {
      const vanDos = (ultimo ? P : 0) + en, cuanto = (vanDos * dura) / (2 * P * dura - SILENCIO), golpes = cuanto < 0.5 ? (en % 2 === 0 ? [0] : []) : cuanto < 0.78 ? [0] : [0, dura / 2];
      for (const t of golpes) if (ultimo && t >= falta) continue;
      else if (cueros) cuero("redoble", t, 0.34 + 0.34 * cuanto, 2 * vanDos + (t ? 1 : 0));
      else suena(cuanto > 0.4 || en % pulso === 0 ? "caja" : "caja-suave", t, 0.5 + 0.42 * cuanto + (t ? -0.08 : 0), { toma: (vanDos + (t ? 1 : 0)) % 6 });
    }
    return sale;
  };
  return { vuelta, paso };
}

/** El golpe de quien gana: todo junto en el uno, un acorde que cae en arpegio y la nota de abajo, que se queda. */
export function rematarEn8Bits(b: Banda, t: number, percute?: (de: "bombo" | "redoble" | "platillo", en: number, v: number, lugar: number) => void): void {
  const dura = 0.075, g = (de: VozDeConsola, en: number, v: number, mas: Partial<Consola> = {}): void => tocarEn8Bits(b, { k: "consola", de, t: 0, v, dura, ...mas }, t + en);
  // Más fuerte que la música: el techo del bus cuida el pico. Los tambores de la banda pegan más seco, y con menos ya llegan.
  const { gain } = mesaDe(b, dura).todo;
  gain.cancelScheduledValues(t);
  gain.setValueAtTime(percute ? 1.4 : 1.7, t);
  const pega = percute ?? ((de, en, v, toma) => g(de === "redoble" ? "caja" : de, en, v, { toma }));
  pega("bombo", 0, 1.15, 0);
  pega("redoble", 0, 1, 0);
  pega("platillo", 0, 1.35, 0);
  g("bajo", 0, 1.1, { dur: 2.1, notas: [[0, -36, 1]], abre: 0.9, ondas: 7 });
  // Cae tres octavas por las notas de la menor y se queda abajo, cada vez más suave.
  const cae = [12, 7, 3, 0, -5, -9, -12, -17, -12, -9, -5, -9, -12, -17, -12, -9, -12, -17, -21, -24];
  cae.forEach((semis, i) => g("melodia", i * dura, 1.3 * Math.pow(0.93, i), { dur: dura * 0.95, notas: [[0, semis, 1]], como: "punteo" }));
  g("segunda", 0, 1, { dur: 1.9, notas: [[0, 0, 1]], como: "metal" });
  g("segunda", 0.01, 0.9, { dur: 1.9, notas: [[0, -5, 1]], como: "metal" });
  pega("bombo", 8 * dura, 0.55, 1);
  pega("bombo", 12 * dura, 0.4, 2);
  // Se apaga solo: lo que viene después es de quien ganó.
  gain.setTargetAtTime(0, t + 0.85, 0.32);
}

/** Cuánto se sube cada ritmo en 8 bits cuando suena solo, como en la página de escucha. */
export const TRIM_8_BITS = Object.fromEntries(Object.entries(ESTILOS).map(([k, x]) => [k, x.trim])) as Readonly<Record<RitmoId, number>>;

/** El arreglo de un ritmo en 8 bits, listo para el secuenciador, con su propio golpe final. */
export function perfilEn8Bits(r: Ritmo): PerfilMusica {
  return { ...perfilDeRitmo(r), trim: ESTILOS[r.id].trim * EN_UN_JUEGO, deLaRonda: (semilla) => arregloEn8Bits(r, semilla), percusion: tocarEn8Bits, mesa: (b) => b, remate: (b, t) => rematarEn8Bits(b, t) };
}
