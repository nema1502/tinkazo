import { cobroEnElBuild } from "./alta-textos-con-cobro";
import { textoDeLaPortadaConRetiro } from "./costo-del-retiro-portada";
import { comisionDelBuild } from "./stellar/comision-config";
import { costoDelRetiro } from "./stellar/retiro-config";
import { entornoDelBuild, ventaAbiertaATodos } from "./stellar/venta-piloto";

/**
 * La comisión de las campañas dicha en la ruleta (`rulF3B`), en la descripción de Precios (`descPrecios`) y en la respuesta
 * de la portada del modo Oficial (`faq3a`), que solo se anuncia con la comisión configurada. Sin esa configuración, un
 * build anunciaría un cobro que no hace, así que:
 *
 * - el diccionario se cambia por las frases de acá (`textosSinComision`), y
 * - el HTML de la ruleta, de Precios y de la portada sale reescrito con esas mismas frases (`sinLaComisionEnLaPagina`, que
 *   usa `vite.config.ts`, también el freno del costo del retiro para mirar la portada ya reescrita). Nunca frena una
 *   publicación: si la frase no está, avisa y sigue.
 *
 * Con la comisión configurada nada cambia, ni el diccionario ni el HTML. Es la misma forma que el costo del retiro
 * (`costo-del-retiro-portada.ts`), sin nada del navegador. La respuesta de la portada con el costo del retiro la sigue
 * armando `costo-del-retiro-portada.ts`, que va encima y no anuncia la comisión si no está configurada. La frase con la
 * compra de sorteos (`alta-textos-con-cobro.ts`) tampoco está acá: ya nombra la comisión donde debe, y se revisa aparte.
 */

type Entorno = Record<string, unknown>;

/** Las claves que cambian sin la comisión, con su texto en cada idioma. */
export interface TextosSinComision {
  es: { rulF3B: string; descPrecios: string; faq3a: string };
  en: { rulF3B: string; descPrecios: string; faq3a: string };
}

/**
 * Lo que dicen la ruleta, la descripción de Precios y la respuesta de la portada del modo Oficial sin la comisión: la
 * misma frase de siempre, sin el anuncio de lo que paga una campaña con premios en dólares digitales. La descripción de
 * Precios mide de 140 a 160 caracteres (lo que pide el SEO), también con el gratis por mes (`cambiosDelGratisMes`).
 */
export const TEXTOS_SIN_COMISION: TextosSinComision = {
  es: {
    rulF3B: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Los gratis que recibís al preparar tu aparato para sellar son una sola vez. Participar y comprobar es gratis, siempre.",
    descPrecios:
      "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Mirá qué incluye cada sorteo.",
    faq3a:
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Los gratis que recibís al preparar tu aparato para sellar son una sola vez. Participar y comprobar es gratis, siempre. En el modo Oficial, Tinkazo cubre la comisión de la red mientras te queden sorteos oficiales. En ese modo, quien entra con su propia billetera la paga de su cuenta.",
  },
  en: {
    rulF3B: "Run your first 3 Live draws for free. For more, use a coupon. The free ones you get when you set up your device to seal come only once. Taking part and checking are always free.",
    descPrecios:
      "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free. For more, use a coupon. See what each draw includes.",
    faq3a:
      "Run your first 3 Live draws for free. For more, use a coupon. The free ones you get when you set up your device to seal come only once. Taking part and checking are always free. In Live mode, Tinkazo covers the network's charge while you have Live draws left. In that mode, if you sign in with your own wallet, you pay it from your account.",
  },
};

/**
 * Las claves que el diccionario cambia cuando no hay comisión configurada, o `null` si hay comisión y los textos de hoy
 * (con la frase) valen tal cual. Sin entorno, el de este sitio en esta pestaña. `rulF3B` y `faq3a` son textos del modo
 * Oficial: quien las pone encima solo lo hace donde ese modo existe.
 */
export function textosSinComision(env: Entorno = entornoDelBuild()): TextosSinComision | null {
  if (comisionDelBuild(env) !== null) return null;
  return TEXTOS_SIN_COMISION;
}

/** Lo que la ruleta dice hoy con la comisión: la frase de siempre y el anuncio del cobro. Es `rulF3B` del modo Oficial. */
const RULETA_CON_LA_COMISION =
  `${TEXTOS_SIN_COMISION.es.rulF3B} Si organizás una campaña con premios en dólares digitales, pagás una comisión, como dice la página Precios.`;

/** Lo que la descripción de Precios dice hoy con la comisión, en español y en inglés (la vista previa al compartir). */
const DESCPRECIOS_CON_LA_COMISION = {
  es: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis, y paga una comisión por premios en dólares digitales.",
  en: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free and pay a fee on campaigns with prizes in digital dollars.",
};

/**
 * Lo que la portada dice hoy en la respuesta de cuánto cuesta, con los valores de producción (retirar 0,50 y la comisión
 * del 2 % con mínimo de 1,50). Es la que está escrita en index.html, y la fija una prueba contra el HTML.
 */
export const PORTADA_CON_LA_COMISION: string = textoDeLaPortadaConRetiro(5_000_000n, { pb: 200n, minimo: 15_000_000n }).es;

/**
 * Las frases con la comisión que el HTML de origen trae en cada página (el párrafo o la meta, la vista previa y los datos
 * para buscadores) y por cuál se cambian cuando la comisión no está configurada: las del diccionario, para que la página
 * diga lo mismo antes y después de que cargue el JavaScript. La portada depende del costo del retiro del entorno: con él,
 * la respuesta que arma \`costo-del-retiro-portada.ts\` sin la comisión (la misma que ve \`validarCostoDelRetiro\`); sin él, la
 * del modo Oficial sin el anuncio, como el diccionario.
 */
function frasesDeLaPagina(env: Entorno, pagina: string): ReadonlyArray<readonly [string, string]> {
  switch (pagina) {
    case "ruleta-de-nombres.html":
      return [[RULETA_CON_LA_COMISION, TEXTOS_SIN_COMISION.es.rulF3B]];
    case "precios.html":
      return [
        [DESCPRECIOS_CON_LA_COMISION.es, TEXTOS_SIN_COMISION.es.descPrecios],
        [DESCPRECIOS_CON_LA_COMISION.en, TEXTOS_SIN_COMISION.en.descPrecios],
      ];
    case "index.html": {
      const retiro = costoDelRetiro(env);
      return [[PORTADA_CON_LA_COMISION, retiro === null ? TEXTOS_SIN_COMISION.es.faq3a : textoDeLaPortadaConRetiro(retiro).es]];
    }
    default:
      return [];
  }
}

/** Las páginas cuyo HTML se reescribe sin la comisión. */
export const PAGINAS_CON_LA_COMISION: readonly string[] = ["index.html", "precios.html", "ruleta-de-nombres.html"];

/**
 * El HTML de una página sin el anuncio de la comisión cuando el build no la tiene configurada (`comisionDelBuild`, las
 * mismas reglas que el resto del sitio): cada frase con la comisión pasa a la del diccionario sin ella, donde esté (el
 * párrafo, la descripción, la vista previa y los datos para buscadores). Con la comisión configurada, o en una página
 * que no es de la lista, devuelve el HTML tal cual. Nunca falla: si una frase no está, lo dice en `avisos` y sigue, salvo
 * que la página ya diga la frase sin la comisión o que la venta abierta la haya reescrito antes (`paginaConCobro`).
 */
export function sinLaComisionEnLaPagina(env: Entorno, pagina: string, html: string): { html: string; avisos: string[] } {
  if (!PAGINAS_CON_LA_COMISION.includes(pagina) || comisionDelBuild(env) !== null) return { html, avisos: [] };
  const frases = frasesDeLaPagina(env, pagina);
  const conLaCompra = cobroEnElBuild(env) && ventaAbiertaATodos(env);
  const avisos: string[] = [];
  let nuevo = html;
  for (const [antes, despues] of frases) {
    if (nuevo.includes(antes)) nuevo = nuevo.split(antes).join(despues);
    else if (!nuevo.includes(despues) && !conLaCompra) {
      avisos.push(`${pagina}: no está la frase con la comisión que se cambia sin la comisión configurada (${antes.slice(0, 48)}...). Si cambió la redacción, hay que actualizar src/comision-en-textos.ts.`);
    }
  }
  return { html: nuevo, avisos };
}
