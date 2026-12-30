// Lo que un buscador lee del sitio armado (`scripts/check-armado.mjs`, que corre en la revisión después de armar). Acá se
// comprueba que sepa fallar: una carpeta de mentira que está bien, y la misma con cada error puesto a propósito.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { palabrasPorPagina, pisoDe, problemasDeLoArmado } from "./lo-armado.mjs";

const SITIO = "https://tinkazo.app";
const PUBLICAS = ["index.html", "precios.html", "sorteo-en-clase.html"];
const TITULOS = { "index.html": "Tinkazo", "precios.html": "Precios", "sorteo-en-clase.html": "Sorteo en clase" };
const dire = (p) => (p === "index.html" ? `${SITIO}/` : `${SITIO}/${p}`);
const palabras = (n) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(" ");

/** Una página que está bien. Cada prueba cambia un pedazo. */
function pagina(p, { titulo = `<title>${TITULOS[p]}</title>`, descripcion = '<meta name="description" content="De qué va" />', canonica = `<link rel="canonical" href="${dire(p)}" />`, h1 = `<h1>${TITULOS[p]}</h1>`, datos, texto = `<p>${palabras(pisoDe(p))}</p>`, menu = PUBLICAS, cabeza = "" } = {}) {
  const ld = datos ?? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "WebPage", url: dire(p), name: TITULOS[p] }] })}</script>`;
  const enlaces = menu.map((m) => `<a href="${m === "index.html" ? "/" : `/${m}`}">${TITULOS[m]}</a>`).join("");
  return `<!doctype html><html lang="es"><head>${titulo}${descripcion}${canonica}${cabeza}${ld}</head><body><header>${enlaces}</header><main>${h1}${texto}</main></body></html>`;
}

let dist;
const escribir = (archivo, texto) => writeFileSync(join(dist, archivo), texto);
const mapa = (paginas) => escribir("sitemap.xml", `<urlset>${paginas.map((p) => `<url><loc>${dire(p)}</loc></url>`).join("")}</urlset>`);

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "tinkazo-lo-armado-"));
  mkdirSync(join(dist, "assets"));
  for (const p of PUBLICAS) escribir(p, pagina(p));
  escribir("404.html", '<html lang="es"><head><title>No existe</title><meta name="robots" content="noindex" /></head><body>{x}</body></html>');
  mapa(PUBLICAS);
});
afterEach(() => rmSync(dist, { recursive: true, force: true }));

describe("el sitio armado como lo lee un buscador", () => {
  it("con todo en su lugar no dice nada, y las páginas con noindex no se miran", () => {
    expect(problemasDeLoArmado(dist)).toEqual([]);
    expect(Object.keys(palabrasPorPagina(dist))).toEqual(PUBLICAS);
  });

  it.each([
    ["sin título", { titulo: "", datos: undefined }, "precios.html: no trae título"],
    ["sin descripción", { descripcion: "" }, "precios.html: no trae descripción"],
    ["con la descripción vacía", { descripcion: '<meta name="description" content=" " />' }, "precios.html: no trae descripción"],
    ["sin dirección canónica", { canonica: "" }, "precios.html: su dirección canónica tiene que ser https://tinkazo.app/precios.html y dice nada"],
    ["con la canónica de otra", { canonica: `<link rel="canonical" href="${SITIO}/" />` }, "precios.html: su dirección canónica tiene que ser https://tinkazo.app/precios.html y dice https://tinkazo.app/"],
    ["sin h1", { h1: "" }, "precios.html: tiene 0 h1 en vez de uno"],
    ["con dos h1", { h1: "<h1>Uno</h1><h1>Dos</h1>" }, "precios.html: tiene 2 h1 en vez de uno"],
    ["con el h1 vacío, para que lo llene el JavaScript", { h1: '<h1 data-i="prTitle"></h1>' }, "precios.html: su h1 está vacío"],
    ["sin datos estructurados", { datos: " " }, "precios.html: no trae datos estructurados"],
    ["con los datos estructurados rotos", { datos: '<script type="application/ld+json">{"@context":</script>' }, "precios.html: sus datos estructurados no se pueden leer"],
    ["con datos que no dicen de quién son", { datos: '<script type="application/ld+json">{"@type":"WebPage"}</script>' }, "precios.html: sus datos estructurados no dicen que son de schema.org"],
    ["con datos sin la página", { datos: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization"}</script>' }, "precios.html: sus datos estructurados no traen la página (WebPage)"],
    ["con algo sin tipo en los datos", { datos: '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"name":"x"}]}</script>' }, "precios.html: en sus datos estructurados hay algo sin tipo"],
    ["con otro título en los datos", { titulo: "<title>Otra cosa</title>" }, "precios.html: sus datos estructurados dicen otro título: Precios"],
    ["con el texto puesto por el JavaScript", { texto: '<div id="precios"></div>' }, "precios.html: trae 1 palabras de lectura sin JavaScript, y el piso es 250"],
    ["sin un enlace a otra página", { menu: ["index.html"] }, "precios.html: ni su menú ni su pie llevan a sorteo-en-clase.html"],
  ])("%s", (_nombre, cambio, problema) => {
    escribir("precios.html", pagina("precios.html", cambio));
    expect(problemasDeLoArmado(dist)).toContain(problema);
  });

  it("solo la portada lleva la lista de lo que la herramienta baja aparte", () => {
    const guion = '<script data-herramienta="main-1.js" data-despues="mundo-1.js"></script>';
    escribir("index.html", pagina("index.html", { cabeza: guion }));
    expect(problemasDeLoArmado(dist)).toEqual([]);
    escribir("precios.html", pagina("precios.html", { cabeza: guion }));
    expect(problemasDeLoArmado(dist)).toEqual(["precios.html: lleva la lista de lo que baja la herramienta (data-herramienta), y la bajaría entera"]);
  });

  it("lo que no se lee no suma palabras: el menú, lo escondido, un guion, un molde ni la herramienta", () => {
    const relleno = palabras(400);
    const texto = `<p>${palabras(100)}</p><nav>${relleno}</nav><p hidden>${relleno}</p><script>${relleno}</script><template><p>${relleno}</p></template><section class="block app-only">${relleno}</section>`;
    escribir("precios.html", pagina("precios.html", { texto }));
    expect(problemasDeLoArmado(dist)).toEqual(["precios.html: trae 101 palabras de lectura sin JavaScript, y el piso es 250"]);
  });

  const bien = `<p>${palabras(250)}</p>`;
  it.each([
    ["en el texto", { texto: `${bien}<p>Pagás {chico} dólares</p>` }, "{chico}"],
    ["adentro de un molde", { texto: `${bien}<template><p>Cuesta {c}</p></template>` }, "{c}"],
    ["en la descripción", { descripcion: '<meta name="description" content="Desde {m}" />' }, "{m}"],
    ["en lo que lee un lector de pantalla", { texto: `${bien}<img alt="{n} personas" src="/a.png" />` }, "{n}"],
  ])("un texto a medio llenar %s", (_nombre, cambio, marcador) => {
    escribir("precios.html", pagina("precios.html", cambio));
    expect(problemasDeLoArmado(dist)).toEqual([`precios.html: tiene textos a medio llenar: ${marcador}`]);
  });

  it("los textos que la página lleva para el otro idioma, adentro de un guion, no cuentan como a medio llenar", () => {
    escribir("precios.html", pagina("precios.html", { texto: `${bien}<script type="application/json" id="textos">{"es":{"a":"{n} personas"}}</script><style>a{color:red}</style>` }));
    expect(problemasDeLoArmado(dist)).toEqual([]);
  });

  it("una página pública que no está en el mapa, una del mapa que no se armó y una que ganó un noindex", () => {
    mapa(["index.html", "precios.html", "historia.html"]);
    escribir("precios.html", pagina("precios.html", { cabeza: '<meta name="robots" content="noindex" />' }));
    expect(problemasDeLoArmado(dist)).toEqual([
      "sorteo-en-clase.html: es pública y no está en el mapa del sitio",
      "precios.html: está en el mapa del sitio y lleva noindex",
      "historia.html: está en el mapa del sitio y no en lo armado",
    ]);
  });

  it("las del blog se encuentran por el mapa, en su carpeta y en los dos idiomas, y se les pide lo mismo", () => {
    const [guia, lista] = ["en/blog/una-guia", "blog"].map((r) => `${SITIO}/${r}`);
    const armar = (archivo, url, cuantas) => escribir(archivo, pagina("precios.html", { canonica: `<link rel="canonical" href="${url}" />`, datos: `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", url, name: "Precios" })}</script>`, texto: `<p>${palabras(cuantas)}</p>` }));
    for (const d of ["blog", "en/blog"]) mkdirSync(join(dist, d), { recursive: true });
    armar("en/blog/una-guia.html", guia, 200);
    armar("blog/index.html", lista, 15);
    escribir("sitemap.xml", `<urlset>${[...PUBLICAS.map(dire), guia, lista].map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`);
    expect(problemasDeLoArmado(dist)).toEqual([]);
    expect(Object.keys(palabrasPorPagina(dist))).toEqual([...PUBLICAS, "en/blog/una-guia.html", "blog/index.html"]);
    armar("en/blog/una-guia.html", `${SITIO}/blog/una-guia`, 20);
    rmSync(join(dist, "blog/index.html"));
    expect(problemasDeLoArmado(dist)).toEqual([
      `en/blog/una-guia.html: su dirección canónica tiene que ser ${guia} y dice ${SITIO}/blog/una-guia`,
      `en/blog/una-guia.html: sus datos estructurados dicen otra dirección: ${SITIO}/blog/una-guia`,
      "en/blog/una-guia.html: trae 21 palabras de lectura sin JavaScript, y el piso es 200",
      "blog/index.html: está en el mapa del sitio y no en lo armado",
    ]);
  });

  it("una carpeta sin armar no pasa por buena", () => {
    rmSync(join(dist, "index.html"));
    expect(problemasDeLoArmado(dist)[0]).toMatch(/^no hay un sitio armado en /);
  });
});

describe("los pisos de palabras", () => {
  it("500 en la portada, 250 en precios y 300 en las de sorteos", () => {
    expect(["index.html", "precios.html", "sorteo-en-clase.html", "ruleta-de-nombres.html", "historia.html"].map(pisoDe)).toEqual([500, 250, 300, 300, 200]);
  });
});
