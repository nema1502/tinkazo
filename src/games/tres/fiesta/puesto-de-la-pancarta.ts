import type { Object3D } from "three";
import type { Atras, CajaVista, PedidoDeTela } from "./pancarta-lugar";
import type { Podio } from "./pasos";
import { anotarPancarta, pancartaAnotada, type Encuadre } from "./puente";
import type { Limite, Tribuna } from "./tribuna";

/**
 * Entre la fiesta de quien ganó y la pancarta con la marca de quien pone los premios (#749). La pancarta baja aparte y solo si el sorteo
 * lleva un logo: se anota en `puente.ts` antes del golpe, y la fiesta la planta. Sin nadie anotado, la fiesta es la de siempre. Sin three.js.
 */
export interface Pancarta {
  readonly grupo: Object3D;
  /**
   * Elige su tamaño en esta pantalla y devuelve dónde se para la gente con ella. `pedir` arma la tribuna para lo que se ve de alto con el podio
   * solo, y `cajas` dice dónde no va la cara de nadie, y `limite`, que nadie se vea más lejos ni más chico que sin marca. `base`, lo que ocupa el podio, y `techo`, hasta dónde llega el premio más alto.
   * `alLado`, con una sola persona, hasta dónde llega del lado donde no tiene su premio. `elevacion` y `vuelta`, las de la cámara. `gente`, la del juego que se queda donde estaba, o `null` si a todos los acomoda `pedir`.
   */
  acomodar(en: Encuadre, o: { readonly base: number; readonly techo: number; readonly alLado?: PedidoDeTela["alLado"]; readonly podio: readonly Podio[]; readonly elevacion: number; readonly vuelta: number; readonly gente: readonly Atras[] | null }, pedir: (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => Tribuna): Tribuna;
  /** Dónde queda en la pantalla, en píxeles, y su `z`. `null` si no entra. */
  enPantalla(alto: number): { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly z: number } | null;
  /**
   * La pone en su lugar para un cuadro. `tarimas`, de quiénes es la placa del frente: su medio, su borde de arriba y su radio. `quieta`,
   * en un aparato justo: la tela no ondea.
   */
  pintar(tau: number, o: { readonly alto: number; readonly elevacion: number; readonly quieta: boolean; readonly tarimas: readonly { readonly x: number; readonly y: number; readonly z: number; readonly radio: number; readonly alto: number }[] }): void;
  dispose(): void;
}

/**
 * La arma de modo que nada suyo corte la fiesta: es un adorno, y el momento es de quien ganó. Al primer error se va ella sola, la gente va donde iría
 * sin marca y vuelve el cartelito de la esquina. `null` si no se pudo ni armar, y entonces no se prueba otra vez.
 */
export function pancartaASalvo(hace: () => Pancarta): Pancarta | null {
  let suya: Pancarta | null = null;
  const seCayo = (err: unknown): void => {
    const cual = suya;
    suya = null;
    if (pancartaAnotada() === hace) anotarPancarta(null);
    console.warn("[pancarta] queda el logo de la esquina", err);
    try {
      if (cual) cual.grupo.visible = false;
      cual?.dispose();
    } catch {
      /* ya no se ve: lo que no se soltó se va con la página */
    }
  };
  try {
    suya = hace();
  } catch (err) {
    seCayo(err);
    return null;
  }
  return {
    grupo: suya.grupo,
    acomodar(en, o, pedir) {
      try {
        if (suya) return suya.acomodar(en, o, pedir);
      } catch (err) {
        seCayo(err);
      }
      return pedir(o.base);
    },
    enPantalla(alto) {
      try {
        return suya?.enPantalla(alto) ?? null;
      } catch (err) {
        seCayo(err);
        return null;
      }
    },
    pintar(tau, o) {
      try {
        suya?.pintar(tau, o);
      } catch (err) {
        seCayo(err);
      }
    },
    dispose: () => suya?.dispose(),
  };
}
