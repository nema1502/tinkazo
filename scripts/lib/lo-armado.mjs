/**
 * Lo que un buscador lee del sitio armado (`dist/`), sin correr JavaScript: la cabecera, el texto y los enlaces de cada página
 * pública. Las pruebas de `src/seo*.test.ts` miran las páginas como están escritas. Esta mira lo que se publica, así que
 * cuida también lo que haga el armado, y vale igual si las páginas cambian de aspecto.
 *
 * Qué se le pide a cada página pública (una de la raíz de `dist/` sin `noindex`):
 * - su título, su descripción, su dirección canónica y un solo `h1`, con texto;
 * - datos estructurados que se puedan leer, con una `WebPage` que diga la misma dirección y el mismo título;
 * - un piso de palabras de lectura (`PISOS`), que son las de `<main>` sin el menú, sin lo escondido y sin la herramienta;
 * - enlaces a todas las demás páginas públicas en el menú o en el pie;
 * - ningún `{marcador}` a medio llenar, ni en el texto, ni en un atributo que se lee, ni adentro de un `<template>`.
 *
 * Y las páginas públicas son las del mapa del sitio: una que pierde su lugar, o que gana un `noindex` sin querer, se nota. Las
 * del blog viven en sus carpetas y se encuentran por el mapa (`/blog/luma`, `/en/blog/luma`): se les pide lo mismo.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { conNoindex, direccionDe, paginasPublicas } from "./paginas-publicas.mjs";
import { documentoDe, palabrasDe, textoDeLectura } from "./texto-de-la-pagina.mjs";

/** El piso de palabras de lectura de cada página. Es nuestro, para no perder lo que hay: los buscadores no piden un mínimo. */
export const PISOS = { "index.html": 500, "precios.html": 250 };
export const PISO_DE_SORTEOS = 300;
export const PISO_DE_LAS_DEMAS = 200;
/** La lista del blog son sus tarjetas y nada más. */
export const PISO_DE_LA_LISTA_DEL_BLOG = 15;

export function pisoDe(pagina) {
  if (/^(?:en\/)?blog\/index\.html$/.test(pagina)) return PISO_DE_LA_LISTA_DEL_BLOG;
  return PISOS[pagina] ?? (/^(?:sorteo-|ruleta-)/.test(pagina) ? PISO_DE_SORTEOS : PISO_DE_LAS_DEMAS);
}

const MARCADOR = /\{[\p{L}_][\p{L}\p{N}_]*\}/gu;
/** Los atributos que alguien lee: quien ve la página, un lector de pantalla o un buscador. */
const ATRIBUTOS_QUE_SE_LEEN = ["content", "alt", "title", "aria-label", "placeholder", "href"];

/** Los marcadores sin llenar de una página, también adentro de los moldes. Los guiones y los estilos no se leen. */
function marcadoresDe(raiz) {
  const salida = [];
  const mirar = (nodo) => {
    if (nodo.nodeType === 3) salida.push(...(nodo.data.match(MARCADOR) ?? []));
    if (nodo.nodeType === 1) {
      if (nodo.localName === "script" && nodo.getAttribute("type") === "application/ld+json") salida.push(...(nodo.textContent.match(MARCADOR) ?? []));
      if (nodo.localName === "script" || nodo.localName === "style") return;
      for (const a of ATRIBUTOS_QUE_SE_LEEN) salida.push(...((nodo.getAttribute(a) ?? "").match(MARCADOR) ?? []));
      if (nodo.localName === "template") mirar(nodo.content);
    }
    for (const hijo of nodo.childNodes) mirar(hijo);
  };
  mirar(raiz);
  return [...new Set(salida)];
}

/** Lo que está mal en los datos estructurados de una página. */
function problemasDeLosDatos(documento, direccion, titulo) {
  const bloques = [...documento.querySelectorAll('script[type="application/ld+json"]')];
  if (bloques.length === 0) return ["no trae datos estructurados"];
  const nodos = [];
  for (const b of bloques) {
    let dato;
    try {
      dato = JSON.parse(b.textContent);
    } catch {
      return ["sus datos estructurados no se pueden leer"];
    }
    let contexto = "";
    try {
      contexto = new URL(dato["@context"]).host;
    } catch {
      /* sin contexto, o con uno que no es una dirección */
    }
    if (contexto !== "schema.org") return ["sus datos estructurados no dicen que son de schema.org"];
    nodos.push(...(Array.isArray(dato["@graph"]) ? dato["@graph"] : [dato]));
  }
  if (nodos.some((n) => !n || typeof n["@type"] !== "string")) return ["en sus datos estructurados hay algo sin tipo"];
  const pagina = nodos.find((n) => n["@type"] === "WebPage");
  if (!pagina) return ["sus datos estructurados no traen la página (WebPage)"];
  const salida = [];
  if (pagina.url !== direccion) salida.push(`sus datos estructurados dicen otra dirección: ${pagina.url}`);
  if (pagina.name !== titulo) salida.push(`sus datos estructurados dicen otro título: ${pagina.name}`);
  return salida;
}

/** Las páginas públicas a las que lleva el menú o el pie de una página. */
function enlazadas(documento) {
  const salida = new Set();
  for (const a of documento.querySelectorAll("header a[href], footer a[href]")) {
    const url = new URL(a.getAttribute("href"), direccionDe("index.html"));
    if (url.origin === new URL(direccionDe("index.html")).origin) salida.add(`${url.origin}${url.pathname}`);
  }
  return salida;
}

/** Las páginas del blog que nombra el mapa, por su archivo en lo armado, con su dirección: `/blog/luma` es `blog/luma.html`. */
function delBlog(delMapa) {
  return new Map(
    delMapa.flatMap((d) => {
      const m = /^\/((?:en\/)?blog)(?:\/([a-z0-9-]+))?$/.exec(new URL(d).pathname);
      return m ? [[`${m[1]}/${m[2] ?? "index"}.html`, d]] : [];
    }),
  );
}

/** Las direcciones del mapa del sitio armado. */
const direccionesDelMapa = (dist) => [...readFileSync(join(dist, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

/** Lo que está mal en una página pública armada, en frases. `publicas` son las de la raíz, por su archivo. */
export function problemasDeLaPagina(pagina, html, publicas, direccion = direccionDe(pagina)) {
  const documento = documentoDe(html);
  const salida = [];
  const titulo = documento.title.trim();
  if (!titulo) salida.push("no trae título");
  if (!documento.querySelector('meta[name="description"]')?.getAttribute("content")?.trim()) salida.push("no trae descripción");
  const canonicas = [...documento.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute("href"));
  if (canonicas.length !== 1 || canonicas[0] !== direccion) salida.push(`su dirección canónica tiene que ser ${direccion} y dice ${canonicas.join(" y ") || "nada"}`);
  const h1 = [...documento.querySelectorAll("h1")];
  if (h1.length !== 1) salida.push(`tiene ${h1.length} h1 en vez de uno`);
  else if (palabrasDe(h1[0].textContent) === 0) salida.push("su h1 está vacío");
  salida.push(...problemasDeLosDatos(documento, direccion, titulo));
  const palabras = palabrasDe(textoDeLectura(documento));
  if (palabras < pisoDe(pagina)) salida.push(`trae ${palabras} palabras de lectura sin JavaScript, y el piso es ${pisoDe(pagina)}`);
  const lleva = enlazadas(documento);
  const faltan = publicas.filter((p) => p !== pagina && !lleva.has(direccionDe(p)));
  if (faltan.length) salida.push(`ni su menú ni su pie llevan a ${faltan.join(", ")}`);
  const marcadores = marcadoresDe(documento.documentElement);
  if (marcadores.length) salida.push(`tiene textos a medio llenar: ${marcadores.join(" ")}`);
  if (pagina !== "index.html" && documento.querySelector("script[data-herramienta], script[data-despues]")) salida.push("lleva la lista de lo que baja la herramienta (data-herramienta), y la bajaría entera");
  return salida.map((p) => `${pagina}: ${p}`);
}

/** Todo lo que está mal en una carpeta armada. Vacío: se puede publicar. */
export function problemasDeLoArmado(dist) {
  if (!existsSync(join(dist, "index.html"))) return [`no hay un sitio armado en ${dist}`];
  const publicas = paginasPublicas(dist);
  const salida = publicas.flatMap((p) => problemasDeLaPagina(p, readFileSync(join(dist, p), "utf8"), publicas));
  const delMapa = direccionesDelMapa(dist);
  const blog = delBlog(delMapa);
  for (const [archivo, direccion] of blog) if (existsSync(join(dist, archivo))) salida.push(...problemasDeLaPagina(archivo, readFileSync(join(dist, archivo), "utf8"), publicas, direccion));
  const archivoDe = new Map([...blog].map(([archivo, direccion]) => [direccion, archivo]));
  for (const p of publicas) if (!delMapa.includes(direccionDe(p))) salida.push(`${p}: es pública y no está en el mapa del sitio`);
  for (const d of delMapa) {
    const archivo = archivoDe.get(d) ?? (new URL(d).pathname.slice(1) || "index.html");
    if (!existsSync(join(dist, archivo))) salida.push(`${archivo}: está en el mapa del sitio y no en lo armado`);
    else if (conNoindex(readFileSync(join(dist, archivo), "utf8"))) salida.push(`${archivo}: está en el mapa del sitio y lleva noindex`);
  }
  return salida;
}

/** Cuántas palabras de lectura trae cada página armada, para el informe. */
export function palabrasPorPagina(dist) {
  const blog = [...delBlog(direccionesDelMapa(dist)).keys()];
  return Object.fromEntries([...paginasPublicas(dist), ...blog].map((p) => [p, palabrasDe(textoDeLectura(documentoDe(readFileSync(join(dist, p), "utf8"))))]));
}
