// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TEXTOS_CAMPANA } from "./campana/textos";

/**
 * Lo que un chat muestra al pegar un enlace del sitio: título, texto e imagen. El chat lee el HTML y no corre nada, así que las tres
 * cosas van escritas en el archivo. Sin ellas el mensaje llega pelado y parece un engaño (#535).
 *
 * Las páginas salen de las entradas de `vite.config.ts`, también las que suma una variable (`n.html`, `costos.html`): una página nueva
 * sin su tarjeta frena acá. Las guías del blog se arman aparte y las mira `src/blog/blog.test.ts`.
 */
const RAIZ = process.cwd();
const SITIO = "https://tinkazo.app";

/** Las que no llevan tarjeta, con su motivo. */
const SIN_TARJETA: Readonly<Record<string, string>> = {
  "escucha.html": "es para elegir la música: ningún enlace del sitio lleva a ella, y se le pasa a mano a quien va a votar",
  "prueba/llave/index.html": "entra solo en una vista previa o en la revisión automática: nunca se publica",
};

const leer = (archivo: string): string => readFileSync(resolve(RAIZ, archivo), "utf8");
const entradas = (config: string): string[] => [...new Set([...config.matchAll(/["\w-]+: resolve\(__dirname, "([^"]+\.html)"\)/g)].map((m) => m[1] as string))].sort();
const PAGINAS = entradas(leer("vite.config.ts"));

/** La tarjeta de una página, leída como la lee un chat. */
function tarjeta(html: string): Record<"pestana" | "resumen" | "titulo" | "texto" | "imagen" | "tamano", string> {
  const cabecera = new DOMParser().parseFromString(html, "text/html").head;
  const meta = (cual: string): string => cabecera.querySelector(`meta[${cual}]`)?.getAttribute("content")?.trim() ?? "";
  return {
    pestana: cabecera.querySelector("title")?.textContent?.trim() ?? "",
    resumen: meta('name="description"'),
    titulo: meta('property="og:title"'),
    texto: meta('property="og:description"'),
    imagen: meta('property="og:image"'),
    tamano: meta('name="twitter:card"'),
  };
}

/** Lo que le falta a la tarjeta de una página, para decirlo entero y no de a uno. */
function faltantes(html: string): string[] {
  const t = tarjeta(html);
  const faltan = Object.entries(t).filter(([, v]) => !v).map(([k]) => `falta ${k}`);
  if (!t.imagen) return faltan;
  const imagen = URL.canParse(t.imagen) ? new URL(t.imagen) : null;
  // Un chat no completa una dirección a medias: va entera, y del sitio.
  if (imagen?.origin !== SITIO) return [...faltan, `la imagen no es del sitio: ${t.imagen}`];
  const archivo = resolve(RAIZ, "public", `.${imagen.pathname}`);
  return existsSync(archivo) && statSync(archivo).isFile() ? faltan : [...faltan, `la imagen no está en public: ${imagen.pathname}`];
}

describe("cada página que se comparte llega al chat con su tarjeta", () => {
  it("la lista trae todas las páginas de la raíz, y las excepciones existen", () => {
    const enLaRaiz = readdirSync(RAIZ).filter((f) => f.endsWith(".html"));
    expect(enLaRaiz.filter((f) => !PAGINAS.includes(f))).toEqual([]);
    expect(Object.keys(SIN_TARJETA).filter((f) => !PAGINAS.includes(f))).toEqual([]);
  });

  it.each(PAGINAS.filter((f) => !(f in SIN_TARJETA)))("%s tiene título, descripción y una imagen que existe", (archivo) => {
    expect(faltantes(leer(archivo))).toEqual([]);
  });

  it("una página sin tarjeta, con la imagen de otro sitio o con una que no está, frena", () => {
    const con = (imagen: string): string =>
      `<title>T</title><meta name="description" content="D"><meta property="og:title" content="T"><meta property="og:description" content="D"><meta property="og:image" content="${imagen}"><meta name="twitter:card" content="summary_large_image">`;
    expect(faltantes("<title>T</title>")).toEqual(["falta resumen", "falta titulo", "falta texto", "falta imagen", "falta tamano"]);
    expect(faltantes(con(`${SITIO}/og-enlace.jpg`))).toEqual([]);
    expect(faltantes(con("/og-enlace.jpg"))).toEqual(["la imagen no es del sitio: /og-enlace.jpg"]);
    expect(faltantes(con("https://example.org/og-enlace.jpg"))).toEqual(["la imagen no es del sitio: https://example.org/og-enlace.jpg"]);
    expect(faltantes(con(`${SITIO}/no-esta.jpg`))).toEqual(["la imagen no está en public: /no-esta.jpg"]);
  });
});

describe("el enlace para anotarse", () => {
  const html = leer("participar.html");

  it("dice de qué se trata y que no cuesta nada, sin prometer con qué se entra: eso cambia de un sorteo a otro", () => {
    expect(tarjeta(html)).toMatchObject({
      titulo: "Anotate gratis en este sorteo",
      texto: "Anotate desde tu celular. Participar no cuesta nada.",
      imagen: `${SITIO}/og-enlace.jpg`,
    });
  });

  it("la pestaña abre con el mismo título que después pone la página: no cambia a la vista", () => {
    const clave = new DOMParser().parseFromString(html, "text/html").documentElement.dataset.tituloClave ?? "";
    expect(clave).toBe("cpTituloPagina");
    expect(tarjeta(html).pestana).toBe(TEXTOS_CAMPANA.es[clave]);
  });

  it("sigue afuera de los buscadores", () => {
    expect(html).toContain('<meta name="robots" content="noindex" />');
  });
});
