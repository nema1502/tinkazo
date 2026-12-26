import { alBus, tag, type Banda } from "../music";
import { hzDeSemitono, type Canto, type Golpe, type Metal, type Percusion, type TimbreDePercusion } from "../sonidos/carrera";

/**
 * Los instrumentos que le faltaban a la banda para los ocho ritmos: la matraca, los cascabeles, la güira, el cajón, el
 * redoblante, el platillo de banda, el aro, el tambor de mano, los metales y el canto.
 *
 * No hay ningún archivo de audio. Cada golpe de percusión se calcula una sola vez por contexto, muestra por muestra, con senos
 * que se apagan y ruido sembrado, y queda en la memoria: tocarlo cuesta dos nodos, muy poco para un celular. Los metales son dos
 * sierras con un filtro que se abre, como se abre el sonido de una trompeta cuando sopla más fuerte.
 */

/** Cuánto dura cada timbre, en segundos, y cuánto suena un golpe entero. */
const TIMBRES: Readonly<Record<TimbreDePercusion, { dura: number; suena: number; sala: number; muestra: (sr: number) => (i: number) => number }>> = {
  // Lengüeta de madera contra una rueda con dientes: siete golpecitos secos cada vez más juntos.
  matraca: {
    dura: 0.17, suena: 0.42, sala: 0.12,
    muestra: (sr) => {
      const azar = ruido(1), dientes = [0, 0.021, 0.041, 0.06, 0.078, 0.095, 0.111].map((t) => ({ t, v: 0.7 + 0.3 * Math.abs(azar()) }));
      return (i) => dientes.reduce((s, d) => { const t = i / sr - d.t; return t < 0 ? s : s + d.v * Math.exp(-t / 0.0065) * (seno(1050, t) + 0.8 * seno(1720, t) + 0.55 * seno(2650, t)); }, 0) + 0.12 * azar() * Math.exp(-i / sr / 0.05);
    },
  },
  // Un puñado de bolitas: muchos golpecitos agudos que no caen juntos.
  cascabel: {
    dura: 0.24, suena: 0.26, sala: 0.2,
    muestra: (sr) => {
      const azar = ruido(2), tonos = [3350, 4180, 4930, 5870, 6640, 7450];
      const bolitas = Array.from({ length: 14 }, (_, k) => ({ t: 0.004 * k + 0.004 * Math.abs(azar()), f: tonos[k % tonos.length]! * (1 + 0.02 * azar()), v: (0.5 + 0.5 * Math.abs(azar())) * (k < 5 ? 1 : 0.6) }));
      return (i) => bolitas.reduce((s, b) => { const t = i / sr - b.t; return t < 0 ? s : s + b.v * Math.exp(-t / 0.032) * seno(b.f, t); }, 0);
    },
  },
  guira: { dura: 0.085, suena: 0.5, sala: 0.05, muestra: (sr) => raspa(sr, 0.085, 3, 230) },
  "guira-larga": { dura: 0.2, suena: 0.4, sala: 0.05, muestra: (sr) => raspa(sr, 0.2, 4, 190) },
  "cajon-grave": {
    dura: 0.3, suena: 0.52, sala: 0.08,
    muestra: (sr) => {
      const azar = ruido(5), sordo = bajo(sr, 420), grave = cae(sr, 118, 70, 0.05), cuerpo = cae(sr, 235, 170, 0.03);
      return (i) => { const t = i / sr; return grave() * Math.exp(-t / 0.085) + 0.6 * cuerpo() * Math.exp(-t / 0.04) + 1.1 * sordo(azar()) * Math.exp(-t / 0.03); };
    },
  },
  "cajon-agudo": {
    dura: 0.16, suena: 0.6, sala: 0.1,
    muestra: (sr) => {
      const azar = ruido(6), bordona = banda(sr, 2600, 0.8), tapa = cae(sr, 440, 330, 0.02);
      return (i) => { const t = i / sr; return 0.6 * tapa() * Math.exp(-t / 0.022) + 1.6 * bordona(azar()) * (Math.exp(-t / 0.018) + 0.35 * Math.exp(-t / 0.055)); };
    },
  },
  redoble: {
    dura: 0.2, suena: 0.4, sala: 0.1,
    muestra: (sr) => {
      const azar = ruido(7), bordona = banda(sr, 3100, 0.6), parche = cae(sr, 235, 185, 0.02);
      return (i) => { const t = i / sr; return 0.75 * parche() * Math.exp(-t / 0.035) + 1.7 * bordona(azar()) * Math.exp(-t / 0.052); };
    },
  },
  // Dos platillos de banda que se chocan y se apagan contra el pecho.
  platillo: {
    dura: 0.75, suena: 0.3, sala: 0.15,
    muestra: (sr) => {
      const azar = ruido(8), aire = banda(sr, 7200, 0.7), tonos = [2140, 2870, 3410, 4260, 5130, 5980, 6720, 7810].map((f) => ({ f: f * (1 + 0.01 * azar()), v: 0.5 + 0.5 * Math.abs(azar()) }));
      return (i) => { const t = i / sr, sube = Math.min(1, t / 0.002); return sube * (0.22 * tonos.reduce((s, x) => s + x.v * seno(x.f, t), 0) * Math.exp(-t / 0.17) + 1.5 * aire(azar()) * (0.6 * Math.exp(-t / 0.06) + 0.4 * Math.exp(-t / 0.22))); };
    },
  },
  aro: { dura: 0.07, suena: 0.75, sala: 0.12, muestra: (sr) => (i) => { const t = i / sr; return (seno(1240, t) + 0.7 * seno(1980, t) + 0.4 * seno(3260, t)) * Math.exp(-t / 0.011); } },
  // Un tambor de mano, entre el bombo y el redoblante: el que contesta en la saya y el llamador de la cumbia.
  tambor: {
    dura: 0.22, suena: 0.46, sala: 0.12,
    muestra: (sr) => {
      const azar = ruido(9), palma = banda(sr, 1500, 0.8), parche = cae(sr, 330, 262, 0.025), hondo = cae(sr, 520, 440, 0.02);
      return (i) => { const t = i / sr; return parche() * Math.exp(-t / 0.06) + 0.35 * hondo() * Math.exp(-t / 0.03) + 0.7 * palma(azar()) * Math.exp(-t / 0.012); };
    },
  },
};

const seno = (f: number, t: number): number => Math.sin(2 * Math.PI * f * t);

/** Ruido blanco sembrado, de -1 a 1. */
function ruido(semilla: number): () => number {
  let s = Math.imul(semilla, 0x9e3779b1) | 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s / 2147483648;
  };
}

/** Un seno que baja de `f0` a `f1`, con la caída que dice `tau`. */
function cae(sr: number, f0: number, f1: number, tau: number): () => number {
  let fase = 0, n = 0;
  return () => {
    fase += (2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-n++ / sr / tau))) / sr;
    return Math.sin(fase);
  };
}

/** Un filtro que deja pasar lo que está cerca de `f`. */
function banda(sr: number, f: number, q: number): (x: number) => number {
  const w = (2 * Math.PI * f) / sr, a = Math.sin(w) / (2 * q), n = 1 + a, c = (-2 * Math.cos(w)) / n, d = (1 - a) / n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (a / n) * (x - x2) - c * y1 - d * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
}

/** Un filtro que deja pasar lo que está por debajo de `f`. */
function bajo(sr: number, f: number): (x: number) => number {
  const k = 1 - Math.exp((-2 * Math.PI * f) / sr);
  let y = 0;
  return (x) => (y += k * (x - y));
}

/** El peine sobre el metal rayado: ruido agudo que sube y baja con cada raya. */
function raspa(sr: number, dura: number, semilla: number, rayas: number): (i: number) => number {
  const azar = ruido(semilla), arriba = banda(sr, 5200, 0.7), medio = banda(sr, 2900, 1.2);
  return (i) => {
    const t = i / sr, raya = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * rayas * t), 2), sube = Math.min(1, t / (dura * 0.25)), x = azar();
    return (arriba(x) + 0.6 * medio(x)) * (0.25 + 0.75 * raya) * sube * Math.min(1, (dura - t) / (dura * 0.4));
  };
}

const armados = new WeakMap<BaseAudioContext, Map<TimbreDePercusion, AudioBuffer>>();

/** El golpe de un timbre, ya calculado para este contexto, con su punto más alto en 1. */
function golpeArmado(ctx: BaseAudioContext, cual: TimbreDePercusion): AudioBuffer {
  let mios = armados.get(ctx);
  if (!mios) armados.set(ctx, (mios = new Map()));
  let b = mios.get(cual);
  if (!b) {
    const { dura, muestra } = TIMBRES[cual], n = Math.ceil(dura * ctx.sampleRate), sale = new Float32Array(n), en = muestra(ctx.sampleRate), cola = Math.ceil(0.01 * ctx.sampleRate);
    let alto = 1e-6;
    for (let i = 0; i < n; i++) alto = Math.max(alto, Math.abs((sale[i] = en(i) * Math.min(1, (n - 1 - i) / cola))));
    b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (sale[i] as number) / alto;
    mios.set(cual, b);
  }
  return b;
}

function percutir(b: Banda, g: Percusion, t: number): void {
  const { ctx } = b, { suena, sala } = TIMBRES[g.de], src = tag(ctx.createBufferSource()), vol = ctx.createGain(), eco = ctx.createGain();
  src.buffer = golpeArmado(ctx, g.de);
  vol.gain.value = suena * g.v * g.v;
  eco.gain.value = sala;
  src.connect(vol);
  const fin = t + TIMBRES[g.de].dura;
  alBus(b, vol, fin);
  // Lo que va a la sala sale del mismo golpe: se suelta con él.
  vol.connect(eco);
  alBus({ ...b, bus: b.wet }, eco, fin);
  src.start(t);
}

/** Una nota de metal: la fuerza no solo la hace más fuerte, también más brillante. */
function soplar(b: Banda, g: Metal, t: number): void {
  const { ctx } = b, f0 = hzDeSemitono(g.semis), grave = f0 < 220, dur = Math.max(0.08, g.dur), fin = t + dur, vol = 0.135 * g.v * (grave ? 1.3 : 1);
  const filtro = ctx.createBiquadFilter(), env = ctx.createGain(), lado = ctx.createStereoPanner(), abre = Math.min(7000, f0 * (grave ? 5 : 3.2) + 1500 * g.v);
  filtro.type = "lowpass";
  filtro.Q.value = 0.9;
  filtro.frequency.setValueAtTime(f0 * 1.2, t);
  filtro.frequency.linearRampToValueAtTime(abre, t + 0.045);
  filtro.frequency.exponentialRampToValueAtTime(abre * 0.62, t + 0.045 + Math.max(0.05, dur * 0.7));
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(vol, t + 0.022);
  env.gain.linearRampToValueAtTime(vol * 0.72, t + Math.max(0.03, dur * 0.6));
  env.gain.linearRampToValueAtTime(0.0001, fin + 0.03);
  lado.pan.value = g.pan;
  for (const corrida of [-3.5, 3.5]) {
    const o = tag(ctx.createOscillator());
    o.type = "sawtooth";
    // El labio busca la nota desde un poco abajo.
    o.frequency.setValueAtTime(f0 * 0.985, t);
    o.frequency.linearRampToValueAtTime(f0, t + 0.035);
    o.detune.value = corrida;
    o.connect(filtro);
    o.start(t);
    o.stop(fin + 0.05);
  }
  filtro.connect(env).connect(lado);
  alBus(b, lado, fin + 0.05, !grave);
}

/** Las tres resonancias de una boca que dice "a", en Hz, y cuánto suena cada una. */
const BOCA = [[820, 1], [1240, 0.55], [2850, 0.22]] as const;

/** Una nota cantada por un grupo: dos voces apenas distintas que llegan a la nota desde abajo y tiemblan un poco, pasadas por una boca. */
function cantarA(b: Banda, g: Canto, t: number): void {
  const { ctx } = b, f0 = hzDeSemitono(g.semis), dur = Math.max(0.12, g.dur), fin = t + dur, vol = 0.27 * g.v;
  const env = ctx.createGain(), lado = ctx.createStereoPanner(), tiembla = tag(ctx.createOscillator()), cuanto = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(vol, t + 0.05);
  env.gain.linearRampToValueAtTime(vol * 0.8, t + Math.max(0.06, dur * 0.7));
  env.gain.linearRampToValueAtTime(0.0001, fin + 0.06);
  lado.pan.value = g.pan;
  tiembla.frequency.value = 5.4;
  cuanto.gain.setValueAtTime(0, t);
  cuanto.gain.linearRampToValueAtTime(16, t + 0.25);
  tiembla.connect(cuanto);
  const bocas = BOCA.map(([hz, v]) => {
    const boca = ctx.createBiquadFilter(), sale = ctx.createGain();
    boca.type = "bandpass";
    boca.frequency.value = hz;
    boca.Q.value = 3.5;
    sale.gain.value = v;
    boca.connect(sale).connect(env);
    return boca;
  });
  for (const corrida of [-7, 7]) {
    const o = tag(ctx.createOscillator());
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f0 * 0.96, t);
    o.frequency.linearRampToValueAtTime(f0, t + 0.07);
    o.detune.value = corrida;
    cuanto.connect(o.detune);
    for (const boca of bocas) o.connect(boca);
    o.start(t);
    o.stop(fin + 0.08);
  }
  tiembla.start(t);
  tiembla.stop(fin + 0.08);
  env.connect(lado);
  alBus(b, lado, fin + 0.08, true);
}

/** Toca lo que la banda de siempre no conoce. */
export function tocarPercusion(b: Banda, g: Golpe, t: number): void {
  if (g.k === "percusion") percutir(b, g, t);
  else if (g.k === "metal") soplar(b, g, t);
  else if (g.k === "canto") cantarA(b, g, t);
}
