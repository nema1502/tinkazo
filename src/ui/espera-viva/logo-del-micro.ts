import { logoALienzo } from "../../logo";
import { apoyo, mirarLogo } from "../../logo-apoyo";
import { logoDelSorteo } from "../logo-sorteo";

/** El color de la placa del micro donde va el logo. */
const COSTADO = "#f6e7d3";

/**
 * El logo de quien organiza para el costado de un micro (#773): entra entero en su lugar y nunca se deforma. Es el del sello, el
 * mismo de la barra de arriba. Sin logo, `null`. Vive aparte del viaje para no llevar las piezas del logo al celular de quien
 * mira, que no lo recibe.
 *
 * La placa entera toma el color que ese logo necesita: el suyo si trae fondo, y uno que lo salve si en la crema se perdería. Así no queda
 * un recuadro adentro de otro, y el logo va tan grande como entra: del archivo se usa lo que tiene tinta, sin su aire.
 */
export function logoDelMicro(): ((alto: number) => HTMLElement) | null {
  const logo = logoDelSorteo();
  if (!logo) return null;
  return (alto) => {
    const lienzo = document.createElement("canvas");
    void logoALienzo(logo).then((fuente) => {
      if (!fuente) return;
      const { tinta, placa, forma } = mirarLogo(fuente);
      // Con fondo propio: un rectángulo lleno, también si tiene las puntas redondas. Un escudo o un círculo no: esa es su forma.
      const conFondo = !!placa.color && (forma === "placa" || (forma === "suelto" && tinta.densidad > 0.93)), salva = forma === "suelto" && !conFondo ? apoyo(tinta, COSTADO) : null;
      const [x0, y0, x1, y1] = (conFondo || !placa.color ? placa.tinta : null) ?? [0, 0, 1, 1], ancho = (x1 - x0) * fuente.width, de = (y1 - y0) * fuente.height;
      // El tamaño lo pone el micro: acá queda solo la imagen, con su proporción.
      const color = typeof salva === "string" ? salva : conFondo ? placa.color : null, aire = color ? 0.1 : 0.02;
      const mide = Math.min(alto * 1.5 * Math.min(3, devicePixelRatio || 1), Math.max(de, 2 * alto)), k = Math.min(mide / de, (alto * 15) / ancho);
      lienzo.width = Math.max(1, Math.round((ancho + 2 * aire * de) * k));
      lienzo.height = Math.max(1, Math.round(de * (1 + 2 * aire) * k));
      const c = lienzo.getContext("2d");
      if (!c) return;
      c.imageSmoothingQuality = "high";
      c.drawImage(fuente, x0 * fuente.width, y0 * fuente.height, ancho, de, aire * de * k, aire * de * k, ancho * k, de * k);
      if (color) lienzo.closest<HTMLElement>(".mi-micro")?.style.setProperty("--placa", color);
    });
    return lienzo;
  };
}
