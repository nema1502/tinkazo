/**
 * Si la imagen de la llama, de una cosa del blog o de su gente no baja, se saca: queda la silueta que tiene abajo, y no el ícono de imagen
 * rota del navegador, que la tapa entera. Vuelve sola a su lugar, a los pocos segundos o cuando vuelve la conexión: lo hace `otraVez`, la misma
 * que usan los premios y los iconos, que se cuidan aparte con `fundirPremios` (`premios-vivos/vivos.ts`). Con cargarlo alcanza, y cuida también
 * lo que se dibuja después.
 */
import { OTRA_VEZ_MS, otraVez } from "../premios-vivos/vivos";

export { OTRA_VEZ_MS };
const SUYAS = ["llama", "cosas", "gente"].map((carpeta) => `image[href^="/${carpeta}/"]`).join();

document.addEventListener("error", ({ target }) => {
  if (target instanceof Element && target.matches(SUYAS)) otraVez(target);
}, true);
// Las que ya estaban en la página pudieron fallar antes de que alguien mirara.
for (const img of document.querySelectorAll<Element & { decode?: () => Promise<void> }>(SUYAS)) img.decode?.().catch(() => otraVez(img));
