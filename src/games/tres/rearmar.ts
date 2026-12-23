import type { Nivel3D } from "./calidad";
import type { MotivoSalida } from "./salida-2d";

/** Lo que `rearmarUnaVez` necesita de quien dibuja. */
export interface Rearmable {
  /** El estadio ya cerró: no hay nada que rearmar. */
  cerrado(): boolean;
  /**
   * Se perdió con la fiesta de quien ganó en este mundo (`fiesta/huesped.ts`): la suelta y devuelve `true`. No se rearma nada, y la pantalla
   * de quien ganó sigue en su escena de siempre. Puede pasar con el estadio ya cerrado.
   */
  enSuFiesta?(): boolean;
  soltar(): void;
  /** Arma otra vista en un lienzo nuevo. `false`, o un error, si no arranca. `veniaDe`: la calidad de la que se perdió. */
  armar(veniaDe?: Nivel3D): boolean;
  /** Tampoco se pudo: el show sigue en el mundo sin WebGL (`PixiStage.sin3D`). */
  sinRemedio(): void;
}

/**
 * Lo que se hace si el navegador pierde el contexto de WebGL y no lo devuelve (`alNoAlcanzar` de la vista, `vigilarContexto`): la
 * primera vez, otra vista en un lienzo nuevo, que sigue donde iba. Si no arranca, o se vuelve a perder, el mundo sin WebGL. Vale
 * para los juegos del enchufe (`enchufe.ts`) y para la carrera, que arma su 3D aparte.
 *
 * Todo pasa al terminar el cuadro: el juego termina de usar la vista que tenía, y el próximo ya es con la nueva.
 */
export function rearmarUnaVez(o: Rearmable): (motivo?: MotivoSalida, nivel?: Nivel3D) => void {
  let rearmada = false;
  const intentar = (paso: () => boolean, que: string): boolean => {
    try {
      return paso();
    } catch (err) {
      console.warn(`[3d] ${que}`, err);
      return false;
    }
  };
  return (_motivo, nivel) => queueMicrotask(() => {
    if (o.enSuFiesta?.() || o.cerrado()) return;
    intentar(() => (o.soltar(), true), "no se soltó bien");
    const otraVez = !rearmada && intentar(() => o.armar(nivel), "no volvió a arrancar");
    rearmada = true;
    if (!otraVez) o.sinRemedio();
  });
}
