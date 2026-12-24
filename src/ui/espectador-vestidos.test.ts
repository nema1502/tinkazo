// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Quien mira desde su celular con un enlace que trae personajes elegidos. Lo que los viste baja aparte y puede tardar. */
const h = vi.hoisted(() => ({ baja: (): void => undefined, puerta: Promise.resolve(), viste: vi.fn() }));
vi.mock("../vestidor/registro", async () => {
  await h.puerta;
  return { vestirALaLista: h.viste };
});
import { vestirALosDelEnlace } from "./espectador";

const M = { m: [[0, "12"]] as [number, string][], n: ["Ana", "Beto"] };
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  h.viste.mockReset();
});
afterEach(() => vi.useRealTimers());

it("si lo que los viste llega tarde no se pone: el show puede estar andando", async () => {
  h.puerta = new Promise<void>((r) => (h.baja = r));
  let abrio = false;
  void vestirALosDelEnlace(M).then(() => (abrio = true));
  // Mientras tanto ya se ve el fondo de la vista, y no la portada.
  expect(document.querySelector(".espera .en-vivo")?.textContent).toMatch(/\S/);
  expect(document.querySelector(".espectador")).toBeNull();
  await vi.advanceTimersByTimeAsync(1_400);
  expect(abrio).toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(abrio).toBe(true);
  expect(document.querySelector(".espera")).toBeNull();
  h.baja();
  await vi.advanceTimersByTimeAsync(5_000);
  await vi.dynamicImportSettled();
  expect(h.viste).not.toHaveBeenCalled();
});

it("si llega a tiempo, están vestidos antes de abrir", async () => {
  h.puerta = Promise.resolve();
  const espera = vestirALosDelEnlace(M);
  await vi.dynamicImportSettled();
  await espera;
  expect(h.viste).toHaveBeenCalledTimes(1);
  expect((h.viste.mock.lastCall![0] as () => Map<string, string>)()).toEqual(new Map([["Ana", "12"]]));
  expect(document.querySelector(".espera")).toBeNull();
});
