/**
 * De qué color va cada cosa en el muñeco: del mismo que en la lista. La única paleta es `src/personajes/paleta.ts`, y acá solo se la
 * pasa a los lugares del 3D.
 */
import { VESTIDOR, type Clave } from "../../../personajes/clave";
import { paleta as deLaLista, paletaDeCuerpoEntero, TINTA as DE_LA_LISTA } from "../../../personajes/paleta";
import { aMedida, type Muneco } from "./a-medida";
import { TINTA, TINTAS } from "./cosas";

/** La paleta de alguien: un color de 24 bits por cada lugar de `TINTA`. Con `gana`, la misma persona en dorado. */
export function paleta(clave: Clave, p: Pick<Muneco, "tonoPelo" | "tonoCuerpo" | "detalle">, gana = false): number[] {
  const suya = [...deLaLista(clave, p, gana), ...paletaDeCuerpoEntero(clave, gana)], suyos = gana ? undefined : aMedida(clave)?.colores, elegidos = gana ? [] : VESTIDOR.viste<string[]>([], clave), salida = new Array<number>(TINTAS).fill(0);
  for (const [k, i] of Object.entries(TINTA) as [keyof typeof TINTA, number][]) salida[i] = parseInt((elegidos[DE_LA_LISTA[k]] ?? suyos?.[k] ?? suya[DE_LA_LISTA[k]] ?? "#000000").slice(1), 16);
  return salida;
}
