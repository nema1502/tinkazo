import { LUGARES, optico } from "../logo-lugares";

/**
 * Dónde va el logo de la comunidad en las dos fotos para compartir, según su proporción (ancho sobre alto), en puntos de cada
 * foto: abajo a la izquierda, al lado de Tinkazo y lejos del nombre de quien ganó. El tamaño sale de la tabla de todos los lugares
 * (`logo-lugares.ts`). Lo usan la foto (`resultado.ts`) y la muestra de la ventana Tu logo (`ui/logo-escenas.ts`), así la muestra
 * lo enseña donde de verdad sale.
 */

export const LADO = 1080;
/** La cuadrada: el alto de lo que va debajo de la placa y el margen de los costados. */
export const BANDA = 232;
export const M = 56;
/** La vertical: hasta dónde llega lo que importa (más abajo van los botones de las aplicaciones) y su margen. */
export const FIN = 1670;
export const MV = 64;

export interface LugarDelLogo {
  x: number;
  y: number;
  w: number;
  h: number;
}

const medidas = (lugar: "foto" | "historia", proporcion: number, tope = Infinity): { w: number; h: number } => {
  const { alto, ancho } = LUGARES[lugar];
  const t = optico({ alto, ancho: Math.min(ancho, tope) }, proporcion);
  return { w: Math.round(t.w), h: Math.max(1, Math.round(t.h)) };
};

/** Lo menos que mide de alto en la cuadrada, diga lo que diga la fecha: más chico no se ve. */
export const PISO_DEL_LOGO = 48;
/** `tope` es el ancho que dejan la fecha y entre cuántos: uno muy apaisado al lado del QR se achica antes que esa letra, hasta su piso. */
export function logoEnLaCuadrada(proporcion: number, tope = Infinity): LugarDelLogo {
  const l = medidas("foto", proporcion, Math.max(tope, Math.ceil(PISO_DEL_LOGO * proporcion)));
  return { x: M, y: Math.round(LADO - BANDA + (BANDA - l.h) / 2), ...l };
}

export function logoEnLaVertical(proporcion: number, alto: number): LugarDelLogo {
  const l = medidas("historia", proporcion);
  return { x: MV, y: FIN - Math.max(alto, l.h), ...l };
}

/** Lo que mide de alto el pie de la vertical, sin contar el logo. */
export const PIE_DE_LA_VERTICAL = 124;
