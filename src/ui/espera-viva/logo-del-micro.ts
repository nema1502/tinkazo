import { logoALienzo } from "../../logo";
import { pintarPose, posar } from "../logo-pieza";
import { logoDelSorteo } from "../logo-sorteo";

/** El color del costado del micro donde va el logo. Un logo que ahí se perdería lleva su propia placa, como en todos lados. */
const COSTADO = "#fff6e9";

/**
 * El logo de quien organiza para el costado de un micro (#773): entra entero en su lugar y nunca se deforma. Es el del sello, el
 * mismo de la barra de arriba. Sin logo, `null`. Vive aparte del viaje para no llevar las piezas del logo al celular de quien
 * mira, que no lo recibe.
 */
export function logoDelMicro(): ((alto: number) => HTMLElement) | null {
  const logo = logoDelSorteo();
  if (!logo) return null;
  return (alto) => {
    const lienzo = document.createElement("canvas");
    void logoALienzo(logo).then((fuente) => {
      if (!fuente) return;
      pintarPose(lienzo, fuente, posar(fuente, COSTADO, { alto: alto * 1.5, ancho: alto * 5 }));
      // El tamaño lo pone el micro: acá queda solo la imagen, con su proporción.
      lienzo.removeAttribute("style");
    });
    return lienzo;
  };
}
