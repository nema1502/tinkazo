// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";
import { ID_DE_LA_LINEA, vigilarInternet, type Vigia } from "./sello-sin-internet";

let como: Internet, conectado: boolean, vigia: Vigia | undefined;
const mirar = vi.fn(async () => como);
const linea = (): string => document.getElementById(ID_DE_LA_LINEA)?.textContent ?? "";
const empezar = (sigueSolo = true): Vigia => (vigia = vigilarInternet(sigueSolo, mirar));

beforeEach(() => {
  vi.useFakeTimers();
  mirar.mockClear();
  como = "bien";
  conectado = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => conectado);
  document.body.innerHTML = '<div class="tecla"><button id="btn-freeze">Guardando el sello…</button><p id="seal-status"></p></div>';
});
afterEach(() => {
  vigia?.soltar();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("internet se corta con el sello en camino", () => {
  it("lo dice en la línea de la tecla antes de los ocho segundos, y se va sola cuando vuelve", async () => {
    empezar();
    await vi.advanceTimersByTimeAsync(1200);
    como = "sin";
    conectado = false;
    dispatchEvent(new Event("offline"));
    await vi.advanceTimersByTimeAsync(0);
    expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva.");
    expect(document.getElementById("seal-status")?.nextElementSibling?.id).toBe(ID_DE_LA_LINEA);
    expect(document.getElementById(ID_DE_LA_LINEA)?.getAttribute("role")).toBe("alert");
    como = "bien";
    conectado = true;
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(linea()).toBe("");
  });

  it("un wifi sin internet figura conectado: se descubre igual, sin que el navegador avise", async () => {
    como = "sin";
    empezar();
    await vi.advanceTimersByTimeAsync(4000);
    expect(linea()).toContain("No tenés internet");
    como = "bien";
    await vi.advanceTimersByTimeAsync(1000);
    expect(linea()).toBe("");
  });

  it("mientras el sello avanza no pregunta nada", async () => {
    const v = empezar();
    for (let i = 0; i < 8; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      v.paso();
    }
    expect(mirar).not.toHaveBeenCalled();
  });

  it("una conexión lenta no es un corte", async () => {
    como = "lento";
    const v = empezar();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(linea()).toBe("");
    expect(await v.seCorto()).toBe(false);
  });

  it("avisa cuándo vuelve, y se acuerda de que se cortó", async () => {
    como = "sin";
    const v = empezar(), volvio = vi.fn();
    await vi.advanceTimersByTimeAsync(5000);
    void v.cuandoVuelva().then(volvio);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(volvio).not.toHaveBeenCalled();
    como = "bien";
    await vi.advanceTimersByTimeAsync(1000);
    expect(volvio).toHaveBeenCalledTimes(1);
    expect(await v.seCorto()).toBe(true);
  });

  it("si para seguir hace falta otro toque, no promete seguir solo", async () => {
    como = "sin";
    empezar(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect(linea()).toBe("No tenés internet.");
  });

  it("terminado el sello no queda nada: ni la línea ni quien mira", async () => {
    como = "sin";
    const v = empezar();
    await vi.advanceTimersByTimeAsync(4000);
    v.soltar();
    expect(linea()).toBe("");
    mirar.mockClear();
    dispatchEvent(new Event("offline"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mirar).not.toHaveBeenCalled();
    expect(linea()).toBe("");
  });
});
