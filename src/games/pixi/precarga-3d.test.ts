import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La precarga y el lanzamiento del 3D desde el motor (`pixi/index.ts`), corridos de verdad con lo de alrededor simulado: qué se
 * baja, qué se espera al lanzar y qué pasa si el 3D no llega. No hay placa de video ni red: los juegos son funciones que anotan
 * con qué se lanzaron.
 */
const m = vi.hoisted(() => {
  const lanzados: string[] = [];
  const lanza = (quien: string) => async (): Promise<void> => void lanzados.push(quien);
  return {
    lanzados,
    lanza,
    usa3D: true,
    /** Lo que contesta el registro: el lanzador en 3D, o null si no bajó. */
    en3D: null as null | (() => Promise<void>),
    precargados: [] as string[],
    /** Los topes con que se esperó algo, y si el tope vence antes de que llegue. */
    topes: [] as Array<number | null>,
    vence: false,
  };
});

vi.mock("../../state", () => ({ playableGame: (g: string) => g }));
vi.mock("../../sound", () => ({ sonidoDelJuego: () => undefined }));
vi.mock("./stage", () => ({ warmPixi: async () => undefined, PixiInitError: class PixiInitError extends Error {} }));
vi.mock("./kit/catalogo", () => ({ JUEGOS: [{ id: "toborochi", cargar: async () => m.lanza("toborochi 2D") }] }));
vi.mock("../engine", () => ({ usa3D: () => m.usa3D }));
vi.mock("../tres/registro", () => ({
  precargar3D: async (j: string) => void m.precargados.push(j),
  lanzador3D: async () => m.en3D,
}));
vi.mock("../tope-del-3d", () => ({
  TOPE_DEL_3D: 8000,
  conTope: <T>(p: Promise<T>, ms: number | null, siVence: T): Promise<T> => {
    m.topes.push(ms);
    if (!m.vence) return p;
    p.catch(() => undefined);
    return Promise.resolve(siVence);
  },
}));
vi.mock("../llamas/carrera", () => ({ carreraPixi: m.lanza("carrera 2D"), carreraPixi3D: () => m.lanza("carrera 3D") }));
vi.mock("../llamas/carrera-3d", () => ({ crearVista3D: () => undefined }));

const beacon = { round: 1, randomness: "00", signature: "00" } as never;
const jugar = async (juego: "toborochi" | "race", tope?: number): Promise<boolean> => (await import("./index")).playPixi(juego, ["Ana", "Nora"], [0], beacon, () => undefined, tope);

beforeEach(() => {
  m.usa3D = true;
  m.en3D = m.lanza("toborochi 3D");
  m.vence = false;
  for (const l of [m.lanzados, m.precargados, m.topes]) l.length = 0;
  // `index.ts` anota el juego en el estadio: en Node no hay página.
  vi.stubGlobal("document", { getElementById: () => null });
  vi.resetModules();
});

describe("el show en 3D, o nada", () => {
  it("un juego del kit y la carrera se lanzan en 3D, con el tope del motor", async () => {
    await expect(jugar("toborochi")).resolves.toBe(true);
    await expect(jugar("race")).resolves.toBe(true);
    expect(m.lanzados).toEqual(["toborochi 3D", "carrera 3D"]);
    expect(m.topes).toEqual([8000, 8000]);
    // Con el show a una hora fija, el que le dice quien lo lanza.
    await jugar("race", 1300);
    expect(m.topes[2]).toBe(1300);
  });

  it("si el 3D no bajó, no hay dos dimensiones de reemplazo: dice que no y quien llama sigue con el mundo", async () => {
    m.en3D = null;
    await expect(jugar("toborochi")).resolves.toBe(false);
    m.vence = true;
    await expect(jugar("race")).resolves.toBe(false);
    expect(m.lanzados).toEqual([]);
  });

  it("si el show terminó sin él mientras bajaba, no se arma, y nadie lo reemplaza con el mundo", async () => {
    const { playPixi } = await import("./index");
    await expect(playPixi("race", ["Ana", "Nora"], [0], beacon, () => undefined, 8000, () => false)).resolves.toBe(true);
    expect(m.lanzados).toEqual([]);
  });

  it("con ?motor=2d, que solo usan los auditores, el dibujo en dos dimensiones, sin tope", async () => {
    m.usa3D = false;
    await expect(jugar("toborochi")).resolves.toBe(true);
    await expect(jugar("race")).resolves.toBe(true);
    expect(m.lanzados).toEqual(["toborochi 2D", "carrera 2D"]);
    expect(m.topes).toEqual([null, null]);
  });
});

describe("la precarga", () => {
  it("baja el módulo en 3D del juego; el de la carrera baja con ella", async () => {
    const { preloadPixi } = await import("./index");
    await preloadPixi("toborochi");
    await preloadPixi("race");
    expect(m.precargados).toEqual(["toborochi"]);
    expect(m.lanzados).toEqual([]);
  });
});
