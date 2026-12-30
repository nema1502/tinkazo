/**
 * Las piezas del sitio con la cara nueva, en un solo lugar. Cada una devuelve su HTML como texto y no toca el DOM: el armado escribe
 * con ellas las páginas enteras (`paginas/`), y las que cambian con lo que se comprueba las usan en el navegador. Cómo se ven está en
 * `piezas.css`, y cómo se usan, en `docs/sitio.md`.
 *
 * Un dibujo siempre va escondido para el lector de pantalla: lo que dice está escrito al lado.
 */
import type { IconoDeVinilo } from "../iconos-vivos/dibujos";
import { iconoSvg } from "../iconos-vivos/svg";
import { clave, type Clave } from "../personajes/clave";
import { EN_ALTO, LUGAR, medidas } from "../personajes/figuras";
import { figuraSvg, LADO_DE_POSE } from "../personajes/svg";
import type { Dibujo } from "../premios-vivos/dibujos";
import { premioSvg } from "../premios-vivos/svg";
import { EN_ALTA, EN_CORTA, PARADO } from "../ui/vitrina/formas";
import { archivoDeQuienLevanta, GRUPO, LADO_DE_QUIEN_LEVANTA, LEVANTAN } from "./muestras";

export { icono, type Icono } from "./iconos";
export type { IconoDeVinilo };

/** Lo que una pieza necesita de la página: sus textos en español, que es como sale el HTML. */
export interface Textos {
  (clave: string): string;
}

const seguro = (v: string): string => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const conClase = (clase: string): string => (clase ? ` class="${clase}"` : "");

/** Un texto del diccionario en su etiqueta, listo para cambiar de idioma. */
export const tx = (t: Textos, etiqueta: string, k: string, clase = "", mas = ""): string =>
  `<${etiqueta}${conClase(clase)} data-i="${k}"${mas}>${seguro(t(k))}</${etiqueta}>`;
/** Lo mismo con un texto que trae enlaces adentro. */
export const txHtml = (t: Textos, etiqueta: string, k: string, clase = "", mas = ""): string =>
  `<${etiqueta}${conClase(clase)} data-i-html="${k}"${mas}>${t(k)}</${etiqueta}>`;

/** La llama de la casa. */
export const LLAMA = `<svg viewBox="-0.5 -2.5 23 27" aria-hidden="true"><path d="M2 11h16v7H2zM15 3h4v10h-4zM14 0h8v4h-8zM20-2h2v3h-2zM3 18h2.5v6H3zM8 18h2.5v6H8zM12.500 18H15v6h-2.500zM16 18h2.500v6H16zM0 9h3v4H0z"/></svg>`;

/**
 * Un icono de vinilo (`src/games/tres/iconos/`): las tres cosas que hacen justo a un sorteo, y las tres caras de uno que no salió redondo.
 * Pide su imagen recién al acercarse, y el que no se ve no la pide. Mientras tanto va su silueta, en su mismo lugar.
 */
export const deVinilo = (cual: IconoDeVinilo): string => premiosAlAcercarse(iconoSvg(cual, "s-icono"));

/* ---------- La gente ---------- */

/**
 * Un grupo parado en filas, de atrás hacia adelante. Cuántas entran por fila lo decide la hoja: en una pantalla angosta los últimos de
 * cada fila no se muestran. Son los muñecos de muestra (`muestras.ts`), todos en una sola imagen, que pone la hoja.
 */
export function gente(filas: readonly number[], clase = ""): string {
  let n = 0;
  const cuerpo = filas.map((cuantos, f) => {
    const personas = Array.from({ length: cuantos }, () => `<i class="s-p" style="--n:${n % 7};--k:${n++ % GRUPO.length}"></i>`).join("");
    return `<div class="s-fila" data-fila="${filas.length - 1 - f}">${personas}</div>`;
  });
  return `<div class="s-gente${clase ? ` ${clase}` : ""}" aria-hidden="true">${cuerpo.join("")}</div>`;
}

/**
 * Alguien en grande, con lo suyo en alto. `oro` es de quien ganó y de nadie más. Quien es de muestra
 * (`muestras.ts`) va con su muñeco, en una imagen: la que no está a la vista al abrir baja al acercarse, y la que se vuelve a dibujar con cada
 * toque (`al momento`) sale en el mismo cuadro, sin parpadear. Los demás son personas de un sorteo: con `solo` se ve su premio en grande,
 * en el lugar donde va a aparecer su muñeco (`munecos.ts`), y sin eso van con su figura, para donde no hay 3D.
 */
export function conPremio(quien: string | Clave | null, premio: Dibujo, { oro = false, muestra, de, solo = false }: { oro?: boolean; muestra?: "a la vista" | "más abajo" | "al momento"; de?: Clave | null; solo?: boolean } = {}): string {
  const { ancho, alto } = medidas("grande", "gana"), lado = LADO_DE_POSE.grande, { x, y, lado: hueco } = LUGAR.grande;
  const pc = (v: number): string => `${((v / lado) * 100).toFixed(2)}%`;
  if (muestra && LEVANTAN[quien ?? ""]?.oro !== oro) throw new Error(`falta la imagen de ${quien} (src/sitio/muestras.ts)`);
  const figura = solo ? "" : muestra
    ? `<img class="fig" src="${archivoDeQuienLevanta(quien ?? "")}" width="${LADO_DE_QUIEN_LEVANTA}" height="${LADO_DE_QUIEN_LEVANTA}" alt=""${muestra === "más abajo" ? ' loading="lazy"' : ""} decoding="${muestra === "al momento" ? "sync" : "async"}" />`
    : figuraSvg(de !== undefined ? de : typeof quien === "string" ? clave(quien) : quien, "grande", oro ? "gana" : { sube: 1 });
  const { cosa } = EN_ALTO, donde = solo ? [0.13 * lado, 0.2 * lado, 0.74 * lado] : muestra ? [cosa.x * lado, cosa.y * lado, cosa.lado * lado] : [(lado - ancho) / 2 + x, lado - alto + y, hueco], [izq, arriba, mide] = donde.map(pc);
  return `<div class="s-alza${oro ? " s-oro" : ""}" aria-hidden="true">${figura}<div class="s-lleva" style="left:${izq};top:${arriba};width:${mide}">${premioSvg(premio)}</div></div>`;
}

/** A quién se dibuja con un premio cuando todavía no ganó nadie: diez de los de muestra, con su muñeco. */
const QUIENES_GANAN = "Carla Vargas,Hugo Choque,Elena Condori,Omar Ortiz,Rosa Poma,Beto Rojas,Lucía Paredes,Diego Cruz,Paola Torrez,Nora Salazar".split(",");
/**
 * Tantas personas como premios, cada una con el suyo en alto: hasta cinco en una fila y hasta diez en dos. Sin premio elegido va la caja
 * sorpresa, apagada. Con `ganaron`, las de verdad, cada una con su personaje: solo ellas van en `oro`.
 */
export function ganan(cuantas: number, premio: Dibujo | null, ganaron?: readonly (Clave | null)[]): string {
  const cosa = premio ?? "sorpresa";
  const van = (ganaron ? ganaron.map((de) => conPremio(null, cosa, { oro: true, de })) : QUIENES_GANAN.map((quien) => conPremio(quien, cosa, { muestra: "al momento" }))).slice(0, Math.min(cuantas, 10));
  const porFila = van.length > 5 ? Math.ceil(van.length / 2) : Math.max(1, van.length);
  return `<div class="s-ganan${premio === null ? " s-sin-elegir" : ""}" data-filas="${van.length > 5 ? 2 : 1}" style="--n:${porFila}" aria-hidden="true">${van.join("")}</div>`;
}

/** Un premio suelto, que flota. */
export const premio = (cual: Dibujo, clase = "", estilo = ""): string => `<span class="s-premio${clase ? ` ${clase}` : ""}"${estilo ? ` style="${estilo}"` : ""} aria-hidden="true">${premioSvg(cual)}</span>`;

/**
 * Los premios y los iconos de un HTML, para que cada uno pida su imagen recién al acercarse (`movimiento.ts`). Un dibujo adentro de un SVG no sabe
 * esperar solo, como una foto. Mientras tanto se ve su silueta. El HTML lleva cuál es, y no una dirección: la arma quien lo trae.
 */
export const premiosAlAcercarse = (html: string): string => html.replaceAll('<image href="/premios/', '<image data-dibujo="').replaceAll('<image href="/iconos/', '<image data-icono="');

/* ---------- La fiesta ---------- */

const RAYO = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2, b = a + 0.2, p = (v: number): string => (v * 100).toFixed(1);
  return `M0 0L${p(Math.cos(a))} ${p(Math.sin(a))}L${p(Math.cos(b))} ${p(Math.sin(b))}z`;
}).join("");
export const rayos = (): string => `<svg class="s-rayos" viewBox="-100 -100 200 200" aria-hidden="true"><path d="${RAYO}"/></svg>`;

const COLORES_DEL_PAPEL = ["#ffd24d", "#fff6e9", "#ff5cb3", "#22cdbb", "#9b7bff", "#ff8b3d"];
/** Papelitos que caen. Siempre los mismos: el dibujo no usa azar. */
export function papelitos(cuantos = 28): string {
  const cada = Array.from({ length: cuantos }, (_, i) => {
    const s = (paso: number, tope: number): number => ((i + 1) * paso) % tope;
    return `<i style="--x:${s(37, 100)}%;--w:${8 + s(5, 9)}px;--h:${8 + s(7, 10)}px;--c:${COLORES_DEL_PAPEL[i % COLORES_DEL_PAPEL.length] ?? ""};--s:${(3 + s(13, 30) / 10).toFixed(1)}s;--r:-${(s(17, 60) / 10).toFixed(1)}s"></i>`;
  });
  return `<div class="s-papelitos" aria-hidden="true">${cada.join("")}</div>`;
}

/** Un cielo de noche, con estrellas quietas. */
export function estrellas(cuantas = 40): string {
  const cada = Array.from({ length: cuantas }, (_, i) => `<i style="left:${((i + 1) * 61) % 100}%;top:${((i + 1) * 37) % 100}%;--t:${2 + ((i * 2) % 5)}px"></i>`);
  return `<div class="s-estrellas" aria-hidden="true">${cada.join("")}</div>`;
}

/* ---------- Los mundos ---------- */

export type Mundo = "race" | "toborochi";
/** Un celular o una tableta parada, de pantalla fina, donde la foto común se estiraba al doble. La herramienta pide la misma foto (`ui/mundo/escenario.ts`). */
export const FINA = "(max-width: 760px) and (min-resolution: 1.5dppx), (orientation: portrait) and (max-width: 1100px) and (min-resolution: 1.5dppx)";
/** Un celular parado de pantalla fina: la foto de la largada, la misma que pide la herramienta (`ui/vitrina/formas.ts`). */
const LARGADAS = [["largada-corta", EN_CORTA], ["largada", EN_ALTA], ["largada-baja", ""]].map(([forma, donde = ""]) =>
  [forma as string, donde.split(", ").map((una) => [PARADO, "(min-resolution: 1.5dppx)", una].filter(Boolean).join(" and ")).join(", ")] as const);
/** Toda pantalla más ancha que un celular parado. La de 1.600 puntos pesaba menos de la mitad y se veía lavada también en una compu de 1366: queda solo para quien no elige entre fotos. */
export const GRANDE = "(min-width: 761px)";
/**
 * Un mundo de fondo, a pantalla completa. Es una foto del juego en 3D: una acostada y una parada, de noche y de día, y cada una en dos
 * tamaños. El navegador baja una sola, la primera que le va: en un celular de pantalla fina y en un monitor grande, la que no se estira.
 * `primero` es lo que se ve al abrir la página, y se pide antes que todo. `enLaHerramienta`: después sigue en la herramienta, con la misma foto.
 */
export function mundo(cual: Mundo, { primero = false, enLaHerramienta = false }: { primero?: boolean; enLaHerramienta?: boolean } = {}): string {
  const f = (forma: string, dia: boolean): string => `/mundos/${cual}-${forma}${dia ? "-light" : ""}.webp`;
  const formas = [...(enLaHerramienta ? LARGADAS : []), ["nitida", FINA], ["alto", "(max-width: 760px)"], ["grande", GRANDE], ["ancho", ""]];
  const fuentes = [true, false].flatMap((dia) => formas.map(([forma, pantalla]) => {
    // Una pantalla puede ser de dos maneras, y el tema va en las dos.
    const media = pantalla.split(", ").map((una) => [dia ? "(prefers-color-scheme: light)" : "", una].filter(Boolean).join(" and ")).join(", ");
    return media && `<source srcset="${f(forma, dia)}" media="${media}" />`;
  })).join("");
  return `<div class="s-fondo" aria-hidden="true"><picture>${fuentes}` +
    `<img src="${f("ancho", false)}" width="1600" height="900" alt="" ${primero ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'} /></picture></div>`;
}
/** Lo que baja quien no va a ver una foto: un punto vacío, escrito acá mismo. Escondida con la hoja, se bajaba igual. */
const NADA = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
/**
 * El mismo mundo un paso atrás, desenfocado, para leer encima. Va en chico: desenfocado, el tamaño no se nota. Con `soloAncho`, el de una
 * página que en el celular no lo muestra: ahí no se baja, y en lo demás no le gana el turno a la foto principal.
 */
export const mundoAtras = (cual: string, { soloAncho = false }: { soloAncho?: boolean } = {}): string =>
  `<div class="s-fondo s-atras" aria-hidden="true"><picture>${soloAncho ? `<source srcset="${NADA}" media="(max-width: 759px)" />` : ""}<source srcset="/mundos/${cual}-chica-light.webp" media="(prefers-color-scheme: light)" /><img src="/mundos/${cual}-chica.webp" width="400" height="320" alt=""${soloAncho ? "" : ' fetchpriority="high"'} /></picture></div>`;

/** La foto de un juego en 3D, para una tarjeta. Lo que es lo dice su nombre, escrito al lado. */
export function fotoDelMundo(cual: string, { alt = "", primero = false, ancho = "" }: { alt?: string; primero?: boolean; ancho?: string } = {}): string {
  // Al forzar el tema se conserva la primera dirección y se quitan las fuentes. Por eso la grande va primero y el img no lleva srcset.
  const fuente = (tema: string): string => {
    const grande = `/mundos/${cual}${tema}.webp`;
    const opciones = ancho ? `${grande} 800w, /mundos/${cual}-chica${tema}.webp 400w` : grande;
    return `<source srcset="${opciones}"${ancho ? ` sizes="${ancho}"` : ""}${tema ? ' media="(prefers-color-scheme: light)"' : ""} />`;
  };
  return `<picture>${fuente("-light")}${ancho ? fuente("") : ""}<img src="/mundos/${cual}.webp" width="800" height="640" alt="${alt}" ${primero ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'} /></picture>`;
}

/* ---------- La cabecera, el pie y los botones ---------- */

export type Aqui = "inicio" | "juegos" | "como" | "precios" | "verificable" | "terminos" | "seguridad" | "historia" | "eventos" | "clase" | "meetup" | "ruleta" | "marca" | "";

export const marca = (): string => `<a class="wordmark s-marca" href="/" aria-label="Tinkazo"><span class="s-ficha" aria-hidden="true">${LLAMA}</span><span class="wm-text">Tinka<b>zo</b></span></a>`;

/** Un enlace del menú o del pie, escrito como en las demás páginas: el armado busca así el de los eventos para poner al lado el del blog. */
const enlace = (t: Textos, href: string, k: string, aqui: boolean, mas = ""): string => `<a href="${href}"${aqui ? ' aria-current="page"' : ""}${mas} data-i="${k}">${seguro(t(k))}</a>`;

/** El menú, en su orden, para las dos cabeceras: la de las páginas y la de la portada, que comparte la suya con la herramienta. Empresas va al final. */
export const MENU: readonly (readonly [string, string, Aqui])[] = [
  ["/#sortear", "navSortear", ""], ["/#mis-sorteos", "navMis", ""], ["/juegos.html", "navJuegos", "juegos"], ["/como-funciona.html", "navComo", "como"],
  ["/precios.html", "navPrecios", "precios"], ["/sorteo-verificable.html", "sComprobar", "verificable"],
];

const A_EMPRESAS = "/crear-campana.html";

/**
 * Soy una empresa, a la vista en la fila de la cabecera, con el puestito que le pone `marco.css`: en un celular angosto va solo el dibujo y
 * desde que hay lugar, con su nombre. `actual`: la página de armar la campaña, que es a donde lleva.
 */
export const soyEmpresa = (t: Textos, actual = false): string =>
  `<a class="s-soy" href="${A_EMPRESAS}"${actual ? ' aria-current="page"' : ""} data-campana-enlace data-i="sSoyEmpresa">${seguro(t("sSoyEmpresa"))}</a>`;
/** El mismo, como un renglón más de Más, con su nombre siempre a la vista. */
export const soyEmpresaEnMas = (t: Textos, actual = false): string =>
  `<a class="s-soy-fila" href="${A_EMPRESAS}"${actual ? ' aria-current="page"' : ""} data-campana-enlace data-i="sSoyEmpresa">${seguro(t("sSoyEmpresa"))}</a>`;

/**
 * La cabecera de todas las páginas. `lado` es lo que la herramienta pone a la derecha, con su cuenta. `enLaFila`: con Soy una empresa a la
 * vista. Donde la gente llega por un enlace a anotarse o a comprobar va solo adentro de Más, para que nadie se vaya de lo suyo sin querer.
 */
export function cabecera(t: Textos, aqui: Aqui, lado = "", { enLaFila = true, enEmpresas = false }: { enLaFila?: boolean; enEmpresas?: boolean } = {}): string {
  // Un solo botón, el mismo de las demás páginas: `iniciarSelector` lo busca por su id y la lista baja al tocarlo.
  const idiomas = `<nav class="langs" aria-label="idioma"><button id="l-btn" class="s-idioma" type="button" aria-haspopup="menu" aria-expanded="false" data-i-aria="langBtn" aria-label="${seguro(t("langBtn"))}">es</button></nav>`;
  return `<header class="s-cab"><div class="bar">${marca()}${enLaFila ? soyEmpresa(t, enEmpresas) : ""}
    <nav class="topnav" aria-label="páginas"><div class="mas">${tx(t, "button", "navMas", "mas-btn", ' type="button" aria-expanded="false" aria-controls="mas-lista"')}
      <div class="mas-lista" id="mas-lista">
        ${MENU.map(([href, k, cual]) => enlace(t, href, k, cual !== "" && cual === aqui)).join("\n        ")}
        ${soyEmpresaEnMas(t, enEmpresas)}
      </div></div></nav>
    ${lado ? `<div class="header-lado">${idiomas}${lado}</div>` : idiomas}
  </div></header>`;
}

/** La de una página a la que nada lleva: el nombre y nada más. */
export const cabeceraSuelta = (): string => `<header class="s-cab"><div class="bar">${marca()}</div></header>`;

/** El blog tiene una dirección por idioma. Las demás páginas cambian en el lugar: llevan los dos enlaces y se ve el del idioma en que se leen (`marco.css`). */
const alBlog = (suyo: "es" | "en" | null): string =>
  ([["/blog", "es"], ["/en/blog", "en"]] as const).filter(([, l]) => suyo === null || l === suyo).map(([href, l]) => `<a href="${href}" hreflang="${l}"${suyo ? ' aria-current="page"' : ""}>Blog</a>`).join("\n      ");

/** A una guía del blog, que tiene una dirección por idioma: van los dos enlaces y se ve el del idioma en que se lee (`guias.css`). En portugués, el español. */
export const aLaGuia = (t: Textos, k: string, es: string, en: string, clase = ""): string =>
  ([[`/blog/${es}`, "es"], [`/en/blog/${en}`, "en"]] as const).map(([href, l]) => tx(t, "a", k, clase, ` href="${href}" hreflang="${l}"`)).join("");
/** La ruleta y la carrera, cada una con el nombre con que se la busca, a su página. */
export const aLaRuleta = (t: Textos): string => tx(t, "a", "navRuleta", "s-boton", ' href="/ruleta-de-nombres.html"');
export const aLaCarrera = (t: Textos): string => aLaGuia(t, "sCarreraNombres", "carrera-con-nombres", "llama-race-name-picker", "s-boton");

/** El pie: lleva a todas las páginas, con las menos buscadas plegadas, y abiertas si la de ahora está entre ellas, así se ve y se anuncia. Sin `conEmpresas`, como hoy, en las que se abren desde un enlace. `blog` es el idioma de una página del blog, o `false` donde su enlace no va: quien llegó por un enlace a anotarse o a comprobar se iría de lo suyo. */
export function pie(t: Textos, aqui: Aqui, conEmpresas = true, blog: "es" | "en" | false | null = null): string {
  const mas: readonly [string, string, Aqui][] = [
    ["historia", "navHistoria", "historia"], ["marca", "navMarca", "marca"], ["seguridad", "navSeguridad", "seguridad"], ["sorteo-para-meetup", "navMeetup", "meetup"],
    ["sorteo-en-clase", "navClase", "clase"], ["sorteo-verificable", "navVerif", "verificable"], ["ruleta-de-nombres", "navRuleta", "ruleta"], ["sorteo-para-eventos", "navEventos", "eventos"],
  ];
  const afuera = ' target="_blank" rel="noopener"';
  return `<footer class="s-pie"><div class="bar">${tx(t, "span", "footL")}
    <nav class="pies pies-corto" aria-label="secciones">
      ${enlace(t, "/juegos.html", "navJuegos", aqui === "juegos")}
      ${enlace(t, "/como-funciona.html", "navComo", aqui === "como")}
      ${enlace(t, "/precios.html", "navPrecios", aqui === "precios")}
      ${blog === false ? "" : alBlog(blog)}
      ${conEmpresas ? enlace(t, "/crear-campana.html", "navEmpresas", false, " data-campana-enlace") : ""}
      ${enlace(t, "/terminos.html", "navTerminos", aqui === "terminos")}
      ${enlace(t, "mailto:hola@tinkazo.app?subject=Hola%20Tinkazo", "navEscribinos", false)}
      ${enlace(t, "https://tally.so/r/KpzoAA", "navFeedback", false, `${afuera} data-feedback="pie"`)}
      <details class="pies-mas"${mas.some(([, , cual]) => cual !== "" && cual === aqui) ? " open" : ""}>${tx(t, "summary", "navMasPaginas")}<div class="pies-lista">
        ${mas.map(([pagina, k, cual]) => enlace(t, `/${pagina}.html`, k, cual !== "" && cual === aqui)).join("\n        ")}
        ${enlace(t, "https://github.com/nema1502/tinkazo", "navCodigo", false, afuera)}
        ${enlace(t, "https://www.instagram.com/tinkazo.app/", "navInstagram", false, afuera)}
        ${enlace(t, "https://www.linkedin.com/company/tinkazo", "navLinkedin", false, afuera)}
        ${enlace(t, "https://x.com/tinkazoapp", "navX", false, afuera)}
      </div></details>
    </nav>
    ${tx(t, "span", "footR")}
  </div></footer>`;
}

/** Hecho con y el logo oficial de Stellar, sin tocarlo: el blanco sobre lo oscuro y el negro sobre lo claro. */
export const hechoConStellar = (t: Textos, clase = "", perezoso = true): string => {
  const logo = (color: string, tema: string): string => `<img class="built-on-logo built-on-logo-${tema}" src="/terceros/stellar/stellar-logo-${color}-511x128.webp" width="88" height="22" alt="Stellar"${perezoso ? ' loading="lazy" decoding="async"' : ""} />`;
  return `<p class="built-on s-stellar${clase ? ` ${clase}` : ""}"><a class="built-on-link" href="https://stellar.org" target="_blank" rel="noopener">${tx(t, "span", "builtOn", "built-on-text")}${logo("negro", "light")}${logo("blanco", "dark")}</a></p>`;
};
