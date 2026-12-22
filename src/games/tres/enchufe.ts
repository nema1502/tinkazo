import { auditaCon } from "../../state";
import { caraDelShow } from "../cara";
import { pasoIntermedio } from "../en-hora";
import { camaraDeEscena } from "./camara";
import type { Nivel3D } from "./calidad";
import { hospedar } from "./fiesta/huesped";
import { cerrarLaFiesta } from "./fiesta/puente";
import type { EntradaBase, Montaje3D, Vista3D } from "./tipos";

/**
 * Lo que el archivo de un juego en 2D usa para hablar con su 3D. No importa three.js ni el motor: pesa unas pocas líneas
 * y puede estar en el trozo del juego sin traer nada del 3D.
 *
 * El 2D sigue decidiendo todo. Con el 3D prendido, el lienzo de PixiJS queda transparente (`mountPixi(..., {
 * transparente: true })`), el 2D apaga su fondo y su suelo, y cada cuadro le pasa a la vista lo que ya puso.
 */

/** Lo mínimo del estadio de PixiJS que se usa acá. */
export interface EstadioEnchufe {
  view: HTMLCanvasElement;
  /** `S.app`: si no hay 3D, el fondo del lienzo (que se pidió transparente) vuelve a pintarse. */
  app?: { renderer: { background: { alpha: number } } };
  dark: boolean;
  scene: { pivot: { x: number; y: number }; position: { x: number; y: number }; scale: { x: number }; rotation: number };
  sw(): number;
  sh(): number;
  u(): number;
  onCleanup(fn: () => void): void;
  /** El 3D se cayó y no volvió: el show sigue en el mundo sin WebGL. */
  sin3D?(): void;
}

/**
 * Arma la vista 3D del juego, o devuelve null si el 3D no arranca. Registra el cierre: al terminar el estadio se sueltan la
 * vista, el motor y el contexto.
 *
 * Se llama después de `mountPixi` y de armar la escena. **Apagá el fondo, el suelo y las figuras del 2D solo si esto devuelve
 * algo**: con null, el estadio pone el mundo sin WebGL encima (`mundo/relevo.ts`) y el juego corre igual debajo.
 *
 * Si en medio del show el navegador pierde el contexto de WebGL y no lo devuelve (`vigilarContexto`), la vista se arma otra vez
 * en un lienzo nuevo, con un nivel menos de calidad, y sigue en el cuadro siguiente donde iba, porque es una función de la hora del juego. Si no arranca, o se
 * vuelve a perder, sigue el mundo sin WebGL (`S.sin3D`). Un equipo lento no pasa por acá: baja de calidad (`calidad.ts`).
 *
 * `_volver` ya no se llama: es la vuelta al dibujo en dos dimensiones, que ningún show usa. Se va con ese dibujo.
 */
export function enchufar3D<E extends EntradaBase>(S: EstadioEnchufe, montaje: Montaje3D<E> | undefined | null, _volver?: () => void): Vista3D<E> | null {
  if (!montaje) return null;
  let vista: Vista3D<E> | null = null;
  /** El estadio ya cerró: no hay nada que rearmar. */
  let cerrado = false;
  let rearmada = false;
  const soltar = (): void => {
    const v = vista;
    vista = null;
    try {
      v?.destruir();
    } catch (err) {
      console.warn("[3d] no se soltó bien", err);
    }
  };
  const fiesta = hospedar<E>({ vista: () => vista, soltar });
  const armar = (veniaDe?: Nivel3D): void => {
    // La del premio anterior suelta su contexto: nunca hay dos a la vez.
    cerrarLaFiesta();
    try {
      vista = montaje(S.view, { tema: S.dark ? "oscuro" : "claro", auditar: auditaCon("3d"), alNoAlcanzar: perdida, veniaDe });
    } catch (err) {
      console.warn("[3d] no arrancó", err);
      vista = null;
    }
  };
  // Al terminar el cuadro: el juego termina de usar la vista que tenía, y el próximo ya es con la nueva.
  const perdida = (_motivo?: unknown, nivel?: Nivel3D): void => queueMicrotask(() => {
    // En la fiesta no se rearma: la pantalla de quien ganó sigue en cuadritos.
    if (fiesta.seCayo()) {
      soltar();
      return;
    }
    if (cerrado) return;
    soltar();
    if (!rearmada) {
      rearmada = true;
      armar(nivel);
    }
    if (!vista) S.sin3D?.();
  });
  armar();
  if (!vista) {
    if (S.app) S.app.renderer.background.alpha = 1;
    return null;
  }
  S.onCleanup(() => {
    cerrado = true;
    if (!fiesta.seQueda()) soltar();
  });
  // Un cuadro lento se reparte en varios pasos del juego (`cuadros-parejos.ts`, `en-hora.ts`): el 3D se dibuja una vez por
  // cuadro, en el último. Todo lo demás de la vista (lo propio de cada juego, como las cajas de la piñata) pasa igual.
  const frame = (e: E): void => {
    if (fiesta.llega(e) && !pasoIntermedio() && !caraDelShow()?.tapaElJuego()) vista?.frame(e);
  };
  // Sin vista (se perdió y ahora dibuja el mundo), lo que quede preguntando no ve a nadie.
  const nada = (): null => null;
  return new Proxy(vista as Vista3D<E>, {
    get(primera, clave) {
      if (clave === "frame") return frame;
      const valor: unknown = Reflect.get(vista ?? primera, clave, vista ?? primera);
      if (typeof valor !== "function") return valor;
      if (!vista) return nada;
      return (valor as (...a: unknown[]) => unknown).bind(vista);
    },
  });
}

/**
 * La parte de la entrada que es igual en todos los juegos: la hora, el tamaño de la pantalla, la unidad y la cámara
 * del director. Se llama en el cuadro DESPUÉS de `cam.apply(S.scene, ...)`, que es cuando la escena ya trae el
 * acercamiento de emoción, el golpe, el "pum" de un choque, el sacudón y lo que corrigió la guardia del ganador.
 */
export function entradaBase(S: Pick<EstadioEnchufe, "scene" | "sw" | "sh" | "u">, t: number): EntradaBase {
  const w = S.sw(), h = S.sh();
  return { t, w, h, u: S.u(), cam: camaraDeEscena(S.scene, w, h) };
}
