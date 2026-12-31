import { arranqueDelShow, CUENTA_DE_LA_SALA_S, LECTURA_DE_LA_TARJETA_S } from "../arranque-del-show";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import { QUICKNET, roundTime } from "../protocol/quicknet";
import { conCuenta, currentPace, segundosDelShow } from "../state";
import { rondaDe } from "./espectador-reloj";
import type { SorteoAVer } from "./reproducir-show";

/** Con menos que esto corrido, se ve desde el principio con su tarjeta: va apenas detrás de la sala, y nunca adelante. */
const RECIEN_EMPIEZA_S = 3;
/** Lo que tiene que quedarle a un juego para entrar por la mitad. Con menos quedaría solo el final: va desde el principio. */
const LE_QUEDA_S = 12;

/** El número salió hace menos que esto, o según el reloj del aparato todavía no: vale la pena preguntar la hora. */
const HACE_POCO_S = 600;
/** Si la sala puede estar jugando. Con el reloj del aparato solo se descarta lo viejo: por dónde va lo dice `horaSinPasarse`. */
export const puedeEstarEnMarcha = (ronda: number): boolean => Date.now() / 1000 - roundTime(ronda) < HACE_POCO_S;

/** Por dónde va: cuándo empezó el juego, en el reloj de la página (ms), y cuántos ms quedan para poder entrar por ahí. */
export interface PorDondeVa { readonly inicio: number; readonly margen: number }

/**
 * Por dónde va el show principal, si se puede entrar por ahí. La sala lo larga a una hora conocida después del número
 * (`arranque-del-show.ts`), que cambia si va en Rápido, sin la cuenta. El ritmo es el que está puesto: el de la sala. Con varios juegos en
 * fila vale para el primero: los otros los lanza quien organiza cuando quiere, y desde acá no se sabe cuándo. `ahora`, en ms.
 */
export function dondeVa({ r, plan }: SorteoAVer, ahora: number): PorDondeVa | undefined {
  const [primera] = plan, cuenta = conCuenta(), va = ahora / 1000 - arranqueDelShow(r.ronda, cuenta).juego;
  if (!primera || va < RECIEN_EMPIEZA_S) return undefined;
  const dura = segundosDelShow(currentPace(), primera.juego, r.nombres.length, primera.puestos.length) - LECTURA_DE_LA_TARJETA_S - (cuenta ? CUENTA_DE_LA_SALA_S : 0);
  const margen = (dura - LE_QUEDA_S - va) * 1000;
  return margen < 0 ? undefined : { inicio: performance.now() - va * 1000, margen };
}

/**
 * La hora sin mirar el reloj del aparato, que puede ir adelantado: con él se entraría más allá de donde va la sala, y se sabría quién ganó
 * antes que ella. El número más nuevo ya salió, así que es por lo menos su hora: esto se queda hasta tres segundos corto, y nunca se pasa.
 * Null si nadie contesta: sin saberlo, el show va desde el principio.
 */
export async function horaSinPasarse(): Promise<(() => number) | null> {
  const pedir = conPlazo(fetch, PLAZO_DEL_RELAY_MS);
  for (const relay of QUICKNET.relays) {
    try {
      const r = await pedir(`${relay}/${QUICKNET.chainHash}/public/latest`, { cache: "no-store" }), ronda = r.ok ? rondaDe(await r.json()) : null, llego = performance.now();
      if (ronda !== null) return () => roundTime(ronda) * 1000 + performance.now() - llego;
    } catch { /* el siguiente */ }
  }
  return null;
}
