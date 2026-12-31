/**
 * El show de la ronda de ejemplo de Jugar en celulares (`sala/organizador.ts`): el del modo stand, con el juego que está elegido, el
 * ritmo rápido y las palabras de una ronda sin premio (Salió y no Gana, y el cartel que dice que no se puede comprobar).
 *
 * No entra al modo stand, que cambia la herramienta entera y para salir recarga la página: ahí se perdería la sala abierta. Solo toma
 * prestadas sus palabras mientras dura, y al terminar la página queda como estaba. No graba, no se comparte y no toca el sorteo que
 * se está armando.
 */
import { prestarLaVozDelStand } from "../ensayo-modo";
import { t } from "../i18n";
import { app, forzarRitmo, skipMotion, type Beacon } from "../state";
import { jugarUnaDeEjemplo } from "./draw";
import { soltarPantallaCompleta } from "./pantalla-completa";
import { enPlenoSorteo } from "./show/en-pleno-sorteo";
import { esperarALaGente, esperarElShow, vieneUnShow } from "./show/enganche";

/** Lo más que se espera, después del toque, a que estén la pantalla del show y los muñecos. Bajan desde que se cierra la lista. */
const ESPERA_MS = 6_000;

/** La lista se cerró: baja lo del show y se dibuja a su gente, así al tocar ya está. */
export function prepararElShowDeEjemplo(nombres: readonly string[]): void {
  vieneUnShow(nombres);
  if (!skipMotion()) void import("../games/pixi").catch(() => undefined);
}

/**
 * Juega la ronda y se cumple cuando el estadio se cerró. `alCoronar` corre una vez, en el cuadro en que la pantalla dice quién salió: ni
 * antes ni si no llegó a decirlo. Contesta si lo dijo: donde los juegos no se muestran (`skipMotion`), con un sorteo de verdad en la página o si el juego no se pudo
 * armar no hay show, y quien llama lo cuenta a su manera.
 *
 * `alEmpezar` corre justo antes de que el show tape la pantalla: hasta ahí, quien llama deja a la vista que lo está preparando. Si contesta
 * que no (la sala se cerró mientras bajaba), no empieza.
 */
export async function showDeEjemplo(nombres: readonly string[], ganadores: readonly number[], beacon: Beacon, alCoronar: () => void, alEmpezar: () => boolean = () => true): Promise<boolean> {
  const lienzo = document.getElementById("race-canvas"), rotulo = document.getElementById("st-round");
  const libre = (): boolean => app.frozen === null && app.drawn === null && !enPlenoSorteo();
  if (!lienzo || skipMotion() || !libre()) return false;
  vieneUnShow(nombres);
  await esperarElShow(ESPERA_MS);
  await esperarALaGente(nombres, ESPERA_MS);
  if (!libre() || !alEmpezar()) return false;
  let corono = false;
  delete lienzo.dataset.corona;
  const mirar = (): void => {
    if (corono || lienzo.dataset.corona === undefined) return;
    corono = true;
    alCoronar();
  };
  const ojo = new MutationObserver(mirar), devolver = (): void => prestarLaVozDelStand(false);
  ojo.observe(lienzo, { attributes: true, attributeFilter: ["data-corona"] });
  // Si la página se cierra en el medio, lo que se guarda al irse es el sorteo que se estaba armando y no el de un stand.
  addEventListener("pagehide", devolver, { capture: true });
  prestarLaVozDelStand(true);
  forzarRitmo("rapido");
  document.body.dataset.deEjemplo = "1";
  if (rotulo) rotulo.dataset.ens = t("standBanda");
  try {
    await new Promise<void>((listo) => jugarUnaDeEjemplo(nombres, ganadores, beacon, listo));
    mirar();
  } finally {
    ojo.disconnect();
    removeEventListener("pagehide", devolver, { capture: true });
    devolver();
    forzarRitmo(null);
    delete document.body.dataset.deEjemplo;
    soltarPantallaCompleta();
  }
  // La escena de quien salió se cierra un instante después del juego: recién ahí vuelve la página.
  await new Promise((listo) => setTimeout(listo));
  return corono;
}
