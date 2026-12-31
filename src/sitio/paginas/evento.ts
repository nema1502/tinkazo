/**
 * La página del evento: su nombre, el veredicto y cada premio con quien lo ganó. Lo que se comprueba lo sigue haciendo
 * `src/evento.ts`. El titular de la página es el veredicto y no el nombre: el nombre lo escribe quien comparte el enlace, va con su
 * rótulo y sin el color del veredicto, así un nombre que diga que todo cuadra no pasa por la respuesta.
 */
import type { Pagina } from "../en-el-build";
import { gente, icono, mundo, tx } from "../piezas";

export const evento: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-evento",
  main: `
  <div class="s-esc s-ev" id="s-escena" data-estado="working">${mundo("race", { primero: true })}
    <div class="s-dentro">
      <div class="s-nombre" id="ev-nombre-box" style="display:none"><p class="s-rotulo" data-i="evNombreL">${t("evNombreL")}</p><p class="s-titulo" id="ev-titulo"></p></div>
      <div id="s-anuncio" class="sr-only" role="status" aria-atomic="true"></div>
      <section class="verdict" id="ev-veredicto">
        <p class="kicker" id="ev-kicker">Revisando</p>
        <h1 id="ev-veredicto-t">Revisando los sorteos</h1>
        <p class="lead" id="ev-detalle"></p>
        <p class="note" id="ev-aviso" style="display:none"></p>
        <button class="s-tecla" id="ev-otra-vez" type="button" hidden>${icono("otra")}${tx(t, "span", "evOtraVez")}</button>
        ${tx(t, "a", "sPegarOtro", "s-tecla", ' id="s-pegar-otro" href="/sorteo-verificable.html#comprobar" hidden')}
      </section>
      ${gente([5, 6], "s-ev-gente")}
    </div>
  </div>
  <aside class="logo-franja" id="logo-franja" role="note" hidden></aside>
  <section class="s-seccion ev-lista" id="ev-lista-box">
    <div class="ev-cabeza">${tx(t, "h2", "evListT", "s-titulo")}<span class="kicker" id="ev-count"></span></div>
    <div id="ev-lista" class="s-camino"></div>
    <p class="note" id="ev-otros" hidden></p>
    ${tx(t, "p", "evLead", "note")}
    ${tx(t, "p", "evNota", "note")}
    <div id="ev-noche" role="status" aria-live="polite" hidden></div>
  </section>
  <section class="s-barra ev-acciones">
    <button class="primary s-tecla" id="ev-seguir" type="button" hidden>${icono("jugar")}<span></span></button>
    <button class="primary s-tecla" id="ev-compartir" type="button" hidden>${icono("mensaje")}${tx(t, "span", "sMandar")}</button>
    <button class="ghost s-boton" id="ev-copiar" type="button" data-i="evCopiar" hidden>${t("evCopiar")}</button>
    ${tx(t, "a", "evSortear", "ghost s-boton", ' href="/"')}
  </section>`,
  guiones: ["/src/evento.ts", "/src/sitio/evento.ts"],
  hojas: ["/src/sitio/comprobacion.css", "/src/sitio/evento.css"],
});
