import { sinGrabar } from "../ensayo-modo";
import { app, type Frozen } from "../state";
import { CAMBIO_EL_DE_TODOS, elDeTodos, juegoPropioDe, ponerJuegoDelPremio, premioSellado, retomarElDeTodos } from "./juego-por-premio";

/**
 * Con qué juegos sale un sorteo sellado, anotado en este navegador (#744): si la pestaña se cierra, al seguirlo cada premio que falta
 * sale con el suyo. Se anota al sellar y cada vez que se cambia. Es presentación: no dice quién gana ni entra en lo sellado.
 */
const CLAVE = "tinkazo.juegos-del-sorteo";
/** Cuántos sorteos se recuerdan: alcanza para los que quedaron a medias. */
const RECORDAR = 20;

type Cual = Pick<Frozen, "listHash" | "round">;
/** El de todos, y los premios que tienen el suyo. */
export interface Juegos {
  readonly todos: string;
  readonly propios: readonly (readonly [premio: string, juego: string])[];
}
const claveDe = (f: Cual): string => `${f.listHash}:${f.round}`;

function anotados(): [string, Juegos][] {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is [string, Juegos] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1]?.todos === "string" && Array.isArray(x[1].propios)) : [];
  } catch {
    return [];
  }
}

/** Los juegos de ese sorteo, si se sellaron en este navegador. Se leen antes de ponerlo en la pantalla, que anota los que vienen de fábrica. */
export const losJuegosDe = (f: Cual): Juegos | null => anotados().find(([k]) => k === claveDe(f))?.[1] ?? null;

/** Anota los juegos del sorteo de la pantalla. Con todo mostrado no: ahí otro juego es para verlo de nuevo. */
function anotarLosJuegos(): void {
  const f = app.frozen;
  if (!f || sinGrabar() || (app.drawn && app.drawn.revelados === undefined)) return;
  const propios = Array.from({ length: f.numWinners ?? 1 }, (_, k) => premioSellado(f.prize, k)).flatMap((premio): [string, string][] => {
    const g = premio ? juegoPropioDe(premio) : null;
    return g ? [[premio, g]] : [];
  });
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...anotados().filter(([k]) => k !== claveDe(f)), [claveDe(f), { todos: elDeTodos(), propios }]].slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento, sale con el juego de siempre */
  }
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
