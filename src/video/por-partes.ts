/**
 * El sonido se compone de a partes: cada cosa que suena se suma un ratito antes de su hora, y no todas al empezar.
 *
 * El navegador procesa todo lo que ya está enchufado, aunque le falten diez segundos para sonar. Con los cientos de sonidos del video
 * puestos de una vez, componerlo tardaba más que dibujar todos los cuadros. De a partes suena igual y tarda unas seis veces menos.
 */

import { oDejar } from "./dejar";

/** Cada cuántos segundos se para a sumar lo que viene, y con cuánto de adelanto. */
export const TRAMO = 0.5, ANTES = 0.25;

/** Lo que va a sonar, anotado con su hora. */
export function agenda(): { cuando(t: number, hacer: () => void): void; sumar(hasta: number): void } {
  let faltan: { readonly t: number; readonly hacer: () => void }[] = [];
  return {
    cuando(t, hacer) {
      faltan.push({ t, hacer });
    },
    sumar(hasta) {
      const van = faltan.filter((x) => x.t < hasta);
      faltan = faltan.filter((x) => x.t >= hasta);
      for (const x of van) x.hacer();
    },
  };
}

/** Compone el contexto entero. `sumar` agrega lo que suena antes de ese segundo y todavía no estaba. `avance`, de 0 a 1. */
export async function tocarPorPartes(ctx: OfflineAudioContext, sumar: (hasta: number) => void, senal?: AbortSignal, avance?: (k: number) => void): Promise<AudioBuffer> {
  if (typeof ctx.suspend !== "function") {
    sumar(Infinity);
    return oDejar(ctx.startRendering(), senal);
  }
  const fallos: unknown[] = [], dura = ctx.length / ctx.sampleRate;
  sumar(TRAMO + ANTES);
  for (let t = TRAMO; t < dura; t += TRAMO) {
    ctx.suspend(t).then(() => {
      // Si se dejó no se suma nada más: lo que falta es silencio y pasa enseguida.
      if (!senal?.aborted) try {
        sumar(t + TRAMO + ANTES);
        avance?.(t / dura);
      } catch (e) {
        fallos.push(e);
      }
      // Y siempre sigue: parado no terminaría nunca, y el navegador se quedaría con el sonido entero en la memoria.
      return ctx.resume();
    }).catch((e: unknown) => fallos.push(e));
  }
  const audio = await oDejar(ctx.startRendering(), senal);
  if (fallos.length) throw fallos[0];
  return audio;
}
