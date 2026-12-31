import { arranqueDelShow, CUENTA_DE_LA_SALA_S, DURA_EL_SHOW_S, LECTURA_DE_LA_TARJETA_S } from "../arranque-del-show";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import { QUICKNET, roundTime } from "../protocol/quicknet";
import { conCuenta, currentPace, segundosDelShow, type Game } from "../state";
import { rondaDe } from "./espectador-reloj";
import { DE_LA_CASA } from "./repeticion-enlace";
import type { SorteoAVer } from "./reproducir-show";

/** Con menos que esto corrido, se ve desde el principio con su tarjeta: va apenas detrás de la sala, y nunca adelante. */
const RECIEN_EMPIEZA_S = 3;
/** Lo que tiene que quedarle a un juego para entrar por la mitad. Con menos quedaría solo el final: va desde el principio. */
const LE_QUEDA_S = 12;

/** Por dónde va: cuándo empezó el juego, en el reloj de la página (ms), y cuántos ms quedan para poder entrar por ahí. */
export interface PorDondeVa { readonly inicio: number; readonly margen: number }

/** Lo que dura un juego en la sala desde que larga hasta que se cierra quien ganó, en segundos, con el ritmo que está puesto. La sala se cuenta con placa de video, aunque este aparato no tenga. */
export const duraEnLaSala = (juego: Game, personas: number, premios: number): number =>
  segundosDelShow(currentPace(), juego, personas, premios, true) - LECTURA_DE_LA_TARJETA_S - (conCuenta() ? CUENTA_DE_LA_SALA_S : 0);

/**
 * Hasta cuándo puede estar corriendo el show principal, en segundos Unix. Mientras tanto no se salta ni se dice que es una repetición. Una
 * carrera con mucha gente pasa del minuto y cuarto. Si el enlace no dice con qué juego se ve, vale el más largo de la casa.
 */
export const terminaElShow = ({ r, plan, elegido }: SorteoAVer): number =>
  plan.reduce((t, { juego, puestos }) => t + Math.max(DURA_EL_SHOW_S, ...(elegido ? DE_LA_CASA : [juego]).map((j) => duraEnLaSala(j, r.nombres.length, puestos.length))), arranqueDelShow(r.ronda, conCuenta()).juego);

/**
 * Por dónde va el show principal, si se puede entrar por ahí. La sala lo larga a una hora conocida después del número
 * (`arranque-del-show.ts`), que cambia si va en Rápido, sin la cuenta. El ritmo es el que está puesto: el de la sala. Con varios juegos en
 * fila vale para el primero: los otros los lanza quien organiza cuando quiere, y desde acá no se sabe cuándo. Si el enlace no dice con qué
 * juego, la sala está viendo otro, y no hay por dónde entrar. `ahora`, en ms.
 */
export function dondeVa({ r, plan, elegido }: SorteoAVer, ahora: number): PorDondeVa | undefined {
  const [primera] = elegido ? [] : plan, va = ahora / 1000 - arranqueDelShow(r.ronda, conCuenta()).juego;
  if (!primera || va < RECIEN_EMPIEZA_S) return undefined;
  const margen = (duraEnLaSala(primera.juego, r.nombres.length, primera.puestos.length) - LE_QUEDA_S - va) * 1000;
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
