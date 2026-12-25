import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { PT } from "./idiomas/pt";

/**
 * El pie corto (issue 266): a la vista Juegos, Cómo funciona, Precios, Para empresas (solo con las campañas abiertas),
 * Términos, cómo escribirnos y la opinión, que se pide al final y en el pie, y el resto plegado en un <details> titulado Más páginas, con
 * los mismos destinos de antes para que los buscadores los sigan encontrando. Las herramientas (c, confirmar, equipos,
 * evento, lista, n y verificar) llevan el mismo pie con sus enlaces de siempre, sin Para empresas ni las páginas de sorteo.
 * Se leen las páginas como texto, igual que otras pruebas de la raíz.
 */

/** Abre el correo de la persona con la dirección y el asunto ya puestos (issue 593). */
const CORREO = "mailto:hola@tinkazo.app?subject=Hola%20Tinkazo";
const OPINION = "https://tally.so/r/KpzoAA";
const CODIGO = "https://github.com/nema1502/tinkazo";
const INSTAGRAM = "https://www.instagram.com/tinkazo.app/";
const LINKEDIN = "https://www.linkedin.com/company/tinkazo";
const EQUIS = "https://x.com/tinkazoapp";

const DE_LECTURA = [
  "index.html",
  "juegos.html",
  "como-funciona.html",
  "historia.html",
  "marca.html",
  "seguridad.html",
  "precios.html",
  "terminos.html",
  "sorteo-para-meetup.html",
  "sorteo-en-clase.html",
  "sorteo-verificable.html",
  "ruleta-de-nombres.html",
  "sorteo-para-eventos.html",
];
const HERRAMIENTAS = ["c.html", "confirmar.html", "equipos.html", "evento.html", "lista.html", "n.html", "verificar.html"];

/** Lo que queda a la vista y lo que va plegado, en el orden pedido. */
const PIE = {
  lectura: {
    aLaVista: ["/juegos.html", "/como-funciona.html", "/precios.html", "/crear-campana.html", "/terminos.html", CORREO, OPINION],
    plegados: [
      "/historia.html",
      "/marca.html",
      "/seguridad.html",
      "/sorteo-para-meetup.html",
      "/sorteo-en-clase.html",
      "/sorteo-verificable.html",
      "/ruleta-de-nombres.html",
      "/sorteo-para-eventos.html",
      CODIGO,
      INSTAGRAM,
      LINKEDIN,
      EQUIS,
    ],
  },
  herramienta: {
    aLaVista: ["/juegos.html", "/como-funciona.html", "/precios.html", "/terminos.html", CORREO, OPINION],
    plegados: ["/historia.html", "/marca.html", "/seguridad.html", CODIGO, INSTAGRAM, LINKEDIN, EQUIS],
  },
};

const leer = (archivo: string): string => readFileSync(new URL(`../${archivo}`, import.meta.url), "utf8");

/** El `<nav class="pies">` de la página (con la clase pies-corto o sin ella), entero, o vacío si no tiene. */
const pieDe = (html: string): string => {
  const inicio = html.search(/<nav class="pies[ "]/);
  if (inicio < 0) return "";
  const fin = html.indexOf("</nav>", inicio);
  return html.slice(inicio, fin + "</nav>".length);
};

/** El pie partido en lo de la vista, la etiqueta de apertura del plegado y lo de adentro. */
const partes = (archivo: string) => {
  const pie = pieDe(leer(archivo));
  const desde = pie.indexOf("<details");
  const hasta = pie.indexOf("</details>");
  return {
    pie,
    aLaVista: pie.slice(0, desde),
    apertura: pie.slice(desde, pie.indexOf(">", desde) + 1),
    plegado: pie.slice(desde, hasta + "</details>".length),
  };
};

const hrefsDe = (trozo: string): string[] => [...trozo.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1] as string);

const CASOS = [
  ...DE_LECTURA.map((archivo) => [archivo, PIE.lectura] as const),
  ...HERRAMIENTAS.map((archivo) => [archivo, PIE.herramienta] as const),
];

describe("el pie corto", () => {
  it.each(CASOS)("%s: los enlaces a la vista van en el orden pedido, con cómo escribirnos justo después de Términos y la opinión al final", (archivo, esperado) => {
    expect(hrefsDe(partes(archivo).aLaVista)).toEqual(esperado.aLaVista);
  });

  it.each(CASOS)("%s: el resto queda plegado en Más páginas y no se pierde ningún destino", (archivo, esperado) => {
    const { pie, plegado } = partes(archivo);
    expect(plegado).toMatch(/^<details class="pies-mas"( open)?>/);
    expect(plegado).toContain('<summary data-i="navMasPaginas">Más páginas</summary>');
    expect(plegado).toContain('<div class="pies-lista">');
    expect(hrefsDe(plegado)).toEqual(esperado.plegados);
    expect(hrefsDe(pie)).toEqual([...esperado.aLaVista, ...esperado.plegados]);
    expect(pie.match(/<details/g)).toHaveLength(1);
  });

  it.each(CASOS)("%s: la opinión lleva su marca y no queda dentro del plegado, y Para empresas conserva la suya", (archivo) => {
    const { aLaVista, plegado } = partes(archivo);
    const opinion = aLaVista.match(/<a\b[^>]*href="https:\/\/tally\.so\/r\/KpzoAA"[^>]*>/)?.[0] ?? "";
    expect(opinion).toContain('data-feedback="pie"');
    expect(opinion).toContain('target="_blank"');
    expect(plegado).not.toContain("tally.so");
    const empresas = aLaVista.match(/<a\b[^>]*href="\/crear-campana\.html"[^>]*>/)?.[0];
    if (empresas !== undefined) expect(empresas).toContain("data-campana-enlace");
  });

  it.each(CASOS)("%s: la dirección para escribirnos se lee entera, y el lector la dice una sola vez", (archivo) => {
    const { pie, aLaVista } = partes(archivo);
    // Sin otro nombre aparte: lo que se ve es lo que se oye. Y en la misma pestaña, que abre un programa y no una página.
    expect(aLaVista).toContain(`<a href="${CORREO}" data-i="navEscribinos">Escribinos: hola@tinkazo.app</a>`);
    expect(pie.split("hola@tinkazo.app")).toHaveLength(3);
  });

  it.each(CASOS)("%s: el plegado nace abierto solo si adentro va la página actual", (archivo) => {
    const { apertura, plegado } = partes(archivo);
    const actualAdentro = /aria-current="page"/.test(plegado);
    expect(/\sopen\b/.test(apertura), "el plegado nace abierto sin la página actual adentro, o al revés").toBe(actualAdentro);
  });

  it.each(CASOS)("%s: el enlace del pie a la misma página la marca como la actual, y es el único", (archivo) => {
    const { pie } = partes(archivo);
    const propio = pie.match(new RegExp(`<a href="/${archivo.replace(".", "\\.")}"[^>]*>`))?.[0];
    const actuales = pie.match(/aria-current="page"/g) ?? [];
    if (propio === undefined) {
      expect(actuales).toHaveLength(0);
    } else {
      expect(propio).toContain('aria-current="page"');
      expect(actuales).toHaveLength(1);
    }
  });

  it("nacen abiertas justo las páginas que tienen su enlace adentro del plegado", () => {
    const abiertas = CASOS.map(([archivo]) => archivo).filter((archivo) => /\sopen\b/.test(partes(archivo).apertura));
    expect(abiertas.sort()).toEqual([
      "historia.html",
      "marca.html",
      "ruleta-de-nombres.html",
      "seguridad.html",
      "sorteo-en-clase.html",
      "sorteo-para-eventos.html",
      "sorteo-para-meetup.html",
      "sorteo-verificable.html",
    ]);
  });

  it("todo pie lleva el plegado y la clase pies-corto, menos los tres sueltos, que no llevan ninguno", () => {
    // La clase acota la letra y la fila del celular al pie corto (styles.css): un pie con plegado sin ella quedaría con
    // la letra de antes, y un pie suelto con ella cambiaría. Los sueltos son la página del celular, que se baja con los
    // datos de quien participa, la de armar una campaña, que en el sitio armado sale con el pie entero, y la vuelta de la
    // verificación, que es estática.
    const SUELTOS: Readonly<Record<string, readonly string[]>> = {
      "participar.html": ["/terminos.html"],
      "crear-campana.html": ["/terminos.html"],
      "public/verificado.html": ["/terminos.html", CORREO],
    };
    const paginas = [
      ...readdirSync(new URL("../", import.meta.url)).filter((f) => f.endsWith(".html")),
      ...readdirSync(new URL("../public/", import.meta.url)).filter((f) => f.endsWith(".html")).map((f) => `public/${f}`),
    ];
    const conPie = paginas.filter((f) => pieDe(leer(f)));
    expect(conPie.length).toBeGreaterThan(DE_LECTURA.length + HERRAMIENTAS.length);
    for (const archivo of conPie) {
      const pie = pieDe(leer(archivo));
      const apertura = pie.slice(0, pie.indexOf(">") + 1);
      const conPlegado = pie.includes('<details class="pies-mas"');
      expect(conPlegado, archivo).toBe(!(archivo in SUELTOS));
      if (archivo in SUELTOS) expect(hrefsDe(pie), archivo).toEqual(SUELTOS[archivo]);
      expect(/\bpies-corto\b/.test(apertura), archivo).toBe(conPlegado);
      if (!conPlegado) expect(pie, archivo).not.toContain("<details");
    }
    for (const archivo of [...DE_LECTURA, ...HERRAMIENTAS, ...Object.keys(SUELTOS)]) expect(conPie).toContain(archivo);
  });
});

describe("cómo escribirnos", () => {
  it("dice la dirección en los tres idiomas, sin prometer en cuánto contestamos", () => {
    expect([T.es.navEscribinos, T.en.navEscribinos, PT.navEscribinos]).toEqual(["Escribinos: hola@tinkazo.app", "Write to us: hola@tinkazo.app", "Escreva para a gente: hola@tinkazo.app"]);
  });

  it("las redes se llaman igual en los tres", () => {
    for (const textos of [T.es, T.en, PT]) expect([textos.navInstagram, textos.navLinkedin, textos.navX]).toEqual(["Instagram", "LinkedIn", "X"]);
  });
});

describe("el título del plegado", () => {
  it("está en los dos idiomas", () => {
    expect(T.es.navMasPaginas).toBe("Más páginas");
    expect(T.en.navMasPaginas).toBe("More pages");
  });
});
