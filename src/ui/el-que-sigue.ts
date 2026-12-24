import { app, type Game } from "../state";
import { elegirDesdeEste, esOtraVez, type Gente, juegoDelPremio, juegosParaElPremio, premioSellado } from "./juego-por-premio";
import { lugarDelProximoShow } from "./orden-de-premios";

/**
 * El premio que viene, cuando salen de a uno (#854): cuál es, con qué juego sale y cómo cambiarlo desde la pantalla. Aparte de
 * `./juego-por-premio.ts`, que baja con la página: esto lo usan solo la pantalla del mundo y el nombre del evento, que bajan después.
 */
/** El premio que sigue por mostrar y quienes lo juegan. `null` si todavía no salió ninguno, si ya salieron todos o si el resultado está en duda. */
export function elQueSigue(): { premio: string; gente: Gente } | null {
  const { frozen, drawn } = app, lugar = frozen && drawn && !drawn.noCoincide ? lugarDelProximoShow(drawn.winners.length, drawn.revelados, frozen.prize) : null;
  if (!frozen || !drawn || lugar === null) return null;
  const todos = frozen.names.length;
  return { premio: premioSellado(frozen.prize, lugar), gente: { quedan: todos - (drawn.revelados ?? 0), todos, premios: drawn.winners.length } };
}
/** Con qué juego sale, y los que se pueden elegir para él. */
export const juegoDelQueSigue = (sigue = elQueSigue()): Game | null => sigue && juegoDelPremio(sigue.premio, sigue.gente);
export const juegosDelQueSigue = (sigue = elQueSigue()): Game[] | null => sigue && juegosParaElPremio(sigue.gente);
/** Desde el que sigue se juega con `g`. Devuelve si hay uno por salir. */
export function cambiarElQueSigue(g: Game, sigue = elQueSigue()): boolean {
  if (sigue) elegirDesdeEste(sigue.premio, g);
  return sigue !== null;
}
/** Para qué premio se abren las cartas ahora: el que sigue, o `null` si son para volver a ver lo que salió o no hay ninguno por salir. */
export const elQueSeElige = (): ReturnType<typeof elQueSigue> => (esOtraVez() ? null : elQueSigue());
