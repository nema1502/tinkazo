/**
 * El sonido del video: la banda y los golpes de siempre, compuestos sin parlante.
 *
 * La música es la del sorteo (la misma ronda suena igual), calla un instante antes del golpe y vuelve atrás del festejo. El golpe de
 * quien gana cae en el primer cuadro en que se lo ve.
 */

import { azar } from "./lienzo";
import type { Trabajo } from "./codificar";

export interface Compas {
  readonly segundos: number;
  /** Cuándo cae cada premio en su podio. */
  readonly caidas: readonly number[];
  /** De cuándo a cuándo corre el juego. */
  readonly juego: readonly [desde: number, hasta: number];
  /** Cuándo se ve a quien ganó. */
  readonly golpe: number;
  readonly semilla: number;
  /** Si lo que se ve en el medio es el juego. En el micro no hay cascos. */
  readonly corre: boolean;
}

/** El silencio de antes del golpe. */
const SILENCIO = 0.3;
/** Hasta dónde sube el volumen, para que se escuche en un teléfono sin saturar. */
const PICO = 0.89;

export async function componer(d: Compas, frecuencia: number): ReturnType<Trabajo["sonido"]> {
  if (typeof OfflineAudioContext === "undefined") return null;
  const [{ cadenaDeEfectos, destinoDeMezcla, notaEn, note }, { tocarMusicaEn }, { golpeDeHoy }] = await Promise.all([import("../sound"), import("../music"), import("../sonidos/carrera-render")]);
  const ctx = new OfflineAudioContext(2, Math.round(d.segundos * frecuencia), frecuencia), efectos = cadenaDeEfectos(ctx), banda = ctx.createGain();
  const v = banda.gain, vuelve = d.golpe + 1.5;
  v.setValueAtTime(1, 0);
  v.setValueAtTime(1, d.golpe - SILENCIO);
  v.linearRampToValueAtTime(0, d.golpe - SILENCIO + 0.03);
  v.setValueAtTime(0, vuelve);
  v.linearRampToValueAtTime(0.7, vuelve + 0.8);
  v.setValueAtTime(0.7, Math.max(vuelve + 0.8, d.segundos - 0.7));
  v.linearRampToValueAtTime(0, d.segundos - 0.02);
  banda.connect(destinoDeMezcla(ctx));
  const [desde, hasta] = d.juego;
  tocarMusicaEn(ctx, banda, { seed: d.semilla, perfil: null, segundos: d.segundos, nivel: (t) => (t < desde ? 0.3 : t < d.golpe ? 0.5 + 0.45 * Math.min(1, (t - desde) / (hasta - desde)) : 0.6) });
  for (const t of d.caidas) {
    notaEn(ctx, efectos, t, note(2), 0.34, "sine", 0.5, 0.42);
    notaEn(ctx, efectos, t, note(0), 0.2, "triangle", 0.2, 0.5);
    [10, 12, 15].forEach((grado, i) => notaEn(ctx, efectos, t + 0.05 + i * 0.05, note(grado), 0.16, "triangle", 0.07));
  }
  // Los cascos del pelotón, cada vez más juntos. Los que caen a la vez no suenan iguales.
  if (d.corre) for (let t = desde + 0.1, i = 0; t < d.golpe - SILENCIO; i++) {
    notaEn(ctx, efectos, t, note(i % 2 ? 3 : 0), 0.06, "triangle", 0.09 + 0.05 * azar(i, 61), 0.6);
    t += 0.24 - 0.09 * Math.min(1, (t - desde) / (hasta - desde));
  }
  golpeDeHoy(ctx, efectos, d.golpe);
  const audio = await ctx.startRendering();
  let pico = 0;
  const canales = Array.from({ length: audio.numberOfChannels }, (_, k) => audio.getChannelData(k));
  for (const canal of canales) for (const x of canal) pico = Math.max(pico, Math.abs(x));
  if (pico > 0) for (const canal of canales) for (let i = 0; i < canal.length; i++) canal[i] = (canal[i] as number) * (PICO / pico);
  return audio;
}
