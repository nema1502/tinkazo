// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cosaSvg } from "../blog/cosas/cosas";
import { svgDeLlama } from "./llama-lanuda";

/** Si la imagen de la llama, de una cosa del blog o de su gente no baja, queda lo de abajo y nunca el ícono de imagen rota del navegador. */
const GENTE = '<svg class="fig" viewBox="0 0 48 48"><image href="/gente/blog-ana.webp" width="48" height="48"/></svg>';
/** Lo que se espera para pedirla otra vez, y otra más, sin el azar. */
const PRONTO = 3_000, DESPUES = 15_000;
const imagenes = (): SVGImageElement[] => [...document.querySelectorAll("image")];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.resetModules();
  vi.spyOn(Math, "random").mockReturnValue(0);
  document.body.innerHTML = `${svgDeLlama("saluda", "chica")}${cosaSvg("lista") ?? ""}${GENTE}<svg><image href="otra.png"/></svg>`;
});

describe("una imagen que no baja", () => {
  it("se va, y queda su silueta en su lugar", async () => {
    await import("./imagen-caida");
    expect(imagenes()).toHaveLength(4);
    for (const i of imagenes()) i.dispatchEvent(new Event("error"));
    expect(imagenes().map((i) => i.getAttribute("href"))).toEqual(["otra.png"]);
    expect(document.querySelector(".ll-cuerpo path")).not.toBeNull();
    expect(document.querySelectorAll("svg")).toHaveLength(4);
  });

  it("también la que falló antes de que la página mirara, y la que llega después", async () => {
    const [llama, cosa] = imagenes();
    Object.assign(llama as object, { decode: () => Promise.reject(new Error("no bajó")) });
    Object.assign(cosa as object, { decode: () => Promise.resolve() });
    await import("./imagen-caida");
    await vi.waitFor(() => expect(llama?.isConnected).toBe(false));
    expect(cosa?.isConnected).toBe(true);
    document.body.insertAdjacentHTML("beforeend", svgDeLlama("festeja", "chica"));
    const nueva = imagenes().at(-1);
    nueva?.dispatchEvent(new Event("error"));
    expect(nueva?.isConnected).toBe(false);
  });

  it("se pide otra vez en su mismo lugar, y si tampoco baja se espera más, o a que vuelva la conexión", async () => {
    vi.useFakeTimers();
    await import("./imagen-caida");
    // Con algo al lado, para que se note si vuelve en otro lugar.
    document.querySelector(".ll-cuerpo")?.append(document.createElementNS("http://www.w3.org/2000/svg", "g"));
    const deLaLlama = (): string[] => [...(document.querySelector(".ll-cuerpo")?.children ?? [])].map((x) => x.tagName);
    const vieja = imagenes()[0] as SVGImageElement, direccion = vieja.getAttribute("href"), copia = vi.spyOn(vieja, "cloneNode");
    vieja.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(PRONTO - 1);
    // Una copia pide su imagen apenas nace: hecha antes de tiempo, fallaba con la primera.
    expect(copia).not.toHaveBeenCalled();
    expect(deLaLlama()).toEqual(["path", "g"]);
    vi.advanceTimersByTime(1);
    expect(deLaLlama()).toEqual(["path", "image", "g"]);
    const otra = imagenes()[0] as SVGImageElement;
    // Sin verse hasta que baja: si falla otra vez, el ícono de imagen rota no llega a aparecer.
    expect([otra === vieja, otra.getAttribute("href"), otra.getAttribute("width"), otra.getAttribute("opacity")]).toEqual([false, direccion, "64", "0"]);
    otra.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(DESPUES - 1);
    expect(deLaLlama()).toEqual(["path", "g"]);
    // Pudo ser la conexión, que el aparato todavía daba por buena: cuando avisa que volvió, entra.
    window.dispatchEvent(new Event("online"));
    expect(deLaLlama()).toEqual(["path", "image", "g"]);
  });

  it("si la segunda baja, se ve", async () => {
    vi.useFakeTimers();
    await import("./imagen-caida");
    imagenes()[0]?.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(PRONTO);
    imagenes()[0]?.dispatchEvent(new Event("load"));
    expect([imagenes()[0]?.getAttribute("href")?.split("?")[0], imagenes()[0]?.hasAttribute("opacity")]).toEqual(["/llama/saluda-chica.webp", false]);
  });

  it("sin conexión no se pide hasta que vuelve", async () => {
    vi.useFakeTimers();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await import("./imagen-caida");
    for (const i of imagenes().slice(0, 1)) i.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(PRONTO * 10);
    expect(document.querySelector(".ll-cuerpo image")).toBeNull();
    window.dispatchEvent(new Event("online"));
    expect(document.querySelectorAll(".ll-cuerpo image")).toHaveLength(1);
    window.dispatchEvent(new Event("online"));
    expect(document.querySelectorAll(".ll-cuerpo image")).toHaveLength(1);
  });

  it("lo cuida cada lugar donde está la llama", () => {
    for (const f of ["blog/blog", "sitio/lectura", "sitio/no-esta", "sitio/confirmar", "sitio/llama-al-acercarse", "ui/llama-guia", "ui/espera-viva/dibujos"]) {
      expect(readFileSync(`src/${f}.ts`, "utf8"), f).toMatch(/^import "\.{1,2}\/(?:ui\/)?imagen-caida";$/m);
    }
  });
});
