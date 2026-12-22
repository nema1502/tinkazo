import type { Lang } from "../idioma";
import { sinNadaQueSeVea } from "../invisibles";
import { numberedLabel, prizeLabel, programLabel } from "../protocol/v3";

/**
 * La etiqueta numerada de un premio, separada del texto que se ve.
 *
 * Lo que se compromete en la red y va al recibo es «4. Taza»: el número es el del premio en el programa de la noche y no
 * cambia nunca, así dos tazas de la misma noche son dos premios, y una taza que se sortea de nuevo es la misma. Lo que se lee
 * en la pantalla, la foto y el enlace es «Taza». No se mezclan: con el número a la vista, tres premios iguales parecerían tres
 * premios distintos.
 */

/** Cómo se llama un premio que nadie nombró: lo mismo que ya muestra su casilla vacía (`prizePh` en `i18n.ts`). */
const SIN_TEXTO: { readonly [I in Lang]: string } = { es: "Premio", en: "Prize" };

/**
 * El texto de un premio como se guarda: en una sola línea, sin espacios de más. Uno en el que no se ve nada se llama Premio, en el
 * idioma con que se arma el programa, y así queda aunque después se cambie de idioma.
 */
export const textoDelPremio = (escrito: string, idioma: Lang): string => (sinNadaQueSeVea(escrito) ? SIN_TEXTO[idioma] : escrito.trim().replace(/\s+/g, " "));

/**
 * La etiqueta que se compromete, como la escribe el protocolo (§8.4). Nunca va sin texto: la página de comprobación la leería sin
 * número, y no sabría si ese premio ya tenía dueño.
 */
export const etiquetaDe = (numero: number, texto: string, idioma: Lang): string => programLabel(numberedLabel(numero, textoDelPremio(texto, idioma)));

export interface EtiquetaLeida {
  /** El número del premio en el programa, o null si la etiqueta no lo trae. */
  readonly numero: number | null;
  /** Lo que se muestra. */
  readonly texto: string;
}

/** Lee una etiqueta de vuelta, con la regla del protocolo. Una que no se armó acá se muestra entera, sin número. */
export function leerEtiqueta(etiqueta: string): EtiquetaLeida {
  const { number: numero, name: texto } = prizeLabel(etiqueta);
  return { numero, texto };
}

