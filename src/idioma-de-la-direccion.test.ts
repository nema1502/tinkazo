// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quien llega con `?lang=` y sigue por el sitio sigue en ese idioma (#854): los enlaces no lo llevan, así que lo recuerda la pestaña.
 * Antes, con el navegador en alemán o en portugués, del inglés se pasaba al español al primer toque.
 */

const CLAVE = "tinkazo.lang";
const navegador = (language: string, userAgent = "Mozilla/5.0"): void => void vi.stubGlobal("navigator", { language, userAgent });

/** Abre una página del sitio en esta pestaña y dice en qué idioma la prefiere y con cuál arranca. */
async function abrir(direccion: string): Promise<[string, string]> {
  vi.resetModules();
  window.history.replaceState(null, "", direccion);
  const m = await import("./idioma");
  return [m.idiomaPreferido(), m.initialLang()];
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
});

describe("el idioma que pidió la dirección", () => {
  it.each(["de-DE", "fr-FR", "pt-BR", "es-BO", "en-US"])("con el navegador en %s, quien entra en inglés sigue en inglés", async (language) => {
    navegador(language);
    expect(await abrir("/como-funciona.html?lang=en")).toEqual(["en", "en"]);
    expect(await abrir("/juegos.html")).toEqual(["en", "en"]);
    expect(await abrir("/")).toEqual(["en", "en"]);
    // Y si otra dirección pide otro, vale el nuevo.
    expect(await abrir("/precios.html?lang=es")).toEqual(["es", "es"]);
    expect(await abrir("/juegos.html")).toEqual(["es", "es"]);
  });

  it("es de la pestaña: las demás siguen en el idioma del navegador", async () => {
    navegador("es-BO");
    await abrir("/?lang=en");
    expect(await abrir("/juegos.html")).toEqual(["en", "en"]);
    expect(localStorage.getItem(CLAVE)).toBeNull();
    sessionStorage.clear();
    expect(await abrir("/juegos.html")).toEqual(["es", "es"]);
  });

  it.each([
    ["un enlace recibido", "/como-funciona.html?lang=en"],
    ["una guía leída en el otro idioma, que lo agrega a lo que se toca", "/juegos.html?lang=en"],
  ])("a quien ya eligió idioma, %s le vale para esa página y no para lo que sigue", async (_, direccion) => {
    navegador("es-BO");
    localStorage.setItem(CLAVE, "es");
    expect(await abrir(direccion)).toEqual(["en", "en"]);
    expect(await abrir("/precios.html")).toEqual(["es", "es"]);
    expect(await abrir("/")).toEqual(["es", "es"]);
    expect(localStorage.getItem(CLAVE)).toBe("es");
  });

  it("si lo elige en otra pestaña, esta también lo toma en la página que sigue", async () => {
    navegador("de-DE");
    await abrir("/?lang=en");
    localStorage.setItem(CLAVE, "es");
    expect(await abrir("/juegos.html")).toEqual(["es", "es"]);
  });

  it("sin pedir nada, todo como siempre: lo desconocido se lee en español", async () => {
    navegador("de-DE");
    expect(await abrir("/")).toEqual(["es", "es"]);
    expect(await abrir("/?lang=de")).toEqual(["es", "es"]);
    expect(sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it("elegir otro idioma con el botón le gana, también si se vuelve a cargar la misma dirección", async () => {
    navegador("de-DE");
    await abrir("/juegos.html?lang=en&theme=dark#x");
    document.body.innerHTML = '<button id="l-btn" type="button">en</button>';
    const [{ alternarIdiomas }, { setLang }] = await Promise.all([import("./ui/idiomas"), import("./idioma")]);
    setLang("en");
    const boton = document.getElementById("l-btn") as HTMLButtonElement;
    boton.focus();
    alternarIdiomas(boton);
    document.querySelector<HTMLElement>('[data-idioma="es"]')?.click();
    expect(boton.textContent).toBe("es");
    // La dirección deja de pedir el que ya no quiere, y lo demás queda.
    expect(location.pathname + location.search + location.hash).toBe("/juegos.html?theme=dark#x");
    expect(await abrir(location.pathname + location.search)).toEqual(["es", "es"]);
    expect(await abrir("/precios.html")).toEqual(["es", "es"]);
  });

  // Los demás lugares donde se elige: el panel y la ventana de la cuenta, la pantalla de la llave y las dos cabeceras de la herramienta.
  it.each<[string, "en" | "es" | "pt", () => Promise<(l: "es") => void>]>([
    ["chooseLang", "en", async () => (await import("./idioma")).chooseLang],
    ["elegirIdioma, el del panel de la cuenta", "en", async () => (await import("./idiomas/portada")).elegirIdioma],
    ["elegirIdioma, saliendo del portugués", "pt", async () => (await import("./idiomas/portada")).elegirIdioma],
  ])("elegir con %s también suelta el de la dirección, y ni recargar ni volver Atrás lo reponen en la pestaña", async (_, entrada, traer) => {
    navegador("de-DE");
    const antes = `/?theme=dark&lang=${entrada}#sortear`;
    await abrir(antes);
    window.history.replaceState({ paso: 1 }, "", antes);
    (await traer())("es");
    expect(location.pathname + location.search + location.hash).toBe("/?theme=dark#sortear");
    expect(history.state).toEqual({ paso: 1 });
    expect(await abrir(location.pathname + location.search + location.hash)).toEqual(["es", "es"]);
    // Atrás, a una página que todavía lo lleva: vale ahí, porque lo dice su dirección, y lo que sigue va en lo elegido.
    await abrir(`/juegos.html?lang=${entrada}`);
    expect(await abrir("/precios.html")).toEqual(["es", "es"]);
  });

  it("elegir portugués también suelta el de la dirección", async () => {
    navegador("de-DE");
    await abrir("/?lang=en");
    (await import("./idiomas/portada")).elegirIdioma("pt");
    expect(location.search).toBe("");
    expect(await abrir("/")).toEqual(["pt", "es"]);
  });

  it("una dirección que no pide idioma queda tal cual, letra por letra", async () => {
    navegador("es-BO");
    await abrir("/?campana&red=oficial&x=a%20b");
    (await import("./idioma")).chooseLang("en");
    expect(location.search).toBe("?campana&red=oficial&x=a%20b");
  });

  it("una página metida adentro de otra no le cambia el idioma a la de afuera", async () => {
    navegador("pt-BR");
    vi.stubGlobal("parent", {});
    expect(await abrir("/participar.html?vista=previa&lang=es")).toEqual(["es", "es"]);
    vi.unstubAllGlobals();
    navegador("pt-BR");
    expect(await abrir("/")).toEqual(["pt", "es"]);
  });

  it("sin almacenamiento, la dirección vale igual y nada se rompe", async () => {
    navegador("de-DE");
    vi.stubGlobal("sessionStorage", undefined);
    vi.stubGlobal("localStorage", undefined);
    expect(await abrir("/?lang=en")).toEqual(["en", "en"]);
    expect(await abrir("/")).toEqual(["es", "es"]);
  });

  it("a quien rastrea el sitio la dirección limpia le sale en español, aunque antes haya abierto la de inglés", async () => {
    navegador("en-US", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)");
    expect(await abrir("/?lang=en")).toEqual(["en", "en"]);
    expect(await abrir("/")).toEqual(["es", "es"]);
  });
});
