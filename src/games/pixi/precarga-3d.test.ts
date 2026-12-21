import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La precarga y el lanzamiento del 3D desde el motor (`pixi/index.ts`), corridos de verdad con lo de alrededor simulado:
 * qué se baja con la conexión lenta, qué se espera al lanzar y qué pasa si el 3D no llega a tiempo. No hay placa de video
 * ni red: los juegos son funciones que anotan con qué se lanzaron.
 */
const m = vi.hoisted(() => {
  const lanzados: string[] = [];
  const lanza = (quien: string) => async (): Promise<void> => void lanzados.push(quien);
  return {
    lanzados,
    lanza,
    entorno: { usa3D: false, puedeBajar3D: false, tope: null as number | null },
    reposo: [] as Array<[string, (() => Promise<unknown>) | undefined]>,
    precargados: [] as string[],
    lanzador3D: [] as Array<[string, unknown, number | null]>,
    marcados: [] as string[],
    /** Los topes con que se esperó algo, y si el tope vence antes de que llegue (`conTope`; la de verdad, en registro.test.ts). */
    topes: [] as Array<number | null>,
    vence: false,
  };
});

vi.mock("../../state", () => ({ playableGame: (g: string) => g }));
vi.mock("../../sound", () => ({ sonidoDelJuego: () => undefined }));
vi.mock("./stage", () => ({ warmPixi: async () => undefined, PixiInitError: class extends Error {} }));
vi.mock("./kit/catalogo", () => ({ JUEGOS: [{ id: "toborochi", cargar: async () => m.lanza("toborochi 2D") }] }));
vi.mock("../engine", () => ({
  usa3D: () => m.entorno.usa3D,
  puedeBajar3D: () => m.entorno.puedeBajar3D,
  topeDel3D: () => m.entorno.tope,
}));
// Entero, sin lo de verdad: `index.ts` usa solo esto (la parte de verdad se prueba en `tres/registro.test.ts`).
vi.mock("../tres/registro", () => ({
  marcarBajado3D: (j: string) => void m.marcados.push(j),
  precargar3D: async (j: string) => void m.precargados.push(j),
  bajarEnReposo: async (j: string, carga?: () => Promise<unknown>) => {
    m.reposo.push([j, carga]);
    return true;
  },
  conTope: <T>(p: Promise<T>, ms: number | null, siVence: T): Promise<T> => {
    m.topes.push(ms);
    if (!m.vence) return p;
    p.catch(() => undefined);
    return Promise.resolve(siVence);
  },
  lanzador3D: async (j: string, modulos: unknown, tope: number | null) => {
    m.lanzador3D.push([j, modulos, tope]);
    return null;
  },
}));
vi.mock("../llamas/carrera", () => ({ carreraPixi: m.lanza("carrera 2D"), carreraPixi3D: () => m.lanza("carrera 3D") }));
vi.mock("../llamas/carrera-3d", () => ({ crearVista3D: () => undefined }));

const beacon = { round: 1, randomness: "00", signature: "00" } as never;

beforeEach(() => {
  m.entorno.usa3D = false;
  m.entorno.puedeBajar3D = false;
  m.entorno.tope = null;
  m.reposo.length = 0;
  m.precargados.length = 0;
  m.lanzador3D.length = 0;
  m.marcados.length = 0;
  m.lanzados.length = 0;
  m.topes.length = 0;
  m.vence = false;
  vi.resetModules();
});

describe("la precarga del 3D", () => {
  it("con la conexión lenta y el 3D sin bajar, lo pide con la página quieta", async () => {
    m.entorno.puedeBajar3D = true;
    const { preloadPixi } = await import("./index");
    await preloadPixi("toborochi");
    await vi.waitFor(() => expect(m.reposo.map(([j]) => j)).toEqual(["toborochi"]));
    // Lo baja el registro con el módulo del juego.
    expect(m.reposo[0]?.[1]).toBeUndefined();
    expect(m.precargados).toEqual([]);
  });

  it("la carrera, con su propio módulo en 3D", async () => {
    m.entorno.puedeBajar3D = true;
    const { preloadPixi } = await import("./index");
    await preloadPixi("race");
    await vi.waitFor(() => expect(m.reposo.map(([j]) => j)).toEqual(["race"]));
    const carga = m.reposo[0]?.[1];
    expect(typeof carga).toBe("function");
    await expect(carga?.()).resolves.toHaveProperty("crearVista3D");
    expect(m.precargados).toEqual([]);
  });

  it("si el 3D ya se usa, se precarga para el show y no se pide nada en reposo", async () => {
    m.entorno.usa3D = true;
    m.entorno.puedeBajar3D = true;
    const { preloadPixi } = await import("./index");
    await preloadPixi("toborochi");
    expect(m.precargados).toEqual(["toborochi"]);
    expect(m.reposo).toEqual([]);
  });

  it("donde el 3D no puede (ahorro de datos, equipo justo), no se baja nada", async () => {
    const { preloadPixi } = await import("./index");
    await preloadPixi("toborochi");
    await preloadPixi("race");
    expect(m.reposo).toEqual([]);
    expect(m.precargados).toEqual([]);
  });
});

describe("el lanzamiento con la conexión lenta no espera de más al 3D", () => {
  it("un juego del kit pide su 3D con el tope del motor, y si no llega sigue el 2D", async () => {
    m.entorno.usa3D = true;
    m.entorno.tope = 3000;
    const { playPixi } = await import("./index");
    await expect(playPixi("toborochi", ["Ana", "Nora"], [0], beacon, () => undefined)).resolves.toBe(true);
    expect(m.lanzador3D).toEqual([["toborochi", undefined, 3000]]);
    expect(m.lanzados).toEqual(["toborochi 2D"]);
  });

  it("la carrera: si su 3D no llega en el tope, corre la de siempre, y lo que baja igual queda anotado para la que sigue", async () => {
    m.entorno.usa3D = true;
    m.entorno.tope = 3000;
    m.vence = true;
    const { playPixi } = await import("./index");
    await expect(playPixi("race", ["Ana", "Nora"], [0], beacon, () => undefined)).resolves.toBe(true);
    expect(m.topes).toEqual([3000]);
    expect(m.lanzados).toEqual(["carrera 2D"]);
    await vi.waitFor(() => expect(m.marcados).toEqual(["race"]));
  });

  it("la carrera sin tope (conexión buena) espera su 3D y lo usa", async () => {
    m.entorno.usa3D = true;
    const { playPixi } = await import("./index");
    await expect(playPixi("race", ["Ana", "Nora"], [0], beacon, () => undefined)).resolves.toBe(true);
    expect(m.topes).toEqual([null]);
    expect(m.lanzados).toEqual(["carrera 3D"]);
    expect(m.marcados).toEqual(["race"]);
  });
});
