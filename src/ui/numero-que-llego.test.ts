import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESPERAS_MS, TARDA_DEMASIADO_MS, TARDA_MS } from "./numero-que-llego";

/** El número se trae solo antes de ofrecer el juego, se comprueba, y si tarda se cuenta. Sin red: la fuente es de mentira. */

const FIRMA = "ab".repeat(48), RONDA = 1000;
const h = vi.hoisted(() => ({ ancla: null as null | { firma: string }, vale: ((_: string) => true) as (f: string) => boolean }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async (_: number, f: string) => h.vale(f) }));
vi.mock("../reloj-de-la-ronda", () => ({ anclaDeLaRondaUnaVez: async () => h.ancla, horaDeLaRonda: () => 0 }));

let contesta: () => Response, pedidos: number, sigue: boolean;
const fuente = (async () => {
  pedidos++;
  return contesta();
}) as unknown as typeof fetch;
const conFirma = (firma: string) => (): Response => new Response(JSON.stringify({ round: RONDA, signature: firma, randomness: "" }));
const cortada = (): Response => {
  throw new TypeError("Failed to fetch");
};
const tarda = vi.fn(), tardaDemasiado = vi.fn();
const traer = async (): Promise<{ m: typeof import("./numero-que-llego"); llego: Promise<boolean> }> => {
  const m = await import("./numero-que-llego");
  return { m, llego: m.traerElNumero(RONDA, { sigue: () => sigue, tarda, tardaDemasiado }, fuente) };
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("MODE", "production");
  vi.useFakeTimers();
  h.ancla = null;
  h.vale = () => true;
  contesta = cortada;
  pedidos = 0;
  sigue = true;
  tarda.mockClear();
  tardaDemasiado.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("el número, antes de ofrecer el juego", () => {
  it("si el pedido que ya esperaba lo trajo, no se le pregunta a nadie más", async () => {
    h.ancla = { firma: FIRMA };
    const { m, llego } = await traer();
    await vi.advanceTimersByTimeAsync(300);
    expect(await llego).toBe(true);
    expect(pedidos).toBe(0);
    expect(m.yaLlegoElNumero(RONDA)).toBe(true);
    expect(m.firmaQueLlego(RONDA)).toBe(FIRMA);
    expect(tarda).not.toHaveBeenCalled();
  });

  it("con las fuentes cortadas no se da por llegado, lo cuenta, y cuando vuelven llega solo", async () => {
    const { m, llego } = await traer();
    await vi.advanceTimersByTimeAsync(TARDA_MS + 100);
    expect(m.yaLlegoElNumero(RONDA)).toBe(false);
    expect(tarda).toHaveBeenCalledTimes(1);
    contesta = conFirma(FIRMA);
    await vi.advanceTimersByTimeAsync(ESPERAS_MS[2] + 100);
    expect(await llego).toBe(true);
    expect(m.firmaQueLlego(RONDA)).toBe(FIRMA);
    await vi.advanceTimersByTimeAsync(TARDA_DEMASIADO_MS);
    expect(tardaDemasiado).not.toHaveBeenCalled();
  });

  it("pasados los minutos lo dice, y lo sigue pidiendo igual", async () => {
    const { llego } = await traer();
    await vi.advanceTimersByTimeAsync(TARDA_DEMASIADO_MS + 100);
    expect(tardaDemasiado).toHaveBeenCalledTimes(1);
    contesta = conFirma(FIRMA);
    await vi.advanceTimersByTimeAsync(ESPERAS_MS[2] + 100);
    expect(await llego).toBe(true);
  });

  it("uno que no se puede comprobar no cuenta: se sigue buscando", async () => {
    h.ancla = { firma: "cd".repeat(48) };
    h.vale = (f) => f === FIRMA;
    contesta = conFirma("cd".repeat(48));
    const { m, llego } = await traer();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(m.yaLlegoElNumero(RONDA)).toBe(false);
    contesta = conFirma(FIRMA);
    await vi.advanceTimersByTimeAsync(ESPERAS_MS[2] + 100);
    expect(await llego).toBe(true);
  });

  it("si se empezó otro sorteo, se deja de pedir", async () => {
    const { llego } = await traer();
    await vi.advanceTimersByTimeAsync(300);
    sigue = false;
    await vi.advanceTimersByTimeAsync(ESPERAS_MS[2] * 2);
    expect(await llego).toBe(false);
    const n = pedidos;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pedidos).toBe(n);
    expect(tarda).not.toHaveBeenCalled();
  });
});
