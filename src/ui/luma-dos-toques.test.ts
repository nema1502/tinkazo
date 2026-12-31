// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Subir la lista de Luma en dos toques: Más formas y Luma. El toque en Luma abre el selector de archivos en el acto y deja a
 * la vista sus dos pasos, para quien todavía no bajó la lista: cierra el selector y los lee, sin otro toque.
 */
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined }));

const html = readFileSync("index.html", "utf8");

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
});

describe("Luma en dos toques", () => {
  it("tocar Luma abre el selector de archivos y muestra los pasos", async () => {
    await (await import("./luma-carga")).iniciarLuma();
    const input = document.getElementById("csv-luma") as HTMLInputElement;
    const abrir = vi.spyOn(input, "click").mockImplementation(() => undefined);
    (document.getElementById("luma-q") as HTMLButtonElement).click();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(document.getElementById("luma-ayuda")?.hidden).toBe(false);
  });

  it("tocar Luma otra vez cierra los pasos y no vuelve a abrir el selector", async () => {
    await (await import("./luma-carga")).iniciarLuma();
    const input = document.getElementById("csv-luma") as HTMLInputElement;
    const abrir = vi.spyOn(input, "click").mockImplementation(() => undefined);
    const luma = document.getElementById("luma-q") as HTMLButtonElement;
    luma.click();
    luma.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(document.getElementById("luma-ayuda")?.hidden).toBe(true);
  });

  it("si el selector no se puede abrir (en el ensayo está apagado), los pasos salen igual", async () => {
    await (await import("./luma-carga")).iniciarLuma();
    const input = document.getElementById("csv-luma") as HTMLInputElement;
    input.disabled = true;
    const abrir = vi.spyOn(input, "click");
    (document.getElementById("luma-q") as HTMLButtonElement).click();
    expect(abrir).not.toHaveBeenCalled();
    expect(document.getElementById("luma-ayuda")?.hidden).toBe(false);
  });

  it("si los pasos todavía no bajaron, tocar Luma abre el selector una sola vez, y después anda como siempre", async () => {
    const llega = (await import("./luma-carga")).iniciarLuma();
    const abrir = vi.spyOn(document.getElementById("csv-luma") as HTMLInputElement, "click").mockImplementation(() => undefined);
    const luma = document.getElementById("luma-q") as HTMLButtonElement;
    luma.click();
    expect([abrir.mock.calls.length, document.getElementById("luma-ayuda")?.hidden]).toEqual([1, true]);
    await llega;
    luma.click();
    expect([abrir.mock.calls.length, document.getElementById("luma-ayuda")?.hidden]).toEqual([2, false]);
  });
});
