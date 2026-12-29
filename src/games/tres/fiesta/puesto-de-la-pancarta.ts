import type { Object3D } from "three";
import type { Atras, CajaVista } from "./pancarta-lugar";
import type { Podio } from "./pasos";
import type { Encuadre } from "./puente";
import type { Limite, Tribuna } from "./tribuna";

/**
 * Entre la fiesta de quien ganó y la pancarta con la marca de quien pone los premios (#749). La pancarta baja aparte y solo si el sorteo
 * lleva un logo: se anota acá antes del golpe, y la fiesta la planta. Sin nadie anotado, la fiesta es la de siempre. Sin three.js.
 */
export interface Pancarta {
  readonly grupo: Object3D;
  /**
   * Elige su tamaño en esta pantalla y devuelve dónde se para la gente con ella. `pedir` arma la tribuna para lo que se ve de alto con el podio
   * solo, y `cajas` dice dónde no va la cara de nadie, y `limite`, cuánto le puede sacar la marca a la gente. `base`, lo que ocupa el podio, y `techo`, hasta dónde llega el premio más alto.
   * `elevacion` y `vuelta`, las de la cámara. `gente`, la del juego que se queda donde estaba, o `null` si a todos los acomoda `pedir`.
   */
  acomodar(en: Encuadre, o: { readonly base: number; readonly techo: number; readonly podio: readonly Podio[]; readonly elevacion: number; readonly vuelta: number; readonly gente: readonly Atras[] | null }, pedir: (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => Tribuna): Tribuna;
  /** Dónde queda en la pantalla, en píxeles, y su `z`. `null` si no entra. */
  enPantalla(alto: number): { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly z: number } | null;
  /**
   * La pone en su lugar para un cuadro. `tarimas`, de quiénes es la placa del frente: su medio, su borde de arriba y su radio. `quieta`,
   * en un aparato justo: la tela no ondea.
   */
  pintar(tau: number, o: { readonly alto: number; readonly elevacion: number; readonly quieta: boolean; readonly tarimas: readonly { readonly x: number; readonly y: number; readonly z: number; readonly radio: number; readonly alto: number }[] }): void;
  dispose(): void;
}
let anotada: (() => Pancarta) | null = null;
export const anotarPancarta = (hace: (() => Pancarta) | null): void => void (anotada = hace);
export const pancartaAnotada = (): (() => Pancarta) | null => anotada;
