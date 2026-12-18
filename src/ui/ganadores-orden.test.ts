// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * El contador de cuántos ganan se lee en el orden del idioma, también para el lector de pantalla y al copiar: en español
 * "Gana 1", en inglés "1 winner". Antes el inglés se daba vuelta solo a la vista, y el documento decía "winner 1".
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const dice = (): string => (document.querySelector(".nw-dice")?.textContent ?? "").replace(/\s+/g, " ").trim();

async function montar(lang: "es" | "en"): Promise<typeof import("../i18n")> {
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(leer("index.html"), "text/html").body.innerHTML;
  const i18n = await import("../i18n");
  i18n.setLang(lang);
  (await import("./ganadores")).montarGanadores();
  return i18n;
}

describe("el contador de cuántos ganan", () => {
  it("en inglés el número va antes de la palabra en el documento, y en español después", async () => {
    const i18n = await montar("en");
    expect(dice()).toBe("1 winner");
    i18n.setLang("es");
    expect(dice()).toBe("Gana 1");
    i18n.setLang("en");
    expect(dice()).toBe("1 winner");
  });

  it("la hoja no da vuelta el orden a la vista", () => {
    expect(leer("src/ficha.css")).not.toMatch(/\.nw-dice \{[^}]*row-reverse/);
  });
});
