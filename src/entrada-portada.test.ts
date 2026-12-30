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

it("cambiar de idioma con la cuenta ya bajada no deja la página mezclada: su diccionario no trae los textos de la portada nueva", async () => {
  vi.resetModules();
  const { usarTextos } = await import("./idioma");
  const { arrancarIdioma, elegirIdioma } = await import("./idiomas/portada");
  history.replaceState(null, "", "/?lang=es");
  document.body.dataset.vista = "portada";
  document.body.innerHTML = '<header><span data-i="navMas"></span></header><section class="portada-only"><h1 data-i="sH1"></h1></section>';
  usarTextos({ es: {}, en: {} });
  const textos = { es: { navMas: "Más", sH1: "Sorteos justos" }, en: { navMas: "More", sH1: "Fair draws" } };
  const pedir = vi.fn(async (l: "es" | "en") => textos[l]);
  await arrancarIdioma(pedir);
  // El roce en Entrar baja la cuenta, y con ella el diccionario entero, sin `sH1`.
  usarTextos({ es: { navMas: "Más" }, en: { navMas: "More" } });
  const leer = () => [...document.querySelectorAll("[data-i]")].map((e) => e.textContent);
  elegirIdioma("en");
  // Mientras baja, la página sigue entera en el idioma de antes.
  expect(leer()).toEqual(["Más", "Sorteos justos"]);
  await vi.waitFor(() => expect(leer()).toEqual(["More", "Fair draws"]));
  // Y la vuelta tampoco, aunque el diccionario haya cambiado después de bajar.
  usarTextos({ es: { navMas: "Más" }, en: { navMas: "More" } });
  elegirIdioma("es");
  expect(leer()).toEqual(["Más", "Sorteos justos"]);
  expect(pedir).toHaveBeenCalledTimes(2);
});

it("lo que se ve mientras baja la herramienta también lo entiende Chrome 87: ni :is, que descarta la regla entera, ni una ruedita que dependa de color-mix", () => {
  const css = readFileSync("src/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const reglas = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), cuerpo: m[2]! }));
  const mias = reglas.filter((r) => /data-vista="cargando"|data-tocado|\.topnav.*aria-busy|#wallet-box.*aria-busy/.test(r.selector));
  expect(mias.length).toBeGreaterThan(8);
  expect(mias.filter((r) => /:is\(|:where\(/.test(r.selector)).map((r) => r.selector)).toEqual([]);
  const rueditas = mias.filter((r) => r.cuerpo.includes("color-mix"));
  expect(rueditas).toHaveLength(2);
  for (const { selector, cuerpo } of rueditas) expect(cuerpo, selector).toMatch(/border: 3px solid transparent;[^]*border-color: color-mix/);
});
