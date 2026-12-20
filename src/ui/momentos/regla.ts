/**
 * La regla de los momentos de la herramienta (#626, la mesa por momentos), sin tocar la página.
 *
 * Con la bandera de la ficha por momentos (`bandera.ts`), armar un sorteo son dos momentos: la hoja (¿Quiénes participan?, tu
 * gente en renglones) y la mesa (Tu sorteo: los premios y la tecla de sellar). En la compu son una sola pantalla, la hoja a la
 * izquierda y la mesa a la derecha, y la mesa aparece con dos nombres. En el celular son dos pantallas, con la tecla siempre
 * abajo, y al pegar una lista limpia se salta solo a la mesa (la variante A). Lo que viene después (la espera, el show y el
 * resultado) ya vive en la pantalla grande y no es parte de esta regla.
 *
 * Está aparte, sin DOM ni estado, para poder probarla, igual que `../pasos.ts`.
 */

export type Momento = "lista" | "mesa";

/**
 * Cómo se llega a la mesa en el celular al pegar una lista limpia: A, sola, con la hoja plegada arriba; B, sin salto, con Seguir
 * con 12 personas encendido (un toque más). Lo elige el dueño con las capturas de las dos: cambiar esta línea cambia la regla.
 */
export const VARIANTE_DEL_CELULAR: "A" | "B" = "A";

/** Lo que la regla necesita saber del sorteo que se está armando. */
export interface EstadoDeMomentos {
  /** Cuántas personas hay en la lista. */
  nombres: number;
  /** La lista ya está sellada. */
  sellada: boolean;
  /** El resultado ya está a la vista. */
  revelado: boolean;
  /** La hoja y la mesa van juntas en una pantalla (la compu, el celular acostado, el 200 %). */
  unaPantalla?: boolean;
  /** El momento al que se fue con Seguir, Cambiar o el atrás del navegador. Sin él, el más avanzado que se puede. */
  en?: Momento;
}

const ORDEN: readonly Momento[] = ["lista", "mesa"];

/** El número del momento, para el anuncio y el indicador: la hoja es el paso 1 y la mesa el 2. */
export const numeroDe = (momento: Momento): 1 | 2 => (ORDEN.indexOf(momento) + 1) as 1 | 2;

/** El título de cada momento: la misma pregunta que oye el lector de pantalla en el anuncio. */
export const TITULO_DE: Readonly<Record<Momento, "momLista" | "momMesa">> = { lista: "momLista", mesa: "momMesa" };

/** Sin dos personas no hay sorteo: la mesa no se arma. */
export const hayMesa = (e: Pick<EstadoDeMomentos, "nombres">): boolean => e.nombres >= 2;

/**
 * En qué momento está la herramienta.
 *
 * Con la lista sellada, o con el resultado a la vista, es la mesa y ya no se vuelve a la hoja (el sorteo que sigue arma otra
 * lista y empieza sin sellar). Sin dos nombres es la hoja. En una sola pantalla, con dos nombres, es la mesa (la hoja sigue a la
 * vista a su lado). En el celular, el pedido (`en`), y sin pedido, la mesa.
 */
export function momentoDe(e: EstadoDeMomentos): Momento {
  if (e.sellada || e.revelado) return "mesa";
  if (!hayMesa(e)) return "lista";
  if (e.unaPantalla) return "mesa";
  return e.en ?? "mesa";
}

/** Lo que pasó con la lista: de cuántas personas a cuántas, si quedó un aviso y si se escribió a mano. */
export interface CambioDeLaLista {
  antes: number;
  despues: number;
  /** Quedó un aviso junto a la hoja (¿Es Rojas Nora?, repetidos, nombres cortos, un número al lado). */
  aviso: boolean;
  /** Los nombres se escribieron a mano, no se pegaron ni vinieron de un archivo. */
  aMano: boolean;
}

/**
 * ¿Se salta solo a la mesa? En el celular, con la variante A, cuando la lista estaba vacía y lo pegado o el archivo dejan una
 * lista limpia: dos nombres o más y ningún aviso. Escrita a mano, o con un aviso, todo se queda en la hoja con Seguir.
 */
export function saltaSoloALaMesa(c: CambioDeLaLista, variante: "A" | "B" = VARIANTE_DEL_CELULAR): boolean {
  return variante === "A" && c.antes === 0 && c.despues >= 2 && !c.aviso && !c.aMano;
}

/** Las claves del diccionario que usa el anuncio, para comprobar que existen en los dos idiomas. */
export const CLAVES_DE_MOMENTOS = ["momPaso", "momLista", "momMesa", "momPersonas", "momPersonaUna", "momSinNombres", "momFaltaUno", "momFaltanDos", "momAlSellar"] as const;

type Textos = (clave: (typeof CLAVES_DE_MOMENTOS)[number]) => string;

/** Una frase cerrada: la pregunta ya termina en su signo, lo demás lleva punto. */
const frase = (texto: string): string => (/[.?!]$/.test(texto) ? texto : `${texto}.`);

/** Cuántas personas, en palabras: el título de la hoja con nombres (12 personas). */
export const personas = (n: number, tx: (clave: "momPersonas" | "momPersonaUna" | "momSinNombres") => string): string =>
  n <= 0 ? tx("momSinNombres") : n === 1 ? tx("momPersonaUna") : tx("momPersonas").replace("{n}", String(n));

/**
 * Lo que oye el lector de pantalla al llegar a un momento: el paso, el título y lo que hace falta saber ahí. Se anuncia una sola
 * vez por momento. Recibe los textos (`t` de `i18n.ts`) para no depender del idioma de la página.
 */
export function anuncioDe(momento: Momento, e: EstadoDeMomentos, tx: Textos): string {
  const partes = [frase(tx("momPaso").replace("{n}", String(numeroDe(momento))))];
  if (momento === "lista") {
    partes.push(frase(tx("momLista")), frase(personas(e.nombres, tx)));
    if (e.nombres < 2) partes.push(frase(tx(e.nombres === 1 ? "momFaltaUno" : "momFaltanDos")));
  } else {
    partes.push(frase(tx("momMesa")), frase(personas(e.nombres, tx)), frase(tx("momAlSellar")));
  }
  return partes.join(" ");
}
