import type { Golpe, PerfilMusica, TimbreDePercusion } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import type { Estilo } from "./estilo";
import { muestraDe } from "./estilos";
import { armarMuestra, duraElCompas, duraLaMuestra, golpeDeLaMuestra } from "./muestra";
import { COMPASES } from "./partitura";
import { hacerLugar, mesaDelRitmo } from "./instrumentos";
import { PERFILES } from "./perfiles";
import { onda, TIMBRES } from "./tambores";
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
export const instrumentoDe = (g: Golpe): string => (g.k === "percusion" || g.k === "consola" ? g.de : g.k === "metal" && g.semis < -12 ? "tuba" : g.k);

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

/** Los estilos que el auditor puede medir. */
export { LOS_ESTILOS } from "./estilo";

let ultimo: Float32Array[] = [];

/** Arma la muestra de un ritmo. Con `solo`, un instrumento nada más y sin el golpe del final: así se mira cómo está la mezcla. `enElJuego`, con el volumen que lleva ahí. `estilo`, en cuál de los tres. */
export async function renderizar(id: RitmoId, sr: number, solo?: string, enElJuego = false, estilo: Estilo = "tambores"): Promise<{ n: number; sr: number; partitura: string[]; instrumentos: Record<string, number> }> {
  const { toca: perfil, trim } = muestraDe(estilo, id), partitura: string[] = [], instrumentos: Record<string, number> = {}, dura = duraElCompas(id) / COMPASES[TABLAS[id].compas].compas;
  const ctx = new OfflineAudioContext(2, Math.ceil(duraLaMuestra(id) * sr), sr);
  const b = await armarMuestra(ctx, id, anotando(perfil, (paso, g) => {
    const cual = instrumentoDe(g);
    instrumentos[cual] = (instrumentos[cual] ?? 0) + 1;
    partitura.push(renglon(g, paso * dura + g.t));
  }, solo), !solo, enElJuego ? perfil.trim : trim);
  ultimo = [b.getChannelData(0), b.getChannelData(1)];
  return { n: b.length, sr, partitura, instrumentos };
}

/**
 * Lo que le hace lugar al bombo (el bajo, la tuba y las voces largas), solo y bajito para que el compresor no lo toque. Con `conBombo` baja
 * cuando el bombo cae, que igual no suena. Comparar los dos dice cuánto baja y cuánto tarda en volver. Devuelve a qué horas cae el bombo.
 */
export async function renderizarLoBlando(id: RitmoId, sr: number, conBombo: boolean): Promise<{ n: number; horas: number[] }> {
  const perfil = PERFILES[id], horas: number[] = [], ctx = new OfflineAudioContext(2, Math.ceil(duraLaMuestra(id) * sr), sr), de = perfil.deLaRonda!;
  const esBombo = (g: Golpe): boolean => g.k === "percusion" && g.de === "bombo";
  const b = await armarMuestra(ctx, id, {
    ...perfil,
    deLaRonda: (semilla) => {
      const { vuelta, paso } = de(semilla);
      // La melodía es punteo en algunos: esa no baja. Cuenta lo que va por el camino del bajo.
      return { vuelta, paso: (p) => paso(p).filter((g) => esBombo(g) || g.k === "bajo" || g.k === "zampona" || g.k === "metal" || g.k === "canto" || g.k === "cama") };
    },
    mesa: mesaDelRitmo,
    percusion: (banda, g, t) => {
      if (!esBombo(g)) return perfil.percusion?.(banda, g, t);
      horas.push(t);
      if (conBombo) hacerLugar(banda, (g as { v: number }).v, t);
    },
  }, false, 0.15);
  ultimo = [b.getChannelData(0), b.getChannelData(1)];
  return { n: b.length, horas };
}

/** Cuánto tarda este equipo en calcular la percusión entera, y el golpe más caro, en milisegundos. */
export function loQueTardaEnCalcular(sr: number): { todo: number; elMasCaro: number; cuantos: number } {
  let todo = 0, elMasCaro = 0, cuantos = 0;
  for (const de of Object.keys(TIMBRES) as TimbreDePercusion[]) for (let c = 0; c < (TIMBRES[de].capas ?? 1); c++) for (let v = 0; v < TIMBRES[de].variantes; v++) {
    const t = performance.now();
    onda(de, sr, c, v);
    const ms = performance.now() - t;
    todo += ms;
    elMasCaro = Math.max(elMasCaro, ms);
    cuantos++;
  }
  return { todo, elMasCaro, cuantos };
}

/** Un trozo de un canal de lo último que se armó, en base64. */
export function trozo(canal: number, desde: number, cuantas: number): string {
  const c = ultimo[canal] as Float32Array, bytes = new Uint8Array(c.buffer, c.byteOffset + desde * 4, Math.min(cuantas, c.length - desde) * 4);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
