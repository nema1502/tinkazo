// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El aviso de que empezó el momento del sorteo (`AVISO_MOMENTO`, #655): la pestaña lo oye para dejar su marca de ocupada, así un Salir
 * en otra pestaña no le borra la cuenta del proveedor en medio. Lo da el toque de Sellar, el que sella y el que espera para seguir solo.
 */

let tecla: typeof import("./tecla");
let avisos = 0;
const contar = (): void => void avisos++;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  avisos = 0;
  tecla = await import("./tecla");
  document.addEventListener(tecla.AVISO_MOMENTO, contar);
});

afterEach(() => {
  document.removeEventListener(tecla.AVISO_MOMENTO, contar);
  tecla.anotarSelloEnCurso(false);
  tecla.anotarToqueQueEspera(null);
  vi.useRealTimers();
});

describe("el aviso del momento del sorteo", () => {
  it("lo da el toque de Sellar que sella, y no cuando termina", () => {
    expect(tecla.tocoSellar()).toBe(false);
    tecla.anotarSelloEnCurso(true);
    expect(avisos).toBe(1);
    expect(tecla.tocoSellar()).toBe(true);
    tecla.anotarSelloEnCurso(false);
    expect(avisos).toBe(1);
    expect(tecla.tocoSellar()).toBe(false);
  });

  it("lo da el toque que espera para seguir solo, hasta su tope", () => {
    tecla.anotarToqueQueEspera(Date.now() + 5_000);
    expect(avisos).toBe(1);
    expect(tecla.tocoSellar()).toBe(true);
    vi.advanceTimersByTime(5_001);
    expect(tecla.tocoSellar()).toBe(false);
    expect(avisos).toBe(1);
  });

  it("la lista sellada que queda después no cuenta como un toque de Sellar", () => {
    tecla.mirarLaListaCon(() => true);
    expect(tecla.enElMomento()).toBe(true);
    expect(tecla.tocoSellar()).toBe(false);
  });
});
