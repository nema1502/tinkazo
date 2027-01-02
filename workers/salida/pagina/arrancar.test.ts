// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { arrancar, conQueEmpieza, type Navegador } from "./arrancar";
import { LUGAR } from "./ayuda-de-pruebas";
import { LUGAR_DE_VERDAD } from "./lugares";
import { TEXTOS } from "./textos";

const CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ventana = (direccion: string, o: { ua?: string; huella?: boolean; adentro?: boolean; enInicio?: boolean } = {}): Navegador => ({
  location: new URL(direccion),
  navigator: { userAgent: o.ua ?? CHROME, credentials: { get: () => undefined }, standalone: o.enInicio === true },
  PublicKeyCredential: o.huella === false ? undefined : class {},
  top: o.adentro ? "la de afuera" : "ella",
  self: "ella",
});

describe("con qué empieza", () => {
  it.each(["https://salida.tinkazo.app/", "https://tinkazo.app/", "https://otra.salida.tinkazo.app/?destino=x#y"])("con la red de verdad, en %s pide la huella", (donde) => {
    expect(conQueEmpieza(LUGAR_DE_VERDAD, ventana(donde))).toEqual({ en: "inicio" });
  });

  it.each(["http://salida.tinkazo.app/", "https://salida-tinkazo.app/", "https://tinkazo.app.example.org/", "https://example.org/salida.tinkazo.app", "http://localhost:5190/"])("en %s no, y dice cuál es la suya", (donde) => {
    expect(conQueEmpieza(LUGAR_DE_VERDAD, ventana(donde))).toEqual({ en: "otro-lugar" });
  });

  it("con la red de prueba abre solo en la compu de quien prueba", () => {
    expect(conQueEmpieza(LUGAR, ventana("http://localhost:5190/"))).toEqual({ en: "inicio" });
    expect(conQueEmpieza(LUGAR, ventana("https://salida.tinkazo.app/"))).toEqual({ en: "otro-lugar" });
  });

  it("adentro de otra página no abre: la de afuera podría tapar lo que se confirma", () => {
    expect(conQueEmpieza(LUGAR_DE_VERDAD, ventana("https://salida.tinkazo.app/", { adentro: true }))).toEqual({ en: "otro-lugar" });
  });

  it.each([
    ["sin huellas", { huella: false }],
    ["el de adentro de Instagram", { ua: `${CHROME} Instagram 410.0.0.0` }],
    ["una vista de adentro de Android", { ua: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36" }],
    ["una vista de adentro de un iPhone", { ua: `${IPHONE} Mobile/15E148` }],
  ])("en un navegador %s dice cuál abrir", (_, o) => {
    expect(conQueEmpieza(LUGAR_DE_VERDAD, ventana("https://salida.tinkazo.app/", o))).toEqual({ en: "otro-navegador" });
  });

  it("guardada en la pantalla de un iPhone, pide la huella como siempre", () => {
    expect(conQueEmpieza(LUGAR_DE_VERDAD, ventana("https://salida.tinkazo.app/", { ua: `${IPHONE} Mobile/15E148`, enInicio: true }))).toEqual({ en: "inicio" });
  });
});

describe("arrancar", () => {
  afterEach(() => vi.unstubAllGlobals());
  const titulo = (): string | null | undefined => document.querySelector("#pagina h1")?.textContent;

  it("pinta la página en la lengua del navegador, sin pedirle nada a nadie", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("PublicKeyCredential", class {});
    Object.defineProperty(navigator, "credentials", { configurable: true, value: { get: vi.fn() } });
    for (const [lengua, dice] of [["es-BO", TEXTOS.es], ["pt-BR", TEXTOS.en]] as const) {
      vi.spyOn(navigator, "language", "get").mockReturnValue(lengua);
      document.body.innerHTML = '<div id="pagina"></div>';
      arrancar(LUGAR);
      expect(titulo()).toBe(dice.inicioT);
    }
    expect(navigator.credentials.get).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("donde no hay huellas lo dice, y desde ahí también se puede ayudar a otra persona", () => {
    Object.defineProperty(navigator, "credentials", { configurable: true, value: undefined });
    vi.spyOn(navigator, "language", "get").mockReturnValue("es");
    document.body.innerHTML = '<div id="pagina"></div>';
    arrancar(LUGAR);
    expect(titulo()).toBe(TEXTOS.es.otroNavegadorT);
    [...document.querySelectorAll("button")].find((b) => b.textContent === TEXTOS.es.ayudarBoton)?.click();
    expect(titulo()).toBe(TEXTOS.es.ayudarT);
  });
});
