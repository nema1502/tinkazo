// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { elegirIdioma, arrancarIdioma } from "./idiomas/portada";
import { usarTextos } from "./idioma";

it("la entrada de la portada no trae la herramienta ni su diccionario de entrada", () => {
  const html = readFileSync("index.html", "utf8");
  const entrada = /src="\/(src\/[^" ]+.ts)"/.exec(html)?.[1];
  const codigo = readFileSync(entrada!, "utf8");
  expect(codigo.match(/^import .*from "\.\/(i18n|ui\/freeze|ui\/draw)"/gm)).toBeNull();
  expect(codigo).toContain('import("./main")');
});

it("pide solo los textos del idioma visible y aguarda al siguiente sin borrar lo que se lee", async () => {
  history.replaceState(null, "", "/?lang=en");
  document.body.innerHTML = '<header><span data-i="navMas"></span></header>';
  document.body.dataset.vista = "portada";
  usarTextos({ es: {}, en: {} });
  const pedir = vi.fn(async (lang: string) => ({ navMas: lang === "es" ? "Más" : "More" }));
  await arrancarIdioma(pedir);
  expect(pedir.mock.calls).toEqual([["en"]]);
  expect(document.body.textContent).toBe("More");
  elegirIdioma("es");
  expect(document.body.textContent).toBe("More");
  await vi.waitFor(() => expect(document.body.textContent).toBe("Más"));
  elegirIdioma("en");
  expect(document.body.textContent).toBe("More");
  expect(pedir.mock.calls).toEqual([["en"], ["es"]]);
});

it("la herramienta respeta la elección pendiente al abrir Mis sorteos y al volver", async () => {
  vi.resetModules();
  const { usarTextos, getLang, initialLang } = await import("./idioma");
  const { arrancarIdioma, elegirIdioma } = await import("./idiomas/portada");
  history.replaceState(null, "", "/?lang=en&theme=dark");
  document.body.dataset.vista = "portada";
  document.body.innerHTML = '<header><span data-i="navMas"></span></header>';
  let llega!: (d: Record<string, string>) => void;
  const lento = new Promise<Record<string, string>>((r) => { llega = r; });
  await arrancarIdioma(async (l) => l === "en" ? { navMas: "More" } : lento);
  elegirIdioma("es");
  expect(location.search).toBe("?theme=dark");
  expect(localStorage.getItem("tinkazo.lang")).toBe("es");
  document.body.dataset.vista = "app";
  usarTextos({ es: { navMas: "Más" }, en: { navMas: "More" } });
  arrancarIdioma();
  expect(getLang()).toBe("es");
  llega({ navMas: "Más" });
  await lento;
  document.body.dataset.vista = "portada";
  expect(document.body.textContent).toBe("Más");
  expect(initialLang()).toBe("es");
});
