// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { T as DICCIONARIO } from "../i18n";
import { TEXTOS_SITIO } from "../sitio/textos";
import { archivosDelBlog, dibujar, enOrden, leerElBlog, leerEntrada, marcoDe, paginaDe, paginaDelBlog, type Entrada, type Idioma } from "./en-el-build";
import { alAcercarse, hermanasDe, mundoDe, MUNDOS, paginaNuevaDe, paginaNuevaDelBlog, tarjetas, TEXTOS_DEL_BLOG, vestir } from "./cara-nueva";

/** El blog con la cara nueva (`VITE_SITIO_NUEVO=1`): la lista y todas las guías que haya, en los dos idiomas. */
const RAIZ = process.cwd();
const T = { es: { ...DICCIONARIO.es, ...TEXTOS_SITIO.es }, en: { ...DICCIONARIO.en, ...TEXTOS_SITIO.en } };
const IDIOMAS = ["es", "en"] as const;
const documento = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
/** La página como la ve un navegador con JavaScript: lo que va para quien no lo tiene no existe. */
const conGuion = (html: string): Document => {
  const doc = documento(html);
  for (const n of doc.querySelectorAll("noscript")) n.remove();
  return doc;
};
const ENTRADAS = leerElBlog(RAIZ);
const CAMPANAS = marcoDe(readFileSync(resolve(RAIZ, "como-funciona.html"), "utf8")).campanas;
const archivoDe = (archivo: string, i: Idioma): string => resolve(RAIZ, i === "en" ? "en" : "", "blog", `${ENTRADAS.find((e) => `${e.ruta}.html` === archivo)?.rutas[i] ?? ""}.html`);
const PAGINAS = archivosDelBlog(RAIZ).flatMap((archivo) => IDIOMAS.map((i) => [archivo, i] as const));
const nueva = (archivo: string, i: Idioma): string => paginaNuevaDelBlog(RAIZ, archivoDe(archivo, i), T);

const luma = ENTRADAS.find((e) => e.ruta === "luma") as Entrada;
const lista = ENTRADAS.find((e) => e.ruta === "index") as Entrada;
/** Guías inventadas, solo para mirar cómo queda la lista llena: de la más nueva a la más vieja. */
const inventadas = (n: number): Entrada[] =>
  Array.from({ length: n }, (_, i) => ({ ...luma, mundo: "", ruta: `guia-${i}`, rutas: { es: `guia-${i}`, en: `guide-${i}` }, publicado: `2026-12-${String(28 - i).padStart(2, "0")}`, es: { ...luma.es, nombre: `Guía ${i}` }, en: { ...luma.en, nombre: `Guide ${i}` } }));
const conFotos = (): boolean => true;

describe("sin la variable no cambia nada", () => {
  it.each(PAGINAS)("blog/%s en %s sale como siempre, sin una sola pieza de la cara nueva", (archivo, i) => {
    const hoy = paginaDelBlog(RAIZ, archivoDe(archivo, i), DICCIONARIO);
    expect(hoy).not.toMatch(/s-cab|s-pie|s-tecla|s-panel|bl-cartas|cara-nueva|al-acercarse|data-llega|\/mundos\//);
    expect(hoy).toContain('<ul class="bl-lista">'.repeat(archivo === "index.html" ? 1 : 0));
  });

  it("con guías hermanas la de siempre tampoco cambia: ese dato es de la cara nueva", () => {
    const marco = { cabecera: "", pie: "", campanas: CAMPANAS };
    for (const i of IDIOMAS) expect(paginaDe({ ...luma, hermanas: ["otra"] }, i, marco)).toBe(paginaDe(luma, i, marco));
  });
});

describe.each(PAGINAS)("blog/%s en %s con la cara nueva", (archivo, i) => {
  const html = nueva(archivo, i), doc = conGuion(html), par = i === "es" ? "en" : "es";

  it("lleva la cabecera, el pie y las hojas del sitio, y nada de la cara de antes", () => {
    expect(doc.querySelectorAll("body.sitio > header.s-cab, body.sitio > main, body.sitio > footer.s-pie")).toHaveLength(3);
    const hojas = [...doc.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute("href"));
    expect(hojas).toEqual(["/src/sitio/base.css", "/src/sitio/marco.css", "/src/sitio/piezas.css", "/src/premios-vivos/premios-vivos.css", "/src/blog/cara-nueva.css"]);
    expect(html).not.toMatch(/styles\.css|blog\.css/);
    expect(doc.querySelectorAll(".bl-paisaje")).toHaveLength(0);
    expect(doc.querySelectorAll("[data-escena], .bl-mundo")).not.toHaveLength(0);
    for (const a of doc.querySelectorAll("a.bl-tecla")) expect(a.classList.contains("s-tecla")).toBe(true);
  });

  it("lo que lee un buscador es lo mismo de siempre, letra por letra", () => {
    const cabeza = (p: string): string => p.slice(0, p.indexOf("</head>")).split("\n").filter((l) => !l.includes('rel="stylesheet"')).join("\n");
    const deHoy = cabeza(paginaDe(ENTRADAS.find((e) => `${e.ruta}.html` === archivo) as Entrada, i, { cabecera: "", pie: "", campanas: CAMPANAS }));
    expect(cabeza(html).startsWith(deHoy.trimEnd())).toBe(true);
    for (const que of ["title", 'meta[name="description"]', 'link[rel="canonical"]', 'link[rel="alternate"][hreflang="x-default"]', 'script[type="application/ld+json"]']) expect(doc.querySelectorAll(que).length, que).toBe(1);
  });

  it("está entera en su idioma y no trae nada del otro", () => {
    expect(doc.documentElement.lang).toBe(i);
    const suelto = doc.body.cloneNode(true) as HTMLElement;
    for (const x of suelto.querySelectorAll("script, svg")) x.remove();
    for (const el of suelto.querySelectorAll<HTMLElement>("[data-i]")) {
      const clave = el.dataset.i as string, de = (l: Idioma): string => documento(`<p>${String((T[l] as Record<string, unknown>)[clave])}</p>`).body.textContent?.trim() ?? "";
      expect(el.textContent?.trim(), clave).toBe(de(i));
    }
    // El inglés va sin tildes, así que una letra con tilde es una frase que quedó en español.
    const dice = [suelto.textContent ?? "", ...[...suelto.querySelectorAll("[aria-label], [alt], [title]")].flatMap((e) => ["aria-label", "alt", "title"].map((a) => e.getAttribute(a) ?? ""))].join(" ");
    if (i === "en") expect(dice.replaceAll("Guajojó", "").match(/[^\x20-\x7e\s♥]\S*/g)).toBeNull();
    expect(doc.querySelectorAll(`main a[href^="${par === "en" ? "/en/blog" : "/blog"}"]`)).toHaveLength(0);
  });

  it("el blog se marca una vez en Más y una a la vista en el pie, en su idioma", () => {
    const suyos = [...doc.querySelectorAll('[aria-current="page"]')];
    expect(suyos.map((a) => [a.getAttribute("href"), a.parentElement?.className])).toEqual([[i === "es" ? "/blog" : "/en/blog", "mas-lista"], [i === "es" ? "/blog" : "/en/blog", "pies pies-corto"]]);
    expect(doc.querySelector("details.pies-mas")?.hasAttribute("open")).toBe(false);
  });

  it("el pie dice cómo escribirnos, a la vista y en su idioma", () => {
    expect(doc.querySelector('.s-pie nav > a[href^="mailto:"]')?.textContent).toBe(i === "es" ? "Escribinos: hola@tinkazo.app" : "Write to us: hola@tinkazo.app");
  });

  it("los títulos van en orden, con un solo h1, y ningún id se repite", () => {
    const niveles = [...doc.querySelectorAll("main h1, main h2, main h3")].map((h) => Number(h.tagName[1]));
    expect(niveles.filter((n) => n === 1)).toHaveLength(1);
    expect(niveles[0]).toBe(1);
    niveles.forEach((n, k) => expect(n - (niveles[k - 1] ?? 0)).toBeLessThanOrEqual(1));
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("solo la primera pantalla pide sus dibujos al abrir, y todo lo demás al acercarse", () => {
    const [primera, ...resto] = [...doc.querySelectorAll("main section")];
    expect(primera?.querySelectorAll("image[href]").length).toBeGreaterThan(0);
    expect(primera?.querySelectorAll("image[data-llega]")).toHaveLength(0);
    for (const s of resto) {
      expect(s.querySelectorAll("image[href^='/']")).toHaveLength(0);
      for (const img of s.querySelectorAll(".bl-fondo img")) expect(img.getAttribute("loading")).toBe("lazy");
    }
    // Sin JavaScript nadie los pide: al lado de cada uno va el mismo dibujo entero, y el que espera se esconde.
    const esperan = doc.querySelectorAll("svg[data-espera]"), enteros = [...html.matchAll(/<noscript>(<svg[^]*?)<\/noscript>/g)].map((m) => m[1] ?? "");
    expect(enteros).toHaveLength(esperan.length);
    esperan.forEach((svg, k) => expect(enteros[k]?.match(/<image href="\/[^"]+"/g)?.map((x) => x.slice(13, -1)), svg.outerHTML.slice(0, 80)).toEqual([...svg.querySelectorAll("image")].map((x) => x.getAttribute("data-llega"))));
    expect(html).toContain("<noscript><style>[data-espera]{display:none!important}.blog noscript{display:contents}</style></noscript>");
    // Con JavaScript ese dibujo es texto suelto: ninguna hoja lo puede poner a la vista.
    for (const hoja of ["src/blog/cara-nueva.css", "src/sitio/piezas.css", "src/sitio/marco.css"]) expect(readFileSync(resolve(RAIZ, hoja), "utf8"), hoja).not.toMatch(/noscript[^{},>]*\{/);
    for (const img of doc.querySelectorAll("img")) expect([img.getAttribute("width"), img.getAttribute("height")].every(Boolean), img.outerHTML).toBe(true);
  });
});

describe("la lista", () => {
  const cartas = (html: string): HTMLElement[] => [...documento(html).querySelectorAll<HTMLElement>(".bl-cartas > li")];

  it.each([1, 2, 3, 4, 5, 7, 12])("con %i guías no queda un hueco, ni una sola en su fila", (n) => {
    const html = tarjetas(inventadas(n), "es", conFotos), li = cartas(html), clases = documento(html).querySelector("ul")?.className.split(" ") ?? [];
    expect(li).toHaveLength(n);
    // En la compu cada fila mide seis: una de a dos ocupa tres y las demás dos.
    const filas: number[] = [];
    let van = 0;
    for (const x of li) {
      van += x.classList.contains("de-a-dos") ? 3 : 2;
      if (van === 6) { filas.push(van); van = 0; }
      expect(van).toBeLessThan(6);
    }
    expect(clases.includes("una")).toBe(n === 1);
    if (n > 1) expect(van).toBe(0);
    // En la tableta, de a dos: con una cantidad impar la primera va a lo ancho.
    expect(clases.includes("impar")).toBe(n > 1 && n % 2 === 1);
  });

  it("cada tarjeta trae la foto arriba, el nombre, el resumen y la fecha, de la más nueva a la más vieja", () => {
    const doc = documento(paginaNuevaDe(lista, "es", [lista, ...inventadas(5).reverse()], T, CAMPANAS, conFotos)), li = [...doc.querySelectorAll(".bl-cartas > li")];
    expect(li.map((x) => x.querySelector("h2")?.textContent)).toEqual([0, 1, 2, 3, 4].map((k) => `Guía ${k}`));
    for (const [k, x] of li.entries()) {
      const a = x.querySelector("a") as HTMLAnchorElement;
      expect(x.children).toHaveLength(1);
      expect(a.getAttribute("href")).toBe(`/blog/guia-${k}`);
      expect([a.firstElementChild?.tagName, a.querySelector("img")?.getAttribute("alt")]).toEqual(["IMG", ""]);
      expect(a.querySelector("p")?.textContent).toBe(luma.es.resumen);
      expect(a.querySelector("small")?.textContent).toBe(`${28 - k} de diciembre de 2026`);
    }
    expect(doc.querySelector(".bl-fin a")?.getAttribute("href")).toBe("/#sortear");
  });

  it("las tres primeras fotos bajan enseguida y las demás al acercarse, cada una en el tamaño que hace falta", () => {
    const fotos = cartas(tarjetas(inventadas(12), "en", conFotos)).map((x) => x.querySelector("img") as HTMLImageElement);
    expect(fotos.map((f) => f.getAttribute("loading"))).toEqual([null, null, null, ...Array<string>(9).fill("lazy")]);
    for (const f of fotos) {
      expect(f.getAttribute("srcset")).toBe("/blog/luma-chica.webp 640w, /blog/luma-portada.webp 1200w");
      expect(f.getAttribute("sizes")).toContain("94vw");
    }
  });

  it("sin las fotos en webp usa la de sus datos, así una guía nunca sale sin la suya", () => {
    const [f] = cartas(tarjetas(inventadas(1), "es", () => false)).map((x) => x.querySelector("img") as HTMLImageElement);
    expect([f?.getAttribute("src"), f?.hasAttribute("srcset")]).toEqual([luma.portada, false]);
  });

  it("cada guía que ya está tiene sus dos fotos en webp, y la chica pesa menos de 25 KB", () => {
    for (const e of enOrden(ENTRADAS)) {
      for (const que of ["portada", "chica"]) expect(existsSync(resolve(RAIZ, "public/blog", `${e.ruta}-${que}.webp`)), `${e.ruta}-${que}.webp: se hace con scripts/fotos-del-blog.mjs`).toBe(true);
      expect(readFileSync(resolve(RAIZ, "public/blog", `${e.ruta}-chica.webp`)).length).toBeLessThan(25 * 1024);
    }
  });
});

describe("las guías para seguir", () => {
  const conHermanas = (hermanas: string[], desde: string[] = []): Entrada[] => [lista, { ...luma, hermanas, desde }, ...inventadas(3)];
  const guia = (hermanas: string[], i: Idioma, desde: string[] = []): Document => {
    const todas = conHermanas(hermanas, desde);
    return documento(paginaNuevaDe(todas[1] as Entrada, i, todas, T, CAMPANAS, conFotos));
  };

  it.each<[Idioma, string]>([["es", "Seguí con"], ["en", "Read next"]])("en %s van al final, en el orden en que las dice la guía", (i, titulo) => {
    const doc = guia(["guia-2", "guia-0"], i), ultima = doc.querySelector("main > section:last-of-type");
    expect([ultima?.className, ultima?.querySelector("h2")?.textContent, TEXTOS_DEL_BLOG[i].seguir]).toEqual(["bl-otras", titulo, titulo]);
    expect([...(ultima?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual(i === "en" ? ["/en/blog/guide-2", "/en/blog/guide-0"] : ["/blog/guia-2", "/blog/guia-0"]);
    for (const f of ultima?.querySelectorAll("img") ?? []) expect(f.getAttribute("loading")).toBe("lazy");
  });

  it.each(IDIOMAS)("en %s, además, un botón a la primera página que la muestra y no es la portada", (i) => {
    const doc = guia([], i, ["index", "ruleta-de-nombres", "juegos"]), enlaces = [...doc.querySelectorAll(".bl-otras a")];
    expect(enlaces.map((a) => [a.getAttribute("href"), a.textContent, a.classList.contains("s-boton")])).toEqual([["/ruleta-de-nombres.html", (T[i] as Record<string, unknown>).navRuleta, true]]);
    expect(guia(["guia-1"], i, ["juegos"]).querySelectorAll(".bl-otras a")).toHaveLength(2);
    expect(guia([], i, ["index"]).querySelector(".bl-otras")).toBeNull();
  });

  it("si la guía no dice ninguna, no aparece nada", () => {
    expect(guia([], "es").querySelector(".bl-otras")).toBeNull();
    expect(guia([], "es").body.textContent).not.toContain("Seguí con");
  });

  it.each([["una que no está", "la-que-no-esta"], ["ella misma", "luma"], ["la lista", "index"]])("si dice %s, el armado se frena y nombra el archivo", (_que, ruta) => {
    const todas = conHermanas([ruta]);
    expect(() => hermanasDe(todas[1] as Entrada, todas)).toThrow(/^blog\/luma\.html: en hermanas dice/);
  });

  const DICHO = '{"titulo":"T","descripcion":"D","nombre":"N","resumen":"R","imagen":"/og.jpg"}';
  const fuente = (extra: string, en = DICHO): string => `<script type="application/json" id="entrada">{"publicado":"2026-12-21","actualizado":"2026-12-22","portada":"/og.jpg","es":${DICHO},"en":${en}${extra}}</script><h1>Hola</h1><h1 lang="en">Hello</h1>`;
  it("el dato se lee del archivo, y otros que una guía ya traiga no molestan", () => {
    expect(leerEntrada("x.html", fuente("")).hermanas).toEqual([]);
    expect(leerEntrada("x.html", fuente(',"hermanas":["luma"],"desde":["juegos"]', `${DICHO.slice(0, -1)},"ruta":"x-in-english"}`)).hermanas).toEqual(["luma"]);
  });
  it.each(['"luma"', '["a","b","c"]', '["a","a"]', "[1]"])("hermanas mal escrita, como %s, frena el armado", (mal) => {
    expect(() => leerEntrada("x.html", fuente(`,"hermanas":${mal}`))).toThrow(/^blog\/x\.html.*hermanas va como/);
  });
});

describe("el mundo de cada guía", () => {
  it("dos vecinas no llevan el mismo, y una guía nueva no le cambia el suyo a las que ya estaban", () => {
    const siete = inventadas(7), viejas = siete.slice(1);
    const de = (cuales: Entrada[]): string[] => cuales.map((e) => mundoDe(e.ruta, cuales));
    expect(de(siete).slice(1)).toEqual(de(viejas));
    de(siete).forEach((m, k, todos) => expect(m).not.toBe(todos[k + 1]));
    expect(new Set(de(siete)).size).toBe(MUNDOS.length);
  });
  it("el que dice la guía en sus datos es el suyo, aunque después entre otra de la misma fecha o de antes", () => {
    const luma = leerElBlog(RAIZ).find((e) => e.ruta === "luma") as Entrada;
    expect(luma.mundo).toBe("bolillas");
    const otras = ["antes", "asi", "zeta"].map((ruta, i) => ({ ...luma, ruta, mundo: "", publicado: i ? luma.publicado : "2026-01-01" }));
    expect(mundoDe("luma", [...otras, luma])).toBe(mundoDe("luma", [luma]));
    expect(() => mundoDe("luma", [{ ...luma, mundo: "marte" }])).toThrow(/^blog\/luma\.html: mundo/);
  });
  it("cada uno tiene su foto en chico, de noche y de día", () => {
    for (const m of MUNDOS) for (const luz of ["", "-light"]) expect(existsSync(resolve(RAIZ, "src/sitio/mundos", `${m}-chica${luz}.webp`)), m + luz).toBe(true);
  });
});

describe("los dibujos mientras llegan", () => {
  it("cada retrato lleva su silueta en el mismo lugar, abajo de la imagen", () => {
    const doc = conGuion(vestir(dibujar("x.html", '<section class="bl-mundo"><dibujo-persona nombre="Yola" gesto="saluda" x="4"></dibujo-persona></section><section class="bl-escena"><dibujo-persona nombre="Rosa" gesto="gana" premio="sorpresa"></dibujo-persona></section>'), "sapo"));
    for (const svg of doc.querySelectorAll("svg.fig")) expect([...svg.children].slice(0, 2).map((x) => x.tagName)).toEqual(["path", "image"]);
    expect(doc.querySelectorAll("svg.fig")).toHaveLength(2);
  });

  describe("al-acercarse", () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); document.body.innerHTML = ""; });
    const poner = (html: string): SVGImageElement[] => { document.body.innerHTML = alAcercarse(html); for (const n of document.querySelectorAll("noscript")) n.remove(); return [...document.querySelectorAll("image")]; };
    const HTML = '<section class="bl-escena"><svg><image href="/gente/ana.webp?v=1a2b"/></svg></section><section class="bl-escena"><svg><image href="/llama/anima.webp"/></svg></section>';

    it("cada uno pide su imagen recién cuando su escena está cerca, y la misma que decía", async () => {
      let avisar: (v: unknown[]) => void = () => undefined;
      const soltadas: Element[] = [], miradas: Element[] = [];
      vi.stubGlobal("IntersectionObserver", class { constructor(f: typeof avisar) { avisar = f; } observe(e: Element): void { miradas.push(e); } unobserve(e: Element): void { soltadas.push(e); } });
      const [ana, llama] = poner(HTML);
      await import("./al-acercarse");
      expect([ana?.getAttribute("href"), llama?.getAttribute("href")]).toEqual([null, null]);
      const primero = miradas[0] as Element;
      avisar([{ isIntersecting: true, target: primero }]);
      expect([ana?.getAttribute("href"), llama?.getAttribute("href"), soltadas]).toEqual(["/gente/ana.webp?v=1a2b", null, [primero]]);
      dispatchEvent(new Event("beforeprint"));
      expect(llama?.getAttribute("href")).toBe("/llama/anima.webp");
    });

    it("también el que va suelto en un paso, en la fuente o en una parte nueva", async () => {
      const miradas: Element[] = [];
      let avisar: (v: unknown[]) => void = () => undefined;
      vi.stubGlobal("IntersectionObserver", class { constructor(f: typeof avisar) { avisar = f; } observe(e: Element): void { miradas.push(e); } unobserve(): void {} });
      const todos = poner('<section class="bl-paso"><p>Uno <svg><image href="/cosas/lupa.webp?v=1"/></svg></p></section><p class="bl-fuente"><svg><image href="/premios/termo.webp"/></svg></p><section class="una-nueva"><svg><svg><image href="/gente/yola.webp"/></svg><image href="/cosas/mano.webp"/></svg></section>');
      await import("./al-acercarse");
      avisar(miradas.map((target) => ({ isIntersecting: true, target })));
      expect(todos.map((x) => x.getAttribute("href"))).toEqual(["/cosas/lupa.webp?v=1", "/premios/termo.webp", "/gente/yola.webp", "/cosas/mano.webp"]);
    });

    it("en un navegador sin esa ayuda bajan todos al abrir, y nada que no sea un dibujo de la casa", async () => {
      vi.stubGlobal("IntersectionObserver", undefined);
      const todos = poner(HTML);
      document.body.insertAdjacentHTML("beforeend", '<svg><image data-llega="https://example.org/x.webp"/><image data-llega="/otra/x.webp"/></svg>');
      await import("./al-acercarse");
      expect(todos.map((x) => x.getAttribute("href"))).toEqual(["/gente/ana.webp?v=1a2b", "/llama/anima.webp"]);
      expect(document.querySelectorAll("image:not([href])")).toHaveLength(2);
      expect(document.querySelectorAll("[data-llega]")).toHaveLength(0);
    });
  });
});
