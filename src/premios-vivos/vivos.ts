/**
 * Lo único que los premios y los iconos de la página hacen con código: entrar con un fundido corto cuando llega su imagen, la primera vez que se la
 * ve, y quedarse con la silueta si no llega, en vez del ícono de imagen rota del navegador, hasta que vuelve la conexión.
 */

const vistas = new Set<string>(), SUYA = 'image[href^="/premios/"],image[href^="/iconos/"]';
/** Cuánto se espera para pedir otra vez una imagen que no bajó, con conexión. */
export const OTRA_VEZ_MS = 3000;

/**
 * Saca una imagen que no bajó y la pide otra vez en su mismo lugar, con otro intento a los pocos segundos. Si no hay conexión, o si ese intento
 * tampoco salió, no se insiste: queda para cuando el navegador avise que la conexión volvió. La usan también la llama, las cosas y la gente
 * (`ui/imagen-caida.ts`). La que otro ya sacó no se vuelve a pedir: en una página pueden mirar varios.
 */
export function otraVez(img: Element): void {
  if (!img.parentNode) return;
  const hueco = new Text();
  img.replaceWith(hueco);
  const pedir = (): void => {
    // Una copia y no la misma: el navegador no vuelve a pedir la de un elemento que ya falló. Y recién ahora, porque la copia pide su imagen
    // apenas nace, aunque todavía no esté en la página. Va sin verse hasta que baja: si falla, el ícono de imagen rota no llega a aparecer.
    const otra = img.cloneNode() as Element;
    otra.setAttribute("opacity", "0");
    otra.addEventListener("load", () => otra.removeAttribute("opacity"));
    hueco.replaceWith(otra);
  };
  // La que falla sin haberse visto nunca ya era una copia.
  if (navigator.onLine && !img.hasAttribute("opacity")) setTimeout(pedir, OTRA_VEZ_MS);
  else addEventListener("online", pedir, { once: true });
}

/** Se llama una vez por página, con su documento, o con un dibujo suelto. Sin esto los premios se ven igual, pero aparecen de golpe. */
export function fundirPremios(raiz: ParentNode): void {
  const mira = ({ target, type }: Event): void => {
    const img = target as Element, src = img.matches?.(SUYA) ? img.getAttribute("href") : null;
    if (src && type === "error") otraVez(img);
    else if (src && !vistas.has(src)) {
      vistas.add(src);
      img.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    }
  };
  for (const que of ["load", "error"]) raiz.addEventListener(que, mira, true);
  // Las que ya estaban en la página pudieron fallar antes de que alguien mirara.
  for (const img of raiz.querySelectorAll<Element & { decode?: () => Promise<void> }>(SUYA)) img.decode?.().catch(() => otraVez(img));
}
