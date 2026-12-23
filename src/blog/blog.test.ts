// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { archivosDelBlog, conElEnlaceAlBlog, dibujar, direccionDe, idiomaDelBlog, leerElBlog, leerEntrada, mapaConElBlog, paginaDelBlog, separarIdiomas, type Idioma } from "./en-el-build";
import { trazosDeLaGrilla } from "./pixeles";

/** Las entradas del blog, leídas como las lee el armado. Una entrada nueva entra sola en todas estas pruebas. */
const RAIZ = process.cwd();
const leer = (f: string): string => readFileSync(f, "utf8");
const ARCHIVOS = archivosDelBlog(RAIZ);
const documento = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const IDIOMAS = ["es", "en"] as const;
const DICHO = '{"titulo":"T","descripcion":"D","nombre":"N","resumen":"R","imagen":"/og.jpg"}';
const DATOS = (extra = "") => `<script type="application/json" id="entrada">{"publicado":"2026-12-21","actualizado":"2026-12-22","portada":"/og.jpg","es":${DICHO},"en":${DICHO}${extra}}</script>`;
/** El archivo que el armado le pide a cada dirección: el inglés no está en el disco. */
const archivoDe = (archivo: string, i: Idioma): string => resolve(RAIZ, i === "en" ? "en" : "", "blog", archivo);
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
    const { es, en } = separarIdiomas("x.html", '<a href="/blog/luma">Hola</a><a lang="en">Hello</a><img src="/blog/luma.jpg" alt="">');
    expect(es).toContain('href="/blog/luma"');
    expect(en).toBe('<a href="/en/blog/luma">Hello</a><img src="/blog/luma.jpg" alt="">');
  });

  it.each([
    ["sin el bloque de datos", "<h1>Hola</h1>", /falta el bloque de datos/],
    ["con una fecha mal escrita", DATOS().replace("2026-12-21", "21/12/2026") + "<h1>Hola</h1>", /publicado va como 2026-12-21/],
    ["sin la fecha del último cambio", DATOS().replace('"actualizado"', '"otra"') + "<h1>Hola</h1>", /falta actualizado/],
    ["actualizada antes de publicarse", DATOS().replace("2026-12-22", "2026-12-20") + "<h1>Hola</h1>", /actualizado es anterior a publicado/],
    ["sin un dato en inglés", DATOS().replace(/"imagen":"\/og\.jpg"\}\}/, '"imagen":""}}') + "<h1>Hola</h1>", /falta en\.imagen/],
    ["con el inglés suelto", `${DATOS()}<h1>Hola</h1><p lang="en">Hello</p>`, /no tiene pegado antes su p en español/],
    ["sin título", `${DATOS()}<p>Hola</p>`, /un solo h1/],
    ["con una imagen sin alt", `${DATOS()}<h1>Hola</h1><img src="/og.jpg">`, /no tiene alt/],
    ["con alguien que gana sin nada en las manos", `${DATOS()}<h1>Hola</h1><dibujo-persona nombre="Ana" gesto="gana"></dibujo-persona>`, /sostiene un premio/],
    ["con un dibujo que no existe", `${DATOS()}<h1>Hola</h1><dibujo-gato></dibujo-gato>`, /no hay un dibujo gato/],
  ])("%s no se publica, y el mensaje nombra el archivo", (_que, fuente, dice) => {
    expect(() => leerEntrada("mi-guia.html", fuente)).toThrow(dice);
    expect(() => leerEntrada("mi-guia.html", fuente)).toThrow(/^blog\/mi-guia\.html/);
  });

  it("los dibujos de la casa salen como SVG, con su lugar y escondidos para el lector de pantalla", () => {
    const html = dibujar("x.html", '<dibujo-persona nombre="Ana" gesto="saluda" x="4" width="90"></dibujo-persona><dibujo-llama pose="anima" class="grande"></dibujo-llama><dibujo-pixeles>\nk.\nww\n</dibujo-pixeles>');
    const [ana, llama, cosa] = [...documento(html).querySelectorAll("svg")];
    expect([ana?.getAttribute("x"), ana?.getAttribute("width"), ana?.getAttribute("class")]).toEqual(["4", "90", "fig"]);
    expect(html).not.toContain("Ana");
    expect(llama?.getAttribute("class")).toBe("llg-svg grande");
    expect(cosa?.getAttribute("viewBox")).toBe("0 0 2 2");
    for (const s of [ana, llama, cosa]) expect(s?.getAttribute("aria-hidden")).toBe("true");
  });

  it("quien gana lleva el resplandor que le da la página, y nadie más", () => {
    const de = (gesto: string, premio = ""): string => dibujar("x.html", `<dibujo-persona nombre="Ana"${gesto}${premio}></dibujo-persona>`);
    for (const variable of ["--fig-brillo", "--fig-brillo-2"]) {
      expect(de(' gesto="gana"', ' premio="sorpresa"')).toContain(`stroke="var(${variable},none)"`);
      for (const gesto of ["", ' gesto="saluda"']) expect(de(gesto)).not.toContain(variable);
    }
  });

  it("los colores que una entrada le da a una figura son de los que la figura lee", () => {
    const lee = dibujar("x.html", '<dibujo-persona nombre="Ana" gesto="gana" premio="sorpresa"></dibujo-persona>');
    for (const [donde, css] of [["blog.css", leer("src/blog/blog.css")], ...ARCHIVOS.map((a) => [a, leer(`blog/${a}`)])]) {
      const sobran = [...new Set([...(css ?? "").matchAll(/(--fig[a-z0-9-]*)\s*:/g)].map((m) => m[1] as string))].filter((v) => !lee.includes(`var(${v},`));
      expect(sobran, donde).toEqual([]);
    }
    // Y quien gana en la guía de Luma trae los dos pasos del resplandor.
    expect(leer("blog/luma.html")).toMatch(/\.oro \{[^}]*--fig-brillo:[^}]*--fig-brillo-2:/);
  });

  it("una grilla de cuadritos con filas de distinto largo o con una letra que no es un color no pasa", () => {
    expect(trazosDeLaGrilla("kk\nkk")).toContain("M0 0h2v1H0z");
    expect(() => trazosDeLaGrilla("kk\nk")).toThrow(/distinto largo/);
    expect(() => trazosDeLaGrilla("kz")).toThrow(/letra z/);
  });
});

describe.each(ARCHIVOS.flatMap((a) => IDIOMAS.map((i) => [a, i] as const)))("blog/%s en su página (%s)", (archivo, i) => {
  const html = pagina(archivo, i);
  const doc = documento(html);
  const e = leerElBlog(RAIZ).find((x) => `${x.ruta}.html` === archivo);
  const url = `https://tinkazo.app${direccionDe(e?.ruta ?? "", i)}`;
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
    const [es, en] = IDIOMAS.map((l) => `https://tinkazo.app${direccionDe(e?.ruta ?? "", l)}`);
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
    expect(grafo.find((n) => n["@type"] === "WebPage")).toMatchObject({ url, name: doc.title, description: meta("description"), inLanguage: i });
    const migas = grafo.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement: { item: string }[] };
    expect(migas.itemListElement.at(-1)?.item).toBe(url);
    const articulo = grafo.find((n) => n["@type"] === "Article");
    if (archivo === "index.html") expect(articulo).toBeUndefined();
    else expect(articulo).toMatchObject({ headline: doc.title, inLanguage: i, image: meta("og:image"), datePublished: e?.publicado, dateModified: e?.actualizado });
  });

  it("no trae nada del otro idioma, tampoco escondido", () => {
    const suyo = pagina(archivo, i);
    const otro = documento(pagina(archivo, i === "es" ? "en" : "es"));
    expect(doc.querySelectorAll("main [lang], main [data-i], main [data-i-html]")).toHaveLength(0);
    // Cada frase del otro idioma, buscada en toda la página: el contenido, los datos y las etiquetas.
    const frases = [...otro.querySelectorAll("main h1, main h2, main h3, main p, main strong, main .bl-tarjeta-txt > span")].map((n) => n.innerHTML);
    expect(frases.length).toBeGreaterThanOrEqual(archivo === "index.html" ? 3 : 20);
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
    for (const clave of ["lumaSubir", "lumaP2", "lumaP3", "impCame", "srcCsv"]) expect(todo, clave).toContain(T[i][clave] as string);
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
    const entradas = leerElBlog(RAIZ).map((e) => (e.ruta === "luma" ? { ...e, actualizado: "2027-01-15" } : e));
    const nuevo = new DOMParser().parseFromString(mapaConElBlog(mapa, entradas), "text/xml");
    const locs = [...nuevo.querySelectorAll("loc")].map((l) => l.textContent);
    const habia = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([...habia, ...["/blog", "/en/blog", "/blog/luma", "/en/blog/luma"].map((r) => `https://tinkazo.app${r}`)]);
    expect(nuevo.getElementsByTagName("parsererror")).toHaveLength(0);
    for (const u of [...nuevo.querySelectorAll("url")].slice(habia.length)) {
      const ruta = new URL(u.querySelector("loc")?.textContent ?? "").pathname.replace(/^\/en/, "");
      expect([...u.getElementsByTagName("xhtml:link")].map((l) => [l.getAttribute("hreflang"), l.getAttribute("href")])).toEqual([
        ["es", `https://tinkazo.app${ruta}`],
        ["en", `https://tinkazo.app/en${ruta}`],
        ["x-default", `https://tinkazo.app${ruta}`],
      ]);
      // La lista cambia cuando cambia una entrada.
      expect(u.querySelector("lastmod")?.textContent).toBe("2027-01-15");
    }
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
