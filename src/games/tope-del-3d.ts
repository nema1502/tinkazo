import type { Horario } from "./en-hora";

/**
 * Cuánto espera el show, como mucho, a que el 3D termine de bajar, en ms. Entre sellar y el show hay cerca de un minuto y el
 * juego se baja apenas hay lista, así que casi nunca se usa. Si vence, el show va en el mundo sin WebGL (`mundo/`), que se pidió
 * antes que el 3D.
 */
export const TOPE_DEL_3D = 8000;
/** Con el show a una hora fija, hasta cuánto después de su segundo 0 se lo espera: queda tiempo para armar el mundo a horario. */
const TRAS_LA_HORA = 1000;
/** Aunque la hora ya haya pasado (el celular que entró tarde), un 3D que ya está bajado necesita este rato para abrirse. */
const PISO = 1200;

/**
 * El tope de este show. Con horario (la sala lanzada desde la espera, el celular de quien mira) manda la hora: si se esperaran
 * los ocho segundos, la sala arrancaría desde cero y dejaría de ir a la par (`TARDE_PARA_ARRANCAR_S`, `en-hora.ts`), y el
 * celular miraría un escenario vacío. `ahora`, del mismo reloj que el horario (`performance.now`).
 */
export function topeDel3D(horario: Pick<Horario, "inicio"> | null | undefined, ahora: number = performance.now()): number {
  return horario ? Math.max(PISO, horario.inicio + TRAS_LA_HORA - ahora) : TOPE_DEL_3D;
}

/**
 * `p`, pero si no termina en `ms` milisegundos, `siVence`. Sin `ms` (null), espera lo que haga falta. Lo de `p` sigue su
 * curso igual: si después termina, lo que anota queda anotado.
 */
export function conTope<T>(p: Promise<T>, ms: number | null, siVence: T): Promise<T> {
  if (ms === null) return p;
  return new Promise<T>((listo, mal) => {
    const reloj = setTimeout(() => listo(siVence), ms);
    p.then(
      (v) => {
        clearTimeout(reloj);
        listo(v);
      },
      (err: unknown) => {
        clearTimeout(reloj);
        mal(err);
      },
    );
  });
}
