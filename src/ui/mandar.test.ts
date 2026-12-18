// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enlaceDeWhatsapp, mandarTexto } from "./mandar";

/**
 * El ayudante de mandar un texto a otra persona (`mandar.ts`, docs/ux.md, principio 10). En el celular, el menú de
 * compartir del teléfono. En la compu, WhatsApp Web con el mensaje escrito, sin pasar por la ventana de compartir del
 * sistema, que muchas veces no trae WhatsApp. Copiar queda de respaldo, y nunca un prompt del navegador.
 */

const h = vi.hoisted(() => ({ tactil: false }));
const abiertas: string[] = [];
let ventana: { opener: unknown } | null = { opener: "la página" };
const compartir = vi.fn<(d: ShareData) => Promise<void>>();
const copiar = vi.fn<(s: string) => Promise<void>>();
const preguntar = vi.fn();

beforeEach(() => {
  abiertas.length = 0;
  ventana = { opener: "la página" };
  compartir.mockReset().mockResolvedValue(undefined);
  copiar.mockReset().mockResolvedValue(undefined);
  preguntar.mockReset();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && h.tactil, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return ventana;
  });
  vi.stubGlobal("prompt", preguntar);
  Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
  Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: copiar }, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  h.tactil = false;
});

const MSG = "Ana, este es tu enlace: https://tinkazo.app/confirmar.html#abc";

describe("mandar un texto", () => {
  it("en el celular abre el menú de compartir del teléfono con el texto", async () => {
    h.tactil = true;
    expect(await mandarTexto(MSG)).toBe("native");
    expect(compartir).toHaveBeenCalledWith({ text: MSG });
    expect(abiertas).toEqual([]);
  });

  it("en el celular, si la persona cierra el menú, no abre nada más ni copia", async () => {
    h.tactil = true;
    compartir.mockRejectedValue(new DOMException("cerrado", "AbortError"));
    expect(await mandarTexto(MSG)).toBe("cancelado");
    expect(abiertas).toEqual([]);
    expect(copiar).not.toHaveBeenCalled();
  });

  it("en el celular sin menú de compartir, WhatsApp con el mensaje escrito", async () => {
    h.tactil = true;
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    expect(await mandarTexto(MSG)).toBe("whatsapp");
    expect(abiertas).toEqual([`https://wa.me/?text=${encodeURIComponent(MSG)}`]);
  });

  it("en la compu va directo a WhatsApp Web, aunque el navegador tenga la ventana de compartir", async () => {
    expect(await mandarTexto(MSG)).toBe("whatsapp");
    expect(compartir).not.toHaveBeenCalled();
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(MSG)}`]);
    // La pestaña nueva no puede tocar a esta.
    expect(ventana?.opener).toBeNull();
  });

  it("si el navegador no deja abrir la pestaña, copia el texto", async () => {
    ventana = null;
    expect(await mandarTexto(MSG)).toBe("copy");
    expect(copiar).toHaveBeenCalledWith(MSG);
  });

  it("si nada sale, lo dice con null y nunca abre un prompt del navegador", async () => {
    ventana = null;
    copiar.mockRejectedValue(new Error("sin permiso"));
    expect(await mandarTexto(MSG)).toBeNull();
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("en la compu, cada Mandar vuelve a la misma pestaña de WhatsApp en vez de abrir otra", async () => {
    const destinos: Array<string | undefined> = [];
    vi.stubGlobal("open", (_url: string, destino?: string) => {
      destinos.push(destino);
      return { opener: null };
    });
    await mandarTexto(MSG);
    await mandarTexto("Beto, este es tu enlace");
    expect(destinos).toEqual(["tinkazo-whatsapp", "tinkazo-whatsapp"]);
  });

  it("el enlace de WhatsApp lleva el texto entero, con sus saltos de línea", () => {
    expect(enlaceDeWhatsapp("Hola\nAna & Beto", false)).toBe("https://web.whatsapp.com/send?text=Hola%0AAna%20%26%20Beto");
    expect(enlaceDeWhatsapp("Hola", true)).toBe("https://wa.me/?text=Hola");
  });
});
