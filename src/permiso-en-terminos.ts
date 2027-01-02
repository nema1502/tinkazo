/**
 * Lo que los Términos dicen del permiso para todo el evento (issue 850), y de lo que se guarda y se cuenta recién con él: si la llave de
 * cada aparato se copia a otros equipos, y cuántas veces se toca Entrar. Sale publicado solo en un armado con `VITE_PERMISO=1`: con la
 * bandera apagada nada de eso pasa, y la página no lo cuenta. Lo usan `vite.config.ts` y la cara nueva
 * (`src/sitio/en-el-build.ts`) al armar la página, en el HTML y en los textos de los dos idiomas. Así la bandera y los Términos salen en
 * la misma publicación. A mano queda solo el día (`DIA_DEL_PERMISO`).
 *
 * Son frases que se ponen en los textos de `src/i18n.ts`. Si uno de ellos cambia y la frase de la que se agarran ya no está,
 * `src/terminos-llave.test.ts` falla.
 */
import { conLoSumado } from "./alta-textos-con-cobro";

type Idioma = "es" | "en";

/** El día en que se prende, en AAAA-MM-DD: los Términos lo nombran. Si se prende otro día se cambia acá, en este solo renglón, antes de publicar. */
export const DIA_DEL_PERMISO = "2027-01-01";
/**
 * Si alguna vez se prendió. Pasa a `true` en el mismo cambio que lo prende (`src/terminos-llave.test.ts` frena si no) y no vuelve atrás: el
 * servicio sigue guardando lo de cada permiso que se dio, así que los Términos lo siguen contando, con su día, aunque después se apague la
 * bandera.
 */
export const SE_PRENDIO_ALGUNA_VEZ = false;

/** Cada cambio: lo que dice hoy y lo que pasa a decir. El último es lo que se guarda de cada permiso (`conLoGuardado`). */
const CAMBIOS: Readonly<Record<Idioma, ReadonlyArray<readonly [hoy: string, con: string]>>> = {
  es: [
    ["(abrir la ayuda, entrar,", "(abrir la ayuda, tocar Entrar aunque después no entres, entrar,"],
    ["de una lista cerrada: por dónde se entró,", "de una lista cerrada: desde dónde se tocó Entrar, por dónde se entró,"],
    [
      "Sellar no la necesita.",
      "Si das el permiso para todo el evento, en tu navegador queda además una llave que deja sellar hasta 12 horas sin volver a confirmar. Solo sirve para sellar sorteos y nunca mueve dinero. Para usarla hace falta esa confirmación con Google. Si cerrás la sesión deja de usarse, hasta que entres y confirmes otra vez. Ese corte lo hace tu navegador: en la red, que es pública, la llave vale hasta que pasan esas 12 horas.",
    ],
    [
      "quien lo encuentre no puede sellar sin desbloquearlo.",
      "quien lo encuentre no puede sellar sin desbloquearlo. Si habías dado el permiso para todo el evento, podría sellar mientras dure, pero no mover dinero. Dura hasta 12 horas o hasta que tocás Salir. Cerrar Tinkazo no lo corta.",
    ],
    [
      "De cada sello guarda la hora y los datos que se mandan a la red, que es pública.",
      "También guarda si la llave de cada aparato se copia a tus otros equipos, y con qué administrador de contraseñas. De cada sello guarda la hora y los datos que se mandan a la red, que es pública. De cada permiso para todo el evento guarda la hora, la cuenta y lo que se mandó para abrirlo. La red, que es pública, guarda su llave pública y hasta cuándo vale.",
    ],
  ],
  en: [
    ["(opening the help, signing in,", "(opening the help, tapping to sign in even if you don't finish, signing in,"],
    ["from a closed list: how someone signed in,", "from a closed list: where that tap was, how someone signed in,"],
    [
      "Sealing doesn't need it.",
      "If you give the permission for the whole event, your browser also keeps a key that can seal for up to 12 hours without confirming again. It only seals draws and never moves money. Using it needs that confirmation with Google. If you sign out it stops being used, until you sign in and confirm again. Your browser makes that cut: on the network, which is public, the key stays valid until those 12 hours pass.",
    ],
    [
      "whoever finds it can't seal without unlocking it.",
      "whoever finds it can't seal without unlocking it. If you had given the permission for the whole event, they could seal while it lasts, but not move money. It lasts up to 12 hours or until you tap Sign out. Closing Tinkazo doesn't end it.",
    ],
    [
      "For each seal it keeps the time and the data sent to the network, which is public.",
      "It also keeps whether each device's key is copied to your other devices, and by which password manager. For each seal it keeps the time and the data sent to the network, which is public. For each permission for the whole event it keeps the time, the account and what was sent to open it. The network, which is public, keeps its public key and until when it is valid.",
    ],
  ],
};

/** Los textos de los Términos que cambian. */
export const CLAVES_DEL_PERMISO = ["tmLlaveSesion", "tmLlavePerdido", "tmLlaveGuarda", "tmMore2", "tmMore4"] as const;

/** Un texto de los Términos, o la página entera, con lo del permiso. Ya puesto, queda igual. */
export function conLoDelPermiso(idioma: Idioma, texto: string): string {
  return conSuDia(idioma, CAMBIOS[idioma].reduce((x, [hoy, con]) => (x.includes(con) ? x : x.replace(hoy, () => con)), texto));
}

/** El permiso con su día en la fecha de los Términos (`tmMore4`), en el lugar que le toca: arriba va siempre lo último que se sumó. */
const conSuDia = (idioma: Idioma, texto: string): string => conLoSumado(texto, idioma, { sumado: "permiso", fecha: DIA_DEL_PERMISO });

/**
 * Solo lo que el servicio guarda, con su día: lo que queda por contar con la bandera apagada, si alguna vez se prendió. La fecha no vuelve
 * a la de antes: lo que se sumó ese día sigue ahí.
 */
export function conLoGuardado(idioma: Idioma, texto: string): string {
  const [hoy, con] = CAMBIOS[idioma][CAMBIOS[idioma].length - 1] as readonly [string, string];
  return conSuDia(idioma, texto.includes(con) ? texto : texto.replace(hoy, () => con));
}

const prendido = (entorno: Readonly<Record<string, string | undefined>>): boolean => entorno.VITE_PERMISO === "1";

/** El HTML de una página, que está escrito en español, como sale en este armado. */
export const conElPermisoEnLaPagina = (entorno: Readonly<Record<string, string | undefined>>, html: string, sePrendio: boolean = SE_PRENDIO_ALGUNA_VEZ): string =>
  prendido(entorno) ? conLoDelPermiso("es", html) : sePrendio ? conLoGuardado("es", html) : html;

/** Los dos diccionarios con que se arman las páginas, como salen en este armado. */
export function ponerElPermisoEnLosTextos(entorno: Readonly<Record<string, string | undefined>>, textos: Record<Idioma, Record<string, unknown>>, sePrendio: boolean = SE_PRENDIO_ALGUNA_VEZ): void {
  const poner = prendido(entorno) ? conLoDelPermiso : sePrendio ? conLoGuardado : null;
  if (!poner) return;
  for (const idioma of ["es", "en"] as const) for (const k of CLAVES_DEL_PERMISO) textos[idioma][k] = poner(idioma, String(textos[idioma][k]));
}
