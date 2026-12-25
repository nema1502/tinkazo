// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Quiénes hacen Tinkazo y lo que necesita quien escribe una nota (#775): lo mismo en el sitio de siempre y en el nuevo, y en los dos idiomas. */
const leer = (archivo: string): string => readFileSync(archivo, "utf8");
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_SITIO.es }, en: Record<string, unknown> = { ...T.en, ...TEXTOS_SITIO.en };
const doc = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const caras = (archivo: string): [string, Document][] => [
  ["la de siempre", doc(leer(archivo))],
  ["la nueva", doc(paginaNueva(archivo, leer(archivo), { VITE_SITIO_NUEVO: "1" }, es) ?? expect.fail(`${archivo} no tiene cara nueva`))],
];
const parte = (d: Document, id: string): Element => d.getElementById(id) ?? expect.fail(`falta la sección ${id}`);
const llano = (e: Element | null | undefined): string => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Todo lo que se lee ahí, en un idioma. */
const enIdioma = (e: Element, de: Record<string, unknown>): string => [...e.querySelectorAll("[data-i]")].map((x) => String(de[x.getAttribute("data-i") ?? ""])).join(" ");

describe.each(caras("historia.html"))("quién lo hace, en la página %s", (_, d) => {
  const quien = parte(d, "quien");

  it("son tres, cada uno con su nombre, lo que cuida y su perfil público", () => {
    const tres = [...quien.querySelectorAll(".nota")].map((x) => [llano(x.querySelector("h3")), x.querySelector("a")?.getAttribute("href")]);
    expect(tres).toEqual([["Nicolás", "https://github.com/nema1502"], ["Guido", "https://github.com/GuidoSV7"], ["Moisés", "https://github.com/muimui69"]]);
    // Son los mismos que dice la guía para colaborar.
    for (const [, perfil] of tres) expect(leer("CONTRIBUTING.md")).toContain(`(${perfil})`);
    for (const p of quien.querySelectorAll(".nota [data-i]")) expect([llano(p), en[p.getAttribute("data-i") ?? ""]]).toEqual([es[p.getAttribute("data-i") ?? ""], expect.stringMatching(/^[\x20-\x7e]+$/)]);
  });

  it("cada perfil es un botón que se distingue de los otros al escucharlo, y abre aparte", () => {
    const enlaces = [...quien.querySelectorAll("a")];
    expect(enlaces.map(llano)).toEqual(["GitHub: nema1502", "GitHub: GuidoSV7", "GitHub: muimui69"]);
    for (const a of enlaces) expect([a.className, a.getAttribute("target"), a.getAttribute("rel")]).toEqual(["mini", "_blank", "noopener"]);
  });

  it("no lo cuenta uno solo, ni dice cargos ni que haya una empresa", () => {
    expect(enIdioma(quien, es)).toContain("lo hacemos tres personas");
    expect(enIdioma(quien, en)).toContain("Three of us build Tinkazo");
    expect(`${enIdioma(quien, es)} ${enIdioma(quien, en)}`).not.toMatch(/construyo yo|\bI build|\bCEO\b|\bCTO\b|director|gerente|jefe|manager|empresa|company/i);
  });
});

describe.each(caras("marca.html"))("lo de la prensa, en la página %s", (_, d) => {
  const prensa = parte(d, "prensa");

  it("está en el índice y va antes de la llama sin fondo", () => {
    expect(d.querySelector('nav a[href="#prensa"]')?.getAttribute("data-i")).toBe("maIrPrensa");
    expect(prensa.compareDocumentPosition(parte(d, "llama-titulo"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("dice desde cuándo está en vivo, quiénes lo hacen y qué no es, y se copia con un toque", () => {
    const boton = prensa.querySelector("[data-copiar]"), datos = d.getElementById(boton?.getAttribute("data-copiar") ?? "");
    expect(prensa.contains(datos)).toBe(true);
    expect(llano(datos)).toBe(es["maPrDatos"]);
    expect(es["maPrDatos"]).toMatch(/desde el 11 de noviembre de 2026.*tres personas.*No es una lotería ni un sitio de apuestas, y participar es gratis\./);
    expect(en["maPrDatos"]).toMatch(/since November 11, 2026.*Three people.*not a lottery or a betting site, and taking part is free\./);
    // La fecha es la del contrato en la red principal.
    expect(leer("docs/deployments.md")).toContain("| 2026-11-11 | mainnet |");
  });

  it("no repite las tres descripciones: baja a donde ya están, a los tres y al correo", () => {
    expect([...prensa.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#descripcion", "/historia.html#quien", "mailto:hola@tinkazo.app"]);
    expect(llano(parte(d, "descripcion"))).toBe(es["maSpDescT"]);
    for (const k of ["maSpD25", "maSpD50", "maSpD100"]) expect(llano(prensa)).not.toContain(es[k]);
  });

  it("no cuenta sorteos ni gente, ni dice que haya una empresa", () => {
    for (const de of [es, en]) {
      const dice = enIdioma(prensa, de);
      expect(dice.match(/\d+/g)).toEqual(["11", "2026"]);
      expect(dice).not.toMatch(/empresa|company|startup|cliente|customer|otros concursos/i);
    }
  });
});
