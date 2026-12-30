// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { laBarraDespues } from "./barra-despues";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("la barra de lo que sigue espera a que el navegador atienda los botones (#1000)", () => {
  it("no corre en el mismo turno: cede el turno con setTimeout cuando no hay scheduler.yield", async () => {
    vi.useFakeTimers();
    let corre = 0;
    laBarraDespues(() => corre++);
    expect(corre).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(corre).toBe(1);
  });

  it("usa scheduler.yield cuando existe, sin esperar un temporizador", async () => {
    vi.useFakeTimers();
    const cedido = vi.fn(async () => undefined);
    vi.stubGlobal("scheduler", { yield: cedido });
    let corre = 0;
    laBarraDespues(() => corre++);
    expect(cedido).toHaveBeenCalledTimes(1);
    expect(corre).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(corre).toBe(1);
  });

  it("no corre entre Sortear y el resultado: espera a que el sorteo pase", async () => {
    vi.useFakeTimers();
    let enSorteo = true;
    let corre = 0;
    laBarraDespues(() => corre++, () => enSorteo);
    await vi.advanceTimersByTimeAsync(1000);
    expect(corre).toBe(0);
    enSorteo = false;
    await vi.advanceTimersByTimeAsync(300);
    expect(corre).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(corre).toBe(1);
  });
});

describe("main.ts arma la barra por el camino de siempre (#1000)", () => {
  it("sin toque temprano en cola, la barra se mide después de los botones y nunca en pleno sorteo", () => {
    const fuente = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    expect(fuente).toContain('else laBarraDespues(iniciarBarra, enPlenoSorteo);');
    expect(fuente).not.toContain('else iniciarBarra();');
    // Con un toque temprano en cola se sigue midiendo después de ese toque, como hoy.
    expect(fuente).toContain('setTimeout(iniciarBarra)');
  });
});
