/** La dirección con nombre de un evento (`tinkazo.app/devfest`): se busca y se va. Si ahí no hay nada, se corrige en el lugar. */
import type { Pagina } from "../en-el-build";
import { conPremio, mundoAtras, tx } from "../piezas";

export const direccion: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-comprobar s-corto s-dir",
  main: `
  <div class="s-esc">${mundoAtras("pinata")}
    <div class="s-dentro">
      <div class="s-encima">${conPremio("Paola Torrez", "sorpresa", { muestra: "a la vista" })}</div>
      <section class="verdict n" id="n" data-estado="abriendo">
        ${tx(t, "h1", "nAbriendo", "", ' id="n-titulo"')}
        <p class="nom-placa" id="n-placa" hidden></p>
        <div class="cortina-puntos n-puntos" aria-hidden="true"><i></i><i></i><i></i></div>
        <p class="lead" id="n-detalle" role="status" aria-live="polite"></p>
        <form class="n-form" id="n-form" hidden>
          ${tx(t, "label", "nDireccion", "", ' for="n-dir"')}
          <div class="n-campo"><span class="n-antes" id="n-antes" aria-hidden="true">tinkazo.app/</span><input id="n-dir" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" maxlength="80" /></div>
          ${tx(t, "button", "nIr", "primary", ' type="submit"')}
        </form>
        <div class="row n-acciones" id="n-acciones" hidden>${tx(t, "button", "cOtraVez", "primary", ' type="button" id="n-otra"')}${tx(t, "a", "cPortada", "ghost", ' id="n-portada" href="/"')}</div>
      </section>
    </div>
  </div>`,
  guiones: ["/src/n.ts"],
  hojas: ["/src/sitio/comprobacion.css", "/src/sitio/corto.css", "/src/sitio/direccion.css"],
});
