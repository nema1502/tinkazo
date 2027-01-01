// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Clave } from "../../personajes/clave";

/** Los retratos que ya están, y los que se piden: llegan con su `listo`. */
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), pedidos: [] as { claves: unknown[]; op: { oro?: boolean; ya?: boolean }; listo: (si: boolean) => void }[] }));
vi.mock("../../personajes/retrato", async (de) => ({
  ...(await de<object>()),
  retratoListo: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  retratoNitido: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  pedirRetratos: (claves: (Clave | null)[], op = {}) => {
    return new Promise((listo) => banco.pedidos.push({ claves, op, listo: (si) => listo(claves.map(() => (si ? document.createElement("canvas") : null))) }));
  },
}));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../../ui/show/escena", async (de) => {
  const m = await de<typeof import("../../ui/show/escena")>();
  return { ...m, armarEscena: vi.fn(m.armarEscena), pintarGano: vi.fn() };
});
import { armarEscena } from "../../ui/show/escena";
import { crearGentio } from "../../ui/show/gentio";
import type { MunecosDelFinal } from "../../ui/show/munecos-del-final";
import { pintarAQuienGano, type LoQueSalio } from "./gano";

const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Flores"], claves = crearGentio(NOMBRES).todos.map((q) => q.clave as string);
const salio: LoQueSalio = { ronda: 1, nombres: NOMBRES, ganadores: [1], vistos: [0], cerrados: [], recien: 0, total: 1, turnos: false, premio: "Termo" };
const ellos = (): MunecosDelFinal => vi.mocked(armarEscena).mock.lastCall?.[0].munecos as MunecosDelFinal;
/** Contesta todo lo pedido: con su muñeco, o que acá no se puede. */
const contestar = async (si: boolean): Promise<void> => {
  for (const p of banco.pedidos.splice(0)) p.listo(si);
  await new Promise((r) => setTimeout(r));
};

beforeEach(() => {
  banco.hechos.clear();
  banco.pedidos.length = 0;
  vi.mocked(armarEscena).mockClear();
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (k === "measureText" ? (s: string) => ({ width: s.length * 12 }) : () => ({ addColorStop: () => undefined })),
    set: (o, k: string, v) => ((o[k] = v), true),
  }) as never);
  document.body.innerHTML = '<div id="vivo"><div class="caja"></div></div>';
});
afterEach(() => vi.restoreAllMocks());

it("si al terminar el show falta alguno, sale con los que están: primero llega el dorado de quien ganó, y después los que falten", async () => {
  banco.hechos.set(claves[0] as string, document.createElement("canvas"));
  await pintarAQuienGano(document.querySelector(".caja") as HTMLElement, salio, 0, null, () => true);
  expect(ellos().gana).toBeNull();
  expect(vi.mocked(armarEscena).mock.results.at(-1)?.value.gente).toHaveLength(1);
  // Solo quien ganó, y ya: nadie espera a los demás para verla.
  expect(banco.pedidos.map((p) => [p.claves, p.op.oro, p.op.ya])).toEqual([[[claves[1]], true, true], [[claves[1]], true, true]]);
  await contestar(true);
  expect(ellos().dorados?.cuadros).toHaveLength(2);
  expect(banco.pedidos.map((p) => [p.claves, p.op.oro])).toEqual([[[claves[2]], undefined]]);
  await contestar(true);
  expect(ellos().llegaron.has(claves[2] as Clave)).toBe(true);
});

it("si no se puede, queda como salió, y si ya estaban no se pide ninguno más que el dorado", async () => {
  const caja = document.querySelector(".caja") as HTMLElement;
  await pintarAQuienGano(caja, salio, 0, null, () => true);
  await contestar(false);
  expect(ellos().dorados).toBeNull();
  expect(banco.pedidos).toEqual([]);
  for (const k of claves) banco.hechos.set(k, document.createElement("canvas"));
  await pintarAQuienGano(caja, salio, 0, null, () => true);
  expect(ellos().gana).not.toBeNull();
  await contestar(true);
  expect(banco.pedidos).toEqual([]);
});

it("si el 3D todavía no bajó, se vuelve a pedir: quien ganó llega igual, y con la gente que ya está", async () => {
  vi.useFakeTimers();
  try {
    await pintarAQuienGano(document.querySelector(".caja") as HTMLElement, salio, 0, null, () => true);
    const di = async (si: boolean): Promise<void> => {
      for (const p of banco.pedidos.splice(0)) p.listo(si);
      await vi.advanceTimersByTimeAsync(0);
    };
    await di(false);
    expect(banco.pedidos).toEqual([]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(banco.pedidos.map((p) => [p.claves, p.op.oro])).toEqual([[[claves[1]], true], [[claves[1]], true]]);
    await di(false);
    await vi.advanceTimersByTimeAsync(2_000);
    // Los demás se hicieron mientras tanto.
    for (const k of [claves[0], claves[2]]) banco.hechos.set(k as string, document.createElement("canvas"));
    await di(true);
    expect(ellos().dorados?.cuadros).toHaveLength(2);
    expect(vi.mocked(armarEscena).mock.results.at(-1)?.value.gente).toHaveLength(2);
    expect(banco.pedidos).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(banco.pedidos).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it("si se pasó a otra cosa, no se insiste más", async () => {
  vi.useFakeTimers();
  try {
    await pintarAQuienGano(document.querySelector(".caja") as HTMLElement, salio, 0, null, () => true);
    for (const p of banco.pedidos.splice(0)) p.listo(false);
    await vi.advanceTimersByTimeAsync(0);
    document.querySelector("canvas")?.remove();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(banco.pedidos.length).toBeLessThanOrEqual(2);
  } finally {
    vi.useRealTimers();
  }
});
