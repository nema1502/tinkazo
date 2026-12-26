// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ mira: vi.fn(), recargar: vi.fn() }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: h.mira }));
vi.mock("../se-va", () => ({ recargarPagina: h.recargar }));

import { recargarConInternet } from "./recargar-con-internet";

/** Recargar sin internet dejaba la página de error del navegador, con quien ganó perdido de vista. */

const tarda = (como: Internet, ms: number) => () => new Promise<Internet>((r) => setTimeout(() => r(como), ms));
const tocar = async () => {
  const paso: string[] = [];
  h.recargar.mockImplementation(() => void paso.push("recarga"));
  const o = { esperar: () => void paso.push("espera"), noSePuede: () => void paso.push("no se puede"), antes: () => void paso.push("antes") };
  const toques = [recargarConInternet(o), recargarConInternet(o)];
  await vi.advanceTimersByTimeAsync(5_000);
  await Promise.all(toques);
  return paso;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it.each(["bien", "lento"] as const)("con internet (%s) recarga una sola vez, aunque se toque dos, y antes guarda lo suyo", async (como) => {
  h.mira.mockImplementation(tarda(como, 100));
  expect(await tocar()).toEqual(["antes", "recarga"]);
});

it.each(["sin", "mudo"] as const)("sin internet (%s) no recarga: lo dice", async (como) => {
  h.mira.mockImplementation(tarda(como, 100));
  expect(await tocar()).toEqual(["no se puede"]);
});

it("si la respuesta tarda, el toque no queda mudo", async () => {
  h.mira.mockImplementation(tarda("mudo", 4_000));
  expect(await tocar()).toEqual(["espera", "no se puede"]);
});
