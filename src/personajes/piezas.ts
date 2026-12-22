/** De los dibujos en texto a los trazos con los que se arma una figura. */

import { DIBUJOS } from "./dibujos";

/** Hay dos tamaños, y el grande no es el chico ampliado: son dos dibujos con las mismas piezas. */
export type Nivel = "chico" | "grande";
/** El gesto es de un momento y lo pide quien dibuja. Sin gesto, la figura está quieta. */
export type Gesto = "saluda" | "gana" | "parpadea";
/** Un cuadro con los brazos en movimiento. Ganar es la pose de los brazos arriba, riéndose y con el resplandor. */
export interface Pose {
  /**
   * De 0, con los brazos abajo, a 1, con las manos arriba. La chica tiene tres alturas y toma la más cercana. En la grande lo del
   * medio es solo de paso: alguien quieto ahí parece que se rinde.
   */
  readonly sube: number;
  /** Sin decirlo, se ríe. */
  readonly cara?: "rie" | "sorpresa" | "contenta";
  /** El resplandor es solo de quien ganó. */
  readonly brillo?: boolean;
}

/** Un rectángulo, y cada cuánto se repite en columnas y en filas. */
export type Trazo = readonly [tono: string, x: number, y: number, ancho: number, alto: number, veces: number, dx: number, dy: number];
type Dibujo = Readonly<Record<Nivel, readonly Trazo[]>>;

/**
 * El número que guarda una letra. Se saltean la barra invertida y el acento grave, que cortarían el texto, y en lugar del punto y
 * coma va un numeral, porque el control de escritura no deja ninguno en una cadena.
 */
function numero(letra: string): number {
  if (letra === "#") return 19;
  const c = letra.charCodeAt(0);
  return c - (c > 95 ? 42 : c > 92 ? 41 : 40);
}

function leer(texto = ""): Trazo[] {
  let fila = 0;
  return (texto.match(/!.{7}|.{4}/g) ?? []).map((t) => {
    const [tono = 0, x = 0, baja = 0, ancho = 0, veces = 1, dx = 0, dy = 0] = [...t.replace("!", "")].map(numero);
    // La fila va como distancia a la del anterior, dando la vuelta en el alto de la figura grande.
    fila = (fila + baja) % 54;
    return ["ab123"[tono % 5] ?? "", x, fila, ancho, Math.floor(tono / 5) + 1, veces, dx, dy];
  });
}

const GRUPOS: ReadonlyMap<string, ReadonlyMap<string, Dibujo>> = /* @__PURE__ */ (() => new Map(DIBUJOS.split("\n").map((renglon) => {
  const [grupo = "", ...partes] = renglon.split(" "), piezas = new Map<string, Dibujo>();
  for (let i = 0; i < partes.length; i += 3) piezas.set(partes[i] ?? "", { grande: leer(partes[i + 1]), chico: leer(partes[i + 2]) });
  return [grupo, piezas];
})))();

/** Las piezas de un grupo, en su orden. */
export const nombres = (grupo: string): readonly string[] => [...(GRUPOS.get(grupo)?.keys() ?? [])];

/** El dibujo de una pieza. La que no existe no dibuja nada: así se lee no llevar nada encima. */
export const trazos = (grupo: string, cual: string | undefined, nivel: Nivel): readonly Trazo[] => GRUPOS.get(grupo)?.get(cual ?? "")?.[nivel] ?? [];
