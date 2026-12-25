// @vitest-environment jsdom
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { conElEnlaceAlBlog, paginaDelBlog, type Idioma } from "./en-el-build";

/**
 * Una página del blog abierta de verdad, con sus dos guiones: se lee en el idioma de su dirección (#780). El del navegador, o el
 * que la persona eligió antes, no la cambia ni la manda a otra: solo le ofrece la otra arriba, con un botón.
 */
const RAIZ = process.cwd();
const sacar: Array<() => void> = [];

async function abrir(i: Idioma, { navegador = "es-BO", elegido = "", consulta = "" } = {}): Promise<void> {
  vi.resetModules();
  const html = conElEnlaceAlBlog(paginaDelBlog(RAIZ, resolve(RAIZ, i === "en" ? "en" : "", "blog/luma.html"), T), i);
  const doc = new DOMParser().parseFromString(html, "text/html");
  document.documentElement.innerHTML = doc.documentElement.innerHTML;
  for (const a of doc.documentElement.attributes) document.documentElement.setAttribute(a.name, a.value);
  const suyos = Object.fromEntries(["langBtn", "navJuegos", "cuentaEntrar", "cuentaEntrarAria", "navComoUsa"].map((k) => [k, T[i][k]]));
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: {}, en: {}, [i]: suyos });
  document.body.append(textos);
  localStorage.clear();
  sessionStorage.clear();
  if (elegido) localStorage.setItem("tinkazo.lang", elegido);
  vi.spyOn(navigator, "language", "get").mockReturnValue(navegador);
  history.replaceState(null, "", `${i === "en" ? "/en" : ""}/blog/luma${consulta}`);
  // Lo que una página escucha se va con ella: acá el documento es el mismo en todas las pruebas.
  const oir = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((...a: Parameters<typeof oir>) => {
    sacar.push(() => document.removeEventListener(...a));
    oir(...a);
  });
  await import("../pagina");
  await import("./blog");
}
const boton = (): HTMLElement => document.getElementById("l-btn") as HTMLElement;
const aviso = (): HTMLAnchorElement | null => document.querySelector(".bl-otro a");
const opcion = (id: string): HTMLElement => document.querySelector(`[data-idioma="${id}"].idi-op`) as HTMLElement;
/** A dónde lleva un toque en un enlace, sin salir de la página de prueba. */
function tocar(a: HTMLElement): string {
  let destino = "";
  const frenar = (e: Event): void => {
    destino = ((e.target as Element).closest("a") as HTMLAnchorElement | null)?.href ?? "";
    e.preventDefault();
  };
  window.addEventListener("click", frenar);
  a.click();
  window.removeEventListener("click", frenar);
  if (!destino) return "";
  const u = new URL(destino);
  return u.pathname + u.search + u.hash;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  for (const s of sacar.splice(0)) s();
  vi.doUnmock("../ui/idiomas");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  for (const a of [...document.documentElement.attributes]) document.documentElement.removeAttribute(a.name);
  history.replaceState(null, "", "/");
});

describe("cada dirección se lee en su idioma", () => {
  it.each<[Idioma, string, string, string]>([
    ["es", "en-US", "", ""],
    ["es", "es-BO", "en", ""],
    ["es", "es-BO", "", "?lang=en"],
    ["en", "es-BO", "", ""],
    ["en", "en-US", "es", ""],
  ])("la página en %s, con el navegador en %s, elegido antes %s y %s en la dirección: queda en su idioma y ofrece la otra", async (i, navegador, elegido, consulta) => {
    await abrir(i, { navegador, elegido, consulta });
    expect(document.documentElement.lang).toBe(i);
    expect(boton().textContent).toBe(i);
    expect(document.querySelector("footer [data-i=navJuegos]")?.textContent).toBe(T[i].navJuegos);
    expect(document.querySelector(".pg-auth")?.textContent).toContain(T[i].cuentaEntrar);
    expect(location.pathname).toBe(i === "en" ? "/en/blog/luma" : "/blog/luma");
    // El aviso habla en el idioma de quien lo necesita, y es lo primero de la página.
    expect(aviso()?.textContent).toBe(i === "es" ? "Read this in English" : "Leer en español");
    expect(aviso()?.closest(".bl-otro")?.getAttribute("lang")).toBe(i === "es" ? "en" : "es");
    expect(aviso()?.closest(".bl-otro")?.hasAttribute("data-nosnippet")).toBe(true);
    expect(aviso()?.closest(".bl-otro")?.nextElementSibling).toBe(document.querySelector("main > section"));
    expect(tocar(aviso() as HTMLElement)).toBe(i === "es" ? "/en/blog/luma" : "/blog/luma");
  });

  it.each<[Idioma, string]>([["es", "es-BO"], ["es", "fr-FR"], ["en", "en-GB"]])("si la página en %s ya está en el idioma de quien la abre (%s), no hay aviso", async (i, navegador) => {
    await abrir(i, { navegador });
    expect(aviso()).toBeNull();
  });
});

describe("el botón de idioma lleva a la página par", () => {
  it.each<[Idioma, Idioma]>([["es", "en"], ["en", "es"]])("de %s a %s con un enlace de verdad, que conserva los parámetros y recuerda lo elegido", async (i, par) => {
    await abrir(i, { navegador: i, consulta: "?theme=dark&lang=es" });
    boton().click();
    await vi.waitFor(() => expect(opcion(par)).not.toBeNull());
    expect([opcion(par).tagName, opcion(par).getAttribute("role"), opcion(par).getAttribute("hreflang")]).toEqual(["A", "menuitemradio", par]);
    expect(opcion(i).tagName).toBe("BUTTON");
    expect(opcion(i).getAttribute("aria-checked")).toBe("true");
    const suya = opcion(par);
    expect(tocar(suya)).toBe(`${par === "en" ? "/en" : ""}/blog/luma?theme=dark`);
    expect(localStorage.getItem("tinkazo.lang")).toBe(par);
    // La página no se pinta a medias en el otro idioma mientras se va.
    expect(document.documentElement.lang).toBe(i);
  });

  it("con la barra espaciadora también, como los demás idiomas de la lista", async () => {
    await abrir("es");
    boton().click();
    await vi.waitFor(() => expect(opcion("en")).not.toBeNull());
    const en = opcion("en");
    en.focus();
    const click = vi.fn((e: Event) => e.preventDefault());
    en.addEventListener("click", click);
    en.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("elegir el idioma que ya se lee cierra la lista, lo recuerda y saca el aviso", async () => {
    await abrir("es", { navegador: "en-US" });
    boton().click();
    await vi.waitFor(() => expect(opcion("es")).not.toBeNull());
    opcion("es").click();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(localStorage.getItem("tinkazo.lang")).toBe("es");
    expect(aviso()).toBeNull();
  });
});

describe("lo que sigue va en el idioma en que se leyó", () => {
  const tecla = (): HTMLElement => document.querySelector("a.bl-tecla") as HTMLElement;
  const alPie = (): HTMLElement => document.querySelector('footer a[href="/juegos.html"]') as HTMLElement;

  it("quien leyó en inglés con el navegador en español sigue en inglés, en la herramienta y en las demás páginas", async () => {
    await abrir("en", { navegador: "es-BO", consulta: "?theme=dark" });
    expect(tocar(tecla())).toBe("/?traer=archivo&theme=dark&lang=en#sortear");
    expect(tocar(alPie())).toBe("/juegos.html?lang=en");
    expect(tocar(document.querySelector(".pg-auth") as HTMLElement)).toBe("/?lang=en#sortear");
    expect(tocar(document.querySelector('footer a[href="/en/blog"]') as HTMLElement)).toBe("/en/blog");
  });

  it("si ya es su idioma, las direcciones quedan limpias", async () => {
    await abrir("en", { navegador: "en-US" });
    expect([tocar(tecla()), tocar(alPie())]).toEqual(["/?traer=archivo#sortear", "/juegos.html"]);
  });
});
