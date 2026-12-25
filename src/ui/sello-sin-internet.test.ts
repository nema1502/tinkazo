// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";
import { ID_DE_LA_LINEA, VIDA_DEL_TOQUE_MS, dejarloSiSeCorta, vigilarInternet, type Vigia } from "./sello-sin-internet";

let como: Internet, conectado: boolean, vigia: Vigia | undefined;
const mirar = vi.fn(async () => como);
const linea = (): string => document.getElementById(ID_DE_LA_LINEA)?.textContent ?? "";
const dejarlo = (): HTMLButtonElement | null => document.querySelector(`#${ID_DE_LA_LINEA}-no`);
const hasta = (): number => Date.now() + VIDA_DEL_TOQUE_MS;
const empezar = (sigueSolo = true): Vigia => (vigia = vigilarInternet(() => sigueSolo, mirar));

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
    void v.cuandoVuelva(hasta()).then(volvio);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(volvio).not.toHaveBeenCalled();
    como = "bien";
    await vi.advanceTimersByTimeAsync(1000);
    expect(volvio.mock.calls).toEqual([["volvio"]]);
    expect(await v.seCorto()).toBe(true);
    expect(dejarlo()).toBeNull();
  });

  it("un wifi con señal que no contesta nada: una vez puede ser un salón lleno, dos seguidas es que no hay internet", async () => {
    como = "mudo";
    mirar.mockImplementationOnce(async () => "mudo").mockImplementationOnce(async () => "lento");
    const v = empezar();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mirar).toHaveBeenCalledTimes(2);
    expect(linea()).toBe("");
    await vi.advanceTimersByTimeAsync(3000);
    expect(linea()).toContain("No tenés internet");
    expect(await v.seCorto()).toBe(true);
    // Mientras sigue mudo no se da por vuelto.
    await vi.advanceTimersByTimeAsync(5000);
    expect(linea()).toContain("No tenés internet");
  });

  it("mientras espera se puede dejar, con un botón. Con el sello en camino todavía no", async () => {
    como = "sin";
    const v = empezar(), termino = vi.fn();
    await vi.advanceTimersByTimeAsync(4000);
    expect(linea()).toContain("No tenés internet");
    expect(dejarlo()).toBeNull();
    void v.cuandoVuelva(hasta()).then(termino);
    await vi.advanceTimersByTimeAsync(0);
    expect(dejarlo()?.textContent).toBe("No sortear ahora");
    dejarlo()?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(termino.mock.calls).toEqual([["lo-dejo"]]);
    v.soltar();
    expect([linea(), dejarlo()]).toEqual(["", null]);
  });

  it("pasado el rato que vale el toque deja de esperar, y si el aparato se durmió, que vuelva internet ya no alcanza", async () => {
    como = "sin";
    const v = empezar(), termino = vi.fn();
    void v.cuandoVuelva(hasta()).then(termino);
    await vi.advanceTimersByTimeAsync(VIDA_DEL_TOQUE_MS - 1000);
    expect(termino).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(termino.mock.calls).toEqual([["tarde"]]);
    const otra = vi.fn();
    void v.cuandoVuelva(hasta()).then(otra);
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(Date.now() + VIDA_DEL_TOQUE_MS * 5);
    como = "bien";
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(otra.mock.calls).toEqual([["tarde"]]);
  });

  it("si para seguir hace falta otro toque, no promete seguir solo", async () => {
    como = "sin";
    empezar(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect(linea()).toBe("No tenés internet.");
  });

  it("si ya estaba cortado no arma nada, y si el sello sale bien no deja a nadie oyendo", async () => {
    como = "sin";
    const v = empezar(), sellar = vi.fn(async () => 7), paso = vi.fn();
    await v.seCorto();
    await expect(dejarloSiSeCorta(v, paso, sellar)).rejects.toThrow("Failed to fetch");
    expect(sellar).not.toHaveBeenCalled();
    v.soltar();
    como = "bien";
    const otro = empezar();
    expect(await dejarloSiSeCorta(otro, paso, sellar)).toBe(7);
    como = "sin";
    expect(await otro.seCorto()).toBe(true);
    expect(sellar).toHaveBeenCalledTimes(1);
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
