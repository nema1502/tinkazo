import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { textoDeLaPortadaConRetiro } from "./costo-del-retiro-portada";
import { TEXTOS_COSTOS } from "./costos-textos";
import { T as TDelSitio } from "./i18n";
import { TABLA_DE_PLANES } from "./tabla-de-planes";
import { mensajeParaQuienGano } from "./modos/mensajes";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { metasDePagina } from "./idioma";

/** El diccionario del sitio y, aparte, el de la página de costos, que se publica solo con la llave prendida: el armado los une al armar esa página. */
const T = { es: { ...TDelSitio.es, ...TEXTOS_COSTOS.es }, en: { ...TDelSitio.en, ...TEXTOS_COSTOS.en } };

/**
 * Lo que los buscadores leen del sitio: etiquetas canónicas, idiomas, datos
 * estructurados, mapa del sitio y robots.txt. Se lee del disco, así que corre
 * sin navegador, igual que las demás pruebas del repo.
 */

const BASE = "https://tinkazo.app";
const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/** La raíz del repo. */
const RAIZ = fileURLToPath(new URL("..", import.meta.url));

/** Las páginas que se indexan, con la URL que cada una declara como canónica. */
const PUBLICAS: Record<string, string> = {
  "index.html": `${BASE}/`,
  "juegos.html": `${BASE}/juegos.html`,
  "historia.html": `${BASE}/historia.html`,
  "marca.html": `${BASE}/marca.html`,
  "como-funciona.html": `${BASE}/como-funciona.html`,
  "seguridad.html": `${BASE}/seguridad.html`,
  "precios.html": `${BASE}/precios.html`,
  "terminos.html": `${BASE}/terminos.html`,
  "sorteo-para-meetup.html": `${BASE}/sorteo-para-meetup.html`,
  "sorteo-en-clase.html": `${BASE}/sorteo-en-clase.html`,
  "sorteo-verificable.html": `${BASE}/sorteo-verificable.html`,
  "ruleta-de-nombres.html": `${BASE}/ruleta-de-nombres.html`,
  "sorteo-para-eventos.html": `${BASE}/sorteo-para-eventos.html`,
};

/** Las de uso interno: no van al mapa del sitio y llevan noindex. */
const INTERNAS = ["lista.html", "evento.html", "verificar.html", "c.html", "vivo.html", "crear-campana.html", "confirmar.html", "escucha.html", "costos.html"];

/** Las páginas nuevas, con el título y el h1 que se pidieron para cada una. */
const NUEVAS: Record<string, { titulo: string; h1: string }> = {
  "sorteo-para-meetup.html": {
    titulo: "Sorteo para meetup: en pantalla grande y comprobable",
    h1: "Sorteo para tu meetup, en pantalla grande",
  },
  "sorteo-en-clase.html": {
    titulo: "Ruleta de alumnos: elegí alumnos al azar para tu clase",
    h1: "Ruleta de alumnos: elegí alumnos al azar para tu clase",
  },
  "sorteo-verificable.html": {
    titulo: "¿Cómo saber si un sorteo es real? Comprobalo paso a paso",
    h1: "¿Cómo saber si un sorteo es real?",
  },
  "ruleta-de-nombres.html": {
    titulo: "Ruleta de nombres online: gratis, y se puede comprobar",
    h1: "Ruleta de nombres online, gratis y al azar",
  },
  "sorteo-para-eventos.html": {
    titulo: "Sorteo para eventos en vivo: pantalla grande, QR y Luma",
    h1: "Sorteo en vivo para tu evento o tu stand",
  },
};

const canonical = (html: string): string | null => html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? null;
const descripcion = (html: string): string => html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
const ogDescripcion = (html: string): string => html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] ?? "";
const ogTituloDe = (html: string): string => html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? "";
const twitterTitulo = (html: string): string => html.match(/<meta name="twitter:title" content="([^"]*)"/)?.[1] ?? "";
const twitterDescripcion = (html: string): string => html.match(/<meta name="twitter:description" content="([^"]*)"/)?.[1] ?? "";

/**
 * La vista previa al compartir va entera en el idioma de la página, con el mismo título y la misma descripción que muestra un
 * buscador: en WhatsApp la lee gente de acá, y un título en español con una descripción en inglés no se entiende en ninguno de
 * los dos. Quién la manda lo dice `og:site_name`.
 */
const vistaPrevia = (html: string): void => {
  const t = ogTituloDe(html);
  const d = ogDescripcion(html);
  expect(t, "og:title").not.toBe("");
  expect(t, "og:title").toBe(html.match(/<title>([^<]*)<\/title>/)?.[1]);
  expect([...t].length, `og:title: ${t}`).toBeLessThanOrEqual(60);
  expect(d, "og:description").not.toBe("");
  expect(d, "og:description").toBe(descripcion(html));
  expect(twitterTitulo(html), "twitter:title").toBe(t);
  expect(twitterDescripcion(html), "twitter:description").toBe(d);
  expect(`${t} ${d}`).not.toContain("·");
};

/** Todos los bloques `application/ld+json` de una página, ya parseados. */
const datosEstructurados = (html: string): Array<Record<string, unknown>> =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1] ?? "{}") as Record<string, unknown>,
  );

/** Los nodos de los datos estructurados de una página, con los de `@graph` a la par de los sueltos. */
const nodosDe = (html: string): Array<Record<string, unknown>> =>
  datosEstructurados(html).flatMap((b) => (Array.isArray(b["@graph"]) ? (b["@graph"] as Array<Record<string, unknown>>) : [b]));

describe("portada: canonical, hreflang y datos estructurados", () => {
  const html = leer("index.html");

  it("tiene canonical a la portada", () => {
    expect(canonical(html)).toBe(`${BASE}/`);
  });

  it("declara hreflang es, en y x-default, y la canónica sigue siendo la dirección limpia", () => {
    expect([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["es", `${BASE}/`],
      ["en", `${BASE}/?lang=en`],
      ["x-default", `${BASE}/`],
    ]);
    expect(canonical(html)).toBe(`${BASE}/`);
  });

  it("el bloque ld+json se parsea y trae WebSite, Organization y SoftwareApplication", () => {
    const bloques = datosEstructurados(html);
    expect(bloques).toHaveLength(1);
    const grafo = (bloques[0]?.["@graph"] ?? []) as Array<Record<string, unknown>>;
    expect(grafo.map((n) => n["@type"])).toEqual(expect.arrayContaining(["WebSite", "Organization", "SoftwareApplication"]));
    expect(grafo.find((n) => n["@type"] === "Organization")).toMatchObject({
      name: "Tinkazo",
      url: `${BASE}/`,
      sameAs: ["https://github.com/nema1502/tinkazo", "https://www.instagram.com/tinkazo.app/", "https://www.linkedin.com/company/tinkazo", "https://x.com/tinkazoapp"],
    });
    expect(grafo.find((n) => n["@type"] === "WebSite")).toMatchObject({ name: "Tinkazo", alternateName: ["tinkazo.app"] });
    expect(grafo.find((n) => n["@type"] === "SoftwareApplication")).toMatchObject({
      name: "Tinkazo",
      url: `${BASE}/`,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Web",
      inLanguage: ["es", "en"],
      isAccessibleForFree: true,
    });
  });

  it("la descripción del programa es la misma que la meta description, y no hay precios", () => {
    const grafo = (datosEstructurados(html)[0]?.["@graph"] ?? []) as Array<Record<string, unknown>>;
    const app = grafo.find((n) => n["@type"] === "SoftwareApplication");
    expect(app?.description).toBe(descripcion(html));
    expect(JSON.stringify(grafo)).not.toMatch(/"(offers|price|priceCurrency)"/);
  });

  it("la meta description cabe en 160 caracteres, y la vista previa al compartir dice lo mismo", () => {
    expect([...descripcion(html)].length).toBeLessThanOrEqual(160);
    vistaPrevia(html);
  });
});

/** Palabras que una cadena nueva de la portada no puede decir: la cifra vieja y las de apuesta. */
const PALABRAS_PROHIBIDAS = /doce|rifa|apuesta|loter[ií]a|casino|boleto|raffle/i;
/** Lo mismo en inglés: la cifra, la rifa, la lotería, la apuesta, el casino y el boleto. */
const PALABRAS_PROHIBIDAS_EN = /twelve|raffle|lotter|\bbet(s|ting)?\b|casino|\bticket/i;
const PNG_FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const leerPublico = (ruta: string): Buffer => readFileSync(new URL(`../public/${ruta}`, import.meta.url));

/** Si la ruta, con barra inicial, es un archivo de public/. */
const esArchivoPublico = (ruta: string): boolean => {
  const url = new URL(`../public${ruta}`, import.meta.url);
  return ruta.startsWith("/") && existsSync(url) && statSync(url).isFile();
};

/** Ancho y alto de un PNG, leídos de su IHDR; null si no es un PNG. */
const dimensionesPng = (b: Buffer): { ancho: number; alto: number } | null =>
  b.subarray(0, 8).equals(PNG_FIRMA) && b.toString("ascii", 12, 16) === "IHDR"
    ? { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) }
    : null;

/** Ancho y alto de un JPEG, leídos del marcador SOF, recorriendo los segmentos desde el SOI. */
const dimensionesJpeg = (b: Buffer): { ancho: number; alto: number } | null => {
  if (b.readUInt16BE(0) !== 0xffd8) return null;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marcador = b[i + 1] ?? 0;
    if (marcador === 0xff) {
      i += 1;
      continue;
    }
    if (marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador)) {
      return { alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
    }
    const sinLargo = marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7);
    i += sinLargo ? 2 : 2 + b.readUInt16BE(i + 2);
  }
  return null;
};

/** Las entradas de un ICO: ancho, alto, tamaño y desplazamiento, según su directorio de 16 bytes. */
const entradasIco = (b: Buffer): Array<{ ancho: number; alto: number; bytes: number; desde: number }> =>
  Array.from({ length: b.readUInt16LE(4) }, (_, i) => ({
    ancho: b[6 + 16 * i] || 256,
    alto: b[7 + 16 * i] || 256,
    bytes: b.readUInt32LE(14 + 16 * i),
    desde: b.readUInt32LE(18 + 16 * i),
  }));

/** Los `href` de los `<link rel="icon">` de una página, en el orden en que aparecen. */
const enlacesDeIcono = (pagina: string): string[] =>
  [...pagina.matchAll(/<link\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((etiqueta) => /\brel=["']icon["']/.test(etiqueta))
    .map((etiqueta) => {
      const m = etiqueta.match(/\bhref=(?:"([^"]*)"|'([^']*)')/);
      return m?.[1] ?? m?.[2] ?? "";
    });

/** Todas las cadenas de un valor JSON, a cualquier profundidad. */
const cadenasDe = (v: unknown): string[] => {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(cadenasDe);
  if (v && typeof v === "object") return Object.values(v).flatMap(cadenasDe);
  return [];
};

describe("ícono y tarjeta de compartir de la portada", () => {
  const html = leer("index.html");
  const iconos = enlacesDeIcono(html);
  const grafo = (datosEstructurados(html)[0]?.["@graph"] ?? []) as Array<Record<string, unknown>>;
  const nodo = (tipo: string): Record<string, unknown> | undefined => grafo.find((n) => n["@type"] === tipo);

  it("ningún rel=\"icon\" de la portada apunta a un data: (Google no puede rastrearlo)", () => {
    expect(iconos.filter((href) => href.startsWith("data:"))).toEqual([]);
  });

  it("cada rel=\"icon\" apunta a un archivo de public/, en el orden ico, png de 96 y svg: la llama sola, sin el fondo oscuro de la app", () => {
    expect(iconos).toEqual(["/favicon.ico", "/icon-96.png", "/favicon.svg"]);
    for (const ruta of iconos) {
      expect(esArchivoPublico(ruta), ruta).toBe(true);
    }
  });

  it("icon-96.png, icon-192.png e icon-512.png son PNG de 96, 192 y 512 px, según su IHDR", () => {
    expect(dimensionesPng(leerPublico("icon-96.png"))).toEqual({ ancho: 96, alto: 96 });
    expect(dimensionesPng(leerPublico("icon-192.png"))).toEqual({ ancho: 192, alto: 192 });
    expect(dimensionesPng(leerPublico("icon-512.png"))).toEqual({ ancho: 512, alto: 512 });
  });

  it("favicon.ico es un ICO con entradas de 16, 32 y 48 px, y cada una es un PNG del tamaño que dice", () => {
    const ico = leerPublico("favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const entradas = entradasIco(ico);
    expect(entradas.map((e) => [e.ancho, e.alto])).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ]);
    for (const e of entradas) {
      expect(e.desde + e.bytes).toBeLessThanOrEqual(ico.length);
      expect(dimensionesPng(ico.subarray(e.desde, e.desde + e.bytes))).toEqual({ ancho: e.ancho, alto: e.alto });
    }
  });

  it("og-juegos.jpg es un JPEG de 1200x630, según su marcador SOF", () => {
    expect(dimensionesJpeg(leerPublico("og-juegos.jpg"))).toEqual({ ancho: 1200, alto: 630 });
  });

  it("el título es el de la portada, en español, tiene de 30 a 60 caracteres y empieza con Tinkazo", () => {
    const titulo = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    expect(titulo).toBe("Tinkazo: sorteos online gratis que cualquiera comprueba");
    expect([...titulo].length).toBeGreaterThanOrEqual(30);
    expect([...titulo].length).toBeLessThanOrEqual(60);
    expect(titulo.startsWith("Tinkazo")).toBe(true);
  });

  it("la meta description tiene de 120 a 160 caracteres", () => {
    const largo = [...descripcion(html)].length;
    expect(largo).toBeGreaterThanOrEqual(120);
    expect(largo).toBeLessThanOrEqual(160);
  });

  it("ninguna cadena nueva de la portada dice doce, rifa, apuesta, lotería, casino, boleto ni raffle", () => {
    const nuevas = [html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "", descripcion(html), ogDescripcion(html), ...cadenasDe(grafo)];
    expect(nuevas.filter((c) => PALABRAS_PROHIBIDAS.test(c))).toEqual([]);
  });

  it("la organización usa el ícono de 512 px como logo, y WebSite y SoftwareApplication usan og-juegos.jpg como imagen", () => {
    expect(nodo("Organization")?.logo).toBe("https://tinkazo.app/icon-512.png");
    expect(nodo("WebSite")?.image).toBe("https://tinkazo.app/og-juegos.jpg");
    expect(nodo("SoftwareApplication")?.image).toBe("https://tinkazo.app/og-juegos.jpg");
    expect(esArchivoPublico("/icon-512.png")).toBe(true);
    expect(esArchivoPublico("/og-juegos.jpg")).toBe(true);
  });

  it("el JSON-LD no trae valoraciones ni reseñas: no hay ninguna todavía", () => {
    expect(JSON.stringify(grafo)).not.toMatch(/aggregateRating|"review"/);
  });

  // La portada pide su título y su descripción por clave, como las demás. El buscador renderiza con JavaScript y su
  // navegador está en inglés: por eso `initialLang` le da siempre el español a un rastreador (ver `idioma.test.ts`),
  // y el inglés se pide con `?lang=en`.
  const claveTitulo = "titPortada";
  const claveDesc = "descPortada";
  const textoEn = (clave: string): string => {
    const valor = T.en[clave];
    return typeof valor === "string" ? valor : "";
  };

  it("la etiqueta html de la portada pide título y descripción por clave, titPortada y descPortada", () => {
    const etiquetaHtml = html.match(/<html\b[^>]*>/)?.[0] ?? "";
    expect(etiquetaHtml).toMatch(/\sdata-titulo-clave="titPortada"/);
    expect(etiquetaHtml).toMatch(/\sdata-desc-clave="descPortada"/);
  });

  it("titPortada y descPortada existen en es y en en: en español son el título y la meta de la portada", () => {
    expect(T.es[claveTitulo]).toBe(html.match(/<title>([^<]*)<\/title>/)?.[1]);
    expect(T.es[claveDesc]).toBe(descripcion(html));
    expect(textoEn(claveTitulo).trim(), "título en inglés").not.toBe("");
    expect(textoEn(claveDesc).trim(), "descripción en inglés").not.toBe("");
  });

  it("el título en inglés tiene de 30 a 60 caracteres y empieza con Tinkazo, la descripción de 120 a 160, y ninguna dice palabras prohibidas", () => {
    const tituloEn = textoEn(claveTitulo);
    const descEn = textoEn(claveDesc);
    expect([...tituloEn].length).toBeGreaterThanOrEqual(30);
    expect([...tituloEn].length).toBeLessThanOrEqual(60);
    expect(tituloEn.startsWith("Tinkazo")).toBe(true);
    expect([...descEn].length).toBeGreaterThanOrEqual(120);
    expect([...descEn].length).toBeLessThanOrEqual(160);
    expect([tituloEn, descEn].filter((c) => PALABRAS_PROHIBIDAS.test(c) || PALABRAS_PROHIBIDAS_EN.test(c))).toEqual([]);
  });
});

describe("cada página pública", () => {
  it.each(Object.entries(PUBLICAS))("%s declara como canónica su propia URL", (archivo, url) => {
    expect(canonical(leer(archivo))).toBe(url);
  });

  it.each(INTERNAS)("%s lleva noindex", (archivo) => {
    expect(leer(archivo)).toMatch(/<meta name="robots" content="[^"]*noindex/);
  });

  it("toda página que no es pública lleva noindex: las de la raíz, las sueltas y la de prueba", () => {
    const deLaRaiz = readdirSync(RAIZ).filter((f) => f.endsWith(".html") && !(f in PUBLICAS));
    const sueltas = readdirSync(join(RAIZ, "public")).filter((f) => f.endsWith(".html")).map((f) => `public/${f}`);
    const privadas = [...deLaRaiz, ...sueltas, "prueba/llave/index.html"];
    // Que la lista no se vacíe sin que nadie lo note.
    expect(privadas).toEqual(expect.arrayContaining([...INTERNAS, "participar.html", "equipos.html", "public/404.html", "public/verificado.html"]));
    expect(privadas.filter((f) => !/<meta name="robots" content="[^"]*\bnoindex\b/.test(leer(f)))).toEqual([]);
  });

  it("la página que no existe ofrece el inicio, Juegos, Cómo funciona, Precios y cómo escribirnos, en los dos idiomas", () => {
    const html = leer("public/404.html");
    const [es = "", en = ""] = html.slice(html.indexOf("<main>")).split('<div class="en" lang="en">');
    for (const [pagina, enEs, enEn] of [["juegos", "Juegos", "Games"], ["como-funciona", "Cómo funciona", "How it works"], ["precios", "Precios", "Pricing"]] as const) {
      expect(es).toContain(`<a href="/${pagina}.html">${enEs}</a>`);
      expect(en).toContain(`<a href="/${pagina}.html?lang=en">${enEn}</a>`);
    }
    for (const [parte, dice] of [[es, "Escribinos"], [en, "Write to us"]] as const) expect(parte).toContain(`<a href="mailto:hola@tinkazo.app?subject=Hola%20Tinkazo">${dice}: hola@tinkazo.app</a>`);
    expect(html).toContain('<a class="ir" href="/">');
  });

  it.each(Object.keys(NUEVAS))("%s tiene el título y el h1 pedidos", (archivo) => {
    const html = leer(archivo);
    const esperado = NUEVAS[archivo];
    expect(html.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(esperado?.titulo);
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe(esperado?.h1);
  });

  it.each(Object.keys(PUBLICAS))("%s: la meta description tiene de 120 a 160 caracteres", (archivo) => {
    const largo = [...descripcion(leer(archivo))].length;
    expect(largo).toBeGreaterThanOrEqual(120);
    expect(largo).toBeLessThanOrEqual(160);
  });

  it.each(Object.keys(PUBLICAS))("%s: el título para compartir, y el de X, son el de la página, en español", (archivo) => {
    const html = leer(archivo);
    const titulo = html.match(/<title>([^<]*)<\/title>/)?.[1];
    expect(titulo).toBeTruthy();
    expect([ogTituloDe(html), twitterTitulo(html)]).toEqual([titulo, titulo]);
  });

  it.each(Object.keys(NUEVAS))("%s: la vista previa al compartir dice lo mismo que la página, en su idioma", (archivo) => {
    vistaPrevia(leer(archivo));
  });

  it.each(Object.keys(PUBLICAS))("%s: deja que el buscador muestre sus imágenes en grande", (archivo) => {
    expect(leer(archivo).match(/<meta name="robots"[^>]*>/g)).toEqual(['<meta name="robots" content="max-image-preview:large" />']);
  });

  it.each(Object.keys(NUEVAS))("%s lleva un WebPage con name, description, url e inLanguage es", (archivo) => {
    const pagina = nodosDe(leer(archivo)).find((b) => b["@type"] === "WebPage");
    expect(pagina).toMatchObject({
      "@type": "WebPage",
      name: NUEVAS[archivo]?.titulo,
      description: descripcion(leer(archivo)),
      url: PUBLICAS[archivo],
      inLanguage: "es",
    });
  });
});

describe("las palabras con que la gente busca", () => {
  const cabecera = (archivo: string): string => `${leer(archivo).match(/<title>([^<]*)<\/title>/)?.[1] ?? ""} ${descripcion(leer(archivo))}`;

  it.each([
    ["index.html", [/\bonline\b/, /\bsorteador\b/i, /ganador al azar/, /ruleta de nombres/]],
    ["ruleta-de-nombres.html", [/ruleta de nombres online/i, /al azar/]],
    ["sorteo-para-eventos.html", [/en vivo/, /\bExcel\b/, /elegí un ganador/]],
    ["sorteo-en-clase.html", [/ruleta de alumnos/i, /alumnos al azar/]],
    ["sorteo-verificable.html", [/cómo saber si un sorteo es real/i, /estafa/]],
    ["juegos.html", [/ruleta de nombres/, /en 3D/]],
    ["historia.html", [/qué es un tinkazo/i]],
  ] as const)("%s las dice en su título o en su descripción", (archivo, palabras) => {
    for (const p of palabras) expect(cabecera(archivo), p.source).toMatch(p);
  });

  it("la portada dice de dónde es y que la lista puede venir de Excel, en los dos idiomas", () => {
    const html = leer("index.html");
    for (const l of ["es", "en"] as const) {
      expect(T[l].pjB).toMatch(/Bolivia/);
      expect(T[l].s1b).toMatch(/Excel/);
    }
    expect(html).toContain(`data-i="pjB">${T.es.pjB as string}<`);
  });

  it("la página de juegos dice de qué es en su h1", () => {
    expect(leer("juegos.html")).toMatch(/<h1[^>]*data-i="jgTitle">Juegos para tu sorteo<\/h1>/);
  });
});

/** Lo que queda de un HTML al sacarle las etiquetas. */
const sinEtiquetas = (s: string): string => s.split(/<[^>]+>/).join("");

/** Cada elemento con `data-i`: su clave y el texto que trae escrito, sin etiquetas ni espacios de más. */
const elementosConClave = (html: string): Array<{ clave: string; texto: string }> =>
  [...html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*?\sdata-i="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => ({
    clave: m[2] ?? "",
    texto: sinEtiquetas(m[3] ?? "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim(),
  }));

/** El texto de `T.es` para una clave, con los espacios como en el HTML. */
const textoEs = (clave: string): string => {
  const valor = T.es[clave];
  return typeof valor === "string" ? valor.replace(/\s+/g, " ").trim() : "";
};

/** Sin versión en inglés: la clave no existe en `T.en` o viene vacía. */
const sinVersionEn = (clave: string): boolean => {
  const valor = T.en[clave];
  return typeof valor !== "string" || valor.trim() === "";
};

/** La ruleta trae en producción la frase con la comisión, que el diccionario sin comisión no tiene (comision-en-textos.ts). */
const RULF3B_CON_COMISION = TEXTOS_MODO_OFICIAL.es.rulF3B as string;

/** El texto escrito en el HTML coincide con el del diccionario, salvo la excepción de la ruleta con la comisión. */
const coincideConElDiccionario = (clave: string, texto: string): boolean =>
  texto === textoEs(clave) || (clave === "rulF3B" && texto === RULF3B_CON_COMISION);

describe("el texto escrito en las páginas nuevas y en las tarjetas es el del diccionario", () => {
  it.each(Object.keys(NUEVAS))("%s repite en español el texto de T.es, y cada clave tiene su versión en inglés", (archivo) => {
    const elementos = elementosConClave(leer(archivo));
    expect(elementos.length).toBeGreaterThan(0);
    expect(elementos.filter((e) => !coincideConElDiccionario(e.clave, e.texto)).map((e) => `${e.clave}: ${e.texto}`)).toEqual([]);
    expect(elementos.filter((e) => sinVersionEn(e.clave)).map((e) => e.clave)).toEqual([]);
  });
});

describe("título y descripción de las páginas nuevas, en el idioma de la página", () => {
  /** Las claves que el `<html>` de una página pide para su título y su descripción. */
  const clavesDePagina = (html: string): { titulo: string; desc: string } => {
    const etiqueta = html.match(/<html\b[^>]*>/)?.[0] ?? "";
    return {
      titulo: etiqueta.match(/\sdata-titulo-clave="([^"]+)"/)?.[1] ?? "",
      desc: etiqueta.match(/\sdata-desc-clave="([^"]+)"/)?.[1] ?? "",
    };
  };

  it.each(Object.keys(NUEVAS))("%s pide su título y su descripción por clave, y las dos existen en es y en", (archivo) => {
    const { titulo, desc } = clavesDePagina(leer(archivo));
    expect(titulo, "data-titulo-clave").not.toBe("");
    expect(desc, "data-desc-clave").not.toBe("");
    for (const clave of [titulo, desc]) {
      expect(textoEs(clave), `${clave} en es`).not.toBe("");
      expect(sinVersionEn(clave), `${clave} en en`).toBe(false);
    }
  });

  it.each(Object.keys(NUEVAS))("%s: en español, esas claves dan el <title> y la meta description de la página", (archivo) => {
    const html = leer(archivo);
    const { titulo, desc } = clavesDePagina(html);
    expect(T.es[titulo]).toBe(NUEVAS[archivo]?.titulo);
    expect(T.es[desc]).toBe(descripcion(html));
  });
});

describe("título y descripción en el idioma de la página, también en la vista previa", () => {
  /** Las claves de título y descripción que pide el `<html>` de una página. */
  const clavesOg = (html: string): { tituloClave: string; descClave: string } => {
    const etiqueta = html.match(/<html\b[^>]*>/)?.[0] ?? "";
    return {
      tituloClave: etiqueta.match(/\sdata-titulo-clave="([^"]+)"/)?.[1] ?? "",
      descClave: etiqueta.match(/\sdata-desc-clave="([^"]+)"/)?.[1] ?? "",
    };
  };

  it.each(Object.keys(NUEVAS))("%s: sin JavaScript, el título y la descripción están en español, también en la vista previa", (archivo) => {
    const html = leer(archivo);
    const { tituloClave, descClave } = clavesOg(html);
    expect(html.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(T.es[tituloClave]);
    expect(descripcion(html)).toBe(T.es[descClave]);
    expect(ogTituloDe(html)).toBe(T.es[tituloClave]);
    expect(ogDescripcion(html)).toBe(T.es[descClave]);
  });

  it.each(Object.keys(NUEVAS))("%s: en inglés, las mismas claves dan el título y la descripción en inglés", (archivo) => {
    const { tituloClave, descClave } = clavesOg(leer(archivo));
    const en = metasDePagina(T.en, { tituloClave, descClave });
    expect(en.titulo, "título en en").toBeTruthy();
    expect(en.desc, "descripción en en").toBeTruthy();
    expect(en.titulo).not.toBe(T.es[tituloClave]);
    expect(en.desc).not.toBe(T.es[descClave]);
  });

  it("una página sin claves no cambia sus etiquetas", () => {
    expect(metasDePagina(T.en, {})).toEqual({});
  });
});

/** Lo que el HTML trae escrito en un elemento: el texto de `data-i`, el HTML de `data-i-html` o un atributo `data-i-*`. */
const sinEntidades = (s: string): string =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&rarr;/g, "→")
    .replace(/&middot;/g, "·")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
const espacios = (s: string): string => s.replace(/\s+/g, " ").trim();

type Copia = { clave: string; tipo: "texto" | "html" | "placeholder" | "title" | "aria-label" | "alt"; valor: string };

/** Todas las copias estáticas de una página: cada `data-i`, `data-i-html` y atributo `data-i-ph`, `-title` o `-aria`. */
/** Desde `desde` (justo después de la apertura de `tag`), dónde cierra ese mismo elemento: un span dentro de un span no corta el de afuera. */
const cierreDe = (html: string, tag: string, desde: number): number => {
  const marca = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, "g");
  marca.lastIndex = desde;
  let profundidad = 1;
  for (let m = marca.exec(html); m; m = marca.exec(html)) {
    profundidad += m[0].startsWith("</") ? -1 : 1;
    if (profundidad === 0) return m.index;
  }
  return -1;
};

const copiasDe = (html: string): Copia[] => {
  const copias: Copia[] = [];
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*?\sdata-i(-html)?="([^"]+)"[^>]*>/g)) {
    const desde = (m.index ?? 0) + m[0].length;
    const fin = cierreDe(html, m[1] ?? "", desde);
    if (fin < 0) continue;
    const contenido = html.slice(desde, fin);
    const clave = m[3] ?? "";
    copias.push(
      m[2]
        ? { clave, tipo: "html", valor: espacios(contenido) }
        : { clave, tipo: "texto", valor: espacios(sinEntidades(sinEtiquetas(contenido))) },
    );
  }
  const atributos = [
    ["data-i-ph", "placeholder"],
    ["data-i-title", "title"],
    ["data-i-aria", "aria-label"],
    ["data-i-alt", "alt"],
  ] as const;
  for (const [dataAttr, atributo] of atributos) {
    for (const m of html.matchAll(new RegExp(`<[a-z][a-z0-9]*\\b[^>]*?\\s${dataAttr}="([^"]+)"[^>]*>`, "g"))) {
      const valor = m[0].match(new RegExp(`\\s${atributo}="([^"]*)"`))?.[1] ?? "";
      copias.push({ clave: m[1] ?? "", tipo: atributo, valor: sinEntidades(valor) });
    }
  }
  return copias;
};

/** Cuántos atributos `data-i*` tiene el HTML: la extracción de `copiasDe` tiene que encontrarlos todos. */
const atributosDataI = (html: string): number => (html.match(/\sdata-i(?:-html|-ph|-title|-aria|-alt)?="/g) ?? []).length;

/** Cuánto se aparta una copia de lo que dice T.es; null si coincide. Los textos se comparan con los espacios normalizados; los atributos, tal cual. */
/**
 * La respuesta de la portada sobre cuánto cuesta: con el costo de retirar y la comisión prendidos en producción, el build
 * exige que el HTML traiga la frase de costo-del-retiro-portada.ts (problemasDeLaPortadaConRetiro), con los valores de
 * producción de docs/operacion.md: retirar 0,50 y la comisión del 2 % con mínimo de 1,50. El diccionario base no la tiene.
 */
const PORTADA_CON_COSTO = textoDeLaPortadaConRetiro(5_000_000n, { pb: 200n, minimo: 15_000_000n }).es;

const diferencia = (c: Copia): string | null => {
  if (c.clave === "faq3a" && c.valor === espacios(PORTADA_CON_COSTO)) return null;
  if (c.clave === "rulF3B" && c.valor === espacios(RULF3B_CON_COMISION)) return null;
  const es = T.es[c.clave];
  if (typeof es !== "string") return `${c.clave}: sin texto en T.es`;
  const igual = c.tipo === "texto" || c.tipo === "html" ? c.valor === espacios(es) : c.valor === es;
  return igual ? null : `${c.clave} (${c.tipo}): el HTML dice «${c.valor}» y T.es dice «${es}»`;
};

describe("el texto de cada elemento de cada página es el de T.es, y cada clave tiene su versión en inglés", () => {
  it.each([...Object.keys(PUBLICAS), ...INTERNAS])("%s", (archivo) => {
    const html = leer(archivo);
    const copias = copiasDe(html);
    expect(copias.length).toBe(atributosDataI(html));
    expect(copias.map(diferencia).filter((d): d is string => d !== null)).toEqual([]);
    expect(copias.filter((c) => sinVersionEn(c.clave)).map((c) => c.clave)).toEqual([]);
  });
});

describe("mapa del sitio y robots.txt", () => {
  const mapa = leer("public/sitemap.xml");
  const urls = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? "");

  it("lista todas las páginas públicas, y solo esas", () => {
    expect([...urls].sort()).toEqual(Object.values(PUBLICAS).sort());
  });

  it("no lista ninguna página de uso interno", () => {
    for (const archivo of INTERNAS) {
      expect(urls.some((u) => u.endsWith(`/${archivo}`))).toBe(false);
    }
  });

  it("cada entrada tiene fecha de última modificación", () => {
    const entradas = [...mapa.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1] ?? "");
    expect(entradas).toHaveLength(Object.keys(PUBLICAS).length);
    for (const entrada of entradas) {
      expect(entrada).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    }
  });

  const lineas = leer("public/robots.txt")
    .split(/\r?\n/)
    .map((l) => l.trim());
  const bloqueos = lineas
    .filter((l) => /^disallow:/i.test(l))
    .map((l) => l.replace(/^disallow:\s*/i, ""))
    .filter((p) => p.length > 0);

  it("robots.txt no bloquea ninguna página pública", () => {
    const rutas = Object.keys(PUBLICAS).map((a) => (a === "index.html" ? "/" : `/${a}`));
    for (const ruta of rutas) {
      for (const bloqueo of bloqueos) {
        expect(ruta.startsWith(bloqueo), `${ruta} quedó bloqueada por ${bloqueo}`).toBe(false);
      }
    }
  });

  it("robots.txt deja rastrear verificar.html, para que Google lea su noindex", () => {
    expect(bloqueos.some((b) => "/verificar.html".startsWith(b))).toBe(false);
  });

  it("robots.txt declara el mapa del sitio y el canal del blog en cada idioma", () => {
    for (const f of ["sitemap.xml", "blog/feed.xml", "en/blog/feed.xml"]) expect(lineas).toContain(`Sitemap: ${BASE}/${f}`);
  });

  it("todos los buscadores pasan igual: nadie tiene una regla aparte y ninguna línea frena", () => {
    expect(lineas.filter((l) => /^user-agent:/i.test(l))).toEqual(["User-agent: *"]);
    expect(bloqueos).toEqual([]);
  });
});

describe("las páginas nuevas están en la compilación y en la revisión", () => {
  const vite = leer("vite.config.ts");
  const revision = leer("scripts/check-paginas.mjs");

  it.each(Object.keys(NUEVAS))("%s está en las entradas de vite.config.ts", (archivo) => {
    const nombre = archivo.replace(/\.html$/, "");
    const entrada = new RegExp(`"${nombre}":\\s*resolve\\(__dirname,\\s*"${archivo.replace(/[.\\]/g, "\\$&")}"\\)`);
    expect(vite).toMatch(entrada);
  });

  it.each(Object.keys(NUEVAS))("%s está en PAGINAS de scripts/check-paginas.mjs", (archivo) => {
    const lista = revision.match(/const PAGINAS = \[([^\]]*)\]/)?.[1] ?? "";
    const nombres = lista.split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
    expect(nombres).toContain(archivo.replace(/\.html$/, ""));
  });
});

describe("el enlace corto (tinkazo.app/c/<id>) se sirve, no se indexa y se revisa", () => {
  const vercel = JSON.parse(leer("vercel.json")) as {
    redirects?: Array<{ source: string; destination: string; statusCode?: number }>;
    rewrites?: Array<{ source: string; destination: string }>;
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const c = leer("c.html");

  it("vercel.json reescribe /c/:id a c.html y le pone noindex", () => {
    expect(vercel.rewrites).toContainEqual({ source: "/c/:id", destination: "/c.html" });
    const h = vercel.headers?.find((x) => x.source === "/c/(.*)");
    expect(h?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex" });
  });

  it("c.html está en la compilación, con su reescritura en dev y preview, y en check-paginas", () => {
    const vite = leer("vite.config.ts");
    expect(vite).toMatch(/\bc:\s*resolve\(__dirname,\s*"c\.html"\)/);
    expect(vite).toMatch(/configurePreviewServer/);
    expect(leer("scripts/check-paginas.mjs")).toMatch(/\{\s*p:\s*"c",/);
  });

  it("el celular que sigue el sorteo (/v/:id) también: se sirve, no se indexa y sin escribir lo que va en el enlace", () => {
    expect(vercel.rewrites).toContainEqual({ source: "/v/:id", destination: "/vivo.html" });
    expect(vercel.headers?.find((x) => x.source === "/v/(.*)")?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex" });
    expect(leer("vivo.html")).not.toContain("og:url");
    expect(leer("vivo.html")).toContain(`<meta property="og:image" content="${BASE}/og-enlace.jpg" />`);
    expect(T.es.vvTitulo).toBe(leer("vivo.html").match(/<title>([^<]*)</)?.[1]);
    expect(leer("scripts/check-paginas.mjs")).toMatch(/\{\s*p:\s*"vivo",/);
  });

  it("la vista previa de WhatsApp es genérica: el título, la imagen del sitio y nada del sorteo", () => {
    expect(c.match(/<meta property="og:title" content="([^"]*)"/)?.[1]).toBe("Comprobante de un sorteo en Tinkazo");
    expect(c.match(/<meta property="og:image" content="([^"]*)"/)?.[1]).toBe(`${BASE}/og-enlace.jpg`);
    expect(esArchivoPublico("/og-enlace.jpg")).toBe(true);
    expect(T.es.cTitulo).toBe("Comprobante de un sorteo en Tinkazo");
    expect(T.en.cTitulo).not.toBe(T.es.cTitulo);
  });

  it.each(["c.html", "verificar.html", "evento.html", "lista.html", "equipos.html", "confirmar.html", "participar.html", "crear-campana.html"])("%s tiene su tarjeta para el chat: título, texto y la imagen de los enlaces, que es solo la marca y lo dice", (archivo) => {
    const html = leer(archivo);
    expect(html).toContain('<meta property="og:image:alt" content="Tinkazo" />');
    for (const p of ["og:title", "og:description"]) expect(html.match(new RegExp(`<meta property="${p}" content="([^"]+)"`))?.[1], p).toBeTruthy();
    expect(html).toContain(`<meta property="og:image" content="${BASE}/og-enlace.jpg" />`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it.each(["c.html", "verificar.html", "evento.html", "lista.html", "equipos.html", "confirmar.html", "participar.html", "crear-campana.html"])(
    "%s no declara og:url: una aplicación que abra esa dirección perdería lo que va en el enlace",
    (archivo) => {
      expect(leer(archivo)).not.toContain("og:url");
    },
  );

  it("la imagen de los enlaces pesa poco, porque un chat no muestra una imagen pesada, y mide lo que dice", () => {
    expect(leerPublico("og-enlace.jpg").length).toBeLessThan(60 * 1024);
    expect(dimensionesJpeg(leerPublico("og-enlace.jpg"))).toEqual({ ancho: 1200, alto: 630 });
  });

  it("la imagen que tenían los comprobantes ya mandados sigue abriendo: lleva a la de los enlaces", () => {
    expect(esArchivoPublico("/og-verificar.jpg")).toBe(false);
    // 301 y no 308: los programas viejos que arman la tarjeta de un chat conocen esa.
    expect(vercel.redirects).toContainEqual({ source: "/og-verificar.jpg", destination: "/og-enlace.jpg", statusCode: 301 });
  });

  it("la tarjeta de antes, con los juegos planos, ya no se sirve: los enlaces compartidos llevan a la nueva", () => {
    expect(esArchivoPublico("/og.jpg")).toBe(false);
    expect(vercel.redirects).toContainEqual({ source: "/og.jpg", destination: "/og-juegos.jpg", statusCode: 301 });
    expect(leerPublico("og-juegos.jpg").length).toBeLessThan(110 * 1024);
    for (const cual of ["luma", "luma-en"]) {
      expect(esArchivoPublico(`/blog/${cual}.jpg`), cual).toBe(false);
      expect(vercel.redirects).toContainEqual({ source: `/blog/${cual}.jpg`, destination: `/blog/guia-${cual}.jpg`, statusCode: 301 });
      expect(dimensionesJpeg(leerPublico(`blog/guia-${cual}.jpg`)), cual).toEqual({ ancho: 1200, alto: 630 });
    }
  });

  it("la portada y las páginas de lectura siguen con su imagen, la del titular", () => {
    for (const archivo of ["index.html", "juegos.html", "como-funciona.html"]) {
      const html = leer(archivo);
      expect(html, archivo).toContain(`<meta property="og:image" content="${BASE}/og-juegos.jpg" />`);
      expect(html, archivo).toContain('<meta property="og:image:alt" content="Tinkazo: sorteos que cualquiera puede comprobar" />');
    }
  });

  it("robots.txt no bloquea /c/: así los que arman la vista previa leen sus etiquetas", () => {
    const bloqueos = leer("public/robots.txt")
      .split(/\r?\n/)
      .filter((l) => /^disallow:/i.test(l.trim()))
      .map((l) => l.trim().replace(/^disallow:\s*/i, ""))
      .filter(Boolean);
    expect(bloqueos.some((b) => "/c/Ab3dE6gH".startsWith(b))).toBe(false);
  });
});

describe("enlaces a las páginas nuevas", () => {
  const conPie = [
    "index.html",
    "juegos.html",
    "historia.html",
    "como-funciona.html",
    "seguridad.html",
    "precios.html",
    "terminos.html",
    ...Object.keys(NUEVAS),
  ];

  it.each(conPie)("%s enlaza a las cinco páginas de aterrizaje desde el pie", (archivo) => {
    const pie = leer(archivo).match(/<nav class="pies[ "][\s\S]*?<\/nav>/)?.[0] ?? "";
    for (const nueva of Object.keys(NUEVAS)) {
      expect(pie).toContain(`href="/${nueva}"`);
    }
  });
});

/** Lo que no dice la portada ni ninguna página de lectura, en español y en inglés. */
const NO_SE_DICE = /sin confiar en|without trusting|sin confiar en tinkazo|no hace falta confiar en tinkazo|without trusting tinkazo|you don't have to trust tinkazo|no hace falta creer en tinkazo|you don't have to believe tinkazo|sin confiar en quien|no hace falta confiar en quien|no controla nadie|nadie controla|nobody controls|favoritos|favorites|a dedo|suerte|(?<!nadie )garantiz|imposible de trampear|premio en efectivo|premio en dinero/i;

/** Lo que solo se nombra para decir que Tinkazo no sirve para eso: rifas, apuestas, casino. */
const DE_APUESTA = /rifa|raffle|apuesta|lotería|loteria|casino/i;

/** La portada y los términos dicen en qué no sirve Tinkazo, así que ahí no se mira `DE_APUESTA`. */
// marca.html nombra «rifa» y «raffle» solo para pedir que no se usen (el bloque de cómo se escribe Tinkazo).
const CON_AVISO = ["index.html", "terminos.html", "marca.html"];

/** Lo que una página dice: sus claves en los dos idiomas, el título y las descripciones. */
const textosDe = (archivo: string): string[] => {
  const html = leer(archivo);
  const claves = [
    ...html.matchAll(/data-i(?:-html|-ph|-title|-aria)?="([^"]+)"/g),
    ...html.matchAll(/data-(?:titulo|desc)-clave="([^"]+)"/g),
  ].map((m) => m[1] ?? "");
  const declarados = [
    html.match(/<title>([^<]*)<\/title>/)?.[1],
    descripcion(html),
    ogDescripcion(html),
    ...[...html.matchAll(/"description":\s*"([^"]*)"/g)].map((m) => m[1]),
  ];
  // El kit trae el material literal ES/EN en HTML, no como claves: también pasa
  // por las mismas prohibiciones editoriales, sin dejar un hueco en el control.
  const materialKit = html.match(/<!-- kit:material:start -->([\s\S]*?)<!-- kit:material:end -->/)?.[1];
  const estaticos = materialKit ? [espacios(sinEntidades(sinEtiquetas(materialKit)))] : [];
  return [...claves.flatMap((k) => [T.es[k], T.en[k]]), ...declarados, ...estaticos].filter((v): v is string => typeof v === "string");
};

describe("la portada y las páginas de lectura no dicen lo que el sitio no puede sostener", () => {
  it("incluye también el material bilingüe estático del kit en el control editorial", () => {
    const material = textosDe("sorteo-para-meetup.html").join(" ");
    expect(material).toContain("Hacé el sorteo de tu evento en 5 pasos");
    expect(material).toContain("Run your event's draw in 5 steps");
    expect(material).toContain("Este sorteo se puede comprobar");
    expect(material).toContain("This draw can be checked");
  });

  it.each(Object.keys(PUBLICAS))("%s", (archivo) => {
    const prohibidas = CON_AVISO.includes(archivo) ? NO_SE_DICE : new RegExp(`${NO_SE_DICE.source}|${DE_APUESTA.source}`, "i");
    expect(textosDe(archivo).filter((t) => prohibidas.test(t))).toEqual([]);
  });
});

/** La lista que sube a Stellar, completa: la misma frase en la interfaz, en las páginas y en la documentación. */
const LISTA_ES = "la huella de la lista, la cantidad de entradas, cuántos ganadores, la ronda, la hora del sello y su número de bloque, el premio o título que escribiste, la dirección de quien organiza y el número del sorteo. Al sortear se suman la prueba que publicó la ronda, el número que decidió la ronda, la hora del sorteo, si ya se sorteó, su número de bloque y las posiciones de los ganadores.";
const LISTA_EN = "the list's fingerprint, the number of entries, how many winners, the round, the seal's time and block number, the prize or title you wrote, the organizer's address and the draw's number. Running the draw adds the proof the round published, the number the round decided, the draw's time, whether it has been drawn, its block number and the winners' positions.";

describe("la lista que sube a Stellar está completa en la documentación, en los dos idiomas", () => {
  it.each([
    ["docs/amenazas.md", LISTA_ES],
    ["docs/threat-model.en.md", LISTA_EN],
  ])("%s trae la lista completa", (archivo, lista) => {
    expect(leer(archivo)).toContain(lista);
  });
});

describe("frases fijas de la segunda ronda", () => {
  it("el veredicto parcial se dice veredicto amarillo (yellow verdict), y no de otra forma", () => {
    expect(T.es.sgLimit1).toContain("veredicto amarillo");
    expect(T.en.sgLimit1).toContain("yellow verdict");
    expect(T.es.verifN2).toContain("veredicto amarillo");
    expect(T.en.verifN2).toContain("yellow verdict");
    expect(T.es.verifN2).not.toMatch(/cuenta/i);
    expect(T.en.verifN2).not.toMatch(/account/i);
    const todos = [...Object.values(T.es), ...Object.values(T.en)].filter((v): v is string => typeof v === "string");
    expect(todos.filter((t) => /veredicto de advertencia|warning verdict/i.test(t))).toEqual([]);
  });

  it.each(["sgLimit2", "meetListaDet", "tmQ3Lista"])("%s dice la lista completa que sube a Stellar, en los dos idiomas", (clave) => {
    expect(T.es[clave]).toContain(LISTA_ES);
    expect(T.en[clave]).toContain(LISTA_EN);
  });

  it.each(["seguridad.html", "sorteo-para-meetup.html", "terminos.html"])("%s repite la lista completa que sube a Stellar", (archivo) => {
    expect(leer(archivo)).toContain(LISTA_ES);
  });

  it("la h1 de la verificación es la pedida, en los dos idiomas, y la página la muestra", () => {
    expect(T.es.verifH1).toBe("¿Cómo saber si un sorteo es real?");
    expect(T.en.verifH1).toBe("How to tell if a giveaway is real");
    expect(leer("sorteo-verificable.html")).toMatch(/<h1[^>]*data-i="verifH1">¿Cómo saber si un sorteo es real\?<\/h1>/);
  });
});

describe("frases fijas de la tercera ronda", () => {
  it("uso2b en inglés dice lo mismo que en español", () => {
    expect(T.en.uso2b).toBe("Who presents first, who takes the book home. Without anyone saying the organizer picked a favorite.");
  });
});

describe("la página de precios, revisada con mirada de marketing (26 de octubre de 2026)", () => {
  const textos = textosDe("precios.html");

  it("no cobra distinto fuera de Latinoamérica y no promete un SDK gratis", () => {
    expect(textos.filter((t) => /doble|double|SDK gratis|free SDK/i.test(t))).toEqual([]);
    expect(leer("precios.html")).not.toMatch(/doble|double/i);
  });

  it("abre con los primeros 3 sorteos oficiales gratis, el cupón para más, y participar y comprobar gratis siempre", () => {
    expect(T.es.prNote).toBe("Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.");
    expect(T.en.prNote).toBe("Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free.");
    // El HTML trae el mismo texto, que es lo que ven los buscadores y quien no tiene JavaScript.
    expect(leer("precios.html")).toContain(`data-i="prNote">${T.es.prNote as string}</p>`);
  });

  it("dice lo que se cobra hoy en la portada, la ruleta y precios, y no queda el 'si algún día'", () => {
    // Desde el 26 de noviembre de 2026 las campañas con premios en dólares digitales pagan (issue 339): ya no se dice
    // que los precios se publican pronto ni que avisamos antes de cobrar.
    // Los montos de faq3a los pone la configuración del build (costo-del-retiro-portada.ts): el diccionario no los escribe.
    // Con la comisión configurada la dice el diccionario del modo Oficial. Sin ella (como acá) no se anuncia (comision-en-textos.ts).
    expect(TEXTOS_MODO_OFICIAL.es.faq3a).toContain("Si organizás una campaña con premios en dólares digitales, pagás una comisión. Los precios están en la página Precios.");
    expect(TEXTOS_MODO_OFICIAL.en.faq3a).toContain("If you run a campaign with prizes in digital dollars, you pay a fee. The prices are on the Pricing page.");
    // La frase de la ruleta entra solo con la comisión configurada (comision-en-textos.ts): acá, sin esa configuración, la
    // dice el diccionario crudo del modo Oficial y el HTML, que es el de producción.
    expect(TEXTOS_MODO_OFICIAL.es.rulF3B).toContain(
      "Si organizás una campaña con premios en dólares digitales, pagás una comisión, como dice la página Precios.",
    );
    expect(TEXTOS_MODO_OFICIAL.en.rulF3B).toContain(
      "If you run a campaign with prizes in digital dollars, you pay a fee, as the Pricing page says.",
    );
    // La ruleta trae la misma frase en el HTML visible y en los datos para buscadores (FAQPage).
    const ruleta = leer("ruleta-de-nombres.html");
    expect(ruleta).toContain(`data-i="rulF3B">${TEXTOS_MODO_OFICIAL.es.rulF3B as string}</p>`);
    expect(ruleta).toContain(`"text":"${TEXTOS_MODO_OFICIAL.es.rulF3B as string}"`);
    for (const clave of ["faq3a", "rulF3B"] as const) {
      expect(T.es[clave]).not.toMatch(/muy pronto|antes de cobrar/);
      expect(T.en[clave]).not.toMatch(/very soon|before we charge/);
      expect(T.es[clave]).not.toMatch(/algún día/);
      expect(T.en[clave]).not.toMatch(/ever charge/);
    }
    // Ya no hay tabla de planes: ningún texto visible habla del "plan Gratis".
    for (const clave of ["nextBody", "cfCostoB"] as const) {
      expect(T.es[clave]).not.toMatch(/plan Gratis/);
      expect(T.en[clave]).not.toMatch(/Free plan/);
    }
  });

  it("precios.html conserva la promesa de que la marca de un sponsor no va dentro del sorteo", () => {
    expect(leer("precios.html")).toContain('data-i="prSponsorNota"');
  });

  it("precios.html no muestra la tabla mientras los precios no estén definidos", () => {
    const html = leer("precios.html");
    expect(html).not.toMatch(/data-i="prP\d|data-i="prCol|<table/);
    // Lo que nunca se cobra sí se dice.
    for (const clave of ["prNever1", "prNever2", "prNever3", "prNever4"]) expect(html).toContain(`data-i="${clave}"`);
  });

  it("la tabla queda guardada, fuera de lo que baja la gente, con los números aprobados, para volver a ponerla", () => {
    expect(TABLA_DE_PLANES.es.prP1b).toContain("20 sorteos por mes por cuenta (50 si la comunidad está verificada)");
    expect(TABLA_DE_PLANES.en.prP1b).toContain("20 draws a month per account (50 if the community is verified)");
    // Los dos paquetes, cada uno con su cantidad de sorteos: Bs 20 o 50, pegado, se lee como un precio entre dos.
    expect(TABLA_DE_PLANES.es.prP2b).toBe("10 sorteos por Bs 20, o 50 sorteos por Bs 90");
    expect(TABLA_DE_PLANES.es.prP2l).toBe("10 sorteos por US$ 2, o 50 sorteos por US$ 9");
    expect(TABLA_DE_PLANES.en.prP2b).toBe("10 draws for Bs 20, or 50 draws for Bs 90");
    expect(TABLA_DE_PLANES.en.prP2l).toBe("10 draws for US$ 2, or 50 draws for US$ 9");
    expect(TABLA_DE_PLANES.es.prP3b).toBe("Bs 100 hasta 100 personas, Bs 200 hasta 500, Bs 400 hasta 5.000 y Bs 1.500 con más");
    expect(TABLA_DE_PLANES.es.prP5b).toBe("Bs 1.200 al año");
  });

  it("no pone el costo de la red en una cifra que cambia sola", () => {
    expect(`${T.es.nextBody} ${T.en.nextBody}`).not.toMatch(/0,76|0\.76|XLM por sorteo|XLM per draw/);
  });
});

describe("«Qué queda de tu sorteo y por cuánto tiempo», en Cómo funciona", () => {
  const html = leer("como-funciona.html");
  const claves = ["cfDuraT", "cfDuraB1", "cfDura1", "cfDura2", "cfDura3", "cfDuraPromesa"];
  const dichoEn = (idioma: "es" | "en"): string => claves.map((c) => String(T[idioma][c])).join(" ");

  it("está en la página, con su ancla, y cada clave existe en los dos idiomas", () => {
    expect(html).toContain('id="que-queda"');
    for (const clave of claves) {
      expect(html, clave).toMatch(new RegExp(`data-i(-html)?="${clave}"`));
      expect(textoEs(clave), `${clave} en es`).not.toBe("");
      expect(sinVersionEn(clave), `${clave} en en`).toBe(false);
    }
  });

  it("la frase de la promesa es la aprobada, textual, en los dos idiomas", () => {
    expect(T.es.cfDuraPromesa).toBe("Este comprobante lleva lo necesario para volver a comprobar el sorteo con herramientas abiertas. La hora del sello la confirman los archivos públicos de Stellar mientras existan: nadie garantiza ese plazo, tampoco nosotros. Guardalo.");
    expect(T.en.cfDuraPromesa).toBe("This receipt carries what is needed to re-check the draw with open tools. The seal time is confirmed by Stellar's public archives for as long as they exist: nobody guarantees that term, and neither do we. Keep it.");
  });

  it("dice que la red de prueba se borra cada tanto, sin fecha, y cuánto dura la memoria del contrato", () => {
    expect(dichoEn("es")).toContain("cada tanto");
    expect(dichoEn("en")).toContain("from time to time");
    expect(dichoEn("es")).not.toContain("16 de diciembre");
    expect(dichoEn("en")).not.toContain("December 16");
    for (const idioma of ["es", "en"] as const) {
      expect(dichoEn(idioma)).toMatch(/\b7 (días|days)\b/);
      expect(dichoEn(idioma)).toMatch(/\b120\b/);
    }
  });

  it("no promete que dure para siempre ni que no se pueda alterar", () => {
    expect(`${dichoEn("es")} ${dichoEn("en")}`).not.toMatch(/para siempre|inalterable|inmutable|forever|unalterable|immutable|tamper-proof/i);
  });

  it("«garantiz» solo pasa en «nadie garantiza»: una garantía afirmada sigue prohibida", () => {
    expect(NO_SE_DICE.test("Este plazo está garantizado")).toBe(true);
    expect(NO_SE_DICE.test("Garantizamos el resultado")).toBe(true);
    expect(NO_SE_DICE.test("nadie garantiza ese plazo, tampoco nosotros")).toBe(false);
  });

  it("la página de precios lleva a la sección", () => {
    expect(leer("precios.html")).toContain('href="/como-funciona.html#que-queda"');
  });
});

/** Las menciones de la revisión con nombre propio: la palabra entera, sin marcar las palabras que solo la contienen. */
const REVISION_CON_NOMBRE = /\bagente\b/i;

/** Los archivos de una carpeta del repo, en todos sus niveles, como rutas desde la raíz. */
const archivosDe = (carpeta: string): string[] =>
  readdirSync(join(RAIZ, carpeta), { encoding: "utf8", recursive: true })
    .map((ruta) => join(carpeta, ruta))
    .filter((ruta) => statSync(join(RAIZ, ruta)).isFile());

describe("la revisión visual va sin nombre propio en el repo público", () => {
  const archivos = [
    ...archivosDe("src"),
    ...archivosDe("scripts"),
    ...archivosDe("docs"),
    ...readdirSync(RAIZ).filter((nombre) => nombre.endsWith(".html")),
  ];

  it("ni en src/, scripts/ o docs/, ni en los HTML de la raíz", () => {
    const con = archivos.filter((ruta) => REVISION_CON_NOMBRE.test(readFileSync(join(RAIZ, ruta), "utf8")));
    expect(con).toEqual([]);
  });
});

describe("el sorteo no se llama faro de azar", () => {
  it("ni los términos ni el mensaje al ganador lo dicen, en ninguno de sus casos", () => {
    expect(leer("terminos.html")).not.toMatch(/faro de azar/i);
    for (const idioma of ["es", "en"] as const) {
      for (const ganadores of [["Ana"], ["Ana", "Beto"]]) {
        expect(mensajeParaQuienGano(idioma, { ganadores, total: 8, premio: "", enlace: "https://tinkazo.app/x" })).not.toMatch(/faro de azar/i);
      }
    }
  });
});
