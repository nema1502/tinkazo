// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alGastarse, plazoALaVista } from "./a-la-vista";

let tapada = false;
const poner = (si: boolean) => {
  tapada = si;
  document.dispatchEvent(new Event("visibilitychange"));
};
beforeEach(() => {
  tapada = false;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => tapada);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const mirando = async (fin: Promise<string>) => Promise.race([fin, Promise.resolve("sigue")]);

it("a la vista, vence a su hora", async () => {
  const fin = plazoALaVista(20_000).dentro(new Promise<string>(() => undefined), "venció");
  await vi.advanceTimersByTimeAsync(19_000);
  expect(await mirando(fin)).toBe("sigue");
  await vi.advanceTimersByTimeAsync(1_100);
  expect(await fin).toBe("venció");
});

it("con el teléfono dormido no se gasta, y al volver queda lo que quedaba", async () => {
  const plazo = plazoALaVista(20_000);
  let llega = (_x: string): void => undefined;
  const fin = plazo.dentro(new Promise<string>((ya) => (llega = ya)), "venció");
  await vi.advanceTimersByTimeAsync(5_000);
  poner(true);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(await mirando(fin)).toBe("sigue");
  expect(plazo.queda()).toBe(15_000);
  poner(false);
  await vi.advanceTimersByTimeAsync(14_000);
  llega("llegó");
  expect(await fin).toBe("llegó");
});

it("lo que se está leyendo se termina de leer: el rato con la pestaña tapada no cuenta", async () => {
  const fin = alGastarse(plazoALaVista(4_000)).then(() => "leído");
  await vi.advanceTimersByTimeAsync(1_000);
  poner(true);
  await vi.advanceTimersByTimeAsync(60_000);
  poner(false);
  await vi.advanceTimersByTimeAsync(2_900);
  expect(await mirando(fin)).toBe("sigue");
  await vi.advanceTimersByTimeAsync(200);
  expect(await fin).toBe("leído");
});

it("lo que ya había llegado vale, aunque no quede nada", async () => {
  const plazo = plazoALaVista(1_000);
  await vi.advanceTimersByTimeAsync(2_000);
  const fin = plazo.dentro(Promise.resolve("llegó"), "venció");
  await vi.advanceTimersByTimeAsync(10);
  expect(await fin).toBe("llegó");
});
