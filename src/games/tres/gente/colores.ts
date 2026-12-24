/**
 * De qué color va cada cosa en el muñeco: del mismo que en la lista. La única paleta es `src/personajes/paleta.ts`, y acá solo se la
 * pasa a los lugares del 3D.
 */
import { VESTIDOR, type Clave } from "../../../personajes/clave";
import { paleta as deLaLista, paletaDeCuerpoEntero, TINTA as DE_LA_LISTA } from "../../../personajes/paleta";
import { aMedida, type Muneco } from "./a-medida";
import { TINTA, TINTAS } from "./cosas";

/** Lo que en la lista no se dibuja: hasta que alguien le elige un color, va del de otra cosa suya. */
const COMO = { barba: "pelo", media: "blanco", media2: "ropa", metal: "blanco", vivo: "ropa3" } as const;

/** La paleta de alguien: un color de 24 bits por cada lugar de `TINTA`. Con `gana`, la misma persona en dorado. */
export function paleta(clave: Clave, p: Pick<Muneco, "tonoPelo" | "tonoCuerpo" | "detalle">, gana = false): number[] {
  const suya = [...deLaLista(clave, p, gana), ...paletaDeCuerpoEntero(clave, gana)], suyos = gana ? undefined : aMedida(clave)?.colores, elegidos = gana ? [] : VESTIDOR.viste<string[]>([], clave), salida = new Array<number>(TINTAS).fill(0);
  for (const [k, i] of Object.entries(TINTA) as [keyof typeof TINTA, number][]) {
    const de = k in COMO ? COMO[k as keyof typeof COMO] : (k as Exclude<typeof k, keyof typeof COMO>), en = DE_LA_LISTA[de];
    salida[i] = parseInt(((de !== k && elegidos[i]) || elegidos[en] || suyos?.[de] || suya[en] || "#000000").slice(1), 16);
  }
  // Lo de metal, que es chiquito, va siempre gris: el cierre, el marco de unos lentes.
  salida[TINTA.metal] = 0x9aa1b2;
  return salida;
}
