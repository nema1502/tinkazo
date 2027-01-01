// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { T } from "./i18n";
import { paginaConNumeros, textosConSusNumeros } from "./numeros-en-las-paginas-build";

/**
 * Una empresa paga un precio fijo por su sorteo (docs/operacion.md, El precio fijo de una empresa). Acá se mira que el cobro de antes, un
 * porcentaje de los premios con un mínimo y dos tamaños de evento, no vuelva a ningún texto que lee la gente: las páginas, los
 * diccionarios, el blog, los correos y los archivos de texto que se publican.
 */
const YA_NO_SE_COBRA: readonly (readonly [string, RegExp])[] = [
  ["el 2 % de los premios", /(?<![\d.,:-])2\s?%(?=\s*(?:del?|of|sobre|con|with|y|and|,|\.|$))/iu],
  ["un porcentaje de los premios", /\bporcentaje\b|\bpercentage\b|\bper ?cent of\b|\bpor ciento\b/iu],
  ["una parte del total", /del total de los premios|of the prize total/iu],
  ["el mínimo de 1,50", /(?<![\d.,])1[.,]50(?!\d)/u],
  ["los 3 y los 5 dólares de un evento", /(?<![\d.,\w$]|\{)[35] (?:dólares|digital dollars|dollars)|US\$\s?[35](?![.,]?\d)/iu],
  ["los dos tamaños", /(?:hasta|up to) (?:150|300) (?:personas|people)|(?:hasta|up to) 150 (?:o|y|or|and)\b|(?<!\$)\{(?:chico|grande|porcentaje)\}/iu],
  ["los eventos que se compran juntos", /19[.,]99/u],
];

/** Las frases de un texto: lo que cuesta retirar tiene su propio mínimo, y se sabe por la frase entera. */
const frases = (texto: string): string[] => texto.split(/(?<=[.?!])\s+/u);
const SOBRE_RETIRAR = /retir|withdraw/iu;

function loDeAntes(texto: string): string[] {
  return frases(texto).flatMap((f) => YA_NO_SE_COBRA.filter(([cual, patron]) => patron.test(f) && !(cual.startsWith("el mínimo") && SOBRE_RETIRAR.test(f))).map(([cual]) => `${cual}: ${f.trim().slice(0, 140)}`));
}

const RAIZ = process.cwd();
const leer = (ruta: string): string => readFileSync(join(RAIZ, ruta), "utf8");
const archivos = (carpeta: string, sirve: (nombre: string) => boolean): string[] =>
  readdirSync(join(RAIZ, carpeta), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivos(`${carpeta}/${e.name}`, sirve) : sirve(e.name) ? [`${carpeta}/${e.name}`] : [],
  );

/** Lo que dice una página a quien la lee, también en sus plantillas y en lo que muestran los buscadores. */
function loQueDiceLaPagina(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const partes: string[] = [];
  const mirar = (raiz: ParentNode): void => {
    for (const e of raiz.querySelectorAll("p, li, h1, h2, h3, h4, a, button, span, td, th, summary, title, dt, dd, strong, small, figcaption")) partes.push((e.textContent ?? "").replace(/\s+/gu, " ").trim());
    for (const e of raiz.querySelectorAll("meta[content], [alt], [aria-label], [placeholder]")) for (const a of ["content", "alt", "aria-label", "placeholder"]) partes.push(e.getAttribute(a) ?? "");
    for (const e of raiz.querySelectorAll("template")) mirar(e.content);
  };
  mirar(doc);
  // Lo que se lee de Google como preguntas y respuestas.
  for (const e of doc.querySelectorAll('script[type="application/ld+json"]')) partes.push(e.textContent ?? "");
  return partes.join("\n\n").replace(/\n\n/gu, ". ");
}

/** Los textos escritos en un archivo de código, sin sus comentarios. */
function loEscrito(fuente: string): string[] {
  let enComentario = false;
  const lineas = fuente.split(/\r?\n/u).filter((l) => {
    const t = l.trim();
    if (enComentario) {
      if (t.includes("*/")) enComentario = false;
      return false;
    }
    if (t.startsWith("/*")) {
      enComentario = !t.includes("*/");
      return false;
    }
    return !t.startsWith("//");
  });
  // Un texto de verdad lleva al menos dos palabras: quedan afuera los estilos, las clases y los números sueltos.
  return lineas.flatMap((l) => [...l.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`|'((?:[^'\\]|\\.)*)'/gu)].map((m) => m[1] ?? m[2] ?? m[3] ?? "").filter((t) => /\p{L}{2,} \p{L}|\d (?:\p{L}|%)/u.test(t) && !/[:;] ?[\w.-]+%|px\b/u.test(t)));
}

describe("el precio de antes no vuelve a ningún texto", () => {
  it("en las páginas del sitio y del blog", () => {
    const paginas = [...readdirSync(RAIZ).filter((f) => f.endsWith(".html")), ...archivos("blog", (f) => f.endsWith(".html"))];
    expect(paginas).toContain("precios.html");
    expect(paginas.flatMap((p) => loDeAntes(loQueDiceLaPagina(leer(p))).map((x) => `${p}, ${x}`))).toEqual([]);
  });

  it("en los textos del código del sitio, de la sala y del servicio de comisiones, con sus correos", () => {
    const fuentes = ["src", "workers/sala/src", "workers/patrocinio/src", "workers/enlaces/src"]
      .flatMap((c) => archivos(c, (f) => f.endsWith(".ts") && !f.includes(".test.")))
      // El costo de un plan de equipo y lo que se dice de un juego no son lo que paga una empresa por su sorteo.
      .filter((f) => !/^src\/(?:games|ritmos)\//u.test(f));
    expect(fuentes).toContain("src/i18n.ts");
    expect(fuentes.flatMap((f) => loEscrito(leer(f)).flatMap(loDeAntes).map((x) => `${f}, ${x}`))).toEqual([]);
  });

  it("en los archivos de texto que se publican", () => {
    const publicos = archivos("public", (f) => /\.(?:txt|xml|webmanifest)$/u.test(f));
    expect(publicos.flatMap((f) => loDeAntes(leer(f)).map((x) => `${f}, ${x}`))).toEqual([]);
  });

  it("y los de antes no pasarían", () => {
    for (const antes of [
      "Tinkazo cobra a la empresa el 2 % del total de los premios.",
      "Si tu empresa sortea premios en dólares digitales, paga 2 % de los premios, con un mínimo de 1,50 dólares digitales.",
      "The company pays 2% of the prizes, with a minimum of 1.50 digital dollars.",
      "Paga a Tinkazo {p} del total de los premios, con un mínimo de {m}, antes de abrir la inscripción.",
      "Se cobra un porcentaje del total de los premios.",
      "La inscripción cuesta 3 dólares digitales hasta 150 personas y 5 hasta 300.",
      "It costs 5 digital dollars for up to 300 people.",
      "Cuesta {chico} hasta 150 personas y {grande} hasta 300.",
      "Diez sorteos por US$ 19,99.",
      "Cuesta US$ 5 por evento.",
    ]) {
      expect(loDeAntes(antes), antes).not.toEqual([]);
    }
  });

  it("y lo de ahora sí pasa", () => {
    for (const ahora of [
      "Organizar un sorteo con la marca de tu empresa cuesta US$ 6,99 o Bs 80, siempre lo mismo.",
      "Mandar cada premio en dólares cuesta US$ 1,99.",
      "Lo menos que se retira son 1,50 dólares digitales.",
      "For a company draw you pay US$ 6.99, for up to 250 people.",
    ]) {
      expect(loDeAntes(ahora), ahora).toEqual([]);
    }
  });
});

describe("Precios y Términos, armados como se publican", () => {
  const PRODUCCION = {
    VITE_RETIRO_COSTO: "0.50",
    VITE_RETIRO_CUENTA: cuentaDePrueba(1),
    VITE_PREMIO_COSTO: "1.99",
    VITE_COMISION_CUENTA: cuentaDePrueba(2),
    VITE_EVENTO_EMPRESA_PRECIO: "6.99",
    VITE_EVENTO_EMPRESA_PERSONAS: "250",
    VITE_EVENTO_EMPRESA_BS: "80",
  };

  it.each(["precios.html", "terminos.html"])("%s dice el precio de ahora y nada del de antes, en los dos idiomas", (pagina) => {
    const armada = paginaConNumeros(PRODUCCION, leer(pagina), T.es);
    const escrito = loQueDiceLaPagina(armada.html);
    expect(loDeAntes(escrito)).toEqual([]);
    for (const dicho of ["6,99", "Bs 80", "1,99", "250 personas"]) expect(escrito, dicho).toContain(dicho);
    for (const idioma of ["es", "en"] as const) {
      const textos = textosConSusNumeros(PRODUCCION, idioma, T[idioma], armada.claves);
      const todo = Object.values(textos).filter((t): t is string => typeof t === "string").join(" ");
      expect(loDeAntes(todo), idioma).toEqual([]);
    }
  });
});
