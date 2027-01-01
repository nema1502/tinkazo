// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cuandoTermineLaOtraPestana } from "./otra-pestana";
import { VIDA_DE_LA_MARCA_MS, claveDeLaMarca, claveDelPendiente, otraPestanaSellaHasta } from "./sin-resolver";

/** Dos direcciones de contrato con su suma de control: la cuenta que se mira y otra. */
const C = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
const OTRA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const T0 = Date.UTC(2026, 11, 31, 12);
const almacen = (): Storage => localStorage;

const firmando = (m: Record<string, unknown> = {}): void => localStorage.setItem(claveDeLaMarca("mainnet"), JSON.stringify([{ cuenta: C, huella: "ab", desde: Date.now(), pestana: "otra", ...m }]));
const mandando = (): void =>
  localStorage.setItem(claveDelPendiente("mainnet"), JSON.stringify([{ cuenta: C, huella: "ab".repeat(32), nonce: "7", func: "f", auth: "a", meta: "m", cantidad: 2, ganadores: 1, ronda: 5, vence: 9, desde: Date.now() }]));
const avisar = (key: string | null): void => void window.dispatchEvent(new StorageEvent("storage", { key }));
const espera = (hacer: () => void): void => cuandoTermineLaOtraPestana({ red: "mainnet", cuentas: [C], almacen, miPestana: "esta" }, hacer);
const hasta = (cuentas = [C], mia: string | null = "esta"): number | null => otraPestanaSellaHasta("mainnet", cuentas, Date.now(), localStorage, mia);

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  localStorage.clear();
});
afterEach(() => void vi.useRealTimers());

it("dice hasta cuándo otra pestaña sella con esa cuenta, y no cuenta la propia, la de otra cuenta ni la vencida", () => {
  expect(hasta()).toBeNull();
  firmando();
  expect(hasta()).toBe(T0 + VIDA_DE_LA_MARCA_MS);
  expect(hasta([OTRA])).toBeNull();
  expect(hasta([C], "otra")).toBeNull();
  firmando({ desde: T0 - VIDA_DE_LA_MARCA_MS });
  expect(hasta()).toBeNull();
  // Con el reloj corrido hacia adelante en el medio, tampoco se espera más que su tope.
  firmando({ desde: T0 + 60_000 });
  expect(hasta()).toBe(T0 + VIDA_DE_LA_MARCA_MS);
  localStorage.setItem(claveDeLaMarca("mainnet"), "{roto");
  expect(hasta()).toBeNull();
});

it("espera mientras firma y mientras manda, y avisa una sola vez cuando la otra termina", () => {
  const hacer = vi.fn();
  firmando();
  espera(hacer);
  mandando();
  localStorage.removeItem(claveDeLaMarca("mainnet"));
  avisar(claveDeLaMarca("mainnet"));
  avisar("otra.cosa");
  expect(hacer).not.toHaveBeenCalled();
  localStorage.removeItem(claveDelPendiente("mainnet"));
  avisar(claveDelPendiente("mainnet"));
  expect(hacer).toHaveBeenCalledOnce();
  avisar(claveDelPendiente("mainnet"));
  avisar(null);
  vi.advanceTimersByTime(10 * 60_000);
  expect(hacer).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("si la otra pestaña se cerró o se durmió en el medio, sigue sola cuando vence su tope y suelta lo que escuchaba", () => {
  const soltar = vi.spyOn(window, "removeEventListener");
  const hacer = vi.fn();
  mandando();
  espera(hacer);
  vi.advanceTimersByTime(VIDA_DE_LA_MARCA_MS - 1);
  expect(hacer).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(hacer).toHaveBeenCalledOnce();
  expect(soltar.mock.calls.map(([t]) => t)).toEqual(["storage"]);
  expect(vi.getTimerCount()).toBe(0);
  // El sello guardado, que no se sabe si entró, sigue ahí.
  expect(localStorage.getItem(claveDelPendiente("mainnet"))).not.toBeNull();
});

it("sin nadie sellando no espera nada", () => {
  const relojes = vi.getTimerCount();
  const hacer = vi.fn();
  espera(hacer);
  expect(hacer).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(relojes);
});
