// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * C\u00f3mo se usa con la herramienta por momentos (#626, parte 6): tres pasos, como los momentos, y ninguno nombra Otro sorteo
 * (los varios premios salen uno tras otro con un solo sello). Sin la bandera, las cuatro tarjetas de siempre.
 */
vi.mock("../contar", () => ({ contar: () => undefined }));
vi.mock("./siguiente", () => ({ pasoActual: () => 1 }));

const html = readFileSync("index.html", "utf8");

/** Todo el texto de las tarjetas, junto. */
const texto0 = (tarjetas: HTMLElement[]): string => tarjetas.map((li) => li.textContent ?? "").join(" ");

/** Las tarjetas que se ven, sin las escondidas. */
const aLaVista = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#como-panel .como-tarjeta")].filter((li) => !li.hidden);

async function abrir(conBandera: boolean, lang: "es" | "en" = "es"): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  if (conBandera) document.body.dataset.ficha = "momentos";
  else delete document.body.dataset.ficha;
  Element.prototype.scrollIntoView = () => undefined;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
  (await import("../i18n")).setLang(lang);
  const m = await import("./tutorial");
  m.initTutorial();
  m.abrirTutorial("button");
}

beforeEach(() => {
  delete document.body.dataset.ficha;
});

describe("C\u00f3mo se usa por momentos", () => {
  it("con la bandera son tres tarjetas, en los dos idiomas, y ninguna nombra Otro sorteo", async () => {
    for (const lang of ["es", "en"] as const) {
      await abrir(true, lang);
      const tarjetas = aLaVista();
      expect(tarjetas.length, lang).toBe(3);
      expect(document.getElementById("como-titulo")?.textContent).toBe(T[lang].momComoT);
      expect(document.getElementById("como-de")?.textContent).toBe((T[lang].momComoDe as string).replace("{i}", "1"));
      expect(tarjetas[1]?.querySelector("h4")?.textContent).toBe(T[lang].momComo2T);
      expect(tarjetas[1]?.querySelector(".como-nota")?.textContent).toBe(T[lang].momComo2N);
      expect(tarjetas[2]?.querySelector("h4")?.textContent).toBe(T[lang].momComo3T);
      // El consejo corto del paso de sellar, no la nota larga de las cuentas del paso 2 de siempre.
      expect(tarjetas[2]?.querySelector(".como-nota")?.textContent).toBe(T[lang].momComo3N);
      expect(texto0(tarjetas)).not.toContain(T[lang].como2N as string);
      const texto = tarjetas.map((li) => li.textContent ?? "").join(" ");
      expect(texto).not.toContain(T[lang].againSin as string);
    }
  });

  it("Est\u00e1s ac\u00e1 sigue al momento: los premios son el paso 2", async () => {
    vi.resetModules();
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    document.body.dataset.ficha = "momentos";
    document.querySelector<HTMLElement>("#sec-participants .ficha-hoja")!.dataset.momento = "premios";
    Element.prototype.scrollIntoView = () => undefined;
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    (await import("../i18n")).setLang("es");
    const m = await import("./tutorial");
    m.initTutorial();
    m.abrirTutorial("button");
    expect(document.querySelector('.como-tarjeta[aria-current="step"]')?.getAttribute("data-paso")).toBe("2");
  });

  it("con el tutorial abierto, Est\u00e1s ac\u00e1 sigue al momento que cambia", async () => {
    vi.resetModules();
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    document.body.dataset.ficha = "momentos";
    const hoja = document.querySelector<HTMLElement>("#sec-participants .ficha-hoja")!;
    hoja.dataset.momento = "lista";
    Element.prototype.scrollIntoView = () => undefined;
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    (await import("../i18n")).setLang("es");
    const m = await import("./tutorial");
    m.initTutorial();
    // Las tarjetas ya son tres desde que se arma, aunque nadie lo haya abierto.
    expect(document.getElementById("como-titulo")?.textContent).toBe(T.es.momComoT);
    m.abrirTutorial("button");
    expect(document.querySelector('.como-tarjeta[aria-current="step"]')?.getAttribute("data-paso")).toBe("1");
    hoja.dataset.momento = "premios";
    document.dispatchEvent(new CustomEvent("tinkazo:momento", { detail: { momento: "premios" } }));
    expect(document.querySelector('.como-tarjeta[aria-current="step"]')?.getAttribute("data-paso")).toBe("2");
  });

  it("sin la bandera quedan las cuatro de siempre", async () => {
    await abrir(false);
    expect(aLaVista().length).toBe(4);
    expect(document.getElementById("como-titulo")?.textContent).toBe(T.es.comoT);
    expect(document.getElementById("como-de")?.textContent).toBe("1 de 4");
  });

  it("con la bandera, los números sobre los controles son los de las tres tarjetas", () => {
    const css = readFileSync("src/ficha.css", "utf8");
    const regla = (selector: string): string => {
      const i = css.indexOf(`${selector} {`);
      expect(i, selector).toBeGreaterThanOrEqual(0);
      return css.slice(i, css.indexOf("}", i));
    };
    const m = 'body[data-ficha="momentos"][data-mapa="1"]';
    // 1 la hoja (Pegar lista, como siempre), 2 la mesa (el primer renglón de los premios), 3 sellar y sortear: la tecla de sellar
    // y la de sortear.
    expect(regla(`${m} #momento-premios-filas > li:first-child::before`)).toContain('content: "2"');
    expect(regla(`${m} #btn-freeze::before`)).toContain('content: "3"');
    expect(regla(`${m} #btn-draw::before`)).toContain('content: "3"');
    // No hay cuarta tarjeta: el 4 de siempre no está.
    expect(regla(`${m} :is(#btn-again-sin, #btn-proof)::before`)).toContain("content: none");
    // Mientras la tecla lleva la acción de la red, sigue sin número.
    expect(regla(`${m} #btn-freeze.red-accion::before`)).toContain("content: none");
  });

  it("las claves nuevas existen en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momComoT", "momComoDe", "momComo2T", "momComo2B", "momComo2N", "momComo3T", "momComo3B", "momComo3N"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2013]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
