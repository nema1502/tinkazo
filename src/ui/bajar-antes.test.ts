// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ como: "bien" as Internet, miradas: 0 }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({
  ...(await orig<typeof import("../stellar/como-esta-internet")>()),
  comoEstaInternet: async () => (h.miradas++, h.como),
}));

/** Lo que el sorteo necesita después del toque baja antes, de a una parte y sin insistir con lo que ya está. */

const conectado = (si: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(si);
const traer = async () => (await import("./bajar-antes")).bajarAntes;

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  conectado(true);
  h.como = "bien";
  h.miradas = 0;
});
afterEach(() => void vi.useRealTimers());

describe("lo que el sorteo va a necesitar, apenas hay lista", () => {
  it("baja todo de a uno, y no lo vuelve a pedir", async () => {
    const bajarAntes = await traer(), orden: string[] = [];
    let juntas = 0, masJuntas = 0;
    const parte = (n: string) => vi.fn(async () => {
      masJuntas = Math.max(masJuntas, ++juntas);
      await Promise.resolve();
      juntas--;
      orden.push(n);
    });
    const partes = [parte("sellar"), parte("qr"), parte("guardar")];
    await Promise.all([bajarAntes(partes), bajarAntes(partes)]);
    await bajarAntes(partes);
    expect(orden).toEqual(["sellar", "qr", "guardar"]);
    expect(masJuntas).toBe(1);
  });

  it("lo que no bajó no frena a lo demás, y se vuelve a pedir la próxima vez", async () => {
    const bajarAntes = await traer();
    const falla = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({}), otra = vi.fn(async () => ({}));
    await bajarAntes([falla, otra]);
    expect(otra).toHaveBeenCalledTimes(1);
    await bajarAntes([falla, otra]);
    expect([falla.mock.calls.length, otra.mock.calls.length]).toEqual([2, 1]);
  });

  it("sin internet no pide nada", async () => {
    const bajarAntes = await traer(), parte = vi.fn(async () => ({}));
    conectado(false);
    await bajarAntes([parte]);
    expect(parte).not.toHaveBeenCalled();
  });

  it.each(["avisa el navegador", "sin", "mudo"] as const)("internet se corta a mitad de la lista (%s): no pide ni una más contra una red muerta, y sigue sola cuando vuelve", async (como) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer();
    const cortar = (): void => (como === "avisa el navegador" ? void conectado(false) : void (h.como = como));
    const primera = vi.fn(async () => ({}));
    // Se corta mientras baja: falla ella, que es la única que se pidió.
    const cae = vi.fn(async () => ({})).mockImplementationOnce(async () => {
      cortar();
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const otras = Array.from({ length: 30 }, () => vi.fn(async () => ({})));
    const pedidas = (): number => otras.filter((f) => f.mock.calls.length).length;
    const vuelta = bajarAntes([primera, cae, ...otras]);
    await vi.advanceTimersByTimeAsync(1_000);
    await vuelta;
    expect([primera.mock.calls.length, cae.mock.calls.length, pedidas()]).toEqual([1, 1, 0]);
    conectado(true);
    h.como = "lento";
    const { OTRA_VUELTA_MS } = await import("./bajar-antes");
    await vi.advanceTimersByTimeAsync(OTRA_VUELTA_MS + 5_000);
    expect([primera.mock.calls.length, cae.mock.calls.length, pedidas()]).toEqual([1, 2, 30]);
  });

  it("si se corta entre una parte y la otra tampoco las pide, y no pregunta por internet en cada una", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer();
    const despacio = Array.from({ length: 10 }, () => vi.fn(() => new Promise((r) => setTimeout(r, 1_000))));
    const vuelta = bajarAntes(despacio);
    await vi.advanceTimersByTimeAsync(4_500);
    const iban = despacio.filter((f) => f.mock.calls.length).length;
    expect(h.miradas).toBeLessThan(iban);
    h.como = "mudo";
    await vi.advanceTimersByTimeAsync(10_000);
    await vuelta;
    // A lo sumo las que entraban en lo que vale la última mirada.
    expect(despacio.filter((f) => f.mock.calls.length).length).toBeLessThanOrEqual(iban + 2);
  });
});
