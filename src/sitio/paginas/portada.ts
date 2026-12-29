/**
 * La portada: el mundo a pantalla completa con la gente parada sobre el botón y, al bajar, una idea por pantalla. Vive en la misma
 * página que la herramienta, así que no la reescribe: cambia solo lo de la portada y deja todo lo demás como está. Lo que el código de
 * siempre busca (los botones de entrar, el ejemplo, el stand y los términos) sigue con sus mismas marcas.
 */
import qrcode from "qrcode-generator";
import type { Dibujo } from "../../premios-vivos/dibujos";
import type { Contexto } from "../en-el-build";
import { svgDeLlama } from "../../ui/llama-lanuda";
import { PUESTITO_DE_PAGINA } from "../../marca-de-empresa/dibujo";
import { aLaCarrera, aLaGuia, aLaRuleta, conPremio, deVinilo, estrellas, fotoDelMundo, gente, hechoConStellar, MENU, mundo, papelitos, pie, premio, premiosAlAcercarse, rayos, soyEmpresa, soyEmpresaEnMas, tx, txHtml, type Textos } from "../piezas";

/** Los ocho juegos del selector, con su clave en el diccionario. */
export const JUEGOS: readonly (readonly [id: string, clave: string])[] = [
  ["race", "gameRace"], ["sapo", "gameSapo"], ["trompo", "gameTrompo"], ["pinata", "gamePinata"], ["wheel", "gameWheel"], ["guajojo", "gameGuajojo"], ["toborochi", "gameToborochi"],
  ["bolillas", "gameBolillas"],
];

/** El QR del ejemplo. Se puede escanear de verdad: abre una carrera con una lista inventada. */
const ENLACE_DEL_QR = "https://tinkazo.app/?demo=race";
function qr(t: Textos): string {
  const q = qrcode(0, "M");
  q.addData(ENLACE_DEL_QR);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) {
    let ancho = 1;
    while (x + ancho < n && q.isDark(y, x + ancho)) ancho++;
    d += `M${x} ${y}h${ancho}v1h-${ancho}z`;
    x += ancho;
  }
  const lado = n + 8;
  return `<svg class="s-qr" viewBox="-4 -4 ${lado} ${lado}" shape-rendering="crispEdges" role="img" data-i-aria="sQrAlt" aria-label="${t("sQrAlt")}"><rect x="-4" y="-4" width="${lado}" height="${lado}" fill="#fff"/><path fill="#171126" d="${d}"/></svg>`;
}

/** El botón de entrar, con las marcas que usa el código de siempre. */
const entrar = (t: Textos): string => `<div class="hero-ctas"><a class="primary cta cta-entrar s-tecla" href="#sortear" data-cta-entrar>${tx(t, "span", "ctaHero", "cta-t")}</a></div>`;
const terminos = (t: Textos): string => txHtml(t, "p", "entrarTerminos", "hero-terminos");

/** Quien ganó en una pantalla chica: la de la sala y la del celular muestran lo mismo. */
const gano = (): string => `${rayos()}${papelitos(12)}${conPremio("Nora Flores", "termo", { oro: true, muestra: "más abajo" })}<b>Nora Flores</b>`;

/** La llama festeja detrás de la gente, al final. Pide su imagen al acercarse (`llama-al-acercarse.ts`), y mientras tanto se ve su silueta. */
const llamaQueFesteja = (): string => svgDeLlama("festeja", "grande").replace(/<image href="\/llama\/([a-z-]+)\.webp\?v=([0-9a-f]+)"/, '<image data-llama="$1" data-v="$2"');

// Las columnas de .s-juegos: desde 760 la primera tarjeta ocupa dos, y desde 1100 la grilla comparte la fila con el texto.
const juego = (t: Textos, [id, k]: readonly [string, string], i: number): string => {
  const grilla = "(min(100vw, 1200px) - 138px) * 13 / 23";
  const columna = (total: string): string => i === 0 ? `calc((${total} * 2 - 12px) / 3)` : `calc((${total} - 24px) / 3)`;
  const ancho = `(min-width: 1100px) ${columna(grilla)}, (min-width: 760px) ${columna("(100vw - 36px)")}, (max-width: 289px) calc(100vw - 36px), calc(50vw - 24px)`;
  return `<a href="/?demo=${id}">${fotoDelMundo(id, { ancho })}${tx(t, "span", k)}</a>`;
};

export function portada(html: string, c: Contexto): string {
  const { t } = c;
  const real = /<a class="sec-link" href="([^"]+)" data-i="confReal"/.exec(html)?.[1];
  if (!real) throw new Error("La portada de hoy ya no trae el sorteo real.");
  const paso = (clase: string, texto: string, dibujo: string): string => `<section class="s-paso ${clase}"><div class="s-asoma">${texto}</div><div class="s-asoma" style="--i:1">${dibujo}</div></section>`;
  const justo = (dibujo: "candado" | "estrella" | "celular", n: 1 | 2 | 3): string => `<li class="s-asoma" style="--i:${n}">${deVinilo(dibujo)}${tx(t, "h3", `sJusto${n}T`)}${tx(t, "p", `sJusto${n}B`)}</li>`;
  // El título lleva a la página de lo suyo, y se puede tocar toda la tarjeta (`portada.css`).
  const uso = (dibujo: Dibujo, n: number, pagina: string): string => `<li class="s-panel s-asoma" style="--i:${n}">${premio(dibujo, "", `--pv-pausa:-${n}s`)}<div><h3>${pagina ? tx(t, "a", `uso${n}t`, "", ` href="/${pagina}.html"`) : aLaGuia(t, `uso${n}t`, "sorteo-en-una-fiesta", "door-prize-drawing")}</h3>${tx(t, "p", `uso${n}b`)}</div></li>`;
  const pregunta = (n: number): string => `<details class="s-panel">${tx(t, "summary", `faq${n}q`)}${n === 5 ? txHtml(t, "p", "faq5a") : tx(t, "p", `faq${n}a`)}</details>`;
  // Vive en la página de la herramienta, y muchos premios están abajo o no se ven en una pantalla chica: ninguno se pide al abrir.
  const nueva = premiosAlAcercarse(`<div class="s-portada portada-only">
  <section class="s-esc s-hero">${mundo("race", { primero: true, enLaHerramienta: true })}
    <div class="s-flotan" aria-hidden="true">${premio("polera", "s-f1")}${premio("usdc", "s-f2")}${premio("termo", "s-f3")}${premio("torta", "s-f4")}</div>
    <div class="s-dentro">
      ${tx(t, "h1", "sH1", "s-titulo")}
      ${tx(t, "p", "sBajada", "s-bajada")}
      <div class="s-escenario">
        ${gente([8, 9, 8])}
        ${entrar(t)}
        <p class="hero-empresa"><a class="s-boton s-soy-hero" href="/crear-campana.html" data-campana-enlace>${PUESTITO_DE_PAGINA}${tx(t, "span", "sSoyEmpresa")}</a>${tx(t, "a", "sVerEjemplo", "s-boton s-ejemplo", ' href="/?demo=race"')}</p>
        ${terminos(t)}
        ${hechoConStellar(t, "", false)}
      </div>
    </div>
  </section>
  <div class="s-pasos">
    ${paso("s-con-qr", `${tx(t, "h2", "sQrT", "s-titulo")}${tx(t, "p", "sQrB")}${tx(t, "button", "ctaStand", "s-boton", ' type="button" data-entrar-stand')}`, `<div class="s-marco">${qr(t)}${gente([7, 6])}</div>`)}
    <section class="s-paso s-mundos" id="juegos"><div class="s-asoma">${tx(t, "h2", "sMundoT", "s-titulo")}${tx(t, "p", "sMundoB")}</div><div class="s-asoma" style="--i:1"><div class="s-juegos">${JUEGOS.map((j, i) => juego(t, j, i)).join("")}</div><div class="s-botones">${aLaRuleta(t)}${aLaCarrera(t)}</div></div></section>
    ${paso("s-a-la-vez", `${tx(t, "h2", "sTodosT", "s-titulo")}${tx(t, "p", "sTodosB")}${tx(t, "button", "ctaEnsayo", "s-boton", ' type="button" data-entrar-ensayo')}`, `<div class="s-pantallas" aria-hidden="true"><div class="s-tele">${gano()}</div><div class="s-celu">${gano()}</div></div>`)}
  </div>
  <section class="s-justo" id="confiar">${estrellas()}
    <div class="s-seccion">
      ${tx(t, "h2", "sJustoT", "s-titulo")}
      <ul>${justo("candado", 1)}${justo("estrella", 2)}${justo("celular", 3)}</ul>
      ${tx(t, "p", "conf1b", "s-largo")}
      <div class="s-botones">${tx(t, "a", "sComoFunciona", "s-boton", ' href="/como-funciona.html"')}${tx(t, "a", "sSorteoReal", "s-boton", ` href="${real}"`)}</div>
      ${hechoConStellar(t)}
    </div>
  </section>
  <section class="s-seccion s-para" id="para-quien">
    ${tx(t, "h2", "sParaT", "s-titulo")}
    <ul>${uso("credencial", 1, "sorteo-para-meetup")}${uso("libro", 2, "sorteo-en-clase")}${uso("torta", 3, "")}${uso("bolsa", 4, "sorteo-para-eventos")}</ul>
    <article class="s-panel s-empresa" data-campana-enlace><div class="s-encima">${conPremio("Rosa Poma", "usdc", { muestra: "más abajo" })}</div><div>${tx(t, "h3", "sEmpresaT")}${tx(t, "p", "sEmpresaB")}${tx(t, "a", "ptEmpresaA", "s-boton", ' href="/crear-campana.html"')}</div></article>
  </section>
  <section class="s-seccion s-preguntas" id="preguntas">
    ${tx(t, "h2", "faqT", "s-titulo")}
    <div class="faq"><details class="s-panel" open>${tx(t, "summary", "sQueEsQ")}${tx(t, "p", "sQueEsA")}</details>
      ${[1, 2, 3, 4, 5].map(pregunta).join("\n      ")}</div>
  </section>
  <section class="s-esc s-cierre">${mundo("toborochi")}
    <div class="s-dentro"><div>${tx(t, "h2", "sFinT", "s-titulo")}${tx(t, "p", "sFinB", "s-bajada")}</div>
      <div class="s-escenario">${llamaQueFesteja()}${gente([8, 9, 8], "s-salta")}${entrar(t)}${terminos(t)}</div>
    </div>
  </section>
  </div>

  `);
  const desde = html.indexOf('<section class="hero hero-portada portada-only">'), hasta = html.indexOf('<p class="demo-banner app-only"');
  if (desde < 0 || hasta < desde) throw new Error("La portada de hoy cambió de forma: no se encuentra dónde empieza o dónde termina.");
  // El menú va en el mismo orden que en las demás páginas. La herramienta, que comparte esta cabecera, muestra solo los dos de siempre.
  const deSiempre = /(<div class="mas-lista" id="mas-lista">)\s*<a href="\/juegos\.html" data-i="navJuegos">[^<]*<\/a>\s*<a href="\/como-funciona\.html" data-i="navComo">[^<]*<\/a>/;
  if (!deSiempre.test(html)) throw new Error("La portada de hoy cambió de forma: no se encuentra su menú.");
  const delMenu = MENU.map(([href, k]) => tx(t, "a", k, k === "navJuegos" || k === "navComo" ? "" : `s-solo-portada${href.startsWith("/#") ? " s-angosta" : ""}`, ` href="${href}"`)).join("\n          ");
  // Las dos entradas de las empresas que traía esta cabecera, la de la fila y la de Más, son acá las mismas de todas las páginas.
  const enLaFila = /<a href="\/crear-campana\.html" class="nav-empresas-cel"[^>]*>[^<]*<\/a>\s*/, enMas = /<a href="\/crear-campana\.html" data-campana-enlace><span class="nav-emp-l"[^>]*>[^<]*<\/span><span class="nav-emp-c"[^>]*>[^<]*<\/span><\/a>/;
  if (!enLaFila.test(html) || !enMas.test(html)) throw new Error("La portada de hoy cambió de forma: no se encuentra la entrada de las empresas.");
  return `${html.slice(0, desde)}${nueva}${html.slice(hasta)}`
    .replace("<header>", '<header class="s-cab">')
    .replace(deSiempre, (_todo, abre: string) => `${abre}\n          ${delMenu}`)
    .replace(enLaFila, "")
    .replace(enMas, () => soyEmpresaEnMas(t))
    .replace('<nav class="topnav"', () => `${soyEmpresa(t)}\n    <nav class="topnav"`)
    .replace(/<footer>[\s\S]*?<\/footer>/, () => pie(t, "inicio"))
    .replace('<script type="module" src="/src/main.ts"></script>', '<script type="module" src="/src/sitio/portada.ts"></script>\n<script type="module" src="/src/main.ts"></script>');
}
