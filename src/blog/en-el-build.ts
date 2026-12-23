import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { medidas } from "../personajes/figuras";
import { EN_ALTO } from "../personajes/poses";
import { DIBUJOS, type Dibujo } from "../premios-vivos/dibujos";
import { dibujoSvg } from "../premios-vivos/svg";
import { POSES, svgDeLlama, type PoseDeLlama } from "../ui/llama-lanuda";
import { archivoDelBlog, CUADRADO, DEL_BLOG } from "../sitio/muestras";
import { cosaSvg } from "./cosas/cosas";

/**
 * El blog (`tinkazo.app/blog` y, en inglés, `tinkazo.app/en/blog`), armado desde archivos de texto con el mismo armado del sitio.
 *
 * Cada entrada es un archivo de `blog/`: sus datos, sus estilos si le hacen falta y su contenido en los dos idiomas. Acá se le
 * pone lo que es igual en todas (la cabecera y el pie de las páginas de lectura, las etiquetas para buscadores y para compartir)
 * y se arma la lista. Una entrada nueva es un archivo nuevo y nada más: `docs/blog.md` dice cómo se escribe.
 *
 * De cada archivo salen dos páginas, una por idioma y cada una con su dirección (#780): así un buscador muestra la inglesa a
 * quien busca en inglés. Cada una trae solo su idioma.
 *
 * Corre solo al armar. Lo que ve la persona es HTML ya hecho.
 */

const SITIO = "https://tinkazo.app";
const CARPETA = "blog";
/** De esta página salen la cabecera y el pie: así son siempre los mismos que los de las demás páginas de lectura. */
const PAGINA_DEL_MARCO = "como-funciona.html";

export type Idioma = "es" | "en";
const IDIOMAS: readonly Idioma[] = ["es", "en"];

/** Lo que una entrada dice de sí misma en un idioma. */
export interface Dicho {
  /** El título para buscadores, de 50 a 60 caracteres. */
  readonly titulo: string;
  /** La descripción para buscadores, de 140 a 160 caracteres. */
  readonly descripcion: string;
  /** El nombre en la lista. */
  readonly nombre: string;
  /** Una línea debajo del nombre, en la lista. */
  readonly resumen: string;
  /** La imagen para compartir, de 1200 por 630, en `public/`. */
  readonly imagen: string;
}

export interface Entrada {
  /** El nombre del archivo, que es la dirección: `luma` se lee en `/blog/luma` y en `/en/blog/luma`. La lista es `index`. */
  readonly ruta: string;
  /** El día en que se publicó, `2026-12-21`. */
  readonly publicado: string;
  /** El día del último cambio de lo que dice. */
  readonly actualizado: string;
  /** El dibujo de su tarjeta en la lista, sin letras, de 1200 por 630, en `public/`. */
  readonly portada: string;
  /** Una o dos guías para seguir leyendo, por su nombre de archivo. Solo se ven con la cara nueva. */
  readonly hermanas: readonly string[];
  /** El mundo de su fondo con la cara nueva, de los de `MUNDOS` (`cara-nueva.ts`). Vacío, le toca el que sigue. */
  readonly mundo: string;
  readonly es: Dicho;
  readonly en: Dicho;
  /** El contenido, entero en cada idioma. */
  readonly cuerpo: Readonly<Record<Idioma, string>>;
}

const DATOS = /^\s*(?:<!--[^]*?-->\s*)?<script type="application\/json" id="entrada">([^]*?)<\/script>/;

const fallar = (archivo: string, que: string): never => {
  throw new Error(`blog/${archivo}: ${que} (docs/blog.md)`);
};

/**
 * Lee una entrada. Lo que le falta frena el armado con su nombre: una entrada a medias no se publica.
 */
export function leerEntrada(archivo: string, fuente: string): Entrada {
  const ruta = basename(archivo, ".html");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(ruta)) fallar(archivo, "el nombre va en minúsculas, sin tildes y con guiones");
  const bloque = DATOS.exec(fuente);
  if (!bloque) return fallar(archivo, 'falta el bloque de datos <script type="application/json" id="entrada"> al principio');
  let datos: Record<string, unknown> = {};
  try {
    datos = JSON.parse(bloque[1] ?? "") as Record<string, unknown>;
  } catch (e) {
    fallar(archivo, `el bloque de datos no se puede leer: ${e instanceof Error ? e.message : String(e)}`);
  }
  const cadena = (de: Record<string, unknown>, campo: string, donde: string): string => {
    const v = de[campo];
    return typeof v === "string" && v.trim() ? v.trim() : fallar(archivo, `falta ${donde}${campo}`);
  };
  const dicho = (idioma: Idioma): Dicho => {
    const de = (datos[idioma] ?? {}) as Record<string, unknown>;
    const campo = (c: string): string => cadena(de, c, `${idioma}.`);
    return { titulo: campo("titulo"), descripcion: campo("descripcion"), nombre: campo("nombre"), resumen: campo("resumen"), imagen: campo("imagen") };
  };
  const fecha = (campo: string): string => {
    const f = cadena(datos, campo, "");
    return /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f)) ? f : fallar(archivo, `${campo} va como 2026-12-21`);
  };
  const publicado = fecha("publicado");
  const actualizado = fecha("actualizado");
  if (actualizado < publicado) fallar(archivo, "actualizado es anterior a publicado");
  const portada = cadena(datos, "portada", "");
  const hermanas = (datos.hermanas ?? []) as readonly string[];
  if (!Array.isArray(hermanas) || hermanas.length > 2 || hermanas.some((h) => typeof h !== "string") || new Set(hermanas).size !== hermanas.length) fallar(archivo, 'hermanas va como ["luma"], con una o dos guías distintas');
  const cuerpo = separarIdiomas(archivo, dibujar(archivo, fuente.slice(bloque[0].length).trim()));
  if (cuerpo.es.split("<h1").length !== 2) fallar(archivo, "lleva un solo h1");
  for (const img of cuerpo.es.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(img[0])) fallar(archivo, `una imagen no tiene alt: ${img[0].slice(0, 80)}`);
  return { ruta, publicado, actualizado, portada, hermanas, mundo: typeof datos.mundo === "string" ? datos.mundo : "", es: dicho("es"), en: dicho("en"), cuerpo };
}

/**
 * Los dos idiomas de una entrada. Cada texto va escrito en español y, pegado, el mismo elemento con `lang="en"`:
 *
 *     <h2>Abrí Tinkazo</h2>
 *     <h2 lang="en">Open Tinkazo</h2>
 *
 * Cada página se queda con el suyo: el español pierde el elemento en inglés, y el inglés lo pone en el lugar del español, con la
 * clase y los demás atributos que este lleva. Un enlace a otra parte del blog va en cada página a la de su idioma.
 */
export function separarIdiomas(archivo: string, html: string): Record<Idioma, string> {
  const salida = { es: "", en: "" };
  let resto = html;
  for (let par = /<([a-z][a-z0-9]*) lang="en">/.exec(resto); par; par = /<([a-z][a-z0-9]*) lang="en">/.exec(resto)) {
    const etiqueta = par[1] as string;
    const cierre = `</${etiqueta}>`;
    const antes = resto.slice(0, par.index).trimEnd();
    const desde = par.index + par[0].length;
    const hasta = resto.indexOf(cierre, desde);
    if (hasta < 0) fallar(archivo, `un ${etiqueta} en inglés no cierra`);
    const en = limpio(resto.slice(desde, hasta));
    const abre = antes.lastIndexOf(`<${etiqueta}`);
    if (!antes.endsWith(cierre) || abre < 0) fallar(archivo, `"${en.slice(0, 60)}" no tiene pegado antes su ${etiqueta} en español`);
    const adentro = antes.indexOf(">", abre) + 1;
    const es = limpio(antes.slice(adentro, -cierre.length));
    for (const t of [es, en]) {
      if (!t) fallar(archivo, `un ${etiqueta} está vacío en uno de los dos idiomas`);
      if (t.includes("&")) fallar(archivo, `"${t.slice(0, 60)}" lleva una entidad: escribí el carácter`);
    }
    salida.es += `${antes.slice(0, adentro)}${es}${cierre}`;
    salida.en += `${antes.slice(0, adentro)}${en}${cierre}`;
    resto = resto.slice(hasta + cierre.length);
  }
  return { es: salida.es + resto, en: (salida.en + resto).replaceAll(`href="/${CARPETA}`, `href="/en/${CARPETA}`) };
}

const limpio = (t: string): string => t.replace(/\s+/g, " ").trim();

/** Los cerros del fondo: dos filas y el piso, con los colores de su escena (`blog.css`). */
const PAISAJE =
  '<svg class="bl-paisaje" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
  '<path class="c1" d="M-20 440V262C70 176 150 118 250 138S400 262 510 238 650 74 780 58 950 196 1050 188 1150 150 1220 168V440z"/>' +
  '<path class="c2" d="M-20 440V330C110 262 250 236 390 276S640 352 790 308 1040 240 1220 292V440z"/>' +
  '<path class="c3" d="M-20 440V372C190 344 400 346 610 360S1000 374 1220 350V440z"/></svg>';

const GESTOS: readonly string[] = ["saluda", "gana"];

function retratoDelBlog(archivo: string, nombre: string, gesto: string): string {
  const gestos = DEL_BLOG[nombre];
  if (!gestos || (gesto && !(gestos as readonly string[]).includes(gesto))) fallar(archivo, `falta la imagen de ${nombre}${gesto ? ` con el gesto ${gesto}` : ""}: se suma en src/sitio/muestras.ts`);
  // Quien gana va en el cuadrado con lugar para lo que sostiene, medido en sus cuadritos.
  const { ancho, alto } = medidas("grande", "gana"), [x, y, lado] = gesto === "gana" ? [(ancho - CUADRADO) / 2, alto - CUADRADO, CUADRADO] : [0, 0, 48];
  return `<svg class="fig" viewBox="${x} ${y} ${lado} ${lado}" aria-hidden="true"><image href="${archivoDelBlog(nombre, gesto)}" x="${x}" y="${y}" width="${lado}" height="${lado}"/></svg>`;
}

/**
 * Los dibujos de la casa, escritos como un elemento en la entrada y puestos como SVG al armar:
 *
 * - `<dibujo-persona nombre="Ana" gesto="saluda">`: el retrato de su muñeco, de los que hay en `src/sitio/muestras.ts`. Con `gesto="gana"` sostiene su
 *   `premio`, uno de los de docs/premios-vivos.md: las manos arriba sin nada se leen como alguien que se rinde.
 * - `<dibujo-llama pose="anima">`: la llama que acompaña, en una de sus poses.
 * - `<dibujo-cosa cual="lista">`: una cosa de vinilo, de las del blog o de los premios (`cosas/cosas.ts`).
 * - `<dibujo-paisaje>`: los cerros del fondo, que toman los colores de su escena.
 *
 * Los demás atributos (`class`, `x`, `y`, `width`, `height`) pasan al SVG, así un dibujo entra suelto en la página o adentro de otro.
 */
export function dibujar(archivo: string, html: string): string {
  // Lo que lleva la llama va en el lomo de esa pose (`.bl-llama .bl-cosa`): en las demás le quedaría delante del cuello o en el aire.
  for (const [, pose] of html.matchAll(/\bbl-llama\b[^>]*>\s*<dibujo-llama[^>]*\bpose="([a-z]*)"[^>]*>\s*<\/dibujo-llama>\s*<dibujo-cosa\b/g)) if (pose !== "anima") fallar(archivo, `la llama lleva algo en el lomo solo con pose="anima", y acá va con ${pose}`);
  const puesto = html.replace(/<dibujo-([a-z]+)([^>]*)>\s*<\/dibujo-\1>/g, (_todo, cual: string, atributos: string) => {
    const attrs = new Map([...atributos.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1] as string, m[2] as string]));
    const sacar = (nombre: string): string => {
      const v = attrs.get(nombre) ?? "";
      attrs.delete(nombre);
      return v;
    };
    let svg = "";
    if (cual === "persona") {
      const nombre = sacar("nombre");
      const gesto = sacar("gesto");
      if (!nombre) fallar(archivo, "una persona dibujada no dice su nombre");
      if (gesto && !GESTOS.includes(gesto)) fallar(archivo, `no hay un gesto ${gesto}`);
      const premio = sacar("premio");
      if ((gesto === "gana") !== premio in DIBUJOS) fallar(archivo, "quien gana sostiene un premio de los que hay, y los demás ninguno");
      svg = retratoDelBlog(archivo, nombre, gesto);
      if (premio) {
        const { ancho, alto } = medidas("grande", "gana"), { cosa } = EN_ALTO, x = (ancho - CUADRADO) / 2 + cosa.x * CUADRADO, y = alto - CUADRADO + cosa.y * CUADRADO, lado = cosa.lado * CUADRADO;
        svg = svg.replace(/<\/svg>$/, `${dibujoSvg(premio as Dibujo, "premio").replace("<svg ", `<svg x="${x}" y="${y}" width="${lado}" height="${lado}" `)}</svg>`);
      }
    } else if (cual === "llama") {
      const pose = sacar("pose");
      if (!(POSES as readonly string[]).includes(pose)) fallar(archivo, `la llama no tiene una pose ${pose}`);
      svg = svgDeLlama(pose as PoseDeLlama, "grande");
    } else if (cual === "cosa") {
      const cosa = sacar("cual");
      svg = cosaSvg(cosa) ?? fallar(archivo, `no hay una cosa ${cosa}`);
    } else if (cual === "paisaje") {
      svg = PAISAJE;
    } else fallar(archivo, `no hay un dibujo ${cual}`);
    const clase = attrs.get("class");
    attrs.delete("class");
    const puestos = [...attrs].map(([n, v]) => ` ${n}="${v}"`).join("");
    return svg.replace(/^<svg class="([^"]*)"/, (_m, propia: string) => `<svg class="${propia}${clase ? ` ${clase}` : ""}"${puestos}`);
  });
  const crudo = /<dibujo-[^>]*>?/.exec(puesto)?.[0];
  if (crudo) fallar(archivo, `${limpio(crudo)} quedó sin dibujar: se cierra con su etiqueta y no lleva nada adentro`);
  return puesto;
}

/* ------------------------------------------------------------ las páginas */

const enAtributo = (t: string): string => t.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** La dirección de una entrada, o la de la lista, en un idioma. */
export const direccionDe = (ruta: string, idioma: Idioma): string => `${idioma === "en" ? "/en" : ""}/${CARPETA}${ruta === "index" ? "" : `/${ruta}`}`;

/** Lo que una entrada toma de las páginas de lectura. */
export interface Marco {
  readonly cabecera: string;
  readonly pie: string;
  /** El atributo de `html` que dice si las campañas están abiertas, que decide si se ve la entrada de las empresas. */
  readonly campanas: string;
}

/** Los textos del sitio, en un idioma. */
export type Textos = Readonly<Record<string, unknown>>;

/** Lo que la cabecera y el pie le dicen al lector de pantalla sin una clave propia, en inglés. */
const NOMBRES_EN: Readonly<Record<string, string>> = { páginas: "pages", idioma: "language", secciones: "sections", Tinkazo: "Tinkazo" };

/**
 * La cabecera o el pie escritos en inglés, con los textos del sitio: en las demás páginas los cambia el navegador, y acá quien
 * lee es también un buscador, que no espera. Lo que no se sabe traducir frena el armado.
 */
export function enIngles(html: string, textos: Textos): string {
  const de = (clave: string): string => {
    const t = textos[clave];
    if (typeof t !== "string") throw new Error(`${PAGINA_DEL_MARCO}: la clave ${clave} no tiene texto en inglés, y va en el blog`);
    return t;
  };
  if (/\sdata-i-(?:html|ph|title|alt)=/.test(html)) throw new Error(`${PAGINA_DEL_MARCO}: la cabecera o el pie traducen algo que el blog no sabe traducir`);
  return html
    .replace(/(<([a-z]+)\b[^>]*\sdata-i="([^"]+)"[^>]*>)[^<]*(<\/\2>)/g, (_m, abre: string, _e, clave: string, cierra: string) => abre + enAtributo(de(clave)) + cierra)
    .replace(/<[a-z]+\b[^>]*\saria-label="[^"]*"[^>]*>/g, (marca) => {
      const clave = /\sdata-i-aria="([^"]+)"/.exec(marca)?.[1];
      return marca.replace(/(\saria-label=")([^"]*)"/, (_m, antes: string, es: string) => {
        const en = clave ? de(clave) : NOMBRES_EN[es];
        if (!en) throw new Error(`${PAGINA_DEL_MARCO}: ${es} no tiene su nombre en inglés, y va en el blog`);
        return `${antes}${enAtributo(en)}"`;
      });
    })
    .replace(/(<button id="l-btn"[^>]*>)es</, "$1en<");
}

/** La cabecera y el pie de las páginas de lectura, sin marcar ninguna página como la actual. */
export function marcoDe(html: string): Marco {
  const trozo = (etiqueta: string): string => {
    const desde = html.indexOf(`<${etiqueta}>`);
    const hasta = html.indexOf(`</${etiqueta}>`, desde);
    if (desde < 0 || hasta < 0) throw new Error(`${PAGINA_DEL_MARCO} no trae <${etiqueta}>: de ahí sale el del blog`);
    return html.slice(desde, hasta + etiqueta.length + 3).replaceAll(' aria-current="page"', "");
  };
  return { cabecera: trozo("header"), pie: trozo("footer"), campanas: /<html\b[^>]*( data-campanas="[^"]*")/.exec(html)?.[1] ?? "" };
}

const enPalabras = (fecha: string, idioma: Idioma): string =>
  new Intl.DateTimeFormat(idioma, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${fecha}T00:00:00Z`));

/** La lista de entradas, de la más nueva a la más vieja, que va en lugar de `<lista-de-entradas>`. */
export function listaDeEntradas(entradas: readonly Entrada[]): string {
  const tarjetas = entradas
    .filter((e) => e.ruta !== "index")
    .sort((a, b) => b.publicado.localeCompare(a.publicado) || a.ruta.localeCompare(b.ruta))
    .map((e) => {
      const par = (etiqueta: string, de: (i: Idioma) => string): string => `<${etiqueta}>${de("es")}</${etiqueta}><${etiqueta} lang="en">${de("en")}</${etiqueta}>`;
      return (
        `<li><a class="bl-tarjeta" href="${direccionDe(e.ruta, "es")}"><img src="${e.portada}" width="1200" height="630" alt="" />` +
        `<span class="bl-tarjeta-txt">${par("strong", (i) => e[i].nombre)}${par("span", (i) => e[i].resumen)}${par("small", (i) => enPalabras(e.publicado, i))}</span></a></li>`
      );
    });
  return `<ul class="bl-lista">${tarjetas.join("")}</ul>`;
}

/** Las dos direcciones de una entrada, que se apuntan en cada página y en el mapa del sitio. La española es la de quien no dice idioma. */
const alternativas = (e: Entrada): readonly (readonly [string, string])[] => {
  const [es, en] = [direccionDe(e.ruta, "es"), direccionDe(e.ruta, "en")];
  return [["es", SITIO + es], ["en", SITIO + en], ["x-default", SITIO + es]];
};

/** La página entera de una entrada en un idioma. */
export function paginaDe(e: Entrada, idioma: Idioma, marco: Marco): string {
  const url = `${SITIO}${direccionDe(e.ruta, idioma)}`;
  const { titulo, descripcion, nombre, resumen, imagen } = e[idioma];
  const [locale, otro] = idioma === "es" ? ["es_BO", "en_US"] : ["en_US", "es_BO"];
  const esLaLista = e.ruta === "index";
  const migas = [
    { "@type": "ListItem", position: 1, name: "Tinkazo", item: `${SITIO}/` },
    { "@type": "ListItem", position: 2, name: "Blog", item: `${SITIO}${direccionDe("index", idioma)}` },
    ...(esLaLista ? [] : [{ "@type": "ListItem", position: 3, name: nombre, item: url }]),
  ];
  const casa = { "@type": "Organization", "@id": `${SITIO}/#organization`, name: "Tinkazo", url: `${SITIO}/`, logo: `${SITIO}/icon-512.png` };
  const datos = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#webpage`, url, name: titulo, description: descripcion, inLanguage: idioma, isPartOf: { "@id": `${SITIO}/#website` }, breadcrumb: { "@id": `${url}#breadcrumb` } },
      { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: migas },
      ...(esLaLista
        ? []
        : [{ "@type": "Article", "@id": `${url}#article`, headline: titulo, description: descripcion, image: `${SITIO}${imagen}`, datePublished: e.publicado, dateModified: e.actualizado, inLanguage: idioma, mainEntityOfPage: { "@id": `${url}#webpage` }, author: casa, publisher: casa }]),
    ],
  };
  const t = enAtributo(titulo);
  const d = enAtributo(descripcion);
  return `<!doctype html>
<html lang="${idioma}" data-idioma="${idioma}"${marco.campanas}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${t}</title>
<meta name="description" content="${d}" />
<link rel="canonical" href="${url}" />
${alternativas(e).map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${href}" />`).join("\n")}
<meta property="og:title" content="${t}" />
<meta property="og:description" content="${d}" />
<meta property="og:type" content="${esLaLista ? "website" : "article"}" />
<meta property="og:locale" content="${locale}" />
<meta property="og:locale:alternate" content="${otro}" />
<meta property="og:site_name" content="Tinkazo" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${SITIO}${imagen}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${enAtributo(esLaLista ? resumen : nombre)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fff6e9" />
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#171126" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/png" href="/icon-96.png" sizes="96x96" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<script type="application/ld+json">${JSON.stringify(datos).replaceAll("<", "\\u003c")}</script>
</head>
<body>
${marco.cabecera}
<main class="blog${esLaLista ? " blog-lista" : ""}">
${e.cuerpo[idioma]}
</main>
${marco.pie}
<script type="module" src="/src/pagina.ts"></script>
<script type="module" src="/src/blog/blog.ts"></script>
</body>
</html>
`;
}

/* ------------------------------------------------ los enlaces en las demás páginas */

/**
 * Va en Más y en el pie. En la compu la fila de arriba no tiene lugar para una entrada más: ahí el blog está en el pie. En las
 * páginas que cambian de idioma en el lugar van los dos enlaces y se ve el del idioma en que se la lee.
 */
const ESTILO =
  '<style>@media (min-width: 761px) { .topnav .mas-lista a[href$="/blog"] { display: none; } } ' +
  'html[lang="en"] a[href="/blog"], html:not([lang="en"]) a[href="/en/blog"] { display: none; }</style>';

/**
 * Pone el enlace al blog en Más y en el pie de las páginas que llevan el pie completo (la portada y las de lectura). No toca
 * las demás: ni la del celular de quien participa, ni la del comprobante. Con `suya`, la página es del blog en ese idioma: lleva
 * un solo enlace, que la marca. Una con la cara nueva ya trae el suyo a la vista en su pie, y su hoja sabe cuál se ve: ahí va solo en Más.
 */
export function conElEnlaceAlBlog(html: string, suya: Idioma | null = null): string {
  const pie = /(<a href="\/sorteo-para-eventos\.html"[^>]*data-i="navEventos">[^<]*<\/a>)(\s*)/;
  if (!pie.test(html)) return html;
  const enlaces = (suya ? [suya] : IDIOMAS).map((i) => `<a href="${direccionDe("index", i)}" hreflang="${i}"${suya ? ' aria-current="page"' : ""}>Blog</a>`);
  const nueva = html.includes('<footer class="s-pie">');
  const conPie = nueva ? html : html.replace(pie, (_m, eventos: string, aire: string) => `${eventos}${aire}${enlaces.join(aire)}${aire}`).replace("</head>", `${ESTILO}\n</head>`);
  const conMas = conPie.replace(/(<div class="mas-lista"[^>]*>[^]*?)(\s*<\/div>)/, (_m, lista: string, cierre: string) => `${lista}${enlaces.map((e) => `\n          ${e}`).join("")}${cierre}`);
  // La página actual no puede quedar escondida en el plegado.
  return suya && !nueva ? conMas.replace('<details class="pies-mas">', '<details class="pies-mas" open>') : conMas;
}

/** El mapa del sitio con cada dirección del blog, su par en el otro idioma y el día de su último cambio. */
export function mapaConElBlog(xml: string, entradas: readonly Entrada[]): string {
  const ultimo = entradas.map((e) => e.actualizado).sort().at(-1) ?? "";
  const nodos = entradas.flatMap((e) =>
    IDIOMAS.map(
      (i) =>
        `  <url><loc>${SITIO}${direccionDe(e.ruta, i)}</loc><lastmod>${e.ruta === "index" ? ultimo : e.actualizado}</lastmod>\n` +
        `${alternativas(e).map(([l, href]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${href}" />\n`).join("")}  </url>\n`,
    ),
  );
  if (!xml.includes("</urlset>")) throw new Error("public/sitemap.xml no cierra con </urlset>: ahí van las entradas del blog");
  return xml.replace("</urlset>", `${nodos.join("")}</urlset>`);
}

/* ------------------------------------------------------------ lo que lee del disco */

/** Los archivos del blog: la lista y las entradas. */
export const archivosDelBlog = (raiz: string): string[] => readdirSync(resolve(raiz, CARPETA)).filter((f) => f.endsWith(".html")).sort();

/** Las páginas del armado: dos por archivo, sin nombrarlas en ningún lado. Las de `en/` no están en el disco (`idiomaDelBlog`). */
export const entradasDelArmado = (raiz: string): Record<string, string> =>
  Object.fromEntries(archivosDelBlog(raiz).flatMap((f) => [[`blog-${basename(f, ".html")}`, resolve(raiz, CARPETA, f)], [`en-blog-${basename(f, ".html")}`, resolve(raiz, "en", CARPETA, f)]]));

/** El idioma de una página del blog, por su dirección: `en/blog/luma.html` es `blog/luma.html` en inglés. Si no es del blog, `null`. */
export function idiomaDelBlog(raiz: string, archivo: string): Idioma | null {
  const carpeta = dirname(relative(raiz, archivo)).split("\\").join("/");
  const idioma = carpeta === CARPETA ? "es" : carpeta === `en/${CARPETA}` ? "en" : null;
  return idioma && archivo.endsWith(".html") && existsSync(resolve(raiz, CARPETA, basename(archivo))) ? idioma : null;
}

/** Todas las entradas, leídas del disco, con la lista ya armada. */
export function leerElBlog(raiz: string): Entrada[] {
  const leer = (f: string): string => readFileSync(resolve(raiz, CARPETA, f), "utf8");
  const archivos = archivosDelBlog(raiz);
  const entradas = archivos.filter((f) => f !== "index.html").map((f) => leerEntrada(f, leer(f)));
  const lista = leerEntrada("index.html", leer("index.html").replace("<lista-de-entradas></lista-de-entradas>", listaDeEntradas(entradas)));
  return [lista, ...entradas];
}

/** La página de una dirección del blog, en su idioma. `textos` son los del sitio, para la cabecera y el pie en inglés. */
export function paginaDelBlog(raiz: string, archivo: string, textos: Readonly<Record<Idioma, Textos>>): string {
  const idioma = idiomaDelBlog(raiz, archivo);
  const e = leerElBlog(raiz).find((x) => x.ruta === basename(archivo, ".html"));
  if (!idioma || !e) throw new Error(`${relative(raiz, archivo)} no es una página del blog`);
  const marco = marcoDe(readFileSync(resolve(raiz, PAGINA_DEL_MARCO), "utf8"));
  if (idioma === "es") return paginaDe(e, idioma, marco);
  return paginaDe(e, idioma, { ...marco, cabecera: enIngles(marco.cabecera, textos.en), pie: enIngles(marco.pie, textos.en) });
}
