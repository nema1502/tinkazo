// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";

/**
 * Compartir el resultado lleva directo a donde la persona quiere ir (docs/ux.md, principio 10). En la compu, Compartir
 * por WhatsApp abre WhatsApp Web con el mensaje escrito y la foto en el portapapeles, sin la ventana de compartir del
 * sistema, que muchas veces no trae WhatsApp. En el celular, la hoja del teléfono con la foto y el mensaje. Y en el
 * celular, Compartir en Instagram pasa la foto por la hoja del teléfono, donde está Instagram.
 */

const h = vi.hoisted(() => ({ contar: vi.fn(), tactil: false }));

vi.mock("./foto", () => ({ fotoPng: async () => new Blob(["png"], { type: "image/png" }), fotoDelJuegoPng: async () => null }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => h.contar(...a), refDe: () => ({}) }));

import { abrirCompartir, type Listo } from "./compartir";
import type { Foto } from "./foto";
import { T } from "../i18n";

const ENLACE = "https://tinkazo.app/c/Abcd1234#" + "k".repeat(22);
const MENSAJE = `Ganó Ana.\nComprobalo acá:\n${ENLACE}`;
const foto = { rotulo: "Sorteo #1", titulo: "Ganó", personas: ["Ana"], enlace: ENLACE } as unknown as Foto;

const abiertas: string[] = [];
const compartir = vi.fn<(d: ShareData) => Promise<void>>();
const escribirImagen = vi.fn<(items: unknown[]) => Promise<void>>();

beforeEach(() => {
  abiertas.length = 0;
  compartir.mockReset().mockResolvedValue(undefined);
  escribirImagen.mockReset().mockResolvedValue(undefined);
  document.body.innerHTML = "";
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return null;
  });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && h.tactil, media: q }));
  vi.stubGlobal("ClipboardItem", class {
    constructor(readonly datos: Record<string, Blob>) {}
  });
  Object.defineProperty(navigator, "share", { value: compartir, configurable: true });
  Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
  Object.defineProperty(navigator, "clipboard", { value: { write: escribirImagen, writeText: async () => undefined }, configurable: true });
  URL.createObjectURL = () => "blob:prueba";
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  h.tactil = false;
  document.body.innerHTML = "";
});

async function abrir(): Promise<HTMLDialogElement> {
  const listo: Listo = { mensaje: MENSAJE, fotos: [foto], archivo: "tinkazo-sorteo-1", corto: true };
  abrirCompartir({ titulo: "Sorteo", preparar: async () => listo }, "es");
  const dlg = document.querySelector("dialog") as HTMLDialogElement;
  await vi.waitFor(() => expect(dlg.querySelector<HTMLButtonElement>("[data-whatsapp]")?.disabled).toBe(false));
  return dlg;
}

describe("Compartir por WhatsApp", () => {
  it("en la compu va directo a WhatsApp Web con el mensaje, y la foto queda en el portapapeles", async () => {
    const dlg = await abrir();
    dlg.querySelector<HTMLButtonElement>("[data-whatsapp]")?.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(compartir).not.toHaveBeenCalled();
    expect(abiertas[0]).toBe(`https://web.whatsapp.com/send?text=${encodeURIComponent(MENSAJE)}`);
    expect(escribirImagen).toHaveBeenCalledTimes(1);
    expect(dlg.querySelector(".cmp-aviso")?.textContent).toBe(T.es.cmpPegaLaFoto);
  });

  it("en el celular abre la hoja del teléfono con la foto y el mensaje", async () => {
    h.tactil = true;
    const dlg = await abrir();
    dlg.querySelector<HTMLButtonElement>("[data-whatsapp]")?.click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    const datos = compartir.mock.calls[0]?.[0];
    expect(datos?.text).toBe(MENSAJE);
    expect(datos?.files).toHaveLength(1);
    expect(abiertas).toEqual([]);
  });
});

describe("Compartir en Instagram, en el celular", () => {
  it("pasa la foto por la hoja del teléfono, sin bajarla ni abrir la página de Instagram", async () => {
    h.tactil = true;
    const dlg = await abrir();
    dlg.querySelector<HTMLButtonElement>("[data-instagram]")?.click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    const datos = compartir.mock.calls[0]?.[0];
    expect(datos?.files).toHaveLength(1);
    expect(datos?.text).toBeUndefined();
    expect(abiertas).toEqual([]);
  });

  it("si el teléfono no deja compartir, baja la foto y dice que se sube desde Instagram, sin una pestaña que el navegador bloquea", async () => {
    h.tactil = true;
    compartir.mockRejectedValue(new DOMException("sin toque", "NotAllowedError"));
    const bajar = vi.mocked(HTMLAnchorElement.prototype.click);
    const dlg = await abrir();
    dlg.querySelector<HTMLButtonElement>("[data-instagram]")?.click();
    await vi.waitFor(() => expect(dlg.querySelector(".cmp-aviso")?.textContent).toBe(T.es.cmpIgAviso));
    expect(bajar).toHaveBeenCalled();
    expect(abiertas).toEqual([]);
  });

  it("si la persona cierra la hoja, no abre nada más", async () => {
    h.tactil = true;
    compartir.mockRejectedValue(new DOMException("cerrado", "AbortError"));
    const dlg = await abrir();
    dlg.querySelector<HTMLButtonElement>("[data-instagram]")?.click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertas).toEqual([]);
  });
});
