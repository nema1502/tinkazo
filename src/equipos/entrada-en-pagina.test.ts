// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Sorteo para eventos lleva un botón que abre la herramienta con el registro de equipos a la vista. Con la bandera de los
 * equipos apagada (el repliegue de emergencia de `bandera.ts`) la herramienta no lo ofrece, así que la página tampoco: si no,
 * el botón llevaba a la herramienta de siempre, sin ningún panel.
 */
const html = readFileSync("sorteo-para-eventos.html", "utf8");

beforeEach(() => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
});

const seccion = (): HTMLElement | null => document.getElementById("btn-equipos")?.closest("section") ?? null;

describe("la entrada al registro de equipos en las páginas de lectura", () => {
  it("con la bandera apagada, la sección entera se esconde", async () => {
    const { esconderLaEntradaDeEquipos } = await import("./entrada-en-pagina");
    esconderLaEntradaDeEquipos(document, false);
    expect(seccion()?.hidden).toBe(true);
  });

  it("con la bandera prendida, queda a la vista", async () => {
    const { esconderLaEntradaDeEquipos } = await import("./entrada-en-pagina");
    esconderLaEntradaDeEquipos(document, true);
    expect(seccion()?.hidden).toBe(false);
  });

  it("las páginas de lectura la llaman al cargar", () => {
    expect(readFileSync("src/pagina.ts", "utf8")).toContain("esconderLaEntradaDeEquipos(document);");
  });
});
