// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * La página del evento tiene su Compartir (docs/ux.md, principio 10): un botón que manda el enlace de la página con
 * una línea que dice qué es, en lugar del enlace suelto del pie.
 */

const abiertas: string[] = [];

beforeEach(() => {
  vi.resetModules();
  abiertas.length = 0;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return { opener: null };
  });
  document.body.innerHTML = '<div><button id="ev-compartir"></button></div>';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("compartir el evento", () => {
  it("deja una sola región vacía preparada antes de copiar", async () => {
    const { enlazarCopiar, enlazarCompartir } = await import("./evento-compartir");
    const boton = document.querySelector("button")!;
    const copiar = document.createElement("button");
    boton.after(copiar);
    enlazarCompartir(boton, () => "Feria");
    enlazarCopiar(copiar);
    const avisos = document.querySelectorAll(".ev-aviso[role=status]");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]?.textContent).toBe("");
  });

  it("dentro de una app sin portapapeles copia el enlace solo con el respaldo", async () => {
    const { enlazarCopiar } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const boton = document.querySelector("button")!;
    const ejecutar = vi.fn((orden: string) => {
      const campo = document.querySelector("textarea")!;
      return orden === "copy" && campo.value.slice(campo.selectionStart, campo.selectionEnd) === location.href;
    });
    vi.stubGlobal("navigator", { clipboard: undefined });
    Object.defineProperty(document, "execCommand", { configurable: true, value: ejecutar });
    try {
      enlazarCopiar(boton);
      const aviso = document.querySelector(".ev-aviso");
      boton.click();
      await vi.waitFor(() => expect(ejecutar).toHaveBeenCalledWith("copy"));
      await vi.waitFor(() => expect(aviso?.textContent).toBe(T.es.evCopiado));
      expect(document.querySelector("textarea")).toBeNull();
      expect(abiertas).toEqual([]);
    } finally {
      Reflect.deleteProperty(document, "execCommand");
    }
  });

  it("con nombre y sin nombre, el mensaje dice qué es y lleva el enlace", async () => {
    const { mensajeDelEvento } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    expect(mensajeDelEvento("Feria", "https://tinkazo.app/evento.html#x", "es")).toContain("Feria");
    expect(mensajeDelEvento("Feria", "https://tinkazo.app/evento.html#x", "es")).toContain("https://tinkazo.app/evento.html#x");
    expect(mensajeDelEvento("", "https://tinkazo.app/evento.html#x", "en")).toContain("https://tinkazo.app/evento.html#x");
    expect(mensajeDelEvento("", "u", "es")).not.toContain("{titulo}");
    // Cuántos van sin guardar, si hay alguno.
    expect([mensajeDelEvento("Feria", "u", "es", { de: 3, sin: 1 }), mensajeDelEvento("", "u", "es", { de: 2, sin: 2 })]).toEqual(["Mirá cómo salió. Feria, 1 sin guardar: u", "Mirá cómo salió el evento, sin guardar: u"]);
    expect([mensajeDelEvento("Feria", "u", "en", { de: 3, sin: 1 }), mensajeDelEvento("", "u", "en", { de: 2, sin: 2 })]).toEqual(["See how it turned out. Feria, 1 unsaved: u", "See how the event turned out, unsaved: u"]);
    expect(mensajeDelEvento("Feria", "u", "es", { de: 3, sin: 0 })).toBe(mensajeDelEvento("Feria", "u", "es"));
    // En un orden de turnos nadie gana: el mensaje sirve para los dos.
    for (const l of ["es", "en"] as const) for (const x of ["Feria", ""]) expect(mensajeDelEvento(x, "u", l)).not.toMatch(/gan[óo]|\bwon\b/i);
  });

  it("un título con la marca del enlace no la reemplaza: el mensaje lleva el enlace verdadero", async () => {
    const { mensajeDelEvento } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const enlace = "https://tinkazo.app/evento.html#x";
    const texto = mensajeDelEvento("{enlace}", enlace, "es");
    expect(texto).toContain("{enlace}");
    expect(texto).toContain(enlace);
    expect(texto.endsWith(enlace)).toBe(true);
  });

  it("si se entró por la dirección con nombre, manda la página que se ve, con sus comprobantes, y no la dirección, que puede cambiar", async () => {
    history.replaceState(null, "", "/evento.html?lang=es&o=short&n=feria#zABC");
    const { enlazarCompartir } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-compartir") as HTMLButtonElement;
    enlazarCompartir(b, () => "Feria");
    b.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    const texto = new URL(abiertas[0] as string).searchParams.get("text") ?? "";
    expect(texto.endsWith(`${location.origin}/evento.html?lang=es&o=short&n=feria#zABC`)).toBe(true);
    history.replaceState(null, "", "/");
  });

  it("al tocarlo, en la compu abre WhatsApp Web con el mensaje y el enlace de la página", async () => {
    const { enlazarCompartir } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-compartir") as HTMLButtonElement;
    enlazarCompartir(b, () => "Feria");
    b.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    const texto = decodeURIComponent(abiertas[0]?.split("?text=")[1] ?? "");
    expect(abiertas[0]?.startsWith("https://web.whatsapp.com/send?text=")).toBe(true);
    expect(texto).toContain(location.href);
    expect(texto).toContain("Feria");
  });

  it("si el navegador no abrió WhatsApp y solo se copió, lo dice debajo del botón", async () => {
    vi.stubGlobal("open", () => null);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
    const { enlazarCompartir } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-compartir") as HTMLButtonElement;
    enlazarCompartir(b, () => "Feria");
    b.click();
    await vi.waitFor(() => expect(document.querySelector(".ev-aviso")?.textContent).toBe(T.es.evCopiado));
    expect(document.querySelector(".ev-aviso")?.getAttribute("role")).toBe("status");
  });

  it("Copiar enlace copia el enlace de la página y lo dice. Si no puede, el enlace queda a la vista", async () => {
    const escrito: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => void escrito.push(s) } });
    document.body.innerHTML = '<div><button id="ev-compartir"></button><button id="ev-copiar"></button></div>';
    const { enlazarCopiar } = await import("./evento-compartir");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-copiar") as HTMLButtonElement;
    enlazarCopiar(b);
    b.click();
    await vi.waitFor(() => expect(escrito).toEqual([location.href]));
    await vi.waitFor(() => expect(document.querySelector(".ev-aviso")?.textContent).toBe(T.es.evCopiado));
    expect(abiertas).toEqual([]);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => Promise.reject(new Error("no")) } });
    b.click();
    await vi.waitFor(() => expect(document.querySelector<HTMLTextAreaElement>("textarea.ev-a-mano")?.value).toBe(location.href));
    // Sin execCommand, solo queda el campo visible para copiar a mano.
    expect(document.querySelectorAll("textarea")).toHaveLength(1);
  });

  it("manda el enlace corto si este aparato ya lo tiene, y abrir la página no le pide nada a nadie", async () => {
    const pedidos = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", pedidos);
    const antes = location.href;
    history.replaceState(null, "", "/evento.html?lang=es#abc");
    const corto = "https://tinkazo.app/c/Ab3dE6gH";
    const { enlazarCompartir } = await import("./evento-compartir");
    const enlaces = await import("./enlace-corto");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-compartir") as HTMLButtonElement;
    try {
      enlazarCompartir(b, () => "Feria");
      expect(pedidos).not.toHaveBeenCalled();
      vi.spyOn(enlaces, "cortoGuardado").mockReturnValue({ corto } as never);
      b.click();
      await vi.waitFor(() => expect(abiertas).toHaveLength(1));
      const texto = decodeURIComponent(abiertas[0]?.split("?text=")[1] ?? "");
      expect(texto.endsWith(` ${corto}`)).toBe(true);
      expect(texto).not.toContain("evento.html");
    } finally {
      history.replaceState(null, "", antes);
    }
  });

  it("el corto de quien entró por la dirección con nombre la lleva anotada, y sigue siendo el corto de estos sorteos", async () => {
    history.replaceState(null, "", "/evento.html?lang=es&n=feria#zABC");
    const { enlazarCompartir } = await import("./evento-compartir");
    vi.spyOn(await import("./enlace-corto"), "cortoGuardado").mockReturnValue({ corto: "https://tinkazo.app/c/Ab3dE6gH#clave" } as never);
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("ev-compartir") as HTMLButtonElement;
    enlazarCompartir(b, () => "Feria");
    b.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect((new URL(abiertas[0] as string).searchParams.get("text") ?? "").endsWith(" https://tinkazo.app/c/Ab3dE6gH?n=feria#clave")).toBe(true);
    vi.restoreAllMocks();
    history.replaceState(null, "", "/");
  });

  it("el corto se arma recién al tocar: ni el mouse, ni el dedo que pasa, ni el foco mandan la lista a ningún lado", async () => {
    const pedidos = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", pedidos);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
    const antes = location.href;
    history.replaceState(null, "", "/evento.html?lang=es#abc");
    document.body.innerHTML = '<div><button id="ev-compartir"></button><button id="ev-copiar"></button></div>';
    const { enlazarCompartir, enlazarCopiar } = await import("./evento-compartir");
    const acortar = vi.spyOn(await import("./enlace-corto"), "acortar").mockResolvedValue(null);
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const botones = [document.getElementById("ev-compartir"), document.getElementById("ev-copiar")] as HTMLButtonElement[];
    try {
      enlazarCompartir(botones[0] as HTMLButtonElement, () => "Feria");
      enlazarCopiar(botones[1] as HTMLButtonElement);
      for (const b of botones) for (const que of ["pointerenter", "pointerover", "pointerdown", "touchstart", "mouseenter", "focus"]) b.dispatchEvent(new Event(que, { bubbles: true }));
      expect(acortar).not.toHaveBeenCalled();
      expect(pedidos).not.toHaveBeenCalled();
      botones.forEach((b, i) => {
        b.click();
        // Si no sale no avisa nada: lo que se mandó sirve igual.
        expect(acortar.mock.calls).toEqual(Array.from({ length: i + 1 }, () => [location.href, { callado: true }]));
      });
    } finally {
      acortar.mockRestore();
      history.replaceState(null, "", antes);
    }
  });

  it("con la noche apagada, Compartir y Copiar enlace mandan la dirección sin ese parámetro y con todo lo demás", async () => {
    const antes = location.href;
    history.replaceState(null, "", "/evento.html?lang=en&noche=0&theme=dark#abc");
    try {
      const escrito: string[] = [];
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => void escrito.push(s) } });
      document.body.innerHTML = '<div><button id="ev-compartir"></button><button id="ev-copiar"></button></div>';
      const { enlazarCompartir, enlazarCopiar } = await import("./evento-compartir");
      const { usarTextos } = await import("./idioma");
      usarTextos({ es: T.es as never, en: T.en as never });
      const compartir = document.getElementById("ev-compartir") as HTMLButtonElement;
      const copiar = document.getElementById("ev-copiar") as HTMLButtonElement;
      enlazarCompartir(compartir, () => "Feria");
      enlazarCopiar(copiar);
      copiar.click();
      await vi.waitFor(() => expect(escrito).toEqual([`${location.origin}/evento.html?lang=en&theme=dark#abc`]));
      compartir.click();
      await vi.waitFor(() => expect(abiertas).toHaveLength(1));
      const texto = decodeURIComponent(abiertas[0]?.split("?text=")[1] ?? "");
      expect(texto).toContain(`${location.origin}/evento.html?lang=en&theme=dark#abc`);
      expect(texto).not.toContain("noche=");
    } finally {
      history.replaceState(null, "", antes);
    }
  });

  it("en la página: un botón Compartir, y ningún enlace suelto con flecha", () => {
    const html = readFileSync("evento.html", "utf8");
    const doc = new DOMParser().parseFromString(html, "text/html");
    const b = doc.getElementById("ev-compartir");
    expect(b?.tagName).toBe("BUTTON");
    expect(T.es[b?.dataset.i ?? ""]).toBe(b?.textContent);
    expect(doc.querySelector("main p.note > a[href='/']")).toBeNull();
    expect(doc.querySelector("main")?.textContent ?? "").not.toContain("\u2190");
    // Copiar enlace al lado, de segunda, para quien usa otra app: nace escondido como Compartir.
    const copiar = doc.getElementById("ev-copiar");
    expect(copiar?.tagName).toBe("BUTTON");
    expect(copiar?.hasAttribute("hidden")).toBe(true);
    expect(copiar?.classList.contains("primary")).toBe(false);
    expect(T.es[copiar?.dataset.i ?? ""]).toBe(copiar?.textContent);
    expect(b?.nextElementSibling).toBe(copiar);
    for (const k of ["evCompartir", "evCompartirMsg", "evCompartirMsgSin", "evSortear", "evCopiar", "evCopiado"]) {
      for (const l of ["es", "en"] as const) {
        const v = String((T[l] as unknown as Record<string, unknown>)[k] ?? "");
        expect(v, `${l}.${k}`).not.toBe("");
        expect(v).not.toMatch(/[;«»\u00b7\u2014\u2192\u2190]/);
        if (l === "en") expect(v).toMatch(/^[\x20-\x7e]+$/);
      }
    }
    // Las páginas de lectura no cargan la familia de íconos de la herramienta (ficha.test.ts): el botón va con su palabra.
    expect(readFileSync("src/evento.ts", "utf8")).not.toContain("iconos.css");
  });
});
