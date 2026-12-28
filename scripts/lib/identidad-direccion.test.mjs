import { afterEach, describe, expect, it, vi } from "vitest";
import { direccionDeIdentidad } from "./identidad-direccion.mjs";

const base = "http://localhost:4173";

afterEach(() => {
  vi.doUnmock("./browser.mjs");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("la dirección del auditor de identidad", () => {
  it("por defecto conserva la escena de la carrera sin pedir motor ni compartir", () => {
    expect(direccionDeIdentidad({ base, juego: "race", gente: 8 })).toBe(`${base}/?pose=1&pace=normal&auditar=identidad&n=8`);
  });

  it("conserva el motor pedido, los premios y los nombres difíciles", () => {
    expect(direccionDeIdentidad({ base, juego: "wheel", gente: 18, motor: "pixi", premios: 3, extremos: true }))
      .toBe(`${base}/?pose=wheel&motor=pixi&pace=normal&auditar=identidad&n=18&nw=3&extremos=1`);
  });

  it("al abrir con --compartir se activa el modo de las fichas y del 3D sin forzar motor", async () => {
    const url = new URL(direccionDeIdentidad({ base, juego: "pinata", gente: 18, compartir: true }));
    expect(url.searchParams.has("motor")).toBe(false);
    vi.stubGlobal("location", url);
    const datos = new Map();
    vi.stubGlobal("sessionStorage", { setItem: (k, v) => datos.set(k, v), getItem: (k) => datos.get(k) ?? null });
    const { paraCompartir } = await import("../../src/state.ts");
    const { compartiendo } = await import("../../src/games/tres/compartir.ts");
    expect(paraCompartir()).toBe(true);
    expect(compartiendo()).toBe(true);
  });

  it.each([
    [["pinata"], "pinata", ""],
    [["pinata", "--compartir"], "pinata", "&compartir=1"],
    [["--compartir", "pinata", "--extremos"], "pinata", "&extremos=1&compartir=1"],
  ])("la orden %j abre la escena pedida", async (args, pose, extras) => {
    const navegar = vi.fn();
    const send = async (metodo, datos) => {
      if (metodo !== "Page.navigate") return;
      navegar(datos.url);
      throw new Error("Fin de la prueba al navegar");
    };
    vi.doMock("./browser.mjs", () => ({ launch: async () => ({ open: async () => ({ send }), close: async () => {} }) }));
    vi.stubEnv("TINKAZO_GPU", process.env.TINKAZO_GPU);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const argv = process.argv;
    try {
      process.argv = ["node", "scripts/audit-identidad.mjs", ...args];
      await expect(import("../audit-identidad.mjs")).rejects.toThrow("Fin de la prueba al navegar");
      expect(navegar).toHaveBeenCalledWith(`${base}/?pose=${pose}&pace=normal&auditar=identidad&n=8${extras}`);
    } finally {
      process.argv = argv;
    }
  });
});
