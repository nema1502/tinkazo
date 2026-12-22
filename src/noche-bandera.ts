/**
 * La bandera de la noche completa a la vista (#667): `?noche=1` en la dirección. **Apagada por defecto**, para que quien
 * mantiene el proyecto la mire con un enlace antes de prenderla para todos.
 *
 * Sin el parámetro, todo queda como antes de la noche: la página del evento no la busca ni pinta Esa noche, Comprobar no
 * dice qué tanda es ni lee la noche, la herramienta arma los enlaces de siempre (sin `noche` en los comprobantes ni `otras`
 * en las partes de un evento) y los textos que prometen la noche dicen lo de siempre. Un `noche` o un `otras` que llegue en
 * un enlace se ignora: al leerlo se saca, sin bajar el código que lo limpia (`protocol/noche.ts`, que baja solo con la bandera).
 *
 * Con `?noche=1`, la página hace lo de la noche, y los enlaces de Verificarlo que arma la página del evento llevan la
 * bandera (`conLaNoche`): así quien la mira pasa del evento a cada comprobante sin perderla. Lo que manda a otra persona,
 * no (`sinLaNoche`): Compartir y Copiar enlace van sin ella.
 *
 * Sin imports, y no importa `state.ts`: ese módulo lee la dirección al cargar, y esto tiene que poder probarse solo.
 */

/** El parámetro de la dirección que la prende, con el valor `1`. */
const PARAMETRO = "noche";

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/** ¿La noche completa a la vista está prendida? Solo con `?noche=1` en la dirección. Cualquier otro valor la deja apagada. */
export function nocheALaVista(search: string = currentSearch()): boolean {
  return new URLSearchParams(search).get(PARAMETRO) === "1";
}

/** El mismo enlace con la bandera puesta, antes del `#`. Si ya la tiene, queda igual. */
export function conLaNoche(enlace: string): string {
  const corte = enlace.indexOf("#");
  const antes = corte < 0 ? enlace : enlace.slice(0, corte);
  const despues = corte < 0 ? "" : enlace.slice(corte);
  const pregunta = antes.indexOf("?");
  if (pregunta >= 0 && nocheALaVista(antes.slice(pregunta))) return enlace;
  return `${antes}${pregunta < 0 ? "?" : "&"}${PARAMETRO}=1${despues}`;
}

/**
 * El mismo enlace sin la bandera, para lo que se manda a otra persona: la bandera es de quien la está mirando, no de quien
 * recibe el enlace. Lo demás de la dirección (el idioma, el tema) sigue tal como estaba escrito: se saca solo el pedazo que
 * la prende, sin volver a armar los otros. Si la bandera no está prendida (no está, o vale otra cosa que `1`), queda
 * igual, letra por letra.
 */
export function sinLaNoche(enlace: string): string {
  const corte = enlace.indexOf("#");
  const antes = corte < 0 ? enlace : enlace.slice(0, corte);
  const pregunta = antes.indexOf("?");
  if (pregunta < 0 || !nocheALaVista(antes.slice(pregunta))) return enlace;
  const prende = (pedazo: string): boolean => new URLSearchParams(pedazo).get(PARAMETRO) === "1";
  const resto = antes
    .slice(pregunta + 1)
    .split("&")
    .filter((pedazo) => !prende(pedazo))
    .join("&");
  return `${antes.slice(0, pregunta)}${resto ? `?${resto}` : ""}${corte < 0 ? "" : enlace.slice(corte)}`;
}

/**
 * En una página de lectura, con la bandera prendida: cada texto de siempre que la noche cambia pasa a decir el suyo
 * (`claves`: la clave de siempre y la de la noche), ahora y en cada cambio de idioma. Va después de que la página puso sus
 * textos. Sin la bandera no toca nada.
 */
export function textosConLaNoche(
  raiz: ParentNode,
  claves: ReadonlyMap<string, string>,
  texto: (clave: string) => string,
  prendida: boolean = nocheALaVista(),
): void {
  if (!prendida) return;
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-i]")) {
    const deLaNoche = claves.get(el.dataset.i ?? "");
    if (!deLaNoche) continue;
    el.dataset.i = deLaNoche;
    el.textContent = texto(deLaNoche);
  }
}
