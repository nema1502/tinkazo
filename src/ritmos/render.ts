import type { Golpe, PerfilMusica } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import { armarMuestra, duraElCompas, duraLaMuestra, golpeDeLaMuestra } from "./muestra";
import { COMPASES } from "./partitura";
import { PERFILES } from "./perfiles";
import { TABLAS } from "./tablas";

/**
 * Lo que `scripts/audit-ritmos.mjs` carga en un Chrome sin ventana: arma la muestra de un ritmo en un `OfflineAudioContext`, sin
 * parlante, y devuelve las muestras y todo lo que tocó la banda. No lo importa ninguna página del sitio.
 */

const redondo = (v: number): number => Math.round(v * 1e6) / 1e6;

/** Un golpe en una línea: a qué hora, qué instrumento y cómo. Con horas del ritmo y no del aparato. */
export function renglon(g: Golpe, t: number): string {
  const { k, t: _, ...resto } = g;
  return `${redondo(t)} ${k} ${Object.entries(resto).map(([c, v]) => `${c}=${typeof v === "number" ? redondo(v) : v}`).join(" ")}`;
}

/** Qué instrumento toca un golpe. */
export const instrumentoDe = (g: Golpe): string => (g.k === "percusion" ? g.de : g.k === "metal" && g.semis < -12 ? "tuba" : g.k);

/** El mismo arreglo, anotando cada golpe que el secuenciador de verdad le pide a la banda. Con `solo`, toca nada más ese instrumento. */
export function anotando(perfil: PerfilMusica, anota: (paso: number, g: Golpe) => void, solo?: string): PerfilMusica {
  const de = perfil.deLaRonda;
  if (!de) return perfil;
  return {
    ...perfil,
    deLaRonda: (semilla) => {
      const { vuelta, paso } = de(semilla);
      return { vuelta, paso: (p) => paso(p).filter((g) => !solo || instrumentoDe(g) === solo).map((g) => (anota(p.paso, g), g)) };
    },
  };
}

/** Los datos de cada ritmo que el auditor compara con lo que mide. */
export const ficha = (): { id: RitmoId; compas: string; pulso: number; pulsosPorCompas: number; duraCompas: number; golpe: number }[] =>
  RITMOS.map((id) => {
    const r = TABLAS[id], c = COMPASES[r.compas];
    return { id, compas: r.compas, pulso: r.pulso, pulsosPorCompas: c.compas / c.pulso, duraCompas: duraElCompas(id), golpe: golpeDeLaMuestra(id) };
  });

let ultimo: Float32Array[] = [];

/** Arma la muestra de un ritmo. Con `solo`, un instrumento nada más y sin el golpe del final: así se mira cómo está la mezcla. `enElJuego`, con el volumen que lleva ahí. */
export async function renderizar(id: RitmoId, sr: number, solo?: string, enElJuego = false): Promise<{ n: number; sr: number; partitura: string[]; instrumentos: Record<string, number> }> {
  const perfil = PERFILES[id], partitura: string[] = [], instrumentos: Record<string, number> = {}, dura = duraElCompas(id) / COMPASES[TABLAS[id].compas].compas;
  const ctx = new OfflineAudioContext(2, Math.ceil(duraLaMuestra(id) * sr), sr);
  const b = await armarMuestra(ctx, id, anotando(perfil, (paso, g) => {
    const cual = instrumentoDe(g);
    instrumentos[cual] = (instrumentos[cual] ?? 0) + 1;
    partitura.push(renglon(g, paso * dura + g.t));
  }, solo), !solo, enElJuego ? perfil.trim : undefined);
  ultimo = [b.getChannelData(0), b.getChannelData(1)];
  return { n: b.length, sr, partitura, instrumentos };
}

/** Un trozo de un canal de lo último que se armó, en base64. */
export function trozo(canal: number, desde: number, cuantas: number): string {
  const c = ultimo[canal] as Float32Array, bytes = new Uint8Array(c.buffer, c.byteOffset + desde * 4, Math.min(cuantas, c.length - desde) * 4);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
