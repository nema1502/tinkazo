import { programLabel } from "../protocol/v3";

/**
 * La etiqueta numerada de un premio, separada del texto que se ve.
 *
 * Lo que se compromete en la red y va al recibo es «4. Taza»: el número es el del premio en el programa de la noche y no
 * cambia nunca, así dos tazas de la misma noche son dos premios, y una taza que se sortea de nuevo es la misma. Lo que se lee
 * en la pantalla, la foto y el enlace es «Taza». No se mezclan: con el número a la vista, tres premios iguales parecerían tres
 * premios distintos.
 */

/** El texto de un premio como se guarda: en una sola línea, sin espacios de más. */
export const textoDelPremio = (escrito: string): string => escrito.trim().replace(/\s+/g, " ");

/** La etiqueta que se compromete. Un premio sin texto lleva solo su número. */
export function etiquetaDe(numero: number, texto: string): string {
  if (!Number.isSafeInteger(numero) || numero < 1) throw new RangeError("el número de un premio va desde 1");
  return programLabel(`${numero}. ${textoDelPremio(texto)}`);
}

export interface EtiquetaLeida {
  /** El número del premio en el programa, o null si la etiqueta no lo trae. */
  readonly numero: number | null;
  /** Lo que se muestra. */
  readonly texto: string;
}

/** Lee una etiqueta de vuelta. Una que no se armó acá se muestra entera, sin número. */
export function leerEtiqueta(etiqueta: string): EtiquetaLeida {
  const punto = etiqueta.indexOf(".");
  const cifras = etiqueta.slice(0, Math.max(0, punto));
  const numero = Number(cifras);
  // `String(numero)` descarta lo que no es un número escrito como acá: «01», «1e3», « 4» o un número que pierde precisión.
  const valida = punto > 0 && Number.isSafeInteger(numero) && numero >= 1 && String(numero) === cifras;
  if (!valida || (etiqueta.length > punto + 1 && etiqueta[punto + 1] !== " ")) return { numero: null, texto: etiqueta };
  return { numero, texto: etiqueta.slice(punto + 2) };
}

