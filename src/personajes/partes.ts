/**
 * De qué parte es cada celda. La grilla dice el tono con que se arma la figura, y acá se le suma el color que le toca: la piel, el
 * pelo, el gorro, la ropa y lo que lleva. El tono no cambia: las celdas de cada persona son las de siempre.
 *
 * Una celda guarda los dos números juntos: los tres primeros bits son el tono, y lo de arriba, su lugar en la paleta (`TINTA`). El
 * lugar 0 es una línea de la cara o del borde.
 */

/** Un tono con su lugar en la paleta. */
export const conTinta = (tono: number, tinta: number): number => tonoDe(tono) + 8 * tinta;
export const tonoDe = (v: number): number => v & 7;
/** La misma parte, en otro tono. */
export const conTono = (v: number, tono: number): number => v - tonoDe(v) + tono;
export const tintaDe = (v: number): number => v >> 3;

/** El mismo lugar donde no le da la luz: la piel, el pelo y la ropa tienen su sombra, y el gorro va con la de la ropa. */
export const enSombra = (v: number): number => conTinta(v, +("02244666"[tintaDe(v)] ?? tintaDe(v)));

/**
 * El lugar en la paleta de cada letra de un dibujo, en el orden `ab13` y en base 36. La a es la tela o el pelo, la b lo que lo
 * acompaña, el 1 lo claro y el 3 lo del medio. Se busca primero la pieza y después su grupo. Donde el mismo tono son dos cosas, va
 * hasta qué altura vale lo primero (en partes del ancho) y qué son de ahí para abajo: en la gorra, la red de atrás y el pelo. En los
 * lentes, la frente que asoma y el vidrio. En las trenzas, el brillo y el moño. En el buzo, el cuello y la tela.
 */
const LUGARES: Readonly<Record<string, string>> = {
  piel: "5212",
  pelos: "3b",
  base: "3.12",
  vincha: "37",
  trenzas: "3b .5 37",
  gorros: "7873",
  gorra: "8878 .23 8873",
  chulo: "7887",
  auriculares: "7.83",
  cuerpos: "5912",
  buzo: "9.12 .78 9.15",
  saco: "5912 .8 59e2",
  poncho: "5912 .93 5a12",
  tejido: "5912 .93 5a12",
  camara: ".ced",
  mochila: ".c",
  credencial: ".dec .93 .eec",
  ojos: "..eg",
  bocas: "..ef",
  lentes: "..12 .3 ..e2",
  sol: "..1g .3 ..eg",
};

/** Con qué lugar de la paleta va cada letra de una pieza. `y` es su fila sobre el ancho de la grilla: sirve para los dos tamaños. */
export function parteDe(grupo: string, cual: string): (que: number, y: number) => number {
  const [arriba = "", desde = 9, abajo = ""] = (LUGARES[cual] ?? LUGARES[grupo] ?? (LUGARES.piel as string)).split(" ");
  return (que, y) => parseInt((y < +desde ? arriba : abajo)[que - 1] ?? "0", 36);
}
