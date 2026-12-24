import type { Horario } from "./en-hora";

/**
 * Cuánto espera el show, como mucho, a que el 3D termine de bajar, en ms. Entre sellar y el show hay cerca de un minuto y el
 * juego se baja apenas hay lista, así que casi nunca se usa. Si vence, el show va en el mundo sin WebGL (`mundo/`), que se pidió
 * antes que el 3D. Hasta el 23 de diciembre de 2026 eran ocho segundos, y en un celular con internet lento el juego salía ahí: mejor
 * unos segundos más con la tarjeta, que dice Ya casi.
 */
export const TOPE_DEL_3D = 25_000;
/** Con el show a una hora fija, hasta cuánto después de su segundo 0 se lo espera: queda tiempo para armar el mundo a horario. */
const TRAS_LA_HORA = 1000;
/** Aunque la hora ya haya pasado (el celular que entró tarde), un 3D que ya está bajado necesita este rato para abrirse. */
const PISO = 1200;

/**
 * El tope de este show. Con horario (la sala lanzada desde la espera, el celular de quien mira) manda la hora: si se esperaran
 * los segundos de siempre, la sala arrancaría desde cero y dejaría de ir a la par (`TARDE_PARA_ARRANCAR_S`, `en-hora.ts`), y el
 * celular miraría un escenario vacío. `ahora`, del mismo reloj que el horario (`performance.now`).
 */
export function topeDel3D(horario: Pick<Horario, "inicio"> | null | undefined, ahora: number = performance.now()): number {
  return horario ? Math.max(PISO, horario.inicio + TRAS_LA_HORA - ahora) : TOPE_DEL_3D;
}

/**
 * Cuánto se espera, con horario, a que un juego ya bajado arme su escena de a partes antes de largar: hasta la misma hora que el tope de
 * bajarlo, así las dos esperas no se suman y la sala sigue a la par de los celulares. Lo que falte lo termina el primer cuadro. Sin horario
 * no hay tope.
 */
export function topeDelArmado(horario: Pick<Horario, "inicio"> | null | undefined, ahora: number = performance.now()): number | null {
  return horario ? Math.max(0, horario.inicio + TRAS_LA_HORA - ahora) : null;
}

/** Cuánto espera el mundo sin WebGL al plan del juego, como mucho, en ms. */
export const TOPE_DEL_PLAN = 3000;
/** Con horario, hasta cuánto después del segundo 0: el 3D ya gastó su parte, y pasado un segundo y medio la sala deja de ir a la par. */
const PLAN_TRAS_LA_HORA = 1200;
/** Lo que necesita un plan que ya está bajado. */
const PISO_DEL_PLAN = 150;

/** Lo que el mundo sin WebGL espera al plan, contando lo que ya se fue esperando el 3D: arranca a la hora de la sala. */
export function topeDelPlan(horario: Pick<Horario, "inicio"> | null | undefined, ahora: number = performance.now()): number {
  return horario ? Math.min(TOPE_DEL_PLAN, Math.max(PISO_DEL_PLAN, horario.inicio + PLAN_TRAS_LA_HORA - ahora)) : TOPE_DEL_PLAN;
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
