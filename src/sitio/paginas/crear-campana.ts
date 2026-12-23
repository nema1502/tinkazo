/**
 * Armar la campaña de una empresa. Los pasos, lo que falta y la vista del celular los dibuja `src/campana/crear/panel.ts`, igual que con
 * el sitio de siempre: acá van el lugar, la cabecera y la gente. `src/sitio/crear.ts` va primero, porque el panel dibuja al cargar.
 */
import type { Pagina } from "../en-el-build";
import { mundoAtras, tx } from "../piezas";

export const crearCampana: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-crear",
  conGente: 11,
  main: `${mundoAtras("toborochi")}
  ${tx(t, "span", "cpEjemplo", "cmp-ejemplo", ` id="cmp-ejemplo" role="note" hidden data-i-title="ccEjemploAyuda" title="${t("ccEjemploAyuda")}"`)}
  <div class="ccp" id="ccp">${tx(t, "h1", "sArmarCampana", "ccp-aviso s-titulo", ' id="ccp-aviso" aria-live="polite"')}</div>`,
  guiones: ["/src/sitio/crear.ts", "/src/crear-campana.ts"],
  hojas: ["/src/sitio/crear.css"],
});
