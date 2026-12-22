import { anotarFiesta, anotarMundo, fiestaAbierta, type Encuadre, type FiestaAbierta } from "./puente";
import type { FiestaDelMundo } from "./escena";

/**
 * El juego que se queda para la fiesta (#773). Hasta el golpe, el juego en dos dimensiones le pasa cada cuadro a su vista en 3D. Desde
 * el golpe los pide la fiesta, y la vista sigue viva cuando el estadio ya se cerró: su lienzo se muda a la pantalla de quien ganó.
 *
 * Sin three.js, para que el archivo de un juego lo pueda traer sin traer el motor.
 */

/** Lo que la fiesta necesita de una vista: dibujar un cuadro, y la fiesta que arma el motor. */
export interface VistaConFiesta {
  frame(e: never): void;
  readonly festejo?: FiestaDelMundo | undefined;
}

export interface Huesped<E> {
  /** El cuadro que llega del juego. Devuelve si hay que dibujarlo: en la fiesta se guarda, y lo dibuja ella. */
  llega(e: E): boolean;
  /** El estadio se cierra. Devuelve si la vista se queda con la fiesta, y entonces nadie más la suelta. */
  seQueda(): boolean;
  /** La vista se cayó en medio de la fiesta. Devuelve si había una. */
  seCayo(): boolean;
}

export function hospedar<E extends { readonly t: number }>(op: { vista(): VistaConFiesta | null; soltar(): void }): Huesped<E> {
  let ultima: E | null = null, caja: HTMLElement | null = null, tau = 0, ultimo: Encuadre | null = null;
  /** La hora del juego y la de la fiesta en que cerró el estadio: desde ahí el mundo sigue con la de la fiesta. */
  let cierre: { t: number; tau: number } | null = null, mia: FiestaAbierta | null = null;
  /** El golpe cae en el medio de un cuadro del juego, que todavía no terminó de decir dónde está todo: se dibuja cuando lo dice. */
  let espera = false;
  /** El lienzo del juego. Se recuerda: entre una pantalla y la otra queda un momento fuera de la página. */
  let suyo: HTMLElement | null = null;
  const lienzo = (): HTMLElement | null => (suyo ??= document.getElementById("tres-canvas"));
  const mudar = (): void => {
    const c = lienzo();
    if (c && caja && c.parentElement !== caja) caja.prepend(c);
  };
  const anotacion = {
    preparar: (...a: Parameters<FiestaDelMundo["preparar"]>) => void op.vista()?.festejo?.preparar(...a),
    abrir(ganan: Parameters<FiestaDelMundo["empezar"]>[0], juego: string): FiestaAbierta | null {
      const festejo = op.vista()?.festejo;
      // En lo más justo el juego ya iba a los saltos: queda la escena en cuadritos, que no pesa nada.
      if (!festejo || !ultima || mia || lienzo()?.dataset.calidad === "minima") return null;
      try {
        festejo.empezar(ganan, juego);
      } catch (err) {
        console.warn("[fiesta] queda la escena de siempre", err);
        return null;
      }
      mia = {
        cuadro(t: number, en: Encuadre): boolean {
          const v = op.vista();
          if (!v?.festejo || !ultima || !mia) return false;
          tau = t;
          ultimo = en;
          if (espera) return true;
          try {
            v.festejo.hora(t, en);
            v.frame((cierre ? { ...ultima, t: cierre.t + Math.max(0, t - cierre.tau) } : ultima) as never);
            return true;
          } catch (err) {
            console.warn("[fiesta] sigue la escena de siempre", err);
            mia.soltar();
            return false;
          }
        },
        reunir: (todos) => {
          op.vista()?.festejo?.reunir(todos);
          if (cierre && ultima) cierre = { t: cierre.t + Math.max(0, tau - cierre.tau), tau: 0 };
          tau = 0;
        },
        podios: (alLlegar) => op.vista()?.festejo?.podios(alLlegar) ?? [],
        alojar(donde) {
          caja = donde;
          if (cierre) mudar();
        },
        soltar() {
          if (!mia) return;
          mia = null;
          if (fiestaAbierta()) anotarFiesta(null);
          op.vista()?.festejo?.soltar();
          // Antes de que cierre el estadio, el juego es de él y lo suelta él.
          if (cierre) op.soltar();
        },
      };
      espera = true;
      anotarFiesta(mia);
      return mia;
    },
  };
  anotarMundo(anotacion);
  return {
    llega(e) {
      ultima = e;
      if (mia && espera) {
        espera = false;
        if (ultimo) mia.cuadro(tau, ultimo);
      }
      return mia === null;
    },
    seQueda() {
      anotarMundo(null);
      if (!mia || !ultima) return false;
      cierre = { t: ultima.t, tau };
      espera = false;
      mudar();
      // Un lienzo que cambia de lugar se queda en blanco hasta que se lo vuelve a dibujar, y con el movimiento apagado nadie lo haría.
      if (ultimo) mia.cuadro(tau, ultimo);
      return true;
    },
    seCayo() {
      if (!mia) return false;
      const de = mia;
      cierre ??= { t: 0, tau: 0 };
      de.soltar();
      return true;
    },
  };
}
