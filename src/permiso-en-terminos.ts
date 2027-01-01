/**
 * Lo que los Términos dicen del permiso para todo el evento (issue 850). Sale publicado solo en un armado con `VITE_PERMISO=1`: con la
 * bandera apagada nadie puede dar ese permiso, y la página no cuenta algo que no pasa. Lo usan `vite.config.ts` y la cara nueva
 * (`src/sitio/en-el-build.ts`) al armar la página, en el HTML y en los textos de los dos idiomas. Así la bandera y los Términos salen en
 * la misma publicación. A mano queda solo el día (`DIA_DEL_PERMISO`).
 *
 * Son frases que se ponen en los textos de `src/i18n.ts`. Si uno de ellos cambia y la frase de la que se agarran ya no está,
 * `src/terminos-llave.test.ts` falla.
 */
import { diaEnPalabras } from "./fecha-de-los-terminos";

type Idioma = "es" | "en";

/** El día en que se prende, en AAAA-MM-DD: los Términos lo nombran. Si se prende otro día se cambia acá, en este solo renglón, antes de publicar. */
export const DIA_DEL_PERMISO = "2027-01-01";
const EL_DIA = diaEnPalabras(DIA_DEL_PERMISO);

/** Desde cuándo valen los Términos: el permiso pasa a ser lo último que se sumó, y lo que decía hoy queda como lo de antes (`tmMore4`). */
const VIGENCIA: Readonly<Record<Idioma, { hoy: RegExp; sumado: string; con: string }>> = {
  es: { hoy: /Vigentes desde el (\d{1,2} de [a-z]+ de \d{4}), cuando sumamos /, sumado: "sumamos el permiso para todo el evento.", con: `Vigentes desde el ${EL_DIA.es}, cuando sumamos el permiso para todo el evento. El $1 habíamos sumado ` },
  en: { hoy: /In effect since ([A-Z][a-z]+ \d{1,2}, \d{4}), when we added /, sumado: "we added the permission for the whole event.", con: `In effect since ${EL_DIA.en}, when we added the permission for the whole event. On $1 we had added ` },
};

/** Cada cambio: lo que dice hoy y lo que pasa a decir. */
const CAMBIOS: Readonly<Record<Idioma, ReadonlyArray<readonly [hoy: string, con: string]>>> = {
  es: [
    [
      "Sellar no la necesita.",
      "Si das el permiso para todo el evento, en tu navegador queda además una llave que deja sellar hasta 12 horas sin volver a confirmar. Solo sirve para sellar sorteos y nunca mueve dinero. Para usarla hace falta esa confirmación con Google. Si cerrás la sesión deja de usarse, hasta que entres y confirmes otra vez. Ese corte lo hacen Tinkazo y tu navegador: en la red, que es pública, la llave vale hasta que pasan esas 12 horas.",
    ],
    [
      "quien lo encuentre no puede sellar sin desbloquearlo.",
      "quien lo encuentre no puede sellar sin desbloquearlo. Si habías dado el permiso para todo el evento y Tinkazo quedó abierto, podría sellar hasta que pasen esas 12 horas. No puede mover dinero.",
    ],
    [
      "De cada sello guarda la hora y los datos que se mandan a la red, que es pública.",
      "De cada sello guarda la hora y los datos que se mandan a la red, que es pública. De cada permiso para todo el evento guarda la hora, la cuenta y lo que se mandó para abrirlo. La red, que es pública, guarda su llave pública y hasta cuándo vale.",
    ],
  ],
  en: [
    [
      "Sealing doesn't need it.",
      "If you give the permission for the whole event, your browser also keeps a key that can seal for up to 12 hours without confirming again. It only seals draws and never moves money. Using it needs that confirmation with Google. If you sign out it stops being used, until you sign in and confirm again. Tinkazo and your browser make that cut: on the network, which is public, the key stays valid until those 12 hours pass.",
    ],
    [
      "whoever finds it can't seal without unlocking it.",
      "whoever finds it can't seal without unlocking it. If you had given the permission for the whole event and Tinkazo was left open, they could seal until those 12 hours pass. They can't move money.",
    ],
    [
      "For each seal it keeps the time and the data sent to the network, which is public.",
      "For each seal it keeps the time and the data sent to the network, which is public. For each permission for the whole event it keeps the time, the account and what was sent to open it. The network, which is public, keeps its public key and until when it is valid.",
    ],
  ],
};

/** Los textos de los Términos que cambian. */
export const CLAVES_DEL_PERMISO = ["tmLlaveSesion", "tmLlavePerdido", "tmLlaveGuarda", "tmMore4"] as const;

/** Un texto de los Términos, o la página entera, con lo del permiso. Ya puesto, queda igual. */
export function conLoDelPermiso(idioma: Idioma, texto: string): string {
  const { hoy: laDeHoy, sumado, con: laNueva } = VIGENCIA[idioma];
  const t = CAMBIOS[idioma].reduce((x, [hoy, con]) => (x.includes(con) ? x : x.replace(hoy, () => con)), texto);
  return t.includes(sumado) ? t : t.replace(laDeHoy, laNueva);
}

const prendido = (entorno: Readonly<Record<string, string | undefined>>): boolean => entorno.VITE_PERMISO === "1";

/** El HTML de una página, que está escrito en español, como sale en este armado. */
export const conElPermisoEnLaPagina = (entorno: Readonly<Record<string, string | undefined>>, html: string): string => (prendido(entorno) ? conLoDelPermiso("es", html) : html);

/** Los dos diccionarios con que se arman las páginas, como salen en este armado. */
export function ponerElPermisoEnLosTextos(entorno: Readonly<Record<string, string | undefined>>, textos: Record<Idioma, Record<string, unknown>>): void {
  if (!prendido(entorno)) return;
  for (const idioma of ["es", "en"] as const) for (const k of CLAVES_DEL_PERMISO) textos[idioma][k] = conLoDelPermiso(idioma, String(textos[idioma][k]));
}
