// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pregunta del sorteo (`accesoParaSortear`), cuando la pide el aviso del sorteo de antes (`draw.ts`, issue 690): sin
 * acceso, el paso de la cuenta se abre con el `sigue` de quien pregunta. El paso baja sus piezas antes de abrirse, y si en
 * ese rato arrancó otro sorteo, `sigue` dice que no y no se abre encima (docs/ux.md, principio 9). Sin red.
 */

const h = vi.hoisted(() => ({
  consultar: vi.fn(),
  abrirParaElError: vi.fn(),
  noCargo: vi.fn(),
}));

vi.mock("../stellar/acceso-oficial", () => ({ consultarAcceso: (...a: unknown[]) => h.consultar(...a) }));
vi.mock("./cuenta-lista-flujo", () => ({ abrirParaElError: (...a: unknown[]) => h.abrirParaElError(...a) }));
vi.mock("./aviso-no-cargo", () => ({ avisarQueNoCargo: () => h.noCargo() }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./red", () => ({ mostrarSinPatrocinio: vi.fn(async () => undefined) }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => true, puedeCambiarDeModo: () => true }));

beforeEach(() => {
  vi.resetModules();
  h.consultar.mockReset().mockResolvedValue({ que: "sin-acceso" });
  h.abrirParaElError.mockReset().mockResolvedValue(false);
  h.noCargo.mockReset();
  vi.doMock("./cuenta-lista-flujo", () => ({ abrirParaElError: (...a: unknown[]) => h.abrirParaElError(...a) }));
});

/** El paso no puede bajar: el import de `cuenta-lista-flujo` falla. */
function queNoBaje(): void {
  vi.doMock("./cuenta-lista-flujo", () => {
    throw new Error("no bajó");
  });
}

describe("la pregunta del sorteo con el paso de la cuenta", () => {
  it("sin acceso, el paso lleva el `sigue` de quien pregunta", async () => {
    const { accesoParaSortear } = await import("./sin-sorteos");
    const sigue = (): boolean => false;
    const a = await accesoParaSortear({ conPaso: true, sigue });
    expect(a.que).toBe("sin-acceso");
    expect(h.abrirParaElError).toHaveBeenCalledTimes(1);
    expect(h.abrirParaElError.mock.calls[0]?.[0]).toBe("sorteo");
    expect((h.abrirParaElError.mock.calls[0]?.[2] as { sigue?: unknown } | undefined)?.sigue).toBe(sigue);
    // El paso no se abrió: no se vuelve a preguntar.
    expect(h.consultar).toHaveBeenCalledTimes(1);
  });

  it("sin `conPaso` no se abre nada, como siempre", async () => {
    const { accesoParaSortear } = await import("./sin-sorteos");
    const a = await accesoParaSortear({ conPaso: false, sigue: () => true });
    expect(a.que).toBe("sin-acceso");
    expect(h.abrirParaElError).not.toHaveBeenCalled();
  });

  it("si el paso no bajó y en ese rato arrancó otro sorteo, no avisa nada encima", async () => {
    queNoBaje();
    const { accesoParaSortear } = await import("./sin-sorteos");
    const a = await accesoParaSortear({ conPaso: true, sigue: () => false });
    expect(a.que).toBe("sin-acceso");
    expect(h.abrirParaElError).not.toHaveBeenCalled();
    expect(h.noCargo).not.toHaveBeenCalled();
  });

  it("si el paso no bajó y no hay otro sorteo, avisa que no cargó como siempre", async () => {
    queNoBaje();
    const { accesoParaSortear } = await import("./sin-sorteos");
    await accesoParaSortear({ conPaso: true, sigue: () => true });
    expect(h.abrirParaElError).not.toHaveBeenCalled();
    expect(h.noCargo).toHaveBeenCalledTimes(1);
    h.noCargo.mockReset();
    vi.resetModules();
    const otra = await import("./sin-sorteos");
    await otra.accesoParaSortear({ conPaso: true });
    expect(h.noCargo).toHaveBeenCalledTimes(1);
  });
});
