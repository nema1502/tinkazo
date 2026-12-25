/**
 * Los textos de una campaña de personas que cambian cuando la página guarda el perfil de quien se anota con Google: la nota junto
 * al botón de Google y lo que se guarda, en las reglas, en español y en inglés. Solo los pide la conexión de personas
 * (`conectar-persona.ts`), que la página del celular baja con import() recién en una campaña de personas: no pesan en la página
 * de quien escanea el QR de una campaña de cuentas y no pasan por el diccionario que el armado del sitio mete en el HTML.
 *
 * La nota dice para qué se guarda el correo y hasta cuándo, y lleva un enlace al recuadro de los Términos que lo cuenta entero. Lo
 * que se guarda, en las reglas, separa los dos plazos: el del correo, el nombre y la foto, que quedan hasta que la persona pide
 * borrarlos, y el del nombre con que sale en la pantalla, que queda hasta mañana, cuando se borra la sala, o hasta 7 días si ganó un
 * premio en dólares que falta mandar (`PREMIO_DE_LA_PERSONA` de la sala).
 */

import type { Lang } from "../idioma";
import { guardarPerfilActivo, type EntornoDePersonas } from "./persona-bandera";

export const TEXTOS_DEL_PERFIL: Record<Lang, Record<string, string>> = {
  es: {
    cpEntrarNotaPerfil:
      "Con Google confirmamos que sos vos. Guardamos tu correo, tu nombre y tu foto hasta que pidas borrarlos, para saber quiénes " +
      "usan Tinkazo y escribirte por tus sorteos o novedades.",
    cpQueGuardamosPerfil:
      "Qué guardamos: tu correo, tu nombre y tu foto de Google, en un registro que no es una cuenta para entrar, hasta que pidas " +
      "borrarlos. Los usamos para saber quiénes usan Tinkazo, para darte tu premio si ganás y para escribirte por tus sorteos o por novedades del servicio. Quien " +
      "organiza no recibe tu correo ni tu foto, y tu nombre sí puede verse en la pantalla del evento. En la lista del sorteo queda " +
      "un código que no dice quién sos. El nombre con que salís en la pantalla queda hasta mañana, o hasta 7 días si ganaste un " +
      "premio en dólares digitales y falta mandártelo.",
  },
  en: {
    cpEntrarNotaPerfil:
      "Google confirms it's you. We keep your email, name and photo until you ask us to delete them, to know who uses Tinkazo and " +
      "to write to you about your draws or news.",
    cpQueGuardamosPerfil:
      "What we keep: your Google email, name and photo, in a record that isn't an account you can sign in to, until you ask us to " +
      "delete them. We use them to know who uses Tinkazo, to give you your prize if you win and to write to you about your draws or about news of the service. The " +
      "organizer doesn't get your email or your photo. Your name may show on the event screen. The draw list only holds a code that " +
      "doesn't say who you are. The name you show up with on the screen stays until tomorrow, or up to 7 days if you won a prize in " +
      "digital dollars that is still to be sent.",
  },
};

/**
 * Los dos textos de una campaña de personas que cambian cuando la página guarda el perfil: la clave de siempre y la del texto que
 * dice qué se guarda. La pantalla de la campaña no sabe nada de esto: pide la clave de siempre y la conexión de personas la cambia.
 */
const CLAVES_CON_PERFIL: ReadonlyMap<string, string> = new Map([
  ["cpEntrarNotaPersona", "cpEntrarNotaPerfil"],
  ["cpQueGuardamosPersona", "cpQueGuardamosPerfil"],
]);

/** La clave que se pide, o la de su texto con el perfil si la página se construyó para guardarlo y esa clave tiene uno. */
export function claveConPerfil(clave: string, entorno?: EntornoDePersonas): string {
  return guardarPerfilActivo(entorno) ? (CLAVES_CON_PERFIL.get(clave) ?? clave) : clave;
}

/**
 * El recuadro de los Términos que cuenta qué se guarda de quien se anota con Google, en el idioma de la pantalla. La página de
 * los Términos toma el idioma de `?lang=` antes que el de la memoria del navegador o el del celular: sin él, quien lee la nota en
 * un idioma podría abrir los Términos en el otro.
 */
export function terminosDelPerfil(idioma: Lang): string {
  return `/terminos.html?lang=${idioma}#campana-google`;
}

/**
 * Suma a la nota el enlace a ese recuadro, con el texto que se le pasa y en el idioma de la pantalla. Abre en otra pestaña: quien
 * lo lee no pierde la página donde se está anotando, ni el botón de Google.
 */
export function enlaceALosTerminos(nota: HTMLElement, texto: string, idioma: Lang): void {
  const enlace = document.createElement("a");
  enlace.href = terminosDelPerfil(idioma);
  enlace.target = "_blank";
  enlace.rel = "noopener";
  enlace.textContent = texto;
  nota.append(" ", enlace);
}
