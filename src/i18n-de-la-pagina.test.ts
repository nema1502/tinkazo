// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Una página con sus propios textos que baja el diccionario de la herramienta después no pierde los suyos. */
beforeEach(() => vi.resetModules());

describe("el diccionario de la herramienta en una página que ya tiene el suyo", () => {
  it("suma lo que falta y no pisa lo de la página, en los dos idiomas", async () => {
    const I = await import("./idioma");
    I.usarTextos({ es: { deEstaPagina: "Soy una empresa" }, en: { deEstaPagina: "I'm a company" } });
    const { T } = await import("./i18n");
    I.setLang("es");
    expect([I.texto("deEstaPagina"), I.texto("logoPoner")]).toEqual(["Soy una empresa", T.es.logoPoner]);
    I.setLang("en");
    expect([I.texto("deEstaPagina"), I.texto("logoPoner")]).toEqual(["I'm a company", T.en.logoPoner]);
  });

  it("en la herramienta es el mismo de siempre", async () => {
    const I = await import("./idioma"), { T } = await import("./i18n");
    expect(I.textos("es")).toBe(T.es);
  });
});
