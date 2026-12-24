/**
 * Del nombre a la clave, que es lo único que decide una figura.
 *
 * Dos maneras de escribir el mismo nombre dan la misma clave: no cuentan las tildes, las mayúsculas, los espacios de más ni los
 * caracteres que no se ven. Las letras anchas de algunos teclados y las voladas de una abreviatura cuentan como las comunes. Y dos personas que se llaman igual tienen la misma figura, a propósito: la figura es función del
 * nombre y nada más, así que sale igual en cualquier lista y en cualquier aparato, sin preguntarle a nadie.
 *
 * Recibe el nombre ya listo para mostrar. Cambiar una cuenta por el nombre de su equipo, o sacarle a una participación su
 * número, es de quien llama.
 */

import { withoutInvisibles } from "../invisibles";

declare const marca: unique symbol;

/** Un nombre que ya pasó por `clave`. El tipo propio evita dibujar con un nombre sin normalizar, que daría otra figura. */
export type Clave = string & { readonly [marca]: true };

/** Con esto empieza una línea interna de persona. No es un nombre: dibujarla le inventaría una figura a alguien. */
const LINEA_INTERNA = "p1:";

/** Separa el nombre de lo que le suma una lista (ver `lista.ts`). Ningún nombre lo trae: `clave` saca los caracteres de control. */
export const SEPARADOR = "\u0001";

/**
 * Por acá pasa todo lo que sale de un nombre: su clave, las piezas que le tocaron y sus colores. Tal cual, mientras nadie haya elegido su
 * personaje. Cuando alguien elige, `src/vestidor/registro.ts` pone acá lo que cambia el suyo. Lo elegido va escrito al final de la clave:
 * así viaja con ella a todos lados, y un dibujo guardado nunca se confunde con otro.
 */
export const VESTIDOR: {
  viste: <T extends object | string>(loSuyo: T, clave: Clave) => T;
  /** Lo mismo, en las claves de una lista. `nombres`: cada uno como se muestra, en el mismo orden. */
  lista?: (van: (Clave | null)[], nombres?: readonly unknown[]) => (Clave | null)[];
} = { viste: (x) => x };

/** Las tildes y demás signos sueltos del alfabeto latino, el griego y el cirílico, después de separarlos de su letra. */
const TILDES = /[\u0300-\u036F]/g;
/** Los caracteres de control que no separan palabras. */
const CONTROLES = /[^\P{Cc}\p{White_Space}]/gu;
/** Todo lo que se ve como un espacio, también el del braille. */
const ESPACIOS = /[\p{White_Space}\u2800]+/gu;

/** La clave de un nombre, o `null` si no hay nombre: entonces se dibuja el hueco neutro. */
export function clave(nombre: string | null | undefined): Clave | null {
  const sola = claveSola(nombre);
  return sola && VESTIDOR.viste(sola, sola);
}
/** Lo mismo, sin mirar si esa persona eligió su personaje: es con la que se arma una lista. */
export function claveSola(nombre: string | null | undefined): Clave | null {
  const limpia = withoutInvisibles(nombre ?? "").replace(CONTROLES, "").normalize("NFKD").replace(TILDES, "").toLowerCase().replace(ESPACIOS, " ").trim();
  return limpia === "" || limpia.startsWith(LINEA_INTERNA) ? null : (limpia as Clave);
}
