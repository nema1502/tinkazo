/**
 * Las piezas del sitio con la cara nueva, en un solo lugar. Cada una devuelve su HTML como texto y no toca el DOM: el armado escribe
 * con ellas las páginas enteras (`paginas/`), y las que cambian con lo que se comprueba las usan en el navegador. Cómo se ven está en
 * `piezas.css`, y cómo se usan, en `docs/sitio.md`.
 *
 * Un dibujo siempre va escondido para el lector de pantalla: lo que dice está escrito al lado.
 */
import { clave, type Clave } from "../personajes/clave";
import { LUGAR, medidas } from "../personajes/figuras";
import { figuraSvg, LADO_DE_POSE } from "../personajes/svg";
import { TONOS, TONOS_GANA } from "../personajes/tonos";
import type { Dibujo } from "../premios-vivos/dibujos";
import { premioSvg } from "../premios-vivos/svg";

export { icono, type Icono } from "./iconos";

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

/** Dibujos de cuadritos: las tres cosas que hacen justo a un sorteo, y las tres caras de uno que no salió redondo: a medias, sin poder mirarlo y mal. */
const CUADRITOS = {
  candado: "....kkkkkkkk.... ...kwwwwwwwsk... ..kwwkkkkkkwsk.. ..kwsk....kwsk.. ..kwsk....kwsk.. .kkkkkkkkkkkkkk. .kttttttttttTTk. .ktttttttttttTk. .kttkttttttkTTk. .kttkttttttkTTk. .ktttttkkttttTk. .kttttkkkktttTk. .ktttttkkttttTk. .kttttttttttTTk. .kTTTTTTTTTTTTk. .kkkkkkkkkkkkkk.",
  estrella: ".......kk....... ......kwwk...... ......kwwk...... .....kwwwwk..... .....kwwwwk..... kkkkkwwwwwwkkkkk kcwwwwwwwwwwwwck .kcwwkwwwwkwwck. ..kcwkwwwwkwck.. ...kwwwwwwwwk... ...kwwwkkwwwk... ..kwwwwwwwwwwk.. ..kwwwcccwwwwk.. .kwwcckkkkccwwk. .kcckk....kkcck. .kkk........kkk.",
  celular: "...kkkkkkkkkk... ..knnnnkknnnnk.. ..kkkkkkkkkkkk.. ..kbbbbbbbbbbk.. ..kbbbbbbbbbbk.. ..kbbkbbbbkbbk.. ..kbbkbbbbkbbk.. ..kbbbbbbbbbbk.. ..kbbkbbbbkbbk.. ..kbbbkkkkbbbk.. ..kbbbbbbbbbbk.. ..kbbbbbbbbbbk.. ..kkkkkkkkkkkk.. ..knnnnkknnnnk.. ...kkkkkkkkkk... ................",
  casi: "................ .....kkkkkk..... ...kkoooooOkk... ..koooooooooOk.. ..koooooooooOk.. .koookooookoOOk. .koookooookoOOk. .koookooookoOOk. .kooooooooooOOk. .kooooooooooOOk. .koookkkkkkoOOk. .kooooooooooOOk. ..koooooooooOk.. ..koooooooOOOk.. ...kkOOOOOOkk... .....kkkkkk.....",
  duda: "................ .....kkkkkk..... ...kknnnnnNkk... ..knnnnnnnnnnNk.. ..knnnnkknnnnNk.. .knnnnknnnnknNNk .knnnkknnnnnknNk .knnnnnnnnnnknNk .knnnnnnnkkknnNk .knnnnnnnknnnnNk ..knnnnnnnnnnnNk ..knnnnkknnnnnNk ...kknnnnknnNkk. ....kkkkkkkkkk.. ................ ................",
  mal: "................ ..kkk......kkk.. .krrRk....krrRk. .krrrRk..krrrRk. ..krrrRkkrrrRk.. ...krrrRrrrRk... ....krrrrrrRk... .....krrrrRk.... .....krrrrRk.... ....krrrrrrRk... ...krrrRrrrRk... ..krrrRkkrrrRk.. .krrrRk..krrrRk. .krrRk....krrRk. ..kkk......kkk.. ................",
} as const;
const TINTAS: Readonly<Record<string, string>> = { k: "#171126", w: "#fff6e9", s: "#d3c3a6", t: "#22cdbb", T: "#0e8f83", c: "#7fd3ff", n: "#a39ab4", b: "#9fd8ff", o: "#ff8b3d", O: "#c9601a", r: "#ff6a4d", R: "#c03a22", N: "#6f6684" };
export function cuadritos(cual: keyof typeof CUADRITOS): string {
  const trazos = new Map<string, string>();
  CUADRITOS[cual].split(" ").forEach((fila, y) => {
    for (let x = 0; x < fila.length; ) {
      const letra = fila[x] ?? ".";
      let ancho = 1;
      while (fila[x + ancho] === letra) ancho++;
      if (TINTAS[letra]) trazos.set(letra, `${trazos.get(letra) ?? ""}M${x} ${y}h${ancho}v1h-${ancho}z`);
      x += ancho;
    }
  });
  return `<svg class="s-cuadritos" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${[...trazos].map(([l, d]) => `<path fill="${TINTAS[l] ?? ""}" d="${d}"/>`).join("")}</svg>`;
}

/* ---------- La gente ---------- */

/** De donde salen las figuras de muestra. No son personas: son las semillas de diecisiete dibujos, y ningún nombre va en la página. */
const SEMILLAS = "Ana Flores,Beto Rojas,Carla Vargas,Diego Cruz,Elena Condori,Hugo Choque,Isabel Arce,Jorge Rocha,Nora Salazar,Luis Calle,Lucía Paredes,Omar Ortiz,Olga Huanca,Pablo Ríos,Paola Torrez,Rosa Poma,Yolanda Tarqui".split(",");
const deMuestra = (i: number): Clave | null => clave(SEMILLAS[i % SEMILLAS.length] ?? "");

/** Los dibujos de la gente, una sola vez por página: cada grupo los usa sin repetirlos. Va al principio del cuerpo. */
export function dibujosDeLaGente(cuantos = SEMILLAS.length): string {
  const simbolos = Array.from({ length: cuantos }, (_, i) => {
    const svg = figuraSvg(deMuestra(i), "chico"), marco = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 20 20";
    return `<symbol id="s-p${i}" viewBox="${marco}">${svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>"))}</symbol>`;
  });
  return `<svg class="s-dibujos" width="0" height="0" aria-hidden="true">${simbolos.join("")}</svg>`;
}

/**
 * Un grupo parado en filas, de atrás hacia adelante. Cuántas entran por fila lo decide la hoja: en una pantalla angosta los últimos de
 * cada fila no se muestran. Necesita `dibujosDeLaGente` en la misma página.
 */
export function gente(filas: readonly number[], clase = ""): string {
  let n = 0;
  const cuerpo = filas.map((cuantos, f) => {
    const personas = Array.from({ length: cuantos }, () => `<svg class="s-p" style="--n:${n % 7}" shape-rendering="crispEdges"><use href="#s-p${n++ % SEMILLAS.length}"/></svg>`).join("");
    return `<div class="s-fila" data-fila="${filas.length - 1 - f}">${personas}</div>`;
  });
  return `<div class="s-gente${clase ? ` ${clase}` : ""}" aria-hidden="true">${cuerpo.join("")}</div>`;
}

/**
 * Las figuras grandes de más abajo en la portada, que ya pesa lo de la herramienta: van en su archivo y bajan al acercarse. El armado
 * las escribe en `/figuras/` (`vite.config.ts`, `caraNueva`), con sus colores adentro. El archivo es uno para los dos temas: quien no
 * ganó va con el contorno lila, que se ve de día y de noche.
 */
export const FIGURAS_APARTE: Readonly<Record<string, readonly [quien: string, oro: boolean]>> = { "nora-gana.svg": ["Nora Flores", true], "rosa.svg": ["Rosa Poma", false] };
export function figuraAparte(archivo: string): string {
  const [quien, oro] = FIGURAS_APARTE[archivo] ?? ["", false];
  return figuraSvg(clave(quien), "grande", oro ? "gana" : { sube: 1 }, oro ? { ...TONOS_GANA.oscuro, brillo: undefined } : TONOS.oscuro);
}

/** Alguien en grande, con los dos brazos arriba y lo suyo entre las manos. `oro` es de quien ganó y de nadie más. `aparte`, su archivo. */
export function conPremio(quien: string | Clave | null, premio: Dibujo, { oro = false, aparte = "" }: { oro?: boolean; aparte?: string } = {}): string {
  const { ancho, alto } = medidas("grande", "gana"), lado = LADO_DE_POSE.grande, { x, y, lado: hueco } = LUGAR.grande;
  const pc = (v: number): string => `${((v / lado) * 100).toFixed(2)}%`;
  const figura = aparte ? `<img class="fig" src="/figuras/${aparte}" width="94" height="94" alt="" loading="lazy" decoding="async" />` : figuraSvg(typeof quien === "string" ? clave(quien) : quien, "grande", oro ? "gana" : { sube: 1 });
  return `<div class="s-alza${oro ? " s-oro" : ""}" aria-hidden="true">${figura}<div class="s-lleva" style="left:${pc((lado - ancho) / 2 + x)};top:${pc(lado - alto + y)};width:${pc(hueco)}">${premioSvg(premio)}</div></div>`;
}

/** A quién se dibuja con un premio cuando todavía no ganó nadie. No son personas: son las semillas de diez dibujos. */
const QUIENES_GANAN = "Carla Vargas,Hugo Choque,Elena Condori,Omar Ortiz,Rosa Poma,Diego Cruz,Lucía Paredes,Pablo Ríos,Isabel Arce,Jorge Rocha".split(",");
/**
 * Tantas personas como premios, cada una con el suyo en alto: hasta cinco en una fila y hasta diez en dos. Sin premio elegido va la caja
 * sorpresa, apagada. Con `quienes`, las de verdad, que ya ganaron: solo ellas van en `oro`.
 */
export function ganan(cuantas: number, premio: Dibujo | null, { quienes = QUIENES_GANAN, oro = false }: { quienes?: readonly string[]; oro?: boolean } = {}): string {
  const van = quienes.slice(0, Math.min(cuantas, 10)), porFila = van.length > 5 ? Math.ceil(van.length / 2) : Math.max(1, van.length);
  return `<div class="s-ganan${premio === null ? " s-sin-elegir" : ""}" data-filas="${van.length > 5 ? 2 : 1}" style="--n:${porFila}" aria-hidden="true">${van.map((quien) => conPremio(quien, premio ?? "sorpresa", { oro })).join("")}</div>`;
}

/** Un premio suelto, que flota. */
export const premio = (cual: Dibujo, clase = "", estilo = ""): string => `<span class="s-premio${clase ? ` ${clase}` : ""}"${estilo ? ` style="${estilo}"` : ""} aria-hidden="true">${premioSvg(cual)}</span>`;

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

/** Un cielo de noche, con estrellas quietas de cuadritos. */
export function estrellas(cuantas = 40): string {
  const cada = Array.from({ length: cuantas }, (_, i) => `<i style="left:${((i + 1) * 61) % 100}%;top:${((i + 1) * 37) % 100}%;--t:${2 + ((i * 2) % 5)}px"></i>`);
  return `<div class="s-estrellas" aria-hidden="true">${cada.join("")}</div>`;
}

/* ---------- Los mundos ---------- */

export type Mundo = "race" | "toborochi";
/**
 * Un mundo de fondo, a pantalla completa. Es una foto del juego en 3D: una acostada y una parada, de noche y de día. `primero` es lo
 * que se ve al abrir la página, y se pide antes que todo.
 */
export function mundo(cual: Mundo, { primero = false }: { primero?: boolean } = {}): string {
  const f = (forma: string, dia: boolean): string => `/mundos/${cual}-${forma}${dia ? "-light" : ""}.webp`;
  return `<div class="s-fondo" aria-hidden="true"><picture>` +
    `<source srcset="${f("alto", true)}" media="(prefers-color-scheme: light) and (max-width: 760px)" /><source srcset="${f("ancho", true)}" media="(prefers-color-scheme: light)" /><source srcset="${f("alto", false)}" media="(max-width: 760px)" />` +
    `<img src="${f("ancho", false)}" width="1600" height="900" alt="" ${primero ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'} /></picture></div>`;
}
/** El mismo mundo un paso atrás, desenfocado, para leer encima. Va en chico: desenfocado, el tamaño no se nota. */
export const mundoAtras = (cual: string): string =>
  `<div class="s-fondo s-atras" aria-hidden="true"><picture><source srcset="/mundos/${cual}-chica-light.webp" media="(prefers-color-scheme: light)" /><img src="/mundos/${cual}-chica.webp" width="400" height="320" alt="" fetchpriority="high" /></picture></div>`;

/** La foto de un juego en 3D, para una tarjeta. Lo que es lo dice su nombre, escrito al lado. */
export const fotoDelMundo = (cual: string, { alt = "", primero = false }: { alt?: string; primero?: boolean } = {}): string =>
  `<picture><source srcset="/mundos/${cual}-light.webp" media="(prefers-color-scheme: light)" /><img src="/mundos/${cual}.webp" width="800" height="640" alt="${alt}" ${primero ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'} /></picture>`;

/* ---------- La cabecera, el pie y los botones ---------- */

export type Aqui = "inicio" | "juegos" | "como" | "precios" | "verificable" | "terminos" | "seguridad" | "historia" | "";

export const marca = (): string => `<a class="wordmark s-marca" href="/" aria-label="Tinkazo"><span class="s-ficha" aria-hidden="true">${LLAMA}</span><span class="wm-text">Tinka<b>zo</b></span></a>`;

/** Un enlace del menú o del pie, escrito como en las demás páginas: el armado busca así el de los eventos para poner al lado el del blog. */
const enlace = (t: Textos, href: string, k: string, aqui: boolean, mas = ""): string => `<a href="${href}"${aqui ? ' aria-current="page"' : ""}${mas} data-i="${k}">${seguro(t(k))}</a>`;

/** La cabecera de todas las páginas. `lado` es lo que la herramienta pone a la derecha, con su cuenta. */
export function cabecera(t: Textos, aqui: Aqui, lado = ""): string {
  // Un solo botón, el mismo de las demás páginas: `iniciarSelector` lo busca por su id y la lista baja al tocarlo.
  const idiomas = `<nav class="langs" aria-label="idioma"><button id="l-btn" class="s-idioma" type="button" aria-haspopup="menu" aria-expanded="false" data-i-aria="langBtn" aria-label="${seguro(t("langBtn"))}">es</button></nav>`;
  return `<header class="s-cab"><div class="bar">${marca()}
    <nav class="topnav" aria-label="páginas"><div class="mas">${tx(t, "button", "navMas", "mas-btn", ' type="button" aria-expanded="false" aria-controls="mas-lista"')}
      <div class="mas-lista" id="mas-lista">
        ${enlace(t, "/#sortear", "navSortear", false)}
        ${enlace(t, "/#mis-sorteos", "navMis", false)}
        ${enlace(t, "/juegos.html", "navJuegos", aqui === "juegos")}
        ${enlace(t, "/como-funciona.html", "navComo", aqui === "como")}
        ${enlace(t, "/precios.html", "navPrecios", aqui === "precios")}
        ${enlace(t, "/sorteo-verificable.html", "sComprobar", aqui === "verificable")}
        ${enlace(t, "/crear-campana.html", "navEmpresasC", false, " data-campana-enlace")}
      </div></div></nav>
    ${lado ? `<div class="header-lado">${idiomas}${lado}</div>` : idiomas}
  </div></header>`;
}

/** El pie: lleva a todas las páginas, con las menos buscadas plegadas. Sin `conEmpresas`, como hoy, en las que se abren desde un enlace. */
export function pie(t: Textos, aqui: Aqui, conEmpresas = true): string {
  const mas: readonly [string, string, Aqui][] = [
    ["historia", "navHistoria", "historia"], ["marca", "navMarca", ""], ["seguridad", "navSeguridad", "seguridad"], ["sorteo-para-meetup", "navMeetup", ""],
    ["sorteo-en-clase", "navClase", ""], ["sorteo-verificable", "navVerif", "verificable"], ["ruleta-de-nombres", "navRuleta", ""], ["sorteo-para-eventos", "navEventos", ""],
  ];
  const afuera = ' target="_blank" rel="noopener"';
  return `<footer class="s-pie"><div class="bar">${tx(t, "span", "footL")}
    <nav class="pies pies-corto" aria-label="secciones">
      ${enlace(t, "/juegos.html", "navJuegos", aqui === "juegos")}
      ${enlace(t, "/como-funciona.html", "navComo", aqui === "como")}
      ${enlace(t, "/precios.html", "navPrecios", aqui === "precios")}
      ${conEmpresas ? enlace(t, "/crear-campana.html", "navEmpresas", false, " data-campana-enlace") : ""}
      ${enlace(t, "/terminos.html", "navTerminos", aqui === "terminos")}
      ${enlace(t, "https://tally.so/r/KpzoAA", "navFeedback", false, `${afuera} data-feedback="pie"`)}
      <details class="pies-mas">${tx(t, "summary", "navMasPaginas")}<div class="pies-lista">
        ${mas.map(([pagina, k, cual]) => enlace(t, `/${pagina}.html`, k, cual !== "" && cual === aqui)).join("\n        ")}
        ${enlace(t, "https://github.com/nema1502/tinkazo", "navCodigo", false, afuera)}
        ${enlace(t, "https://www.instagram.com/tinkazo.app/", "navInstagram", false, afuera)}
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
