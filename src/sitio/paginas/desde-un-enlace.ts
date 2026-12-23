/**
 * Lo que se abre desde el celular, parado en un evento o con un mensaje de alguien: anotar a un equipo, ver a quién le toca regalarle y la
 * página que no existe. Primero lo que hay que hacer. Lo que pasa adentro lo sigue escribiendo su código de siempre, en los mismos lugares.
 */
import type { Pagina } from "../en-el-build";
import { conPremio, mundo, mundoAtras, tx } from "../piezas";
import { svgDeLlama } from "../../ui/llama-poses";
import { entre } from "./lectura";

/** El registro de un equipo: su formulario es el de hoy, entero, con su figura asomada. */
export const equipos: Pagina = ({ deHoy }) => ({
  aqui: "",
  clase: "s-equipos",
  main: `
  <section class="s-esc s-mano">${mundoAtras("race")}
    <div class="s-dentro">${entre(deHoy, "<main>", "</main>").replace('<div class="eqp-tarjeta">', () => `<div class="eqp-tarjeta"><div class="s-encima">${conPremio("Omar Ortiz", "credencial", { muestra: "a la vista" })}</div>`)}</div>
  </section>`,
  guiones: ["/src/equipos-registro.ts", "/src/sitio/movimiento.ts"],
  hojas: ["/src/sitio/desde-un-enlace.css"],
});

/** El Amigo secreto: quién abre, a quién le regala y que no se lo cuente a nadie. Con un enlace roto, a quién pedírselo. */
export const confirmar: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-confirmar",
  main: `
  <section class="s-esc s-mano">${mundoAtras("pinata")}
    <div class="s-dentro">
      <section class="s-no-abre" id="c-error" hidden>
        ${svgDeLlama("preocupa")}
        ${tx(t, "h1", "confirmarError", "s-titulo")}
        ${tx(t, "p", "confirmarErrorB", "s-bajada")}
        ${tx(t, "a", "confirmarIr", "s-tecla", ' href="/"')}
      </section>
      <section class="s-regalo" id="c-ok" hidden>
        <p class="s-rotulo" id="c-premio"></p>
        <p class="s-para" id="c-para"></p>
        <p class="s-titulo" id="c-hacia" role="heading" aria-level="1"></p>
        <div class="s-encima" id="s-quien" aria-hidden="true"></div>
        ${tx(t, "p", "confirmarNota", "s-bajada")}
        ${tx(t, "a", "navComo", "s-boton", ' href="/como-funciona.html"')}
      </section>
    </div>
  </section>`,
  guiones: ["/src/confirmar.ts", "/src/sitio/confirmar.ts"],
  hojas: ["/src/sitio/desde-un-enlace.css"],
});

/** Siempre a la vista, también sin guiones: quien tiene el navegador en otro idioma ve la página en español, y esto lo entiende. Va debajo de la tecla, que así entra en un celular bajo. */
const EN_INGLES = "This page doesn't exist. If someone sent you a receipt, open the full link.";

/** La dirección que no existe: una llama que se salió de la carrera, qué pasó en una línea y a dónde ir. */
export const noEsta: Pagina = ({ t }) => ({
  aqui: "",
  clase: "s-no-esta",
  main: `
  <section class="s-esc s-mano">${mundo("race", { primero: true })}
    <div class="s-dentro">
      <div class="s-no-abre">
        ${svgDeLlama("preocupa")}
        ${tx(t, "h1", "sNoEstaT", "s-titulo")}
        ${tx(t, "p", "sNoEstaB", "s-bajada")}
        ${tx(t, "a", "ctaGo", "s-tecla", ' href="/#sortear"')}
        <p class="s-bajada s-en-ingles" lang="en">${EN_INGLES}</p>
        <div class="s-salidas">${tx(t, "a", "sComprobar", "s-boton", ' href="/sorteo-verificable.html"')}${tx(t, "a", "cPortada", "s-boton", ' href="/"')}</div>
      </div>
    </div>
  </section>`,
  guiones: ["/src/sitio/no-esta.ts"],
  hojas: ["/src/sitio/desde-un-enlace.css"],
  sinSusEstilos: true,
  titulo: "sNoEstaT",
});
