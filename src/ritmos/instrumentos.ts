import { alBus, tag, type Banda } from "../music";
import { hzDeSemitono, type Cama, type Canto, type Golpe, type Metal, type Percusion } from "../sonidos/carrera";
import { onda, queSuena, salaDeTambores, TIMBRES } from "./tambores";

/**
 * Los instrumentos que le faltaban a la banda para los ocho ritmos: la percusión entera, los metales, el canto y la cama.
 *
 * No hay ningún archivo de audio. Cada golpe de percusión se calcula una sola vez por contexto (`tambores.ts`) y queda en la memoria:
 * tocarlo cuesta cuatro nodos, muy poco para un celular. Los metales son dos sierras con un filtro que se abre, como se abre el sonido
 * de una trompeta cuando sopla más fuerte.
 *
 * Toda la percusión comparte una sala chica, y el bajo y las voces largas van por un camino aparte (`mesaDelRitmo`) que baja cada vez
 * que cae el bombo y vuelve enseguida: por eso el golpe se siente sin subirle el volumen.
 */

interface Memoria {
  readonly golpes: Map<string, AudioBuffer>;
  sala?: AudioBuffer;
}
const memorias = new WeakMap<BaseAudioContext, Memoria>();
const memoriaDe = (ctx: BaseAudioContext): Memoria => {
  let m = memorias.get(ctx);
  if (!m) memorias.set(ctx, (m = { golpes: new Map() }));
  return m;
};

/** El golpe de un timbre, ya calculado para este contexto. */
function golpeArmado(ctx: BaseAudioContext, de: Percusion["de"], capa: number, variante: number): AudioBuffer {
  const { golpes } = memoriaDe(ctx), cual = `${de} ${capa} ${variante}`;
  let b = golpes.get(cual);
  if (!b) {
    const { sr, muestras } = onda(de, ctx.sampleRate, capa, variante);
    b = ctx.createBuffer(1, muestras.length, sr);
    b.getChannelData(0).set(muestras);
    golpes.set(cual, b);
  }
  return b;
}

/** Los caminos de una banda: el de lo que le hace lugar al bombo, el de las palmas y la sala de la percusión. */
interface Mesa {
  readonly blanda: Banda;
  readonly manos: Banda;
  readonly sala: Banda;
  readonly lugar: AudioParam;
}
const mesas = new WeakMap<AudioNode, Mesa>();

function mesaDe(b: Banda): Mesa {
  let m = mesas.get(b.bus);
  if (!m) {
    const { ctx } = b, memoria = memoriaDe(ctx), blanda = ctx.createGain(), manos = ctx.createGain(), entra = ctx.createGain(), cuarto = ctx.createConvolver(), alCuarto = ctx.createGain();
    if (!memoria.sala) {
      const canales = ([0, 1] as const).map((c) => salaDeTambores(ctx.sampleRate, c));
      memoria.sala = ctx.createBuffer(2, canales[0]!.length, ctx.sampleRate);
      canales.forEach((c, i) => memoria.sala!.getChannelData(i).set(c));
    }
    // Ya viene con su energía en 1: el navegador no la vuelve a ajustar.
    cuarto.normalize = false;
    cuarto.buffer = memoria.sala;
    alCuarto.gain.value = 0.3;
    entra.connect(cuarto).connect(b.bus);
    manos.connect(b.bus);
    manos.connect(alCuarto).connect(entra);
    blanda.gain.value = 1;
    blanda.connect(b.bus);
    m = { blanda: { ...b, bus: blanda }, manos: { ...b, bus: manos }, sala: { ...b, bus: entra }, lugar: blanda.gain };
    mesas.set(b.bus, m);
  }
  return m;
}

/** Por dónde sale cada golpe de un ritmo. */
export function mesaDelRitmo(b: Banda, g: Golpe): Banda {
  if (g.k === "percusion") return b;
  const m = mesaDe(b);
  return g.k === "palmas" ? m.manos : g.k === "bajo" || g.k === "zampona" || g.k === "metal" || g.k === "canto" || g.k === "cama" ? m.blanda : b;
}

/** El bombo cae y lo que sostiene le hace lugar: baja entre 2 y 3 dB en un instante y en 150 ms ya volvió. */
export function hacerLugar(b: Banda, v: number, t: number): void {
  const { lugar } = mesaDe(b);
  lugar.setTargetAtTime(1 - (0.17 + 0.12 * Math.min(1, v)), t, 0.004);
  lugar.setTargetAtTime(1, t + 0.035, 0.038);
}

function percutir(b: Banda, g: Percusion, t: number): void {
  const { ctx } = b, q = queSuena(g.de, g.v, g.lugar, g.rebota), { sala, dura } = TIMBRES[g.de];
  const src = tag(ctx.createBufferSource()), filtro = ctx.createBiquadFilter(), vol = ctx.createGain(), eco = ctx.createGain(), fin = t + dura / q.afina;
  src.buffer = golpeArmado(ctx, g.de, q.capa, q.variante);
  src.playbackRate.value = q.afina;
  filtro.type = "lowpass";
  filtro.Q.value = 0.5;
  filtro.frequency.value = Math.min(q.brillo, ctx.sampleRate * 0.45);
  vol.gain.value = q.vol;
  eco.gain.value = sala;
  src.connect(filtro).connect(vol);
  alBus(b, vol, fin);
  // Lo que va a la sala sale del mismo golpe: se suelta con él.
  vol.connect(eco);
  alBus(mesaDe(b).sala, eco, fin);
  src.start(t);
  if (g.de === "bombo") hacerLugar(b, g.v, t);
}

/** La cama: la tónica y la quinta en un hilo de voz, que se infla después de cada golpe del pulso y se apaga antes del que sigue. */
function arrullar(b: Banda, g: Cama, t: number): void {
  const { ctx } = b, fin = t + g.dur, filtro = ctx.createBiquadFilter(), env = ctx.createGain(), vol = 0.034 * g.v;
  filtro.type = "lowpass";
  filtro.frequency.value = 620;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(vol, t + g.dur * 0.45);
  env.gain.linearRampToValueAtTime(0.0001, fin);
  for (const [semis, corrida] of [[-24, -4], [-17, 4]] as const) {
    const o = tag(ctx.createOscillator());
    o.type = "sawtooth";
    o.frequency.value = hzDeSemitono(semis);
    o.detune.value = corrida;
    o.connect(filtro);
    o.start(t);
    o.stop(fin);
  }
  filtro.connect(env);
  alBus(b, env, fin);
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
  else if (g.k === "cama") arrullar(b, g, t);
}
