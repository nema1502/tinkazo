/** El comprobante corto: abre el guardado y va a su página. Se ve un momento, con la misma cara que la que sigue. */
import type { Pagina } from "../en-el-build";
import { conPremio, mundoAtras, tx } from "../piezas";

export const corto: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-comprobar s-corto",
  main: `
  <div class="s-esc">${mundoAtras("pinata")}
    <div class="s-dentro">
      <div class="s-encima">${conPremio("Paola Torrez", "sorpresa", { muestra: "a la vista" })}</div>
      <section class="verdict c-abre" id="c-estado">
        ${tx(t, "p", "cKicker", "kicker")}
        <h1 id="c-titulo">Abriendo el comprobante…</h1>
        <div class="c-puntos" id="c-puntos" aria-hidden="true"><i></i><i></i><i></i></div>
        <p class="lead" id="c-detalle" role="status" aria-live="polite"></p>
        <div class="row c-acciones" id="c-acciones" style="display:none">${tx(t, "button", "cOtraVez", "primary", ' type="button" id="c-otra"')}${tx(t, "a", "cPortada", "ghost", ' id="c-portada" href="/"')}</div>
      </section>
    </div>
  </div>`,
  guiones: ["/src/c.ts"],
  hojas: ["/src/sitio/comprobacion.css", "/src/sitio/corto.css"],
});
