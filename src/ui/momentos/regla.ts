/**
 * La regla de los momentos de la herramienta (#626), sin tocar la página.
 *
 * Con la bandera de la ficha por momentos (`bandera.ts`), armar un sorteo son tres momentos con una sola cosa para
 * hacer en cada uno: la lista (¿Quiénes participan?), los premios (¿Qué se sortea?) y todo listo, donde se sella.
 * Lo que viene después (la espera, el show de cada premio y el resultado) ya vive en la pantalla grande y no es
 * parte de esta regla. Está aparte, sin DOM ni estado, para poder probarla, igual que `../pasos.ts`.
 */

export type Momento = "lista" | "premios" | "listo";

/** Lo que la regla necesita saber del sorteo que se está armando. */
export interface EstadoDeMomentos {
  /** Cuántas personas hay en la lista. */
  nombres: number;
  /** Cuántos premios hay, uno por ganador, en el orden en que se sortean. Son los renglones de verdad, sin recortar a la lista. */
  premios: number;
  /**
   * Algo de los premios frena aunque alcancen las personas: un renglón vacío entre premios escritos, un premio que no entra en
   * lo que se sella o más premios de los que admite la red. Lo dice la página al lado de Seguir.
   */
  premiosFrenan?: boolean;
  /** Quien organiza ya confirmó los premios (tocó Seguir en ese momento). */
  listo: boolean;
  /** La lista ya está sellada. */
  sellada: boolean;
  /** El resultado ya está a la vista. */
  revelado: boolean;
  /** El momento al que se fue con Seguir, Volver o el atrás del navegador. Sin él, el más avanzado que se puede. */
  en?: Momento;
}

const ORDEN: readonly Momento[] = ["lista", "premios", "listo"];

/** El número del momento, de 1 a 3, para el anuncio y el indicador. */
export const numeroDe = (momento: Momento): 1 | 2 | 3 => (ORDEN.indexOf(momento) + 1) as 1 | 2 | 3;

/** El título de cada momento: la misma pregunta que oye el lector de pantalla en el anuncio. */
export const TITULO_DE: Readonly<Record<Momento, "momLista" | "momPremios" | "momListo">> = { lista: "momLista", premios: "momPremios", listo: "momListo" };

/**
 * ¿Se puede pasar del momento al que sigue? Sin dos personas no hay sorteo, no hay más premios que personas y lo que frena en
 * los premios (`premiosFrenan`) se arregla antes de llegar a todo listo.
 */
export function puedeSeguirDesde(momento: Momento, e: EstadoDeMomentos): boolean {
  if (momento === "lista") return e.nombres >= 2;
  if (momento === "premios") return e.nombres >= 2 && e.premios >= 1 && e.premios <= e.nombres && e.premiosFrenan !== true;
  return false;
}

/**
 * En qué momento está la herramienta.
 *
 * Con la lista sellada, o con el resultado a la vista, lo armado queda fijo: es todo listo y ya no se vuelve a la
 * lista ni a los premios (el sorteo que sigue arma otra lista y empieza sin sellar). Antes de sellar, el momento es
 * el pedido (`en`) pero nunca uno al que todavía no se puede llegar: sin dos nombres es la lista, y todo listo pide
 * los premios confirmados.
 */
export function momentoDe(e: EstadoDeMomentos): Momento {
  if (e.sellada || e.revelado) return "listo";
  let techo: Momento = "lista";
  if (puedeSeguirDesde("lista", e)) techo = e.listo && puedeSeguirDesde("premios", e) ? "listo" : "premios";
  if (!e.en) return techo;
  return ORDEN.indexOf(e.en) < ORDEN.indexOf(techo) ? e.en : techo;
}

/** Las claves del diccionario que usa el anuncio, para comprobar que existen en los dos idiomas. */
export const CLAVES_DE_MOMENTOS = [
  "momPaso",
  "momLista",
  "momPremios",
  "momListo",
  "momPersonas",
  "momPersonaUna",
  "momSinNombres",
  "momFaltaUno",
  "momFaltanDos",
  "momPremiosN",
  "momPremioUno",
  "momSinPremios",
  "momMasPremios",
  "momAlSellar",
] as const;

type Textos = (clave: (typeof CLAVES_DE_MOMENTOS)[number]) => string;

/** Una frase cerrada: la pregunta ya termina en su signo, lo demás lleva punto. */
const frase = (texto: string): string => (/[.?!]$/.test(texto) ? texto : `${texto}.`);

const personas = (n: number, tx: Textos): string =>
  n <= 0 ? tx("momSinNombres") : n === 1 ? tx("momPersonaUna") : tx("momPersonas").replace("{n}", String(n));

const premios = (n: number, tx: Textos): string =>
  n <= 0 ? tx("momSinPremios") : n === 1 ? tx("momPremioUno") : tx("momPremiosN").replace("{n}", String(n));

/**
 * Lo que oye el lector de pantalla al llegar a un momento: el paso, el título y lo que hace falta saber ahí. Se
 * anuncia una sola vez por momento. Recibe los textos (`t` de `i18n.ts`) para no depender del idioma de la página.
 */
export function anuncioDe(momento: Momento, e: EstadoDeMomentos, tx: Textos): string {
  const partes = [frase(tx("momPaso").replace("{n}", String(numeroDe(momento))))];
  if (momento === "lista") {
    partes.push(frase(tx("momLista")), frase(personas(e.nombres, tx)));
    if (e.nombres < 2) partes.push(frase(tx(e.nombres === 1 ? "momFaltaUno" : "momFaltanDos")));
  } else if (momento === "premios") {
    partes.push(frase(tx("momPremios")), frase(premios(e.premios, tx)));
    if (e.premios > e.nombres) partes.push(frase(tx("momMasPremios")));
  } else {
    partes.push(frase(tx("momListo")), frase(`${personas(e.nombres, tx)}, ${premios(e.premios, tx)}`), frase(tx("momAlSellar")));
  }
  return partes.join(" ");
}
