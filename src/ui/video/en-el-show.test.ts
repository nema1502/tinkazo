// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

/** Cuándo baja la pantalla del video (#748): con el resultado a la vista y la página quieta, y nunca con otro sorteo en marcha. */

const h = vi.hoisted(() => ({ pedida: vi.fn(), baja: true }));
vi.mock("../draw", () => ({ hayVideoDeAhora: () => true, shareProof: vi.fn() }));
vi.mock("./se-puede", () => ({ sePuede: async () => true }));
vi.mock("./puerta", () => ({
  hayVideo: () => true,
  bajarElVideo: (...x: unknown[]) => (h.pedida(...x), h.baja ? Promise.resolve({}) : Promise.reject(new Error("se cortó"))),
}));

import { ofrecerEnElShow, QUIETA_MS } from "./en-el-show";

const dice = (momento: string): void => void document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento } }));
/** La escena trae sus botones y cuenta que alguien ganó. */
const gano = (): void => {
  document.body.innerHTML = '<div class="sg-abajo"><button id="btn-proof">Compartir</button></div>';
  dice("gano");
  expect(document.getElementById("btn-video")).not.toBeNull();
};
const pasan = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));

it("baja sola un rato después del resultado. Si arranca otro sorteo no se pide, y si falló tampoco se reintenta en el show", async () => {
  await ofrecerEnElShow();
  for (const m of ["entra", "corre", "golpe"]) dice(m);
  await pasan(QUIETA_MS * 3);
  expect(h.pedida).not.toHaveBeenCalled();

  gano();
  await pasan(QUIETA_MS - 1);
  expect(h.pedida).not.toHaveBeenCalled();
  // Siguiente premio justo antes de que baje.
  dice("sigue");
  await pasan(QUIETA_MS * 3);
  expect(h.pedida).not.toHaveBeenCalled();

  h.baja = false;
  gano();
  await pasan(QUIETA_MS);
  // Nadie la espera: sin el segundo intento.
  expect(h.pedida.mock.calls).toEqual([[false]]);
  for (const m of ["sigue", "entra", "corre", "golpe"]) dice(m);
  await pasan(QUIETA_MS * 3);
  expect(h.pedida).toHaveBeenCalledOnce();

  // Con el resultado que sigue se prueba otra vez, y una vez bajada no se pide más.
  h.baja = true;
  for (let i = 0; i < 2; i++) {
    gano();
    await pasan(QUIETA_MS);
    expect(h.pedida).toHaveBeenCalledTimes(2);
  }
  vi.useRealTimers();
});
