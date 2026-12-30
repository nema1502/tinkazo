/**
 * La noche completa a la vista (#667), **prendida para todos** desde el 23 de diciembre de 2026: la página del evento busca los sellos de
 * la misma cuenta esa noche y dice cuáles no están, Comprobar dice qué tanda es, y la herramienta arma los enlaces con lo que hace falta.
 * Con el evento que cuenta como uno, sellar varias listas esa noche y mostrar solo la que conviene deja de costar: esto es lo que lo
 * muestra.
 *
 * Se apaga con `?noche=0` en la dirección, por si un día falla en pleno evento: no se busca ni se pinta nada de la noche, un `noche` o un
 * `otras` que llegue en el enlace se ignora y su código no baja. **Apagarla no devuelve el verde** de la página del evento, que pasa a
 * decir que esa noche no se miró (`evento.ts`): la dirección la escribe quien comparte el enlace, y si no, a quien esconde un sorteo le
 * alcanzaría con apagarla. Lo que la página manda a otra persona va sin ese parámetro (`sinLaNoche`): Compartir y Copiar enlace.
 *
 * Sin imports, y no importa `state.ts`: ese módulo lee la dirección al cargar, y esto tiene que poder probarse solo.
 */

/** El parámetro de la dirección que la apaga, con el valor `0`. */
const PARAMETRO = "noche";

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/** ¿La noche completa a la vista está prendida? Siempre, salvo con `?noche=0` en la dirección. Cualquier otro valor la deja prendida. */
export function nocheALaVista(search: string = currentSearch()): boolean {
  return new URLSearchParams(search).get(PARAMETRO) !== "0";
}

/** El mismo enlace con la noche apagada, antes del `#`: así quien la apagó pasa del evento a cada comprobante sin volver a prenderla. */
export function conLaNocheApagada(enlace: string): string {
  const corte = enlace.indexOf("#");
  const antes = corte < 0 ? enlace : enlace.slice(0, corte);
  const despues = corte < 0 ? "" : enlace.slice(corte);
  const pregunta = antes.indexOf("?");
  if (pregunta >= 0 && !nocheALaVista(antes.slice(pregunta))) return enlace;
  return `${antes}${pregunta < 0 ? "?" : "&"}${PARAMETRO}=0${despues}`;
}

/**
 * El mismo enlace sin el parámetro, valga lo que valga, para lo que se manda a otra persona: quien lo recibe ve la noche. Lo demás de la
 * dirección (el idioma, el tema) sigue tal como estaba escrito: se saca solo ese pedazo, sin volver a armar los otros. Si no lo trae,
 * queda igual, letra por letra.
 */
export function sinLaNoche(enlace: string): string {
  const corte = enlace.indexOf("#");
  const antes = corte < 0 ? enlace : enlace.slice(0, corte);
  const pregunta = antes.indexOf("?");
  if (pregunta < 0) return enlace;
  const pedazos = antes.slice(pregunta + 1).split("&");
  const quedan = pedazos.filter((pedazo) => !new URLSearchParams(pedazo).has(PARAMETRO));
  if (quedan.length === pedazos.length) return enlace;
  const resto = quedan.join("&");
  return `${antes.slice(0, pregunta)}${resto ? `?${resto}` : ""}${corte < 0 ? "" : enlace.slice(corte)}`;
}

/**
 * En una página de lectura: cada texto de siempre que la noche cambia pasa a decir el suyo (`claves`: la clave de siempre y la de la
 * noche), ahora y en cada cambio de idioma. Va después de que la página puso sus textos. Con la noche apagada no toca nada.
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

/**
 * ¿La dirección de Comprobar dice que sus tandas son de una parte del evento (`?parte=1`)? La pone la página del evento, y la conservan
 * el enlace corto y las páginas que lo abren (`enlace-corto.ts`, `c.ts`, `n.ts`). Es del texto: nunca decide el resultado ni el color.
 */
export const esDeUnaParte = (consulta: string): boolean => new URLSearchParams(consulta).get("parte") === "1";
