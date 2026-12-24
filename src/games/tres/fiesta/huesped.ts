import { vigilarContexto } from "../salida-2d";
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

/**
 * `vigila`: nadie más mira si a la vista se le va la placa (la carrera, que arma su 3D sin el enchufe). Lo mira esto: en la fiesta
 * sigue la escena en cuadritos, y si se fue antes del golpe la fiesta ya no se abre ahí, que quedaría en blanco.
 */
export function hospedar<E extends { readonly t: number }>(op: { vista(): VistaConFiesta | null; soltar(): void; vigila?: boolean }): Huesped<E> {
  let ultima: E | null = null, caja: HTMLElement | null = null, avisa: (() => void) | undefined, tau = 0, ultimo: Encuadre | null = null;
  /** La hora del juego y la de la fiesta en que cerró el estadio: desde ahí el mundo sigue con la de la fiesta. */
  let cierre: { t: number; tau: number } | null = null, mia: FiestaAbierta | null = null;
  /** El golpe cae en el medio de un cuadro del juego, que todavía no terminó de decir dónde está todo: se dibuja cuando lo dice. */
  let espera = false;
  /** El lienzo del juego. Se recuerda: entre una pantalla y la otra queda un momento fuera de la página. */
  let suyo: HTMLElement | null = null;
  const lienzo = (): HTMLElement | null => suyo ?? document.getElementById("tres-canvas");
  /** La placa se fue y no volvió. */
  let perdida = false, dejarDeVigilar: (() => void) | null = null;
  const puede = (): boolean => !perdida && !!op.vista()?.festejo;
  /** Lo que se armó de antemano, y en qué vista. Si la placa se pierde en el juego, la que la reemplaza lo arma otra vez. */
  let pedido: Parameters<FiestaDelMundo["preparar"]> | null = null, armada: FiestaDelMundo | null = null;
  const armar = (): void => {
    const festejo = op.vista()?.festejo;
    if (!pedido || !festejo || festejo === armada || !puede()) return;
    armada = festejo;
    festejo.preparar(...pedido);
  };
  /** Ya se soltó, y en su lugar quedó el último cuadro. */
  let quieta = false;
  /**
   * Sin la placa el lienzo no se ve (`esconderSinPlaca`). Con el estadio cerrado, detrás está la página, que en el tema claro es papel:
   * mientras dura, detrás va la noche del show (`--sg-noche`, `show.css`).
   */
  let aOscuras = false;
  const deNoche = (si: boolean): void => {
    aOscuras = si;
    if (caja) caja.style.backgroundColor = si ? "#171126" : "";
  };
  const sinPlaca = (): void => deNoche(true);
  /** La placa volvió con el lienzo en blanco. Con el movimiento apagado nadie más lo dibujaría. */
  const redibujar = (): void => {
    if (mia && ultimo && !mia.cuadro(tau, ultimo)) avisa?.();
    deNoche(false);
  };
  const mudar = (): void => {
    const c = lienzo();
    if (c && caja && c.parentElement !== caja) caja.prepend(c);
  };
  const anotacion = {
    puede,
    preparar(...a: Parameters<FiestaDelMundo["preparar"]>): void {
      pedido = a;
      armar();
    },
    abrir(ganan: Parameters<FiestaDelMundo["empezar"]>[0], juego: string): FiestaAbierta | null {
      const festejo = op.vista()?.festejo;
      if (!festejo || !ultima || mia || !puede()) return null;
      try {
        armar();
        festejo.empezar(ganan, juego);
      } catch (err) {
        console.warn("[fiesta] queda la escena de siempre", err);
        return null;
      }
      suyo = lienzo();
      suyo?.addEventListener("webglcontextlost", sinPlaca);
      suyo?.addEventListener("webglcontextrestored", redibujar);
      mia = {
        cuadro(t: number, en: Encuadre): boolean {
          if (quieta) return true;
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
        alojar(donde, alCaer) {
          caja = donde;
          avisa = alCaer;
          deNoche(aOscuras);
          if (cierre) mudar();
        },
        congelar() {
          const c = lienzo();
          // El cuadro y su copia van juntos: la placa borra lo que dibujó en cuanto lo muestra.
          if (mia && cierre && ultimo && caja && c instanceof HTMLCanvasElement && c.parentElement === caja && mia.cuadro(tau, ultimo)) {
            const foto = document.createElement("canvas");
            foto.className = "sg-foto-del-mundo";
            foto.width = c.width;
            foto.height = c.height;
            foto.getContext("2d")?.drawImage(c, 0, 0);
            c.before(foto);
            quieta = true;
          }
          mia?.soltar();
        },
        soltar() {
          if (!mia) return;
          mia = null;
          suyo?.removeEventListener("webglcontextlost", sinPlaca);
          suyo?.removeEventListener("webglcontextrestored", redibujar);
          deNoche(false);
          if (fiestaAbierta()) anotarFiesta(null);
          op.vista()?.festejo?.soltar();
          // Antes de que cierre el estadio, el juego es de él y lo suelta él.
          if (!cierre) return;
          dejarDeVigilar?.();
          op.soltar();
        },
      };
      espera = true;
      anotarFiesta(mia);
      return mia;
    },
  };
  anotarMundo(anotacion);
  const seCayo = (): boolean => {
    if (!mia) return false;
    const de = mia;
    cierre ??= { t: 0, tau: 0 };
    de.soltar();
    avisa?.();
    return true;
  };
  return {
    llega(e) {
      ultima = e;
      const suLienzo = op.vigila && !dejarDeVigilar ? lienzo() : null;
      if (suLienzo) dejarDeVigilar = vigilarContexto(suLienzo, () => {
        perdida = true;
        seCayo();
      });
      if (!mia) armar();
      if (mia && espera) {
        espera = false;
        if (ultimo && !mia.cuadro(tau, ultimo)) avisa?.();
      }
      return mia === null;
    },
    seQueda() {
      anotarMundo(null);
      if (!mia || !ultima) {
        dejarDeVigilar?.();
        return false;
      }
      cierre = { t: ultima.t, tau };
      espera = false;
      mudar();
      // Un lienzo que cambia de lugar se queda en blanco hasta que se lo vuelve a dibujar, y con el movimiento apagado nadie lo haría.
      redibujar();
      return true;
    },
    seCayo,
  };
}
