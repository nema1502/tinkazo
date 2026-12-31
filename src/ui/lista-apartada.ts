import { ponerEtiquetas } from "../equipos/etiquetas";
import { sinGrabar } from "../ensayo-modo";
import { app } from "../state";
import { type Apartada, escribir, leer } from "./apartadas";
import type { LoQueSeDeja } from "./draw";
import { AVISO_BORRAR_LO_SUYO } from "./noche-guardada";

/**
 * Las listas que se estaban armando cuando se retomó un sorteo empezado (#744). El retomado ocupa el cuadro: ellas esperan en la pestaña, y
 * al dejar un sorteo se ofrece la última, dicha como lo que es: la que se estaba armando. Al sortear de nuevo el premio de quien no estaba
 * no se ofrece nada: es el mismo sorteo, con la sala mirando. Retomar otro sorteo suma la suya sin pisar la que ya esperaba. No le quedan a
 * quien entra después de salir de la cuenta.
 *
 * Una lista de equipos o de una campaña espera con sus nombres: el sorteo retomado pone los suyos en su lugar (`nombres-por-ver.ts`). Y
 * todas, con su premio, cuántos ganan, el modo y el juego, que el retomado también cambia (`volver-a-la-armada.ts`).
 */

export const apartarLaLista = (a: Apartada): void => escribir([...leer().filter((x) => x.texto !== a.texto), a]);

/** Vuelve al cuadro: deja de esperar, y sus nombres también vuelven. La devuelve con lo que se sella con ella. Si ese texto no es de una apartada, no hace nada. */
export function sacarDeLasApartadas(texto: string): Apartada | null {
  const l = leer(), esta = l.find((x) => x.texto === texto);
  if (!esta) return null;
  escribir(l.filter((x) => x !== esta));
  ponerEtiquetas(new Map(esta.nombres), esta.de);
  return esta;
}

/**
 * `ofrecer`: deja esa lista a un toque (`participants.ts`). `quedo`: lo que hay en el cuadro lo dejó el sorteo (`lista-un-dia.ts`). La del
 * premio de quien no estaba no: esa se está por sortear, y se guarda como cualquiera. El aviso de que se deja un sorteo sale antes de
 * soltarlo: se espera a que la página termine.
 */
export function escucharLaApartada(cuadro: HTMLTextAreaElement, quedo: (texto: string) => void, ofrecer: (texto: string) => void): void {
  document.addEventListener("tinkazo:se-deja", (e) => {
    const seReemplaza = !!(e as CustomEvent<LoQueSeDeja | null>).detail?.faltaron.length;
    queueMicrotask(() => {
      if (app.frozen || app.drawn || sinGrabar() || !cuadro.isConnected) return;
      const ultima = leer().pop();
      if (!ultima || seReemplaza) return;
      quedo(cuadro.value);
      ofrecer(ultima.texto);
    });
  });
  document.addEventListener(AVISO_BORRAR_LO_SUYO, () => escribir([]));
}
