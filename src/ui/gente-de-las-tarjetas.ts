import { quienEsQuienDeATramos } from "../quien-es-quien";
import { alVerse } from "./al-verse";
import type { SinSuGente } from "./como-se-leyo";
import { ponerMunecos } from "./ventanas/dibujos";

let dejar = (): void => undefined;

/**
 * Para saber quién es alguien hace falta su lista entera, y en Mis sorteos puede haber doscientas: cada una se arma con su tarjeta por
 * verse y de a tramos. En `data-falta`, cuál de `faltan` es. Con Mis sorteos escondido, como mientras se sortea, no se ve ninguna y no se arma nada.
 */
export function vestirTarjetas(cajas: Iterable<HTMLElement>, faltan: readonly SinSuGente[]): void {
  dejar();
  dejar = alVerse(cajas, (caja) => void poner(caja, faltan[Number(caja.dataset.falta)]));
}

async function poner(caja: HTMLElement, f: SinSuGente | undefined): Promise<void> {
  const sigue = (): boolean => caja.isConnected, gente = f && sigue() ? await quienEsQuienDeATramos(f.lista(), sigue) : null;
  if (!f || !gente || !sigue()) return;
  delete caja.dataset.falta;
  caja.innerHTML = f.llegan(f.suyos.map((n) => (n === null ? null : gente.clave(n))));
  // Llega la figura, y su muñeco la cambia si el aparato puede.
  ponerMunecos(caja);
}
