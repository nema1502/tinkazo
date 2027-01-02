/**
 * El lugar de los packs en la página de precios (#486). Lo escribe el armado que prende `VITE_PACKS_QR`, escondido y sin ningún número: los
 * precios los pone `en-precios.ts` con lo que dice el servicio, y si no contesta, esa parte no aparece.
 */
import type { PaginaArmada } from "../sitio/en-el-build";

/** El recuadro. Lo que se esconde es lo que lo rodea, entero: así no queda un hueco en la página. */
export const panelDeLosPacks = (t: (k: string) => string): string =>
  `<section class="s-panel packs-panel"><h2 data-i="prPacksT">${t("prPacksT")}</h2><ul class="packs-precios" data-packs-lista></ul><p data-packs-linea></p><a class="s-boton" data-i="prPacksBoton" href="/?sumar=1#sortear">${t("prPacksBoton")}</a></section>`;

/** La página con los packs: su lugar antes de lo demás, su código y su hoja. */
export const conPacksEnPrecios = (p: PaginaArmada, t: (k: string) => string): PaginaArmada => {
  const corte = p.main.indexOf("</section>") + "</section>".length;
  return { ...p, main: `${p.main.slice(0, corte)}\n  <div id="packs" class="s-seccion" data-packs hidden>${panelDeLosPacks(t)}</div>${p.main.slice(corte)}`, guiones: [...p.guiones, "/src/packs/en-precios-arranque.ts"], hojas: [...p.hojas, "/src/packs/en-precios.css"] };
};
