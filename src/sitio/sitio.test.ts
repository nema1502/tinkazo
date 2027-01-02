// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contraste, numero } from "../ayuda-de-pruebas-color";
import { separaElPelo } from "../ayuda-de-pruebas-figura";
import { AIRE_DEL_LUGAR } from "../personajes/tonos";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { conElEnlaceAlBlog, conLasGuias, leerElBlog, PAGINAS_CON_GUIAS } from "../blog/en-el-build";
import { CLAVE_DE_LA_CUENTA, conLaCuentaDelPremio } from "../cuenta-en-terminos";
import { conElPermisoEnLaPagina } from "../permiso-en-terminos";
import { TEXTOS_COSTOS } from "../costos-textos";
import { T } from "../i18n";
import { conVersion, laHojaPrimero, paginaDeSiempre, paginaNueva, PAGINAS, sinComentarios } from "./en-el-build";
import { archivoDeQuienLevanta, GRUPO } from "./muestras";
import { deVinilo } from "./piezas";
import { conElEntorno, problemasDelSitioNuevo, problemasDeLasTres, sitioNuevoEnElArmado, type Entorno } from "./prendido";
import { PT, textosPt } from "../idiomas/pt";
import { comoSeLeen, sinFlecha, TEXTOS_SITIO } from "./textos";
import { TEXTOS_SITIO_PT } from "./textos-pt";

/**
 * El sitio nuevo se mira armado, como lo lee un buscador o alguien sin JavaScript: qué conserva de la página de hoy, que traiga todo su
 * texto escrito y que no quede nada a medio llenar.
 */
/** La mesa de la música no lleva menú ni pie: nada lleva a ella. Se mira aparte, en `puertas.test.ts`. */
const ARCHIVOS = ["index.html", ...Object.keys(PAGINAS).filter((p) => p !== "escucha.html")];
const APAGADO: Entorno = { VITE_SITIO_NUEVO: "1" };
const PRENDIDO: Entorno = {
  ...APAGADO, VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COMISION_CUENTA: cuentaDePrueba(2), VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_COSTOS.es, ...TEXTOS_SITIO.es }, en: Record<string, unknown> = { ...T.en, ...TEXTOS_COSTOS.en, ...TEXTOS_SITIO.en };
const deHoy = (archivo: string): string => readFileSync(resolve(archivo === "404.html" ? "public/404.html" : archivo), "utf8");
const nueva = (archivo: string, env: Entorno = APAGADO): string => {
  const html = paginaNueva(archivo, deHoy(archivo), env, es);
  if (html === null) throw new Error(`${archivo} no tiene su cara nueva`);
  return html;
};
const leer = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const fotos = (raiz: Element): string[] => [...raiz.querySelectorAll("img, source")].flatMap((x) => [
  x.getAttribute("src") ?? "",
  ...(x.getAttribute("srcset") ?? "").split(",").map((una) => una.trim().split(/\s/)[0] ?? ""),
]);
const palabras = (doc: ParentNode): string[] => {
  const copia = (doc as Element).cloneNode(true) as Element;
  copia.querySelectorAll("script, style, svg, template").forEach((x) => x.remove());
  return (copia.textContent ?? "").replace(/\s+/g, " ").trim().split(" ");
};
const metas = (doc: Document): string[] =>
  [...doc.head.querySelectorAll("title, meta, link:not([rel=stylesheet]), script[type='application/ld+json']")].map((x) => x.outerHTML);

describe("los premios de la portada", () => {
  it("ninguno se pide al abrir: la página comparte su HTML con la herramienta, y muchos están abajo o escondidos", () => {
    const zona = leer(nueva("index.html")).querySelector(".s-portada") as Element, imagenes = [...zona.querySelectorAll("image:not([data-llama])")];
    expect(imagenes.length).toBeGreaterThan(15);
    for (const i of imagenes) expect([i.getAttribute("href"), /^[a-z0-9-]+\.webp\?v=\w+$/.test(i.getAttribute("data-dibujo") ?? i.getAttribute("data-icono") ?? "")]).toEqual([null, true]);
    // Cada uno tiene debajo su silueta y arriba la caja que se mira para traerlo.
    for (const i of imagenes) expect(i.closest(".s-premio, .s-lleva, .s-icono")?.querySelector(".pv-silueta")).not.toBeNull();
  });
});

describe("las guías del blog", () => {
  it.each(Object.keys(PAGINAS_CON_GUIAS))("%s las muestra antes de su última pantalla, con la página armada de verdad", (pagina) => {
    const [una] = leerElBlog(process.cwd()).filter((e) => e.ruta === "luma");
    if (!una) throw new Error("falta la guía de Luma");
    const doc = leer(conLasGuias(nueva(`${pagina}.html`), pagina, [{ ...una, desde: [pagina] }])), guias = doc.querySelectorAll(".s-guias");
    expect(guias).toHaveLength(1);
    expect(guias[0]?.querySelectorAll('a[href="/blog/luma"], a[href="/en/blog/luma"]')).toHaveLength(2);
    // En la portada va adentro de su parte: la herramienta comparte la página y no las muestra.
    if (pagina === "index") expect([guias[0]?.closest(".s-portada") !== null, guias[0]?.nextElementSibling?.classList.contains("s-cierre")]).toEqual([true, true]);
  });

  it("su hoja la bajan las páginas que las muestran, y ninguna otra", () => {
    const suya = "/src/sitio/guias.css";
    const laBaja = (archivo: string): boolean => [...leer(nueva(archivo)).querySelectorAll('link[rel="stylesheet"]')]
      .map((l) => l.getAttribute("href") ?? "")
      .some((h) => h === suya || (h.startsWith("/src/sitio/") && readFileSync(resolve(h.slice(1)), "utf8").includes('@import "./guias.css";')));
    expect(ARCHIVOS.filter(laBaja).sort()).toEqual(Object.keys(PAGINAS_CON_GUIAS).map((p) => `${p}.html`).sort());
    expect(readFileSync(resolve("src/sitio/piezas.css"), "utf8")).not.toContain("s-guias");
  });
});

describe.each(ARCHIVOS)("%s", (archivo) => {
  const doc = leer(nueva(archivo)), hoy = leer(deHoy(archivo));

  it("conserva la cabeza entera: título, descripción, canónica, idiomas y datos para los buscadores", () => {
    expect(metas(doc)).toEqual(metas(hoy));
    // Lo que no se muestra en un buscador sigue sin mostrarse.
    expect(doc.head.querySelector('meta[name="robots"][content*="noindex"]') !== null).toBe(hoy.head.querySelector('meta[name="robots"][content*="noindex"]') !== null);
    expect(doc.documentElement.lang).toBe("es");
  });

  it("tiene un solo titular, entero y sin letras sueltas", () => {
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector("h1")?.children.length).toBe(0);
    expect(doc.querySelector("h1")?.textContent?.trim().length).toBeGreaterThan(5);
  });

  it("todo su texto está escrito en el HTML y es el del diccionario, en los dos idiomas", () => {
    const zona = archivo === "index.html" ? doc.querySelectorAll(".s-portada [data-i], .s-portada [data-i-html], .s-cab [data-i], .s-pie [data-i]") : doc.querySelectorAll("[data-i], [data-i-html]");
    expect(zona.length).toBeGreaterThan(18);
    const mal: string[] = [];
    const plano = (v: unknown): string => (leer(String(v)).body.textContent ?? "").replace(/\s+/g, " ").trim();
    for (const el of zona) {
      const k = el.getAttribute("data-i") ?? el.getAttribute("data-i-html") ?? "";
      if (typeof es[k] !== "string" || typeof en[k] !== "string") mal.push(`${k} no está en los dos idiomas`);
      // Lo que venía escrito en la página de hoy puede traer renglones de más, y nada más que eso.
      else if (!hoy.querySelector(`[data-i="${k}"], [data-i-html="${k}"]`) && plano(el.innerHTML) !== plano(es[k])) mal.push(`${k}: ${plano(el.innerHTML)}`);
    }
    expect(mal).toEqual([]);
  });

  it.each([["apagado", APAGADO], ["prendido", PRENDIDO]] as const)("no deja ningún texto a medio llenar con el cobro %s", (_, env) => {
    const armada = leer(nueva(archivo, env));
    armada.querySelectorAll("script, template").forEach((x) => x.remove());
    const zona = archivo === "index.html" ? armada.querySelector(".s-portada") : armada.body;
    expect(zona?.textContent).not.toMatch(/\{[a-z]+\}|undefined|\[object/);
  });

  it("ningún botón ni texto termina en una flecha", () => {
    const zona = archivo === "index.html" ? doc.querySelector(".s-portada") : doc.body;
    expect((zona?.textContent ?? "").match(/.{0,30}[\u2190-\u2199]/gu)).toBeNull();
  });

  it("Soy una empresa está en la cabecera de todas las páginas, con su dibujo, y en el pie de las mismas que hoy", () => {
    expect(doc.querySelectorAll('footer a[href="/crear-campana.html"]').length).toBe(hoy.querySelectorAll('footer a[href="/crear-campana.html"]').length);
    // Una mesa de trabajo suelta no tiene menú.
    if (!doc.querySelector("header .mas-lista")) return;
    const enMas = [...doc.querySelectorAll('header .mas-lista a[href="/crear-campana.html"]')], enLaFila = [...doc.querySelectorAll('header a.s-soy[href="/crear-campana.html"]')];
    // Quien llega por un enlace a anotarse o a comprobar la tiene en Más: a la vista, alguien se iría de lo suyo sin querer.
    const desdeUnEnlace = /^sitio s-(?:comprobar|evento|equipos|confirmar|escucha)\b/.test(doc.body.className);
    expect([enMas.length, enLaFila.length]).toEqual([1, desdeUnEnlace ? 0 : 1]);
    for (const a of [...enMas, ...enLaFila]) {
      expect(a.textContent?.trim()).toBe(es.sSoyEmpresa);
      expect(a.hasAttribute("data-campana-enlace")).toBe(true);
      // Adentro de Crear campaña sigue ahí, y dice que es la página de ahora.
      expect(a.getAttribute("aria-current")).toBe(archivo === "crear-campana.html" ? "page" : null);
    }
    // La página dice si las campañas están abiertas: sin eso se vería siempre.
    expect(doc.documentElement.hasAttribute("data-campanas")).toBe(true);
  });

  it("el pie dice cómo escribirnos, a la vista y justo después de Términos, y lleva a las redes en Más páginas", () => {
    const correo = doc.querySelector('.s-pie a[href="mailto:hola@tinkazo.app?subject=Hola%20Tinkazo"]');
    expect(correo?.textContent).toBe("Escribinos: hola@tinkazo.app");
    expect(correo?.parentElement?.className).toBe("pies pies-corto");
    expect(correo?.previousElementSibling?.getAttribute("href")).toBe("/terminos.html");
    expect([...doc.querySelectorAll(".s-pie .pies-lista a")].slice(-3).map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["https://www.instagram.com/tinkazo.app/", "Instagram"], ["https://www.linkedin.com/company/tinkazo", "LinkedIn"], ["https://x.com/tinkazoapp", "X"],
    ]);
  });

  it("el menú y el pie llevan a todas las páginas públicas", () => {
    const mapa = [...readFileSync(resolve("public/sitemap.xml"), "utf8").matchAll(/<loc>https:\/\/tinkazo\.app\/([^<]*)<\/loc>/g)].map((m) => `/${m[1] ?? ""}`).filter((r) => r !== "/" && !r.startsWith("/blog"));
    const enlaces = new Set([...doc.querySelectorAll(".s-cab a, .s-pie a")].map((a) => a.getAttribute("href")));
    expect(mapa.filter((r) => !enlaces.has(r))).toEqual([]);
  });

  it("el idioma se elige con el botón de siempre, uno solo y en su lugar", () => {
    const botones = doc.querySelectorAll(".s-cab .langs button"), boton = botones[0];
    expect(botones).toHaveLength(1);
    expect([boton?.id, boton?.getAttribute("aria-haspopup"), boton?.getAttribute("aria-expanded"), boton?.getAttribute("data-i-aria"), boton?.textContent]).toEqual(["l-btn", "menu", "false", "langBtn", "es"]);
    expect(boton?.getAttribute("aria-label")).toBe(es.langBtn);
  });

  it("lleva al blog a la vista en el pie, en los dos idiomas, y el armado le puede sumar el enlace en Más", () => {
    // En lo que se abre desde un enlace no va, y el armado lo reconoce por su clase.
    expect(/<body class="sitio s-(?:comprobar|evento|equipos|confirmar|escucha)\b/.test(nueva(archivo))).toBe(["verificar.html", "evento.html", "c.html", "n.html", "equipos.html", "confirmar.html"].includes(archivo));
    const con = leer(conElEnlaceAlBlog(nueva(archivo)));
    // Quien llegó por un enlace a anotarse o a comprobar no tiene por dónde irse al blog sin querer.
    if (["verificar.html", "evento.html", "c.html", "n.html", "equipos.html", "confirmar.html"].includes(archivo)) {
      expect([...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((r) => /^(?:\/en)?\/blog(?:\/|$)/.test(r ?? ""))).toEqual([]);
      return;
    }
    for (const [href, l] of [["/blog", "es"], ["/en/blog", "en"]] as const) {
      const suyos = [...con.querySelectorAll(`header a[href="${href}"], footer a[href="${href}"]`)];
      expect(suyos.map((a) => a.parentElement?.className), href).toEqual(["mas-lista", "pies pies-corto"]);
      expect(suyos.every((a) => a.getAttribute("hreflang") === l && a.textContent === "Blog"), href).toBe(true);
    }
  });

  it("cada persona de un grupo tiene su dibujo en la página", () => {
    for (const uno of doc.querySelectorAll<HTMLElement>(".s-gente .s-p")) expect(Number(uno.style.getPropertyValue("--k")), uno.outerHTML).toBeLessThan(GRUPO.length);
  });

  it("no repite ningún id y cada foto dice su tamaño", () => {
    const ids = [...doc.querySelectorAll("[id]")].map((x) => x.id);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    for (const img of doc.querySelectorAll(archivo === "index.html" ? ".s-portada img" : "main img")) expect(img.hasAttribute("width") && img.hasAttribute("height") && img.hasAttribute("alt"), img.outerHTML).toBe(true);
    // Cada foto de un mundo existe con ese nombre, de noche y de día, y ninguna pesa de más.
    const mundos = fotos(archivo === "index.html" ? (doc.querySelector(".s-portada") as Element) : doc.body).filter((x) => x.startsWith("/mundos/"));
    for (const foto of mundos) expect(statSync(resolve(`src/sitio${foto}`)).size, foto).toBeLessThan(/-(?:nitida|grande|largada)/.test(foto) ? 128_000 : 52_000);
    // Lo primero que se ve es una foto del HTML y no algo que ponga el código. En el comprobante no hay foto: se dibuja lo comprobado.
    if (archivo !== "verificar.html") expect(doc.querySelectorAll('main img[fetchpriority="high"]').length).toBeGreaterThanOrEqual(1);
  });
});

describe("Soy una empresa, debajo de la tecla de la portada", () => {
  it("se ve sin cuenta y también con la sesión abierta", () => {
    const reglas = ["src/styles.css", "src/sitio/portada.css"].flatMap((f) => readFileSync(f, "utf8").split("\n")).filter((r) => /hero-empresa|s-soy-hero|hero-ctas/.test(r) && /\{[^{}]*\}\s*$/.test(r));
    // La página de prueba aplica las reglas en su orden, sin mirar cuál es más precisa: se las ordena antes.
    const precisa = (r: string): number => (r.split("{")[0] ?? "").split(/(?=[.[])|\s+/).reduce((n, x) => n + (/^[.[]/.test(x) ? 10 : /^[a-z]/.test(x) ? 1 : 0), 0);
    reglas.sort((a, b) => precisa(a) - precisa(b));
    const hoja = document.createElement("style"), portada = leer(nueva("index.html")).querySelector(".s-portada") as Element;
    hoja.textContent = reglas.join("\n");
    document.head.append(hoja);
    document.body.replaceChildren(document.importNode(portada, true));
    const seVe = (s: string): boolean => {
      for (let e = document.querySelector(s); e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).display === "none") return false;
      return document.querySelector(s) !== null;
    };
    const vistas = (["no", "si"] as const).map((sesion) => {
      document.body.dataset.sesion = sesion;
      return seVe(".s-soy-hero");
    });
    delete document.body.dataset.sesion;
    document.body.replaceChildren();
    hoja.remove();
    expect(vistas).toEqual([true, true]);
  });
});

describe("la portada lleva a cada página", () => {
  const doc = leer(nueva("index.html")), van = (de: string): (string | null)[][] => [...doc.querySelectorAll(`.s-portada ${de}`)].map((a) => [a.getAttribute("data-i"), a.getAttribute("href"), a.getAttribute("hreflang")]);

  it("en la primera pantalla hay una sola tecla, Entrar, y al lado solo Soy una empresa: lo demás tapa las llamas", () => {
    expect(van(".s-hero .hero-empresa a")).toEqual([[null, "/crear-campana.html", null]]);
    expect(doc.querySelectorAll(".s-hero .s-tecla")).toHaveLength(1);
  });

  it("cada tarjeta es un solo enlace con su nombre, y la que va a una guía lleva las dos direcciones", () => {
    expect(van(".s-para li a")).toEqual([
      ["uso1t", "/sorteo-para-meetup.html", null], ["uso2t", "/sorteo-en-clase.html", null],
      ["uso3t", "/blog/sorteo-en-una-fiesta", "es"], ["uso3t", "/en/blog/door-prize-drawing", "en"], ["uso4t", "/sorteo-para-eventos.html", null],
    ]);
    for (const a of doc.querySelectorAll(".s-para li a")) expect([a.parentElement?.tagName, a.textContent]).toEqual(["H3", es[a.getAttribute("data-i") ?? ""]]);
  });

  it("debajo de los juegos están la ruleta y la carrera con el nombre con que se las busca", () => {
    expect(van("#juegos .s-juegos + .s-botones a")).toEqual([["navRuleta", "/ruleta-de-nombres.html", null], ["sCarreraNombres", "/blog/carrera-con-nombres", "es"], ["sCarreraNombres", "/en/blog/llama-race-name-picker", "en"]]);
  });

  it("de una guía se ve la dirección del idioma en que se lee, y en portugués la española", () => {
    const hoja = document.createElement("style"), regla = readFileSync("src/sitio/guias.css", "utf8").split("\n").filter((r) => r.includes("a[hreflang="));
    expect(regla).toHaveLength(1);
    hoja.textContent = regla.join("");
    document.head.append(hoja);
    document.body.replaceChildren(document.importNode(doc.querySelector(".s-portada") as Element, true));
    const antes = document.documentElement.lang, seVen = (l: string): (string | null)[] => {
      document.documentElement.lang = l;
      return [...document.querySelectorAll(".s-para li a, .s-mundos .s-botones a")].filter((a) => getComputedStyle(a).display !== "none").map((a) => a.getAttribute("hreflang")).filter(Boolean);
    };
    const vistas = ["es", "en", "pt-BR"].map(seVen);
    document.documentElement.lang = antes;
    document.body.replaceChildren();
    hoja.remove();
    expect(vistas).toEqual([["es", "es"], ["en", "en"], ["es", "es"]]);
  });

  it("las guías a las que lleva existen, con ese nombre en cada idioma", () => {
    const guias = leerElBlog(process.cwd()).flatMap((e) => [`/blog/${e.rutas.es}`, `/en/blog/${e.rutas.en}`]);
    for (const a of doc.querySelectorAll(".s-portada a[hreflang]")) expect(guias).toContain(a.getAttribute("href"));
  });

  it("la primera pregunta es qué es Tinkazo, y es la única que nace abierta", () => {
    const todas = [...doc.querySelectorAll<HTMLDetailsElement>(".s-preguntas details")];
    expect(todas.map((d) => d.open)).toEqual([true, false, false, false, false, false]);
    expect(todas[0]?.querySelector("summary")?.getAttribute("data-i")).toBe("sQueEsQ");
  });

  it("gratis se dice siempre con quién: participar", () => {
    for (const l of ["es", "en"] as const) expect(String(TEXTOS_SITIO[l].sFinB)).toMatch(l === "es" ? /participar es gratis\.$/ : /free to enter\.$/);
    expect(doc.querySelector(".s-cierre .s-bajada")?.textContent).toBe(es.sFinB);
  });

  // Una frase para los buscadores y un botón de más llegaron a tapar las llamas (docs/ux.md, principio 11). Si falla, se acorta: el tope no se sube.
  it("la primera pantalla se lee en 25 palabras o menos, en los tres idiomas, y con dos botones", () => {
    const hero = doc.querySelector(".s-hero") as Element;
    const claves = [...hero.querySelectorAll("[data-i]")].filter((x) => !x.closest(".hero-terminos, [aria-hidden=true]")).map((x) => x.getAttribute("data-i") ?? "");
    expect(claves).toEqual(expect.arrayContaining(["sH1", "sBajada", "sSoyEmpresa"]));
    for (const [idioma, textos] of [["es", es], ["en", en], ["pt", { ...en, ...PT, ...TEXTOS_SITIO_PT }]] as const) {
      const palabras = claves.map((c) => String((textos as Record<string, unknown>)[c] ?? "")).join(" ").split(/\s+/).filter(Boolean);
      expect(palabras.length, `${idioma}: ${palabras.join(" ")}`).toBeLessThanOrEqual(25);
    }
    expect([...hero.querySelectorAll("a, button")].filter((x) => !x.closest(".hero-terminos, .s-stellar"))).toHaveLength(2);
    expect(hero.querySelector(".s-bajada")?.textContent).toBe(es.sBajada);
  });

  it("los datos de la organización dicen de dónde es y cómo escribirle", () => {
    const { "@graph": partes } = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "") as { "@graph": Record<string, unknown>[] };
    expect(partes.find((p) => p["@type"] === "Organization")).toMatchObject({ email: "hola@tinkazo.app", address: { "@type": "PostalAddress", addressLocality: "Santa Cruz de la Sierra", addressCountry: "BO" } });
  });
});

describe("la palabra del logo en un celular", () => {
  it("con el puestito en la fila ceden los bordes, el globo y la flecha, sin dejar un botón vacío en Mis sorteos", () => {
    // Medido en un navegador de 320 a 768 px, en los dos idiomas y con la cuenta puesta: la palabra entra desde 375.
    const hoja = readFileSync("src/sitio/marco.css", "utf8"), desde = hoja.indexOf("@media (min-width: 290px) and (max-width: 529px)"), angosta = hoja.slice(desde, hoja.indexOf("\n}", desde));
    expect(desde).toBeGreaterThan(0);
    expect(angosta.match(/\.bar:has\(\.s-soy\)/g)).toHaveLength(4);
    expect(angosta).toMatch(/\.langs button::before \{ width: 0;/);
    expect(angosta).toMatch(/\.mas-btn::after \{[^}]*border-width: 0;/);
    expect(angosta).not.toContain("display: none");
  });
});

describe("lo que no se pierde", () => {
  it("la portada nueva no lleva el video con la llama de cuadritos, ni un hueco ni un título suelto", () => {
    const portada = leer(nueva("index.html")).querySelector(".s-portada") as Element;
    expect(portada.querySelector("video, track, figure, figcaption")).toBeNull();
    expect(portada.innerHTML).not.toMatch(/llamita|confVideo/);
    // Los botones van justo después del texto.
    expect(portada.querySelector("#confiar .s-largo + .s-botones")).not.toBeNull();
  });
  it("la portada dice por lo menos quinientas palabras y precios doscientas cincuenta, sin JavaScript", () => {
    expect(palabras(leer(nueva("index.html")).querySelector(".s-portada") as Element).length).toBeGreaterThan(500);
    expect(palabras(leer(nueva("precios.html", PRENDIDO)).querySelector("main") as Element).length).toBeGreaterThan(250);
  });

  it("la portada conserva sus anclas, los ocho juegos con su nombre y todo lo que la herramienta busca", () => {
    const doc = leer(nueva("index.html")), hoy = leer(deHoy("index.html"));
    for (const id of ["juegos", "confiar", "para-quien", "preguntas"]) expect(doc.querySelector(`.s-portada #${id}`), id).not.toBeNull();
    for (const marca of ["#toque-aviso", "[data-cta-entrar]", "[data-entrar-ensayo]", "[data-entrar-stand]", ".hero-ctas", ".hero-terminos", 'a[href="/crear-campana.html"][data-campana-enlace]']) {
      expect(doc.querySelector(marca), marca).not.toBeNull();
    }
    const demos = (d: Document): string[] => [...d.querySelectorAll('#juegos a[href^="/?demo="]')].map((a) => a.getAttribute("href") ?? "").sort();
    expect(demos(doc)).toEqual(demos(hoy));
    // De la herramienta no cambia nada: es la misma página.
    const app = (d: Document): string[] => [...d.querySelectorAll("main > .app-only, main ~ .siguiente, #stadium")].map((x) => x.outerHTML);
    expect(app(doc)).toEqual(app(leer(sinComentarios(deHoy("index.html")))));
    expect(app(doc).length).toBeGreaterThan(8);
  });

  it.each(["verificar.html", "evento.html", "c.html", "n.html"])("%s conserva cada lugar donde escribe la comprobación", (archivo) => {
    const ids = [...leer(deHoy(archivo)).querySelectorAll("main [id]")].map((x) => x.id), doc = leer(nueva(archivo));
    expect(ids.length).toBeGreaterThan(5);
    expect(ids.filter((id) => !doc.getElementById(id))).toEqual([]);
  });

  it("lo que se abre desde un enlace conserva cada texto de hoy, salvo lo que la página nueva ya dice de otra forma", () => {
    // Compartir dice Mandar, y volver a sortear, Sortear con Tinkazo.
    const REDICHO = ["evCompartir", "vCompartir", "vBack"];
    const claves = (d: Document): string[] => [...d.querySelectorAll("main [data-i], main [data-i-html]")].map((x) => x.getAttribute("data-i") ?? x.getAttribute("data-i-html") ?? "");
    for (const archivo of ["verificar.html", "evento.html", "c.html", "n.html"]) {
      const ahora = claves(leer(nueva(archivo)));
      expect(claves(leer(deHoy(archivo))).filter((k) => !ahora.includes(k) && !REDICHO.includes(k)), archivo).toEqual([]);
    }
  });

  it("los términos no cambian ni una palabra, con el cobro prendido y sin él", () => {
    for (const env of [APAGADO, PRENDIDO, { ...PRENDIDO, VITE_CUENTA_DEL_PREMIO: "1", VITE_PERMISO: "1" }]) {
      const hoy = leer(conElPermisoEnLaPagina(env, conLaCuentaDelPremio(env, deHoy("terminos.html")))).querySelector("main") as Element, ahora = leer(nueva("terminos.html", env)).querySelector("main") as Element;
      const de = (raiz: Element, k: string): string => (raiz.querySelector(`[data-i="${k}"], [data-i-html="${k}"]`)?.textContent ?? "").replace(/\s+/g, " ").trim();
      const claves = [...hoy.querySelectorAll("[data-i], [data-i-html]")].map((x) => x.getAttribute("data-i") ?? x.getAttribute("data-i-html") ?? "");
      expect(claves.length).toBeGreaterThan(30);
      expect(claves.filter((k) => sinFlecha(de(hoy, k)) !== de(ahora, k))).toEqual([]);
      // Y siguen en el mismo orden, sin nada en el medio.
      const orden = [...ahora.querySelectorAll("[data-i], [data-i-html]")].map((x) => x.getAttribute("data-i") ?? x.getAttribute("data-i-html") ?? "").filter((k) => claves.includes(k));
      expect(orden).toEqual(claves);
    }
  });

  it("los términos viajan sin la sangría del archivo, y las demás páginas quedan como estaban", () => {
    const cuerpo = (archivo: string): string => nueva(archivo).slice(nueva(archivo).indexOf("<body"));
    expect(cuerpo("terminos.html")).not.toMatch(/\n +/);
    expect(cuerpo("terminos.html")).toContain("\n<h3");
    expect(cuerpo("como-funciona.html")).toMatch(/\n +</);
  });

  it("los términos cuentan lo de la cuenta de quien gana solo si está prendido, igual que hoy", () => {
    const lleva = (env: Entorno): boolean => leer(nueva("terminos.html", env)).querySelector(`[data-i="${CLAVE_DE_LA_CUENTA}"]`) !== null;
    expect([lleva(APAGADO), lleva(PRENDIDO), lleva({ ...APAGADO, VITE_CUENTA_DEL_PREMIO: "1" })]).toEqual([false, false, true]);
  });

  it("los términos cuentan lo del permiso para todo el evento solo si está prendido", () => {
    const dice = (env: Entorno): boolean => leer(nueva("terminos.html", env)).querySelector('[data-i="tmLlaveSesion"]')?.textContent?.includes("hasta 12 horas sin volver a confirmar") === true;
    expect([dice(APAGADO), dice(PRENDIDO), dice({ ...PRENDIDO, VITE_PERMISO: "1" })]).toEqual([false, false, true]);
  });

  it("los precios van escritos con sus números, y lo que no se cobra no viaja", () => {
    const con = leer(nueva("precios.html", PRENDIDO)), sin = leer(nueva("precios.html"));
    expect(con.querySelectorAll(".s-podio")).toHaveLength(3);
    expect(con.querySelector("main")?.textContent).toMatch(/US\$ 8,25[\s\S]*0,50 dólares digitales/);
    expect(sin.querySelectorAll(".s-podio")).toHaveLength(2);
    expect(sin.querySelector("[data-comision], [data-retiro], template")).toBeNull();
  });
});

describe("la gente se separa del fondo", () => {
  const css = readFileSync(resolve("src/sitio/piezas.css"), "utf8");
  /** Los colores de cada tema: el de día, el de noche del aparato y el de noche elegido. */
  const temas = [...css.matchAll(/:root[^{]*\{([^}]*--s-aire-fig:[^}]*)\}/g)].map((m) => new Map([...(m[1] ?? "").matchAll(/(--s-[a-z-]+): (#[0-9a-f]{6})/g)].map((v) => [v[1], numero(v[2])])));
  const PANELES = ["--s-panel", "--s-boton"], hexa = (c = 0): string => `#${c.toString(16).padStart(6, "0")}`;

  it("el pelo de cada quien se ve sobre los paneles de cada tema", () => {
    expect(temas).toHaveLength(3);
    for (const t of temas) for (const panel of PANELES) expect(separaElPelo(hexa(t.get(panel))), panel).toBeGreaterThanOrEqual(2.9);
  });

  it("las filas de atrás se pierden en el aire de cada tema, el mismo que en la herramienta, en la foto y en el video", () => {
    const aires = [...css.matchAll(/:root[^{]*\{[^}]*--s-aire-fig: (#[0-9a-f]{6})/g)].map((m) => m[1]);
    expect(aires).toEqual([AIRE_DEL_LUGAR.dia, AIRE_DEL_LUGAR.noche, AIRE_DEL_LUGAR.noche]);
    expect(/\.s-fila \{ (--fig[^}]*)\}/.exec(css)?.[1]).toContain("--fig-aire: var(--s-aire-fig)");
    // El aire de día es claro y el de noche, oscuro: nadie se ensucia contra un fondo claro.
    for (const [i, t] of temas.entries()) expect(contraste(numero(aires[i]), t.get("--s-panel") as number)).toBeLessThan(2);
  });

  it("a quien se busca y se encuentra también se le ve el pelo, que va sobre un renglón del color de la letra", () => {
    const hoja = (f: string): string => readFileSync(resolve("src/sitio", f), "utf8"), renglon = /\.names i\.match \{([^}]*)\}/.exec(hoja("comprobar.css"))?.[1] ?? "";
    const de = (que: string): string | undefined => new RegExp(`(?:^|\\s)${que}: var\\((--[a-z-]+)\\)`).exec(renglon)?.[1];
    const colores = [...hoja("base.css").matchAll(/:root[^{]*\{([^}]*--paper:[^}]*)\}/g)].map((m) => new Map([...(m[1] ?? "").matchAll(/(--[a-z0-9-]+): (#[0-9a-f]{6})/g)].map((v) => [v[1], numero(v[2])])));
    expect(colores).toHaveLength(3);
    colores.forEach((c, i) => expect(separaElPelo(hexa(c.get(de("background")))), `tema ${i}`).toBeGreaterThanOrEqual(3));
  });
});

describe("las fotos de las tarjetas", () => {
  it.each(["index.html", "juegos.html"])("%s: ofrece los dos tamaños por tema y conserva la prioridad", (archivo) => {
    const portada = archivo === "index.html";
    const tarjetas = [...leer(nueva(archivo)).querySelectorAll(portada ? ".s-juegos a" : ".juego .s-foto")];
    expect(tarjetas).toHaveLength(8);
    let peso = 0;
    for (const [i, tarjeta] of tarjetas.entries()) {
      const id = tarjeta.getAttribute("href")?.split("?demo=")[1];
      const img = tarjeta.querySelector("img");
      expect(img?.getAttribute("src")).toBe(`/mundos/${id}.webp`);
      expect(img?.hasAttribute("srcset")).toBe(false);
      expect(img?.getAttribute("fetchpriority")).toBe(!portada && i === 0 ? "high" : null);
      expect(img?.getAttribute("loading")).toBe(!portada && i === 0 ? null : "lazy");
      const fuentes = [...tarjeta.querySelectorAll("source")];
      expect(fuentes.map((s) => s.media)).toEqual(["(prefers-color-scheme: light)", ""]);
      for (const [j, fuente] of fuentes.entries()) {
        const tema = j === 0 ? "-light" : "";
        expect(fuente.srcset).toBe(`/mundos/${id}${tema}.webp 800w, /mundos/${id}-chica${tema}.webp 400w`);
        expect(fuente.sizes).toContain(portada ? "calc(50vw - 24px)" : "calc(100vw - 36px)");
      }
      peso += statSync(resolve(`src/sitio/mundos/${id}-chica-light.webp`)).size;
    }
    if (portada) expect(peso).toBeLessThan(110_000);
  });

  it("si cambia solo una chica, solo cambia su dirección", () => {
    const html = '<source srcset="/mundos/race.webp 800w, /mundos/race-chica.webp 400w">';
    expect(conVersion(html, (ruta) => ruta === "mundos/race-chica.webp" ? "b" : "a"))
      .toBe('<source srcset="/mundos/race.webp?v=a 800w, /mundos/race-chica.webp?v=b 400w">');
  });
});

describe("lo que pesa la portada", () => {
  it("quienes levantan algo van en su imagen, que baja al acercarse y dice su tamaño", () => {
    const imgs = [...leer(nueva("index.html")).querySelectorAll<HTMLImageElement>('img[src^="/gente/"]')];
    expect(new Set(imgs.map((i) => i.getAttribute("src")))).toEqual(new Set(["Nora Flores", "Rosa Poma"].map(archivoDeQuienLevanta)));
    expect(imgs.every((i) => i.getAttribute("loading") === "lazy" && i.width > 0 && i.height > 0 && i.alt === "")).toBe(true);
  });

  it("los comentarios del archivo no viajan, y uno sin cerrar frena el armado", () => {
    expect(nueva("index.html")).not.toContain("<!--");
    expect(sinComentarios("<p>a</p>\n<!-- uno --><p>b</p><!-- dos\nmás -->")).toBe("<p>a</p><p>b</p>");
    expect(() => sinComentarios("<p>a</p><!-- uno")).toThrow("no se cierra");
  });
});

describe("cómo se prende", () => {
  it("solo con un 1, y otro valor frena el armado", () => {
    expect([undefined, "", "0", "1"].map((v) => sitioNuevoEnElArmado({ VITE_SITIO_NUEVO: v }))).toEqual([false, false, false, true]);
    expect([undefined, "", "0", "1"].flatMap((v) => problemasDelSitioNuevo({ VITE_SITIO_NUEVO: v }))).toEqual([]);
    expect(problemasDelSitioNuevo({ VITE_SITIO_NUEVO: "si" })).toHaveLength(1);
    expect([undefined, "", "0", "1"].flatMap((v) => problemasDelSitioNuevo({ VITE_MUNDO: v }))).toEqual([]);
    expect(problemasDelSitioNuevo({ VITE_MUNDO: "true" })).toEqual(["VITE_MUNDO va en 1 o en 0."]);
  });

  it("en producción las tres variables van juntas o no va ninguna, y fuera de ahí cada una se mira sola", () => {
    const VERCEL_ENV = "production", una = { VITE_ANOTARSE_NUEVO: "1" }, tres = { ...una, VITE_SITIO_NUEVO: "1", VITE_MUNDO: "1" };
    for (const env of [{}, { VITE_SITIO_NUEVO: "0", VITE_MUNDO: "" }, tres]) expect(problemasDeLasTres({ ...env, VERCEL_ENV })).toEqual([]);
    expect(problemasDeLasTres({ ...una, VERCEL_ENV })[0]).toContain("Falta poner en 1: VITE_SITIO_NUEVO, VITE_MUNDO.");
    expect(problemasDeLasTres({ ...tres, VITE_MUNDO: "0", VERCEL_ENV })).toHaveLength(1);
    for (const env of [una, { ...una, VERCEL_ENV: "preview" }]) expect(problemasDeLasTres(env)).toEqual([]);
  });

  it("una página sin su cara nueva pide la hoja que antes venía con el código, y es lo único que le cambia", () => {
    const html = deHoy("lista.html"), igual = paginaDeSiempre(html);
    expect(paginaNueva("lista.html", html, APAGADO, es)).toBeNull();
    expect(igual.replace('<link rel="stylesheet" href="/src/styles.css" />\n', "")).toBe(html);
    expect(igual).not.toBe(html);
  });

  it("solo recibe la hoja de la herramienta la página que ya la traía con su código", () => {
    /** Si el código de una página llega a `src/pagina.ts`, que es quien la trae. */
    const llega = (entrada: string): boolean => {
      const vistos = new Set<string>(), faltan = [entrada];
      for (let f = faltan.pop(); f; f = faltan.pop()) {
        if (vistos.has(f)) continue;
        vistos.add(f);
        for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?"(\.{1,2}\/[^"]+)"/gm)) {
          const suyo = resolve(dirname(f), `${m[1] ?? ""}.ts`);
          if (existsSync(suyo)) faltan.push(suyo);
        }
      }
      return vistos.has(resolve("src/pagina.ts"));
    };
    const siguen = readdirSync(resolve(".")).filter((f) => f.endsWith(".html") && !(f in PAGINAS) && f !== "index.html");
    expect(siguen).toEqual(expect.arrayContaining(["lista.html", "participar.html"]));
    const conHoja = siguen.filter((f) => paginaDeSiempre(deHoy(f), f) !== deHoy(f));
    const laTraian = siguen.filter((f) => [...leer(deHoy(f)).querySelectorAll("script[src]")].some((s) => llega(resolve(`.${s.getAttribute("src") ?? ""}`))));
    expect(conHoja).toEqual(laTraian);
    expect(conHoja).not.toContain("escucha.html");
  });

  it("en una página de siempre la hoja de la herramienta va primero, así la propia la sigue corrigiendo", () => {
    const hoja = (n: string): string => `<link rel="stylesheet" crossorigin href="/assets/${n}.css">`, cabeza = (...h: string[]): string => `<head>${h.map(hoja).join("")}</head>`;
    const orden = (html: string): string[] => [...leer(html).querySelectorAll("link")].map((l) => l.getAttribute("href") ?? "");
    expect(orden(laHojaPrimero(cabeza("pagina-a1", "marca-b2", "styles-c_3-x", "iconos-d4")))).toEqual(["/assets/styles-c_3-x.css", "/assets/pagina-a1.css", "/assets/marca-b2.css", "/assets/iconos-d4.css"]);
    for (const igual of [cabeza("styles-c3", "marca-b2"), cabeza("base-a1"), "<head></head>"]) expect(laHojaPrimero(igual)).toBe(igual);
  });

  it("un texto pierde su flecha solo en las páginas nuevas: en las demás se lee igual antes y después de cargar", () => {
    const flecha = "Seguridad y límites \u2192", textos = { verifHowSeg: flecha, titT: ["Uno", "Dos"] };
    expect(comoSeLeen(true, textos)).toEqual({ verifHowSeg: "Seguridad y límites", titT: ["Uno", "Dos"] });
    expect(comoSeLeen(false, textos)).toEqual(textos);
  });

  it("el diccionario del armado ve las variables que vienen de un archivo, y el proceso queda como estaba", async () => {
    const proceso: Record<string, string | undefined> = { VITE_YA: "del proceso", OTRA: "x" }, env = { VITE_YA: "del archivo", VITE_RETIRO_COSTO: "0.50", SECRETO: "no" };
    let seguir = (): void => undefined;
    const lenta = conElEntorno(env, proceso, () => new Promise<void>((listo) => (seguir = listo)));
    // Dos a la vez: la que termina primero no le saca el entorno a la otra.
    expect(await conElEntorno(env, proceso, () => Promise.resolve({ ...proceso }))).toEqual({ VITE_YA: "del proceso", OTRA: "x", VITE_RETIRO_COSTO: "0.50" });
    expect(proceso.VITE_RETIRO_COSTO).toBe("0.50");
    seguir();
    await lenta;
    expect(proceso).toEqual({ VITE_YA: "del proceso", OTRA: "x" });
    await expect(conElEntorno(env, proceso, () => Promise.reject(new Error("no cargó")))).rejects.toThrow("no cargó");
    expect(proceso).toEqual({ VITE_YA: "del proceso", OTRA: "x" });
  });

  it("las fotos y las figuras, que no llevan código en el nombre, se guardan un día y se renuevan solas", () => {
    const { headers } = JSON.parse(readFileSync(resolve("vercel.json"), "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    const guarda = (ruta: string): string | undefined => headers.filter((h) => new RegExp(`^${h.source}$`).test(ruta)).flatMap((h) => h.headers).find((h) => h.key === "Cache-Control")?.value;
    for (const ruta of ["/mundos/race.webp", "/gente/grupo.webp", "/premios/taza.webp", "/premios-grandes/taza.webp", "/iconos/candado.webp"]) expect(guarda(ruta), ruta).toBe(guarda("/juegos/race.webp"));
    expect(guarda("/juegos/race.webp")).toContain("max-age=86400");
  });

  it("toda carpeta cuyas imágenes se piden con la huella de lo que traen se guarda igual, también una nueva", () => {
    const { headers } = JSON.parse(readFileSync(resolve("vercel.json"), "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    const regla = headers.find((h) => h.source.includes("premios") && h.headers.some((x) => x.key === "Cache-Control"))?.source ?? "";
    const enLaRegla = (/^\/\(([\w|-]+)\)\//.exec(regla)?.[1] ?? "").split("|");
    const fuentes = readdirSync(resolve("src"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(resolve("src", f), "utf8"));
    const conHuella = new Set(fuentes.flatMap((c) => [...c.matchAll(/`\/([\w-]+)\/\$\{[^}]+\}\.webp\?v=/g)].map((m) => m[1] ?? "")));
    // Las de las páginas de lectura, que reciben la huella al armar.
    for (const c of ["mundos", "gente"]) if (conVersion(`<img src="/${c}/uno.webp">`, () => "a").includes("?v=a")) conHuella.add(c);
    expect(conHuella.size).toBeGreaterThan(3);
    expect([...conHuella].filter((c) => !enLaRegla.includes(c))).toEqual([]);
  });

  it("cada foto y cada figura lleva la marca de lo que trae: si cambia, la página pide la nueva", () => {
    const de = (sello: string): string[] => ARCHIVOS.flatMap((archivo) => {
      const doc = leer(conVersion(nueva(archivo), (ruta) => `${sello}${ruta.length}`));
      return fotos(doc.body).filter((x) => /^\/(?:mundos|gente)\//.test(x));
    });
    const antes = de("a"), despues = de("b");
    expect(antes.length).toBeGreaterThan(30);
    for (const x of antes) expect(x).toMatch(/\.webp\?v=a\d+$/);
    expect(despues).toEqual(antes.map((x) => x.replace("?v=a", "?v=b")));
    // El grupo lo pide la hoja de estilo, que no lleva la marca: la página se la da en su cabeza.
    for (const archivo of ARCHIVOS) expect(conVersion(nueva(archivo), () => "a").match(/--grupo:url\("([^"]+)"\)/)?.[1], archivo).toBe("/gente/grupo.webp?v=a");
    expect(readFileSync(resolve("src/sitio/piezas.css"), "utf8").replaceAll('var(--grupo, url("/gente/grupo.webp"))', "")).not.toContain("grupo.webp");
    // Lo demás de la página no se toca.
    expect(conVersion('<img src="/juegos/race.webp">', () => "a")).toBe('<img src="/juegos/race.webp">');
  });

  it("si la página de hoy pierde algo que la nueva lleva, el armado se frena en vez de perderlo", () => {
    expect(() => paginaNueva("index.html", deHoy("index.html").replace('data-i="confReal"', 'data-i="otra"'), APAGADO, es)).toThrow("sorteo real");
    expect(() => paginaNueva("precios.html", deHoy("precios.html"), APAGADO, { ...es, prTitle: undefined })).toThrow("prTitle");
  });
});

describe("los textos nuevos", () => {
  it("están en los dos idiomas, se escriben como los demás y no nombran lo que Tinkazo no es", () => {
    expect(Object.keys(TEXTOS_SITIO.en)).toEqual(Object.keys(TEXTOS_SITIO.es));
    for (const [idioma, textos] of Object.entries(TEXTOS_SITIO)) for (const [k, v] of Object.entries(textos)) {
      expect(v, `${idioma}.${k}`).not.toMatch(/[;«»·—–→←↗]|rifa|loter|raffle|lottery|ticket|boleto|apuesta|\bbet/i);
    }
    for (const [k, v] of Object.entries(TEXTOS_SITIO.en)) expect(v, k).toMatch(/^[ -~]+$/);
  });

  it("la portada se lee entera en portugués, con su cabecera y su pie", () => {
    const doc = leer(nueva("index.html")), puesto: Record<string, unknown> = { ...textosPt(es), ...TEXTOS_SITIO_PT };
    const claves = [...doc.querySelectorAll("header, header *, .s-portada *, footer *")].flatMap((el) => ["data-i", "data-i-html", "data-i-aria", "data-i-title", "data-i-alt"].map((a) => el.getAttribute(a))).filter((k): k is string => k !== null);
    expect(new Set(claves).size).toBeGreaterThan(60);
    expect([...new Set(claves)].filter((k) => typeof puesto[k] !== "string")).toEqual([]);
    // Ninguno repite uno de los de siempre ni sobra, y se escriben con las mismas reglas.
    expect(Object.keys(TEXTOS_SITIO_PT).filter((k) => k in PT || !claves.includes(k))).toEqual([]);
    for (const [k, v] of Object.entries(TEXTOS_SITIO_PT)) expect(v, k).not.toMatch(/[;«»·—–→←↗]|\b(?:rifas?|loterias?|apostas?|bilhetes?|cassino|teu|tua)\b/iu);
  });

  it("se usan todos", () => {
    const fuentes = (readdirSync(resolve("src/sitio"), { recursive: true }) as string[]).filter((f) => /\.ts$/.test(f) && !/test|textos/.test(f)).map((f) => readFileSync(resolve("src/sitio", f), "utf8")).join("\n");
    const armadas = ["sP", "sJusto"];
    expect(Object.keys(TEXTOS_SITIO.es).filter((k) => !fuentes.includes(`"${k}"`) && !armadas.some((a) => k.startsWith(a)))).toEqual([]);
  });
});

describe("los iconos de las páginas", () => {
  const CON_ICONOS: Readonly<Record<string, readonly string[]>> = {
    "index.html": ["candado", "estrella", "celular"], "como-funciona.html": ["estrella"], "seguridad.html": ["candado"], "ruleta-de-nombres.html": ["estrella", "candado", "celular"],
    "verificar.html": ["casi", "duda", "mal", "candado", "estrella", "celular"],
  };

  it.each(ARCHIVOS)("%s lleva los suyos de vinilo, y ninguno dibujado con cuadritos", (archivo) => {
    const doc = leer(nueva(archivo)), zona = archivo === "index.html" ? (doc.querySelector(".s-portada") as Element) : doc.body, iconos = [...zona.querySelectorAll(".s-icono")];
    expect(iconos.map((i) => i.querySelector("image")?.getAttribute("data-icono")?.split(".")[0])).toEqual(CON_ICONOS[archivo] ?? []);
    // El QR y la llama del logo son lo único que se dibuja con lados rectos.
    expect([...zona.querySelectorAll('[shape-rendering="crispEdges"]')].filter((s) => !s.matches(".s-qr, .fig, .fig *")).map((s) => s.outerHTML.slice(0, 120))).toEqual([]);
  });

  it("son adorno: no los oye el lector, no se piden hasta que se ven y al lado está escrito lo que dicen", () => {
    for (const archivo of Object.keys(CON_ICONOS)) for (const i of leer(nueva(archivo)).querySelectorAll(".s-icono")) {
      expect([i.getAttribute("aria-hidden"), i.getAttribute("viewBox"), i.querySelector("image")?.hasAttribute("href")]).toEqual(["true", "0 0 256 256", false]);
      const lado = i.closest(".s-cb .s-quien") ? i.closest(".s-dentro")?.querySelector("#verdict-title") : (i.closest("li, article") ?? i.closest(".s-dentro"))?.querySelector("h1, h3, b");
      expect(lado?.textContent?.trim().length, archivo).toBeGreaterThan(10);
    }
  });

  it("cada uno espera con su silueta", () => {
    expect(deVinilo("mal")).toMatch(/^<svg class="pv s-icono"[^>]*><path class="pv-silueta"[^>]* d="M[^"]+z"\/><image data-icono="mal\.webp\?v=\w+"/);
  });
});
