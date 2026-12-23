// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Frozen } from "../state";

/** La cuenta de una tanda de un evento baja con la lista cerrada, nunca en el toque de Sortear, y un corte de internet no la deja sin bajar. */
const h = { fallan: 0, bajadas: 0 };
const traer = async (): Promise<typeof import("./tanda-en-pantalla")> => {
  h.bajadas++;
  if (h.fallan-- > 0) throw new TypeError("no hay internet");
  return { resultadoDeLaTanda: () => ({ winners: [0], cambio: null }), lineaDeLaTanda: () => "", esconderElComprobante: () => undefined };
};

const deLaV2 = { names: ["Ana", "Beto"], listHash: "ab".repeat(32), ts: 1, at: "", prize: "", round: 7, raffleId: 5n } as Frozen;
const { raffleId: _, ...base } = deLaV2;
const tanda = { ...base, v3: { evento: "cd".repeat(32), tanda: 1, cantidad: 2, afuera: [], premios: 1, suplentes: 0 } } as Frozen;

async function conLaLista(frozen: Frozen): Promise<{ app: typeof import("../state").app; m: typeof import("./bajar-la-tanda") }> {
  const { app } = await import("../state"), m = await import("./bajar-la-tanda");
  app.frozen = frozen;
  app.drawn = null;
  return { app, m };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  h.fallan = h.bajadas = 0;
});
afterEach(() => vi.useRealTimers());

describe("la cuenta de una tanda", () => {
  it("baja al cerrar la lista, y el toque de Sortear usa la misma sin pedir nada", async () => {
    const { m } = await conLaLista(tanda);
    await m.adelantarLaTanda(traer);
    expect(h.bajadas).toBe(1);
    await m.adelantarLaTanda(traer);
    expect((await m.bajarLaTanda(traer)).resultadoDeLaTanda).toBeTypeOf("function");
    expect(h.bajadas).toBe(1);
  });

  it("un sorteo de siempre no la baja", async () => {
    const { m } = await conLaLista(deLaV2);
    await m.adelantarLaTanda(traer);
    expect(h.bajadas).toBe(0);
  });

  it("sin internet al cerrar la lista, insiste sola hasta que llega", async () => {
    h.fallan = 2;
    const { m } = await conLaLista(tanda);
    let lista = false;
    void m.adelantarLaTanda(traer).then(() => (lista = true));
    // La lista se vuelve a pintar mientras tanto: no se pide dos veces a la vez.
    void m.adelantarLaTanda(traer);
    for (let i = 0; i < 6 && !lista; i++) await vi.advanceTimersByTimeAsync(m.OTRA_VEZ_MS);
    expect(lista).toBe(true);
    expect(h.bajadas).toBe(3);
  });

  it("si se suelta la lista, deja de insistir", async () => {
    h.fallan = 99;
    const { app, m } = await conLaLista(tanda);
    let lista = false;
    void m.adelantarLaTanda(traer).then(() => (lista = true));
    await vi.advanceTimersByTimeAsync(m.OTRA_VEZ_MS);
    app.frozen = null;
    for (let i = 0; i < 3 && !lista; i++) await vi.advanceTimersByTimeAsync(m.OTRA_VEZ_MS);
    expect(lista).toBe(true);
    const van = h.bajadas;
    await vi.advanceTimersByTimeAsync(m.OTRA_VEZ_MS * 4);
    expect(h.bajadas).toBe(van);
  });

  it("si no había llegado, el toque la vuelve a pedir y el error le llega a quien la pidió", async () => {
    h.fallan = 1;
    const { m } = await conLaLista(tanda);
    await expect(m.bajarLaTanda(traer)).rejects.toThrow();
    expect(await m.bajarLaTanda(traer)).toHaveProperty("resultadoDeLaTanda");
  });

  it("se adelanta donde se baja el juego del sorteo cerrado, y el sorteo pide esa misma", () => {
    const freeze = readFileSync("src/ui/freeze.ts", "utf8"), draw = readFileSync("src/ui/draw.ts", "utf8");
    expect(freeze.split("function bajarElJuegoSellado(): void {")[1]?.split("\n}")[0]).toContain("if (esDeUnEvento(f)) void adelantarLaTanda();");
    expect(draw).toContain("esDeUnEvento(sello) ? bajarLaTanda() : null");
    expect(draw).not.toContain('import("./tanda-en-pantalla")');
  });
});
