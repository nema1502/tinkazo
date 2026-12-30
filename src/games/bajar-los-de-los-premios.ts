import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import type { Game } from "../state";
import { showDeNoche } from "./tema-del-show";

/**
 * El código de los juegos de los premios que siguen, cuando cada premio tiene el suyo.
 *
 * Al sellar se baja el del primero (`preloadGame`, `engine.ts`). Los demás se pedían recién con el premio anterior ya mostrado: si en el
 * medio se publicaba otra versión, o se cortaba el wifi, ese premio salía sin su juego con la sala mirando. Acá baja solo el código, sin
 * armar a la gente, que la arma el que toca. Primero lo que se ve si el 3D no llega, que pesa poco, y después cada juego, de a uno.
 *
 * Con internet cortado no se pide nada: el navegador se acuerda de lo que no bajó y no lo vuelve a pedir. Lo que falle acá no se dice: el
 * juego se vuelve a pedir en su premio.
 */
const yaEstan = new Set<Game>();

export async function bajarLosDeLosPremios(juegos: readonly Game[], bajar: { respaldo(g: Game): Promise<void>; juego(g: Game): Promise<void> } = DE_VERDAD): Promise<void> {
  const faltan = [...new Set(juegos)].filter((g) => !yaEstan.has(g));
  if (!faltan.length || sinSalida(await comoEstaInternet())) return;
  const van: Game[] = [];
  for (const g of faltan) if (await bajo(() => bajar.respaldo(g))) van.push(g);
  for (const g of van) if (await bajo(() => bajar.juego(g))) yaEstan.add(g);
}

const bajo = (pedir: () => Promise<void>): Promise<boolean> => pedir().then(() => true, () => false);

const DE_VERDAD = {
  respaldo: async (g: Game): Promise<void> => (await import("./mundo")).precargarMundo(g, showDeNoche()),
  juego: async (g: Game): Promise<void> => (await import("./pixi")).preloadPixi(g),
};
