// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * El botón de idioma de la cabecera (issues 265 y 673): uno solo por página, con el idioma de ahora, que abre la lista de
 * `src/ui/idiomas.ts`. Cómo se ve lo cuida src/marca-del-modo.test.ts.
 *
 * La primera parte lee los HTML de la raíz tal como quedan antes de que corra el JavaScript. La segunda arma una cabecera con
 * el markup de una página de verdad y maneja el botón y la lista como lo haría una persona. El portugués, que está solo en
 * la portada, se prueba en src/idiomas/pt.test.ts.
 */

/** Las páginas de la raíz que no llevan cabecera ni, por lo tanto, botón de idioma. */
const SIN_CABECERA = ["escucha.html", "vivo.html"];

const leer = (pagina: string): Document => new DOMParser().parseFromString(readFileSync(pagina, "utf8"), "text/html");

describe("el botón de idioma en las páginas de la raíz", () => {
  const paginas = readdirSync(".").filter((f) => f.endsWith(".html")).sort();
  const conCabecera = paginas.filter((p) => !SIN_CABECERA.includes(p));

  it("toda página trae un solo nav de idiomas con un solo botón, el mismo en todas, salvo las que no llevan cabecera", () => {
    // Ninguna se saltea en silencio: una página nueva sin el botón hace fallar esta prueba hasta que se la arregle o se la
    // sume a SIN_CABECERA.
    expect(conCabecera.length).toBeGreaterThanOrEqual(20);
    for (const pagina of conCabecera) {
      const doc = leer(pagina);
      const navs = doc.querySelectorAll("nav.langs");
      expect(navs, pagina).toHaveLength(1);
      expect(navs[0]?.children, pagina).toHaveLength(1);
      expect(navs[0]?.firstElementChild?.outerHTML, pagina).toBe(
        '<button id="l-btn" type="button" aria-haspopup="menu" aria-expanded="false" data-i-aria="langBtn" aria-label="Idioma: Español">es</button>',
      );
    }
    for (const pagina of SIN_CABECERA) expect(leer(pagina).getElementById("l-btn"), pagina).toBeNull();
  });

  it("el nombre del botón está en los dos idiomas y dice el idioma con su propio nombre", () => {
    expect(T.es.langBtn).toBe("Idioma: Español");
    expect(T.en.langBtn).toBe("Language: English");
  });
});

/** Los textos que le ponen a la página de prueba: los del diccionario, como los pone el armado en cada una. */
const CLAVES = ["langBtn", "navJuegos", "cuentaEntrar", "cuentaEntrarAria", "navComoUsa", "ctaDemo"];

const boton = (): HTMLButtonElement => document.getElementById("l-btn") as HTMLButtonElement;
const lista = (): HTMLElement | null => document.querySelector('[role="menu"]');
const opcion = (id: string): HTMLButtonElement => document.querySelector(`[data-idioma="${id}"]`) as HTMLButtonElement;
const tecla = (key: string): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
};

/** Toca el botón y espera a que la lista, que baja aparte, esté puesta. */
async function abrir(): Promise<void> {
  boton().click();
  await vi.waitFor(() => expect(lista()).not.toBeNull());
}

async function montar(): Promise<typeof import("./idioma")> {
  await import("./pagina");
  return import("./idioma");
}

describe("elegir el idioma en una página armada por src/pagina.ts", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    // jsdom no tiene matchMedia: la página consulta movimiento reducido y hover (estilos-atencion.ts).
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const elegir = (l: "es" | "en") => Object.fromEntries(CLAVES.map((k) => [k, T[l][k]]));
    document.body.innerHTML =
      `<header><div class="bar">${leer("juegos.html").querySelector("nav.langs")?.outerHTML}</div></header>` +
      `<main><p id="juegos" data-i="navJuegos">Juegos</p><button id="afuera">Otra cosa</button></main>` +
      `<footer><a id="pie" data-i="navJuegos">Juegos</a></footer>` +
      `<script type="application/json" id="textos">${JSON.stringify({ es: elegir("es"), en: elegir("en") })}</script>`;
    window.history.replaceState(null, "", "/?lang=es");
  });

  afterEach(() => {
    vi.doUnmock("./ui/idiomas");
    vi.resetModules();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
  });

  it("el botón abre una lista con cada idioma en su propio nombre, sin banderas, y marca el de ahora", async () => {
    await montar();
    await abrir();
    expect(boton().getAttribute("aria-expanded")).toBe("true");
    expect(boton().getAttribute("aria-controls")).toBe(lista()?.id);
    const opciones = [...(lista()?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    expect(opciones.map((o) => [o.lang, o.querySelector(".idi-nombre")?.firstChild?.textContent, o.getAttribute("aria-checked")])).toEqual([
      ["es", "Español", "true"],
      ["en", "English", "false"],
    ]);
    expect(lista()?.textContent).not.toMatch(/\p{Regional_Indicator}/u);
    expect(document.activeElement).toBe(opcion("es"));
  });

  it("elegir inglés pinta la página y el botón, lo recuerda, cierra la lista y devuelve el foco al botón", async () => {
    await montar();
    await abrir();
    opcion("en").click();
    expect(lista()).toBeNull();
    expect(boton().textContent).toBe("en");
    expect(boton().getAttribute("aria-label")).toBe("Language: English");
    expect(boton().getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("juegos")?.textContent).toBe(T.en.navJuegos);
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem("tinkazo.lang")).toBe("en");
    expect(document.activeElement).toBe(boton());
  });

  it("con el teclado: las flechas dan la vuelta, Inicio y Fin van a las puntas, y Escape cierra con el foco en el botón", async () => {
    await montar();
    await abrir();
    tecla("ArrowUp");
    expect(document.activeElement).toBe(opcion("en"));
    tecla("ArrowDown");
    expect(document.activeElement).toBe(opcion("es"));
    tecla("End");
    expect(document.activeElement).toBe(opcion("en"));
    tecla("Home");
    expect(document.activeElement).toBe(opcion("es"));
    tecla("Escape");
    expect(lista()).toBeNull();
    expect(document.activeElement).toBe(boton());
    // Tab también la cierra y sigue desde el botón, sin atrapar a nadie.
    await abrir();
    expect(tecla("Tab").defaultPrevented).toBe(false);
    expect(lista()).toBeNull();
    expect(document.activeElement).toBe(boton());
  });

  it("un segundo toque en el botón o un toque afuera la cierran, y el de afuera no se lleva el foco", async () => {
    await montar();
    await abrir();
    boton().click();
    await vi.waitFor(() => expect(lista()).toBeNull());
    await abrir();
    const afuera = document.getElementById("afuera") as HTMLButtonElement;
    afuera.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(lista()).toBeNull();
    expect(document.activeElement).not.toBe(boton());
  });

  it("si la lista llega cuando la persona ya está en otra cosa, no se abre", async () => {
    await montar();
    boton().click();
    const afuera = document.getElementById("afuera");
    afuera?.focus();
    await vi.dynamicImportSettled();
    expect(lista()).toBeNull();
    expect(document.activeElement).toBe(afuera);
  });

  it("si la lista no se puede bajar, el botón igual pasa al otro idioma y vuelve", async () => {
    vi.doMock("./ui/idiomas", () => {
      throw new Error("sin red");
    });
    await montar();
    boton().click();
    await vi.waitFor(() => expect(boton().textContent).toBe("en"));
    expect(boton().ariaBusy).toBeNull();
    boton().click();
    await vi.waitFor(() => expect(boton().textContent).toBe("es"));
  });

  it("si la lista no se puede bajar, quien lee en portugués pasa al español y no al inglés", async () => {
    vi.doMock("./ui/idiomas", () => {
      throw new Error("sin red");
    });
    await montar();
    boton().textContent = "pt";
    boton().click();
    await vi.waitFor(() => expect(boton().ariaBusy).toBeNull());
    expect([boton().textContent, localStorage.getItem("tinkazo.lang")]).toEqual(["es", "es"]);
  });

  /** Mala señal: la lista empieza a bajar y llega recién cuando la prueba dice. */
  function demorarLaLista(): { llega: () => void; pedida: Promise<void> } {
    let llega = (): void => undefined;
    let pedir = (): void => undefined;
    const pedida = new Promise<void>((r) => (pedir = r));
    const espera = new Promise<void>((r) => (llega = r));
    vi.doMock("./ui/idiomas", async (original) => {
      pedir();
      await espera;
      return original();
    });
    return { llega: () => llega(), pedida };
  }

  it("con mala señal, dos toques seguidos abren la lista una vez y no la cierran", async () => {
    const { llega, pedida } = demorarLaLista();
    await montar();
    boton().click();
    expect(boton().ariaBusy).toBe("true");
    boton().click();
    await pedida;
    llega();
    await vi.waitFor(() => expect(lista()).not.toBeNull());
    await vi.dynamicImportSettled();
    expect(lista()).not.toBeNull();
    expect(boton().ariaBusy).toBeNull();
    // Y el toque siguiente cuenta de nuevo.
    boton().click();
    await vi.waitFor(() => expect(lista()).toBeNull());
  });

  it("si la lista tarda, el idioma no cambia solo: se espera, y a los ocho segundos se puede tocar de nuevo", async () => {
    const { llega } = demorarLaLista();
    await montar();
    vi.useFakeTimers();
    try {
      boton().click();
      await vi.advanceTimersByTimeAsync(7900);
      expect([boton().textContent, boton().ariaBusy]).toEqual(["es", "true"]);
      await vi.advanceTimersByTimeAsync(200);
      expect([boton().textContent, boton().ariaBusy, localStorage.getItem("tinkazo.lang")]).toEqual(["es", null, null]);
    } finally {
      vi.useRealTimers();
      llega();
      // Que termine de bajar acá: si no, la prueba de al lado la encuentra lista.
      await vi.dynamicImportSettled();
    }
    // Ya bajó: el toque siguiente la abre.
    await abrir();
  });

  it("fuera de la portada quien eligió portugués lee todo en español, cabecera incluida, y la lista no lo ofrece", async () => {
    window.history.replaceState(null, "", "/");
    localStorage.setItem("tinkazo.lang", "pt");
    await montar();
    expect([boton().textContent, document.documentElement.lang]).toEqual(["es", "es"]);
    expect(document.getElementById("pie")?.textContent).toBe(T.es.navJuegos);
    expect(document.querySelector("header .cuenta-chip")?.getAttribute("aria-label")).toBe(T.es.cuentaEntrarAria);
    // Lo que eligió no se pierde: en la portada lo vuelve a leer.
    expect(localStorage.getItem("tinkazo.lang")).toBe("pt");
    await abrir();
    expect([...(lista()?.querySelectorAll<HTMLElement>("[data-idioma]") ?? [])].map((o) => o.dataset.idioma)).toEqual(["es", "en"]);
  });
});

describe("el idioma con que arranca la página", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  const arranca = async (o: { url?: string; guardado?: string; navegador?: string; ua?: string }): Promise<[string, string]> => {
    window.history.replaceState(null, "", `/${o.url ?? ""}`);
    if (o.guardado) localStorage.setItem("tinkazo.lang", o.guardado);
    vi.stubGlobal("navigator", { language: o.navegador ?? "", userAgent: o.ua ?? "Mozilla/5.0" });
    const m = await import("./idioma");
    return [m.idiomaPreferido(), m.initialLang()];
  };

  // Lo que la persona prefiere, que la portada usa (src/idiomas/portada.ts), y con qué arranca cualquier otra página: solo la
  // portada está en portugués, así que las demás (la del celular de quien escanea un QR, por ejemplo) van enteras en español.
  it.each([
    [{ navegador: "pt-BR" }, "pt", "es"],
    [{ navegador: "pt" }, "pt", "es"],
    [{ navegador: "en-US" }, "en", "en"],
    [{ navegador: "es-BO" }, "es", "es"],
    // Un idioma que no está en la lista, y uno que empieza parecido.
    [{ navegador: "fr-FR" }, "es", "es"],
    [{ navegador: "enm" }, "es", "es"],
    [{ navegador: "" }, "es", "es"],
    // Lo que la persona eligió vale más que el navegador, y el enlace vale más que los dos.
    [{ navegador: "en-US", guardado: "pt" }, "pt", "es"],
    [{ navegador: "pt-BR", guardado: "es" }, "es", "es"],
    [{ navegador: "es-BO", guardado: "en", url: "?lang=pt" }, "pt", "es"],
    [{ url: "?lang=pt-BR" }, "pt", "es"],
    [{ url: "?lang=xx", guardado: "en" }, "en", "en"],
    // Un buscador lee la dirección limpia en español y pide los otros en la dirección.
    [{ navegador: "en-US", ua: "Googlebot/2.1" }, "es", "es"],
    [{ navegador: "en-US", ua: "Googlebot/2.1", url: "?lang=pt" }, "pt", "es"],
  ])("%o prefiere %s y arranca en %s", async (o, prefiere, arrancaEn) => {
    expect(await arranca(o)).toEqual([prefiere, arrancaEn]);
  });
});
