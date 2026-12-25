/**
 * Lo único que los premios y los iconos de la página hacen con código: entrar con un fundido corto cuando llega su imagen, la primera vez que se la
 * ve, y quedarse con la silueta si no llega, en vez del ícono de imagen rota del navegador, hasta que vuelve la conexión.
 */

import { otraVez } from "../otra-vez";

const vistas = new Set<string>(), SUYA = 'image[href^="/premios/"],image[href^="/iconos/"]';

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
