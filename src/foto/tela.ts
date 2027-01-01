import { type Caja, MARCO } from "./escena";
import type { Figura, Pieza } from "./medir";

/**
 * Dónde va en la foto la pancarta de quien pone los premios (#749): atrás de quienes ganaron y por encima de lo que levantan, la misma de la
 * pantalla. No toca el lienzo: la pinta `pancarta.ts`, que baja aparte y solo si la foto lleva un logo.
 */

/** Lo que sobresale de la tela, en partes de su alto: arriba la punta de los palos, y a cada costado los palos con sus cintas. */
export const SOBRESALE = { arriba: 0.22, costado: 0.4 } as const;
/** Lo mismo a un costado, hasta el palo y sin las cintas. */
const PALO = 0.19;
/** Entre la tela y el premio que está más alto. */
const AIRE = 8;
/** Hasta qué altura llega una persona con su premio en alto, en cuadritos: menos que su marco, que tiene aire arriba. */
const LLEGA = { grande: 74, chico: 24 } as const;
/** Quien ganó solo tiene su premio a la derecha: hasta dónde llega su gorro, con su brillo, y a qué distancia de su medio empieza el premio. En cuadritos. */
const GORRO = 66, EMPIEZA_SU_PREMIO = 14;

export interface ZonaDeLaTela {
  /** Desde dónde puede empezar. */
  readonly y0: number;
  /** Lo más que mide: de ancho, en partes de la foto, y de alto. Y lo que alcanza y lo mínimo, también de alto. */
  readonly ancho: number;
  readonly tope: number;
  readonly alcanza: number;
  readonly minimo: number;
}
export type PiezaTela = Extract<Pieza, { tipo: "tela" }>;

/** Lo más alto de la gente. */
export const lomoDe = (figuras: readonly Figura[]): number => Math.min(...figuras.map((g) => g.y - (g.gesto === "gana" ? LLEGA[g.nivel] : MARCO[g.nivel].quieta.alto) * g.celda));

/**
 * La tela más grande que entra entre lo de arriba y la gente, al medio de la foto de `W` de ancho. `r`, lo que mide de ancho por cada alto.
 * `cajas`, lo que ya hay arriba: la etiqueta o el nombre del evento. Va entre ellas o debajo, lo que la deje más grande. Con una sola persona entra
 * también del lado donde no tiene su premio, más abajo: va ahí si queda bastante más grande. `publico`, dónde empieza la gente de los costados.
 */
export function telaEntre(r: number, W: number, figuras: readonly Figura[], piso: number, cajas: readonly Caja[], z: ZonaDeLaTela, publico = Infinity): PiezaTela | null {
  const hasta = lomoDe(figuras) - AIRE, alto = (y0: number, medio: number): number => Math.min(z.tope, (z.ancho * W) / r, (2 * medio) / (r + 2 * SOBRESALE.costado), (hasta - y0) / (1 + SOBRESALE.arriba));
  const cerca = Math.min(W / 2, ...cajas.map((c) => Math.max(c.x - W / 2, W / 2 - c.x - c.w))), debajo = Math.max(z.y0, ...cajas.map((c) => c.y + c.h));
  const h = Math.floor(Math.max(alto(z.y0, cerca - 6), alto(debajo, W / 2 - 6)));
  const [sola] = figuras;
  if (sola && figuras.length === 1 && sola.nivel === "grande" && sola.gesto === "gana" && sola.premio) {
    const pie = Math.min(sola.y - GORRO * sola.celda, publico) - AIRE, fin = sola.x + EMPIEZA_SU_PREMIO * sola.celda, tope = Math.max(z.y0, ...cajas.filter((c) => c.x < fin).map((c) => c.y + c.h));
    const suyo = Math.floor(Math.min(z.tope, (z.ancho * W) / r, (fin - 6) / (r + PALO + SOBRESALE.costado), (pie - tope) / (1 + SOBRESALE.arriba)));
    if (suyo >= z.minimo && suyo > 1.15 * h) {
      const w = Math.round(suyo * r);
      return { tipo: "tela", x: Math.min(Math.round((W - w) / 2), Math.floor(fin - PALO * suyo - w)), y: Math.round(pie - suyo), w, h: suyo, piso };
    }
  }
  if (!(h >= z.minimo)) return null;
  const w = Math.round(h * r);
  return { tipo: "tela", x: Math.round((W - w) / 2), y: Math.round(hasta - h), w, h, piso };
}
/** Todo lo que ocupa, con sus palos: ahí no cae ningún papelito. */
export const cajaDeLaTela = ({ x, y, w, h }: PiezaTela): Caja => ({ x: x - SOBRESALE.costado * h, y: y - SOBRESALE.arriba * h, w: w + 2 * SOBRESALE.costado * h, h: h * (1 + SOBRESALE.arriba) });
