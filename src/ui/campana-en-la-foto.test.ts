import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La marca de la empresa en la foto de su resultado: sale de la campaña de la sala que recuerda esta compu, y solo si el sorteo que
 * se comparte es el de esa campaña. Con cualquier duda la foto va sin marca, nunca con la de otra.
 */

const h = vi.hoisted(() => ({ sala: null as { evento: string } | null, entrada: null as Record<string, unknown> | null, leer: vi.fn() }));
vi.mock("../stellar/config", () => ({ network: { name: "mainnet", contractId: "CTINKAZO" } }));
vi.mock("../campana/en-curso", () => ({ cuentaConectada: () => "GANA", entradaDelEvento: (_r: string, evento: string) => (h.entrada?.evento === evento ? h.entrada : null) }));
vi.mock("../sala/campana-org", () => ({ leerOrg: () => (h.sala ? { sala: h.sala } : null), leerCampanaDeSala: (s: unknown) => h.leer(s) }));

import { campanaEnLaFoto } from "./campana-en-la-foto";

const CAFE = { nombre: "Café del Centro", color: "verde", logo: null };

beforeEach(() => {
  vi.stubGlobal("localStorage", {});
  vi.useRealTimers();
  h.sala = { evento: "cafe" };
  h.entrada = { evento: "cafe", contrato: "CTINKAZO", sorteo: "42" };
  h.leer.mockReset().mockResolvedValue({ empresa: CAFE });
});

describe("la marca de la empresa en la foto", () => {
  it("el sorteo de la campaña lleva su marca, y el premio en el idioma de la página", async () => {
    expect(await campanaEnLaFoto(42n, "40 dólares digitales", "es")).toEqual({ empresa: CAFE, premio: "40 dólares digitales" });
    expect(await campanaEnLaFoto(42n, "40 dólares digitales", "en")).toEqual({ empresa: CAFE, premio: "40 digital dollars" });
    h.leer.mockResolvedValue({ empresa: CAFE, premioEnMano: { es: "Auriculares", en: "Headphones" } });
    expect((await campanaEnLaFoto(42n, "Auriculares", "en"))?.premio).toBe("Headphones");
  });

  it("un sorteo que todavía no tuvo respuesta de la sala también es de la campaña", async () => {
    h.entrada = { evento: "cafe", contrato: "CTINKAZO", mandados: ["41", "42"] };
    expect((await campanaEnLaFoto(42n, "", "es"))?.empresa).toEqual(CAFE);
  });

  it("un resultado viejo, con otra campaña abierta, no lleva la marca de esa", async () => {
    expect(await campanaEnLaFoto(7n, "", "es")).toBeNull();
    h.entrada = { evento: "cafe", contrato: "COTRO", sorteo: "42" };
    expect(await campanaEnLaFoto(42n, "", "es")).toBeNull();
    h.sala = null;
    expect(await campanaEnLaFoto(42n, "", "es")).toBeNull();
    expect(h.leer).not.toHaveBeenCalled();
  });

  it("si la sala falla, o no contesta en cuatro segundos, la foto sale sin marca", async () => {
    h.leer.mockResolvedValue("red");
    expect(await campanaEnLaFoto(42n, "", "es")).toBeNull();
    vi.useFakeTimers();
    h.leer.mockReturnValue(new Promise(() => undefined));
    const espera = campanaEnLaFoto(42n, "", "es");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await espera).toBeNull();
  });
});
