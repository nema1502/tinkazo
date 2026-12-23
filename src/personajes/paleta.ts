/**
 * De qué color va cada cosa de una persona. La usa el dibujo de la lista. Un muñeco de cuerpo entero que sea alguien de la lista
 * tiene que tomar los colores de acá, con `paletaDeCuerpoEntero`: así lleva la misma remera y el mismo pelo en los dos.
 *
 * La ropa y el gorro van del color de esa persona (`colorDePersona`), con otros dos que los acompañan. El pelo, en castaños. La piel
 * es una sola para todos, de arcilla clara: el color de piel de nadie se dibuja ni se adivina.
 *
 * El dorado es de quien ganó y de nadie más: ningún color de los demás se le parece, y `paleta.test.ts` lo mide.
 */

import type { Clave } from "./clave";
import { COLORES, toca } from "./color";
import type { Eleccion } from "./motor";
import { LINEA } from "./tonos";

/** El lugar de cada color en la paleta de alguien. `partes.ts` los escribe en base 36: el 10 es la a. */
export const TINTA = {
  tinta: 0, piel: 1, pielSombra: 2, pelo: 3, peloSombra: 4, ropa: 5, ropaSombra: 6, gorro: 7, gorro2: 8, ropa2: 9, ropa3: 10, peloClaro: 11, cosa: 12, cosa2: 13, blanco: 14, lengua: 15, destello: 16,
  // Lo que en la lista no se ve, porque es un busto sin cachetes pintados. Sale de `paletaDeCuerpoEntero`.
  rubor: 17, pantalon: 18, zapato: 19, suela: 20,
} as const;

/**
 * Los colores que no son de `COLORES`, en un solo texto. En el orden de `COLORES` (rosa, naranja, verde agua y morado), su versión
 * clara y su sombra. Dos castaños para el pelo oscuro y uno para el claro: el pelo, su sombra y su brillo. Y al final los de quien
 * ganó, en dorado y en el orden de `TINTA`: la tinta, los dientes, la lengua y el brillo de los ojos no cambian. La piel es la más
 * clara y lo que acompaña a la ropa, más oscuro que ella: así la cara, el gorro y la guarda se siguen viendo.
 */
const OTROS = /* @__PURE__ */ (() => ("f8cf985dca8f926a41066329" + "422211643642322964a64532d96" + "feaea5c71740fc0a50fc0e91e91fecea2c71fea").match(/.../g)?.map((c) => `#${c.replace(/./g, "$&$&")}`) ?? [])();
const PELO = 8, DORADO = 16;
/** La tela sin teñir. */
const CRUDO = "#fff0dc";

/** Su color (el de `colorDePersona`), el que lo acompaña y un tercero, los tres distintos, por su lugar en `COLORES`. */
const suyos = (clave: Clave): [suyo: number, otro: number, tercero: number] => {
  const suyo = toca(clave, "color", 4), vuelta = toca(clave, "segundo", 3);
  return [suyo, (suyo + 1 + vuelta) % 4, (suyo + 1 + ((vuelta + 1) % 3)) % 4];
};

/** La paleta de alguien: un color por cada lugar de `TINTA`, hasta el destello. Con `gana`, la misma persona en dorado. */
export function paleta(clave: Clave, { tonoPelo, tonoCuerpo, detalle }: Pick<Eleccion, "tonoPelo" | "tonoCuerpo" | "detalle">, gana?: boolean): string[] {
  const [suyo, otro, tercero] = suyos(clave), base = COLORES[suyo], claro = OTROS[suyo], sombra = OTROS[4 + suyo], fuerte = COLORES[otro], suave = OTROS[otro];
  const sinTenir = !toca(clave, "crudo", 5), luce = tonoCuerpo === "claro", rubio = tonoPelo === "claro", mochila = detalle === "mochila", segundo = sinTenir ? CRUDO : suave;
  const pelo = PELO + 3 * (rubio ? 2 : toca(clave, "castano", 2));
  return [
    LINEA, "#f6c09c", "#db9872", OTROS[pelo], OTROS[pelo + 1],
    luce ? claro : base, sombra, rubio ? claro : base, rubio ? (sinTenir ? sombra : fuerte) : segundo,
    luce ? (sinTenir ? CRUDO : base) : segundo, (luce ? COLORES : OTROS)[tercero], OTROS[pelo + 2],
    mochila ? fuerte : "#2f2447", mochila ? CRUDO : suave, "#ffffff", "#ea5a70", claro,
  ].map((c, i) => ((gana && i && OTROS[DORADO + i]) || c) as string);
}

const PANTALONES = ["#34508f", "#4a2a5e", "#1f5560", "#6a3440", "#5a3b2c"] as const;

/** Lo que suma quien se ve de cuerpo entero, que va detrás de `paleta`: los cachetes, el pantalón, el zapato y su suela. */
export function paletaDeCuerpoEntero(clave: Clave, gana?: boolean): string[] {
  const [suyo, otro] = suyos(clave), pantalones = PANTALONES.filter((_, i) => i !== [3, 4, 2, 1][suyo]);
  return gana ? ["#ffab4a", "#d98e0a", "#ffd65c", "#fff3c4"] : ["#f58c76", pantalones[toca(clave, "pantalon", pantalones.length)] as string, COLORES[otro] as string, "#fff3e2"];
}
