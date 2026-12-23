/**
 * Si la imagen de la llama, de una cosa del blog o de su gente no baja, se saca: queda la silueta que tiene abajo, y no el ícono de imagen
 * rota del navegador, que la tapa entera. Se pide una vez más, a los pocos segundos o cuando vuelve la conexión, y si esa tampoco baja ya no
 * se insiste. Mientras se la espera va sin verse: si vuelve a fallar, el ícono no llega a aparecer. Con cargarlo alcanza, y cuida también lo que se dibuja después. Los premios ya lo hacen solos (`premios-vivos/vivos.ts`).
 */
const SUYAS = ["llama", "cosas", "gente"].map((carpeta) => `image[href^="/${carpeta}/"]`).join();
/** Cuánto se espera para pedirla otra vez, con conexión. */
export const OTRA_VEZ_MS = 3000;
/** Las que ya son la segunda vez. */
const segundas = new WeakSet<Element>();

function cayo(img: Element): void {
  const lugar = img.parentNode, sigue = img.nextSibling;
  if (!lugar) return;
  img.remove();
  if (segundas.has(img)) return;
  const pedir = (): void => {
    // Una copia y no la misma: el navegador no vuelve a pedir la de un elemento que ya falló. Y recién ahora, porque la copia pide su imagen
    // apenas nace, aunque todavía no esté en la página.
    const otra = img.cloneNode() as Element;
    segundas.add(otra);
    otra.setAttribute("opacity", "0");
    otra.addEventListener("load", () => otra.removeAttribute("opacity"), { once: true });
    lugar.insertBefore(otra, sigue?.parentNode === lugar ? sigue : null);
  };
  if (navigator.onLine) setTimeout(pedir, OTRA_VEZ_MS);
  else addEventListener("online", pedir, { once: true });
}

document.addEventListener("error", ({ target }) => {
  if (target instanceof Element && target.matches(SUYAS)) cayo(target);
}, true);
// Las que ya estaban en la página pudieron fallar antes de que alguien mirara.
for (const img of document.querySelectorAll<Element & { decode?: () => Promise<void> }>(SUYAS)) img.decode?.().catch(() => cayo(img));
