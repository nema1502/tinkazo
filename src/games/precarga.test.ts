import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El juego se baja apenas hay lista, con la página quieta, y una sola vez (`engine.ts`). La conexión lenta y el ahorro de datos no
 * lo frenan: es lo que el show necesita. No hay red: los módulos son funciones que anotan lo que se les pidió.
 */
const m = vi.hoisted(() => ({ carrera: [] as string[], congelada: null as null | string[], bajados: [] as string[], listas: [] as string[][], mundos: [] as string[], webgl: true, falla: false, cuelga: false }));
vi.mock("../state", () => ({
  params: new URLSearchParams(""),
  motorNuevo: () => true,
  elMotor: () => null,
  // Como la de verdad: con mucha gente la ruleta pasa a otro juego, y con muchos premios a otro más.
  juegoQueSeJuega: (g: string, n: number, premios: number) => (g === "wheel" && n > 200 ? (premios > 8 ? "pinata" : "race") : g),
}));
vi.mock("../lista-cerrada", () => ({ laListaCerrada: () => m.congelada }));
vi.mock("../sonidos/pistas-enganche", () => ({ precargarPista: () => undefined }));
vi.mock("./webgl", () => ({ hasWebGL: () => m.webgl }));
vi.mock("./pixi", () => ({
  preloadPixi: async (g: string, nombres?: readonly string[]) => {
    if (nombres) m.listas.push([...nombres]);
    else m.bajados.push(g);
    if (m.cuelga) await new Promise(() => undefined);
    if (m.falla) throw new Error("se cortó");
  },
}));
vi.mock("./llamas/carrera-3d-antes", () => ({ adelantar: (n: string[]) => void m.carrera.push(n.join()), soltarLoAdelantado: () => void m.carrera.push("nada") }));
vi.mock("./mundo", () => ({
  precargarMundo: (g: string, oscuro: boolean) => {
    m.mundos.push(`${g} ${oscuro ? "noche" : "día"}`);
  },
}));

let quieta: (() => void)[] = [];
beforeEach(() => {
  vi.resetModules();
  Object.assign(m, { webgl: true, falla: false, cuelga: false, congelada: null });
  m.carrera.length = m.bajados.length = m.mundos.length = m.listas.length = 0;
  quieta = [];
  vi.stubGlobal("requestIdleCallback", (f: () => void) => quieta.push(f));
  vi.stubGlobal("document", { documentElement: { dataset: { theme: "dark" } } });
  vi.stubGlobal("navigator", { connection: { saveData: true, effectiveType: "2g" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("precargarConLista", () => {
  it("espera a que la página se aquiete, y baja el último juego que quedó elegido, una vez", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("sapo", 12, 1);
    precargarConLista("trompo", 13, 1);
    expect(quieta).toHaveLength(1);
    expect(m.bajados).toEqual([]);
    quieta[0]?.();
    await vi.waitFor(() => expect(m.bajados).toEqual(["trompo"]));
    await vi.waitFor(() => expect(m.mundos).toEqual(["trompo noche"]));
    // Más nombres no lo vuelven a pedir; otro juego, sí.
    precargarConLista("trompo", 40, 1);
    expect(quieta).toHaveLength(1);
    precargarConLista("race", 40, 1);
    expect(quieta).toHaveLength(2);
  });

  it("si la lista crece mientras se aquieta, vale la última cantidad: con 250 no se baja la ruleta", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("wheel", 8, 1);
    precargarConLista("wheel", 250, 1);
    quieta[0]?.();
    await vi.waitFor(() => expect(m.bajados).toEqual(["race"]));
  });

  it("cuenta los premios: baja el juego que se va a ver, no el de un sorteo de uno solo", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("wheel", 250, 1);
    precargarConLista("wheel", 250, 12);
    quieta[0]?.();
    await vi.waitFor(() => expect(m.bajados).toEqual(["pinata"]));
    // La de un premio es otro juego: ese todavía no se bajó.
    precargarConLista("wheel", 250, 12);
    expect(quieta).toHaveLength(1);
    precargarConLista("wheel", 250, 1);
    expect(quieta).toHaveLength(2);
  });

  it("sin una lista todavía, nada", async () => {
    const { precargarConLista } = await import("./engine");
    for (const n of [0, 1]) precargarConLista("sapo", n, 1);
    expect(quieta).toEqual([]);
  });

  it("donde no hay requestIdleCallback (Safari), igual", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const { precargarConLista } = await import("./engine");
    precargarConLista("sapo", 5, 1);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    await vi.waitFor(() => expect(m.bajados).toEqual(["sapo"]));
  });
});

describe("preloadGame", () => {
  it("sin WebGL baja solo el mundo del juego", async () => {
    m.webgl = false;
    const { preloadGame } = await import("./engine");
    preloadGame("pinata", 8, 1);
    await vi.waitFor(() => expect(m.mundos).toEqual(["pinata noche"]));
    expect(m.bajados).toEqual([]);
  });

  it("el mundo no espera al 3D: está aunque el 3D no termine nunca de bajar, o se corte", async () => {
    for (const como of ["cuelga", "falla"] as const) {
      vi.resetModules();
      m.mundos.length = 0;
      Object.assign(m, { cuelga: false, falla: false, [como]: true });
      const { preloadGame } = await import("./engine");
      preloadGame("sapo", 8, 1);
      await vi.waitFor(() => expect(m.mundos, como).toEqual(["sapo noche"]));
    }
  });

  it("la imagen es la del tema que se va a ver: sin tema forzado, el del aparato, y si cambia se pide la otra", async () => {
    const pagina: { theme?: string } = {};
    vi.stubGlobal("document", { documentElement: { dataset: pagina } });
    let oscuro = false;
    vi.stubGlobal("matchMedia", () => ({ matches: oscuro }));
    const { preloadGame } = await import("./engine");
    preloadGame("sapo", 8, 1);
    preloadGame("sapo", 8, 1);
    await vi.waitFor(() => expect(m.mundos).toEqual(["sapo día"]));
    oscuro = true;
    preloadGame("sapo", 8, 1);
    await vi.waitFor(() => expect(m.mundos).toEqual(["sapo día", "sapo noche"]));
    pagina.theme = "light";
    preloadGame("sapo", 8, 1);
    await vi.waitFor(() => expect(m.mundos).toEqual(["sapo día", "sapo noche", "sapo día"]));
    // El juego, una sola vez.
    expect(m.bajados).toEqual(["sapo"]);
  });

  it("con la lista cerrada la carrera se adelanta con esa gente, también si el juego ya estaba bajado, y otro juego la suelta", async () => {
    const { preloadGame } = await import("./engine");
    preloadGame("race", 3, 1);
    // Todavía no hay lista cerrada: no se sabe con quiénes.
    await vi.waitFor(() => expect(m.bajados).toEqual(["race"]));
    expect(m.carrera).toEqual([]);
    m.congelada = ["Ana", "Beto", "Nora"];
    preloadGame("race", 3, 1);
    await vi.waitFor(() => expect(m.carrera).toEqual(["Ana,Beto,Nora"]));
    preloadGame("sapo", 3, 1);
    await vi.waitFor(() => expect(m.carrera).toEqual(["Ana,Beto,Nora", "nada"]));
    expect(m.bajados).toEqual(["race", "sapo"]);
    // El celular de quien mira no tiene lista cerrada: los nombres le llegan en su enlace.
    vi.resetModules();
    m.congelada = null;
    const celular = await import("./engine");
    celular.precargarConLista("race", 2, 1, ["Tito", "Rosa"]);
    quieta.at(-1)?.();
    await vi.waitFor(() => expect(m.carrera.at(-1)).toBe("Tito,Rosa"));
  });

  it("sin WebGL no se adelanta nada", async () => {
    m.webgl = false;
    m.congelada = ["Ana", "Beto"];
    const { preloadGame } = await import("./engine");
    preloadGame("race", 2, 1);
    await vi.waitFor(() => expect(m.mundos).toEqual(["race noche"]));
    expect(m.carrera).toEqual([]);
  });

  it("con la lista cerrada los nombres llegan al juego, aunque ya estuviera bajado: así arma a su gente antes del sorteo", async () => {
    const { preloadGame } = await import("./engine");
    preloadGame("toborochi", 2, 1);
    await vi.waitFor(() => expect(m.bajados).toEqual(["toborochi"]));
    preloadGame("toborochi", 2, 1, ["Ana", "Beto"]);
    await vi.waitFor(() => expect(m.listas).toEqual([["Ana", "Beto"]]));
    // Quien sella y el celular que mira los pasan, escritos como los muestra el show.
    expect(readFileSync("src/ui/freeze.ts", "utf8")).toMatch(/preloadGame\(app\.game, f\.names\.length, .*, paraMostrar\(f\.names\)\);/);
    expect(readFileSync("src/ui/espectador.ts", "utf8")).toContain("precargarConLista(datos.g, datos.n.length, datos.w, paraMostrar(datos.n))");
  });

  it("si la bajada se corta, la próxima vez se vuelve a pedir", async () => {
    m.falla = true;
    const { preloadGame } = await import("./engine");
    preloadGame("sapo", 8, 1);
    await vi.waitFor(() => expect(m.bajados).toEqual(["sapo"]));
    await vi.waitFor(() => {
      preloadGame("sapo", 8, 1);
      expect(m.bajados.length).toBeGreaterThan(1);
    });
  });
});
