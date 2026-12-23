/**
 * Un icono de vinilo como SVG, para las páginas y las ventanas. Es una imagen como la de los premios, con su silueta abajo, su lugar
 * reservado y sus ojos que parpadean (`src/premios-vivos/`). Va escondido para el lector de pantalla: lo que dice está escrito al lado.
 */
import { leerImagen } from "../premios-vivos/imagen";
import { svgDe } from "../premios-vivos/svg";
import { HUELLA_DE_LOS_ICONOS, ICONOS_DE_VINILO, type IconoDeVinilo } from "./dibujos";

export const iconoSvg = (cual: IconoDeVinilo, clase: string): string => svgDe(leerImagen(`/iconos/${cual}.webp?v=${HUELLA_DE_LOS_ICONOS}`, ICONOS_DE_VINILO[cual]), `pv ${clase}`);
