// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { fechaLarga } from "../ui/monedas-vista";
import { FRASES_DEL_COSTO, porFrases, PT, textosPt } from "./pt";

const portada = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
/** Las claves de lo que se ve en la portada: la cabecera, sus secciones y el pie. */
const clavesDeLaPortada = (): string[] => {
  const donde = portada.querySelectorAll("header, .portada-only, footer");
  const claves = [...donde].flatMap((parte) =>
    [parte, ...parte.querySelectorAll("*")].flatMap((el) => ["data-i", "data-i-html", "data-i-aria"].map((a) => el.getAttribute(a))),
  );
  return [...new Set(claves.filter((k): k is string => k !== null))];
};

describe("el portugués", () => {
  it("tiene la portada entera, con su título, su descripción y el costo", () => {
    const claves = clavesDeLaPortada();
    expect(claves.length).toBeGreaterThan(90);
    const tiene = textosPt(T.es);
    // Lo que se suma a la portada se lee en español hasta que se traduzca. Pocas claves de margen, para no frenar otro cambio.
    const faltan = [...claves, "titPortada", "descPortada"].filter((k) => typeof tiene[k] !== "string");
    expect(faltan.length, `sin portugués: ${faltan.join(", ")}`).toBeLessThanOrEqual(3);
  });

  it("cada clave existe en español y conserva sus marcadores y sus enlaces", () => {
    const partes = (s: string): string[] => (s.match(/\{\w+\}|href="[^"]*"/g) ?? []).sort();
    for (const [clave, pt] of Object.entries(PT)) {
      const es = T.es[clave];
      expect(typeof es, clave).toBe("string");
      expect(partes(pt), clave).toEqual(partes(String(es)));
    }
  });

  it("se escribe con las reglas de la casa: sorteio, sin palabras de apuesta, sin punto y coma ni comillas angulares", () => {
    for (const s of [...Object.values(PT), ...Object.values(FRASES_DEL_COSTO)]) {
      expect(s).not.toMatch(/\b(?:rifas?|loterias?|apostas?|bilhetes?|bolão|cassino|tu|teu|tua)\b/iu);
      expect(s).not.toMatch(/[;\u00ab\u00bb\u00b7\u2013\u2014\u2190-\u21ff]/u);
    }
    expect([...(PT.titPortada ?? "")].length).toBeLessThanOrEqual(60);
    expect([...(PT.descPortada ?? "")].length).toBeGreaterThanOrEqual(120);
    expect([...(PT.descPortada ?? "")].length).toBeLessThanOrEqual(160);
  });

  it("la respuesta del costo se traduce frase por frase, y un precio que no conoce la deja entera en español", () => {
    expect(porFrases("Para más, usá un cupón. Retirar cuesta 50 centavos.", FRASES_DEL_COSTO)).toBe("Para fazer mais, use um cupom. Sacar custa 50 centavos.");
    expect(porFrases("Para más, usá un cupón. Retirar cuesta 80 centavos.", FRASES_DEL_COSTO)).toBeNull();
    // Un número con punto no corta la frase, y una palabra de los objetos de JavaScript no pasa por traducida.
    expect(porFrases("Cuesta 1.50 hoy.", { "Cuesta 1.50 hoy.": "Custa 1.50 hoje." })).toBe("Custa 1.50 hoje.");
    expect(porFrases("constructor", FRASES_DEL_COSTO)).toBeNull();
    expect(textosPt({ faq3a: "Ahora cuesta otra cosa." }).faq3a).toBeUndefined();
    // La de la portada publicada, con lo que hoy está prendido.
    const publicada =
      "Organizá gratis 5 veces cada mes, mientras haya lugar. Para más, usá un cupón. Si tu empresa sortea premios en dólares digitales, paga 2 % de los premios, con un mínimo de 1,50 dólares digitales, y 50 centavos por cada premio que se manda desde Tinkazo a quien gana. Participar, comprobar y recibir un premio son gratis siempre. Retirar cuesta 50 centavos.";
    expect(String(textosPt({ faq3a: publicada }).faq3a)).toMatch(/^Organize grátis 5 vezes por mês/);
    // Y la que trae el HTML de origen.
    expect(textosPt({ faq3a: portada.querySelector('[data-i="faq3a"]')?.textContent ?? "" }).faq3a).toBeTypeOf("string");
  });
});

describe("la portada en portugués", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    document.documentElement.dataset.tituloClave = "titPortada";
    document.body.dataset.vista = "portada";
    document.body.innerHTML =
      '<header><button id="l-btn" data-i-aria="langBtn">es</button><a id="nav" data-i="navJuegos"></a><div id="wallet-box"></div></header>' +
      '<h1 class="portada-only" data-i-html="h1"></h1><section class="portada-only"><b id="arriba" data-i="gameRace"></b><i id="falta" data-i="appTitle"></i></section>' +
      '<section class="app-only"><button id="juego" data-i="gameRace"></button><span id="boton" data-i="ctaGo"></span></section>' +
      '<div id="stadium"></div><p id="suelto" lang="en" data-i="connecting"></p><footer><a id="pie" data-i="navPrecios"></a></footer>';
  });
  let apagar = (): void => undefined;
  afterEach(() => {
    // La página de cada prueba sigue mirando el mismo documento: con español elegido ya no hace nada en las que siguen.
    apagar();
    vi.doUnmock("./pt");
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    document.body.innerHTML = "";
    delete document.body.dataset.vista;
    delete document.documentElement.dataset.tituloClave;
  });

  /** La página recién cargada, como la arranca src/main.ts. */
  async function abrirLaPagina(o: { navegador?: string; url?: string; vista?: string } = {}) {
    vi.stubGlobal("navigator", { language: o.navegador ?? "es-BO", userAgent: "Mozilla/5.0" });
    if (o.url) window.history.replaceState(null, "", o.url);
    if (o.vista) document.body.dataset.vista = o.vista;
    const i18n = await import("../i18n");
    const portadaPt = await import("./portada");
    const avisos = vi.fn();
    i18n.onLangChange(avisos);
    portadaPt.arrancarIdioma();
    apagar = () => i18n.setLang("es");
    return { ...i18n, ...portadaPt, avisos };
  }
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  /** Lo que se lee en la cabecera, la portada, la herramienta y el pie, y lo que dice el botón. */
  const dice = (): Array<string | null> => ["l-btn", "nav", "arriba", "juego", "pie"].map((id) => el(id).textContent);
  const EN_PT = ["pt", "Jogos", PT.gameRace, T.es.gameRace, PT.navPrecios];
  const EN_ES = ["es", T.es.navJuegos, T.es.gameRace, T.es.gameRace, T.es.navPrecios];

  it.each([
    ["con el navegador en portugués", { navegador: "pt-BR" }],
    ["con ?lang=pt", { url: "/?lang=pt" }],
  ])("%s se lee en portugués, y la herramienta que lleva adentro, en español", async (_, o) => {
    await abrirLaPagina(o);
    await vi.waitFor(() => expect(dice()).toEqual(EN_PT));
    expect(document.querySelector("h1")?.textContent).toBe("Sorteios justos, no telão.");
    expect(document.title).toBe(PT.titPortada);
    expect(el("l-btn").getAttribute("aria-label")).toBe(PT.langBtn);
    // Lo que falta se lee en español, y cada parte dice en qué idioma está. Lo que ya lo decía no se toca.
    expect(el("falta").textContent).toBe(T.es.appTitle);
    expect(document.documentElement.lang).toBe("pt-BR");
    expect([el("falta").lang, el("juego").lang, el("stadium").lang, el("suelto").lang]).toEqual(["es", "es", "es", "en"]);
    // Una ventana que se abre encima está en español.
    const ventana = document.createElement("div");
    document.body.append(ventana);
    await vi.waitFor(() => expect(ventana.lang).toBe("es"));
  });

  it("al abrir la herramienta sin recargar queda todo en español, cabecera incluida, y al volver a la portada se repone", async () => {
    const { t, getIdioma, alPintarLaPortada, avisos } = await abrirLaPagina({ navegador: "pt-BR" });
    // La cuenta de la cabecera, que se arma aparte.
    const cuenta = el("wallet-box");
    const pintarla = (): void => void (cuenta.textContent = t("cuentaEntrarAria", cuenta));
    alPintarLaPortada(pintarla);
    await vi.waitFor(() => expect(cuenta.textContent).toBe(PT.cuentaEntrarAria));
    expect(t("ctaGo")).toBe(T.es.ctaGo);

    document.body.dataset.vista = "app";
    await vi.waitFor(() => expect(dice()).toEqual(EN_ES));
    expect(cuenta.textContent).toBe(T.es.cuentaEntrarAria);
    expect([getIdioma(), document.documentElement.lang, document.title]).toEqual(["es", "es", T.es.titPortada]);
    expect(document.querySelectorAll("body [lang]")).toHaveLength(1);

    document.body.dataset.vista = "portada";
    await vi.waitFor(() => expect(dice()).toEqual(EN_PT));
    expect(cuenta.textContent).toBe(PT.cuentaEntrarAria);
    expect(document.title).toBe(PT.titPortada);
    // Nada de esto le avisó a la herramienta de un cambio de idioma: corrió solo al cargar.
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it("quien lo eligió y abre directo la herramienta la lee en español, y lo encuentra en la portada", async () => {
    localStorage.setItem("tinkazo.lang", "pt");
    const { avisos } = await abrirLaPagina({ vista: "app" });
    expect(dice()).toEqual(EN_ES);
    // Un texto que la herramienta cambió por su cuenta no se pisa.
    el("boton").textContent = "Otra cosa";
    document.body.dataset.vista = "portada";
    await vi.waitFor(() => expect(dice()).toEqual(EN_PT));
    expect(el("boton").textContent).toBe("Otra cosa");
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it("si termina de bajar con la herramienta ya abierta, no toca nada", async () => {
    let llega = (): void => undefined;
    let termino = (): void => undefined;
    const espera = new Promise<void>((r) => (llega = r));
    const bajo = new Promise<void>((r) => (termino = r));
    vi.doMock("./pt", async (original) => {
      await espera;
      const textos = await original();
      termino();
      return textos;
    });
    const { avisos } = await abrirLaPagina({ navegador: "pt-BR" });
    expect(el("l-btn").textContent).toBe("pt");
    document.body.dataset.vista = "app";
    await vi.waitFor(() => expect(dice()).toEqual(EN_ES));
    llega();
    // `dynamicImportSettled` no espera a una pieza de mentira. Si la prueba termina antes de que baje, lo que baja tarde le queda
    // puesto a la prueba que sigue.
    await bajo;
    await vi.dynamicImportSettled();
    expect(dice()).toEqual(EN_ES);
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it("si no baja, la página queda en español y el botón lo dice", async () => {
    vi.doMock("./pt", () => {
      throw new Error("sin red");
    });
    const { getIdioma } = await abrirLaPagina({ navegador: "pt-BR" });
    await vi.waitFor(() => expect(getIdioma()).toBe("es"), { timeout: 20_000 });
    expect(dice()).toEqual(EN_ES);
  });

  it("se elige en la lista de la portada, que avisa hasta dónde llega, y se cambia por otro sin dejar nada", async () => {
    const { iniciarSelector, getIdioma, getLang } = await abrirLaPagina({ url: "/?lang=en" });
    iniciarSelector();
    const elegir = async (id: string): Promise<void> => {
      el("l-btn").click();
      await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
      document.querySelector<HTMLElement>(`[data-idioma="${id}"]`)?.click();
    };
    el("l-btn").click();
    await vi.waitFor(() => expect(document.querySelectorAll("[data-idioma]")).toHaveLength(3));
    expect(document.querySelector('[data-idioma="pt"]')?.textContent).toContain("só na página inicial");
    document.querySelector<HTMLElement>('[data-idioma="pt"]')?.click();
    await vi.waitFor(() => expect(dice()).toEqual(EN_PT));
    expect([getIdioma(), getLang(), localStorage.getItem("tinkazo.lang")]).toEqual(["pt", "es", "pt"]);

    await elegir("en");
    expect(dice()).toEqual(["en", T.en.navJuegos, T.en.gameRace, T.en.gameRace, T.en.navPrecios]);
    expect([document.documentElement.lang, document.title, localStorage.getItem("tinkazo.lang")]).toEqual(["en", T.en.titPortada, "en"]);
    // Queda solo el que ya estaba escrito en la página.
    expect(document.querySelectorAll("body [lang]")).toHaveLength(1);
    // Y volver a la portada no repone el portugués.
    document.body.dataset.vista = "app";
    document.body.dataset.vista = "portada";
    await Promise.resolve();
    expect(el("nav").textContent).toBe(T.en.navJuegos);
  });

  it("t() dice lo traducido solo donde está puesto, y las fechas van con el idioma de la frase", async () => {
    const { t, getLang } = await abrirLaPagina({ navegador: "pt-BR" });
    await vi.waitFor(() => expect(t("navJuegos", el("arriba"))).toBe("Jogos"));
    expect(t("appTitle", el("arriba"))).toBe(T.es.appTitle);
    for (const clave of Object.keys(PT)) {
      expect(t(clave), clave).toBe(T.es[clave]);
      expect(t(clave, el("juego")), clave).toBe(T.es[clave]);
    }
    // Una fecha va adentro de una frase: mientras la frase esté en español, la fecha también.
    expect(fechaLarga(Date.UTC(2026, 11, 21, 16), getLang())).toMatch(/21 de diciembre de 2026/);
  });

  it("la marca del modo de la cabecera, que se arma aparte, está entera en portugués", () => {
    for (const clave of ["netTest", "netMain", "netTestHint", "netMainHint", "grifoOffTag", "grifoOffHint", "sealModeOtraRed"]) expect(PT[clave], clave).toBeTypeOf("string");
    // Y lo que se escribe en la caja de la cuenta dice dónde va: sin eso saldría en español adentro de la cabecera.
    const codigo = readFileSync("src/ui/wallet-ui.ts", "utf8");
    const pintarCuenta = codigo.slice(codigo.indexOf("function pintarCuenta()"), codigo.indexOf("async function showAccount()"));
    expect(pintarCuenta.match(/\bt\((?:"\w+"|modeNameKey\(network\.name\))\)/g)).toBeNull();
    expect(codigo).toContain("alPintarLaPortada(pintarCuenta)");
  });
});
