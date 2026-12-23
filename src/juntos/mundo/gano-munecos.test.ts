// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Clave } from "../../personajes/clave";

/** Los retratos que ya están, y los que se piden: llegan con `llegan`. */
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), pedidos: [] as { claves: unknown[]; op: { oro?: boolean; ya?: boolean } }[], llegan: (): void => undefined }));
vi.mock("../../personajes/retrato", async (de) => ({
  ...(await de<object>()),
  retratoListo: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  retratoNitido: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  pedirRetratos: (claves: (Clave | null)[], op = {}) => {
    banco.pedidos.push({ claves, op });
    return new Promise((listo) => (banco.llegan = () => listo(claves.map(() => null))));
  },
}));
vi.mock("../../ui/show/escena", async (de) => {
  const m = await de<typeof import("../../ui/show/escena")>();
  return { ...m, armarEscena: vi.fn(m.armarEscena), pintarGano: vi.fn() };
});
import { armarEscena } from "../../ui/show/escena";
import { crearGentio } from "../../ui/show/gentio";
import { pintarAQuienGano, type LoQueSalio } from "./gano";

const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Flores"], claves = crearGentio(NOMBRES).todos.map((q) => q.clave as string);
const salio: LoQueSalio = { nombres: NOMBRES, ganadores: [1], vistos: [0], recien: 0, total: 1, turnos: false, premio: "Termo" };
const conMunecos = (): boolean => vi.mocked(armarEscena).mock.lastCall?.[0].munecos != null;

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

it("si el show terminó sin los muñecos, la página del celular los hace y pasan todos juntos: nadie queda en cuadritos", async () => {
  banco.hechos.set(claves[0] as string, document.createElement("canvas"));
  await pintarAQuienGano(document.querySelector(".caja") as HTMLElement, salio, 0, null, () => true);
  expect(conMunecos()).toBe(false);
  // Quien ganó y los que se ven alrededor, con la página quieta.
  expect(banco.pedidos).toEqual([{ claves: [claves[1], claves[0], claves[2]], op: {} }]);
  for (const k of claves) banco.hechos.set(k, document.createElement("canvas"));
  banco.llegan();
  await vi.waitFor(() => expect(conMunecos()).toBe(true));
  // Y recién ahí, el dorado de quien ganó.
  await vi.waitFor(() => expect(banco.pedidos.slice(1).map((p) => [p.claves, p.op.oro])).toEqual([[[claves[1]], true], [[claves[1]], true]]));
});

it("si no llegan, queda como salió, y si ya estaban no se pide ninguno más que el dorado", async () => {
  const caja = document.querySelector(".caja") as HTMLElement;
  await pintarAQuienGano(caja, salio, 0, null, () => true);
  banco.llegan();
  await new Promise((r) => setTimeout(r));
  expect(conMunecos()).toBe(false);
  expect(banco.pedidos).toHaveLength(1);
  for (const k of claves) banco.hechos.set(k, document.createElement("canvas"));
  banco.pedidos.length = 0;
  await pintarAQuienGano(caja, salio, 0, null, () => true);
  expect(conMunecos()).toBe(true);
  expect(banco.pedidos.every((p) => p.op.oro)).toBe(true);
});
