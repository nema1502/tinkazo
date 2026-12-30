// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { requestedMode } from "../modos/bandera";
import { archivosDelBlog, canalDelBlog, conElEnlaceAlBlog, conHora, conLasGuias, conSusVecinas, dibujar, direccionDe, direccionDeEntrada, enOrden, entradasDelArmado, estaEnIngles, idiomaDelBlog, leerElBlog, leerEntrada, mapaConElBlog, PAGINAS_CON_GUIAS, paginaDelBlog, separarIdiomas, type Entrada, type Idioma } from "./en-el-build";

/** Las entradas del blog, leídas como las lee el armado. Una entrada nueva entra sola en todas estas pruebas. */
const RAIZ = process.cwd();
const leer = (f: string): string => readFileSync(f, "utf8");
const ARCHIVOS = archivosDelBlog(RAIZ);
const documento = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const IDIOMAS = ["es", "en"] as const;
const DICHO = '{"titulo":"T","descripcion":"D","nombre":"N","resumen":"R","imagen":"/og.jpg"}';
const DATOS = (extra = "") => `<script type="application/json" id="entrada">{"publicado":"2026-12-21","actualizado":"2026-12-22","portada":"/og.jpg","es":${DICHO},"en":${DICHO}${extra}}</script>`;
/** El archivo que el armado le pide a cada dirección: el inglés no está en el disco. */
const ENTRADAS = leerElBlog(RAIZ);
const entradaDe = (archivo: string): Entrada => ENTRADAS.find((e) => `${e.ruta}.html` === archivo) as Entrada;
const archivoDe = (archivo: string, i: Idioma): string => resolve(RAIZ, i === "en" ? "en" : "", "blog", `${entradaDe(archivo).rutas[i]}.html`);
const pagina = (archivo: string, i: Idioma): string => paginaDelBlog(RAIZ, archivoDe(archivo, i), T);

describe("cómo se escribe una entrada", () => {
  it("cada texto va en español con su par en inglés pegado, y cada página sale con el suyo y nada del otro", () => {
    const { es, en } = separarIdiomas("x.html", '<h1 class="a">Hola</h1>\n  <h1 lang="en">Hello</h1><p>Tocá <b>Guests</b></p><p lang="en">Tap <b>Guests</b></p>');
    expect(es).toBe('<h1 class="a">Hola</h1><p>Tocá <b>Guests</b></p>');
    expect(en).toBe('<h1 class="a">Hello</h1><p>Tap <b>Guests</b></p>');
  });

  it("el par se busca en el elemento de al lado aunque haya otros iguales antes", () => {
    const { es, en } = separarIdiomas("x.html", '<p>1</p><span><p>Dos</p><p lang="en">Two</p></span>');
    expect([es, en]).toEqual(["<p>1</p><span><p>Dos</p></span>", "<p>1</p><span><p>Two</p></span>"]);
  });

  it("un enlace a otra guía lleva en inglés a la guía en inglés, y los archivos quedan donde están", () => {
    const { es, en } = separarIdiomas("x.html", '<a href="/blog/luma">Hola</a><a lang="en">Hello</a><img src="/blog/guia-luma.jpg" alt="">');
    expect(es).toContain('href="/blog/luma"');
    expect(en).toBe('<a href="/en/blog/luma">Hello</a><img src="/blog/guia-luma.jpg" alt="">');
  });

  it.each([
    ["sin el bloque de datos", "<h1>Hola</h1>", /falta el bloque de datos/],
    ["con una fecha mal escrita", DATOS().replace("2026-12-21", "21/12/2026") + "<h1>Hola</h1>", /publicado va como 2026-12-21/],
    ["con una hora sin su zona", DATOS().replace("2026-12-21", "2026-12-21T18:30:00") + "<h1>Hola</h1>", /publicado va como 2026-12-21/],
    ["para una página que no muestra guías", DATOS(',"desde":["precios"]') + "<h1>Hola</h1>", /desde va con páginas/],
    ["dos veces en la misma página", DATOS(',"desde":["juegos","juegos"]') + "<h1>Hola</h1>", /desde va con páginas/],
    ["con un nombre en inglés mal escrito", DATOS().replace(/\}\}<\/script>/, ',"ruta":"Secret Santa"}}</script>') + "<h1>Hola</h1>", /en\.ruta va en minúsculas/],
    ["con el nombre en inglés de la lista", DATOS().replace(/\}\}<\/script>/, ',"ruta":"index"}}</script>') + "<h1>Hola</h1>", /en\.ruta va en minúsculas/],
    ["sin la fecha del último cambio", DATOS().replace('"actualizado"', '"otra"') + "<h1>Hola</h1>", /falta actualizado/],
    ["actualizada antes de publicarse", DATOS().replace("2026-12-22", "2026-12-20") + "<h1>Hola</h1>", /actualizado es anterior a publicado/],
    ["sin un dato en inglés", DATOS().replace(/"imagen":"\/og\.jpg"\}\}/, '"imagen":""}}') + "<h1>Hola</h1>", /falta en\.imagen/],
    ["con el inglés suelto", `${DATOS()}<h1>Hola</h1><p lang="en">Hello</p>`, /no tiene pegado antes su p en español/],
    ["sin título", `${DATOS()}<p>Hola</p>`, /un solo h1/],
    ["con una imagen sin alt", `${DATOS()}<h1>Hola</h1><img src="/og.jpg">`, /no tiene alt/],
    ["con alguien que gana sin nada en las manos", `${DATOS()}<h1>Hola</h1><dibujo-persona nombre="Ana" gesto="gana"></dibujo-persona>`, /sostiene un premio/],
    ["con un dibujo que no existe", `${DATOS()}<h1>Hola</h1><dibujo-gato></dibujo-gato>`, /no hay un dibujo gato/],
    ["con una cosa que no existe", `${DATOS()}<h1>Hola</h1><dibujo-cosa cual="gato"></dibujo-cosa>`, /no hay una cosa gato/],
    ["con un dibujo autocerrado", `${DATOS()}<h1>Hola</h1><dibujo-cosa cual="lista" />`, /<dibujo-cosa cual="lista" \/> quedó sin dibujar/],
    ["con un dibujo con algo adentro", `${DATOS()}<h1>Hola</h1><dibujo-cosa cual="lista">Lista</dibujo-cosa>`, /quedó sin dibujar/],
    ["con algo en el lomo de una llama que no está al trote", `${DATOS()}<h1>Hola</h1><span class="bl-llama"><dibujo-llama pose="festeja"></dibujo-llama><dibujo-cosa cual="lista"></dibujo-cosa></span>`, /en el lomo solo con pose="anima", y acá va con festeja/],
    ["con una pose que no existe", `${DATOS()}<h1>Hola</h1><dibujo-llama pose="duerme"></dibujo-llama>`, /no tiene una pose duerme/],
  ])("%s no se publica, y el mensaje nombra el archivo", (_que, fuente, dice) => {
    expect(() => leerEntrada("mi-guia.html", fuente)).toThrow(dice);
    expect(() => leerEntrada("mi-guia.html", fuente)).toThrow(/^blog\/mi-guia\.html/);
  });

  it("los dibujos de la casa salen como SVG, con su lugar y escondidos para el lector de pantalla", () => {
    const html = dibujar("x.html", '<dibujo-persona nombre="Yola" gesto="saluda" x="4" width="90"></dibujo-persona><dibujo-llama pose="anima" class="grande"></dibujo-llama><dibujo-cosa cual="lista" x="7"></dibujo-cosa><dibujo-paisaje></dibujo-paisaje>');
    const [ana, llama, cosa, paisaje] = [...documento(html).querySelectorAll("svg")];
    expect([ana?.getAttribute("x"), ana?.getAttribute("width"), ana?.getAttribute("class")]).toEqual(["4", "90", "fig"]);
    expect(html).not.toContain("Ana");
    expect(llama?.getAttribute("class")).toBe("llg-svg grande");
    expect([cosa?.getAttribute("class"), cosa?.getAttribute("x")]).toEqual(["bl-cosa", "7"]);
    expect([...(paisaje?.children ?? [])].map((c) => c.getAttribute("class"))).toEqual(["c1", "c2", "c3"]);
    for (const s of [ana, llama, cosa, paisaje]) expect(s?.getAttribute("aria-hidden")).toBe("true");
  });

  it("un dibujo escrito en varios renglones sale igual", () => {
    const uno = '<dibujo-persona nombre="Yola" gesto="saluda"></dibujo-persona>';
    expect(dibujar("x.html", '<dibujo-persona\n  nombre="Yola"\n  gesto="saluda"\n>\n</dibujo-persona>')).toBe(dibujar("x.html", uno));
  });

  it("quien gana va en dorado con su premio, y nadie más", () => {
    const rosa = (atributos = ""): string => dibujar("x.html", `<dibujo-persona nombre="Rosa"${atributos}></dibujo-persona>`);
    expect(rosa(' gesto="gana" premio="sorpresa"')).toContain('href="/gente/blog-rosa-gana.webp"');
    expect(rosa()).toContain('href="/gente/blog-rosa.webp"');
    // Un gesto sin su imagen frena el armado, y no sale una persona vacía.
    expect(() => dibujar("x.html", '<dibujo-persona nombre="Ana" gesto="gana" premio="sorpresa"></dibujo-persona>')).toThrow(/falta la imagen de Ana con el gesto gana/);
  });

  it("ninguna entrada le da colores a su gente: cada quien ya trae los suyos en su imagen", () => {
    for (const [donde, css] of [["blog.css", leer("src/blog/blog.css")], ...ARCHIVOS.map((a) => [a, leer(`blog/${a}`)])]) expect(css, donde).not.toMatch(/--fig/);
  });

  it("lo que lleva la llama va parado en su lomo, y salta con ella", () => {
    const css = leer("src/blog/blog.css"), carga = /\.bl-llama \.bl-cosa \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const n = (de: string, que: RegExp): number => Number(que.exec(de)?.[1]);
    const ancho = n(carga, /width: ([\d.]+)%/), izq = n(carga, /left: ([\d.]+)%/), arriba = n(carga, /top: ([\d.]+)%/);
    // En la imagen de la pose el lomo va del 34 al 53 por ciento del ancho y del 47 al 56 del alto. Una cosa pisa al 93 por ciento de su cuadro.
    expect(izq + ancho / 2).toBeGreaterThan(38);
    expect(izq + ancho / 2).toBeLessThan(47);
    expect(arriba + ancho * 0.93).toBeGreaterThan(47);
    expect(arriba + ancho * 0.93).toBeLessThan(55);
    const sube = (cual: string): number => n(css, new RegExp(`@keyframes ${cual} \\{ 50% \\{ transform: translateY\\(-([\\d.]+)%\\)`));
    expect((sube("bl-salto-carga") * ancho) / 100).toBeCloseTo(sube("bl-salto"), 1);
  });

  it("la gente de la primera pantalla no se queda con los toques de la tecla, y el aire de arriba de la llama no ocupa lugar", () => {
    const css = leer("src/blog/blog.css"), regla = (que: string): string => css.split(`\n${que} {`)[1]?.split("}")[0] ?? "";
    expect(regla(".bl-gente")).toContain("pointer-events: none");
    const llama = regla(".bl-gente > .bl-llama"), n = (de: RegExp): number => Number(de.exec(llama)?.[1]);
    // Las orejas de la pose empiezan al 19 % del cuadro: se descuenta casi todo, y nunca más que eso.
    const aire = n(/margin: calc\(var\(--ancho\) \* -([\d.]+)\)/) / n(/width: calc\(var\(--ancho\) \* ([\d.]+)\)/);
    expect(aire).toBeGreaterThan(0.15);
    expect(aire).toBeLessThan(0.19);
  });

  it("lo que gira con la llama no le cambia a nadie más desde dónde crece: las palomitas, desde su centro", () => {
    const luma = leer("blog/luma.html");
    // Sin `:where`, el `:not` pesa como una clase más y le ganaría a `.viva .sel`.
    expect(luma).toMatch(/\.bl-escena g:where\(:not\(\.ll-cuerpo\)\) \{[^}]*transform-origin: 50% 100%/);
    expect(luma).toMatch(/\.viva \.sel \{ transform-origin: 50% 50%/);
    for (const a of ARCHIVOS) expect(leer(`blog/${a}`), a).not.toMatch(/g:not\(/);
  });

  it("los dibujos de una página pesan menos de 240 KB: se piden todos al abrirla", () => {
    for (const a of ARCHIVOS) {
      const suyos = new Set([...documento(pagina(a, "es")).querySelectorAll("main image")].map((n) => new URL(n.getAttribute("href") ?? "", "https://tinkazo.app").pathname));
      expect([...suyos].reduce((s, f) => s + statSync(`public${f}`).size, 0) / 1024, a).toBeLessThan(240);
    }
  });

  it("la lista lleva a su gente con la llama, y la guía de Luma, sus tres llamas y sus cosas", () => {
    const cuenta = (a: string, que: string): number => documento(pagina(a, "es")).querySelectorAll(`main ${que}`).length;
    expect([cuenta("index.html", "image"), cuenta("index.html", ".llg-svg")]).toEqual([5, 1]);
    expect(cuenta("luma.html", "image")).toBeGreaterThan(24);
    expect(cuenta("luma.html", ".llg-svg")).toBe(3);
  });

  it("la entrada de ejemplo de docs/blog.md se arma, y trae la tecla que las fotos esperan", () => {
    const doc = leer("docs/blog.md").replaceAll("\r\n", "\n"), ejemplo = doc.slice(doc.indexOf("```html\n") + 8, doc.indexOf("\n```\n"));
    const { es, en } = leerEntrada("ejemplo.html", ejemplo).cuerpo;
    for (const cuerpo of [es, en]) expect(documento(cuerpo).querySelectorAll(".bl-mundo .bl-tecla")).toHaveLength(1);
  });

  it("ninguna página del blog lleva cuadritos ni un dibujo sin poner, y cada imagen de sus dibujos existe", () => {
    for (const a of ARCHIVOS) for (const i of IDIOMAS) {
      const html = pagina(a, i), imagenes = [...documento(html).querySelectorAll("main image")].map((n) => n.getAttribute("href") ?? "");
      expect(html, a).not.toMatch(/crispEdges|<dibujo-/);
      expect(imagenes.length, a).toBeGreaterThan(0);
      for (const f of imagenes) expect(existsSync(`public${new URL(f, "https://tinkazo.app").pathname}`), f).toBe(true);
    }
  });
});

describe.each(ARCHIVOS.flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("blog/%s en su página (%s)", (archivo, i) => {
  const html = pagina(archivo, i);
  const doc = documento(html);
  const e = entradaDe(archivo);
  const url = `https://tinkazo.app${direccionDeEntrada(e, i)}`;
  const meta = (n: string): string => doc.querySelector(`meta[name="${n}"], meta[property="${n}"]`)?.getAttribute("content") ?? "";

  it("dice su idioma, su título de 50 a 60 caracteres y su descripción de 140 a 160", () => {
    expect([doc.documentElement.lang, doc.documentElement.dataset.idioma]).toEqual([i, i]);
    expect([doc.title, meta("description")]).toEqual([e?.[i].titulo, e?.[i].descripcion]);
    expect([meta("og:title"), meta("og:description")]).toEqual([doc.title, meta("description")]);
    expect([meta("og:locale"), meta("og:locale:alternate")]).toEqual(i === "es" ? ["es_BO", "en_US"] : ["en_US", "es_BO"]);
    for (const [texto, de, a] of [[doc.title, 50, 60], [meta("description"), 140, 160]] as const) {
      expect([...texto].length, texto).toBeGreaterThanOrEqual(de);
      expect([...texto].length, texto).toBeLessThanOrEqual(a);
    }
  });

  it("es su propia dirección buena, y las dos se apuntan", () => {
    expect(new URL(url).pathname.startsWith("/en/")).toBe(i === "en");
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(url);
    const [es, en] = IDIOMAS.map((l) => `https://tinkazo.app${direccionDeEntrada(e, l)}`);
    expect([...doc.querySelectorAll("link[hreflang]")].map((l) => [l.getAttribute("hreflang"), l.getAttribute("href")])).toEqual([["es", es], ["en", en], ["x-default", es]]);
    expect(meta("og:url")).toBe(url);
    expect(html).not.toContain("?lang=");
  });

  it("la imagen para compartir es la de su idioma, existe y dice qué muestra", () => {
    expect(meta("og:image")).toBe(`https://tinkazo.app${e?.[i].imagen}`);
    expect(e?.es.imagen).not.toBe(e?.en.imagen);
    for (const f of [e?.[i].imagen, e?.portada]) expect(existsSync(`public${f}`), f).toBe(true);
    expect(meta("og:image:alt")).toBeTruthy();
  });

  it("la cabecera y el pie son los de las páginas de lectura, escritos en su idioma", () => {
    const lectura = documento(leer("como-funciona.html"));
    expect(doc.documentElement.dataset.campanas).toBe(lectura.documentElement.dataset.campanas);
    for (const donde of ["header a", "footer a"]) expect([...doc.querySelectorAll(donde)].map((a) => a.getAttribute("href"))).toEqual([...lectura.querySelectorAll(donde)].map((a) => a.getAttribute("href")));
    expect(doc.querySelector('[aria-current="page"]')).toBeNull();
    const marcados = [...doc.querySelectorAll<HTMLElement>("[data-i]")];
    expect(marcados.length).toBeGreaterThan(15);
    for (const n of marcados) expect(n.textContent, n.dataset.i).toBe(T[i][n.dataset.i ?? ""]);
    expect([doc.getElementById("l-btn")?.textContent, doc.getElementById("l-btn")?.getAttribute("aria-label")]).toEqual([i, T[i].langBtn]);
    expect([...doc.querySelectorAll("nav")].map((n) => n.getAttribute("aria-label"))).toEqual(i === "es" ? ["páginas", "idioma", "secciones"] : ["pages", "language", "sections"]);
  });

  it("los datos para buscadores se leen y dicen lo mismo que la página, con sus dos fechas", () => {
    const grafo = (JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "{}") as { "@graph": Record<string, unknown>[] })["@graph"];
    // La imagen es la que no lleva letras: es la que piden los buscadores. La de compartir, con letras, es la de `og:image`.
    const portada = `https://tinkazo.app${e.portada}`;
    expect(grafo.find((n) => n["@type"] === "WebPage")).toMatchObject({ url, name: doc.title, description: meta("description"), inLanguage: i, primaryImageOfPage: { url: portada } });
    const migas = grafo.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement: { item: string }[] };
    expect(migas.itemListElement.at(-1)?.item).toBe(url);
    const articulo = grafo.find((n) => n["@type"] === "Article");
    if (archivo === "index.html") expect(articulo).toBeUndefined();
    else expect(articulo).toMatchObject({ headline: doc.title, inLanguage: i, image: portada, datePublished: conHora(e.publicado), dateModified: conHora(e.actualizado) });
  });

  it("deja mostrar su imagen en grande en los buscadores, y dice dónde está el canal de su idioma", () => {
    expect(meta("robots")).toBe("max-image-preview:large");
    expect([...doc.querySelectorAll('link[type="application/rss+xml"]')].map((l) => l.getAttribute("href"))).toEqual([`https://tinkazo.app${i === "en" ? "/en" : ""}/blog/feed.xml`]);
  });

  it("cada enlace de una guía lleva a algo que existe", () => {
    const paginas = new Set(["/", ...readdirSync(RAIZ).filter((f) => f.endsWith(".html")).map((f) => `/${f}`), ...ENTRADAS.map((x) => direccionDeEntrada(x, i))]);
    const portada = documento(leer("index.html"));
    /** La página a la que lleva: la portada, otra guía o esta misma. */
    const destino = (ruta: string): Document => {
      const otra = ENTRADAS.find((x) => direccionDeEntrada(x, i) === ruta);
      return ruta === "/" ? portada : otra ? documento(pagina(`${otra.ruta}.html`, i)) : doc;
    };
    for (const a of doc.querySelectorAll("main a[href]")) {
      const u = new URL(a.getAttribute("href") ?? "", url);
      if (u.origin !== new URL(url).origin) {
        expect([u.protocol, a.getAttribute("target"), a.getAttribute("rel")], u.href).toEqual(["https:", "_blank", "noopener"]);
        continue;
      }
      expect(paginas.has(u.pathname) || existsSync(`public${u.pathname}`), u.href).toBe(true);
      // En la portada estos dos abren la herramienta: no son un lugar de la página (src/main.ts).
      if (u.hash && !(u.pathname === "/" && ["#sortear", "#mis-sorteos"].includes(u.hash))) expect(destino(u.pathname).getElementById(u.hash.slice(1)), u.href).not.toBeNull();
    }
  });

  it("no trae nada del otro idioma, tampoco escondido", () => {
    const suyo = pagina(archivo, i);
    const otro = documento(pagina(archivo, i === "es" ? "en" : "es"));
    expect(doc.querySelectorAll("main [lang], main [data-i], main [data-i-html]")).toHaveLength(0);
    // Cada frase del otro idioma, buscada en toda la página: el contenido, los datos y las etiquetas.
    const frases = [...otro.querySelectorAll("main h1, main h2, main h3, main p, main strong, main .bl-tarjeta-txt > span")].map((n) => n.innerHTML);
    expect(frases.length).toBeGreaterThanOrEqual(archivo === "luma.html" ? 20 : 1);
    for (const f of [...frases, otro.title]) if (f !== doc.title) expect(suyo, f).not.toContain(f);
    if (i !== "en") return;
    const lee = [...doc.querySelectorAll("title, h1, h2, h3, p, a, b, strong, small, text, summary, span, button")].flatMap((n) => [...n.childNodes]).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "");
    for (const t of lee) expect(t, t).toMatch(/^[\x20-\x7e\n\u2665]*$/);
  });

  it("no dice las palabras que no se dicen, ni pone comillas, punto y coma, rayas o flechas", () => {
    for (const n of doc.querySelectorAll("title, main h1, main h2, main h3, main p, main a, main strong, main small, main text")) {
      expect(n.textContent).not.toMatch(/\b(rifa|raffle|loter[ií]a|lottery|boleto|ticket|apuesta|bet)s?\b/i);
      expect(n.textContent).not.toMatch(/[«»;·—–→←]/);
    }
  });
});

describe.each(IDIOMAS)("la guía de Amigo secreto (%s)", (i) => {
  it("cada botón abre la herramienta con Amigo secreto elegido", () => {
    const teclas = [...documento(pagina("amigo-secreto.html", i)).querySelectorAll("a.bl-tecla[data-a-la-herramienta]")];
    expect(teclas).toHaveLength(3);
    for (const a of teclas) {
      expect(a.getAttribute("href")).toBe("/?modo=amigo#sortear");
      expect(requestedMode(new URL(a.getAttribute("href") ?? "", "https://tinkazo.app").search)).toBe("amigo");
    }
  });
});

describe.each(IDIOMAS)("la guía de WhatsApp (%s)", (i) => {
  it("dice los botones de la pantalla de compartir, y que lo que llega al grupo y a quien ganó no cuenta quién ganó", () => {
    const doc = documento(pagina("whatsapp.html", i)), cinco = doc.querySelector("#paso-5")?.textContent ?? "", seis = doc.querySelector("#paso-6")?.textContent ?? "";
    for (const clave of ["cmpBtn", "cmpMandarEnlace"]) expect(cinco, clave).toContain(T[i][clave] as string);
    expect(cinco).toContain(i === "es" ? "sin decir quién ganó" : "without saying who won");
    expect(cinco).not.toMatch(/foto|picture|photo/i);
    expect(seis).not.toMatch(/con su premio|with their prize/);
    expect(seis).toContain(i === "es" ? "Cuando ya vieron el sorteo, mandale este." : "Once everyone has seen the draw, send this one.");
  });

  it("avisarle a quien ganó se hace antes de cerrar el resultado, y dice qué hacer si ya se cerró", () => {
    const paso = documento(pagina("whatsapp.html", i)).querySelector("#paso-6")?.textContent ?? "";
    expect(paso).toContain(i === "es" ? "Antes de cerrar el resultado, tocá Más y después WhatsApp." : "Before you close the result, tap More, then WhatsApp.");
    expect(paso).toContain(i === "es" ? "¿Ya lo cerraste o lo hiciste a mano?" : "Already closed it, or did it by hand?");
  });
});

describe.each(IDIOMAS)("la guía de Luma (%s)", (i) => {
  const doc = documento(pagina("luma.html", i));
  const pasos = [...doc.querySelectorAll<HTMLElement>(".bl-paso")];
  const texto = (n: Element | null | undefined): string => n?.innerHTML ?? "";

  it("cuenta cuatro pasos, y el botón lleva directo a traer el archivo", () => {
    expect([...doc.querySelectorAll(".bl-paso .bl-n")].map((n) => n.textContent)).toEqual(["1", "2", "3", "4"]);
    const teclas = [...doc.querySelectorAll("a.bl-tecla")];
    expect(teclas.length).toBe(3);
    for (const a of teclas) expect(a.getAttribute("href")).toBe("/?traer=archivo#sortear");
  });

  it("dice las mismas palabras que la herramienta", () => {
    const todo = doc.querySelector("main")?.textContent ?? "";
    for (const clave of ["lumaSubir", "lumaP2", "lumaP3", "impCame", "momDesdeLuma"]) expect(todo, clave).toContain(T[i][clave] as string);
  });

  it("dice arriba lo que la gente busca: el CSV, el check-in y la lista de invitados", () => {
    const arriba = doc.querySelector(".bl-mundo p")?.textContent ?? "";
    expect(arriba).toContain("CSV");
    expect(arriba).toMatch(i === "es" ? /check-in/ : /checked in/);
    expect(pasos[0]?.querySelector("h2")?.textContent).toBe(i === "es" ? "Descargá la lista de invitados de Luma" : "Download your guest list from Luma");
    if (i === "en") expect(doc.title).toBe("How to pick a random winner from your Luma guest list");
  });

  it("el paso 4 termina en el botón que mete la lista, en el texto y en el dibujo, con las palabras de la ventana", () => {
    const boton = T[i].impUse(4);
    expect(texto(pasos[3]?.firstElementChild)).toContain(`<b>${boton}</b>`);
    const dibujo = pasos[3]?.querySelector(".bl-escena");
    expect(dibujo?.textContent).toContain(boton);
    // El número del botón, el del cartel y las personas con tilde son el mismo.
    expect(dibujo?.textContent).toContain(`${T[i].impCame}: 4`);
    expect(dibujo?.querySelectorAll(".sel").length).toBe(4);
  });

  it("si Luma pregunta qué bajar, dice que todos", () => {
    expect(texto(pasos[0]?.firstElementChild)).toContain("<b>Download All Guests</b>");
  });

  it("los dibujos de los pasos 1 y 2 muestran lo que se toca y adónde se llega", () => {
    const escrito = (n: number): string[] => [...(pasos[n]?.querySelectorAll(".bl-escena text") ?? [])].map((t) => t.textContent ?? "");
    expect(escrito(0)).toEqual(["Manage", "Guests", "Download CSV"]);
    expect(escrito(1)).toEqual(["tinkazo.app", i === "es" ? "Tu lista" : "Your list"]);
  });
});

describe("el enlace al blog en las demás páginas", () => {
  const DE_LECTURA = ["index", "juegos", "como-funciona", "historia", "marca", "seguridad", "precios", "terminos", "sorteo-para-meetup", "sorteo-en-clase", "sorteo-verificable", "ruleta-de-nombres", "sorteo-para-eventos"];

  it.each(DE_LECTURA)("%s.html: una vez en Más y una vez en el pie, y se ve solo el del idioma en que se lee la página", (pagina) => {
    const antes = leer(`${pagina}.html`);
    const doc = documento(conElEnlaceAlBlog(antes));
    for (const [href, hreflang] of [["/blog", "es"], ["/en/blog", "en"]]) {
      const enlaces = [...doc.querySelectorAll(`a[href="${href}"]`)];
      expect(enlaces.map((a) => a.parentElement?.className)).toEqual(["mas-lista", "pies-lista"]);
      expect(enlaces.map((a) => [a.textContent, a.getAttribute("hreflang")])).toEqual([["Blog", hreflang], ["Blog", hreflang]]);
    }
    expect(doc.querySelectorAll("a").length).toBe(documento(antes).querySelectorAll("a").length + 4);
    document.documentElement.innerHTML = `<head>${[...doc.querySelectorAll("head style")].map((n) => n.outerHTML).join("")}</head><body><a href="/blog">a</a><a href="/en/blog">b</a></body>`;
    for (const l of IDIOMAS) {
      document.documentElement.lang = l;
      expect([...document.querySelectorAll("a")].filter((a) => getComputedStyle(a).display !== "none").map((a) => a.getAttribute("href"))).toEqual([l === "es" ? "/blog" : "/en/blog"]);
    }
    expect(doc.querySelectorAll("details.pies-mas[open]").length).toBe(documento(antes).querySelectorAll("details.pies-mas[open]").length);
  });

  it.each(["participar", "verificar", "evento", "c", "confirmar", "lista", "equipos", "crear-campana"])("%s.html queda igual, letra por letra", (pagina) => {
    const html = leer(`${pagina}.html`);
    expect(conElEnlaceAlBlog(html)).toBe(html);
  });

  it.each(IDIOMAS)("en el blog el enlace es uno, el de su idioma, marca la página actual y el pie nace abierto, para que se vea (%s)", (i) => {
    const doc = documento(conElEnlaceAlBlog(pagina("luma.html", i), i));
    const suya = direccionDe("index", i);
    expect([...doc.querySelectorAll('[aria-current="page"]')].map((a) => a.getAttribute("href"))).toEqual([suya, suya]);
    expect(doc.querySelectorAll(`a[href="${direccionDe("index", i === "es" ? "en" : "es")}"]`)).toHaveLength(0);
    expect(doc.querySelector("details.pies-mas")?.hasAttribute("open")).toBe(true);
  });

  it("el mapa del sitio suma cada dirección, en los dos idiomas, con su par y la fecha del último cambio, sin tocar lo que había", () => {
    const mapa = leer("public/sitemap.xml");
    // La lista va primera, y después cada guía con su fecha: la de Luma es acá la última que cambió.
    const entradas = ENTRADAS.map((e) => (e.ruta === "luma" ? { ...e, actualizado: "2027-01-15" } : e));
    const nuevo = new DOMParser().parseFromString(mapaConElBlog(mapa, entradas), "text/xml");
    const locs = [...nuevo.querySelectorAll("loc")].map((l) => l.textContent);
    const habia = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([...habia, ...entradas.flatMap((e) => IDIOMAS.map((i) => `https://tinkazo.app${direccionDeEntrada(e, i)}`))]);
    expect(nuevo.getElementsByTagName("parsererror")).toHaveLength(0);
    for (const [k, u] of [...nuevo.querySelectorAll("url")].slice(habia.length).entries()) {
      const e = entradas[Math.floor(k / 2)] as Entrada, [es, en] = IDIOMAS.map((i) => `https://tinkazo.app${direccionDeEntrada(e, i)}`);
      expect([...u.getElementsByTagName("xhtml:link")].map((l) => [l.getAttribute("hreflang"), l.getAttribute("href")])).toEqual([["es", es], ["en", en], ["x-default", es]]);
      // La lista cambia cuando cambia una entrada, y cada fecha va con su hora y su zona.
      expect(u.querySelector("lastmod")?.textContent, e.ruta).toBe(e.ruta === "index" ? "2027-01-15T12:00:00-04:00" : conHora(e.actualizado));
    }
  });

  it("una página que muestra una guía nueva lleva en el mapa el día en que salió, y si ya cambió después queda como está", () => {
    const mapa = leer("public/sitemap.xml"), con = (publicado: string): string => mapaConElBlog(mapa, [{ ...entradaDe("luma.html"), desde: ["juegos", "index"], publicado }]);
    const fecha = (xml: string, pagina: string): string => new RegExp(`<loc>https://tinkazo\\.app/${pagina}</loc>\\s*<lastmod>([^<]*)`).exec(xml)?.[1] ?? "";
    expect(["juegos.html", ""].map((p) => fecha(con("2031-05-02T18:30:00-04:00"), p))).toEqual(["2031-05-02", "2031-05-02"]);
    expect(["juegos.html", "", "precios.html"].map((p) => fecha(con("2020-01-01"), p))).toEqual(["juegos.html", "", "precios.html"].map((p) => fecha(mapa, p)));
    expect(fecha(con("2031-05-02"), "precios.html")).toBe(fecha(mapa, "precios.html"));
  });

  it("el inglés sale del mismo archivo, sin estar en el disco, y /en solo no es ninguna página", () => {
    const de = (r: string): Idioma | null => idiomaDelBlog(RAIZ, resolve(RAIZ, r));
    expect(["blog/luma.html", "en/blog/luma.html", "blog/index.html", "en/blog/index.html"].map(de)).toEqual(["es", "en", "es", "en"]);
    expect(["index.html", "en/index.html", "en/blog/no-esta.html", "blog/no-esta.html", "src/blog/blog.css", "en/juegos.html"].map(de)).toEqual([null, null, null, null, null, null]);
  });

  it("vercel.json sirve la lista y cualquier entrada, en los dos idiomas", () => {
    const { rewrites } = JSON.parse(leer("vercel.json")) as { rewrites: unknown[] };
    expect(rewrites).toContainEqual({ source: "/blog", destination: "/blog/index.html" });
    expect(rewrites).toContainEqual({ source: "/blog/:entrada", destination: "/blog/:entrada.html" });
    expect(rewrites).toContainEqual({ source: "/en/blog", destination: "/en/blog/index.html" });
    expect(rewrites).toContainEqual({ source: "/en/blog/:entrada", destination: "/en/blog/:entrada.html" });
    expect(JSON.stringify(rewrites)).not.toContain('"/en"');
  });
});

it("cada archivo para bajar está en su lugar, y ninguno queda sin una guía que lo ofrezca", () => {
  const pedidos = new Set(
    ARCHIVOS.flatMap((a) => IDIOMAS.flatMap((i) => [...documento(pagina(a, i)).querySelectorAll('a[href^="/descargas/"]')].map((e) => (e.getAttribute("href") ?? "").slice("/descargas/".length)))),
  );
  const carpeta = resolve(RAIZ, "public/descargas");
  expect([...pedidos].sort()).toEqual(existsSync(carpeta) ? readdirSync(carpeta).sort() : []);
});

describe("las guías, en las páginas que las muestran", () => {
  const CARA_NUEVA = (dentro: string): string => `<html lang="es"><body class="sitio s-lectura"><main>${dentro}</main></body></html>`;
  const guia = (ruta: string, publicado: string, desde: string[]): Entrada => ({ ...entradaDe("luma.html"), ruta, rutas: { es: ruta, en: `${ruta}-in-english` }, publicado, desde });
  const TRES = [guia("vieja", "2026-12-01", ["juegos", "index"]), guia("beta", "2026-12-20", ["juegos"]), guia("alfa", "2026-12-20", ["juegos"])];

  it("van como botones, de la más nueva a la más vieja, con sus dos idiomas", () => {
    const doc = documento(conLasGuias(CARA_NUEVA("<p>Hola</p>"), "juegos", TRES)), [es, en] = [...doc.querySelectorAll<HTMLElement>("main > .s-guias:last-child > [lang]")];
    expect([es?.lang, es?.querySelector("h2")?.textContent, en?.lang, en?.querySelector("h2")?.textContent]).toEqual(["es", "Guías", "en", "Guides"]);
    expect([...(es?.querySelectorAll("a.s-boton") ?? [])].map((a) => a.getAttribute("href"))).toEqual(["/blog/alfa", "/blog/beta", "/blog/vieja"]);
    expect([...(en?.querySelectorAll("a.s-boton[hreflang=en]") ?? [])].map((a) => a.getAttribute("href"))).toEqual(["/en/blog/alfa-in-english", "/en/blog/beta-in-english", "/en/blog/vieja-in-english"]);
    const css = leer("src/sitio/guias.css"), regla = css.slice(css.indexOf('html[lang="en"] .s-guias')).split("}")[0];
    expect(regla).toBe('html[lang="en"] .s-guias > :lang(es), html:not([lang="en"]) .s-guias > :lang(en), html[lang="pt-BR"] .s-guias { display: none; ');
    // Con la portada en portugués no hay guías que ofrecer en ese idioma: el bloque no sale a medias en español. La marca es la que pone `pt.ts`.
    expect(leer("src/idiomas/pt.ts")).toMatch(/PORTUGUES = "pt-BR"/);
  });

  it("van antes de la última pantalla, y en la portada hay además un botón a todas", () => {
    for (const fin of ['<section class="s-esc s-cierre">', '<section class="portada-fin s-fin">']) {
      const doc = documento(conLasGuias(CARA_NUEVA(`<p>Hola</p>${fin}</section>`), "index", TRES));
      expect(doc.querySelector(".s-guias")?.nextElementSibling?.className).toBe(documento(fin).querySelector("section")?.className);
      expect([...doc.querySelectorAll(".s-guias a")].map((a) => a.getAttribute("href"))).toEqual(["/blog/vieja", "/blog", "/en/blog/vieja-in-english", "/en/blog"]);
    }
  });

  it("una página que ninguna guía nombra queda igual, y también con la cara de antes", () => {
    const html = CARA_NUEVA("<p>Hola</p>");
    for (const p of ["precios", "participar", "verificar", "evento", "c", "confirmar", "lista", "equipos", "crear-campana"]) expect(conLasGuias(html, p, TRES), p).toBe(html);
    for (const p of Object.keys(PAGINAS_CON_GUIAS)) expect(conLasGuias(leer(`${p}.html`), p, ENTRADAS), p).toBe(leer(`${p}.html`));
  });

  it("cada página de la lista existe, y su nombre está en los dos idiomas", () => {
    for (const [p, { nombre }] of Object.entries(PAGINAS_CON_GUIAS)) {
      expect(existsSync(`${p}.html`), p).toBe(true);
      if (p !== "index") for (const i of IDIOMAS) expect(T[i][nombre as keyof (typeof T)["es"]], nombre).toBeTruthy();
    }
  });
});

describe("el nombre de una guía en inglés", () => {
  const una = { ...entradaDe("luma.html"), ruta: "uno", rutas: { es: "uno", en: "one" } };

  it("un enlace se escribe con el nombre del archivo, y en inglés queda con el suyo", () => {
    const cuerpo = { es: '<a href="/blog/uno">Uno</a><img src="/blog/uno.jpg">', en: '<a href="/en/blog/uno#x">One</a><a href="/en/blog">All</a>' };
    const puesta = conSusVecinas({ ...una, cuerpo }, [una]);
    expect(puesta.cuerpo).toEqual({ es: cuerpo.es, en: '<a href="/en/blog/one#x">One</a><a href="/en/blog">All</a>' });
    expect(() => conSusVecinas({ ...una, cuerpo: { es: '<a href="/blog/dos">Dos</a>', en: "" } }, [una])).toThrow(/^blog\/uno\.html: lleva a \/blog\/dos/);
  });

  it("ningún nombre se repite, y cada página del armado se abre por el suyo y no por el del archivo", () => {
    const nombres = ENTRADAS.map((e) => e.rutas.en);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(Object.keys(entradasDelArmado(RAIZ)).sort()).toEqual(ENTRADAS.flatMap((e) => [`blog-${e.rutas.es}`, `en-blog-${e.rutas.en}`]).sort());
    for (const e of ENTRADAS) {
      expect(idiomaDelBlog(RAIZ, resolve(RAIZ, "en/blog", `${e.rutas.en}.html`))).toBe("en");
      if (e.rutas.en !== e.ruta) expect(idiomaDelBlog(RAIZ, resolve(RAIZ, "en/blog", `${e.ruta}.html`))).toBeNull();
    }
  });
});

/** El ancho y el alto de un WebP con pérdida, leídos de su cabecera. */
const medidasDeWebp = (archivo: string): number[] => {
  const b = readFileSync(archivo), en = b.indexOf("VP8 ");
  return [b.readUInt16LE(en + 14) & 0x3fff, b.readUInt16LE(en + 16) & 0x3fff];
};

/** Lo que dice cada celda de una hoja de un .xlsx: `{ A3: "Ana Quispe" }`, con los valores que trae guardados, o sus fórmulas. */
function celdasDe(archivo: string, hoja: number, que: "v" | "f" = "v"): Record<string, string> {
  const b = readFileSync(archivo), adentro = new Map<string, string>();
  const fin = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let p = b.readUInt32LE(fin + 16);
  for (let i = b.readUInt16LE(fin + 10); i > 0; i--) {
    const largo = b.readUInt16LE(p + 28), en = b.readUInt32LE(p + 42);
    const desde = en + 30 + b.readUInt16LE(en + 26) + b.readUInt16LE(en + 28);
    const nombre = b.toString("utf8", p + 46, p + 46 + largo);
    if (/^xl\/(sharedStrings|worksheets\/sheet\d)\.xml$/.test(nombre)) adentro.set(nombre, inflateRawSync(b.subarray(desde, desde + b.readUInt32LE(p + 20))).toString("utf8"));
    p += 46 + largo + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  const xml = (n: string): Document => new DOMParser().parseFromString(adentro.get(n) ?? "", "application/xml");
  // Los renglones de abajo son mil iguales y vacíos: se leen los veinte primeros, donde está todo.
  const suHoja = `xl/worksheets/sheet${hoja}.xml`, entera = adentro.get(suHoja) ?? "", sigue = entera.indexOf('<row r="21"');
  if (sigue > 0) adentro.set(suHoja, `${entera.slice(0, sigue)}</sheetData></worksheet>`);
  const textos = [...xml("xl/sharedStrings.xml").getElementsByTagName("si")].map((s) => s.textContent ?? "");
  return Object.fromEntries([...xml(suHoja).getElementsByTagName("c")].map((c) => {
    const v = c.getElementsByTagName(que)[0]?.textContent ?? "";
    return [c.getAttribute("r"), que === "v" && c.getAttribute("t") === "s" ? textos[Number(v)] : v];
  }));
}

describe("lo que una guía promete es lo que pasa", () => {
  const dichoEn = (archivo: string, i: Idioma, donde: string): string => (documento(pagina(archivo, i)).querySelector(donde)?.textContent ?? "").replace(/\s+/g, " ");

  it.each(ARCHIVOS.flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("%s (%s): lo que dice Copiar o Pegar hace eso, y no lleva a otra página", (a, i) => {
    const enlaces = [...documento(pagina(a, i)).querySelectorAll("main a")].map((n) => n.textContent?.trim() ?? "");
    expect(enlaces.filter((d) => /^(Copiar|Copy|Pegar|Paste)\b/.test(d))).toEqual([]);
  });

  it.each(IDIOMAS)("Excel: las fórmulas dicen qué cambiar con más gente y con menos, y que un repetido cuenta dos veces (%s)", (i) => {
    const antes = dichoEn("excel.html", i, "#formula").split(i === "es" ? "=ALEATORIO" : "=RAND")[0] ?? "";
    expect(antes).toContain(i === "es" ? "Cambiá el 51 por la fila de tu último nombre, sean más o menos." : "Change 51 to the row of your last name, more or fewer.");
    expect(antes).toContain(i === "es" ? "sacá los nombres repetidos" : "take out repeated names");
  });

  // Las fotos de la guía se sacaron con estos doce renglones, tres ganadores y el 482915: quien baja la hoja tiene que ver lo mismo.
  it.each([["es", "sorteo-en-excel", ["Carla Méndez", "Rosa Mamani", "Paula Rivera"]], ["en", "random-name-picker", ["Carla Mendez", "Rosa Mamani", "Paula Rivera"]]] as const)("Excel: la hoja que se baja es la de las fotos, con los mismos nombres y ganadores (%s)", (i, archivo, ganan) => {
    const ruta = `public/descargas/${archivo}.xlsx`;
    expect(documento(pagina("excel.html", i)).querySelector(`a[download][href="/descargas/${archivo}.xlsx"]`)).not.toBeNull();
    const uno = celdasDe(ruta, 1), dos = celdasDe(ruta, 2);
    const lista = Object.keys(uno).filter((c) => /^A(?![12]$)\d+$/.test(c) && uno[c]).map((c) => (uno[c] ?? "").trim());
    expect(lista).toHaveLength(12);
    expect([uno.C1, uno.I1, uno.J1, dos.C1]).toEqual(["3", "11", "1", "482915"]);
    const tres = (h: Record<string, string>): (string | undefined)[] => [h.D3, h.D4, h.D5, h.D6];
    expect(tres(dos)).toEqual([...ganan, ""]);
    // La misma cuenta de las columnas grises, hecha acá aparte.
    const M = 2147483647;
    let x = (482915 * 482915 + 482915 + 1) % M;
    for (let k = 0; k < 10; k++) x = (x * 16807) % M;
    const suerte = lista.slice(0, 11).map((nombre) => [(x = (x * 16807) % M), nombre] as const);
    expect(suerte.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, n]) => n)).toEqual([...ganan]);
  });

  // En el celular se ve la parte izquierda de la hoja: el cuadro, los nombres y quienes ganan entran ahí, como en la foto.
  it.each([["es", "sorteo-en-excel", "¿Cuántos ganan?", "Los seis números", "Ganó"], ["en", "random-name-picker", "How many win?", "The six digits", "Winner"]] as const)("Excel: el cuadro donde se escribe está arriba de los nombres y quienes ganan al lado, y la guía lo dice (%s)", (i, archivo, cuantos, seis, gano) => {
    const uno = celdasDe(`public/descargas/${archivo}.xlsx`, 1), dos = celdasDe(`public/descargas/${archivo}.xlsx`, 2);
    expect([uno.A1, dos.A1, uno.D2, dos.D2]).toEqual([cuantos, seis, gano, gano]);
    expect(dichoEn("excel.html", i, "#paso-2")).toContain(i === "es" ? "en el cuadro grande, arriba de los nombres. Quienes ganan salen en amarillo, al lado." : "in the big box, above the names. The winners show up in yellow, next to them.");
  });

  // Una fórmula que apunta a una celda de los nombres queda en #¡REF! cuando alguien elimina esa celda o su fila en vez de borrar lo que dice.
  it.each(["sorteo-en-excel", "random-name-picker"])("Excel: ninguna fórmula de %s apunta a una celda fija de los nombres ni a algo que se va con sus filas", (archivo) => {
    for (const hoja of [1, 2]) {
      const formulas = Object.entries(celdasDe(`public/descargas/${archivo}.xlsx`, hoja, "f")).filter(([, f]) => f);
      expect(formulas.length).toBeGreaterThan(60);
      for (const [celda, f] of formulas) {
        const suyas = [...f.matchAll(/(Sorteo!|Draw!)?\$?([A-Z]+)\$?(\d+)/g)].map((m) => ({ otra: hoja === 1 || m[1] !== undefined, col: m[2], fila: Number(m[3]) }));
        // Los nombres se leen por su lugar en la columna. De otra parte de esa hoja, solo los dos renglones de arriba, que no se eliminan.
        expect(suyas.filter((s) => s.otra && s.col === "A"), `${hoja} ${celda} ${f}`).toEqual([]);
        if (hoja === 2) expect(suyas.filter((s) => s.otra && s.fila > 2), `${hoja} ${celda} ${f}`).toEqual([]);
      }
    }
  });

  // En Google Sheets la hoja termina en la última fila del archivo. Pedir una de más abajo da error, y COUNTA cuenta ese error como un nombre:
  // con doce cargados avisaba que sobraban, y tapaba los otros avisos.
  it.each(["sorteo-en-excel", "random-name-picker"])("Excel: ninguna fórmula de %s pide una fila que en Google Sheets no existe", (archivo) => {
    const ULTIMA = 1002;
    const cuantas = (x: string): number => x.replace(/ROWS\(\$?[A-Z]+\$?(\d+):\$?[A-Z]+\$?(\d+)\)/g, (_, a, b) => String(Number(b) - Number(a) + 1)).split("+").reduce((s, n) => s + Number(n), 0);
    let miradas = 0;
    for (const hoja of [1, 2]) {
      for (const [celda, f] of Object.entries(celdasDe(`public/descargas/${archivo}.xlsx`, hoja, "f"))) {
        for (const [, otra, fila = ""] of f.matchAll(/INDEX\((Sorteo!|Draw!)?\$[A-Z]+:\$[A-Z]+,(\d+|ROWS\([^()]*\)(?:\+\d+)*)\)/g)) {
          miradas++;
          expect(cuantas(fila), `${hoja} ${celda} ${f}`).toBeLessThanOrEqual(ULTIMA);
          // La otra hoja queda más corta si alguien elimina filas de ejemplo: antes de pedirle una, se mira que la tenga.
          if (otra) expect(f.startsWith(`IF(${fila}>ROWS(${otra}$`), `${hoja} ${celda} ${f}`).toBe(true);
        }
      }
    }
    expect(miradas).toBeGreaterThan(60);
    // Y el aviso de los que quedaron afuera compara toda la columna con lo que entra.
    expect(celdasDe(`public/descargas/${archivo}.xlsx`, 1, "f").F11).toContain("COUNTA($A:$A)>COUNTA(INDEX($A:$A,1):");
  });

  it.each(IDIOMAS)("Excel: cada fórmula con separadores se copia también con el otro, sin cambiarla a mano (%s)", (i) => {
    const d = documento(pagina("excel.html", i)), dice = i === "es" ? "Copiar con comas" : "Copy with semicolons";
    for (const caja of d.querySelectorAll("#formula [data-copiar]")) {
      const suyos = [...new Set(caja.querySelector("code")?.textContent?.match(/[;,]/g) ?? [])];
      expect(caja.querySelector("button[data-otro-separador]")?.textContent).toBe(suyos.length ? dice : undefined);
      if (suyos.length) expect(suyos).toEqual([i === "es" ? ";" : ","]);
    }
    expect(d.querySelectorAll("#formula button[data-otro-separador]")).toHaveLength(3);
    expect(dichoEn("excel.html", i, "#formula .xl-trampas")).toContain(dice);
  });

  it.each(ARCHIVOS.flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("%s (%s): en un mismo texto para copiar ningún hueco pide dos datos distintos", (a, i) => {
    // Los huecos con el mismo nombre se llenan juntos (`copiar.ts`): dos datos distintos no pueden llamarse igual.
    for (const caja of documento(pagina(a, i)).querySelectorAll("[data-copiar]")) {
      const huecos = [...(caja.textContent ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1] ?? "").filter((h) => !/^\d+$/.test(h));
      expect(huecos.filter((h, k) => huecos.indexOf(h) !== k)).toEqual([]);
    }
  });

  it.each([
    ["sorteo-en-instagram.html", "#paso-3", "Salí en vivo", "Go live on"],
    ["google-forms.html", "#elegir", "mostralo en pantalla grande", "show it on a big screen"],
    ["sorteo-justo.html", "#tinkazo", "Tocá Sortear", "Tap Draw"],
    ["excel.html", "#en-vivo", "en pantalla grande", "on the big screen"],
    ["excel.html", "#en-vivo", "Esperá a que el botón diga Sortear", "Wait until the button says Draw"],
  ].flatMap(([a, donde, es, en]) => [[a, "es", donde, es], [a, "en", donde, en]] as [string, Idioma, string, string][]))("%s (%s): entrar con la cuenta va antes de que haya gente mirando", (a, i, donde, publico) => {
    const dice = dichoEn(a, i, donde), entra = dice.search(i === "es" ? /entrá (en Tinkazo )?con tu cuenta de Google/i : /sign in (to Tinkazo )?with (your )?Google/i);
    expect(entra).toBeGreaterThan(-1);
    expect(dice.indexOf(publico)).toBeGreaterThan(entra);
  });

  it.each(["excel.html", "google-forms.html"].flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("%s (%s): dice que entrar va antes de que todos miren", (a, i) => {
    expect(dichoEn(a, i, a === "excel.html" ? "#en-vivo" : "#elegir")).toMatch(i === "es" ? /Antes de que todos miren, (abrí Tinkazo y )?entrá con tu cuenta de Google/ : /Before everyone is watching, (open Tinkazo and )?sign in with your Google account/);
  });

  it.each(IDIOMAS)("Instagram: el botón de compartir se llama como en la herramienta, con quien ganó a la vista y después de cerrarlo (%s)", (i) => {
    // Con el nombre recién salido va la fila de siempre, con Compartir. Al cerrar, al lado de la tecla dice Mandar (`src/ui/mundo/despues.ts`).
    expect(documento(leer("index.html")).querySelector("#again-acciones #btn-proof")?.getAttribute("data-i")).toBe("shareProof");
    const dice = dichoEn("sorteo-en-instagram.html", i, "#paso-4"), lugares = [T[i].shareProof, T[i].cmpMandar, T[i].cmpHistoria, T[i].cmpCopiarEnlace].map((b) => dice.indexOf(String(b)));
    expect(lugares).not.toContain(-1);
    expect(lugares).toEqual([...lugares].sort((a, b) => a - b));
  });

  it.each(IDIOMAS)("Instagram: el suplente se pone al armar la lista, no después de sortear (%s)", (i) => {
    const dice = i === "es" ? "primero Suplente y después el tuyo" : "first Alternate, then yours";
    expect(dichoEn("sorteo-en-instagram.html", i, "#paso-2")).toContain(dice);
    expect(dichoEn("sorteo-en-instagram.html", i, "#paso-3")).not.toContain(dice);
  });

  it.each(IDIOMAS)("sorteo justo: en el celular, dice cómo volver a ver la lista antes de tocar la pantallita (%s)", (i) => {
    const dice = dichoEn("sorteo-justo.html", i, "#tinkazo"), abre = dice.indexOf(i === "es" ? "el botón con el número de personas" : "the button with the number of people");
    expect(abre).toBeGreaterThan(-1);
    expect(dice.indexOf(i === "es" ? "la pantallita" : "the little screen")).toBeGreaterThan(abre);
  });

  it.each(IDIOMAS)("bases: el botón Bases se busca en Premios, que es donde está, y se llama como en la herramienta (%s)", (i) => {
    // Dónde vive lo comprueba `src/ui/mundo/mundo.test.ts`: con premios, en la ventana de Premios.
    const dice = dichoEn("bases-de-un-sorteo.html", i, "#una-parte"), lugares = [T[i].modoSorteo, T[i].basesCorto].map((b) => dice.indexOf(String(b)));
    expect(lugares).not.toContain(-1);
    expect(lugares).toEqual([...lugares].sort((a, b) => a - b));
    expect(dice).not.toMatch(/Detalles|Details/);
  });

  it.each(IDIOMAS)("Instagram: el enlace para seguirlo desde el celular se manda antes de tocar Sortear (%s)", (i) => {
    expect(dichoEn("sorteo-en-instagram.html", i, "#quien-puede")).toContain(i === "es" ? "antes de tocar Sortear, abrí Tu gente." : "before you tap Draw, open Your people.");
  });

  it.each(IDIOMAS)("bases: quien sortea en Canadá sabe que falta la pregunta, y dónde leerlo (%s)", (i) => {
    expect(dichoEn("bases-de-un-sorteo.html", i, "#ley")).toMatch(i === "es" ? /En Canadá, .*pregunta.*ponelo en tus bases/ : /In Canada, .*question.*put it in your rules/);
    expect([...documento(pagina("bases-de-un-sorteo.html", i)).querySelectorAll<HTMLAnchorElement>("#ley a")].map((x) => new URL(x.href).host)).toContain("gowlingwlg.com");
  });

  it.each(IDIOMAS)("sorteo justo: donde se elige la fecha de random.org, antes se marca la opción que la deja elegir (%s)", (i) => {
    const partes = [dichoEn("sorteo-justo.html", i, "#receta"), dichoEn("sorteo-justo.html", i, "#mensajes")];
    for (const dice of partes) expect(dice).toMatch(i === "es" ? /Part 3 mar\S+ Use pregenerated randomization from,? (y )?el[ei]/ : /Part 3 mark Use pregenerated randomization from,? (and )?choose the date/);
  });

  it.each(IDIOMAS)("Google Forms: la fecha de cierre termina en Guardar, que Aceptar solo cierra el calendario (%s)", (i) => {
    expect(dichoEn("google-forms.html", i, "#cerrar")).toContain(i === "es" ? "tocá Aceptar y después Guardar." : "click OK, then Save.");
  });

  it.each(IDIOMAS)("Instagram y Facebook: ningún premio a cambio de un me gusta, no solo el dinero (%s)", (i) => {
    expect(dichoEn("sorteo-en-instagram.html", i, "#reglas")).toContain(i === "es" ? "no ofrezcas dinero ni ningún premio a cambio de un me gusta, de compartir o de que te sigan." : "do not offer money or any prize in exchange for a like, a share or a follow.");
  });

  it.each(["excel.html", "google-forms.html"].flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("%s (%s): en el celular, la foto con letras chicas es otra, angosta y entera, con sus medidas de verdad", (a, i) => {
    const fotos = [...documento(pagina(a, i)).querySelectorAll(":is(.xl-foto, .gf-lista) img")];
    expect(fotos).toHaveLength(a === "excel.html" ? 2 : 1);
    for (const foto of fotos) {
      const angosta = foto.parentElement?.querySelector('source[media="(max-width: 700px)"]');
      const archivo = `public${angosta?.getAttribute("srcset")}`;
      expect(existsSync(archivo), archivo).toBe(true);
      expect(Number(angosta?.getAttribute("width"))).toBeLessThanOrEqual(840);
      expect([angosta?.getAttribute("width"), angosta?.getAttribute("height")].map(Number)).toEqual(medidasDeWebp(archivo));
    }
    expect(leer(`blog/${a}`)).not.toMatch(/\.(?:xl-foto|gf-lista) img \{[^}]*object-fit/);
  });

  it("Excel: donde la tarjeta es angosta cada fila de la tabla va en dos renglones, así ningún nombre de función se parte", () => {
    const hoja = leer("blog/excel.html"), angosto = hoja.slice(hoja.indexOf("@media (max-width: 479px), (min-width: 640px) and (max-width: 1023px) {")).split("\n  }")[0] ?? "";
    expect(angosto).toContain(".xl-nombres .bl-tabla :is(th, td):is(:first-child, :last-child) { display: block;");
    expect(angosto).toContain(".xl-trampas .xl-trampa { grid-template-columns: minmax(0, 1fr);");
    for (const i of IDIOMAS) expect(documento(pagina("excel.html", i)).querySelector(".xl-trampa h3")?.textContent).toContain(i === "es" ? "ALEATORIO.ENTRE" : "RANDBETWEEN");
  });

  it.each(IDIOMAS)("Amigo secreto: el comprobante muestra el orden, no las parejas, y la guía dice cómo se lee (%s)", (i) => {
    const dudas = dichoEn("amigo-secreto.html", i, "#dudas");
    expect(dudas).not.toMatch(/quién le regaló a quién|who gave to whom/);
    expect(dudas).toContain(i === "es" ? "Muestra el orden en que salieron: cada quien le regala al siguiente, y el último, al primero" : "It shows the order people came out in: each one gives to the next, and the last gives to the first");
  });
});

it("en la vista local, de /en se abren las páginas en inglés y el canal, y nada más", () => {
  for (const si of ["/en/blog/index.html", "/en/blog/luma.html", "/en/blog/feed.xml"]) expect(estaEnIngles(RAIZ, si), si).toBe(true);
  for (const no of ["/en", "/en/", "/en/juegos.html", "/en/blog/amigo-secreto.html", "/en/blog/otro.xml", "/en/feed.xml"]) expect(estaEnIngles(RAIZ, no), no).toBe(false);
});

describe.each(IDIOMAS)("el canal del blog (%s)", (i) => {
  const xml = new DOMParser().parseFromString(canalDelBlog(ENTRADAS, i), "text/xml"), notas = [...xml.querySelectorAll("item")];
  const dice = (n: Element | undefined, que: string): string => n?.getElementsByTagName(que)[0]?.textContent ?? "";

  it("se lee, y trae cada guía con su dirección, de la más nueva a la más vieja", () => {
    expect(xml.getElementsByTagName("parsererror")).toHaveLength(0);
    const guias = enOrden(ENTRADAS);
    expect(notas.map((n) => [dice(n, "title"), dice(n, "link"), dice(n, "guid")])).toEqual(guias.map((e) => [e[i].titulo, ...Array<string>(2).fill(`https://tinkazo.app${direccionDeEntrada(e, i)}`)]));
    expect(notas.map((n) => new Date(dice(n, "pubDate")).getTime())).toEqual(guias.map((e) => Date.parse(conHora(e.publicado))));
  });

  it("cada una con su imagen, que existe", () => {
    for (const n of notas) expect(existsSync(`public${new URL(n.getElementsByTagName("media:content")[0]?.getAttribute("url") ?? "").pathname}`), dice(n, "title")).toBe(true);
  });
});
