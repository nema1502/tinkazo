import { sinGrabar } from "../ensayo-modo";
import { app, type Frozen } from "../state";
import { type Juegos, anotarLosDe } from "./juegos-anotados";
import { CAMBIO_EL_DE_TODOS, elDeTodos, juegoPropioDe, ponerJuegoDelPremio, premioSellado, retomarElDeTodos } from "./juego-por-premio";

/**
 * Con qué juegos sale un sorteo sellado, anotado en este navegador (#744): si la pestaña se cierra, al seguirlo cada premio que falta
 * sale con el suyo. Se anota al sellar y cada vez que se cambia. Es presentación: no dice quién gana ni entra en lo sellado.
 * Dónde queda, en `juegos-anotados.ts`.
 */

/** Anota los juegos del sorteo de la pantalla. Con todo mostrado no: ahí otro juego es para verlo de nuevo. */
function anotarLosJuegos(): void {
  const f = app.frozen;
  if (!f || sinGrabar() || (app.drawn && app.drawn.revelados === undefined)) return;
  const propios = Array.from({ length: f.numWinners ?? 1 }, (_, k) => premioSellado(f.prize, k)).flatMap((premio): [string, string][] => {
    const g = premio ? juegoPropioDe(premio) : null;
    return g ? [[premio, g]] : [];
  });
  anotarLosDe(f, { todos: elDeTodos(), propios });
}

/** Con el sorteo ya en la pantalla, sus juegos. `poner` es el camino de siempre para cambiar el juego (`freeze.ts`). */
export function reponerLosJuegos(f: Frozen, j: Juegos | null, poner: (g: typeof app.game) => void): void {
  if (!j) return;
  for (const [premio, g] of j.propios) ponerJuegoDelPremio(premio, g as typeof app.game);
  const g = retomarElDeTodos(j.todos, f.prize, f.numWinners ?? 1, f.names.length);
  if (g && g !== app.game) poner(g);
  anotarLosJuegos();
}

if (typeof document !== "undefined") for (const e of ["tinkazo:juego", "tinkazo:paso", CAMBIO_EL_DE_TODOS]) document.addEventListener(e, anotarLosJuegos);
