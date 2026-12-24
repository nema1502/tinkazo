import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HORA_DE_LA_PRUEBA, montarMundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Abrir una campaña ya pagada mientras cambian los costos, con la sala entera: el pago que se ve en la red y lo que hay en la cuenta.
 * Son dos premios de 50 y el servicio es 2. Los costos son un ejemplo.
 */
const EVENTO = "casa-andina-k7p2";
const DEL_CAMBIO = { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "0.50" };
const QUE_QUEDA = { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20" };

async function abrir(sala: Record<string, string>, llego: string, saldo: string): Promise<{ estado: number; cuerpo: Record<string, unknown> }> {
  const m = await montarMundoDeActivar(sala, { campana: "personas" });
  m.horizon.saldo = saldo;
  m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: llego })];
  const r = await m.activar({ texto: JSON.stringify(m.campana()), sesion: m.organizadora.token });
  return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("abrir una campaña pagada", () => {
  it.each<[string, Record<string, string>, string, string]>([
    ["desde una página de antes, con la sala del cambio", DEL_CAMBIO, "1.5000000", "101.0000000"],
    ["desde la página nueva, con la sala del cambio", DEL_CAMBIO, "1.7000000", "102.4000000"],
    ["desde la página nueva, con la sala de antes", {}, "1.7000000", "102.4000000"],
    ["desde la página nueva, con la sala que queda", QUE_QUEDA, "1.7000000", "102.4000000"],
  ])("%s", async (_nombre, sala, llego, saldo) => {
    expect((await abrir(sala, llego, saldo)).estado).toBe(200);
  });

  it("cada premio cuenta con su costo: sin eso en la cuenta dice cuánto falta", async () => {
    expect(await abrir(QUE_QUEDA, "1.7000000", "102.0000000")).toEqual({ estado: 402, cuerpo: { error: "sin-fondos", falta: "4000000" } });
  });

  it("(ataque) en el cambio, un pago que no alcanza ni con el costo de antes no abre", async () => {
    expect(await abrir(DEL_CAMBIO, "1.4999999", "200.0000000")).toMatchObject({ estado: 402, cuerpo: { error: "no-pagada" } });
  });

  it("con las dos nuevas vacías o con un espacio, pide lo mismo que siempre", async () => {
    for (const v of ["", " "]) {
      const vacias = { COSTO_PREMIO: v, COSTO_RETIRO_ANTES: v };
      expect((await abrir(vacias, "1.5000000", "101.0000000")).estado).toBe(200);
      for (const [llego, saldo] of [["1.4999999", "101.0000000"], ["1.5000000", "100.9999999"]] as const) {
        expect(await abrir(vacias, llego, saldo)).toEqual(await abrir({}, llego, saldo));
      }
    }
  });

  it("un costo del premio mal escrito deja la activación apagada: no se abre con un monto dudoso", async () => {
    expect(await abrir({ ...QUE_QUEDA, COSTO_PREMIO: "1,20" }, "1.7000000", "200.0000000")).toEqual({ estado: 503, cuerpo: { error: "apagada" } });
  });
});
