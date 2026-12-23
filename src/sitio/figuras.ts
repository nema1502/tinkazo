/** Las figuras y los premios de quien ganó, en el navegador. Leen lo que la página ya comprobó y escribió: no deciden nada. */
import { getLang, texto } from "../idioma";
import { hayLineasDePersona } from "../campana/forma-de-lista";
import { nombreDePersona } from "../participaciones";
import { clave, type Clave } from "../personajes/clave";
import { figuraSvg } from "../personajes/svg";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { alistarLaGente, quienEsQuien } from "../quien-es-quien";
import { conPremio } from "./piezas";

/**
 * El personaje de cada quien según la lista sellada: el mismo con el que jugó (`../quien-es-quien.ts`). Con la lista de una campaña de
 * personas la página no sabe los nombres, y a un lugar no se le inventa una cara: va el hueco neutro.
 */
export function losDeLaLista(lineas: readonly string[]): (dice: string) => Clave | null {
  const gente = quienEsQuien(lineas), sinNombres = hayLineasDePersona(lineas);
  return (dice) => {
    if (gente.esta(dice)) return gente.clave(dice);
    if (sinNombres) return null;
    // La página junta las participaciones de una persona también cuando el juego las mostró sueltas: va la primera.
    const suya = lineas.find((l) => nombreDePersona(l) === dice);
    return suya === undefined ? clave(dice) : gente.clave(suya);
  };
}

/** Lo mismo cuando la lista puede ser larga: se arma de a tramos y la página sigue respondiendo. */
export const conLaLista = (lineas: readonly string[]): Promise<(dice: string) => Clave | null> => alistarLaGente(lineas).then(() => losDeLaLista(lineas));

/** El dibujo del premio que dice un renglón, sin su «Se lleva» adelante. Sin premio escrito, la caja sorpresa. */
export function dibujoDelPremio(renglon: string): Dibujo {
  const rotulo = texto("winsPrize");
  return cualPremio(renglon.startsWith(rotulo) ? renglon.slice(rotulo.length) : renglon, getLang());
}

/** Hasta tres personas con lo suyo en alto. En oro, solo si quedó comprobado. */
export const ganadores = (nombres: readonly string[], premio: Dibujo, oro: boolean, lista: readonly string[] = nombres): string => {
  const de = losDeLaLista(lista);
  return nombres.slice(0, 3).map((n) => conPremio(null, premio, { oro, de: de(n) })).join("");
};

/** Alguien con el paquete de su regalo en alto, sin abrir: lo que hay adentro no lo sabe nadie. */
export const conSuRegalo = (nombre: string): string => conPremio(nombre, "sorpresa");

export const figuraChica = (de: Clave | null): string => figuraSvg(de, "chico");
/** Alguien que no está en la lista: su nombre a secas. */
export const figuraDelNombre = (nombre: string): string => figuraChica(clave(nombre));
