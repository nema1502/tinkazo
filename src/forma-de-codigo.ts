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

/**
 * Si la lista tiene códigos. Alcanza con uno: esto dice que no se puede saber si la misma gente estuvo en otro sorteo, porque los códigos
 * son nuevos cada vez, y con pedir que lo fueran todos bastaba un nombre suelto para que no se dijera.
 */
export const tieneCodigos = (lista: readonly string[]): boolean => lista.some(esCodigo);
