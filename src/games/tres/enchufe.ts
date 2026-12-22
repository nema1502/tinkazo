import { auditaCon, params } from "../../state";
import { caraDelShow } from "../cara";
import { pasoIntermedio } from "../en-hora";
import { conSalidaA2D } from "../permite3d";
import { camaraDeEscena } from "./camara";
import { anotarSalida, type MotivoSalida } from "./salida-2d";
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
}

/**
 * Arma la vista 3D del juego, o devuelve null si no hay 3D o no arranca (sin WebGL, sin memoria): entonces el 2D se
 * ve como siempre. Registra el cierre: al terminar el estadio se sueltan la vista, el motor y el contexto.
 *
 * Se llama después de `mountPixi` y de armar la escena 2D. **Apagá el fondo, el suelo y las figuras del 2D solo si
 * esto devuelve algo**: si devuelve null, el lienzo transparente deja ver la página y el 2D tiene que seguir pintando.
 *
 * `alVolverA2D`: cómo vuelve el juego a su 2D en medio del show (`salida-2d.ts`). Si el 3D no alcanza en este equipo,
 * el enchufe lo anota en el navegador según el motivo (`anotarSalida`) y, al terminar el cuadro, suelta la vista y el
 * motor, vuelve el lienzo a opaco y lo llama. Hasta ahí la vista sigue contestando: el cuadro del aviso termina con sus
 * nombres y sus cajas. El juego deja de usar la vista (la pone en null) y vuelve a prender lo que apagó. Sin él, el 3D sigue
 * como antes. Con `?motor=3d` no hay salida: quien prueba pidió el 3D a propósito.
 */
export function enchufar3D<E extends EntradaBase>(S: EstadioEnchufe, montaje: Montaje3D<E> | undefined | null, alVolverA2D?: () => void): Vista3D<E> | null {
  if (!montaje) return null;
  let vista: Vista3D<E> | null = null;
  /** Ya se pasó al 2D: la vista no dibuja más ni contesta. */
  let caida = false;
  /** Llegó el aviso y la vuelta quedó para después del cuadro: un segundo aviso no hace nada. */
  let programada = false;
  /** El estadio ya cerró: no hay a qué volver. */
  let cerrado = false;
  /** La vista y el motor ya se soltaron: una sola vez, por la salida al 2D o por el cierre. */
  let soltada = false;
  const soltar = (): void => {
    if (soltada || !vista) return;
    soltada = true;
    try {
      vista.destruir();
    } catch (err) {
      console.warn("[3d] no se soltó bien", err);
    }
  };
  const volver = (motivo?: MotivoSalida): void => {
    if (programada || caida || cerrado || !vista || !alVolverA2D) return;
    programada = true;
    anotarSalida(motivo);
    // Después del cuadro en que llegó el aviso: el juego termina de usar la vista en ese cuadro y el próximo ya es 2D.
    queueMicrotask(() => {
      caida = true;
      if (cerrado) return;
      soltar();
      if (S.app) S.app.renderer.background.alpha = 1;
      alVolverA2D();
    });
  };
  const salida = alVolverA2D && conSalidaA2D(params.get("motor")) ? volver : undefined;
  try {
    vista = montaje(S.view, { tema: S.dark ? "oscuro" : "claro", auditar: auditaCon("3d"), alNoAlcanzar: salida });
  } catch (err) {
    console.warn("[3d] no arrancó, sigue el 2D", err);
    vista = null;
  }
  if (!vista) {
    // Se pidió el lienzo transparente para ver el 3D debajo; sin 3D, vuelve a ser opaco y el 2D se ve como siempre.
    if (S.app) S.app.renderer.background.alpha = 1;
    return null;
  }
  const v = vista;
  S.onCleanup(() => {
    cerrado = true;
    soltar();
  });
  // Con el show a horario, un cuadro lento se reparte en varios pasos del juego (`en-hora.ts`): el 3D se dibuja una vez
  // por cuadro, en el último paso. Lo que dibujó queda: los pasos de en medio no se ven.
  // Todo lo demás de la vista (lo propio de cada juego, como las cajas de la piñata) pasa igual.
  const frame = (e: E): void => {
    if (!caida && !pasoIntermedio() && !caraDelShow()?.tapaElJuego()) v.frame(e);
  };
  // Después de pasar al 2D, lo que quede llamando a la vista no toca un motor suelto: no dibuja y no ve a nadie.
  const nada = (): null => null;
  return new Proxy(v, {
    get(destino, clave) {
      if (clave === "frame") return frame;
      const valor: unknown = Reflect.get(destino, clave, destino);
      if (typeof valor !== "function") return valor;
      if (caida) return nada;
      return (valor as (...a: unknown[]) => unknown).bind(destino);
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
