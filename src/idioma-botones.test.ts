// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * El botón de idioma de la cabecera (issue 265). Por debajo de 700 px la cabecera muestra un solo botón, el del otro
 * idioma, con un globo al lado de las letras, en todas las páginas y con o sin el botón del modo; desde 700 px, los dos
 * (las reglas de la hoja las cuida src/marca-del-modo.test.ts). Cada botón dice qué hace para el lector de pantalla y en
 * el título: el nombre del idioma en su idioma y en el de la página. En español, EN dice English (inglés).
 *
 * La primera parte lee los HTML de la raíz tal como quedan antes de que corra el JavaScript, con las claves que los
 * repintan. La segunda lee esas claves en src/i18n.ts. La tercera arma una cabecera con el markup de una página de
 * verdad y los textos de src/i18n.ts, como el build los pone en cada página, y comprueba que el cambio de idioma
 * repinte los nombres y que el foco no se pierda cuando el botón elegido se esconde.
 */

/** Las páginas de la raíz que no llevan cabecera ni, por lo tanto, botones de idioma. */
const SIN_CABECERA = ["escucha.html"];

/** Los dos botones: su id, la clave del diccionario y el nombre que dicen en una página en español. */
const BOTONES = [
  { id: "l-es", clave: "langEs", enEspanol: "Español (español)", enIngles: "Español (Spanish)" },
  { id: "l-en", clave: "langEn", enEspanol: "English (inglés)", enIngles: "English (English)" },
] as const;

/** La etiqueta de apertura del botón con ese id, con sus atributos en cualquier orden. */
const etiquetaDe = (html: string, id: string): string => html.match(new RegExp(`<button\\b[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? "";

/** El valor de un atributo de una etiqueta. `title` no se confunde con `data-i-title`: va precedido de un espacio. */
const atributo = (etiqueta: string, nombre: string): string | null => etiqueta.match(new RegExp(`\\s${nombre}="([^"]*)"`))?.[1] ?? null;

/** Los `nav` del idioma de la página, enteros, con la clase `langs` entre otras y sus atributos en cualquier orden. */
const navsDeIdiomas = (html: string): string[] =>
  [...html.matchAll(/<nav\b[^>]*\bclass="(?:[^"]*\s)?langs(?:\s[^"]*)?"[^>]*>[\s\S]*?<\/nav>/g)].map((m) => m[0]);
const navDeIdiomas = (html: string): string => navsDeIdiomas(html)[0] ?? "";

/** Lo que el nav lleva adentro, sin sus etiquetas ni los comentarios. */
const adentroDelNav = (nav: string): string =>
  nav
    .replace(/^<nav\b[^>]*>/, "")
    .replace(/<\/nav>$/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();

/** Las clases de una etiqueta, una por una. */
const clases = (etiqueta: string): string[] => (atributo(etiqueta, "class") ?? "").split(/\s+/).filter(Boolean);

describe("el botón de idioma en las páginas de la raíz", () => {
  const paginas = readdirSync(".").filter((f) => f.endsWith(".html")).sort();
  const conCabecera = paginas.filter((p) => !SIN_CABECERA.includes(p));

  it("toda página de la raíz trae su nav de idiomas con los dos botones, salvo las que no llevan cabecera", () => {
    // Ninguna se saltea en silencio: una página nueva sin los botones, o con el nav escrito de otra forma, hace fallar
    // esta prueba hasta que se la arregle o se la sume a SIN_CABECERA.
    expect(conCabecera.length).toBeGreaterThanOrEqual(20);
    for (const pagina of conCabecera) {
      const nav = navDeIdiomas(readFileSync(pagina, "utf8"));
      expect(nav, `${pagina}: nav con la clase langs`).not.toBe("");
      for (const { id } of BOTONES) expect(etiquetaDe(nav, id), `${pagina}: #${id} dentro del nav`).not.toBe("");
    }
    for (const pagina of SIN_CABECERA) {
      expect(readFileSync(pagina, "utf8"), `${pagina} está en SIN_CABECERA y trae botones de idioma`).not.toMatch(/\bid="l-(?:es|en)"/);
    }
  });

  it("el nav es uno solo por página y lleva exactamente los dos botones, ES antes que EN, sin nada más adentro", () => {
    // La hoja del celular esconde el botón elegido y deja el otro: con un tercer botón, otro hermano u otro orden se verían
    // dos botones, ninguno, o el que no es.
    for (const pagina of conCabecera) {
      const html = readFileSync(pagina, "utf8");
      expect(navsDeIdiomas(html), `${pagina}: navs de idioma`).toHaveLength(1);
      expect(html.match(/\bid="l-es"/g), `${pagina}: #l-es`).toHaveLength(1);
      expect(html.match(/\bid="l-en"/g), `${pagina}: #l-en`).toHaveLength(1);
      expect(adentroDelNav(navDeIdiomas(html)), `${pagina}: lo que lleva el nav`).toMatch(
        /^<button\b[^>]*\bid="l-es"[^>]*>es<\/button>\s*<button\b[^>]*\bid="l-en"[^>]*>en<\/button>$/,
      );
    }
  });

  it("antes de que corra el JavaScript la página está en español: ES lleva la marca on y EN no", () => {
    // En el celular se esconde el botón con on: así, mientras carga, se ve EN con su globo, que es el que se puede elegir.
    for (const pagina of conCabecera) {
      const nav = navDeIdiomas(readFileSync(pagina, "utf8"));
      expect(clases(etiquetaDe(nav, "l-es")), `${pagina}: clases de #l-es`).toContain("on");
      expect(clases(etiquetaDe(nav, "l-en")), `${pagina}: clases de #l-en`).not.toContain("on");
    }
  });

  it("cada botón lleva el nombre del idioma en aria-label y title, y las claves que lo repintan al cambiar de idioma", () => {
    for (const pagina of conCabecera) {
      const html = readFileSync(pagina, "utf8");
      for (const { id, clave, enEspanol } of BOTONES) {
        const etiqueta = etiquetaDe(html, id);
        // Lo que se oye antes de que corra el JavaScript: el markup está en español.
        expect(atributo(etiqueta, "aria-label"), `${pagina} #${id}: aria-label`).toBe(enEspanol);
        expect(atributo(etiqueta, "title"), `${pagina} #${id}: title`).toBe(enEspanol);
        // Lo que lo cambia al pasar a inglés (src/idioma.ts, setLang).
        expect(atributo(etiqueta, "data-i-aria"), `${pagina} #${id}: data-i-aria`).toBe(clave);
        expect(atributo(etiqueta, "data-i-title"), `${pagina} #${id}: data-i-title`).toBe(clave);
      }
    }
  });
});

describe("los nombres de los botones en src/i18n.ts", () => {
  it("están en los dos idiomas: el nombre del idioma en el suyo y, entre paréntesis, en el de la página", () => {
    for (const { clave, enEspanol, enIngles } of BOTONES) {
      expect(T.es[clave], `es.${clave}`).toBe(enEspanol);
      expect(T.en[clave], `en.${clave}`).toBe(enIngles);
    }
  });
});

// Atemperar el movimiento reducido va fuera de los describe: vi.hoisted solo vive al nivel superior del módulo.
const h = vi.hoisted(() => ({ reduce: false }));

describe("el cambio de idioma en una página armada por src/pagina.ts", () => {
  beforeEach(() => {
    vi.resetModules();
    h.reduce = false;
    // jsdom no tiene matchMedia: la página consulta movimiento reducido y hover (estilos-atencion.ts).
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("prefers-reduced-motion") ? h.reduce : false,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    // El nav de una página de lectura tal como está en su HTML, y los textos de la página como los arma el build
    // (vite.config.ts, textos por página): las claves que nombra el HTML, con sus valores de src/i18n.ts.
    const nav = navDeIdiomas(readFileSync("juegos.html", "utf8"));
    const elegir = (l: "es" | "en") => Object.fromEntries(BOTONES.map(({ clave }) => [clave, T[l][clave]]));
    document.body.innerHTML =
      `<header><div class="bar">${nav}</div></header>` +
      `<script type="application/json" id="textos">${JSON.stringify({ es: elegir("es"), en: elegir("en") })}</script>`;
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    // chooseLang recuerda el idioma: que no pase a la prueba siguiente.
    localStorage.removeItem("tinkazo.lang");
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
  });

  it("repinta el nombre accesible y el título de los dos botones en los dos idiomas", async () => {
    await import("./pagina");
    const { setLang } = await import("./idioma");
    for (const [idioma, valor] of [
      ["es", "enEspanol"],
      ["en", "enIngles"],
      ["es", "enEspanol"],
    ] as const) {
      setLang(idioma);
      for (const boton of BOTONES) {
        const el = document.getElementById(boton.id) as HTMLButtonElement;
        expect(el.getAttribute("aria-label"), `${idioma} #${boton.id}: aria-label`).toBe(boton[valor]);
        expect(el.getAttribute("title"), `${idioma} #${boton.id}: title`).toBe(boton[valor]);
      }
      // El botón del idioma elegido lleva la marca on, que en el celular lo esconde y deja a la vista el del otro.
      expect(document.getElementById(idioma === "es" ? "l-es" : "l-en")?.classList.contains("on")).toBe(true);
      expect(document.getElementById(idioma === "es" ? "l-en" : "l-es")?.classList.contains("on")).toBe(false);
    }
  });

  it("en el celular, elegir el idioma con el foco puesto deja el foco en el botón que queda a la vista", async () => {
    // La regla del celular de src/styles.css sin su consulta de ancho, que jsdom no evalúa: esconde el botón elegido.
    const estilo = document.createElement("style");
    estilo.textContent = "header .langs button.on { display: none; }";
    document.head.appendChild(estilo);
    try {
      await import("./pagina");
      const { setLang } = await import("./idioma");
      setLang("es");
      const es = document.getElementById("l-es") as HTMLButtonElement;
      const en = document.getElementById("l-en") as HTMLButtonElement;
      expect(getComputedStyle(es).display).toBe("none");
      // Con el teclado: el foco en EN (el único a la vista) y Enter, que para un botón es un clic.
      en.focus();
      en.click();
      expect(en.classList.contains("on")).toBe(true);
      expect(getComputedStyle(en).display).toBe("none");
      expect(document.activeElement).toBe(es);
      // Y de vuelta.
      es.click();
      expect(document.activeElement).toBe(en);
    } finally {
      estilo.remove();
    }
  });

  it("en escritorio los dos botones siguen a la vista y el foco se queda en el que se apretó", async () => {
    await import("./pagina");
    const { setLang } = await import("./idioma");
    setLang("es");
    const en = document.getElementById("l-en") as HTMLButtonElement;
    en.focus();
    en.click();
    expect(en.classList.contains("on")).toBe(true);
    expect(document.activeElement).toBe(en);
  });

  it("si el foco estaba en otra parte, elegir el idioma no lo mueve", async () => {
    const estilo = document.createElement("style");
    estilo.textContent = "header .langs button.on { display: none; }";
    document.head.appendChild(estilo);
    const afuera = document.createElement("button");
    document.body.appendChild(afuera);
    try {
      await import("./pagina");
      const { chooseLang, setLang } = await import("./idioma");
      setLang("es");
      afuera.focus();
      chooseLang("en");
      expect(document.activeElement).toBe(afuera);
    } finally {
      estilo.remove();
    }
  });
});
