// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Issue #663: lo que la sala todavía no vio lo saben también las otras pestañas de este navegador. La pestaña que sortea
 * deja una marca, y las demás la leen antes de nombrar a quien ganó. La marca nunca queda pegada: se va con el último
 * lugar, al cerrar la página, si la pestaña que la dejó ya no está, o cuando se vence.
 */

type Modulo = typeof import("./lugares-por-ver");
const SORTEO = { listHash: "ab".repeat(32), round: 4242 };
const OTRO = { listHash: "ab".repeat(32), round: 4243 };

/** Una pestaña: su propia copia del módulo, con el mismo almacén. */
async function pestana(): Promise<Modulo> {
  vi.resetModules();
  return import("./lugares-por-ver");
}
const marcas = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith("tinkazo.lugares-por-ver."));

/** Los candados del navegador, de mentira: quién los tiene, y cuántas veces se preguntó. */
const candados = { tomados: [] as string[], preguntas: 0 };
function conCandados(): void {
  vi.stubGlobal("navigator", {
    ...navigator,
    locks: {
      request: async (name: string, _o: unknown, usar: () => Promise<void>) => {
        candados.tomados.push(name);
        await usar();
        candados.tomados.splice(candados.tomados.indexOf(name), 1);
      },
      query: async () => {
        candados.preguntas++;
        return { held: candados.tomados.map((name) => ({ name })), pending: [] };
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  candados.tomados = [];
  candados.preguntas = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("los lugares por ver, entre pestañas (issue #663)", () => {
  it("otra pestaña sabe que faltan lugares, solo de ese sorteo, y deja de saberlo con el último", async () => {
    const sala = await pestana();
    let faltan = true;
    sala.contarLugaresPorVer((h, r) => faltan && h === SORTEO.listHash && r === SORTEO.round);
    sala.anotarLugaresPorVer(SORTEO);
    const otra = await pestana();
    expect(otra.faltanLugaresDe(SORTEO)).toBe(true);
    expect(otra.faltanLugaresDe(OTRO)).toBe(false);
    faltan = false;
    // La pestaña que sortea sabe más que su marca.
    expect(sala.faltanLugaresDe(SORTEO)).toBe(false);
    expect(otra.faltanLugaresDe(SORTEO)).toBe(true);
    sala.anotarLugaresPorVer(null);
    expect(otra.faltanLugaresDe(SORTEO)).toBe(false);
    expect(marcas()).toEqual([]);
  });

  it("cuando la marca se va, las dos pestañas se enteran para volver a pintar", async () => {
    const sala = await pestana();
    sala.anotarLugaresPorVer(SORTEO);
    const clave = marcas()[0] ?? "";
    const oye = vi.fn();
    document.addEventListener(sala.CAMBIARON_LOS_LUGARES, oye);
    try {
      sala.anotarLugaresPorVer(null);
      expect(oye).toHaveBeenCalledTimes(1);
      // Lo que el navegador le cuenta a la otra pestaña. Una marca nueva no pide pintar nada.
      window.dispatchEvent(new StorageEvent("storage", { key: clave, newValue: "1" }));
      window.dispatchEvent(new StorageEvent("storage", { key: "otra-cosa", newValue: null }));
      const antes = oye.mock.calls.length;
      window.dispatchEvent(new StorageEvent("storage", { key: clave, newValue: null }));
      expect(oye.mock.calls.length).toBeGreaterThan(antes);
    } finally {
      document.removeEventListener(sala.CAMBIARON_LOS_LUGARES, oye);
    }
  });

  it("un sorteo nuevo en la misma pestaña reemplaza la marca del anterior", async () => {
    const sala = await pestana();
    sala.anotarLugaresPorVer(SORTEO);
    sala.anotarLugaresPorVer(OTRO);
    expect(marcas()).toEqual([`tinkazo.lugares-por-ver.${OTRO.listHash}.${OTRO.round}`]);
  });

  it("al cerrar o recargar la página la marca se va: la fila queda completa, como siempre", async () => {
    const sala = await pestana();
    sala.anotarLugaresPorVer(SORTEO);
    window.dispatchEvent(new Event("pagehide"));
    expect(marcas()).toEqual([]);
    expect((await pestana()).faltanLugaresDe(SORTEO)).toBe(false);
  });

  it("si el navegador devuelve la página tal como estaba, la marca vuelve", async () => {
    const sala = await pestana();
    sala.contarLugaresPorVer((h, r) => h === SORTEO.listHash && r === SORTEO.round);
    sala.anotarLugaresPorVer(SORTEO);
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(marcas()).toHaveLength(1);
  });

  it("una marca vencida, o con una hora que no puede ser, no esconde nada", async () => {
    const m = await pestana();
    const clave = `tinkazo.lugares-por-ver.${SORTEO.listHash}.${SORTEO.round}`;
    for (const mala of [String(Date.now() - 1), String(Date.now() + 10 * m.VIVE_LA_MARCA_MS), "x"]) {
      localStorage.setItem(clave, mala);
      expect(m.faltanLugaresDe(SORTEO)).toBe(false);
      expect(marcas()).toEqual([]);
    }
  });

  it("si la pestaña que sorteaba ya no está, la otra saca la marca y vuelve a pintar", async () => {
    conCandados();
    const m = await pestana();
    // La marca quedó de una pestaña que el teléfono cerró sin avisar: nadie tiene su candado.
    localStorage.setItem(`tinkazo.lugares-por-ver.${SORTEO.listHash}.${SORTEO.round}`, String(Date.now() + 60_000));
    const oye = vi.fn();
    document.addEventListener(m.CAMBIARON_LOS_LUGARES, oye);
    try {
      expect(m.faltanLugaresDe(SORTEO)).toBe(true);
      await vi.waitFor(() => expect(oye).toHaveBeenCalled(), { timeout: 10_000 });
      expect(marcas()).toEqual([]);
      expect(m.faltanLugaresDe(SORTEO)).toBe(false);
      // Se pregunta dos veces antes de sacarla: la pestaña que sortea pudo recién estar tomando el candado.
      expect(candados.preguntas).toBe(2);
    } finally {
      document.removeEventListener(m.CAMBIARON_LOS_LUGARES, oye);
    }
  });

  it("mientras la pestaña que sortea sigue abierta la marca queda, y su candado se suelta con el último lugar", async () => {
    conCandados();
    const sala = await pestana();
    sala.anotarLugaresPorVer(SORTEO);
    // Otro show del mismo sorteo no toma otro candado.
    sala.anotarLugaresPorVer(SORTEO);
    expect(candados.tomados).toHaveLength(1);
    const otra = await pestana();
    expect(otra.faltanLugaresDe(SORTEO)).toBe(true);
    await vi.waitFor(() => expect(candados.preguntas).toBe(1));
    await Promise.resolve();
    expect(otra.faltanLugaresDe(SORTEO)).toBe(true);
    expect(marcas()).toHaveLength(1);
    sala.anotarLugaresPorVer(null);
    await vi.waitFor(() => expect(candados.tomados).toEqual([]));
  });

  it("sin almacén no lanza, y queda lo que sabe la página", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("lleno");
    });
    try {
      const sala = await pestana();
      sala.contarLugaresPorVer(() => true);
      expect(() => sala.anotarLugaresPorVer(SORTEO)).not.toThrow();
      expect(sala.faltanLugaresDe(SORTEO)).toBe(true);
    } finally {
      set.mockRestore();
    }
  });
});
