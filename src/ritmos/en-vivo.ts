import type { RitmoId } from "./elegidos";
import type { PerfilMusica } from "../sonidos/carrera";
import { compasEn, duraElCompas, duraLaMuestra, muestraPorPartes } from "./muestra";

/**
 * La muestra de un ritmo, en vivo: suena apenas se toca, igual que en un juego, y lo que sigue se arma mientras suena.
 * Antes se armaba entera antes de la primera nota. En un celular lento, o cuidando la batería, eso era esperar en silencio.
 */

/**
 * Cuánto después de arrancar el parlante cae la primera nota, en segundos. El reloj del parlante corre solo desde el toque, y en un celular
 * lento preparar la banda y los tambores lleva dos décimas: sin esta espera las primeras notas llegaban tarde y todas juntas.
 */
export const TARDE = 0.35;
/** Lo que se arma en el toque, y con cuánto de adelanto se sigue, en segundos: alcanza aunque el celular se trabe o la página quede atrás. */
const PRIMERO = 0.6, ADELANTO = 3;
/** Cada cuánto se suma lo que viene, y cuánto se espera a que arranque el parlante, en ms. */
const CADA_MS = 150, ARRANCA_EN_MS = 5000;

/** `suena`: el parlante arrancó de verdad. `termino`: se oyó entera. `mudo`: el navegador no la dejó arrancar. */
export type AvisoEnVivo = "suena" | "termino" | "mudo";

/** Cómo tocarla: qué arreglo, con qué volumen y desde qué compás. Sin decirlo, el de hoy desde el principio. */
export interface ComoSuena {
  toca?: PerfilMusica;
  trim?: number;
  desde?: number;
}

/** En qué compás va la que suena, según la hora de su contexto. */
export const compasQueVa = (id: RitmoId, hora: number, desde = 0): number => compasEn(id, hora - TARDE, desde);

/**
 * Toca la muestra en un contexto recién creado, que empieza en cero, y avisa cómo va. Devuelve cómo cortarla: cierra el contexto y con
 * él calla todo. Al terminar, o si queda muda, se cierra sola.
 */
export function tocarEnVivo(ctx: AudioContext, id: RitmoId, avisar: (a: AvisoEnVivo) => void, { toca, trim, desde = 0 }: ComoSuena = {}): () => void {
  const sumar = muestraPorPartes(ctx, id, toca, undefined, trim, TARDE, desde), dura = TARDE + duraLaMuestra(id) - desde * duraElCompas(id);
  let arranco = false, esperado = 0, cortada = false;
  const cortar = (): void => {
    if (cortada) return;
    cortada = true;
    clearInterval(reloj);
    void ctx.close()?.catch(() => undefined);
  };
  const reloj = setInterval(() => {
    const t = ctx.currentTime;
    if (t >= dura || (!arranco && t === 0 && (esperado += CADA_MS) >= ARRANCA_EN_MS)) {
      cortar();
      return avisar(t > 0 ? "termino" : "mudo");
    }
    sumar(t + ADELANTO);
    if (arranco || t === 0) return;
    arranco = true;
    avisar("suena");
  }, CADA_MS);
  sumar(TARDE + PRIMERO);
  return cortar;
}
