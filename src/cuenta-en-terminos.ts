/**
 * Lo que los Términos dicen de la cuenta donde recibe su premio quien gana (issue 584). Sale publicado solo en un armado con
 * `VITE_CUENTA_DEL_PREMIO=1`: con la bandera apagada nadie puede dejar esa cuenta, y la página no cuenta algo que no pasa. Lo que
 * la sala anota de cada envío va siempre, en su propio párrafo (`tmCampEnvioB`). Lo usa
 * `vite.config.ts` al armar las páginas.
 */

/** La clave del texto, en los dos diccionarios de `src/i18n.ts`. */
export const CLAVE_DE_LA_CUENTA = "tmCampCuentaB";

const ABRE = "<!-- cuenta-del-premio -->";
const CIERRA = "<!-- /cuenta-del-premio -->";

/** El HTML de una página con su bloque o, con la bandera apagada, sin él. Una página sin el bloque sale tal cual. */
export function conLaCuentaDelPremio(entorno: Readonly<Record<string, string | undefined>>, html: string): string {
  if (entorno.VITE_CUENTA_DEL_PREMIO === "1") return html;
  const desde = html.indexOf(ABRE);
  const hasta = html.indexOf(CIERRA);
  return desde === -1 || hasta < desde ? html : html.slice(0, desde) + html.slice(hasta + CIERRA.length);
}
