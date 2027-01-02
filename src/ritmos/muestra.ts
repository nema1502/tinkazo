import { armarBanda, musicaPorPartes, rematDeHoyEn } from "../music";
import type { PerfilMusica } from "../sonidos/carrera";
import type { RitmoId } from "./elegidos";
import { COMPASES } from "./partitura";
import { PERFILES } from "./perfiles";
import { TABLAS } from "./tablas";

/**
 * Lo que se escucha de cada ritmo para votarlo, igual en la página de escucha y en el auditor (`scripts/audit-ritmos.mjs`):
 * veinte compases que van de menos a más, el silencio de antes y el golpe de quien gana, como en un juego.
 */

/** La ronda con que se arma: fija, así el mismo ritmo suena igual cada vez que se escucha. */
export const RONDA_DE_LA_MUESTRA = 0x0a110a;
export const COMPASES_DE_LA_MUESTRA = 20;
/** Cuándo cae el primer compás, cuánto dura el silencio de antes del golpe y cuánto sigue sonando después. */
const EMPIEZA = 0.05, SILENCIO = 0.4, COLA = 2.6;

/** La tensión de cada compás: primero el pulso solo, después la melodía, y al final todo. Con `sube`, los dos últimos llegan al máximo: es la subida de los estilos que traen su golpe. */
export const nivelDelCompas = (c: number, sube = false): number => (c < 2 ? 0.12 : c < 4 ? 0.22 : c < 8 ? 0.36 : c < 12 ? 0.52 : c < 16 ? 0.68 : sube && c >= 18 ? 1 : 0.9);

/** Cuánto dura un compás de un ritmo, en segundos. */
export const duraElCompas = (id: RitmoId): number => (60 / TABLAS[id].pulso) * (COMPASES[TABLAS[id].compas].compas / COMPASES[TABLAS[id].compas].pulso);
/** En qué segundo cae el golpe, y cuánto dura la muestra entera. */
export const golpeDeLaMuestra = (id: RitmoId): number => EMPIEZA + COMPASES_DE_LA_MUESTRA * duraElCompas(id);
export const duraLaMuestra = (id: RitmoId): number => golpeDeLaMuestra(id) + COLA;

/** En qué compás va una muestra que empezó en el compás `desde`, a los `t` segundos. En el golpe del final ya no queda ninguno: vuelve al principio. */
export function compasEn(id: RitmoId, t: number, desde = 0): number {
  const va = desde + Math.max(0, Math.floor((t - EMPIEZA) / duraElCompas(id)));
  return va < COMPASES_DE_LA_MUESTRA ? va : 0;
}

/** El mismo arreglo, como si ya hubieran pasado esos compases. */
function desdeElCompas(perfil: PerfilMusica, desde: number): PerfilMusica {
  const de = perfil.deLaRonda, pasos = desde * (perfil.pasosPorCompas ?? 8);
  if (!desde || !de) return perfil;
  return {
    ...perfil,
    deLaRonda: (semilla) => {
      const { vuelta, paso } = de(semilla);
      return { vuelta: vuelta.map((_, i) => vuelta[(i + desde) % vuelta.length] as (typeof vuelta)[number]), paso: (p) => paso({ ...p, paso: p.paso + pasos }) };
    },
  };
}

/**
 * Suma a un contexto la muestra de a poco: cada llamada agrega lo que falta hasta ese segundo. Enchufar todo de una vez suena igual
 * y tarda varias veces más. `toca` deja que una prueba o el auditor miren lo que toca, y `conGolpe` saca el del final.
 * Sola va más fuerte que dentro de un juego: `trim` es el volumen, y sin decirlo, el de la página de escucha. `tarde` la corre entera
 * esos segundos, y `desde` la empieza en ese compás.
 */
export function muestraPorPartes(ctx: BaseAudioContext, id: RitmoId, toca: PerfilMusica = PERFILES[id], conGolpe = true, trim = TABLAS[id].trim, tarde = 0, desde = 0): (hasta: number) => void {
  const perfil = desdeElCompas({ ...toca, trim }, desde), sube = perfil.remate !== undefined;
  const empieza = tarde + EMPIEZA, compas = duraElCompas(id), golpe = tarde + golpeDeLaMuestra(id) - desde * compas;
  const sumar = musicaPorPartes(ctx, ctx.destination, { seed: RONDA_DE_LA_MUESTRA, perfil, empieza, segundos: golpe - SILENCIO, nivel: (t) => nivelDelCompas(desde + Math.floor((t - empieza) / compas + 1e-6), sube) });
  let falta = conGolpe;
  return (hasta) => {
    sumar(hasta);
    if (!falta || hasta <= golpe) return;
    falta = false;
    (perfil.remate ?? rematDeHoyEn)(armarBanda(ctx, ctx.destination, RONDA_DE_LA_MUESTRA, perfil.trim, true), golpe);
  };
}

/** Cada cuántos segundos se para a enchufar lo que viene, y con cuánto de adelanto. */
const TRAMO = 0.5, ANTES = 0.25;

/** Arma la muestra entera y la devuelve lista para tocar. Donde el navegador no sabe parar en el medio, va todo de una vez. */
export async function armarMuestra(ctx: OfflineAudioContext, id: RitmoId, perfil?: PerfilMusica, conGolpe?: boolean, trim?: number): Promise<AudioBuffer> {
  const sumar = muestraPorPartes(ctx, id, perfil, conGolpe, trim);
  if (typeof ctx.suspend !== "function") {
    sumar(Infinity);
    return ctx.startRendering();
  }
  const fallos: unknown[] = [];
  sumar(TRAMO + ANTES);
  for (let t = TRAMO; t < ctx.length / ctx.sampleRate; t += TRAMO) {
    ctx.suspend(t).then(() => {
      try {
        sumar(t + TRAMO + ANTES);
      } catch (e) {
        fallos.push(e);
      }
      // Siempre sigue: parado no terminaría nunca.
      return ctx.resume();
    }).catch((e: unknown) => fallos.push(e));
  }
  const audio = await ctx.startRendering();
  if (fallos.length) throw fallos[0];
  return audio;
}
