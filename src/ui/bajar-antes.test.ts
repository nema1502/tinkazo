// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Lo que el sorteo necesita después del toque baja antes, de a una parte y sin insistir con lo que ya está. */

const conectado = (si: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(si);
const traer = async () => (await import("./bajar-antes")).bajarAntes;

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  conectado(true);
});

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
});
