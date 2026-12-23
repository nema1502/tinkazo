/**
 * Por dónde entra el celular de quien sigue el sorteo (#775): su página (`/v/<id>#<clave>`) o la vista de siempre, que vive en la
 * portada (`#juntos=<id>.<clave>`) y es la salida si su página no termina de bajar.
 */

/** Con esto en la dirección, la portada abre la vista de siempre y no manda de vuelta a `/v/`. */
const LA_DE_SIEMPRE = "celular";

/** De la portada a su página. Null si pidieron la de siempre. Un enlace cortado también va: allá se dice que está incompleto. */
export function aSuPagina(hash: string, search: string): string | null {
  const q = new URLSearchParams(search);
  if (q.get(LA_DE_SIEMPRE) === "1") return null;
  // `.n`: entró por el nombre del enlace (#535), y en la espera no ve pasar la lista. Viaja con la clave.
  const [id = "", clave = "", porNombre = ""] = hash.slice("#juntos=".length).split(".");
  return `/v/${/^[0-9A-Za-z]{8}$/.test(id) ? id : "incompleto"}${search}#${encodeURIComponent(clave)}${porNombre === "n" ? ".n" : ""}`;
}

/** De su página a la vista de siempre, con el idioma y el tema que traía. */
export function aLaDeSiempre(id: string, clave: string, search: string): string {
  const q = new URLSearchParams(search);
  q.set(LA_DE_SIEMPRE, "1");
  return `/?${q.toString()}#juntos=${encodeURIComponent(id)}.${encodeURIComponent(clave)}`;
}
