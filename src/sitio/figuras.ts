/** Las figuras y los premios de quien ganó, en el navegador. Leen lo que la página ya comprobó y escribió: no deciden nada. */
import { getLang, texto } from "../idioma";
import { clave } from "../personajes/clave";
import { figuraSvg } from "../personajes/svg";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { conPremio } from "./piezas";

/** El dibujo del premio que dice un renglón, sin su «Se lleva» adelante. Sin premio escrito, la caja sorpresa. */
export function dibujoDelPremio(renglon: string): Dibujo {
  const rotulo = texto("winsPrize");
  return cualPremio(renglon.startsWith(rotulo) ? renglon.slice(rotulo.length) : renglon, getLang());
}

/** Hasta tres personas con lo suyo en alto. En oro, solo si quedó comprobado. */
export const ganadores = (nombres: readonly string[], premio: Dibujo, oro: boolean): string => nombres.slice(0, 3).map((n) => conPremio(n, premio, { oro })).join("");

/** Alguien con el paquete de su regalo en alto, sin abrir: lo que hay adentro no lo sabe nadie. */
export const conSuRegalo = (nombre: string): string => conPremio(nombre, "sorpresa");

export const figuraChica = (nombre: string): string => figuraSvg(clave(nombre), "chico");
