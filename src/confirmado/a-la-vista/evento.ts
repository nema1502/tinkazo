/**
 * Quién hizo los sorteos de un evento (#849), en su página: si todos los selló la misma cuenta y esa persona eligió mostrarse. Lo llama
 * `src/evento.ts`. El evento, con su nombre y qué sorteos entran, lo arma quien comparte el enlace: por eso el cartel habla de los sorteos, va
 * debajo de ellos y nunca en el veredicto.
 */
import "./evento.css";
import { cartel } from "./cartel";
import { quienOrganiza, type Red } from "./quien";

/** De qué cuenta es cada sorteo que cerró contra la red, o null si alguno no se pudo leer, no cierra o no está en la red. */
export type DeQuien = readonly ({ red: Red; cuenta: string } | null)[];

let vez = 0;
export async function ponerEnElEvento(sorteos: DeQuien, despuesDe: HTMLElement): Promise<void> {
  const esta = ++vez, primero = sorteos[0], misma = primero && sorteos.every((s) => s?.cuenta === primero.cuenta && s.red === primero.red) ? primero : null;
  const quien = misma && (await quienOrganiza(misma.red, misma.cuenta));
  if (esta !== vez) return;
  despuesDe.parentElement?.querySelectorAll(":scope > .quien-org").forEach((x) => x.remove());
  if (quien) despuesDe.after(cartel(quien, sorteos.length === 1 ? "hizo" : "hicieron"));
}
