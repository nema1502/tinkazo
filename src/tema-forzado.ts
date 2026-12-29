/**
 * El tema forzado de las capturas (`?theme=light|dark`).
 *
 * Vive aparte, sin efectos al cargarse, para que lo usen las páginas de lectura (`pagina.ts`) y la herramienta
 * (`main.ts`, con la captura de la portada) sin arrastrar una a la otra.
 */

const CLARO = "prefers-color-scheme: light";

/**
 * Fija el tema y deja cada captura pidiendo la versión del tema.
 *
 * Con `?theme=light|dark` (igual que en la página principal: sirve para mirar
 * las dos versiones sin tocar el sistema) este código corre con el HTML ya
 * abierto, así que el navegador puede haber pedido ya la versión del tema del
 * sistema. Solo cambiar el `media` del `<source>` no siempre vuelve a pedir:
 * quedaban capturas sin cargar en juegos.html (sapo, trompo, chovena). Por eso
 * al hacer el tema no se negocia: el `<picture>` queda con una sola fuente, la
 * del tema, escrita en el `img`.
 */
export function fijarElTema(forzado: string | null): void {
  if (forzado !== "light" && forzado !== "dark") return;
  document.documentElement.dataset.theme = forzado;
  document.querySelectorAll<HTMLPictureElement>("picture").forEach((picture) => {
    const sources = [...picture.querySelectorAll("source")];
    const img = picture.querySelector("img");
    if (!img || !sources.some((s) => s.media.includes(CLARO))) return;
    // La clara vive en un `<source>` y la oscura en los demás o en el `img` de base. Con una versión parada y otra acostada
    // (los mundos de `src/sitio/piezas.ts`), va la primera de ese tema que entra en esta pantalla, como la elegiría el navegador.
    const va = sources.find((s) => {
      const resto = s.media.replace(/\(prefers-color-scheme: light\)(?: and )?/g, "");
      return s.media.includes(CLARO) === (forzado === "light") && (!resto || matchMedia(resto).matches);
    });
    // Hasta el primer espacio: el punto vacío de esas páginas es una dirección con una coma adentro, y cortada ahí quedaba rota.
    const pedida = va ? va.srcset.trim().split(/\s/)[0]?.replace(/,$/, "") : img.getAttribute("src");
    if (!pedida) return;
    // Si la tarjeta ya eligió la chica, no pedir la grande solo por fijar el tema.
    if (va?.sizes) {
      img.sizes = va.sizes;
      img.srcset = va.srcset;
    }
    for (const s of sources) s.remove();
    img.src = pedida;
  });
}
