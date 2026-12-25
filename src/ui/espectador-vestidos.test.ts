// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Quien mira desde su celular con un enlace que trae personajes elegidos. Lo que los viste baja aparte y puede tardar. */
const h = vi.hoisted(() => ({ baja: (): void => undefined, puerta: Promise.resolve(), viste: vi.fn(), caras: vi.fn(), show: vi.fn() }));
vi.mock("../vestidor/registro", async () => {
  await h.puerta;
  return { vestirALaLista: h.viste };
});
vi.mock("./cara-de-persona", async (orig) => ({ ...(await orig<typeof import("./cara-de-persona")>()), vestirCaras: h.caras }));
vi.mock("./draw", () => ({ showALaPar: h.show, showDelEspectador: h.show, verDeNuevo: () => undefined }));
import { roundTime } from "../protocol/quicknet";
import { app } from "../state";
import { abrirEspectador, vestirALosDelEnlace, type DatosEspectador } from "./espectador";

const R = 1_000_000;
const DATOS: DatosEspectador = { r: R, g: "race", p: "normal", w: 1, z: "Una polera", n: ["Ana", "Beto"], net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "42", h: 1, m: [[0, "12"]] };
const abrir = (vestidos: Promise<unknown> | undefined): boolean =>
  abrirEspectador(DATOS, "es", { vestidos, medir: async () => undefined, irA: () => undefined, azar: () => 0, leer: (() => new Promise(() => undefined)) as never, ancla: () => new Promise(() => undefined), ref: null });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(roundTime(R) * 1000 - 30_000);
  vi.resetModules();
  for (const f of [h.viste, h.caras, h.show]) f.mockReset();
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  app.frozen = null;
  app.drawn = null;
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

it("si nadie eligió no hay nada que esperar", () => {
  expect(vestirALosDelEnlace({ n: ["Ana"] })).toBeUndefined();
});

it("lo que llega tarde no se pone: el show puede estar andando", async () => {
  h.puerta = new Promise<void>((r) => (h.baja = r));
  let listo = false;
  void vestirALosDelEnlace(DATOS)?.then(() => (listo = true));
  await vi.advanceTimersByTimeAsync(1_400);
  expect(listo).toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(listo).toBe(true);
  h.baja();
  await vi.advanceTimersByTimeAsync(5_000);
  await vi.dynamicImportSettled();
  expect(h.viste).not.toHaveBeenCalled();
});

it("si llega a tiempo, cada quien va con el que eligió", async () => {
  h.puerta = Promise.resolve();
  const espera = vestirALosDelEnlace(DATOS);
  await vi.dynamicImportSettled();
  await espera;
  expect(h.viste).toHaveBeenCalledTimes(1);
  expect((h.viste.mock.lastCall![0] as () => Map<string, string>)()).toEqual(new Map([["Ana", "12"]]));
});

it("la vista abre en el acto con su premio y su lista, y a la gente se la dibuja ya vestida", async () => {
  let listo: () => void = () => undefined;
  expect(abrir(new Promise<void>((r) => (listo = r)))).toBe(true);
  const vista = document.querySelector(".espectador")!;
  expect(vista.querySelector(".espera-premio")?.textContent).toContain("Una polera");
  expect(vista.querySelector(".espera-nombres")?.textContent).toContain("Ana");
  expect(vista.querySelector(".espera-reloj")?.textContent).toMatch(/\S/);
  await vi.advanceTimersByTimeAsync(100);
  expect(h.caras).not.toHaveBeenCalled();
  listo();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.caras).toHaveBeenCalledTimes(1);
});

it("con el número ya nacido también abre en el acto, y el juego no arranca con nadie a medio vestir", async () => {
  vi.setSystemTime(roundTime(R) * 1000 - 5_000);
  let listo: () => void = () => undefined;
  h.show.mockReturnValue({ actualizar: () => undefined, cancelar: () => undefined, jugar: () => undefined });
  expect(abrir(new Promise<void>((r) => (listo = r)))).toBe(true);
  expect(document.querySelector(".espectador")).not.toBeNull();
  await vi.advanceTimersByTimeAsync(4_500);
  await vi.dynamicImportSettled();
  expect(h.show).not.toHaveBeenCalled();
  listo();
  await vi.advanceTimersByTimeAsync(400);
  expect(h.show).toHaveBeenCalledTimes(1);
});
