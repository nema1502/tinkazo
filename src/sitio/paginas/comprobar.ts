/**
 * Comprobar un sorteo: primero el veredicto y quién ganó, con lo suyo en alto. Después las tres cosas que se comprueban, buscar un
 * nombre, mandarlo y lo técnico, plegado. Lo que se comprueba lo sigue haciendo `src/verify.ts`, que escribe en estos mismos lugares.
 *
 * Nace diciendo que falta comprobar: quien la lee sin correrla no se lleva un sí para cualquier enlace.
 */
import { SOMBRA } from "../../personajes/sombra";
import type { Pagina } from "../en-el-build";
import { deVinilo, icono, papelitos, rayos, tx } from "../piezas";
import { TEXTOS_COMPROBAR } from "../textos-comprobar";

export const comprobar: Pagina = ({ t }) => {
  const prueba = (n: 1 | 2 | 3, dibujo: "candado" | "estrella" | "celular"): string =>
    `<li class="s-prueba" id="s-p${n}">${deVinilo(dibujo)}${tx(t, "b", `sP${n}Aun`)}<span class="s-marca-ok" aria-hidden="true">${icono("listo")}${icono("mal")}${icono("menos")}</span></li>`;
  const tecnico = (k: string, id: string, cuerpo: string, mas = "", lado = ""): string => `<section class="s-tecnico" id="${id}"${mas}><div class="head">${tx(t, "h3", k)}${lado}</div><div class="body">${cuerpo}</div></section>`;
  // La gente del sorteo, esperando contenta: primero sus sombras y, apenas se la conoce, cada quien con su muñeco (`../comprobar.ts`).
  const publico = `<div class="s-publico">${Array.from({ length: 12 }, () => `<span>${SOMBRA}</span>`).join("")}</div>`;
  const afuera = ' target="_blank" rel="noopener"';
  return {
    aqui: "",
    clase: "s-comprobar",
    main: `
  <div class="s-telon" id="s-telon" aria-hidden="true"><i></i><i></i>${tx(t, "p", "vYaEmpieza")}${tx(t, "small", "vWorking")}<b id="s-telon-n"></b>${publico}</div><noscript><style>.s-telon{display:none}</style></noscript>
  <div class="s-esc s-cb" id="s-escena" data-estado="working">
    <div class="s-fiesta" aria-hidden="true">${rayos()}${papelitos(30)}</div>
    <div class="s-dentro">
      <div id="s-anuncio" class="sr-only" role="status" aria-atomic="true"></div>
      <section class="verdict" id="verdict">
        <p class="kicker" id="verdict-kicker">Revisando…</p>
        <h1 id="verdict-title">Revisando el sorteo</h1>
        <p class="lead" id="verdict-detail"></p>
        <noscript>${tx(t, "p", "sAunNada", "lead")}<p class="lead" lang="en">${TEXTOS_COMPROBAR.en.sAunNada}</p></noscript>
        <p class="note sin-sello" id="verdict-sin-sello" role="note" style="display:none"></p>
        <details class="tecnico" id="verdict-tech" style="display:none">${tx(t, "summary", "tecnicoT")}<p class="entity" id="verdict-tech-body" style="white-space:pre-line"></p></details>
        <div class="row" id="finish-box" style="display:none">${tx(t, "button", "vFinish", "primary s-tecla", ' id="btn-finish"')}<span class="note" id="finish-note"></span></div>
        ${tx(t, "a", "sPegarOtro", "s-tecla", ' id="s-pegar-otro" href="/sorteo-verificable.html#comprobar" hidden')}
      </section>
      <div class="s-quien">
        <div class="s-cara" aria-hidden="true"><div class="s-cara-gente">${publico}</div><div class="s-cara-casi">${deVinilo("casi")}</div><div class="s-cara-duda">${deVinilo("duda")}</div><div class="s-cara-mal">${deVinilo("mal")}</div></div>
        <section id="sec-result" style="display:none">
          <div class="s-ganadores" id="s-ganadores" aria-hidden="true"></div>
          <div class="s-placa"><p class="s-placa-t">${tx(t, "span", "vResult", "", ' id="v-result-t"')} <span class="kicker" id="v-round"></span></p><div id="v-winners"></div></div>
        </section>
        <aside class="logo-franja" id="logo-franja" role="note" hidden></aside>
      </div>
      <div class="s-lado">
        <ul class="s-pruebas" id="s-pruebas">${prueba(1, "candado")}${prueba(2, "estrella")}${prueba(3, "celular")}</ul>
        <div class="s-acciones">
          <button class="s-tecla" id="btn-compartir" type="button" style="display:none">${icono("mensaje")}${tx(t, "span", "sMandar")}</button>
          <button class="s-boton" id="s-rehacer" type="button">${icono("otra")}${tx(t, "span", "sRehacer")}</button>
          <a class="s-boton" id="btn-comprobar" href="#sec-checks">${icono("hoja")}${tx(t, "span", "vQuieroComprobar")}</a>
        </div>
      </div>
    </div>
  </div>
  <p class="note s-bloque" id="v-otros" hidden></p>
  <section class="block s-bloque" id="sec-pagos" style="display:none"><div class="head">${tx(t, "h2", "pgTitulo")}</div><div class="body" id="pagos-cuerpo"></div></section>
  <aside class="lore leyenda s-bloque" id="leyenda-box" style="display:none"></aside>
  <section class="s-seccion s-busca">
    ${tx(t, "h2", "sEstabas", "s-titulo")}
    <p class="note" id="v-personas" style="display:none" data-i="vListaDePersonas">${t("vListaDePersonas")}</p>
    <div class="s-campo"><span id="s-buscado" aria-hidden="true">${SOMBRA}</span><label class="sr-only" for="v-buscar" data-i="buscateL">${t("buscateL")}</label><input id="v-buscar" type="search" autocomplete="off" placeholder="${t("buscatePh")}" data-i-ph="buscatePh" /></div>
    <p class="buscar-out" id="v-buscar-out" role="status" aria-live="polite"></p>
    <div class="s-lista-t">${tx(t, "h3", "vListLink", "", ' id="v-list-h"')}<span class="kicker" id="v-count"></span></div>
    <div class="names" id="v-names"></div>
  </section>
  <aside id="confianza" hidden></aside>
  <div class="s-seccion s-tecnicos">
    <details class="s-panel" id="s-tecnico">${tx(t, "summary", "sTecnico")}
      ${tecnico("vChecks", "sec-checks", '<ul class="checks" id="checks"></ul><p class="note" id="v-hash"></p>', "", '<span class="kicker" id="v-net"></span>')}
      <div id="v-noche" role="status" aria-live="polite" hidden></div>
      ${tecnico("vSeals", "sec-seals", `<p class="note" id="v-seals-why"></p><div id="v-seals-list"></div>`, ' style="display:none"', '<span class="kicker" id="v-seals-since"></span>')}
      <details class="tecnico" id="s-avanzado">${tx(t, "summary", "sAvanzado")}
      ${tecnico("tecnicoT", "s-prueba-t", `<p class="entity" id="v-proof"></p><div class="row"><a id="v-drand" class="s-boton" data-i="vRound"${afuera}>${t("vRound")}</a><a id="v-contract" class="s-boton" style="display:none" data-i="vContract"${afuera}>${t("vContract")}</a><a id="v-tx" class="s-boton" style="display:none" data-i="vTx"${afuera}>${t("vTx")}</a></div>`)}
      ${tecnico("vHow", "s-como", `${tx(t, "p", "vHowIntro", "note")}<pre class="steps-code" id="v-steps"></pre>${tx(t, "a", "vProtocol", "s-boton", ` href="https://github.com/nema1502/tinkazo/blob/main/docs/protocolo.md"${afuera}`)}`)}
      </details>
    </details>
    ${tx(t, "a", "sSortear", "s-boton", ' href="/"')}
  </div>`,
    guiones: ["/src/verify.ts", "/src/sitio/comprobar.ts"],
    hojas: ["/src/sitio/comprobacion.css", "/src/sitio/comprobar.css"],
  };
};
