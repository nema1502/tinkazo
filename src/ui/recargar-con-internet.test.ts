// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ mira: vi.fn(), recargar: vi.fn() }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: h.mira }));
vi.mock("../se-va", () => ({ recargarPagina: h.recargar }));

/** Recargar sin internet dejaba la página de error del navegador, con quien ganó perdido de vista. */

const tarda = (como: Internet, ms: number) => () => new Promise<Internet>((r) => setTimeout(() => r(como), ms));
const tocar = async (sigue: () => boolean = () => true) => {
  const paso: string[] = [], { recargarConInternet } = await import("./recargar-con-internet");
  h.recargar.mockImplementation(() => void paso.push("recarga"));
  const o = { esperar: () => void paso.push("espera"), noSePuede: (clave: string) => void paso.push(clave), sigue, antes: () => void paso.push("antes") };
  const toques = [recargarConInternet(o), recargarConInternet(o)];
  await vi.advanceTimersByTimeAsync(5_000);
  await Promise.all(toques);
  return paso;
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

it.each(["bien", "lento"] as const)("con internet (%s) recarga una sola vez, aunque se toque dos, y antes guarda lo suyo", async (como) => {
  h.mira.mockImplementation(tarda(como, 100));
  expect(await tocar()).toEqual(["antes", "recarga"]);
});

it.each([["sin", "recargarSinInternet"], ["mudo", "recargarInternetMudo"]] as const)("sin internet (%s) no recarga: dice lo que pasa", async (como, clave) => {
  h.mira.mockImplementation(tarda(como, 100));
  expect(await tocar()).toEqual([clave]);
});

/** Una conexión que contesta a los `ms`, si se la espera. */
const contestaA = (ms: number) => (tope = 4_000) => tarda(ms <= tope ? "lento" : "mudo", 100)();

it("con una conexión tan lenta que nadie contesta a tiempo lo dice, y el segundo toque la espera más y recarga", async () => {
  h.mira.mockImplementation(contestaA(9_000));
  expect(await tocar()).toEqual(["recargarInternetMudo"]);
  expect(await tocar()).toEqual(["antes", "recarga"]);
});

it("con un wifi que no lleva a ningún lado no recarga nunca: dejaba la página de error del navegador", async () => {
  h.recargar.mockClear();
  h.mira.mockImplementation(contestaA(Infinity));
  expect([await tocar(), await tocar(), await tocar()]).toEqual([["recargarInternetMudo"], ["recargarInternetMudo"], ["recargarInternetMudo"]]);
  expect(h.recargar).not.toHaveBeenCalled();
  // Sin internet no recarga nunca, y lo de antes ya no cuenta.
  h.mira.mockImplementation(tarda("sin", 100));
  expect([await tocar(), await tocar()]).toEqual([["recargarSinInternet"], ["recargarSinInternet"]]);
  h.mira.mockImplementation(tarda("mudo", 100));
  expect(await tocar()).toEqual(["recargarInternetMudo"]);
});

it.each(["bien", "lento", "mudo"] as const)("si mientras miraba (%s) empezó un sorteo, no recarga ni dice nada", async (como) => {
  h.recargar.mockClear();
  let empezo = false;
  h.mira.mockImplementation(tarda(como, 3_000));
  setTimeout(() => (empezo = true), 300);
  expect(await tocar(() => !empezo)).toEqual([]);
  expect(h.recargar).not.toHaveBeenCalled();
});

it("si la respuesta tarda, el toque no queda mudo", async () => {
  h.mira.mockImplementation(tarda("mudo", 4_000));
  expect(await tocar()).toEqual(["espera", "recargarInternetMudo"]);
});
