import { nombreDePersona } from "./participaciones";

/**
 * Cómo se reconoce un código en una lista (docs/lista-con-codigos.md, sección 2): 32 letras del alfabeto de los códigos, con su "(1/3)" si
 * la persona tiene varias participaciones. Es una sola regla para la página de comprobar y para los paquetes, y por eso vive aparte de
 * `src/protocol/codigos.ts`: la página no necesita el resto.
 *
 * Hay bases que dan identificadores de 32 letras que solo usan números y de la A a la F. Un código así sale una vez en miles de millones:
 * sin ninguna letra de la G en adelante, es un identificador.
 */
export const esCodigo = (renglon: string): boolean => {
  const texto = nombreDePersona(renglon);
  return /^[0-9A-HJKMNP-TV-Z]{32}$/.test(texto) && /[G-Z]/.test(texto);
};

/** Con cuántas letras del comienzo se reconoce un código: las mismas que se muestran cuando no entra entero (`shortCode`). */
const COMIENZO = 8;

/** Lo que alguien escribió, como se escribe un código. La O, la I y la L no se usan en ninguno: se leen como 0 y 1, igual que en `findCode`. */
const letrasDe = (escrito: string): string => nombreDePersona(escrito).replace(/[^0-9a-z]/gi, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");

/** Si ese código empieza con lo que alguien escribió hasta ahora: con espacios o guiones en el medio y en mayúsculas o minúsculas. */
export function empiezaElCodigo(renglon: string, escrito: string): boolean {
  const letras = letrasDe(escrito);
  return letras !== "" && nombreDePersona(renglon).startsWith(letras);
}

/** Si lo que alguien escribió es ese código: entero o su comienzo. */
export const esElCodigo = (renglon: string, escrito: string): boolean => letrasDe(escrito).length >= COMIENZO && empiezaElCodigo(renglon, escrito);

/**
 * Si la lista tiene códigos. Alcanza con uno: esto dice que no se puede saber si la misma gente estuvo en otro sorteo, porque los códigos
 * son nuevos cada vez, y con pedir que lo fueran todos bastaba un nombre suelto para que no se dijera.
 */
export const tieneCodigos = (lista: readonly string[]): boolean => lista.some(esCodigo);
