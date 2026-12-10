import { comisionDelBuild } from "./stellar/comision-config";
import { entornoDelBuild } from "./stellar/venta-piloto";

/**
 * La comisión de las campañas dicha en la ruleta (`rulF3B`) y en la descripción de Precios (`descPrecios`), que solo
 * se anuncia con la comisión configurada. Sin esa configuración, un build anunciaría un cobro que no hace, así que el
 * diccionario se cambia por las frases de acá (`textosSinComision`) y la publicación de producción no sale mientras el
 * HTML de esas páginas todavía traiga la frase (`problemasDeLaComisionFija`). Es la misma forma que el costo del retiro
 * (`costo-del-retiro-portada.ts`), sin nada del navegador: lo lee `i18n.ts` y lo lee también `vite.config.ts`.
 *
 * La frase de la comisión de la portada (`faq3a`) no está acá: la arma `costo-del-retiro-portada.ts` con el costo del
 * retiro y, si corresponde, con la comisión. La frase con la compra de sorteos (`alta-textos-con-cobro.ts`) tampoco: ya
 * nombra la comisión donde debe, y se revisa aparte.
 */

type Entorno = Record<string, unknown>;

/** Las dos claves que cambian sin la comisión, con su texto en cada idioma. */
export interface TextosSinComision {
  es: { rulF3B: string; descPrecios: string };
  en: { rulF3B: string; descPrecios: string };
}

/**
 * Lo que dicen la ruleta y la descripción de Precios sin la comisión: la misma frase de siempre, sin el anuncio de lo
 * que paga una campaña con premios en dólares digitales.
 */
export const TEXTOS_SIN_COMISION: TextosSinComision = {
  es: {
    rulF3B: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.",
    descPrecios: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis.",
  },
  en: {
    rulF3B: "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free.",
    descPrecios: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free.",
  },
};

/**
 * Las claves que el diccionario cambia cuando no hay comisión configurada, o `null` si hay comisión y los textos de hoy
 * (con la frase) valen tal cual. Sin entorno, el de este sitio en esta pestaña.
 */
export function textosSinComision(env: Entorno = entornoDelBuild()): TextosSinComision | null {
  if (comisionDelBuild(env) !== null) return null;
  return TEXTOS_SIN_COMISION;
}

/** Las frases de la comisión que el HTML de hoy trae y que no pueden salir sin la comisión configurada. */
const FRASES_DE_LA_COMISION_EN_EL_HTML: ReadonlyArray<readonly [string, RegExp]> = [
  ["ruleta-de-nombres.html", /pagás una comisión, como dice la página Precios/],
  ["precios.html", /paga una comisión por premios en dólares digitales|pay a fee on campaigns with prizes in digital dollars/],
];

/**
 * Lo que frena la publicación de producción sin la comisión configurada: que el HTML de la ruleta o de Precios todavía
 * diga que una campaña paga una comisión, cosa que ese build no cobra. Con la comisión configurada no mira nada, y fuera
 * de producción nunca frena: las vistas previas sirven para probarlo, y el diccionario ya quita la frase en pantalla.
 */
export function problemasDeLaComisionFija(env: Record<string, string | undefined>, paginas: Readonly<Record<string, string>>): string[] {
  if (env.VERCEL_ENV !== "production") return [];
  if (comisionDelBuild(env) !== null) return [];
  const problemas: string[] = [];
  for (const [pagina, frase] of FRASES_DE_LA_COMISION_EN_EL_HTML) {
    if (frase.test(paginas[pagina] ?? "")) {
      problemas.push(`${pagina} anuncia una comisión sin las variables VITE_COMISION_ puestas: la frase entra solo con la comisión configurada.`);
    }
  }
  return problemas;
}
