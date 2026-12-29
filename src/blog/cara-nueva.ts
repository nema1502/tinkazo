/**
 * El blog con la cara nueva, al armar (`VITE_SITIO_NUEVO=1`).
 *
 * Una guía se escribe una sola vez (`docs/blog.md`). Acá se la viste: la cabecera, el pie, las letras y las teclas son las piezas del
 * sitio (`src/sitio/piezas.ts`), y detrás de su gente va la foto de un mundo de los juegos. La cabeza, con todo lo que lee un buscador,
 * es la misma de siempre: sale de `paginaDe` y no se escribe dos veces. Sin la variable nada de esto se usa.
 *
 * La lista y las guías para seguir también salen solas, con los datos y la foto de cada una.
 */
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { cabecera, mundoAtras, pie, tx, type Textos as Escribir } from "../sitio/piezas";
import { DEL_GRUPO, HOJAS, hoja } from "../sitio/en-el-build";
import { conElEnlaceAlBlog, conHora, direccionDeEntrada, enIngles, enOrden, enPalabras, entradaDe, leerElBlog, marcoDe, paginaDe, PAGINAS_CON_GUIAS, type Entrada, type Idioma, type Textos } from "./en-el-build";

/** Lo que dice la página además de lo que dice la guía. Lo demás sale del diccionario. */
export const TEXTOS_DEL_BLOG = {
  es: { seguir: "Seguí con", quien: "La hicimos en Tinkazo, tres personas en Bolivia. Al día el {dia}.", quienes: "Quiénes somos" },
  en: { seguir: "Read next", quien: "Made at Tinkazo, by three people in Bolivia. Up to date as of {dia}.", quienes: "Who we are" },
} as const;

/** Los mundos de las guías, en el orden en que les tocan. Cada uno es una foto de `src/sitio/mundos/`, de noche y de día. */
export const MUNDOS = ["bolillas", "trompo", "guajojo", "sapo", "toborochi", "race"] as const;
type MundoDelBlog = (typeof MUNDOS)[number];
const DE_LA_LISTA: MundoDelBlog = "trompo";
/** El mundo de una escena, por el color que dice en su archivo. */
const POR_COLOR: Readonly<Record<string, MundoDelBlog>> = { azul: "guajojo", rosa: "bolillas", selva: "toborochi", tarde: "trompo" };
const SIN_COLOR: MundoDelBlog = "sapo";

const guias = (entradas: readonly Entrada[]): Entrada[] => entradas.filter((e) => e.ruta !== "index");
/**
 * El que dice la guía en sus datos: es el de sus fotos, y no cambia aunque después entre otra guía de la misma fecha o de antes. Si no
 * dice ninguno le toca el que sigue, desde la más vieja, así dos vecinas no se repiten.
 */
export function mundoDe(ruta: string, entradas: readonly Entrada[]): MundoDelBlog {
  if (ruta === "index") return DE_LA_LISTA;
  const dicho = entradas.find((e) => e.ruta === ruta)?.mundo ?? "", suyo = MUNDOS.find((m) => m === dicho);
  if (suyo) return suyo;
  if (dicho) throw new Error(`blog/${ruta}.html: mundo dice ${dicho}, y tiene que ser uno de ${MUNDOS.join(", ")} (docs/blog.md)`);
  const n = guias(entradas).sort((a, b) => Date.parse(conHora(a.publicado)) - Date.parse(conHora(b.publicado)) || a.ruta.localeCompare(b.ruta)).findIndex((e) => e.ruta === ruta);
  return MUNDOS[Math.max(0, n) % MUNDOS.length] ?? DE_LA_LISTA;
}

/** Las guías para seguir: las que dice la guía en `hermanas`, en su orden. Si no dice ninguna, no hay. */
export const hermanasDe = (e: Entrada, entradas: readonly Entrada[]): Entrada[] =>
  e.hermanas.map((ruta) => {
    const suya = guias(entradas).find((x) => x.ruta === ruta && x.ruta !== e.ruta);
    if (!suya) throw new Error(`blog/${e.ruta}.html: en hermanas dice ${ruta}, y tiene que ser otra guía que ya esté (docs/blog.md)`);
    return suya;
  });

/* ------------------------------------------------------------ los dibujos */

/** El mundo de una escena o de una tarjeta, desenfocado detrás de lo que se cuenta. Baja al acercarse. */
const fondo = (cual: MundoDelBlog): string =>
  `<div class="bl-fondo" aria-hidden="true"><picture><source srcset="/mundos/${cual}-chica-light.webp" media="(prefers-color-scheme: light)" /><img src="/mundos/${cual}-chica.webp" width="400" height="320" alt="" loading="lazy" decoding="async" /></picture></div>`;

/** La silueta de alguien mientras llega su imagen. Entra adentro de todos los retratos, así no asoma por detrás de ninguno. */
const SILUETA = "M24.5 8.5C31 8.5 34 13 34 20S31 32.5 25.5 32.5 15 27.5 15 20.5 18 8.5 24.5 8.5zM22 31h9.5v7h-9.5zM17 48v-8h-2.5q0-4.5 4.5-4.5h11q4 0 4 4.5h-2.5v8z";
const SILUETA_DE_QUIEN_GANA = "M34.5 34C40 34 44 39.5 44 46.5S40 59 34.5 59 25 53.5 25 46.5 29 34 34.5 34zM32 58h12v24H32z";
const conSilueta = (html: string): string =>
  html.replace(/(<svg class="fig[^>]*>)(<image href="[^"]*?(-gana)?\.webp[^"]*" x="([\d.-]+)" y="([\d.-]+)")/g, (_m, abre: string, imagen: string, gana: string | undefined, x: string, y: string) =>
    `${abre}<path fill="#d9c7dc" transform="translate(${x} ${y})" d="${gana ? SILUETA_DE_QUIEN_GANA : SILUETA}"/>${imagen}`);

/**
 * Los dibujos que no están a la vista al abrir: cada uno dice cuál es y pide su imagen al acercarse (`al-acercarse.ts`). Sin JavaScript nadie
 * se la daría, así que al lado va el mismo dibujo entero, que solo existe en ese caso.
 */
export function alAcercarse(html: string): string {
  let hondo = 0, desde = 0, hecho = 0, sale = "";
  for (const m of html.matchAll(/<svg\b|<\/svg>/g)) {
    if (m[0] === "<svg") {
      if (hondo++ === 0) desde = m.index;
    } else if (--hondo === 0) {
      const hasta = m.index + m[0].length, entero = html.slice(desde, hasta), espera = entero.replace(/<image href="(\/(?:gente|llama|cosas|premios)\/)/g, '<image data-llega="$1');
      sale += html.slice(hecho, desde) + (espera === entero ? entero : `${espera.replace("<svg", "<svg data-espera")}<noscript>${entero}</noscript>`);
      hecho = hasta;
    }
  }
  return sale + html.slice(hecho);
}
/** Va en la cabeza y no en la hoja: con JavaScript, lo de adentro de un noscript es texto suelto y no se tiene que ver. */
const SIN_GUION = "<noscript><style>[data-espera]{display:none!important}.blog noscript{display:contents}</style></noscript>";

/** El contenido de una guía con su mundo detrás, las teclas del sitio y sus siluetas. Solo la primera pantalla pide sus dibujos al abrir. */
export function vestir(cuerpo: string, suyo: MundoDelBlog): string {
  let pantallas = 0, donde: MundoDelBlog | null = null;
  const vestido = conSilueta(cuerpo)
    .replace(/<[a-z]+ class="(bl-mundo|bl-escena)(?: ([^"]*))?"[^>]*>|<svg class="bl-paisaje[^"]*"[^]*?<\/svg>/g, (marca, que: string | undefined, clases = "") => {
      if (que === "bl-mundo") donde = null;
      else if (que) donde = POR_COLOR[clases.split(" ").find((c: string) => c in POR_COLOR) ?? ""] ?? SIN_COLOR;
      else return donde ? fondo(donde) : pantallas++ === 0 ? mundoAtras(suyo) : fondo(suyo);
      return marca;
    })
    .replace(/class="([^"]*\bbl-tecla\b[^"]*)"/g, 'class="$1 s-tecla"')
    .replace(/class="([^"]*\bbl-boton\b[^"]*)"/g, 'class="$1 s-boton"');
  const abajo = vestido.indexOf("</section>");
  return abajo < 0 ? vestido : vestido.slice(0, abajo) + alAcercarse(vestido.slice(abajo));
}

/* ------------------------------------------------------------ las tarjetas */

const enTexto = (t: string): string => t.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** Si una foto está en `public/`. */
export type HayFoto = (ruta: string) => boolean;
/** La foto de una guía: su primera pantalla sin letras, que hace `scripts/fotos-del-blog.mjs`. La más liviana que alcance, y si faltan, la de sus datos. */
function fotoDe({ portada }: Entrada, hay: HayFoto, ancho: string, enseguida: boolean): string {
  const raiz = portada.replace(/-portada\.[a-z]+$/, ""), grande = hay(`${raiz}-portada.webp`) ? `${raiz}-portada.webp` : portada, chica = `${raiz}-chica.webp`;
  return `<img src="${grande}"${hay(chica) ? ` srcset="${chica} 640w, ${grande} 1200w" sizes="${ancho}"` : ""} width="1200" height="630" alt=""${enseguida ? "" : ' loading="lazy"'} decoding="async" />`;
}

/**
 * Las tarjetas de unas guías: en la compu de a tres, en la tableta de a dos y en el celular de a una. Con ninguna cantidad queda un hueco
 * ni una sola en su fila: las que sobran de a tres van de a dos arriba, que son las más nuevas, y una guía sola va acostada.
 */
export function tarjetas(cuales: readonly Entrada[], idioma: Idioma, hay: HayFoto, { chicas = false }: { chicas?: boolean } = {}): string {
  const una = cuales.length === 1, deADos = una ? 0 : [0, 4, 2][cuales.length % 3] ?? 0, titulo = chicas ? "h3" : "h2";
  const cada = cuales.map((e, i) => {
    const { nombre, resumen } = e[idioma], enLaCompu = una ? "720px" : i < deADos ? "585px" : "380px";
    const mas = chicas ? "" : `<p>${enTexto(resumen)}</p><small>${enPalabras(e.publicado, idioma)}</small>`;
    return (
      `<li${i < deADos ? ' class="de-a-dos"' : ""}><a class="bl-carta s-panel" href="${direccionDeEntrada(e, idioma)}">` +
      `${fotoDe(e, hay, `(min-width: 1000px) ${enLaCompu}, (min-width: 640px) ${cuales.length % 2 && i === 0 ? "94vw" : "47vw"}, 94vw`, !chicas && i < 3)}` +
      `<div class="bl-carta-txt"><${titulo}>${enTexto(nombre)}</${titulo}>${mas}</div></a></li>`
    );
  });
  return `<ul class="bl-cartas${una ? " una" : cuales.length % 2 ? " impar" : ""}">${cada.join("")}</ul>`;
}

/* ------------------------------------------------------------ la página */

/** El pie de una guía: quién la hizo y de cuándo es. Va igual en todas, y la lista no lo lleva. */
const quienLaHizo = (e: Entrada, idioma: Idioma): string =>
  `<div class="bl-quien"><p>${TEXTOS_DEL_BLOG[idioma].quien.replace("{dia}", enPalabras(e.actualizado, idioma))}</p><a class="bl-boton s-boton" href="/historia.html#quien">${TEXTOS_DEL_BLOG[idioma].quienes}</a></div>`;

/** Lo que va en `main`: la lista con todas sus guías y la tecla, o la guía y las que siguen. */
function contenidoDe(e: Entrada, idioma: Idioma, entradas: readonly Entrada[], t: Escribir, hay: HayFoto): string {
  const suyo = mundoDe(e.ruta, entradas);
  if (e.ruta !== "index") {
    // Las guías hermanas y la primera página del sitio que la muestra, para volver: a la portada ya se vuelve desde arriba.
    const otras = hermanasDe(e, entradas), pagina = e.desde.find((d) => d !== "index");
    const vuelta = pagina ? `<a class="bl-boton s-boton" href="/${pagina}.html">${enTexto(t(PAGINAS_CON_GUIAS[pagina]?.nombre ?? ""))}</a>` : "";
    return vestir(e.cuerpo[idioma], suyo) + (otras.length || vuelta ? `\n<section class="bl-otras"><h2>${TEXTOS_DEL_BLOG[idioma].seguir}</h2>${otras.length ? tarjetas(otras, idioma, hay, { chicas: true }) : ""}${vuelta}</section>` : "") + `\n${quienLaHizo(e, idioma)}`;
  }
  const cuerpo = e.cuerpo[idioma], a = cuerpo.indexOf('<ul class="bl-lista">'), b = cuerpo.indexOf("</ul>", a);
  if (a < 0 || b < 0) throw new Error("blog/index.html ya no trae su lista de guías (docs/blog.md)");
  const suelto = (que: string): string => que.replace(/ data-i="[^"]*"/, "");
  return (
    `${vestir(cuerpo.slice(0, a), suyo)}<div class="bl-mesa">${tarjetas(enOrden(entradas), idioma, hay)}` +
    `<section class="bl-fin s-panel">${suelto(tx(t, "h2", "sFinT"))}${suelto(tx(t, "a", "sSortear", "bl-tecla s-tecla", ' data-a-la-herramienta href="/#sortear"'))}</section></div>${cuerpo.slice(b + "</ul>".length)}`
  );
}

/** La página entera de una entrada con la cara nueva. `textos` son los del sitio, con los de `src/sitio/textos.ts`. */
export function paginaNuevaDe(e: Entrada, idioma: Idioma, entradas: readonly Entrada[], textos: Readonly<Record<Idioma, Textos>>, campanas: string, hay: HayFoto = () => false): string {
  const en = (i: Idioma): Escribir => (clave) => {
    const v = textos[i][clave];
    if (typeof v !== "string") throw new Error(`El blog pide un texto que no existe: ${clave}`);
    return v;
  };
  const deHoy = paginaDe(e, idioma, { cabecera: "", pie: "", campanas }), cabeza = deHoy.slice(0, deHoy.indexOf("</head>"));
  const suIdioma = (html: string): string => (idioma === "en" ? enIngles(html, textos.en) : html);
  const html = `${cabeza}${[...HOJAS, "/src/blog/cara-nueva.css"].map(hoja).join("\n")}
${DEL_GRUPO}
${SIN_GUION}
</head>
<body class="sitio s-blog">
${suIdioma(cabecera(en("es"), ""))}
<main class="blog${e.ruta === "index" ? " blog-lista" : ""}">
${contenidoDe(e, idioma, entradas, en(idioma), hay)}
</main>
${suIdioma(pie(en("es"), "", true, idioma))}
${["/src/pagina.ts", "/src/blog/blog.ts", "/src/blog/al-acercarse.ts", "/src/sitio/movimiento.ts"].map((g) => `<script type="module" src="${g}"></script>`).join("\n")}
</body>
</html>
`;
  return conElEnlaceAlBlog(html, idioma);
}

/** La página de una dirección del blog, leída del disco. */
export function paginaNuevaDelBlog(raiz: string, archivo: string, textos: Readonly<Record<Idioma, Textos>>): string {
  const entradas = leerElBlog(raiz), { e, idioma } = entradaDe(raiz, archivo, entradas);
  return paginaNuevaDe(e, idioma, entradas, textos, marcoDe(readFileSync(resolve(raiz, "como-funciona.html"), "utf8")).campanas, (foto) => existsSync(resolve(raiz, "public", foto.slice(1))));
}
