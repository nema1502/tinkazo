/**
 * Lo que los Términos dicen de quien organiza el sorteo de una empresa con su cuenta de Tinkazo (#557). Sale publicado solo en un armado con
 * `VITE_EMPRESA_PROPIA` prendida: sin ella nadie puede organizar así, y la página no cuenta algo que no pasa. Lo usan `vite.config.ts` y la
 * cara nueva (`src/sitio/en-el-build.ts`) al armar la página, en el HTML y en los textos de los dos idiomas.
 *
 * Son frases que se suman a un texto de `src/i18n.ts`. Si ese texto cambia y la frase de la que se agarran ya no está,
 * `src/empresa-en-terminos.test.ts` falla.
 */
type Idioma = "es" | "en";
type Entorno = Readonly<Record<string, string | undefined>>;

/** El texto que cambia, en los dos diccionarios. */
export const CLAVE_DE_LA_EMPRESA = "tmMoreCampanas";

const DESPUES_DE: Readonly<Record<Idioma, readonly [frase: string, suma: string]>> = {
  es: [
    "Tu cuenta es pública a propósito, porque ya figura en el archivo de la campaña.",
    " Si la organizás con tu cuenta de Tinkazo, ese archivo no dice quién sos. Guardamos con la campaña un código que te reconoce y tu correo, para avisarte si alguien la sigue en otro aparato, y se borran con ella. Hasta entonces, el comprobante dice qué empresa cerró la lista. El servicio que paga la comisión recuerda con ese código qué sorteos de empresa abriste y si se hicieron.",
  ],
  en: [
    "Your account is public on purpose, because it is already written in the campaign file.",
    " If you run it with your Tinkazo account, that file does not say who you are. With the campaign we keep a code that recognizes you and your email, to let you know if someone continues it on another device, and they are deleted with it. Until then, the proof says which company closed the list. The service that pays the fee remembers, with that code, which company draws you opened and whether they took place.",
  ],
};

/** Un texto de los Términos, o la página entera, con lo de la empresa. Ya puesto, queda igual. */
export function conLoDeLaEmpresa(idioma: Idioma, texto: string): string {
  const [frase, suma] = DESPUES_DE[idioma];
  return texto.includes(frase + suma) ? texto : texto.replace(frase, () => frase + suma);
}

const prendida = (entorno: Entorno): boolean => entorno.VITE_EMPRESA_PROPIA === "1" || entorno.VITE_EMPRESA_PROPIA === "piloto";

/** El HTML de una página, que está escrito en español, como sale en este armado. */
export const conLaEmpresaEnLaPagina = (entorno: Entorno, html: string): string => (prendida(entorno) ? conLoDeLaEmpresa("es", html) : html);

/** Los dos diccionarios con que se arman las páginas, como salen en este armado. */
export function ponerLaEmpresaEnLosTextos(entorno: Entorno, textos: Record<Idioma, Record<string, unknown>>): void {
  if (!prendida(entorno)) return;
  for (const idioma of ["es", "en"] as const) textos[idioma][CLAVE_DE_LA_EMPRESA] = conLoDeLaEmpresa(idioma, String(textos[idioma][CLAVE_DE_LA_EMPRESA]));
}
